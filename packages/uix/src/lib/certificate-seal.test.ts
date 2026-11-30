import { describe, expect, it } from "vitest";
import { certificateWatermarkPaths } from "./certificate-seal";

// The seal at rest is pinned through the component (components/certificate-seal.test.tsx). The moving seal is drawn
// only in a browser, frame by frame from requestAnimationFrame with fewer points per ring, so its geometry over time is
// pinned here, at the function the component calls for each frame.

function points(path: string) {
  return Array.from(path.matchAll(/[ML]([\d.]+),([\d.]+)/g), ([, x, y]) => [Number(x), Number(y)]);
}

describe("the moving certificate seal", () => {
  it.each([0.13, 0.5, 0.87])("keeps the rings closed, bounded and clear of the logo at time %s, at any relief", time => {
    for (const deformation of ["pleated", "twisted", "hybrid"] as const) {
      for (const relief of [0, 0.35, 1]) {
        for (const digest of ["00", "ff", "ab", "35"].map(byte => byte.repeat(32))) {
          for (const path of certificateWatermarkPaths(digest, { deformation, relief, time })) {
            const vertices = points(path);
            const radii = vertices.map(([x, y]) => Math.hypot(x - 100, y - 100));
            expect(Math.min(...radii)).toBeGreaterThan(37);
            expect(Math.max(...radii)).toBeLessThan(76);
            const edge = ([x, y]: number[], [u, v]: number[]) => Math.hypot(x - u, y - v);
            const maximumStep = Math.max(...vertices.slice(1).map((point, i) => edge(point, vertices[i])));
            expect(edge(vertices[0], vertices.at(-1)!)).toBeLessThanOrEqual(maximumStep * 1.1);
          }
        }
      }
    }
  });

  it("rolls the twist on as time passes and loops back exactly to the seal at rest", () => {
    const digest = "ab".repeat(32);
    const options = { deformation: "twisted" } as const;
    const rest = certificateWatermarkPaths(digest, options);
    expect(certificateWatermarkPaths(digest, { ...options, time: 0 })).toEqual(rest);
    // A whole loop later – or several – it is the same seal, to the hundredth of a unit
    expect(certificateWatermarkPaths(digest, { ...options, time: 1 })).toEqual(rest);
    expect(certificateWatermarkPaths(digest, { ...options, time: 3 })).toEqual(rest);
    // In between, every ring has moved
    const half = certificateWatermarkPaths(digest, { ...options, time: 0.5 });
    half.forEach((path, index) => expect(path).not.toEqual(rest[index]));
    // And the same moment always draws the same rings
    expect(certificateWatermarkPaths(digest, { ...options, time: 0.37 })).toEqual(certificateWatermarkPaths(digest, { ...options, time: 0.37 }));
  });

  it("moves like a wave going round: a moment later is the same twist turned a little further", () => {
    // Shifting time by a fraction of a loop shifts the roll's phase; the ring's radius profile travels rather than
    // swinging in place, so its spread (how far it reaches in and out) stays about the same through the loop
    const digest = "35".repeat(32);
    const spread = (time: number) => {
      const radii = points(certificateWatermarkPaths(digest, { deformation: "twisted", time })[0]).map(([x, y]) => Math.hypot(x - 100, y - 100));
      return Math.max(...radii) - Math.min(...radii);
    };
    const spreads = [0, 0.1, 0.25, 0.5, 0.75].map(spread);
    expect(Math.max(...spreads) - Math.min(...spreads)).toBeLessThan(Math.min(...spreads) * 0.25);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY])("rejects an invalid time: %s", time => {
    expect(() => certificateWatermarkPaths("0".repeat(64), { time })).toThrow("time");
  });
});
