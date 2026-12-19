---
name: site-accessibility
description: "Check a page or component against WCAG 2.2 AA, by script and by hand. Use before handing over a page, when building forms, navigation, dialogs or motion, or when asked about accessibility (a11y, barrierefrei, WCAG, EAA), contrast, focus or screen readers."
license: CC-BY-4.0
---

<!-- last-reviewed: 2026-11-08 -->
# Accessibility

Baseline: **WCAG 2.2 level AA**. AAA where it costs little or the brand profile sets `contrast: aaa` (7:1 body text). This skill checks and reports; fixes go through `site-design`, `site-copy` or the stack skill.

## Status (checked 2026-11-08)

- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) is the current W3C Recommendation (5 October 2023, updated 12 December 2024). It adds nine criteria to 2.1 and removes 4.1.1 Parsing as obsolete. [What's new](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/).
- [WCAG 3.0](https://www.w3.org/TR/wcag-3.0/) is a Working Draft (latest 10 September 2026). Do not claim conformance to it.
- The [European Accessibility Act](https://commission.europa.eu/strategy-and-policy/policies/justice-and-fundamental-rights/disability/european-accessibility-act-eaa_en) ([Directive (EU) 2019/882](https://eur-lex.europa.eu/eli/dir/2019/882/oj)) applies since 28 June 2025, among others to e-commerce, banking and booking services for consumers. Germany implements it as the [BFSG](https://www.gesetze-im-internet.de/bfsg/) with the BFSGV; micro-enterprises offering services are exempt.
- The technical benchmark is EN 301 549. V3.2.1 (the version cited for public-sector sites) maps to WCAG 2.1 AA; [V4.1.1](https://www.etsi.org/deliver/etsi_en/301500_301599/301549/04.01.01_60/en_301549v040101p.pdf) (September 2026) adopts WCAG 2.2 and is meant to become the harmonised standard for the EAA, but was not yet cited in the Official Journal at review time. WCAG 2.2 AA covers both, since 2.2 only adds to 2.1.

This is orientation, not legal advice. Whether a site falls under the BFSG, and which exemptions apply, is for the owner and their counsel. Do not write "BFSG-compliant" or "barrierefrei" into a page or report; write what was tested and with which result.

## When to use

- Before handing over any page (`site-verify` points here).
- While building forms, navigation, menus, dialogs, carousels, tabs, media or anything that moves.
- When the brand palette is set or changed: run the contrast matrix before any styling builds on it.

## Prohibitions

- Do not report "accessible" or "WCAG compliant" from an automated scan. Tools find a part of the issues; the rest needs a person or a keyboard. Write "no automated violations; manual checks: …".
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

[`checklist.md`](checklist.md) holds the WCAG 2.2 criteria of level A and AA that this toolkit checks, grouped by the four WCAG principles, each with what to look for and the AAA options. It is not the whole standard; the link at its top leads to every criterion.

- **Before building** a form, navigation, dialog, custom widget or motion, read the whole file: the requirements for one component sit in several groups (a form needs labels and errors, but also `autocomplete`, border contrast and a status message).
- **A full check is done** when every item of `checklist.md` has an answer in the report: pass, fail or does not apply. AAA options need an answer only when the brand profile sets `contrast: aaa`.
- **A check of one component** answers the items that component touches and names the items left out.

## How to test

`<skills>` is the folder that holds the skill folders (the parent of the folder this file is in). Run from the project root, so that `website-builder/` is found.

1. **Contrast matrix of the brand.** `node <skills>/site-accessibility/scripts/contrast.mjs --brand <brand.md> --suggest` (or no flags inside a project with `website-builder/brand.md`). Every text role on every surface role, accents at 3:1. A color listed as `not checked` has a role the script does not know: it has not passed. Name it in the report and ask which role it has. Single pairs, translucent overlays and AAA: `scripts/README.md`. Then measure real combinations on the page (text over images at the worst spot, hover and disabled states, focus rings).
2. **Automated scan** of the rendered URL, pinned versions:
   ```
   npx @axe-core/cli@4.14.0 <url> --tags wcag2a,wcag2aa,wcag21a,wcag21aa,wcag22aa,best-practice --exit --save <date>-<page>-axe.json --dir website-builder/reports
   ```
   It drives Chrome through ChromeDriver; if the versions don't match, install a matching driver (`npx browser-driver-manager install chrome`) or pass `--chromedriver-path`. Alternative: `npx lighthouse@13.6.0 <url> --only-categories=accessibility --output=json --output-path=website-builder/reports/<date>-<page>-lighthouse.json`. Scan every template and important state (menu open, form with errors, dialog open), at 390 and 1440 px.
3. **Render check.** `node <skills>/site-verify/scripts/render-check.mjs <url> --reduced-motion` measures reflow (the default widths start at 320 px, the 1.4.10 minimum), rendered text contrast (background from the browser, text over images reported as manual), gradient text, motion that ignores reduced motion, missing alt and names, targets below 24 px and zoom lock, with screenshots. Run it once without `--reduced-motion` too. It complements the axe scan; it does not replace the manual checks.
4. **Manual checks.** Automated tools catch only part of WCAG failures; most of the checklist needs these:
   - Keyboard walk: unplug the mouse; Tab through the page; skip link first; every control reachable and operable; focus visible and never hidden under sticky elements; Esc closes overlays; no trap.
   - Screen reader smoke test: NVDA with Firefox or Chrome on Windows, VoiceOver with Safari on macOS or iOS. Landmarks and headings list make sense, every control announces name, role and state, images and icons read correctly, errors and status messages are announced.
   - Zoom 200 % and 400 % (or a 320 px wide window): no lost content, no horizontal scroll, sticky headers don't eat the screen.
   - Text spacing: apply the 1.4.12 values with a bookmarklet or user stylesheet; nothing clips.
   - Reduced motion: turn on the OS setting; movement stops, information stays.
   - Forms: submit empty and wrong; errors in text, linked, announced; autofill works.
   - Target size: measure small icons, close buttons, pagination and inline controls at 390 px.

## Where it goes

Save the report as `website-builder/reports/<YYYY-MM-DD>-<page>-a11y.md` in the data folder (create `website-builder/reports/` if missing). Contents: URL and widths tested, tool versions, contrast matrix output, scan summary with each violation (rule, element, criterion, fix), the checklist items with pass, fail or does not apply and a note for each fail, open issues with owner. Raw scan JSON next to it.
