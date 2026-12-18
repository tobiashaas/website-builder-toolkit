# Roadmap and open work

State after 0.8.1 (2026-12-18). Items move to `CHANGELOG.md` when done. Changes follow `SCOPE.md`.

## Next

- [ ] **Accessibility checklist:** `site-accessibility/checklist.md` leaves out some A and AA criteria (for example 1.3.3, 1.3.4, 1.4.2, 1.4.5, 2.2.1, 2.4.5, 2.5.1, 2.5.2, 2.5.4). Add them or say per criterion why it is left out. Tabs built by hand in Etch have no ARIA pattern in the toolkit yet.
- [ ] **Privacy checks in `render-check`:** requests to third-party hosts before consent (fonts, scripts, video, maps), cookies set on first load, self-hosted fonts.
- [ ] **Performance checks in `render-check`:** page weight, largest images vs. displayed size, missing `loading="lazy"` below the fold, Largest Contentful Paint from the performance timeline (layout shift: done, `--layout-shift`). Done so far: `image-priority`, which takes the largest `img` of the first viewport as a stand-in for the LCP element; replace it with the real LCP entry.
- [ ] **Field-test the style position:** one real page with two variants from different starting points; adjust the stage thresholds from what the reviewer measures.
- [ ] **Second field test:** full wizard run on an Etch site (mode "Full website"), to test `site-etch` with native elements and the flow from structure to verify.
- [ ] **Test the skills.sh install** (`npx skills add tobiashaas/website-builder-toolkit`) and record the result in the README.

## Distribution

- [ ] Decide on the final plugin icon (it can be set only once in the developer portal).
- [ ] Submit to the official Claude Code marketplace (`claude-plugins-official`).
- [ ] Check whether Antigravity offers a public marketplace and submit there.
- [ ] GitHub Actions: run all script test suites on push (Node 18, 20, 22; Chrome for `render-check`).

## Scripts

- [ ] `render-check --direction`: tell status colors from brand colors (read the brand profile's palette); weigh hue families by area; tell photos from illustrations.
- [ ] `slop-lint`: `direction/shape` for Tailwind classes (`rounded-*`) and for values behind `var()`.
- [ ] Script that renders a reference URL and prints its style position.
- [ ] `render-check --css-effect`: judge state selectors (`:hover`, `:focus-visible`) by forcing the state through the DevTools protocol; read stylesheets from other origins; run over a list of URLs and report only what is redundant on all of them, and rules that match on none.
- [ ] `render-check` `nav-fit`: measure with text at 200 % as well.
- [ ] `render-check`: layout checks beyond reflow: overlapping elements, clipped text, empty bands at wide viewports.

- [ ] `slop-lint`: implement the lint hints listed in `site-etch` and `site-bricks` (deep div nesting, divs where containers belong, HTML inside code elements, `href="#"`).
- [ ] `slop-lint`: resolve `var(--…)` tokens when a token file is given; read JSX `style={{…}}` objects; check focus styles across files.
- [ ] `slop-lint`: better language detection for short German files.
- [ ] `render-check`: interactive states (open menus and dialogs, hover, focus), JavaScript-driven animations (GSAP, sliders), opacity of parent elements in contrast.
- [ ] `inventory` and `seo-check`: optional rendering through Chrome for JavaScript-built links and content; a real HTML parser instead of patterns.
- [ ] `render-check`: contrast of button text in `input type="submit"` and of placeholders; only text nodes are measured.
- [ ] `contrast.mjs`: parse `display-p3` and named colors.
- [ ] `seo-check`: confirm the recommended-property lists word for word against Google Search Central; merchant-listing requirements.

## Skills and docs

- [ ] `site-seo`: local landing pages for service areas without a location (what is allowed, what is a doorway page).
- [ ] Neutral example project in `examples/`: a fictional brand profile, structure and audit, so people see the outputs before using the skills.
- [ ] `docs/EVIDENCE.md`: add the WCAG 2.2, structured-data and SEO sources used since 0.1.0; review dates on every skill.
- [ ] Review every skill after the second field test and delete rules that didn't hold.
