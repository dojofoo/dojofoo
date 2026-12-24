import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

// Author-run tests of our own source. Expose the same entry point as the
// sandbox without importing the app or requiring a student profile.
const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8")
const source = read("measurements.js") + "\nexport { analyze }"
const { analyze } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"))
const index = JSON.parse(read("sequences.json"))

function moves(skill, n, overlaps = n, exercises = 2, extra = {}) {
  return Array.from({ length: n }, (_, i) => ({
    skill, ms: 120, miss: false, overlap: i < overlaps, lessonId: "home", challengeId: "line" + i % exercises, ...extra,
  }))
}
function review(rows, options = {}, layout = index.QWERTY) {
  return analyze({ rows, targets: layout.targets, config: layout.analysis, summary: { targets: [], exercises: 0 },
    attempts: 0, ...options })
}
const predict = rows => review(rows, { requested: ["B-R"] }).bySkill["B-R"]?.assignment

for (const [name, layout] of Object.entries(index)) {
  test(name + " covers each directed pair of distinct unshifted keys", () => {
    const keys = Object.keys(layout.analysis.assignments.priors)
    assert.equal(keys.length, name === "QWERTZ" ? 45 : 46)
    const requested = keys.flatMap(a => keys.filter(b => b !== a).map(b => a + "-" + b))
    const bySkill = {}
    for (let i = 0; i < requested.length; i += 8) {
      const group = requested.slice(i, i + 8)
      const rows = group.flatMap(skill => moves(skill, 3))
      Object.assign(bySkill, review(rows, { requested: group }, layout).bySkill)
      const clean = review(group.flatMap(skill => moves(skill, 4, 0)), {}, layout)
      assert.equal(clean.insights.assignments, undefined)
    }
    for (const skill of requested) {
      const { assignment } = bySkill[skill]
      const [a, b] = skill.split("-")
      assert.equal(assignment.likelyAlternate, layout.targets[a] === layout.targets[b], skill)
      for (const endpoint of [assignment.from, assignment.to]) {
        const mass = Object.values(endpoint.probabilities).reduce((a, b) => a + b, 0)
        assert.ok(Math.abs(mass - 1) < 1e-8, skill)
      }
    }
  })
}

test("slips, stale holds, returns and non-candidate keys supply no evidence for B-R", () => {
  assert.equal(predict(moves("R-B", 5)), undefined)
  for (const skill of ["B-B", "ShiftB-R", "Space-R"]) {
    assert.deepEqual(review(moves(skill, 5), { requested: [skill] }).bySkill, {})
  }
  for (const extra of [{ miss: true }, { ms: 0 }, { ms: 401 }]) {
    assert.equal(predict(moves("B-R", 4, 4, 2, extra)), undefined)
  }
  assert.equal(predict(moves("B-R", 3, 3, 2, { ms: 400 })).likelyAlternate, true)
})

test("repetition across exercises is required, and a roll alone never prompts coaching", () => {
  for (const rows of [moves("B-R", 1), moves("B-R", 10, 10, 1), moves("B-R", 4, 2)]) {
    assert.equal(predict(rows).likelyAlternate, false)
    assert.equal(review(rows).insights.assignments, undefined)
  }
  const rows = moves("B-R", 4)
  const result = review(rows, { attempts: 20, summary: { targets: [], exercises: 20 } })
  assert.equal(result.insights.assignments[0].skill, "B-R")
  assert.equal(result.notify, false)
  assert.equal(result.priority, undefined)
})

test("other partners can change either endpoint and later habits can displace earlier evidence", () => {
  const br = moves("B-R", 4)
  const usual = predict(br)
  assert.ok(predict([...br, ...moves("B-F", 5)]).from.probabilities.RightIndex > usual.from.probabilities.RightIndex)
  assert.ok(predict([...br, ...moves("R-F", 5)]).to.probabilities.LeftMiddle > usual.to.probabilities.LeftMiddle)
  assert.ok(predict(moves("B-R", 4, 0)).differentProbability < usual.differentProbability)
  assert.equal(predict([...moves("B-R", 12, 0, 12, { lessonId: "later" }), ...br]).likelyAlternate, false)
})

const background = moves("A-S", 200, 0, 12, { lessonId: "earlier" })

test("only repeated difficulty in a sufficiently broad sample warrants a private review", () => {
  const targets = ["LeftIndex", "RightIndex", "LeftRing"].map((target, i) => ({
    target, count: 24, exercises: 4, directions: 3, missedExercises: i ? 1 : 3, misses: i ? 1 : 4,
  }))
  const repeated = moves("B-R", 8, 0, 4).map((row, i) => ({ ...row, miss: i < 3 }))
  const check = (patch, attempts = 12, exercises = 12) => review([...repeated, ...background], { attempts, summary: {
    exercises, targets: [{ ...targets[0], ...patch }, ...targets.slice(1)],
  } })
  assert.equal(check({}).priority, "LeftIndex")
  assert.equal(check({}).notify, true)
  assert.equal(check({}).insights.signal.skill, "B-R")
  assert.equal(check({}, 11).notify, false)
  assert.equal(check({}, 12, 11).notify, false)
  for (const patch of [{ count: 23 }, { directions: 2 }, { exercises: 3 }]) {
    assert.equal(check(patch).notify, false)
  }
})

test("time lost to corrections must recur before it becomes the practice focus", () => {
  const summary = { targets: [], exercises: 12, recoveries: [
    { skill: "B-R", extraMs: 1800, exercises: 1 },
    { skill: "B-W", extraMs: 600, exercises: 2 },
    { skill: "T-C", extraMs: 0, exercises: 3 },
  ] }
  const result = review([], { attempts: 12, summary })
  assert.equal(result.insights.focus, "B-W")
  assert.equal(result.priority, "LeftRing")
  assert.equal(result.notify, false)
})

const enough = { attempts: 12, summary: { exercises: 12, targets: [
  { target: "LeftIndex", count: 40, exercises: 8, directions: 4, missedExercises: 4, misses: 5 },
] } }

test("quiet after an isolated mistake, a single hard line, recovery, or moving on", () => {
  const miss = moves("B-R", 3, 0, 3, { miss: true })
  const clean = moves("B-R", 5, 0)
  const alerts = rows => review([...rows, ...background], enough).notify
  assert.equal(alerts([...miss, ...clean]), true)
  assert.equal(alerts([...clean, ...miss]), false)
  assert.equal(alerts([...miss.slice(0, 1), ...clean, ...clean]), false)
  assert.equal(alerts(moves("B-R", 8, 0, 1, { miss: true })), false)
  assert.equal(alerts([...moves("A-S", 4, 0, 4, { lessonId: "later" }), ...miss, ...clean]), false)
})

test("scattered slips raise the bar for unsolicited help while a concentrated problem still qualifies", () => {
  const direction = count => moves("B-R", 8, 0, 4).map((row, i) => ({ ...row, miss: i < count }))
  const scattered = background.map((row, i) => ({ ...row, miss: i % 20 === 0 }))
  assert.equal(review(direction(8), enough).notify, false)
  assert.equal(review([...direction(3), ...background], enough).notify, true)
  assert.equal(review([...direction(3), ...scattered], enough).notify, false)
  assert.equal(review([...direction(6), ...scattered], enough).insights.signal.skill, "B-R")
})

test("compare delays against the same direction, never a naturally faster neighbour", () => {
  const recent = moves("B-R", 8, 0, 4, { ms: 310 })
  const earlier = moves("B-R", 8, 0, 3, { ms: 180 })
  const result = review([...recent, ...earlier], enough)
  assert.equal(result.notify, true)
  assert.equal(result.insights.signal.reason, "sustained_delay")
  assert.equal(result.insights.signal.baselineMs, 180)
  assert.equal(review([...recent, ...recent], enough).notify, false)
  assert.equal(review([...recent, ...moves("R-B", 12)], enough).notify, false)
  assert.equal(review([...earlier.slice(0, 3), ...recent, ...earlier], enough).notify, false)
})

test("an intentional rollover exercise cannot change inferred finger use or suggest practice", () => {
  const result = review(moves("B-R", 12), { ...enough, context: "QWERTY.rollover.guided" })
  assert.equal(result.notify, false)
  assert.equal(result.insights.assignments, undefined)
})
