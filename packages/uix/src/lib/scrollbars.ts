// What the scrollbars' styles (styles/fluid.css) can't see for themselves: whatever scrolls – the root element for the
// page itself – is marked with data-scrolling until 600ms after its last scroll, and the element whose scrollbar the
// pointer is on (anywhere in the 10px track, not only on the thumb) with data-scrollbar-hover.
const LINGER_MS = 600;
/** The track's width, as styles/fluid.css draws it */
const TRACK = 10;
const timers = new WeakMap<Element, number>();

function onScroll(event: Event) {
  const target = event.target === document ? document.documentElement : event.target;
  if (!(target instanceof Element)) return;
  const timer = timers.get(target);
  if (timer === undefined) target.setAttribute("data-scrolling", "");
  else window.clearTimeout(timer);
  timers.set(target, window.setTimeout(() => {
    timers.delete(target);
    target.removeAttribute("data-scrolling");
  }, LINGER_MS));
}

/** The element whose scrollbar is under the pointer: the page's, or the one of the element it's over */
function scrollbarAt(event: PointerEvent, scope?: HTMLElement) {
  const root = document.documentElement;
  if (!scope && ((event.clientX >= Math.min(root.clientWidth, innerWidth - TRACK) && root.scrollHeight > root.clientHeight)
    || (event.clientY >= Math.min(root.clientHeight, innerHeight - TRACK) && root.scrollWidth > root.clientWidth))) return root;
  // Overlay tracks reserve no gutter and may target the content underneath them.
  // Walk up to its scroll container rather than requiring a measurable gutter.
  for (let el = event.target instanceof HTMLElement ? event.target : null; el && el !== scope && el !== root && el !== document.body; el = el.parentElement) {
    if (el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth) continue;
    const style = getComputedStyle(el);
    if (style.scrollbarWidth === "none") continue;
    const right = parseFloat(style.borderRightWidth), bottom = parseFloat(style.borderBottomWidth);
    const vertical = el.scrollHeight > el.clientHeight && /auto|scroll|overlay/.test(style.overflowY);
    const horizontal = el.scrollWidth > el.clientWidth && /auto|scroll|overlay/.test(style.overflowX);
    const box = el.getBoundingClientRect();
    const scale = el.offsetWidth ? box.width / el.offsetWidth : 1;
    if (vertical && box.right - right * scale - event.clientX < TRACK * scale) return el;
    if (horizontal && box.bottom - bottom * scale - event.clientY < TRACK * scale) return el;
  }
  return undefined;
}

// Scroll events don't bubble. Capture only within the application that owns the scrollbar.
function listen(scope?: HTMLElement) {
  const owner = scope ?? document;
  let pointed: Element | undefined;
  function point(el?: Element) {
    if (el === pointed) return;
    pointed?.removeAttribute("data-scrollbar-hover");
    el?.setAttribute("data-scrollbar-hover", "");
    pointed = el;
  }
  function move(event: Event) {
    if (!(event instanceof PointerEvent)) return;
    point(event.pointerType === "touch" ? undefined : scrollbarAt(event, scope));
  }
  function leave(event: Event) {
    if (!(event instanceof PointerEvent)) return;
    if (!event.relatedTarget || (scope && (!(event.relatedTarget instanceof Node) || !scope.contains(event.relatedTarget)))) point();
  }
  owner.addEventListener("scroll", onScroll, { capture: true, passive: true });
  owner.addEventListener("pointermove", move, { passive: true });
  owner.addEventListener("pointerout", leave, { passive: true });
  return () => {
    owner.removeEventListener("scroll", onScroll, true);
    owner.removeEventListener("pointermove", move);
    owner.removeEventListener("pointerout", leave);
    point();
  };
}

let consumers = 0;
let unsubscribe: () => void;

export function revealScrollbars(scope?: HTMLElement) {
  if (typeof document === "undefined") return () => {};
  if (scope) return listen(scope);
  if (consumers++ === 0) unsubscribe = listen();
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    if (--consumers === 0) unsubscribe();
  };
}
