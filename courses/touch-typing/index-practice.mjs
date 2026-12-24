// Authoring only. Run from the checkout after changing the drills or layouts.
// Only the author runs the generator. Learners install the resulting index.
import { createRequire } from "node:module"
import { resolve } from "node:path"
import { readFileSync, writeFileSync } from "node:fs"
const root = import.meta.dirname
// Prefer author-installed tools. In the workspace, reuse the same public
// packages as the CLI and the local app, even for an external course folder.
const require = createRequire(import.meta.url)
const tool = (name, workspace) => require.resolve(name, { paths: [
  root, process.cwd(), resolve(process.cwd(), "packages", workspace), resolve(root, "../../packages", workspace),
] })
const { createJiti } = require(tool("jiti", "cli"))
const load = createJiti(import.meta.url, { alias: {
  "@dojofoo/course-sdk/components": tool("@dojofoo/course-sdk/components", "ui"),
} })
const { readMdxCourse } = await load.import(tool("@dojofoo/components/server", "ui"))
const { boards, exercise, movement, wordLine } = await load.import("./views/MonkeyTypeView.js")
const course = readMdxCourse(root)
const audit = process.argv[2] === "--audit" ? (await import("./audit-practice.mjs")).audit : undefined
const simulate = process.argv[2] === "--simulate" ? (await import("./audit-coaching.mjs")).simulate : undefined

// Starting assumptions for the eight typing fingers, in physical column order.
// The inner two columns can be reached from either hand. A digit or a letter
// keeps its physical candidates when the learner changes layouts.
function assignmentModel(board, layout) {
  const columns = board.lines[1].slice(0, 10).map(k => movement(k.base, layout).zone)
  const priors = {}
  for (const row of board.lines) for (const { base, column } of row) {
    const { key, zone } = movement(base, layout)
    const col = Math.min(9, column)
    const centre = col === 4 || col === 5
    const neighbours = centre
      ? [columns[col === 4 ? 5 : 4], columns[col === 4 ? 2 : 7]]
      : [...new Set([columns[col - 1], columns[col + 1]])].filter(other => other && other !== zone)
    // Broad priors, not measured population frequencies. Keep home anchors
    // more stable than reaches and allow either index for B's position.
    const usual = centre ? 0.75 : row === board.lines[1] ? 0.95 : 0.9
    priors[key] = { [zone]: usual }
    for (const [i, other] of neighbours.entries()) {
      priors[key][other] = centre ? [0.2, 0.05][i] : (usual === 0.95 ? 0.05 : 0.1) / neighbours.length
    }
  }
  return { priors, maxIntervalMs: 400, sameOverlapRate: 0.01 }
}
const index = {}
// Follow the learner's route before indexing the optional pair library.
const chapters = [...course.children.filter(c => !c.optional), ...course.children.filter(c => c.optional)]
for (const [layout, board] of Object.entries(boards)) {
  const targets = {}
  for (const letter of board.byLetter.keys()) {
    const { key, zone } = movement(letter, layout)
    targets[key] = zone
  }
  const drills = {}
  const prompts = []
  for (const chapter of chapters) for (const lesson of chapter.children) {
    const view = lesson.document.find(node => node.name === course.practice.view)
    for (const challenge of lesson.challenges) {
      const line = exercise(view.props, challenge.id, layout)
      // Model opting into Hide Guide for self-checks and connected passages.
      // No lesson changes the learner's guide preference automatically.
      if (audit || simulate) prompts.push({ chapter: chapter.id, lesson: lesson.id, id: challenge.id, line,
        optional: chapter.optional, guide: !(view.props.selfCheck === true || view.props.selfCheck === challenge.id),
        rolloverDisabled: challenge.modifierRules?.rollover === "disabled" })
      const keys = [...line].map(letter => movement(letter, layout).key)
      const counts = new Map()
      for (let i = 1; i < keys.length; i++) {
        if (keys[i] === "Space" || keys[i - 1] === "Space") continue
        const skill = keys[i - 1] + "-" + keys[i]
        counts.set(skill, (counts.get(skill) ?? 0) + 1)
      }
      for (const [skill, count] of counts) (drills[skill] ??= []).push([lesson.id, challenge.id, count])
    }
  }
  // Neighbours are physical reaches, including the stagger between rows.
  const positions = [...board.byLetter].map(([letter, key]) => ({
    name: movement(letter, layout).key, shift: letter === key.upper,
    x: key.column + [0.5, 0.75, 1.25, 0][key.row], y: key.row === 3 ? -1 : key.row,
  }))
  const neighbours = Object.fromEntries(positions.map(key => [key.name, positions.filter(other =>
    key.shift === other.shift && key !== other && Math.abs(key.y - other.y) <= 1 && Math.abs(key.x - other.x) <= 1
  ).map(other => other.name)]))
  const related = {}
  for (const skill of Object.keys(drills)) {
    const [from, to] = skill.split("-")
    const candidates = [...neighbours[from].map(key => key + "-" + to), ...neighbours[to].map(key => from + "-" + key)]
    related[skill] = candidates.filter(candidate => Object.hasOwn(drills, candidate))
  }
  index[layout.split(" ")[0]] = { targets, drills, related, alphabet: [...board.byLetter.keys()].join(""),
    analysis: { assignments: assignmentModel(board, layout) },
    series: ["checks", "turns", "bridges", "triples", "chunks", "rechecks", "rolls"] }
  console.log(layout, Object.keys(drills).length, "distinct directions")
  if (audit) audit(layout, prompts, { board, exercise, movement, wordLine }, process.argv[3])
  if (simulate) simulate(layout, prompts, movement, index[layout.split(" ")[0]])
}
const output = JSON.stringify(index).replaceAll(']],"', ']],\n"') + "\n"
const file = resolve(root, course.practice.index)
if (!audit && !simulate) writeFileSync(file, output)
else if (readFileSync(file, "utf8") !== output) throw new Error("Run index-practice.mjs to refresh the drill index.")
