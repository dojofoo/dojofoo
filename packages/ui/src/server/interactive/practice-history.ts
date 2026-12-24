import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { and, count, desc, eq, gte, inArray, lt, max, min, ne, or, sql } from "drizzle-orm";
import type { MdxCourse } from "@dojofoo/components/server";
import { drizzle, type NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

type Sample = { atMs: number; elapsedMs: number; miss: boolean; overlap: boolean; skills: string[] };
type Batch = { context: string; samples: Sample[] };
type Reading = Pick<typeof samples.$inferSelect, "ms" | "miss" | "overlap">;
type Exercise = { lessonId: string; challengeId: string };

function valid(input: unknown): input is Batch {
  const batch = input as Batch;
  return typeof batch?.context === "string" && /^[\w.-]{1,48}$/u.test(batch.context) &&
    Array.isArray(batch.samples) && batch.samples.length > 0 && batch.samples.length <= 16 && batch.samples.every(row =>
      Number.isSafeInteger(row?.atMs) && row.atMs >= 0 && Number.isSafeInteger(row.elapsedMs) && row.elapsedMs >= 0 &&
      typeof row.miss === "boolean" && typeof row.overlap === "boolean" &&
      Array.isArray(row.skills) && row.skills.length > 0 && row.skills.length <= 4 && new Set(row.skills).size === row.skills.length &&
      row.skills.every((label: unknown) => typeof label === "string" && /^[\w.-]{1,24}\/[\w.-]{1,48}$/u.test(label)));
}

// Coaching thresholds, not a population test. Each observation enters one
// non-overlapping window per skill. Don't reward speed bought with more slips.
const size = 8;
function summarize(rows: Reading[]) {
  const times = rows.filter(row => !row.miss).map(row => row.ms).sort((a, b) => a - b);
  const mid = Math.floor(times.length / 2);
  return { count: rows.length, misses: rows.length - times.length, overlaps: rows.filter(row => row.overlap).length,
    medianMs: times.length ? Math.round((times[mid] + times[Math.floor((times.length - 1) / 2)]) / 2) : null };
}

function compare(rows: Reading[], reference: Reading[], peers: boolean) {
  const recent = summarize(rows), baseline = summarize(reference);
  const difference = recent.misses / recent.count - baseline.misses / baseline.count;
  let change: "frequent_misses" | "more_misses" | "fewer_misses" | "persistent_delay" | "slower" | "faster" | undefined;
  if (difference >= 3 / size) change = peers ? "frequent_misses" : "more_misses";
  else if (!peers && difference <= -3 / size) change = "fewer_misses";
  else if (baseline.medianMs !== null && baseline.count - baseline.misses >= 6 && recent.medianMs !== null) {
    const median = baseline.medianMs;
    const delta = peers ? Math.max(100, median * 0.6) : Math.max(40, median * 0.25);
    const consistent = (direction: number) => rows.filter(row => !row.miss && direction * (row.ms - median) >= delta / 2).length >= 7;
    if (recent.medianMs - median >= delta && consistent(1)) change = peers ? "persistent_delay" : "slower";
    else if (!peers && difference <= 0 && median - recent.medianMs >= delta && consistent(-1)) change = "faster";
  }
  if (change) return { change, comparedWith: peers ? "other skills in group" : "previous window", baseline, recent };
}

type Signal = Exercise & NonNullable<ReturnType<typeof compare>> & {
  id: string; context: string; skill: string; at: string; review?: Exercise;
};

const attempts = sqliteTable("attempts", {
  id: text().primaryKey(), lessonId: text().notNull(), challengeId: text(), at: text().notNull(),
  metrics: text({ mode: "json" }).$type<Record<string, number | boolean>>().notNull(),
});
export type PracticeAttempt = Omit<typeof attempts.$inferSelect, "challengeId"> & { challengeId?: string };
type Coaching = NonNullable<NonNullable<MdxCourse["practice"]>["coaching"]>;
export type PracticeWatch = { mode: "gain" | "drop" | "both" | "off"; threshold: number };
export type PracticeProfile = NonNullable<ReturnType<PracticeHistory["profile"]>>["profile"];

// Keep the evidence for completed attempts separate from abandoned drills.
// Only the named observation group contributes active time.
type SkillSummary = ReturnType<typeof summarize> & { skill: string; activeMs: number };
const practiceBlocks = sqliteTable("practice_blocks", {
  id: text().primaryKey(), context: text().notNull(), since: integer().notNull(),
  skills: text({ mode: "json" }).$type<SkillSummary[]>().notNull(),
});
export type PracticeBlock = typeof practiceBlocks.$inferSelect;

function medianOf(values: number[]) {
  values.sort((a, b) => a - b);
  return values.length ? Math.round((values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2) : null;
}

// Newest first. Never split one attempt between comparison windows.
function comparePractice(skill: string, blocks: SkillSummary[][]) {
  const windows: SkillSummary[][] = [[], []];
  const peers: number[] = [];
  let activeMs = 0, index = 0;
  for (const block of blocks) {
    const window = windows[index];
    const prior = window.length;
    for (const item of block) {
      activeMs += item.activeMs;
      if (item.skill === skill) window.push(item);
      else if (item.medianMs !== null) peers.push(item.medianMs);
    }
    // Keep looking back through short drills until the two windows span
    // enough active practice, ending on an attempt that used this skill.
    if (window.length === prior || window.length < 2 || window.reduce((n, item) => n + item.count, 0) < 3) continue;
    if (index === 1 && activeMs < 20_000) continue;
    if (++index === 2) break;
  }
  if (index < 2) return;
  const [recent, earlier] = windows.map(rows => ({
    attempts: rows.length, count: rows.reduce((n, row) => n + row.count, 0),
    misses: rows.reduce((n, row) => n + row.misses, 0),
    medianMs: medianOf(rows.flatMap(row => row.medianMs === null ? [] : [row.medianMs])),
    affected: rows.filter(row => row.misses > 0).length,
    activeMs: rows.reduce((n, row) => n + row.activeMs, 0),
  }));
  const before = earlier.misses / earlier.count, now = recent.misses / recent.count;
  const typicalMs = peers.length >= 12 ? medianOf(peers) : null;
  const evidence = { skill, activeMs, earlier, recent, typicalMs };
  const latest = windows[0][0];
  if (latest.misses && before >= 0.2 && now >= 0.2 && now >= before - 0.05 && recent.affected >= 2) {
    return { ...evidence, reason: "persistent_misses" as const };
  }
  if (typicalMs !== null && earlier.medianMs !== null && recent.medianMs !== null && latest.medianMs !== null &&
      earlier.count - earlier.misses >= 3 && recent.count - recent.misses >= 3 &&
      Math.min(earlier.medianMs, recent.medianMs, latest.medianMs) >= typicalMs + Math.max(80, typicalMs * 0.4) &&
      recent.medianMs >= earlier.medianMs * 0.9 && now >= before) {
    return { ...evidence, reason: "persistent_delay" as const };
  }
  return { ...evidence, reason: undefined };
}

// A learner may ask about progress after changing exercises. Compare each
// direction at its most recent appearance, without sending extra notices.
function progressSummary(blocks: SkillSummary[][]) {
  const seen = new Map<string, { first: number; attempts: number }>();
  let observations = 0;
  for (const [i, block] of blocks.entries()) for (const row of block) {
    observations += row.count;
    const item = seen.get(row.skill) ?? { first: i, attempts: 0 };
    item.attempts++;
    seen.set(row.skill, item);
  }
  const priorities = [], gains = [];
  let comparable = 0;
  for (const [skill, { first, attempts }] of seen) {
    if (attempts < 4) continue;
    const result = comparePractice(skill, blocks.slice(first));
    if (!result) continue;
    comparable++;
    const { earlier, recent } = result;
    const accuracyGain = earlier.misses / earlier.count - recent.misses / recent.count;
    if (result.reason) priorities.push(result);
    else if (accuracyGain >= 0.2 && !recent.misses ||
      accuracyGain >= 0 && earlier.count - earlier.misses >= 3 && recent.count - recent.misses >= 3 &&
      earlier.medianMs && recent.medianMs && earlier.medianMs - recent.medianMs >= Math.max(30, earlier.medianMs * 0.1)) {
      gains.push(result);
    }
  }
  return { attempts: blocks.length, skills: seen.size, observations, comparable,
    priorities: priorities.slice(0, 3), gains: gains.slice(0, 3) };
}

const samples = sqliteTable("samples", {
  context: text().notNull(), category: text().notNull(), skill: text().notNull(), seq: integer().notNull(),
  lessonId: text().notNull(), challengeId: text().notNull(), atMs: integer().notNull(), ms: integer().notNull(),
  miss: integer({ mode: "boolean" }).notNull(), overlap: integer({ mode: "boolean" }).notNull(),
});
const signals = sqliteTable("signals", {
  seq: integer().primaryKey(), id: text().notNull().unique(),
  payload: text({ mode: "json" }).$type<Signal>().notNull(),
  pending: integer({ mode: "boolean" }).notNull().default(true),
});

const runSchema = `CREATE TABLE IF NOT EXISTS attempts (
  id TEXT PRIMARY KEY, lessonId TEXT NOT NULL, challengeId TEXT, at TEXT NOT NULL, metrics TEXT NOT NULL
)`;
const skillSchema = `CREATE TABLE IF NOT EXISTS samples (
    context TEXT, category TEXT, skill TEXT, seq INTEGER, lessonId TEXT NOT NULL, challengeId TEXT NOT NULL,
    atMs INTEGER NOT NULL, ms INTEGER NOT NULL, miss INTEGER NOT NULL, overlap INTEGER NOT NULL,
    PRIMARY KEY(context, category, skill, seq)
  );
  CREATE INDEX IF NOT EXISTS peers ON samples(context, category, atMs DESC);
  CREATE TABLE IF NOT EXISTS signals (
    seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, payload TEXT NOT NULL, pending INTEGER NOT NULL DEFAULT 1
  );`;

// Only the host opens databases. Course code supplies bounded observations,
// never SQL, paths, learner IDs, coaching text or a performance verdict.
export class PracticeHistory {
  constructor(private readonly prefix: string, private readonly skillFile = prefix + ".skills.sqlite") {}

  private write(store: "attempts" | "skills", work: (db: NodeSQLiteDatabase) => number | void) {
    mkdirSync(dirname(this.prefix), { recursive: true });
    const db = drizzle(store === "skills" ? this.skillFile : this.prefix + ".attempts.sqlite");
    try {
      db.$client.exec(store === "attempts" ? runSchema : skillSchema);
      return db.transaction(() => work(db), { behavior: "immediate" });
    } finally { db.$client.close(); }
  }

  // Adopt only raw observations from the last revision-scoped database.
  // Never import a second copy, old notices or assignments into a new revision.
  inherit(file: string) {
    if (!existsSync(file) || existsSync(this.skillFile)) return;
    this.write("skills", db => {
      db.run(sql`ATTACH DATABASE ${file} AS previous`);
      db.run(sql`INSERT OR IGNORE INTO samples SELECT * FROM previous.samples`);
    });
  }

  lastContext(group: string) {
    if (!existsSync(this.skillFile)) return;
    const db = drizzle({ connection: { path: this.skillFile, readOnly: true } });
    try {
      return db.select({ context: samples.context }).from(samples).where(eq(samples.category, group))
        .orderBy(desc(samples.atMs)).limit(1).get()?.context;
    } finally { db.$client.close(); }
  }

  // Compare equal-sized, nonoverlapping samples. Preserve the actual time
  // span so a short burst cannot be mistaken for improvement over days.
  timeline(context: string, group: string, skill: string, maxMs = 2000) {
    if (!existsSync(this.skillFile)) return;
    const db = drizzle({ connection: { path: this.skillFile, readOnly: true } });
    try {
      const match = and(eq(samples.context, context), eq(samples.category, group), eq(samples.skill, skill),
        gte(samples.ms, 1), lt(samples.ms, maxMs + 1));
      const total = db.select({ n: count() }).from(samples).where(match).get()!.n;
      if (!total) return;
      const window = total < 16 ? total : Math.min(32, Math.floor(total / 2));
      const read = (recent: boolean) => {
        const rows = db.select().from(samples).where(match)
          .orderBy(recent ? desc(samples.atMs) : samples.atMs, recent ? desc(samples.seq) : samples.seq).limit(window).all();
        const times = rows.map(row => row.atMs);
        return { ...summarize(rows), fromMs: Math.min(...times), toMs: Math.max(...times) };
      };
      return { total, earlier: total >= 16 ? read(false) : undefined, recent: read(true) };
    } finally { db.$client.close(); }
  }

  // Only surface course-defined alternatives with a repeated signal. Use
  // the same recent window and peer comparison as the observation stream.
  related(context: string, group: string, candidates: string[]) {
    if (!candidates.length || !existsSync(this.skillFile)) return [];
    const db = drizzle({ connection: { path: this.skillFile, readOnly: true } });
    try {
      const rows = db.select().from(samples).where(and(eq(samples.context, context), eq(samples.category, group),
        gte(samples.ms, 1), lt(samples.ms, 2001))).orderBy(desc(samples.atMs)).limit(4096).all();
      return candidates.flatMap(skill => {
        const recent = rows.filter(row => row.skill === skill).slice(0, size);
        if (recent.length < size || new Set(recent.map(row => row.lessonId + "/" + row.challengeId)).size < 2) return [];
        const peers = rows.filter(row => row.skill !== skill).slice(0, size * 4);
        const signal = peers.length >= size && compare(recent, peers, true);
        return signal ? [{ skill, ...signal }] : [];
      }).sort((a, b) => b.recent.misses - a.recent.misses || (b.recent.medianMs ?? 0) - (a.recent.medianMs ?? 0));
    } finally { db.$client.close(); }
  }

  // Keep the bounded input separate from the summary visible in chat.
  review(context: string, group: string, targets: Record<string, string>, recovery = false, custom = false, map?: { lessonIds?: string[] }) {
    if (!existsSync(this.skillFile)) return;
    const db = drizzle({ connection: { path: this.skillFile, readOnly: true } });
    try {
      const rows = db.select().from(samples).where(and(eq(samples.context, context), eq(samples.category, group),
        map?.lessonIds && inArray(samples.lessonId, map.lessonIds),
        gte(samples.ms, 1), lt(samples.ms, 2001))).orderBy(desc(samples.atMs)).limit(4096).all();
      const groups = new Map<string, typeof rows>();
      for (const row of rows) {
        const key = row.skill.split("-").at(-1)!;
        const name = targets[key];
        if (typeof name !== "string" || !/^[\w.-]{1,48}$/u.test(name)) continue;
        if (!groups.has(name)) groups.set(name, []);
        groups.get(name)!.push(row);
      }
      const exercises = (list: typeof rows) => new Set(list.map(row => row.lessonId + "/" + row.challengeId)).size;
      const summary = Array.from(groups, ([target, list]) => {
        const missed = list.filter(row => row.miss);
        const directions = new Map<string, typeof rows>();
        for (const row of list) {
          if (!directions.has(row.skill)) directions.set(row.skill, []);
          directions.get(row.skill)!.push(row);
        }
        const examples = Array.from(directions, ([skill, observations]) => ({
          skill, ...summarize(observations), exercises: exercises(observations),
        }));
        const difficult = examples.filter(item => item.misses >= 2 && item.count >= 4)
          .sort((a, b) => b.misses - a.misses || b.count - a.count)[0];
        const reliable = examples.filter(item => !item.misses && item.count >= 5 && item.exercises >= 2)
          .sort((a, b) => b.count - a.count)[0];
        return { target, ...summarize(list), exercises: exercises(list), missedExercises: exercises(missed),
          directions: examples.length, difficult, reliable,
          representative: examples.sort((a, b) => (map ? b.misses - a.misses : 0) || b.count - a.count)[0] };
      }).sort((a, b) => b.count - a.count).slice(0, 16);
      // Preserve the aggregate review for existing courses with no analysis hook.
      const comparable = custom ? [] : summary.filter(row => row.count >= 24 && row.exercises >= 4 && row.directions >= 3);
      const priority = comparable.filter(row => {
        const peers = comparable.filter(other => other !== row);
        const rate = peers.reduce((n, other) => n + other.misses, 0) / peers.reduce((n, other) => n + other.count, 0);
        return peers.length >= 2 && row.missedExercises >= 3 && row.misses / row.count >= Math.max(rate * 2, rate + 0.02);
      }).sort((a, b) => b.misses / b.count - a.misses / a.count)[0];
      // Courses can supply end-to-end recovery times for the same skill.
      // Keep them out of the clean distribution and out of active practice time.
      const costs = recovery && rows.length ? this.recoveryCosts(db, context, group, rows) : [];
      const focus = custom ? undefined : costs.find(item => item.exercises >= 2 && item.extraMs > 0);
      return { rows, summary: { context, fromMs: rows.at(-1)?.atMs, toMs: rows[0]?.atMs, observations: rows.length, exercises: exercises(rows), targets: summary,
        comparable: comparable.map(row => row.target),
        priority: (focus && targets[focus.skill.split("-").at(-1)!]) || priority?.target,
        ...(recovery && { recoveries: costs.slice(0, 5), focus: focus?.skill }) } };
    } finally { db.$client.close(); }
  }

  private recoveryCosts(db: NodeSQLiteDatabase, context: string, group: string, rows: (typeof samples.$inferSelect)[]) {
    const recent = (suffix: string) => db.select().from(samples).where(and(eq(samples.context, context),
      eq(samples.category, group + suffix), gte(samples.atMs, rows.at(-1)!.atMs)))
      .orderBy(desc(samples.atMs)).limit(4096).all();
    const groups = new Map<string, { repaired: typeof rows; clean: number[]; counts: Map<string, number> }>();
    for (const row of recent(".recovery")) {
      if (row.ms <= 0 || row.ms > 10_000 || row.miss) continue;
      if (!groups.has(row.skill)) groups.set(row.skill, { repaired: [], clean: [], counts: new Map() });
      groups.get(row.skill)!.repaired.push(row);
    }
    if (!groups.size) return [];
    for (const row of rows) if (!row.miss) groups.get(row.skill)?.clean.push(row.ms);
    for (const row of recent(".variants")) {
      const sep = row.skill.indexOf(".");
      if (sep < 1) continue;
      const counts = groups.get(row.skill.slice(0, sep))?.counts;
      const label = row.skill.slice(sep + 1);
      if (counts) counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return [...groups].flatMap(([skill, { repaired, clean, counts }]) => {
      if (clean.length < 3) return [];
      const cleanMs = medianOf(clean)!;
      return [{ skill, cleanMs, correctedMs: medianOf(repaired.map(row => row.ms)), corrections: repaired.length,
        exercises: new Set(repaired.map(row => row.lessonId + "/" + row.challengeId)).size,
        extraMs: repaired.reduce((total, row) => total + Math.max(0, row.ms - cleanMs), 0),
        variants: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3) }];
    }).sort((a, b) => b.extraMs - a.extraMs);
  }

  // The host keeps six recent results for resuming. Backfill that small window
  // on the next save, including results from before the course opted in.
  saveAttempts(recent: PracticeAttempt[], persist: () => void, block?: PracticeBlock) {
    this.write("attempts", db => {
      db.insert(attempts).values(recent).onConflictDoNothing().run();
      if (block) {
        db.run(sql`CREATE TABLE IF NOT EXISTS practice_blocks (
          id TEXT PRIMARY KEY, context TEXT NOT NULL, since INTEGER NOT NULL, skills TEXT NOT NULL
        )`);
        db.run(sql`CREATE UNIQUE INDEX IF NOT EXISTS by_context ON practice_blocks(context, since DESC)`);
        db.insert(practiceBlocks).values(block).onConflictDoNothing().run();
      }
      persist();
    });
  }

  record(values: unknown, exercise: Exercise, results: Record<string, string>, localOnly = false, summariesOnly = false) {
    if (!valid(values)) throw new Error("Invalid practice observations.");
    const { context } = values;
    return this.write("skills", db => {
      let changes = 0;
      for (const sample of values.samples) for (const label of sample.skills) {
        const [category, skill] = label.split("/");
        const group = and(eq(samples.context, context), eq(samples.category, category));
        const series = and(group, eq(samples.skill, skill));
        const last = db.select({ seq: samples.seq }).from(samples).where(series).orderBy(desc(samples.seq)).limit(1).get();
        const seq = (last?.seq ?? 0) + 1;
        db.insert(samples).values({ ...exercise, context, category, skill, seq,
          atMs: sample.atMs, ms: sample.elapsedMs, miss: sample.miss, overlap: sample.overlap }).run();
        if (summariesOnly || seq % size) continue;
        const reading = { ms: samples.ms, miss: samples.miss, overlap: samples.overlap };
        const rows = db.select(reading).from(samples).where(series).orderBy(desc(samples.seq)).limit(size * 2).all();
        const initial = seq === size;
        const reference = initial ? db.select(reading).from(samples).where(and(group, ne(samples.skill, skill)))
          .orderBy(desc(samples.atMs)).limit(size * 3).all() : rows.slice(size);
        if (initial && reference.length < size * 2) continue;
        const trend = compare(rows.slice(0, size), reference, initial);
        if (!trend) continue;
        const review = db.select({ lessonId: samples.lessonId, challengeId: samples.challengeId }).from(samples)
          .where(and(series, or(ne(samples.lessonId, exercise.lessonId), ne(samples.challengeId, exercise.challengeId))))
          .groupBy(samples.lessonId, samples.challengeId).orderBy(desc(count()), desc(max(samples.seq))).all()
          .find(item => results[item.lessonId + "/" + item.challengeId]);
        const event: Signal = { id: randomUUID(), at: new Date().toISOString(), ...exercise,
          context, skill: label, ...trend, ...(review && { review }) };
        db.insert(signals).values({ id: event.id, payload: event, pending: !localOnly }).run();
        if (!localOnly) changes++;
      }
      return changes;
    });
  }

  // Return only summaries for skills observed in this exercise. Earlier lessons
  // in the same context count, but no part of the current attempt does.
  baselines(attempt: PracticeAttempt, evidence: unknown) {
    const { compare, context, since, records } = (evidence ?? {}) as Record<string, unknown>;
    if (!attempt.challengeId || typeof compare !== "string" || !/^[\w.-]{1,24}$/u.test(compare) ||
        typeof context !== "string" || !/^[\w.-]{1,48}$/u.test(context) ||
        typeof since !== "number" || !Number.isSafeInteger(since) || since < 0 || since > Date.now()) return;
    const file = this.skillFile;
    if (!existsSync(file)) return [];
    const db = drizzle({ connection: { path: file, readOnly: true } });
    try {
      const group = and(eq(samples.context, context), eq(samples.category, compare));
      const current = db.selectDistinct({ skill: samples.skill }).from(samples).where(and(group,
        eq(samples.lessonId, attempt.lessonId), eq(samples.challengeId, attempt.challengeId), gte(samples.atMs, since))).limit(128).all();
      return current.map(({ skill }) => {
        const rows = db.select({ ms: samples.ms, miss: samples.miss, overlap: samples.overlap }).from(samples)
          .where(and(group, eq(samples.skill, skill), lt(samples.atMs, since))).orderBy(desc(samples.seq)).limit(size * 2).all();
        const bestMs = records === true ? db.select({ best: min(samples.ms) }).from(samples)
          .where(and(group, eq(samples.skill, skill), lt(samples.atMs, since), eq(samples.miss, false), gte(samples.ms, 1))).get()?.best : undefined;
        return { skill, ...summarize(rows), ...(bestMs != null && { bestMs }) };
      });
    } finally { db.$client.close(); }
  }

  // Compare only like attempts. The course supplies the cohort and target counts.
  // Query before saving so the new result cannot influence its own baseline.
  profile(attempt: PracticeAttempt, evidence: unknown, rule: Coaching, watch: PracticeWatch) {
    const { context, counts, since } = (evidence ?? {}) as Record<string, unknown>;
    const { cohort } = attempt.metrics;
    const score = attempt.metrics[rule.metric], quality = attempt.metrics[rule.quality];
    if (typeof context !== "string" || !/^[\w.-]{1,48}$/u.test(context) || typeof since !== "number" ||
        !Number.isSafeInteger(since) || since < 0 || since > Date.now() || typeof score !== "number" || score <= 0 ||
        typeof quality !== "number" || typeof cohort !== "number" || !Number.isSafeInteger(cohort) ||
        !counts || typeof counts !== "object" || Array.isArray(counts) || Object.keys(counts).length > 96 ||
        Object.entries(counts).some(([key, n]) => !/^[\w.-]{1,24}$/u.test(key) || !Number.isSafeInteger(n) || n < 1 || n > 10000)) return;
    const mostUsed = Object.entries(counts).map(([skill, count]) => ({ skill, count: Number(count) }))
      .sort((a, b) => b.count - a.count).slice(0, 10);
    const previous: number[] = [];
    let personalBest: { previous: number; score: number } | undefined;
    const blocks: SkillSummary[][] = [];
    const file = this.prefix + ".attempts.sqlite";
    if (existsSync(file)) {
      const db = drizzle({ connection: { path: file, readOnly: true } });
      try {
        if (rule.encouragement && attempt.challengeId && quality >= rule.minimum) {
          // A first pass sets the baseline. Compare only the same challenge and cohort.
          const best = db.select({ score: sql`max(json_extract(${attempts.metrics}, ${"$." + rule.metric}))`.mapWith(Number) })
            .from(attempts).where(and(eq(attempts.lessonId, attempt.lessonId), eq(attempts.challengeId, attempt.challengeId),
              eq(sql<number>`json_extract(${attempts.metrics}, '$.cohort')`, cohort),
              gte(sql<number>`json_extract(${attempts.metrics}, ${"$." + rule.quality})`, rule.minimum))).get()?.score;
          if (typeof best === "number" && best > 0 && score > best) personalBest = { previous: best, score };
        }
        if (rule.stalls && db.get(sql`SELECT 1 FROM sqlite_master WHERE type='table' AND name='practice_blocks'`)) {
          const history = db.select({ skills: practiceBlocks.skills }).from(practiceBlocks)
            .where(and(eq(practiceBlocks.context, context), lt(practiceBlocks.since, since)))
            .orderBy(desc(practiceBlocks.since)).limit(63).all();
          for (const row of history) blocks.push(row.skills);
        }
        const history = db.select({ metrics: attempts.metrics }).from(attempts)
          .where(eq(sql<number>`json_extract(${attempts.metrics}, '$.cohort')`, cohort)).orderBy(desc(attempts.at)).limit(5).all();
        for (const { metrics } of history) {
          const value = metrics[rule.metric];
          if (typeof value === "number" && value > 0) previous.push(value);
        }
      } finally { db.$client.close(); }
    }
    const median = previous.length === 5 ? [...previous].sort((a, b) => a - b)[2] : undefined;
    const stable = median !== undefined && previous.filter(n => Math.abs(n - median) <= median * 0.125).length >= 4;
    const delta = median ? (score - median) * 100 / median : 0;
    const change = !stable || watch.mode === "off" ? undefined
      : watch.mode !== "drop" && quality >= rule.minimum && delta >= watch.threshold ? "gain"
      : watch.mode !== "gain" && delta <= -watch.threshold ? "drop" : undefined;
    const groups = new Map<string, Reading[]>(), current = new Map<string, Reading[]>();
    const skills = this.skillFile;
    if (existsSync(skills)) {
      const db = drizzle({ connection: { path: skills, readOnly: true } });
      try {
        const rows = db.select().from(samples).where(and(eq(samples.context, context), eq(samples.category, rule.group)))
          .orderBy(desc(samples.atMs)).limit(512).all();
        for (const row of rows) {
          const recent = row.atMs >= since && row.lessonId === attempt.lessonId && row.challengeId === attempt.challengeId;
          for (const bucket of recent ? [groups, current] : [groups]) {
            const list = bucket.get(row.skill) ?? [];
            list.push(row);
            bucket.set(row.skill, list);
          }
        }
      } finally { db.$client.close(); }
    }
    const combinations = Array.from(groups, ([skill, rows]) => ({ skill, ...summarize(rows),
      inAttempt: summarize(current.get(skill) ?? []) })).sort((a, b) => b.inAttempt.count - a.inAttempt.count || b.count - a.count);
    const clean = new Map<string, number>();
    if (rule.stalls) {
      for (const previous of blocks) for (const row of previous) {
        if (row.misses || !row.activeMs) continue;
        clean.set(row.skill, (clean.get(row.skill) ?? 0) + 1);
      }
    }
    const strongest = combinations.filter(row => row.count >= 5 && row.misses / row.count <= 0.05 &&
      (!rule.stalls || (clean.get(row.skill) ?? 0) >= 2))
      .sort((a, b) => a.medianMs! - b.medianMs!).slice(0, 5);
    const measured: SkillSummary[] = [];
    if (rule.stalls) for (const [skill, rows] of current) {
      const active = rows.filter(row => row.ms <= 2000);
      if (active.length) measured.push({ skill, ...summarize(active), activeMs: active.reduce((n, row) => n + row.ms, 0) });
    }
    const block = measured.length ? { id: attempt.id, context, since, skills: measured } : undefined;
    if (block) blocks.unshift(block.skills);
    const comparisons = measured.map(row => comparePractice(row.skill, blocks)).filter(row => !!row);
    const stall = comparisons.filter(row => row.reason)
      .sort((a, b) => b.recent.misses - a.recent.misses || (b.recent.medianMs ?? 0) - (a.recent.medianMs ?? 0) ||
        a.skill.localeCompare(b.skill))[0];
    // Repeated, accurate, stable work is a cue to vary the context, never a diagnosis.
    const steady = rule.encouragement && !stall ? comparisons.find(({ skill, earlier, recent }) =>
      (clean.get(skill) ?? 0) >= 4 && earlier.count + recent.count >= 16 && !earlier.misses && !recent.misses &&
      earlier.medianMs && recent.medianMs && Math.abs(recent.medianMs - earlier.medianMs) <= 0.1 * earlier.medianMs) : undefined;
    if (stall) combinations.sort((a, b) => Number(b.skill === stall.skill) - Number(a.skill === stall.skill));
    const coverage = rule.stalls ? {
      observations: measured.reduce((n, row) => n + row.count, 0), skills: measured.length,
      activeMs: measured.reduce((n, row) => n + row.activeMs, 0), comparable: comparisons.length,
    } : undefined;
    const profile = { id: attempt.id, at: attempt.at, lessonId: attempt.lessonId, challengeId: attempt.challengeId, context,
      metric: rule.metric, score, quality, previous, median, stable, change, mostUsed, combinations: combinations.slice(0, 16),
      strongest, coverage, stall, steady, personalBest,
      progress: rule.encouragement && rule.stalls ? progressSummary(blocks) : undefined };
    return { profile, block };
  }

  signals(pending: boolean): Signal[] {
    const file = this.skillFile;
    if (!existsSync(file)) return [];
    const db = drizzle({ connection: { path: file, readOnly: true } });
    try {
      return db.select({ payload: signals.payload }).from(signals).where(pending ? eq(signals.pending, true) : undefined)
        .orderBy(pending ? signals.seq : desc(signals.seq)).limit(pending ? 12 : 6).all().map(row => row.payload);
    } finally { db.$client.close(); }
  }

  acknowledge(ids: Set<string>) {
    this.write("skills", db => {
      db.update(signals).set({ pending: false }).where(inArray(signals.id, [...ids])).run();
    });
  }
}
