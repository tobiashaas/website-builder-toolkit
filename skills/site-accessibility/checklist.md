<!-- last-reviewed: 2026-12-18 · tested with: Claude Code -->
# Checklist (POUR, WCAG 2.2)

Level in brackets. **New in 2.2** marked. Full text: [Understanding WCAG 2.2](https://www.w3.org/WAI/WCAG22/Understanding/).

## Perceivable

- [ ] 1.1.1 Non-text content (A): informative images have alt that says what the image shows in context; decorative `alt=""`; icon-only buttons have an accessible name; SVG icons `aria-hidden="true"` next to a label.
- [ ] 1.2.x Media (A/AA): captions for video with speech, transcript for audio, audio description or a text alternative for video-only information.
- [ ] 1.3.1 Info and relationships (A): landmarks (`header`, `nav`, `main` once, `footer`, `aside`), one `h1`, no skipped heading levels, lists as lists, data tables with `<th scope>` and `<caption>`, no layout tables, form fields grouped with `fieldset`/`legend`.
- [ ] 1.3.2 Meaningful sequence (A): DOM order matches visual order; no `order`/grid placement that reorders reading.
- [ ] 1.3.5 Identify input purpose (AA): `autocomplete` on personal data fields (`name`, `email`, `tel`, `street-address`, `postal-code`, `current-password`, `one-time-code`).
- [ ] 1.4.1 Use of color (A): links in running text underlined, or ≥ 3:1 against surrounding text plus a non-color cue on hover and focus. The current page in the navigation is marked by more than color: underline, bar, weight or shape.
- [ ] 1.4.3 Contrast minimum (AA): text 4.5:1, large text (≥ 24 px, or ≥ 18.66 px bold) 3:1. **AAA option** 1.4.6: 7:1 and 4.5:1.
- [ ] 1.4.4 Resize text (AA): 200 % zoom without loss; type in `rem`, no fixed heights on text containers.
- [ ] 1.4.10 Reflow (AA): no horizontal scroll at 320 CSS px wide (1280 px at 400 %), except data tables, maps and code.
- [ ] No dark text on a mid-lightness fill (saturated blue, orange, red). It passes the formula while white fails, and still reads poorly. Change the fill, not the text: darker until white reaches 4.5:1, or clearly lighter. `contrast.mjs` prints a note with a darker shade.
- [ ] 1.4.11 Non-text contrast (AA): input borders, focus indicators, icons and chart marks ≥ 3:1 against adjacent colors.
- [ ] 1.4.12 Text spacing (AA): nothing clips or overlaps with line-height 1.5, paragraph spacing 2em, letter-spacing 0.12em, word-spacing 0.16em.
- [ ] 1.4.13 Content on hover or focus (AA): tooltips dismissible (Esc), hoverable, persistent.

## Operable

- [ ] 2.1.1 Keyboard (A), 2.1.2 no keyboard trap (A): every action works with Tab, Shift+Tab, Enter, Space, Esc and arrow keys where the pattern needs them.
- [ ] 2.1.1 in navigation: a submenu opens with click, Enter and Space on a real `<button type="button">` that exposes its state (`aria-expanded`, or the browser does it with `popovertarget` or `<details>`). Hover may open it too, never as the only way. If the parent item has its own page, link and button are two controls (lint `a11y/nav-hash-toggle`, `a11y/hover-only-submenu`; the rest is the keyboard walk).
- [ ] 2.2.2 Pause, stop, hide (A): carousels, tickers and autoplay video have a pause control.
- [ ] 2.3.1 Three flashes (A). **AAA option** 2.3.3 Animation from interactions: motion triggered by interaction can be turned off; honor `prefers-reduced-motion`.
- [ ] 2.4.1 Bypass blocks (A): a skip link to `<main>` as the first focusable element, visible on focus.
- [ ] 2.4.2 Page titled (A): unique `<title>`, page name first.
- [ ] 2.4.3 Focus order (A): logical; dialogs move focus in, trap it while open, return it to the trigger on close.
- [ ] 2.4.4 Link purpose (A): link text names the destination; no "click here", "mehr", "read more" without context. Same text, same destination.
- [ ] 2.4.6 Headings and labels (AA): describe topic or purpose.
- [ ] 2.4.7 Focus visible (AA): on every focusable element, on every surface.
- [ ] 2.4.11 **New** Focus not obscured, minimum (AA): sticky headers, cookie banners and chat widgets never fully cover the focused element; use `scroll-padding-top` for sticky headers. **AAA options** 2.4.12 (not obscured at all) and 2.4.13 Focus appearance (≥ 2 px perimeter, 3:1 between focused and unfocused states).
- [ ] 2.5.3 Label in name (A): the accessible name contains the visible label text.
- [ ] 2.5.7 **New** Dragging movements (AA): every drag (sliders, sortable lists, maps) has a single-pointer alternative such as buttons or a click.
- [ ] 2.5.8 **New** Target size, minimum (AA): pointer targets ≥ 24 × 24 CSS px, or spaced so a 24 px circle around each doesn't overlap another; inline links in text are exempt. The toolkit aims for 44 × 44 px on touch (2.5.5, AAA).

## Understandable

- [ ] 3.1.1 Language of page (A): `<html lang="de">` (or the page language); 3.1.2 (AA) `lang` on passages in another language.
- [ ] 3.2.1/3.2.2 On focus, on input (A): no context change, submit or new window just from focusing or selecting.
- [ ] 3.2.3/3.2.4 Consistent navigation and identification (AA).
- [ ] 3.2.6 **New** Consistent help (A): contact details, help links or chat sit in the same relative place on every page that has them.
- [ ] 3.3.1 Error identification (A), 3.3.3 error suggestion (AA): errors in text next to the field, linked with `aria-describedby`, field marked `aria-invalid="true"`, focus moved to the first error or an error summary; say how to fix it.
- [ ] 3.3.2 Labels or instructions (A): a visible `<label for>` on every field; placeholder is not a label; required fields marked in text, format hints before the field.
- [ ] 3.3.4 Error prevention (AA): review, confirm or undo for legal, financial and data submissions.
- [ ] 3.3.7 **New** Redundant entry (A): information already entered in the same process is filled in or selectable, not asked again.
- [ ] 3.3.8 **New** Accessible authentication, minimum (AA): no cognitive test to log in unless an alternative exists; paste and password managers work; prefer passkeys, magic links or OAuth. **AAA option** 3.3.9 (no object or image recognition either).

<!-- slop-lint-disable-next-line copy/soft-hype-word: WCAG principle name -->
## Robust

- [ ] 4.1.2 Name, role, value (A): custom widgets expose role, name and state (`aria-expanded`, `aria-pressed`); state changes update. If a navigation contains the current page, that link has `aria-current="page"`; a parent section gets the style, not the attribute (`render-check` `nav-current`).
- [ ] 4.1.3 Status messages (AA): "added to cart", "3 results", form success announced with `role="status"` or `aria-live="polite"` without moving focus.
- [ ] 4.1.1 Parsing is obsolete in 2.2. Do not report it; invalid markup matters only where it breaks 1.3.1 or 4.1.2.
