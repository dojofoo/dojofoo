// Authoring only. The audit never opens a run, profile or database.
import assert from "node:assert/strict"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

export function audit(layout, prompts, { board, exercise, movement, wordLine }, directory) {
  const independent = prompts.filter(p => !p.optional && !p.guide)
  assert.equal(independent[0], prompts[8], "The first self-check should follow the anchors")
  assert.equal(independent.length, 149)
  assert.equal(new Set(independent.map(p => p.chapter)).size, 11)
  for (const { line, rolloverDisabled, id } of prompts) {
    assert.equal(rolloverDisabled, /[⇥↵]/u.test(line), "Check the rollover exception for " + id)
  }
  const inventory = new Map()
  function entry(text) {
    if (!inventory.has(text)) inventory.set(text, { guided: 0, independent: 0, library: 0,
      checks: [], turns: [], chunks: [], rotations: [], slots: new Set() })
    return inventory.get(text)
  }
  const slots = ["slot,chapter,lesson,challenge,mode,characters"]
  const mainKeys = new Set()
  const longTargets = new Set(prompts.filter(p => p.id.startsWith("words-"))
    .flatMap(p => wordLine(p.id, layout).map(t => t.target)).filter(t => t.length === 4))
  for (const [i, { chapter, lesson, id, line, optional, guide }] of prompts.entries()) {
    const slot = i + 1
    const mode = optional ? "library" : guide ? "guided" : "independent"
    slots.push([slot, chapter, lesson, id, mode, line.length].join(","))
    assert.ok(line && line === line.trim() && !line.includes("  "), id)
    for (const key of line) {
      assert.ok(key === " " || board.byLetter.has(key), layout + " " + id + " " + key)
      if (!optional) mainKeys.add(key)
    }
    // Preserve the exact space positions in the inventory. No transition
    // may jump to another attempt, even if the two lines share a word.
    for (let a = 0; a < line.length; a++) {
      if (line[a] === " ") continue
      const four = line.slice(a, a + 4)
      if (longTargets.has(four)) {
        entry(four)[mode]++
        entry(four).slots.add(slot)
      }
      let b = a
      for (let width = 2; width <= 3; width++) {
        b += line[b + 1] === " " ? 2 : 1
        if (b >= line.length) break
        const text = line.slice(a, b + 1)
        const row = entry(text)
        row[mode]++
        row.slots.add(slot)
        if (width === 2 && text.length === 2 && id.startsWith("code-")) {
          assert.equal(mode, "guided")
          row.checks.push(slot)
        }
        if (id.startsWith("turn-") && (a === 0 || line[a - 1] === " ") && (b === line.length - 1 || line[b + 1] === " ")) {
          if (!id.startsWith("turn-11-") || /^(?:[tr]ce|[yi], ?u)$/.test(text)) row.turns.push(slot)
        }
      }
    }
    if (id.startsWith("words-")) {
      const words = wordLine(id, layout)
      assert.equal(words.map(t => t.word).join(" "), line)
      for (const { word, target } of words) {
        assert.ok(word.includes(target), word + " needs " + target)
        const row = entry(target)
        row.chunks.push(slot)
      }
    }
    if (!id.startsWith("code-")) continue
    const size = /^\d/.test(line) ? 10 : 26
    for (let round = 0; round < size; round++) {
      for (const triple of exercise({}, id, layout, round).split(" ")) {
        assert.equal(triple.length, 3)
        entry(triple).rotations.push([slot, round + 1])
      }
    }
  }
  for (const key of board.byLetter.keys()) assert.ok(mainKeys.has(key), "Missing " + key)
  for (const alphabet of ["abcdefghijklmnopqrstuvwxyz", "0123456789"]) {
    for (const a of alphabet) for (const b of alphabet) {
      const { checks, library } = entry(a + b)
      assert.equal(library, 3, "Optional first pass " + a + b)
      assert.equal(checks.length, 6, a + b)
      assert.equal(new Set(checks).size, 6, a + b)
      assert.ok(checks.at(-1) - checks[0] < 64, "Outside the comparison window " + a + b)
      for (const c of alphabet) {
        const { rotations } = entry(a + b + c)
        assert.equal(rotations.length, 3, a + b + c)
        assert.ok(Math.min(...rotations.map(([, pass]) => pass)) <= Math.ceil(alphabet.length / 3), a + b + c)
      }
    }
  }
  const rows = [...inventory.values()]
  const chunks = rows.filter(r => r.chunks.length)
  assert.equal(chunks.length, 60)
  for (const row of chunks) assert.equal(new Set(row.chunks).size, 6)
  const turns = rows.filter(r => r.turns.length)
  assert.equal(turns.length, 108)
  for (const row of turns) assert.equal(new Set(row.turns).size, 6)
  console.log("PASS", layout, prompts.length, "slots, 776 pairs × 6, 60 word patterns × 6,", turns.length,
    "contrasts × 6, 18,576 triples × 3 per rotation")
  if (!directory) return

  mkdirSync(directory, { recursive: true })
  const save = (suffix, lines) => writeFileSync(join(directory, layout.split(" ")[0] + "-" + suffix + ".csv"), lines.join("\n") + "\n")
  save("slots", slots)
  const output = ["keys,non_thumb_keys,assigned_zones,main_guided,main_independent,optional_library,check_slots,contrast_slots,word_slots,rotation_slot_at_pass,all_first_pass_slots"]
  for (const text of [...inventory.keys()].sort()) {
    const row = entry(text)
    const keys = [...text].map(c => movement(c, layout))
    const path = keys.filter(k => k.key !== "Space")
    output.push([keys.map(k => k.key).join("-"), path.map(k => k.key).join("-"), path.map(k => k.zone).join("-"),
      row.guided, row.independent, row.library, row.checks.join(" "), row.turns.join(" "), row.chunks.join(" "),
      row.rotations.map(at => at.join("@")).join(" "), [...row.slots].join(" ")].join(","))
  }
  save("sequences", output)
}
