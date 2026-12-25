import { arr, checkValue, lit, obj, oneOf, opt, str, union, type Static } from "@earendil-works/pi-roam/v1";

export const surfaceTool = "dojo_a2ui";
const id = str({ min: 1, max: 64 });
const component = union([
  obj({ id, component: lit("Text"), text: str({ max: 4096 }), variant: opt(oneOf("body", "caption")) }),
  obj({ id, component: oneOf("Row", "Column"), children: arr(id, { max: 40 }) }),
  obj({ id, component: lit("Card"), child: id }),
  obj({ id, component: lit("Divider") }),
]);

export const Surface = obj({
  version: lit("1.0"),
  createSurface: obj({
    surfaceId: id,
    catalogId: lit("https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"),
    components: arr(component, { min: 1, max: 40 }),
  }),
});

// Accept one complete tree. Reject cycles and repeated references before rendering any model content.
export function surfaceTree(input: unknown) {
  if (checkValue(Surface, input)) return;
  const { components } = (input as Static<typeof Surface>).createSurface;
  const nodes = new Map(components.map(item => [item.id, item]));
  const seen = new Set<string>();
  function visit(key: string): boolean {
    const node = nodes.get(key);
    if (!node || seen.has(key)) return false;
    seen.add(key);
    if ("children" in node) return node.children.every(visit);
    return !("child" in node) || visit(node.child);
  }
  if (visit("root") && seen.size === components.length) return nodes;
}
