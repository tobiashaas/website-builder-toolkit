# Roadmap and open work

State after 0.11.0 (2026-12-20). Items move to `CHANGELOG.md` when done. Changes follow `SCOPE.md`.

## Next

- [ ] **Accessibility patterns:** tabs built by hand in Etch have no ARIA pattern in the toolkit yet.
- [ ] **Performance checks in `render-check`:** page weight, largest images vs. displayed size, missing `loading="lazy"` below the fold, requests to other hosts on first load (fonts, scripts, video, maps), Largest Contentful Paint from the performance timeline (layout shift: done, `--layout-shift`). Done so far: `image-priority`, which takes the largest `img` of the first viewport as a stand-in for the LCP element; replace it with the real LCP entry.
- [ ] **Field-test the style position:** one real page with two variants from different starting points; adjust the stage thresholds from what the reviewer measures.
- [ ] **`--long-content` names the cause:** a grid without template columns, a flex column with `align-items: start`, `white-space: nowrap` on the element or a parent. The restaurant run needed three different fixes for the same finding.

## From the review of 0.8.1

Reproduced in the review of 2026-12-18 and still open. Skills first, then the scripts.

Skills

- [ ] **Profile or prohibition**, rest: the fix texts of the style rules in `slop-lint` still read as if a gradient or a heavy weight were always wrong; the interview in `site-brand` has no question for `register`, `contrast`, `accent_budget`, `style`, the type weights and the spacing scale.
- [ ] **Builder sites have no files to lint:** say how a page on Etch or Bricks becomes files for `slop-lint` (saved frontend HTML, exported CSS), and test it on one site for false alarms from plugin markup.
- [ ] **One owner per rule:** the motion default, entrance and keyboard rules, exclamation marks, radius, focus color and the order in `site-verify` are stated in several skills with different words.
- [ ] **`site-etch`**, rest: the rewrite was read against the skills an Etch Studio tab serves (2026-12-19). The skills of an Etch for WordPress tab were not at hand: compare them too, above all where titles, descriptions, Open Graph and JSON-LD are written there and whether a save still writes over the user's unsaved work.
- [ ] **`brand: none` has no color check:** no rule compares the CSS with the neutral token set, so an invented accent passes lint and render (`one-accent` allows one hue family). The check is by hand until then (`site-design`).
- [ ] **What a step leaves for the next session:** `site-design` writes no file, and the report of `site-verify` asks for what changed per pass.

Scripts

- [ ] `inventory`: a throttling server gives "broken page" errors; a sitemap over 5 MB and sitemap files past the 50th are dropped without notice; `Crawl-delay` is a pause per worker; an output folder that cannot be written crashes after the crawl; `<meta http-equiv="refresh">` and `nofollow` are neither followed nor reported; a page linked only from a folded query URL has no click depth; `SKILL.md` promises two things the script does not do.
- [ ] `seo-check`: types of structured data that are never validated; hreflang codes and failed alternates; a URL behind a redirect is requested although `robots.txt` disallows it; a canonical in the HTTP `Link` header; valid BCP 47 tags reported as `invalid-lang`; a body over 5 MiB is cut without notice; a malformed inventory row crashes; `--from-inventory` still decides by redirect hops which rows are pages, `inventory` no longer does. Street and postal-code patterns for the comparison with the profile cover German and English addresses only.
- [ ] `render-check`: `--reduced-motion` misses entrance animations; nothing inside shadow DOM or iframes is checked; `layout-shift` names an unrelated image as the cause; `scroll-reveal` reports working reveals; `accessible-name` counts hidden content; `target-size` measures the line box of inline links; `nav-fit` calls a closed dropdown cut off; the contrast cap is silent; a page that navigates by itself; a URL that is not HTML ends in a raw TypeError; `--chrome` with a file that is no browser; no time limit on the first connection to Chrome.
- [ ] `render-check --css-effect`: rules with more than 60 declarations are never judged, and the summary names other reasons for them; a project file with `reset` in its name (`presets.css`) is left out as framework; rules from an `@import` carry the name of the importing stylesheet; with `--css-only`, stylesheets that only missed the pattern are listed as framework or core; the twin of a declaration is named only when selector and text are the same.
- [ ] `contrast`: the verdict is for the unrounded color while the printed hex can have the opposite one; a single pair ignores the level of the profile; `--suggest` misses white and black; a profile with light and dark surfaces always fails (reproduced in the restaurant run, where one of the expected failures hid a real one: the accent on the dark surface at 1.38:1, the fill of the primary button there); the out-of-sRGB note is missing in brand mode.
- [ ] `slop-lint`: `\u` escapes in JSON; the project language overrides a page's own `lang`; `setup.md` and direction files with a blank first line lose their front matter; files that are not UTF-8; `.less`, `.mjs`, `.cjs` are never linted; config keys that cannot be applied are accepted; `address_overrides` depend on the current folder; JSX sentences with `;` are dropped as code; `brand/address-sie` never matches "Ihr".
- [ ] One profile parser in three places: `slop-lint` and `contrast` share a copy that a test compares; `seo-check` reads `name` with its own pattern.

## Distribution

- [ ] Decide on the final plugin icon (it can be set only once in the developer portal).
- [ ] Submit to the official Claude Code marketplace (`claude-plugins-official`).
- [ ] Check whether Antigravity offers a public marketplace and submit there.
- [ ] GitHub Actions: the suites run on Linux only. Add a Windows and a macOS runner (paths, pipes, signals, where Chrome is found).

## Scripts

- [ ] `render-check --direction`: tell status colors from brand colors (read the brand profile's palette); weigh hue families by area; tell photos from illustrations.
- [ ] `slop-lint`: `direction/shape` for Tailwind classes (`rounded-*`) and for values behind `var()`; it reports radii above the stage only, and `direction/type-contrast` exists for `flat` and `medium` only, so a too small headline passes with `strong`.
- [ ] Script that renders a reference URL and prints its style position.
- [ ] `render-check --css-effect`: judge state selectors (`:hover`, `:focus-visible`) by forcing the state through the DevTools protocol; read stylesheets from other origins; run over a list of URLs and report only what is redundant on all of them, and rules that match on none.
- [ ] `render-check` `nav-fit`: measure with text at 200 % as well.
- [ ] `render-check`: layout checks beyond reflow: overlapping elements, clipped text, empty bands at wide viewports.

- [ ] `slop-lint`: implement the lint hints listed in `site-etch` and `site-bricks` (deep div nesting, divs where containers belong, HTML inside code elements, `href="#"`) and what `plain-css.md` lists as not checked (glass panels, the icon tile, gradients in other hues, colors written into a utility, images without `width` and `height`).
- [ ] `slop-lint`: resolve `var(--…)` tokens when a token file is given; read JSX `style={{…}}` objects; check focus styles across files.
- [ ] `slop-lint`: better language detection for short German files.
- [ ] `render-check`: interactive states (open menus and dialogs, hover, focus), JavaScript-driven animations (GSAP, sliders).
- [ ] `render-check` contrast: text over an `img` or a `url()` background is not read from the pixels yet; a text that fails on a part of its background stays a manual finding, because line boxes are compared and not glyphs; a pseudo-element of an element that is neither an ancestor of the text nor under it is not seen.
- [ ] `inventory` and `seo-check`: optional rendering through Chrome for JavaScript-built links and content; a real HTML parser instead of patterns.
- [ ] `render-check`: contrast of button text in `input type="submit"` and of placeholders; only text nodes are measured.
- [ ] `contrast.mjs`: parse `display-p3` and named colors.
- [ ] `seo-check`: confirm the recommended-property lists word for word against Google Search Central; merchant-listing requirements.

## Skills and docs

- [ ] `site-seo`: local landing pages for service areas without a location (what is allowed, what is a doorway page).
- [ ] Neutral example project in `examples/`: a fictional brand profile, structure and audit, so people see the outputs before using the skills.
- [ ] `docs/EVIDENCE.md`: add the WCAG 2.2, structured-data and SEO sources used since 0.1.0.
- [ ] Review every skill after the second field test and delete rules that didn't hold.
