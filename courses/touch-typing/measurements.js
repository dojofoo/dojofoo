// Physical candidate weights are built by index-practice.mjs for each layout.
function candidates(input, targets) {
  const known = new Set(Object.values(targets));
  const priors = new Map();
  if (!input || typeof input !== "object") return priors;
  for (const [key, values] of Object.entries(input)) {
    if (!Object.hasOwn(targets, key) || !values || typeof values !== "object") continue;
    const entries = Object.entries(values);
    if (entries.length < 2 || entries.length > 8 || !Object.hasOwn(values, targets[key])) continue;
    let total = 0;
    for (const [name, p] of entries) {
      if (!known.has(name) || name in Object.prototype || !/^[\w.-]{1,48}$/u.test(name) ||
          typeof p !== "number" || !(p > 0 && p <= 1)) { total = 0; break; }
      total += p;
    }
    if (Math.abs(total - 1) < 1e-6) priors.set(key, values);
  }
  return priors;
}

// Fractional likelihood limits a repeated line to two independent observations.
// The input is newest first. Bound the evidence so a past habit can change.
function logRatio(pair, same, different) {
  let score = 0;
  for (const { clean, overlaps } of [...pair.exercises.values()].slice(0, 8)) {
    score += Math.min(1, 2 / clean) * (overlaps * Math.log(different / same)
      + (clean - overlaps) * Math.log((1 - different) / (1 - same)));
  }
  return Math.max(-6, Math.min(6, score));
}

function normalized(weights) {
  const sum = Object.values(weights).reduce((a, b) => a + b, 0);
  return Object.fromEntries(Object.entries(weights).map(([name, w]) => [name, w / sum]));
}

function estimateAssignments(rows, targets, model, requested) {
  const { priors: input, maxIntervalMs, sameOverlapRate } = model ?? {};
  if (!(Number.isSafeInteger(maxIntervalMs) && maxIntervalMs > 0 && maxIntervalMs <= 2000 &&
      Number.isFinite(sameOverlapRate) && sameOverlapRate > 0 && sameOverlapRate < 0.05)) return [];
  const priors = candidates(input, targets);
  const pairs = new Map();
  let comparisonCount = 0, comparisonOverlaps = 0;
  for (const row of rows) {
    if (row.miss || row.ms < 1 || row.ms > maxIntervalMs) continue;
    const [a, b, suffix] = row.skill.split("-");
    if (suffix !== undefined || a === b || !priors.has(a) || !priors.has(b)) continue;
    const pair = pairs.get(row.skill) ?? { clean: 0, overlaps: 0, exercises: new Map() };
    const id = row.lessonId + "/" + row.challengeId;
    const exercise = pair.exercises.get(id) ?? { clean: 0, overlaps: 0 };
    if (!pair.exercises.has(id) && pair.exercises.size === 8) continue;
    pair.clean++;
    exercise.clean++;
    if (row.overlap) { pair.overlaps++; exercise.overlaps++; }
    pair.exercises.set(id, exercise);
    pairs.set(row.skill, pair);
    if (targets[a] !== targets[b]) {
      comparisonCount++;
      if (row.overlap) comparisonOverlaps++;
    }
  }
  // Smooth the learner's own cross-target rate with a Beta(2, 8) prior.
  // A slow learner who rarely overlaps supplies little negative evidence.
  const different = Math.min(0.8, Math.max(0.05, (comparisonOverlaps + 2) / (comparisonCount + 10)));
  const links = new Map();
  const evidence = [...pairs].map(([skill, pair]) => {
    const [a, b] = skill.split("-");
    const support = [...pair.exercises.values()].filter(e => e.overlaps > 0).length;
    const repeated = support >= 2 && pair.overlaps >= 3;
    const ratio = logRatio(pair, sameOverlapRate, different);
    if (repeated && ratio > 0) {
      // Other partners can help tell which endpoint changed. An overlap
      // with B and R alone cannot resolve the two individual assignments.
      for (const [key, other] of [[a, b], [b, a]]) {
        const peers = links.get(key) ?? new Map();
        peers.set(other, Math.max(peers.get(other) ?? 0, ratio));
        links.set(key, peers);
      }
    }
    return { skill, pair, a, b, support, repeated, ratio };
  });
  function conditional(key, exclude) {
    const weights = { ...priors.get(key) };
    // Partner movements share a key and may share the same practice line.
    // Give them one vote via a geometric mean. Multiplying their likelihoods
    // independently can overwhelm direct evidence on heavily practised keys.
    const peers = [...(links.get(key) ?? [])].filter(([other]) => other !== exclude);
    for (const [other, ratio] of peers) {
      const partner = priors.get(other);
      for (const name of Object.keys(weights)) {
        const p = Object.hasOwn(partner, name) ? partner[name] : 0;
        weights[name] *= (1 - p + p * Math.exp(-ratio)) ** (1 / peers.length);
      }
    }
    return normalized(weights);
  }
  return evidence.flatMap(({ skill, pair, a, b, support, repeated, ratio }) => {
    if (requested ? !requested.includes(skill) : !repeated || targets[a] !== targets[b]) return [];
    const from = conditional(a, b), to = conditional(b, a);
    const left = {}, right = {};
    let total = 0, split = 0;
    for (const [x, px] of Object.entries(from)) for (const [y, py] of Object.entries(to)) {
      const weight = px * py * (x === y ? 1 : Math.exp(ratio));
      left[x] = (left[x] ?? 0) + weight;
      right[y] = (right[y] ?? 0) + weight;
      total += weight;
      if (x !== y) split += weight;
    }
    const differentProbability = split / total;
    const likelyAlternate = targets[a] === targets[b] && repeated && ratio > 0 && differentProbability >= 0.8;
    if (!requested && !likelyAlternate) return [];
    return [{ skill, clean: pair.clean, overlaps: pair.overlaps, overlappingExercises: support,
      likelyAlternate, differentProbability, from: { expected: targets[a], probabilities: normalized(left) },
      to: { expected: targets[b], probabilities: normalized(right) } }];
  }).sort((a, b) => b.overlappingExercises - a.overlappingExercises || b.overlaps - a.overlaps);
}

// Compare zones only after several different exercises and incoming directions.
// A possible alternative assignment is descriptive and never triggers coaching.
function practicePriority(summary, targets) {
  const comparable = summary.targets.filter(row => row.count >= 24 && row.exercises >= 4 && row.directions >= 3);
  const outliers = comparable.filter(row => {
    const peers = comparable.filter(other => other !== row);
    if (peers.length < 2 || row.missedExercises < 3) return false;
    const rate = peers.reduce((n, other) => n + other.misses, 0) / peers.reduce((n, other) => n + other.count, 0);
    return row.misses / row.count >= Math.max(rate * 2, rate + 0.02);
  });
  const weakest = outliers.sort((a, b) => b.misses / b.count - a.misses / a.count)[0];
  const focus = summary.recoveries?.find(item => item.exercises >= 2 && item.extraMs > 0)?.skill;
  return { comparable: comparable.map(row => row.target), focus, priority: (focus && targets[focus.split("-").at(-1)]) || weakest?.target };
}

// Predict how often ordinary slips elsewhere could produce at least this
// many misses in eight tries. A uniform Beta prior keeps small samples cautious.
function missTail(misses, otherMisses, otherCount) {
  const a = otherMisses + 1, b = otherCount - otherMisses + 1;
  const choose = [1, 8, 28, 56, 70, 56, 28, 8, 1];
  let tail = 0;
  for (let k = misses; k <= 8; k++) {
    let probability = choose[k];
    for (let i = 0; i < 8; i++) probability *= (i < k ? a + i : b + i - k) / (a + b + i);
    tail += probability;
  }
  return tail;
}

// A broad comparison is useful on request. Only an unresolved direction
// with evidence in recent work may prompt a private offer. Rows are newest first.
function confirmedDifficulty(rows, summary, targets, comparable) {
  const exercise = row => row.lessonId + "/" + row.challengeId;
  const recent = new Set();
  const movements = new Map();
  let totalMisses = 0;
  for (const row of rows) {
    if (row.miss) totalMisses++;
    if (recent.size < 3) recent.add(exercise(row));
    const key = row.skill.split("-").at(-1);
    const zone = targets[key];
    if (!comparable.includes(zone)) continue;
    if (!movements.has(row.skill)) movements.set(row.skill, { zone, series: [], count: 0, errors: 0 });
    const movement = movements.get(row.skill);
    movement.count++;
    if (row.miss) movement.errors++;
    if (movement.series.length < 24) movement.series.push(row);
  }
  const eligible = [];
  const candidates = [...movements].filter(([, { series }]) => series.length >= 8 && recent.has(exercise(series[0])));
  for (const [skill, { zone, series, count, errors }] of candidates) {
    const window = series.slice(0, 8);
    const repeated = exceptions => new Set(exceptions.map(exercise)).size >= 3 &&
      window.slice(0, 3).some(row => recent.has(exercise(row)) && exceptions.includes(row));
    const misses = window.filter(row => row.miss);
    const cost = summary.recoveries?.find(item => item.skill === skill)?.extraMs ?? 0;
    // Share a conservative screen among all directions examined at this finish.
    if (repeated(misses) && missTail(misses.length, totalMisses - errors, rows.length - count) <= 0.001 / candidates.length) {
      eligible.push({ skill, target: zone, reason: "recurring_misses", count: misses.length, extraMs: cost });
      continue;
    }
    // Compare the same direction with its own clean history. A normally
    // difficult reach can be slower than the rest of the keyboard indefinitely.
    const earlier = series.slice(8).filter(row => !row.miss).slice(0, 8);
    if (earlier.length < 8 || new Set(earlier.map(exercise)).size < 2) continue;
    const times = earlier.map(row => row.ms).sort((a, b) => a - b);
    const baselineMs = (times[3] + times[4]) / 2;
    const slow = window.filter(row => !row.miss && row.ms >= baselineMs + Math.max(100, baselineMs * 0.5));
    if (slow.length >= 6 && repeated(slow)) {
      eligible.push({ skill, target: zone, reason: "sustained_delay", count: slow.length, baselineMs, extraMs: cost });
    }
  }
  return eligible.sort((a, b) => Number(b.reason === "recurring_misses") - Number(a.reason === "recurring_misses") ||
    b.extraMs - a.extraMs || b.count - a.count)[0];
}

// Compare the same directions in two disjoint windows. A later lesson may introduce
// harder keys, so a change in the mix of keys alone should never move an arrow.
function progress(rows) {
  const directions = new Map();
  for (const row of rows) {
    if (!directions.has(row.skill)) directions.set(row.skill, []);
    directions.get(row.skill).push(row);
  }
  const changes = [];
  let matches = 0, recentMisses = 0, earlierMisses = 0;
  for (const series of directions.values()) {
    const n = Math.min(12, Math.floor(series.length / 2));
    for (let i = 0; i < n; i++) {
      const recent = series[i], earlier = series[i + n];
      if (recent.lessonId === earlier.lessonId && recent.challengeId === earlier.challengeId) continue;
      matches++;
      recentMisses += Number(recent.miss);
      earlierMisses += Number(earlier.miss);
      if (!recent.miss && !earlier.miss) changes.push(recent.ms - earlier.ms);
    }
  }
  if (matches < 6) return {};
  const saved = earlierMisses - recentMisses;
  if (Math.abs(saved) >= Math.max(2, matches * 0.06)) {
    return { trend: saved > 0 ? "up" : "down",
      detail: earlierMisses + " → " + recentMisses + " misses over " + matches + " matched moves." };
  }
  if (changes.length < 6) return {};
  changes.sort((a, b) => a - b);
  const mid = Math.floor(changes.length / 2);
  const delta = Math.round((changes[mid] + changes[Math.floor((changes.length - 1) / 2)]) / 2);
  const trend = delta <= -30 && saved >= 0 ? "up" : delta >= 30 && saved <= 0 ? "down" : "steady";
  return { trend, detail: trend === "steady" ? "Similar results on repeated moves." :
    Math.abs(delta) + " ms " + (delta < 0 ? "faster" : "slower") + " across " + changes.length + " matched clean moves (median)." };
}

function fingerMap(rows, targets, summary) {
  const ready = summary.targets.filter(row => row.count >= 12 && row.exercises >= 2 && row.directions >= 2);
  const count = ready.reduce((total, row) => total + row.count, 0);
  const misses = ready.reduce((total, row) => total + row.misses, 0);
  return Object.fromEntries(summary.targets.map(row => {
    if (!ready.includes(row) || ready.length < 2) return [row.target, { relative: "limited" }];
    const peers = (misses - row.misses) / (count - row.count);
    const difference = peers - row.misses / row.count;
    const relative = Math.abs(difference) < 0.01 ? "even" : difference > 0 ? "above" : "below";
    const moves = rows.filter(move => targets[move.skill.split("-").at(-1)] === row.target);
    return [row.target, { relative, ...progress(moves) }];
  }));
}

function analyze({ rows, targets, config, requested, summary, attempts, context, map }) {
  // Coached rolls measure a requested technique, never spontaneous fingering.
  if (context?.includes(".rollover.")) return { notify: false, insights: { exercise: "rollover" } };
  const estimates = estimateAssignments(rows, targets, config?.assignments, requested);
  if (requested) return { bySkill: Object.fromEntries(estimates.map(item => [item.skill, { assignment: item }])) };
  const { comparable, focus, priority } = practicePriority(summary, targets);
  const signal = !map && attempts >= 12 && summary.exercises >= 12
    ? confirmedDifficulty(rows, summary, targets, comparable) : undefined;
  const assignments = estimates.slice(0, 3);
  const notes = {};
  for (const { skill, overlaps, clean, to } of assignments) {
    const zone = to.expected.replace(/([a-z])([A-Z])/gu, "$1 $2").toLowerCase();
    notes[to.expected] ??= skill.replace("-", " → ") + " · " + overlaps + " of " + clean +
      " clean moves overlapped. Both keys map to " + zone + ".";
  }
  return { priority: signal?.target ?? priority, comparable, notes, notify: !!signal,
    ...(map && { regions: fingerMap(rows, targets, summary) }),
    insights: { signal, focus, ...(assignments.length && { assignments }) } };
}
