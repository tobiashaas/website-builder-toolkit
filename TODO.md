# Roadmap and open work

State after 0.9.0 (2026-12-19). Items move to `CHANGELOG.md` when done. Changes follow `SCOPE.md`.

## Next

- [ ] **Accessibility patterns:** tabs built by hand in Etch have no ARIA pattern in the toolkit yet.
- [ ] **Privacy checks in `render-check`:** requests to third-party hosts before consent (fonts, scripts, video, maps), cookies set on first load, self-hosted fonts.
- [ ] **Performance checks in `render-check`:** page weight, largest images vs. displayed size, missing `loading="lazy"` below the fold, Largest Contentful Paint from the performance timeline (layout shift: done, `--layout-shift`). Done so far: `image-priority`, which takes the largest `img` of the first viewport as a stand-in for the LCP element; replace it with the real LCP entry.
- [ ] **Field-test the style position:** one real page with two variants from different starting points; adjust the stage thresholds from what the reviewer measures.
- [ ] **Second field test:** full wizard run on an Etch site (mode "Full website"), to test `site-etch` with native elements and the flow from structure to verify.

## From the review of 0.8.1

Reproduced in the review of 2026-12-18 and still open. Skills first, then false alarms, then the rest.

Skills

- [ ] **Profile or prohibition**, rest: the fix texts of the style rules in `slop-lint` still read as if a gradient or a heavy weight were always wrong; the interview in `site-brand` has no question for `register`, `contrast`, `accent_budget`, `style`, the type weights and the spacing scale.
- [ ] **Builder sites have no files to lint:** say how a page on Etch or Bricks becomes files for `slop-lint` (saved frontend HTML, exported CSS), and test it on one site for false alarms from plugin markup.
- [ ] **One owner per rule:** the motion default, entrance and keyboard rules, exclamation marks, radius, focus color and the order in `site-verify` are stated in several skills with different words.
- [ ] **Live-site actions:** backup before the write and a way back in `acss-dashboard.md`; worst-case content on staging with cleanup.
- [ ] **`site-etch`**, decided on 2026-12-19: cut it down to what the toolkit asks on top of Etch's own skills: where styles belong, not overwriting the user's edits, verifying on the frontend, lint hints. Facts to verify again. Found in the flow test of 0.9.0: no file says where title, description, Open Graph and JSON-LD are written on an Etch site (the write rule forbids core routes and post meta and names no other way), nor how a new session gets the connected tab.
- [ ] **`brand: none` has no color check:** no rule compares the CSS with the neutral token set, so an invented accent passes lint and render (`one-accent` allows one hue family). The check is by hand until then (`site-design`).
- [ ] **What a step leaves for the next session:** `site-design` writes no file, and the report of `site-verify` asks for what changed per pass.

False alarms

- [ ] `render-check` contrast: an error with a ratio against a background that is not there (panel drawn by `::before`); unreadable text that is not reported; the color scheme measured depends on the machine.
- [ ] `render-check --css-effect`: the start state of a scroll reveal is reported as without effect; centering and `height: auto` at the README's example widths.
- [ ] `seo-check`: `jsonld-not-visible` for content that is on the page; `empty-anchor` for a link named by an SVG; `canonical-target` depends on the order of the URLs.
- [ ] `slop-lint`: `a11y/outline-none` on `:focus:not(:focus-visible)`, and any focus rule in the file exempts every removal; word lists at error level on literal use; file-wide rules fire on comments and docs.

Scripts, other

- [ ] Reports: a second run on the same day replaces the first (`inventory`, also for another site; `render-check` output folder, which is `localhost` for every local page; `seo-check`, which writes one folder for all pieces of a run).
- [ ] `inventory`: a throttling server gives "broken page" errors; a sitemap over 5 MB and sitemap files past the 50th are dropped without notice; `Crawl-delay` is a pause per worker; an output folder that cannot be written crashes after the crawl; `<meta http-equiv="refresh">` and `nofollow` are neither followed nor reported; a page linked only from a folded query URL has no click depth; `SKILL.md` promises two things the script does not do.
- [ ] `seo-check`: types of structured data that are never validated; hreflang codes and failed alternates; a URL behind a redirect is requested although `robots.txt` disallows it; a canonical in the HTTP `Link` header; valid BCP 47 tags reported as `invalid-lang`; a body over 5 MiB is cut without notice; a malformed inventory row crashes; `--from-inventory` still decides by redirect hops which rows are pages, `inventory` no longer does. Street and postal-code patterns for the comparison with the profile fit German addresses only.
- [ ] `render-check`: `--reduced-motion` misses entrance animations; nothing inside shadow DOM or iframes is checked; `layout-shift` names an unrelated image as the cause; `scroll-reveal` reports working reveals; `accessible-name` counts hidden content; `target-size` measures the line box of inline links; `nav-fit` calls a closed dropdown cut off; the contrast cap is silent; a page that navigates by itself; a URL that is not HTML ends in a raw TypeError; `--chrome` with a file that is no browser; no time limit on the first connection to Chrome.
- [ ] `contrast`: the verdict is for the unrounded color while the printed hex can have the opposite one; a single pair ignores the level of the profile; `--suggest` misses white and black; a profile with light and dark surfaces always fails; the out-of-sRGB note is missing in brand mode.
- [ ] `slop-lint`: `\u` escapes in JSON; the project language overrides a page's own `lang`; `setup.md` and direction files with a blank first line lose their front matter; files that are not UTF-8; `.less`, `.mjs`, `.cjs` are never linted; config keys that cannot be applied are accepted; `address_overrides` depend on the current folder; JSX sentences with `;` are dropped as code; `brand/address-sie` never matches "Ihr".
- [ ] One profile parser in three places: `slop-lint` and `contrast` share a copy that a test compares; `seo-check` reads `name` with its own pattern.

## Distribution

- [ ] Decide on the final plugin icon (it can be set only once in the developer portal).
- [ ] Submit to the official Claude Code marketplace (`claude-plugins-official`).
- [ ] Check whether Antigravity offers a public marketplace and submit there.
- [ ] GitHub Actions: run all script test suites on push (Node 18, 20, 22; Chrome for `render-check`).

## Scripts

- [ ] `render-check --direction`: tell status colors from brand colors (read the brand profile's palette); weigh hue families by area; tell photos from illustrations.
- [ ] `slop-lint`: `direction/shape` for Tailwind classes (`rounded-*`) and for values behind `var()`; it reports radii above the stage only, and `direction/type-contrast` exists for `flat` and `medium` only, so a too small headline passes with `strong`.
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
