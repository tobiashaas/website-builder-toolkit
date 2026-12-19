<!-- last-reviewed: 2026-12-19 · tested with: Claude Code -->
# Checklist (POUR, WCAG 2.2)

All 55 criteria of level A and AA, level in brackets. **New in 2.2** marked. Full text: [Understanding WCAG 2.2](https://www.w3.org/WAI/WCAG22/Understanding/).

- Answer every criterion with `pass`, `fail`, `does not apply` or `not tested` (with the reason and who has to test it). A line with two numbers gets two answers when they differ.
- **AAA option:** a recommendation, never a fail.
- **Toolkit rule:** stricter than the criterion it stands with. Report a miss as "toolkit rule", not as a failed criterion.

## Perceivable

- [ ] 1.1.1 Non-text content (A): informative images have alt that says what the image shows in context; decorative `alt=""`; icon-only buttons have an accessible name; SVG icons `aria-hidden="true"` next to a label.
- [ ] 1.2.1 Audio-only and video-only, prerecorded (A): a transcript for audio; a transcript or an audio track for video without sound.
- [ ] 1.2.2 Captions, prerecorded (A): captions for every video with speech or sound that carries meaning.
- [ ] 1.2.3 Audio description or media alternative, prerecorded (A): what only the picture shows is described, in an audio description or in a full text alternative.
- [ ] 1.2.4 Captions, live (AA): live video with sound has captions.
- [ ] 1.2.5 Audio description, prerecorded (AA): what only the picture shows is described in an audio description. A text alternative is enough at level A only.
- [ ] 1.3.1 Info and relationships (A): structure that is visible is also in the markup: headings as headings, lists as lists, data tables with header cells (`<th>`), fields with their label, groups of fields with `fieldset`/`legend`. **Toolkit rule:** landmarks (`header`, `nav`, `main` once, `footer`, `aside`), one `h1`, no skipped heading levels, `<th scope>` and `<caption>` on data tables, no layout tables.
- [ ] 1.3.2 Meaningful sequence (A): DOM order matches visual order; no `order`/grid placement that reorders reading.
- [ ] 1.3.3 Sensory characteristics (A): instructions do not rely on shape, color, size, position or sound alone ("the green button", "in the right column", "after the beep"). Name the control.
- [ ] 1.3.4 Orientation (AA): the page works in portrait and in landscape; no lock to one of them unless that is essential.
- [ ] 1.3.5 Identify input purpose (AA): `autocomplete` on personal data fields (`name`, `email`, `tel`, `street-address`, `postal-code`, `current-password`, `one-time-code`).
- [ ] 1.4.1 Use of color (A): links in running text underlined, or ≥ 3:1 against surrounding text plus a non-color cue on hover and focus. The current page in the navigation is marked by more than color: underline, bar, weight or shape.
- [ ] 1.4.2 Audio control (A): sound that starts by itself and lasts more than 3 seconds can be paused, stopped or turned down on the page.
- [ ] 1.4.3 Contrast minimum (AA): text 4.5:1, large text (≥ 24 px, or ≥ 18.66 px bold) 3:1. Disabled controls, logos and pure decoration are exempt. **AAA option** 1.4.6: 7:1 and 4.5:1; a requirement when the brand profile sets `contrast: aaa`.
- [ ] **Toolkit rule** with 1.4.3: no dark text on a mid-lightness fill (saturated blue, orange, red). It passes the formula while white fails, and still reads poorly. Change the fill, not the text: darker until white reaches 4.5:1, or clearly lighter. `contrast.mjs` prints a note with a darker shade.
- [ ] 1.4.4 Resize text (AA): 200 % zoom without loss; type in `rem`, no fixed heights on text containers.
- [ ] 1.4.5 Images of text (AA): text is text, not a picture of text. Logos are exempt.
- [ ] 1.4.10 Reflow (AA): no horizontal scroll at 320 CSS px wide (1280 px at 400 %), except data tables, maps and code.
- [ ] 1.4.11 Non-text contrast (AA): input borders, focus indicators, icons and chart marks ≥ 3:1 against adjacent colors. Disabled controls are exempt.
- [ ] 1.4.12 Text spacing (AA): nothing clips or overlaps with line-height 1.5, paragraph spacing 2em, letter-spacing 0.12em, word-spacing 0.16em.
- [ ] 1.4.13 Content on hover or focus (AA): tooltips dismissible (Esc), hoverable, persistent.

## Operable

- [ ] 2.1.1 Keyboard (A), 2.1.2 no keyboard trap (A): every action works with Tab, Shift+Tab, Enter, Space, Esc and arrow keys where the pattern needs them.
- [ ] 2.1.1 in navigation: a submenu opens with click, Enter and Space on a real `<button type="button">` that exposes its state (`aria-expanded`, or the browser does it with `popovertarget` or `<details>`). Hover may open it too, never as the only way. If the parent item has its own page, link and button are two controls (lint `a11y/nav-hash-toggle`, `a11y/hover-only-submenu`; the rest is the keyboard walk).
- [ ] 2.1.4 Character key shortcuts (A): a shortcut that is a single letter, digit or punctuation key can be turned off or remapped, or works only while its component has focus.
- [ ] 2.2.1 Timing adjustable (A): a time limit set by the page (a session that ends, a form that expires) can be turned off, adjusted, or extended after a warning that leaves at least 20 seconds to react. Real-time events, limits the task cannot do without and limits over 20 hours are exempt.
- [ ] 2.2.2 Pause, stop, hide (A): carousels, tickers and autoplay video have a pause control.
- [ ] 2.3.1 Three flashes (A). **AAA option** 2.3.3 Animation from interactions: motion triggered by interaction can be turned off; honor `prefers-reduced-motion`.
- [ ] 2.4.1 Bypass blocks (A): blocks repeated on every page can be skipped, by a skip link, landmarks or headings. **Toolkit rule:** a skip link to `<main>` as the first focusable element, visible on focus; landmarks and headings alone do not help keyboard users without a screen reader.
- [ ] 2.4.2 Page titled (A): the `<title>` describes the topic or purpose of the page. **Toolkit rule:** unique per page, page name first.
- [ ] 2.4.3 Focus order (A): logical; dialogs move focus in, trap it while open, return it to the trigger on close.
- [ ] 2.4.4 Link purpose (A): link text names the destination; no "click here", "mehr", "read more" without context. Same text, same destination.
- [ ] 2.4.5 Multiple ways (AA): a page can be found in more than one way: the navigation plus a search, a sitemap page or links from related pages. Steps of a process (a checkout) are exempt.
- [ ] 2.4.6 Headings and labels (AA): describe topic or purpose.
- [ ] 2.4.7 Focus visible (AA): on every focusable element, on every surface.
- [ ] 2.4.11 **New** Focus not obscured, minimum (AA): sticky headers, cookie banners and chat widgets never fully cover the focused element; use `scroll-padding-top` for sticky headers. **AAA options** 2.4.12 (not obscured at all) and 2.4.13 Focus appearance (≥ 2 px perimeter, 3:1 between focused and unfocused states).
- [ ] 2.5.1 Pointer gestures (A): what needs a path or several fingers (swiping a carousel, pinching a map) also works with single taps or clicks: buttons for previous and next, plus and minus.
- [ ] 2.5.2 Pointer cancellation (A): an action runs when the pointer is released, not when it goes down, so that moving away cancels it. Use `click`, not `mousedown` or `touchstart`.
- [ ] 2.5.3 Label in name (A): the accessible name contains the visible label text.
- [ ] 2.5.4 Motion actuation (A): what shaking or tilting the device triggers also has a control on the page, and the response to motion can be turned off.
- [ ] 2.5.7 **New** Dragging movements (AA): every drag (sliders, sortable lists, maps) has a single-pointer alternative such as buttons or a click.
- [ ] 2.5.8 **New** Target size, minimum (AA): pointer targets ≥ 24 × 24 CSS px, or smaller ones spaced so that a 24 px circle centred on each touches no other target and no other such circle (`render-check` `target-size` measures the size, not the spacing). Links inside a sentence are exempt. **Toolkit rule:** buttons, navigation items, form controls and icon buttons reach 44 × 44 px at phone widths (2.5.5, AAA, asks for 44 px at every width). Links inside a sentence stay exempt.

## Understandable

- [ ] 3.1.1 Language of page (A): `<html lang>` names the language of the page (`en`, `de`, `fr`); 3.1.2 (AA) `lang` on passages in another language.
- [ ] 3.2.1/3.2.2 On focus, on input (A): no context change, submit or new window just from focusing or selecting.
- [ ] 3.2.3/3.2.4 Consistent navigation and identification (AA): navigation in the same order on every page; the same function has the same name and icon everywhere.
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
