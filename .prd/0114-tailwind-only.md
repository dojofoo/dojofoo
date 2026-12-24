# Tailwind-only UI migration

Status: required; inventory and implementation pending.
Parent: [UIX production adoption](0100-uix-adoption.md).

## Goal

Move authored UI styling to Tailwind utilities and the shared Tailwind theme,
retiring named component CSS classes and embedded stylesheet strings. Preserve
the existing learning, mentor, authoring, documentation and website compositions.
This is a styling migration of the existing components, not a redesign or a new
set of page wrappers.

## Evidence and scope

The migration has not been completed. Examples in the learning path include:

- `packages/uix/src/lib/learning-workspace-styles.ts` and its consumer
  `containers/learning-workspace.tsx`.
- Embedded styles in `components/slide-deck.tsx`, `app-shell.tsx`, `button.tsx`,
  `evals.tsx` and other shared components.
- Styles under `packages/uix/src/styles`, plus local-host and website styles.

An initial search found 69 TSX files in `packages/uix/src` and `packages/ui/src`
containing `<style>` or CSS-template markers. This is a candidate inventory, not
an exhaustive count of styles: separate TS templates, CSS files and other hosts
also need inspection.

The documentation-course correction must reuse the existing learning frame now.
It must not add another stylesheet or turn existing class names into assertions.

## Delivery order

1. Inventory authored styles and their owners across UIX, the local UI and web.
   Identify which named classes also drive JavaScript queries or integration
   behavior. Record the current approved screens before changing them.
2. Move shared theme values into the Tailwind theme. Migrate primitives in place,
   keeping their public component APIs, accessible names and interaction behavior.
3. Migrate the shared application/learning frame, slide deck, mentor conversation,
   composer and eval presentation. Replace behavior coupled to styling selectors
   with component refs or purpose-specific state; Tailwind classes are not a
   JavaScript selector API.
4. Migrate the remaining compositions and host-specific styles. Ensure the local
   app, website and Storybook consume the same components. Delete retired styles
   and imports instead of keeping parallel implementations.
5. Review the remaining third-party renderer styles (including code highlighting,
   math and editors). Record how each fits the Tailwind-only requirement. Any
   unresolved vendor styling is explicit unfinished work, not an assumed exception.

Each slice names the components it migrates and retains the existing composition.
Do not silently migrate a page to a new frame while changing its styling system.

## Verification

- Tests must cover behavior or characterize existing observable contracts.
- Test user-observable behavior: navigating material, asking the mentor, changing
  lessons, submitting work, saving progress, retrying failures and resuming.
- Do not add tests asserting CSS class names, Tailwind utility strings, stylesheet
  text, DOM nesting or pixel dimensions. Remove such assertions when touching
  them; do not replace them with equivalent implementation-detail checks.
- Use screenshots for visual review of the established frames at desktop and
  narrow widths. A screenshot is review evidence, not an automated style contract.
- Inspect the source/style inventory and build output to confirm retired authored
  CSS is gone. Keep this migration audit separate from behavioral unit tests.
- Run the affected behavior checks, type checks and production builds for each
  slice. Run the repository gate for the completed migration.

## Done condition

All authored component/page styling in scope uses Tailwind and the shared theme;
no duplicate named-class styling system or embedded component stylesheets remain.
The existing frames are visually reviewed, user workflows pass, and remaining
vendor-style decisions are resolved. Merely adding Tailwind alongside the old
styles does not complete this migration.
