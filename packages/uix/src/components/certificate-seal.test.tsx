import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CertificateSeal } from "./certificate-seal";

type Seal = Parameters<typeof CertificateSeal>[0];

/** The engraved rings round the logo, as the server draws the seal at rest */
function rings(props: Seal) {
  const html = renderToStaticMarkup(<CertificateSeal animated={false} {...props} />);
  const watermark = html.split('data-part="watermark"')[1].split("</g>")[0];
  return Array.from(watermark.matchAll(/<path d="([^"]+)"/g), ([, path]) => path);
}
const points = (path: string) => Array.from(path.matchAll(/[ML]([\d.]+),([\d.]+)/g), ([, x, y]) => [Number(x), Number(y)]);
/** Distance from the middle of the medallion, where the logo sits */
const radius = ([x, y]: number[]) => Math.hypot(x - 100, y - 100);

describe("the certificate seal", () => {
  it("draws the same rings for a digest in any case, and reshapes them when any byte changes", () => {
    const digest = "abcdef01".repeat(8);
    expect(rings({ digest })).toEqual(rings({ digest: digest.toUpperCase() }));
    expect(rings({ digest })).toHaveLength(4);
    // A change in the digest's last byte moves the ring in and out, not just round
    const profile = (digest: string) => points(rings({ digest })[1]).map(point => radius(point).toFixed(1)).sort();
    expect(profile("0".repeat(64))).not.toEqual(profile(`${"0".repeat(63)}1`));
  });

  it("keeps the flat seal the same in every family, tells the families apart in relief, and joins twisted outer rings to flat inner ones", () => {
    const digest = "ab".repeat(32);
    expect(rings({ digest, deformation: "pleated", relief: 0 })).toEqual(rings({ digest, deformation: "twisted", relief: 0 }));
    expect(rings({ digest, deformation: "pleated" })).not.toEqual(rings({ digest, deformation: "twisted" }));
    const hybrid = rings({ digest, deformation: "hybrid" });
    expect(hybrid.slice(0, 2)).toEqual(rings({ digest, deformation: "twisted" }).slice(0, 2));
    expect(hybrid.slice(2)).toEqual(rings({ digest, relief: 0 }).slice(2));
  });

  it("keeps every ring closed, bounded and clear of the logo in each family, at any relief", () => {
    for (const deformation of ["pleated", "twisted", "hybrid"] as const) {
      for (const relief of [0, 0.35, 1]) {
        for (const digest of ["00", "ff", "ab", "35"].map(byte => byte.repeat(32))) {
          for (const path of rings({ digest, deformation, relief })) {
            expect(path.endsWith(" Z")).toBe(true);
            const vertices = points(path);
            const radii = vertices.map(radius);
            expect(Math.min(...radii)).toBeGreaterThan(37);
            expect(Math.max(...radii)).toBeLessThan(76);
            const edge = ([x, y]: number[], [u, v]: number[]) => Math.hypot(x - u, y - v);
            const longest = Math.max(...vertices.slice(1).map((point, i) => edge(point, vertices[i])));
            expect(edge(vertices[0], vertices.at(-1)!)).toBeLessThanOrEqual(longest * 1.1);
          }
        }
      }
    }
  });

  it.each<[Seal, string]>([
    [{ digest: "" }, "SHA-256"],
    [{ digest: "not a hash" }, "SHA-256"],
    [{ digest: "g".repeat(64) }, "SHA-256"],
    [{ digest: "a".repeat(63) }, "SHA-256"],
    [{ digest: "0".repeat(64), relief: -1 }, "relief"],
    [{ digest: "0".repeat(64), relief: 2 }, "relief"],
    [{ digest: "0".repeat(64), relief: Number.NaN }, "relief"],
  ])("refuses to draw %o", (props, reason) => {
    expect(() => rings(props)).toThrow(reason);
  });
});
