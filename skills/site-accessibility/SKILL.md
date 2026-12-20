---
name: site-accessibility
description: "Check a page or component against WCAG 2.2 AA, by script and by hand. Use before handing over a page, when building forms, navigation, dialogs or motion, or when asked about accessibility (a11y, barrierefrei, WCAG, EN 301 549), contrast, focus or screen readers."
license: CC-BY-4.0
---

<!-- last-reviewed: 2026-12-19 -->
# Accessibility

Baseline: **WCAG 2.2 level AA**. With `contrast: aaa` in the brand profile, text reaches 7:1 and large text 4.5:1 (1.4.6). This skill checks and reports; fixes go through `site-design`, `site-copy` or the stack skill.

## Start

1. Read `website-builder/setup.md` (in the project root; for a builder site in its local working folder): mode, stack, language, the address of the site, and under "Steps" the first open box, which is the next step. What it lists as out of scope is not worked on; a check that depends on it is reported as open. No setup file: go on if the request is one clear task; if the scope is open, ask the user to start `site-wizard`.
2. Read `website-builder/brand.md`, unless the setup says `brand: none`. If it names a `source_of_truth`, run `site-brand` mode C first. No profile: ask whether to create one with `site-brand`; never invent brand values.
3. Read the direction of the piece when it exists: `website-builder/direction/<page>.md`. It is confirmed when `confirmed_by` names a person.
4. Before reading or changing the site, its markup or its CSS, load the stack skill for what the setup names: `site-acss`, `site-etch`, `site-bricks`.
5. When the step is done, tick its box in `setup.md`, tell the user which step comes next and start it when the user says so. A step that cannot be finished stays open, with a line under it that says what is missing. A skill that only helps inside another step ticks nothing.

## Standards (checked 2026-12-19)

- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) is the current W3C Recommendation (5 October 2023, updated 12 December 2024). It adds nine criteria to 2.1 and removes 4.1.1 Parsing as obsolete. [What's new](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/).
- [WCAG 3.0](https://www.w3.org/TR/wcag-3.0/) is a Working Draft (latest 10 September 2026). Do not claim conformance to it.
- [EN 301 549 V4.1.1](https://www.etsi.org/deliver/etsi_en/301500_301599/301549/04.01.01_60/en_301549v040101p.pdf) (September 2026), the European standard for accessible ICT, takes WCAG 2.2 level AA as its requirements for web pages (clause 9). In some cases it asks for more, which this skill does not check: a page must not override the user's settings (9.7), video players need controls for subtitles and audio description (clause 7), products and services need accessible information about themselves (clause 12).

Whether a law applies to a site, and which one, is not a question this toolkit answers.

## When to use

- Before handing over any page (`site-verify` points here).
- While building forms, navigation, menus, dialogs, carousels, tabs, media or anything that moves.
- When the brand palette is set or changed: run the contrast matrix before any styling builds on it.

## Prohibitions

- Do not write "accessible", "barrier-free" or "compliant" as a verdict into a page or report, in any language. Write what was tested, on which pages, and with which result. An automated scan finds only a part of the issues, so its line reads "no automated violations; manual checks: …".
- Do not add ARIA when a native element does the job. Use `<button>`, `<a href>`, `<nav>`, `<dialog>`, `<details>`, `<label>`; ARIA only for patterns HTML lacks, and then the full pattern (roles, states, keys).
- Do not put `role="menu"`, `menubar` or `menuitem` on the links of a site navigation. These roles promise arrow-key handling that a list of links doesn't have. Use `<nav>` with a list of links, and a `<button aria-expanded>` for each submenu. Keep the roles only with the complete ARIA menubar keyboard pattern (lint `a11y/nav-menu-role`).
- Do not use `<div>` or `<span>` with a click handler as a control. Links go somewhere (`<a href>`); buttons do something (`<button type="button">`).
- Do not set a positive `tabindex`. Use `0` to make a custom widget focusable, `-1` for programmatic focus, otherwise fix the DOM order.
- Do not remove the focus outline without a replacement. Use `:focus-visible { outline: 2px solid <token>; outline-offset: 2px }` with ≥ 3:1 against the adjacent colors.
- Do not disable zoom (`user-scalable=no`, `maximum-scale=1`). Use `width=device-width, initial-scale=1`.
- Do not carry meaning by color alone (red field, green dot). Add text, an icon with a label, or a pattern.
- Do not put text in images. Use live text over the image and check contrast at the worst spot.
- Do not autoplay motion longer than 5 s, or sound, without a pause control. Use a visible pause button or no autoplay.
- Do not ignore `prefers-reduced-motion`. Remove parallax, zoom and scroll-linked movement under `reduce`; keep the information.
- Do not invent alt text for images whose content you can't see. Ask, or mark `[ALT: …]` as a placeholder.
- Do not block paste or require transcribing a code in a login. Allow password managers and paste (3.3.8).
- Do not judge from the builder canvas. Test the rendered frontend.

## Checklist

[`checklist.md`](checklist.md) lists all 55 criteria of WCAG 2.2 at level A and AA, grouped by the four WCAG principles, each with what to look for. It also holds the AAA options and the toolkit's own rules, which go beyond the standard and are marked.

- **Before building** a form, navigation, dialog, custom widget or motion, read the whole file: the requirements for one component sit in several groups (a form needs labels and errors, but also `autocomplete`, border contrast and a status message).
- **A full check is done** when every criterion has one of four answers in the report: `pass`, `fail`, `does not apply`, or `not tested` with the reason and who has to test it (a person with a screen reader, a real phone, a login the agent does not have). `not tested` is not a pass. List these items as open at the top of the report.
- **A check of one component** answers the items that component touches and names the items left out.
- **AAA options** are reported as recommendations, never as a fail. One becomes a requirement: 1.4.6, when the brand profile sets `contrast: aaa`.
- **Toolkit rules** are stricter than the criterion they stand with. Report a miss as "toolkit rule", not as a failed criterion.

## How to test

`<skills>` is the folder that holds the skill folders (the parent of the folder this file is in). Run from the project root, so that `website-builder/` is found.

1. **Contrast matrix of the brand.** `node <skills>/site-accessibility/scripts/contrast.mjs --brand <brand.md> --suggest` (or no flags inside a project with `website-builder/brand.md`). Every text role on every surface role, accents at 3:1. With `brand: none` there is no profile to read: check the pairs in use singly (`contrast.mjs <foreground> <background>`). A color listed as `not checked` has a role the script does not know: it has not passed. Name it in the report and ask which role it has. Single pairs, translucent overlays and AAA: `scripts/README.md`. Then measure real combinations on the page (text over images at the worst spot, hover states, focus rings). Disabled controls are exempt from 1.4.3 and 1.4.11.
2. **Automated scan** of the rendered URL, pinned versions:
   ```
   npx @axe-core/cli@4.14.0 <url> --tags wcag2a,wcag2aa,wcag21a,wcag21aa,wcag22aa,best-practice --exit --save <date>-<page>-axe.json --dir website-builder/reports
   ```
   It drives Chrome through ChromeDriver; if the versions don't match, install a matching driver (`npx browser-driver-manager install chrome`) or pass `--chromedriver-path`. Alternative: `npx lighthouse@13.6.0 <url> --only-categories=accessibility --output=json --output-path=website-builder/reports/<date>-<page>-lighthouse.json`. Scan every template and important state (menu open, form with errors, dialog open), at 390 and 1440 px.
3. **Render check.** `node <skills>/site-verify/scripts/render-check.mjs <url> --reduced-motion` measures reflow (the default widths start at 320 px, the 1.4.10 minimum), rendered text contrast (background from the browser, or from the rendered pixels where a pseudo-element, an overlay, opacity or a filter decides the colors; text over images reported as manual), gradient text, motion that ignores reduced motion, missing alt and names, targets below 24 px (and below the toolkit's 44 px) and zoom lock, with screenshots. Run it once without `--reduced-motion` too, and once with `--color-scheme dark` when the page has a dark variant; each run writes its own report folder. It complements the axe scan; it does not replace the manual checks.
4. **Manual checks.** Automated tools catch only part of WCAG failures; most of the checklist needs these. An agent with browser automation (key presses, emulated media features, the accessibility tree) runs them itself. What it cannot run gets the answer `not tested` and goes to the user.
   - Keyboard walk: Tab through the page without a pointer; skip link first; every control reachable and operable; focus visible and never hidden under sticky elements; Esc closes overlays; no trap.
   - Names, roles and states: read the accessibility tree of each template. Landmarks and the list of headings make sense, every control has a name, a role and its state, images and icons have the right name or none.
   - Screen reader: NVDA with Firefox or Chrome on Windows, VoiceOver with Safari on macOS or iOS. It needs a person. Until someone has listened, "errors and status messages are announced" (3.3.1, 4.1.3) is `not tested`.
   - Zoom 200 % and 400 % (or a 320 px wide window): no lost content, no horizontal scroll, sticky headers don't eat the screen.
   - Text spacing: add the 1.4.12 values as a stylesheet (`* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important } p { margin-bottom: 2em !important }`); nothing clips.
   - Reduced motion: emulate `prefers-reduced-motion: reduce` (`render-check --reduced-motion` does it) or turn on the setting of the operating system; movement stops, information stays.
   - Forms: submit empty and wrong; errors in text, linked, announced; autofill works. On a live site ask the user first: a submit sends mail or creates an entry.
   - Target size: no `target-size` finding of `render-check`. It reports targets below 24 px (WCAG 2.5.8) and, in their own findings, below the toolkit's 44 px (40 px from 1024 px wide); the spacing exception of 2.5.8 is yours to judge (checklist, 2.5.8).

## Where it goes

Save the report as `website-builder/reports/<YYYY-MM-DD>-<page>-a11y.md` in the data folder (create `website-builder/reports/` if missing). A file with that name is not replaced: the second report of the page on a day ends in `-02`. Contents: URL and widths tested, tool versions, contrast matrix output, scan summary with each violation (rule, element, criterion, fix), at the top the items answered `not tested` and who has to test them, then every checklist item with its answer and a note for each fail, open issues with owner. Raw scan JSON next to it.
