import { expect, it } from "vitest";
import { senseiTurn } from "./instructions";

it("renders Sensei's hidden turn messages from TURNS.md, filling their slots", () => {
  expect(senseiTurn("begin")).toBe("Begin the lesson.");
  expect(senseiTurn("checks-ran")).toBe("Ran lesson checks.");
  expect(senseiTurn("check-repeated", { attempt: "3" })).toBe("The same failing check has run 3 times without a code change. Offer help that "
    + "addresses the gap: a useful observation, explanation, source or different example. Let the learner choose the edit.");
});

it("refuses a turn that does not exist and a slot the turn does not have", () => {
  expect(() => senseiTurn("invented")).toThrow("Missing prompt section: invented");
  expect(() => senseiTurn("check-repeated")).toThrow("missing: attempt");
  expect(() => senseiTurn("begin", { attempt: "3" })).toThrow("unused: attempt");
});
