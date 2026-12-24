// Authoring only. Replay synthetic first passes through the course hook.
// Count opportunities for private review before cooldowns or agent decisions.
import { readFileSync } from "node:fs"

const source = readFileSync(new URL("./measurements.js", import.meta.url), "utf8") + "\nexport { analyze }"
const { analyze } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"))

function summarize(rows, targets) {
  const zones = new Map(), exercises = new Set()
  for (const row of rows) {
    const target = targets[row.skill.split("-").at(-1)]
    const exercise = row.lessonId + "/" + row.challengeId
    exercises.add(exercise)
    if (!zones.has(target)) zones.set(target, { target, count: 0, misses: 0,
      directions: new Set(), exercises: new Set(), missedExercises: new Set() })
    const zone = zones.get(target)
    zone.count++
    zone.directions.add(row.skill)
    zone.exercises.add(exercise)
    if (row.miss) {
      zone.misses++
      zone.missedExercises.add(exercise)
    }
  }
  return { exercises: exercises.size, targets: [...zones.values()].map(zone => ({
    ...zone, directions: zone.directions.size, exercises: zone.exercises.size, missedExercises: zone.missedExercises.size,
  })) }
}

function replay(lines, { targets, analysis }, seed, rate, focus, focusRate) {
  const contexts = new Map(), signals = new Set()
  for (const [i, line] of lines.entries()) {
    const { lesson, guide, skills } = line
    if (!contexts.has(guide)) contexts.set(guide, { rows: [], attempts: 0 })
    const context = contexts.get(guide)
    const { rows } = context
    let wrong = false, observed = false
    for (const skill of skills) {
      if (!skill) { wrong = false; continue }
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const miss = seed / 4294967296 < (skill === focus ? focusRate : rate)
      // The key following an uncorrected mistake starts from a different origin.
      if (!wrong) {
        rows.push({ lessonId: lesson, challengeId: line.id, skill, ms: 300, miss, overlap: false })
        observed = true
      }
      wrong = miss
    }
    if (observed) context.attempts++
    if (rows.length > 4096) rows.splice(0, rows.length - 4096)
    if (lines[i + 1]?.lesson === lesson) continue
    const review = analyze({ rows: rows.slice().reverse(), targets, config: analysis,
      attempts: context.attempts, summary: summarize(rows, targets) })
    if (review.notify) signals.add(review.insights.signal.skill)
  }
  return signals
}

export function simulate(layout, prompts, movement, catalog) {
  const lines = prompts.filter(p => !p.optional).map(({ lesson, id, guide, line }) => {
    const keys = [...line].map(letter => movement(letter, layout).key)
    const skills = keys.slice(1).map((key, i) => key === "Space" || keys[i] === "Space" ? null : keys[i] + "-" + key)
    return { lesson, id, guide, skills }
  })
  const focus = layout === "QWERTZ (DE)" ? "E-N" : "T-H"
  for (const [rate, skill, probability, seed, runs] of [
    [0, null, 0, 0, 1], [0.02, null, 0, 8224, 32], [0.05, null, 0, 8224, 32],
    [0.02, focus, 0.5, 8256, 32], [0, "B-W", 1, 0, 1],
  ]) {
    let detected = 0, other = 0
    for (let i = 0; i < runs; i++) {
      const signals = replay(lines, catalog, seed + i, rate, skill, probability)
      if (signals.delete(skill)) detected++
      if (signals.size) other++
    }
    console.log(layout, rate * 100 + "% scattered", skill ? skill + " " + probability * 100 + "% detected in " + detected + "/" + runs : "",
      "other directions flagged in", other + "/" + runs, "passes")
  }
}
