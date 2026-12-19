---
name: site-polish
description: "Take a working page from fine to finished: every state, the details people feel, and what may move. Use when something works but feels off or unfinished, when adding or reviewing animation, or when asked to polish or refine."
license: CC-BY-4.0
---

<!-- last-reviewed: 2026-11-17 -->
# Polish

Composes with: `site-design` (structure comes first), `site-verify` (frame-by-frame checks). Motion rules: [motion.md](motion.md).

For a piece that works but doesn't feel finished. Structure before details: polishing the wrong structure is wasted work.

## Start

1. Read `website-builder/setup.md` (in the project root; for a builder site in its local working folder): mode, stack, language, the address of the site, and under "Steps" the first open box, which is the next step. What it lists as out of scope is not worked on; a check that depends on it is reported as open. No setup file: go on if the request is one clear task; if the scope is open, ask the user to start `site-wizard`.
2. Read `website-builder/brand.md`, unless the setup says `brand: none`. If it names a `source_of_truth`, run `site-brand` mode C first. No profile: ask whether to create one with `site-brand`; never invent brand values.
3. Read the direction of the piece when it exists: `website-builder/direction/<page>.md`. It is confirmed when `confirmed_by` names a person.
4. Before reading or changing the site, its markup or its CSS, load the stack skill for what the setup names: `site-acss`, `site-etch`, `site-bricks`.
5. When the step is done, tick its box in `setup.md`, tell the user which step comes next and start it when the user says so. A step that cannot be finished stays open, with a line under it that says what is missing. A skill that only helps inside another step ticks nothing.

## Score

A score is only useful if someone other than the author gives it. Ask a fresh reviewer (a person, or an agent with no context and only the render and this table) and report its score, not your own.

| Score | Meaning |
| --- | --- |
| 3 | Works, and looks like every other site in the category |
| 5 | Designed at rest; empty, error and loading states or motion are still defaults |
| 7 | Every state designed, motion correct, nothing memorable yet |
| 8 | One thing people would screenshot; no defect visible at viewing size |
| 9 | That thing holds in every state and input path; a competitor would copy it |
| 10 | Not awarded to your own work |

## Loop

1. Name the weakest thing on screen in one sentence.
2. Fix it with one change you can justify in a sentence. "Looks better" is not a reason.
3. Re-render, re-lint, re-score.
4. Stop when two rounds in a row don't change the score.

When stuck: remove something; look at one element at three times the size; compare side by side with the best example in the category at the same size and name the gap; make three genuinely different versions of the weak part and keep one.

## States

Map every state and design the unhappy ones: empty, loading, error, success, offline, very long content, very short content, no image. The end of a flow is what people remember; success should be more than a label swap.

### Worst-case content

Demo content is chosen, mostly unnoticed, so that the design looks good. Before a template that is filled from data counts as finished, render it once with each of these, through the same source as the real content (the CMS entry, the loop, the fixture), never by editing the markup:

| Value | Example | What tends to break |
| --- | --- | --- |
| Long name | Aleksandra Wiśniewska-Kowalczyk | wraps, pushes the button out of the row |
| One long word | Datenschutzerklärung, Benachrichtigungseinstellungen | sticks out of a card or button; fix: `overflow-wrap: anywhere`, `min-width: 0` on flex and grid children |
| Long address | bartholomew.fitzgerald@northwind-holdings.example.com | no place to break |
| Very short | Jo, a one-word title | columns look empty, tiny click target |
| Missing optional field | no role, no image, no price | an orphaned dash, a collapsed row, a broken image icon |
| None, one, very many | 0, 1 and 200 entries | no empty state, "1 entries", a grid with a single lonely card |
| One far larger than the rest | a 2,000-character text among short ones | rows stretched to the tallest item |
| Odd image | 4000 × 200 px, 200 × 4000 px, a transparent logo | distortion; fix: `object-fit: cover` and a fixed `aspect-ratio` |

Test entries in the real data source are entries on the site. Where the setup names a staging or local copy, create them there. On the live site:

- Ask the user first, and say how many entries you will create and where.
- Give every test entry the same mark at the start of its title (`zz-test`), so that a search finds all of them.
- Delete them when the check is done, and search for the mark once more: no result. The report names what was created and says that it is gone.

For every long text decide: wrap (names and titles the reader needs in full), cut at the end with a way to read the rest (secondary text), or clamp to a number of lines (previews in cards). Never cut numbers, prices or dates. `render-check --long-content` tests the long word on the rendered page; the other rows need the real data source.

Skeletons reserve the size of the expected content without clipping it, so nothing jumps when it arrives. A shimmer runs only under `prefers-reduced-motion: no-preference` and ends with the loading. The placeholders are `aria-hidden="true"` and `inert`; one `role="status"` element per loading area, outside them and in the page from the start, says once that it is loading.

## Details people feel (check these first)

| Check | Rule |
| --- | --- |
| Forms | 16 px inputs, real labels, `autocomplete`, Enter submits, errors keep the input |
| Hit area | ≥ 44 × 44 px on touch (toolkit rule; the pass line of WCAG 2.5.8 is 24 px, see `site-accessibility`, checklist 2.5.8), ≥ 40 × 40 px on desktop, no overlaps; links inside a sentence are exempt |
| Contrast | text ≥ 4.5:1, large text and icons ≥ 3:1, on the real background |
| Layout shift | measured on a slow load with `render-check --layout-shift`, not judged on a fast machine; fixed dimensions or `aspect-ratio` for images and late content, reserved space for banners and embeds; `font-size-adjust` with the web font's aspect value (not `from-font`) so the fallback font comes close to the web font |
| First image | the largest image of the first viewport has `fetchpriority="high"` and no `loading="lazy"`; at most two high-priority images per page |
| Numbers | `font-variant-numeric: tabular-nums` where they change or align |
| Weight on hover | never change `font-weight` on hover or selection; use color |
| Typography | real quotes and ellipsis for the language, `text-wrap: balance` on headings (not on boxes with a visible background or border), `pretty` on body, 45–75 characters per line |
| Alignment | two or three dominant vertical lines per screen; optical over mathematical where they differ |
| Focus | visible, neutral color, never removed |
| Press | slight scale-down (about 0.96), never below 0.95 |
| Stacking | a fixed z-index scale; no `9999` |
| Decoration | `pointer-events: none` so it can't steal clicks |
| First paint | resolve state before render; no default-then-correct flash |
| Phone | first screen with `min-height: 100svh`, not `100vh` (the browser bar cuts it off); hover styles that move or grow something inside `@media (hover: hover) and (pointer: fine)`, press feedback with `:active`; never `user-scalable=no` |

## Report

Score from the fresh reviewer, what changed per round with its reason, the thing people would screenshot (or that there isn't one yet), and what still stands between the piece and the next score.
