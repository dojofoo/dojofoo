import { test as base, type BrowserContext } from "@playwright/test";

export { expect } from "@playwright/test";

// Third-party embeds are live network: the home page's VibeKing badge can hold the page's load event for as long
// as that site takes to answer. Serve a blank badge of the same size instead.
export async function fakeThirdParties(context: BrowserContext) {
  await context.route("https://vibeking.fun/**", route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="250" height="60"/>',
  }));
}

export const test = base.extend({
  context: async ({ context }, use) => {
    await fakeThirdParties(context);
    await use(context);
  },
});
