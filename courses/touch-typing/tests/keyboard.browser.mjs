// Exercise the course view through its public SDK callbacks, without the app,
// an agent session, or access to the learner's database.
import { after, before, test } from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

const load = createRequire(resolve("package.json"))
const { chromium } = load("@playwright/test")
const assets = {
  "/": '<script type="importmap">{"imports":{"@dojofoo/course-sdk/components":"/controls.js"}}</script><main></main>',
  "/controls.js": readFileSync(load.resolve("@dojofoo/course-sdk/components"), "utf8"),
  "/view.js": readFileSync(new URL("../views/MonkeyTypeView.js", import.meta.url), "utf8"),
}
let browser
before(async () => { browser = await chromium.launch() })
after(async () => { await browser?.close() })

async function line(t, text, props = {}, preferences = {}) {
  const page = await browser.newPage()
  t.after(() => page.close())
  await page.route("**/*", route => {
    const path = new URL(route.request().url()).pathname
    return Object.hasOwn(assets, path)
      ? route.fulfill({ contentType: path === "/" ? "text/html" : "text/javascript", body: assets[path] })
      : route.abort()
  })
  await page.goto("http://course.test/")
  await page.evaluate(async ({ text, props, preferences }) => {
    const { default: mount } = await import("/view.js")
    window.results = { samples: [], saved: {} }
    mount({
      root: document.querySelector("main"), challenge: { id: "sample" },
      props: { drill: "text", sample: text, ...props }, preferences: { course: {}, lesson: {}, ...preferences },
      keyboard: field => field.focus(), ready() {},
      setModifier: (id, value) => { window.results.modifier = { id, value } },
      save: (scope, value) => { window.results.saved[scope] = structuredClone(value) },
      observe: batch => window.results.samples.push(...batch.samples),
      report: (metrics, _, evidence) => Object.assign(window.results, { metrics, evidence }),
    })
  }, { text, props, preferences })
  return page
}

test("a held key overlaps its successor, a released one does not, and Space preserves a separate path", async t => {
  const page = await line(t, "brb y, u")
  await page.keyboard.down("b")
  await page.keyboard.press("r")
  await page.keyboard.up("b")
  await page.keyboard.type("b y, u", { delay: 12 })
  const { samples, metrics } = await page.evaluate(() => window.results)
  const sample = name => samples.find(row => row.skills.includes(name))
  assert.equal(metrics.accuracy, 100)
  assert.equal(sample("pairs/B-R").overlap, true)
  assert.equal(sample("pairs/R-B").overlap, false)
  assert.ok(sample("bridges/Comma-Space-U"))
  assert.ok(sample("triples/Y-Comma-Space-U"))
  assert.equal(sample("pairs/Comma-U"), undefined)
  assert.ok(samples.every((s, i) => s.atMs > 0 && (!i || s.atMs >= samples[i - 1].atMs)))
})

test("correcting a stray space restores accuracy but preserves the first miss and recovery time", async t => {
  const page = await line(t, "bra")
  await page.keyboard.type("b ", { delay: 12 })
  assert.ok((await page.locator("body").textContent()).includes("␣"))
  await page.keyboard.press("Backspace")
  await page.keyboard.type("ra", { delay: 12 })
  const { samples, metrics } = await page.evaluate(() => window.results)
  const readings = label => samples.filter(row => row.skills.includes(label))
  assert.equal(metrics.accuracy, 100)
  assert.equal(metrics.corrected, 1)
  assert.ok(metrics.firstTryAccuracy < 100)
  assert.deepEqual(readings("pairs/B-R").map(row => row.miss), [true])
  assert.equal(readings("substitute/R-Space").length, 1)
  assert.equal(readings("retype/Backspace-R").length, 1)
  assert.ok(readings("pairs.recovery/B-R")[0].elapsedMs >= readings("repair/B-R")[0].elapsedMs)
})

test("missing Space keeps the error and cannot invent a direct pair", async t => {
  const page = await line(t, "b r")
  await page.keyboard.type("bx", { delay: 12 })
  assert.ok((await page.locator("body").textContent()).includes("␣"))
  await page.keyboard.press("r")
  const { samples, metrics } = await page.evaluate(() => window.results)
  assert.equal(metrics.misses, 1)
  assert.ok(metrics.accuracy < 100)
  assert.ok(samples.some(s => s.skills.includes("substitute/Space-X")))
  assert.equal(samples.some(s => s.skills.includes("pairs/B-R")), false)
})

test("an incorrect last key finishes immediately and retains its intended direction", async t => {
  const page = await line(t, "br")
  await page.keyboard.type("bt", { delay: 12 })
  const { samples, metrics } = await page.evaluate(() => window.results)
  assert.equal(metrics.misses, 1)
  assert.ok(samples.some(s => s.miss && s.skills.includes("pairs/B-R")))
  assert.ok(samples.some(s => s.skills.includes("substitute/R-T")))
})

test("Hide Guide follows the course choice across recall and practice, including the keyboard shortcut", async t => {
  const page = await line(t, "fjf", { drill: "practice", context: "QWERTY.guided", skills: "F-J", practiceText: "fjf", modifiers: { noGuide: true } }, { lesson: { guide: true } })
  await page.keyboard.type("fjf")
  const { evidence, metrics } = await page.evaluate(() => window.results)
  assert.equal(evidence.context, "QWERTY.independent")
  assert.equal(metrics.guideUsed, false)
  await page.keyboard.press("Control+g")
  assert.deepEqual(await page.evaluate(() => window.results.modifier), { id: "noGuide", value: false })
  const recall = await line(t, "fjf", { selfCheck: "sample" }, { lesson: { guide: false } })
  await recall.keyboard.type("fjf")
  assert.equal(await recall.evaluate(() => window.results.metrics.guideUsed), true)
})

test("rolls require ordered overlap within groups, with optional overlap through Space", async t => {
  const page = await line(t, "fd fds f", { modifiers: { rollover: true } })
  const k = page.keyboard
  await k.type("fd fds f")
  assert.equal(await page.evaluate(() => window.results.metrics), undefined)
  await k.down("f")
  await k.down("d")
  assert.match(await page.locator("body").innerText(), /Lift F.*hold D/)
  await k.up("f")
  await k.down("Space")
  assert.match(await page.locator("body").innerText(), /Lift D.*hold Space/)
  await k.up("d")
  await k.down("f")
  assert.match(await page.locator("body").innerText(), /Lift Space.*hold F/)
  await k.up("Space")
  // Lift the newer key first, then try pressing three at once.
  await k.press("d")
  await k.up("f")
  await k.down("f")
  await k.down("d")
  await k.down("s")
  await k.up("f")
  await k.up("d")
  await k.up("s")
  // Break the second transition. Even the first must be rolled again.
  await k.down("f")
  await k.down("d")
  await k.up("f")
  await k.up("d")
  assert.match(await page.locator("body").innerText(), /Hold D.*S/)
  assert.equal(await page.evaluate(() => window.results.metrics), undefined)
  await k.down("f")
  await k.down("d")
  await k.up("f")
  await k.down("s")
  await k.up("d")
  await k.up("s")
  await k.type(" f")
  const { evidence, metrics, samples } = await page.evaluate(() => window.results)
  assert.equal(evidence.context, "QWERTY.rollover.guided")
  assert.equal(metrics.orderedRolls, 3)
  assert.equal(metrics.rollTargets, 3)
  assert.equal(metrics.accuracy, 100)
  const overlaps = pair => samples.filter(s => s.skills.includes("keys/" + pair)).map(s => s.overlap)
  assert.deepEqual(overlaps("D-Space"), [true])
  assert.deepEqual(overlaps("Space-F"), [true, false])
  assert.deepEqual(overlaps("S-Space"), [false])
  assert.deepEqual(samples.filter(s => s.skills[0].startsWith("rolls/")).map(s => s.overlap), [true, false, false, true, true, true])
  assert.match(await page.getByRole("status").textContent(), /3 of 3 ordered rolls/)
})

test("a faster line with an uncorrected mistake cannot replace the personal record", async t => {
  const page = await line(t, "bra", {}, { challenge: { QWERTY: "0.rs.rs" } })
  await page.keyboard.type("brt", { delay: 10 })
  const { saved, metrics } = await page.evaluate(() => window.results)
  assert.equal(saved.challenge, undefined)
  assert.equal(metrics.previousWpm, 18)
  assert.doesNotMatch(await page.getByRole("status").textContent(), /Personal best/)
})

test("a different-length retry compares the previous WPM and a clean improvement replaces its replay", async t => {
  const page = await line(t, "brain", {}, { challenge: { QWERTY: "0.rs.rs" } })
  await page.keyboard.type("brain", { delay: 10 })
  const { metrics, saved } = await page.evaluate(() => window.results)
  assert.equal(metrics.previousWpm, 18)
  assert.equal(saved.challenge.QWERTY.split(".").length, 5)
  assert.match(await page.getByRole("status").textContent(), /Personal best/)
})
