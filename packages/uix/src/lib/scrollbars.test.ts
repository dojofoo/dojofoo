import { afterEach, expect, it, vi } from "vitest";
import { revealScrollbars } from "./scrollbars";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("can initialize and clean up during server rendering", () => {
  const cleanup = revealScrollbars();
  expect(() => cleanup()).not.toThrow();
});

// Node has no DOM: a minimal document whose root element records its attributes stands in for the browser
class FakeElement extends EventTarget {
  readonly attributes = new Set<string>();
  setAttribute(name: string) { this.attributes.add(name); }
  removeAttribute(name: string) { this.attributes.delete(name); }
}

// As browsers do (DOM spec), a removal with `true` matches a listener added with { capture: true }; Node 24's
// EventTarget doesn't, so the stand-in document normalizes it
class FakeDocument extends EventTarget {
  override removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) {
    super.removeEventListener(type, listener, typeof options === "boolean" ? { capture: options } : options);
  }
}

it("marks the page as scrolling until shortly after its last scroll, while any provider is mounted", () => {
  vi.useFakeTimers();
  const root = new FakeElement();
  const owner = Object.assign(new FakeDocument(), { documentElement: root });
  vi.stubGlobal("Element", FakeElement);
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("document", owner);
  const scrolling = () => {
    owner.dispatchEvent(new Event("scroll"));
    const marked = root.attributes.has("data-scrolling");
    vi.advanceTimersByTime(600);
    return marked && !root.attributes.has("data-scrolling");
  };

  const first = revealScrollbars();
  const second = revealScrollbars();
  expect(scrolling()).toBe(true);
  first();
  first();
  expect(scrolling()).toBe(true);
  second();
  expect(scrolling()).toBe(false);
  expect(root.attributes.has("data-scrolling")).toBe(false);
  const remount = revealScrollbars();
  expect(scrolling()).toBe(true);
  remount();
  expect(scrolling()).toBe(false);
});
