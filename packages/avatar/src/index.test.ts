import { describe, expect, it } from "vitest";
import { avatarCatalog, countAvatarCombinations, createAvatar } from ".";

describe("ukiyo avatar generator", () => {
  it("resolves the same seed deterministically", () => {
    expect(createAvatar("senpai")).toEqual(createAvatar("senpai"));
    expect(createAvatar("senpai")).not.toEqual(createAvatar("sensei"));
  });

  it("keeps the avatar a seed already produced", () => {
    expect(createAvatar("senpai")).toEqual({
      head: "angular", palette: "warm", eyes: "soft", brows: "bold", nose: "short", mouth: "quiet", hair: "maru", accessory: "kanzashi",
    });
  });

  it("counts every independent catalog combination", () => {
    expect(countAvatarCombinations()).toBe(20_736);
    expect(Object.keys(createAvatar("one"))).toEqual(Object.keys(avatarCatalog));
  });

  it("retains explicit customizations while reseeding other traits", () => {
    // "one" alone wears samurai hair; the override replaces only that trait
    expect(createAvatar("one", { hair: "loose" })).toEqual({ ...createAvatar("one"), hair: "loose" });
    expect(createAvatar("one").hair).not.toBe("loose");
  });
});
