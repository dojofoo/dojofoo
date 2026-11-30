import { afterEach, expect, it, vi } from "vitest";

// The view-transition adapter's narrow integration test, against a stand-in for the browser's view-transition API.
// What the transitions look like is pinned through the stories (tests/navigation-motion.spec.ts and others).
afterEach(() => { vi.unstubAllGlobals(); });

/** A fresh copy of the adapter: it remembers the transition it started */
async function adapter() {
  vi.resetModules();
  return import("./view-transition");
}

/** A document whose startViewTransition runs the update at once and records each transition */
function browser() {
  const started: Array<{ types?: string[]; skipTransition: () => void }> = [];
  const document = {
    activeViewTransition: undefined as unknown,
    startViewTransition: vi.fn((options: { update: () => void; types?: string[] }) => {
      options.update();
      const transition = { types: options.types, skipTransition: vi.fn(), ready: Promise.resolve(), finished: new Promise(() => {}) };
      started.push(transition);
      return transition;
    }),
  };
  vi.stubGlobal("document", document);
  vi.stubGlobal("CSS", { supports: () => true });
  return { document, started };
}

it("applies the update at once where the browser has no view transitions", async () => {
  const { themeViewTransition } = await adapter();
  const update = vi.fn();
  expect(themeViewTransition(update)).toBeUndefined();
  expect(update).toHaveBeenCalledOnce();
});

it("runs each update in a transition of its kind, skipping the one still running", async () => {
  const { themeViewTransition, paneViewTransition } = await adapter();
  const { started } = browser();
  const theme = vi.fn(), pane = vi.fn();
  themeViewTransition(theme);
  paneViewTransition(pane);
  expect([theme, pane].every(update => update.mock.calls.length === 1)).toBe(true);
  expect(started.map(transition => transition.types)).toEqual([["ui-theme"], ["ui-pane"]]);
  expect(started[0].skipTransition).toHaveBeenCalledOnce();
  expect(started[1].skipTransition).not.toHaveBeenCalled();
});

it("lets a router's transition already running cover the update instead of aborting it", async () => {
  const { fadeViewTransition } = await adapter();
  const { document } = browser();
  const router = { finished: Promise.resolve() };
  document.activeViewTransition = router;
  const update = vi.fn();
  expect(fadeViewTransition(update)).toBe(router);
  expect(update).toHaveBeenCalledOnce();
  expect(document.startViewTransition).not.toHaveBeenCalled();
});

it("ignores expected aborts of a document transition and reports its other failures", async () => {
  const { documentTransitionScript } = await adapter();
  const listeners: Record<string, (event: { viewTransition?: unknown }) => void> = {};
  vi.stubGlobal("window", { addEventListener: (type: string, listener: (event: { viewTransition?: unknown }) => void) => { listeners[type] = listener; } });
  const reportError = vi.fn();
  vi.stubGlobal("reportError", reportError);
  new Function(documentTransitionScript)();
  const failure = new Error("Snapshot failed");
  listeners.pageswap({ viewTransition: { ready: Promise.reject(new DOMException("Skipped", "AbortError")), finished: Promise.reject(failure) } });
  listeners.pagereveal({});
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(reportError.mock.calls).toEqual([[failure]]);
});
