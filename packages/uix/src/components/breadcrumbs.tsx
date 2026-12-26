import "../styles/breadcrumbs.css";
import type { ReactNode } from "react";

/*
 * Breadcrumbs – a trail of text, after Xevrion's (lab.xevrion.dev/lab/breadcrumbs): slashes between segments, earlier
 * segments muted and underlined on hover, the current one in medium weight. No box, no fold and no animation: when space
 * runs out, the trail shortens from the left – the further back a segment, the sooner it gives way to an ellipsis, so
 * where you are reads in full the longest: Ev… / Largest numb… / Evals.
 */
export type Crumb = { label: string; /** Makes the segment a link back to it (the last one never is) */ onClick?: () => void; /** Before the label, e.g. a back arrow on "Dashboard" */ icon?: ReactNode;
  /** Only the icon shows – a back arrow on its own, without a slash after it; the label still names it for screen readers */ iconOnly?: boolean };

export function Breadcrumbs({ items, label = "Breadcrumb", className }: { items: readonly Crumb[]; label?: string; className?: string }) {
  const last = items.length - 1;
  return (
    <nav aria-label={label} className={["ui-crumbs", className].filter(Boolean).join(" ")}>
      <ol>
        {items.map((item, index) => (
          <li key={index}>
            {index > 0 && !items[index - 1]!.iconOnly && <Separator />}
            {index === last ? (
              <span className="ui-crumbs__current" aria-current="page" title={item.label}>{item.label}</span>
            ) : item.onClick ? (
              <button type="button" className="ui-crumbs__link" title={item.label} onClick={item.onClick}>{item.icon}<Label item={item} /></button>
            ) : (
              <span className="ui-crumbs__text" title={item.label}>{item.icon}<Label item={item} /></span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function Label({ item }: { item: Crumb }) {
  return item.iconOnly ? <span className="ui-crumbs__hidden">{item.label}</span> : <>{item.label}</>;
}

function Separator() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="ui-crumbs__sep" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round">
      <path d="M10 3 6 13" />
    </svg>
  );
}
