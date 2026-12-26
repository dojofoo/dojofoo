import assert from "node:assert/strict";
import test from "node:test";
import { surfaceTree } from "../surface.ts";

const tree = (...components) => surfaceTree({
  version: "1.0", createSurface: { surfaceId: "example",
    catalogId: "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json", components },
});
const text = { id: "text", component: "Text", text: "F and J" };
const card = { id: "root", component: "Card", child: "text" };

test("accept a complete learning card with literal content", () => {
  const result = tree({ id: "root", component: "Row", children: ["card", "line"] },
    { ...card, id: "card" }, text, { id: "line", component: "Divider" });
  assert.equal(result.get("text").text, "F and J");
});

test("reject invalid references, cycles and disconnected content", () => {
  assert.equal(tree(card), undefined);
  assert.equal(tree(card, text, text), undefined);
  assert.equal(tree({ ...card, child: "root" }), undefined);
  assert.equal(tree({ id: "root", component: "Column", children: ["text", "text"] }, text), undefined);
  assert.equal(tree(card, text, { ...text, id: "hidden" }), undefined);
});

test("reject actions, links, unsupported components and oversized cards", () => {
  assert.equal(tree({ ...text, id: "root", action: "navigate" }), undefined);
  assert.equal(tree({ id: "root", component: "Image", url: "https://example.org" }), undefined);
  assert.equal(tree({ ...text, id: "root", text: "x".repeat(4097) }), undefined);
  assert.equal(tree(...Array(41).fill(text)), undefined);
});
