import { describe, expect, it } from "vitest";
import { createCoursesApp } from "../src/app";
import { testCourseCatalog } from "./fixtures/catalog";
import skillsList from "./fixtures/skills-list.json";

// The shape of a value: object keys (sorted) down to the JSON type of each leaf
function shape(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(shape);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, shape((value as Record<string, unknown>)[key])]));
  }
  return typeof value;
}

describe("skills.sh reference contract", () => {
  it("answers the captured skills.sh listing request with the same response shape", async () => {
    const response = await createCoursesApp({ courses: testCourseCatalog }).handle(
      new Request("http://localhost/api/v1/courses?view=all-time&per_page=10"),
    );

    expect(response.status).toBe(200);
    const body = await response.json() as { data: unknown[]; pagination: unknown };
    expect(body.data.length).toBeGreaterThan(0);
    for (const item of body.data) expect(shape(item)).toEqual(shape(skillsList.data[0]));
    expect(shape(body.pagination)).toEqual(shape(skillsList.pagination));
    expect(body.pagination).toMatchObject({ page: 0, perPage: 10 });
  });
});
