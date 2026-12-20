---
name: site-verify
description: "Check design and copy work with evidence before calling it done: render at every width, lint, measure, trace facts, fresh reviewer. Use after every pass and before handing over any page, screen or text."
license: CC-BY-4.0
---

<!-- last-reviewed: 2026-12-20 -->
# Verify

Nothing is done because the agent thinks it looks right. Agents tend to report "done" as soon as their own checks pass, and errors compound across steps. A render, a lint run, a measurement or a person decides. Run the short check after every pass and the full check before handing over.

## Start

1. Read `website-builder/setup.md` (in the project root; for a builder site in its local working folder): mode, stack, language, the address of the site, and under "Steps" the first open box, which is the next step. What it lists as out of scope is not worked on; a check that depends on it is reported as open. No setup file: go on if the request is one clear task; if the scope is open, ask the user to start `site-wizard`.
2. Read `website-builder/brand.md`, unless the setup says `brand: none`. If it names a `source_of_truth`, run `site-brand` mode C first. No profile: ask whether to create one with `site-brand`; never invent brand values.
3. Read the direction of the piece when it exists: `website-builder/direction/<page>.md`. It is confirmed when `confirmed_by` names a person.
4. Before reading or changing the site, its markup or its CSS, load the stack skill for what the setup names: `site-acss`, `site-etch`, `site-bricks`.
5. When the step is done, tick its box in `setup.md`, tell the user which step comes next and start it when the user says so. A step that cannot be finished stays open, with a line under it that says what is missing. A skill that only helps inside another step ticks nothing.

## Widths

This is the one place that sets them; other skills point here.

- **Short set**, while working and after every pass: 390 and 1440 px wide.
- **Full set**, before handing over: 320, 390, 768, 1024, 1280, 1440 and 1920 px wide. 320 px is the reflow minimum of WCAG 1.4.10. It is the default of `render-check`.

## After every pass

1. Re-render the changed area at the short set of widths: `render-check <url> --widths 390,1440`, or screenshots at both widths. With a direction: `--widths 390,1280,1440 --direction <direction.md>`, because type contrast and density are judged at the width closest to 1280 px.
2. Run `node <skills>/site-audit/scripts/slop-lint.mjs <changed paths> [--brand <brand.md>] [--direction <direction.md>] [--adapter …] [--lang …]`. Leave out `--brand` when the setup says `brand: none`.
3. Fix every finding of level `error` before the next pass starts. Where a pass in `site-design` names rules that must be clean, no finding of those rules may be left at any level, also `info`.

`<skills>` is the folder that holds the skill folders (the parent of the folder this file is in). Run from the project root, so that `website-builder/` is found.

`render-check` and `seo-check` take http(s) addresses only. Serve a page that exists as local files first (the project's dev server, or `python3 -m http.server` in its folder) and check `http://localhost:<port>/…`.

## Before handing over

Re-read the prohibitions in `site-design` first, then run this as a separate review, not as part of building.

**Render**
- [ ] Screenshots of every page and state at the full set of widths, plus the social preview size if it will be shared.
- [ ] Verified on the rendered frontend, not in the editor or builder canvas.
- [ ] No console errors, failed requests or flash of unstyled content.
- [ ] `render-check <url> --layout-shift --long-content` on every template: nothing moves while the page loads slowly, and one long word breaks no heading, button, card or navigation. Fix a shift at its cause (reserved space, `width` and `height`, `aspect-ratio`), never by hiding or delaying content.
- [ ] Templates filled from data (posts, products, team, loops in Etch or Bricks) rendered once with the worst realistic content: see "Worst-case content" in `site-polish`.

`render-check` renders the live URL in the local Chrome (Node 22+) at every width above and measures overflow (1.4.10), text contrast over the real background, gradient text, endless animations, alt text, image priority (largest image of the first viewport), accessible names, 24 px targets, zoom lock and console errors; screenshots and `report.md` go to `website-builder/reports/<date>-<slug>-render/`, and every later run of the page on that day to its own folder (`…-render-02/`). Exit 1 means an error-level finding. Fix those and check every `manual` finding by hand. A `load` error means the page did not load (error status, block page, no answer): the widths marked `not measured` have not passed, so get the page to load and run again. Exit 2 means the run itself did not finish. Details: `scripts/README.md`.

```
node <skills>/site-verify/scripts/render-check.mjs <url> [--reduced-motion] [--color-scheme dark] [--level aaa] [--direction <direction.md>] [--layout-shift] [--long-content] [--css-effect] [--compare <old-url>]
```

Add `--level aaa` when the profile sets `contrast: aaa`. The page is rendered in the light color scheme. If it has a dark variant (`prefers-color-scheme`, `light-dark()`), run it a second time with `--color-scheme dark`.

**Move** (the site moved to another host, builder or theme, or was rebuilt to look as before)
- [ ] `render-check <new-url> --compare <old-url>` on every page, at the full set of widths: each `compare` finding fixed, or listed in the report with its reason. The checks above can all pass while a margin, a background or a line height changed; only the comparison shows that. It compares the computed styles and the pixels of both pages, element by element, so what only moved is not counted again. Each finding about other styles ends with whether it shows (`it looks the same`, `it looks different`, `it is not drawn at this width`, …); areas that look different are listed only where no style or text changed, such as another image file or svg drawing. Elements with the same difference are one finding that says how many more there are. The other checks run on the old page too: a finding it has as well ends with `[also in the old page]` (or `[in the old page: …]`), so the report can tell what the move broke from what was there before, and what only the old page had is listed once. `compare-<width>.png` in the report folder marks every difference, next to `old-<width>.png`. A screenshot diff of your own adds nothing to it.
- [ ] By hand on both pages, because the comparison sees the loaded page only: hover and focus, open menus and dialogs, and what the scripts do (a dialog opens, takes focus and closes with Escape).
- [ ] The head of both pages, from the source of each: title, description, canonical, social image and structured data.

**CSS** (when CSS was written or changed)
- [ ] `render-check <url> --css-effect` on every template. A declaration is deleted only when it is reported on every template that loads the stylesheet; the check sees the page as it was parsed, as it was loaded and after one scroll pass, not open menus or dialogs. Remove one finding at a time and run again; two rules with the same value hide each other, and the finding names the twin.
- [ ] The report's `left out` line holds only framework and core stylesheets; otherwise name the project's with `--css-only`.
- [ ] Rules that match nothing: checked against the other pages, then deleted or kept with a reason.

**Lint**
- [ ] `slop-lint` passes at `--fail-on error` with brand (when there is a profile), adapter and language set.
- [ ] Remaining warnings are listed in the report with a reason.
- [ ] `direction/*` findings: none. They are warnings, so the exit code does not catch them. `direction/not-confirmed` means the user has not confirmed the direction: nothing is handed over before that.
- [ ] `copy/marked-placeholder` findings: none, or each one listed in the report as open. In mode `build` they are expected; list them.

**Style position** (when the direction sets one)
- [ ] `render-check <url> --direction <direction.md>`: no `style-position` finding, or each one listed with a reason. They are warnings, so the exit code does not catch them.
- [ ] By eye, because the script cannot tell: status colors counted as brand colors, and whether the image is a photo or an illustration as the stage says.

**Measure**
- [ ] Contrast: body text and labels ≥ 4.5:1, large text and UI ≥ 3:1, measured over the real background (images, overlays). With `contrast: aaa` in the profile: 7:1 and 4.5:1 for text.
- [ ] Links in running text are recognisable as links.
- [ ] Keyboard: every action reachable, focus visible, order logical.
- [ ] Reduced motion: same information, no movement.
- [ ] On a real phone, not only in the emulation: hover states don't stick after a tap, the first screen is not cut off by the browser bar, no input zooms the page.
- [ ] Targets: no `target-size` finding of `render-check` (24 × 24 px, WCAG 2.5.8), and buttons, navigation items and form controls reach 44 × 44 px at phone widths (toolkit rule). Links inside a sentence are exempt. Detail: `site-accessibility`, checklist 2.5.8.
- [ ] Fonts load from one source; each weight used is actually loaded.

**SEO** (pages that should rank: those with a main search term in `structure.md`)
- [ ] `site-seo` check passed: `node <skills>/site-seo/scripts/seo-check.mjs <url> [--brand website-builder/brand.md]`.

**Content** (not in mode `build`: there the text is placeholders, and the open ones are listed)
- [ ] Every number, name and claim traced to the profile's facts table.
- [ ] No placeholder text (lint `copy/placeholder-content`, `copy/marked-placeholder`), no typos, consistent capitalization.
- [ ] No claim contradicts another one on the site. Compare delivery, availability, guarantees, prices and opening hours across hero, footer, pop-ups, FAQ and offer pages ("open all week" in the hero, "closed on Mondays" in the footer). The profile's facts table decides; if it is silent, ask.
- [ ] Metadata, page titles, social preview image correct.

**Motion** (if anything moves)
- [ ] Watched frame by frame or as a contact sheet: first frame responds at once, last frame settles without a jump, no frame shows a wrong state, interrupting halfway returns smoothly.

**Accessibility:** run `site-accessibility` (WCAG 2.2 AA, contrast matrix, axe scan, manual checks) before handing over.

**Final audit** from `site-design`, then a score from a fresh reviewer (`site-polish`). The score is reported, not a gate: no number has to be reached before handing over. In mode `build` there is no score.

Order of the review: CSS without effect first (it changes the stylesheet), then the final audit from `site-design` (it may still change the piece), then render, lint, measurements and accessibility on the result, then the score. A measurement or score taken before the last change is void.

## Optional

- Dashboards: review against the cooperative dashboard heuristics by Setlur et al. (IEEE TVCG 2023, arXiv 2308.04514).
- Important pages: a five-second test or think-aloud with real readers. The toolkit can't run it; recommend it in the report.

## Report

Save it as `website-builder/reports/<YYYY-MM-DD>-<page>.md` (create the folder if it is missing). A file with that name is not replaced: the second report of the page on a day ends in `-02`. `render-check` keeps its screenshots in its own report folder; screenshots taken another way go to `website-builder/screenshots/<YYYY-MM-DD>-<page>/`.

Direction, what changed (per pass, where known), lint summary, measurements, screenshots or their paths, score and reviewer, open issues (placeholders that are still open, warnings that stay, checks nobody ran).
