# Changelog

## 0.8.2 (2026-12-19)

Fixes from a full review of the five scripts and the skill texts: results that were wrong without any sign of it, and runs that hung or crashed. Each fix has a test.

All scripts

- A report over 64 KiB was cut at the pipe buffer when stdout was a pipe (seen on macOS), so `--format json | …` could end in the middle: `seo-check`, `contrast`, `inventory`, `render-check`. A reader that closes early (`| head -1`) now ends every script quietly, with the exit code of the run.

`slop-lint`

- Directives are read from comments only. The name of a directive in prose, in a code fence or in a JSON string switched rules off before.
- `slop-lint-disable-file a11y` disabled every rule: group names with a digit were not recognised. Text after `--` or `:` is the reason and no longer changes what is disabled. Ranges are kept per rule. Text that is no rule id is reported as `file/unknown-directive` and never means "all rules".
- Brand profile: lists and maps over several lines and `>` / `|` texts are read. Everything after such a construct was dropped before, and the run said "parsed". A line, key or value that cannot be used now ends the run with exit 2 and names the file and the line: unknown values of `address`, `gendering` and `motion`, keys that are nearly right (`banned_word`), values under `hex` that are no color.
- A banned phrase with ": " in it (`- Kurz gesagt: rundum sorglos`) was matched as the text "[object Object]".
- Markdown, plain text, HTML and JSON are checked at any line length; a line over 2000 characters was skipped without a finding. Positions in HTML with long lines are those of the file. In CSS and scripts each skipped line gets a finding.
- Mentions: two bold labels on a line, a gender star or an inch mark no longer hide the copy between them. Brand rules also apply inside quotes and emphasis.
- Words split by entities, soft hyphens, no-break spaces or inline tags are found (`seam&shy;less`, `next <em>level</em>`).
- `a11y/outline-none`: Tailwind `focus:outline-none` and `outline-0` are reported; the removal itself counted as the replacement before.
- Folders that start with a dot and the output folders `_site`, `out` and `storybook-static` are skipped: a copy of the toolkit in `.agents/skills/` added 121 findings to a project. A path named on the command line is always checked.
- Symbolic links are not followed (two links to their own folder never ended the walk) and are named on stderr. A file or folder that cannot be read ends the run with exit 2.
- A finding of the engine itself (`file/minified-skipped`) set to `off` in the config was still reported.
- HTML text with many `<` that no `>` follows took seconds (14 s for 240 KB); now linear.
- An unusable config, profile or direction file prints one line instead of the option list. Checking the profile itself no longer adds "no file to check".

`contrast`

- Roles are matched with `_` as a space and without a plural `s` (`text_muted`, `headings`). A color whose role the script does not know is listed as `not checked` (`skipped` in JSON); it was left out silently and the run said "0 of 1 pair(s) fail".
- `hex: 000000` and `hex: 001122` without quotes were dropped or read as another color.
- The profile is read with the parser of `slop-lint`, and a test keeps the two copies the same. A color written over two lines was left out and the `contrast: aaa` after it ignored; now it is read, or the run ends with exit 2 and the line. `contrast:` with a value other than `aa` or `aaa` is an error and no longer means AA.

`render-check`

- An error or block page was measured as the site when the URL was not spelled as Chrome normalizes it (`http://host` without the slash), and after a redirect the status was never checked. The status of the final document counts now: 401, 403, 429 and 5xx are a `load` error and nothing is measured. The reports name the final URL (`finalUrl`).
- New `--timeout <seconds>` (default 30) for the page load. A server that never answers hung the run forever; a dead browser ended it with exit 0 and no output. Exit 2 now means the run did not finish.
- Chrome and its profile folder are removed on every way out, also after Ctrl+C and SIGTERM.
- A width that was not measured reads `not measured`, a width that shares its findings with an earlier one `no further findings, N listed above also apply`. Both read `no findings` before.

`inventory`

- URLs are requested as they are linked. Every URL was rewritten to the more common trailing-slash form of the site first, which reported existing pages as 404 and left others out. `/x` and `/x/` become one row only when both answer and one names the other as its canonical.
- A redirect that ends on the URL's own address dropped the page; a start URL that redirects ended the crawl after one row.
- A link to a redirecting URL counts for that URL and for its target. `linked-redirect` is also reported when the sitemap lists the URL.

`seo-check`

- One `tel:` link with a malformed escape (`tel:100%`) ended the whole run.

Skills and docs

- `site-acss`: token names checked against the current Automatic.css catalog. `--text-letter-spacing` exists; the jump example is `--text-xxl-to-m`; `--border-color-dark` is the dark line for light surfaces; `bg--*` switches only the colors the dashboard defines for that relationship.
- `site-brand`: the profile check names the right path and says what the answer must show.
- `site-verify`: how to read a `load` error and exit 2. `site-accessibility`: a color listed as `not checked` has not passed.
- `README.md`: the first rule asks the user to start `site-wizard`; the model cannot invoke it in Claude Code.

## 0.8.1 (2026-12-18)

Shorter skills, after the writing guide in mattpocock/skills (`writing-for-agents`, MIT).

- Descriptions of all 16 skills shortened: one trigger per case, no summary of the skill's content. Median 415 to 240 characters; they are loaded in every session.
- `site-accessibility`: the WCAG checklist moved to `checklist.md` (`SKILL.md` 2,236 to 1,199 words).
- `site-etch`, `site-bricks`: the element table and the docs links moved to `elements.md` (3,207 to 2,541 and 3,146 to 2,589 words). The rules for choosing an element stay in `SKILL.md`.
- `site-etch`, `site-acss`, `site-wizard`: for build mechanics, point first to the skills Etch serves in a connected tab (`etch.skills.list()`); they match the connected version. The Etch docs and Kevin Geary's toolkit stay as the fallback.
- `README.md`: rules for the project's rule file that make an agent use the skills; the skills.sh install route is tested.

## 0.8.0 (2026-12-18)

- `site-brand`: mode D turns the user's corrections of a session into rules of the brand profile: collected with the user's words, filtered to what applies to other pages too, worded with a reason and written only after approval. Banned words, phrases and claims go to the front matter, where `slop-lint` checks them. Method after `learn-taste` in emilkowalski/skills (MIT).
- Brand profile template: section "Learned rules".

## 0.7.0 (2026-12-17)

Four checks taken as ideas from emilkowalski/skills (MIT), see `CREDITS.md`.

- `render-check --layout-shift`: loads the page once more without cache on slow 4G, scrolls through it and reports what moved, with the likely cause (image without size, inserted element, web font).
- `render-check --long-content`: adds one long word to every text in turn and reports where it is cut off, sticks out of its box or widens the page.
- `render-check`: new check `scroll-reveal` for content that stays transparent until it is scrolled to, and for text that is still transparent afterwards.
- `slop-lint` (62 rules): `css/viewport-height`, `css/hover-move-ungated`, `design/scroll-reveal`.
- `site-polish`: worst-case content table, phone row, layout shift measured instead of judged; `motion.md`: what to remove together with an animation.
- `site-verify`: both new options in the render block, worst-case content for templates filled from data, three checks on a real phone.

## 0.6.0 (2026-12-17)

Six rules drafted from Modern Web Guidance v1.0.5 and reworked after a vote of five review agents.

- `site-accessibility`: no menu roles on site navigation, submenus with a real button and never by hover alone, current page marked with `aria-current="page"` and more than color.
- `site-design`: header navigation links are never cut off or overlapping; `contrast-color()` only for backgrounds unknown while writing the CSS, with `@supports`.
- `site-polish`: skeletons reserve space, respect reduced motion and announce loading once.
- `slop-lint` (59 rules): `a11y/nav-menu-role`, `a11y/nav-hash-toggle`, `a11y/hover-only-submenu`, `css/contrast-color-fallback`.
- `render-check`: new checks `nav-current` and `nav-fit`.

Fixes from the same review

- `render-check`: text with the same classes and color was measured only once, so a readable element could hide an unreadable one on another background. The background is now part of the comparison.
- `slop-lint`: a path that doesn't exist ends with exit 2 instead of a clean result.
- `slop-lint`: languages other than German and English no longer stop the run. The word lists are skipped, everything else is checked.
- `slop-lint`, `render-check`: a direction without a style position falls back to the brand profile, as documented, instead of stopping.
- `inventory`, `seo-check`: a `robots.txt` group for this crawler applies alone and is no longer mixed with the `*` group.
- `inventory`: redirects and sitemap files no longer lead the crawler to other hosts, disallowed URLs or action links.
- `contrast`: reads `oklch()`.
- `contrast`: option `--apca` removed. Its formula has license terms of its own that don't fit this MIT repository, and the value was informational only.
- `font-size-adjust: from-font` removed; it does nothing while the web font loads. The rule now asks for the web font's aspect value.
- `contrast`: a note for dark text on a mid-lightness fill, which passes the formula and still reads poorly, with a darker fill for white text.

Fixes from a test on two live websites

- `render-check`: text on a CSS gradient was measured against the color behind the gradient when Chrome gave no background, so white on an orange button passed. All gradient stops count now.
- `render-check`: scrolls instantly. On pages with `scroll-behavior: smooth` lazy images stayed blank in the screenshots.
- `render-check`: the same finding is listed once even when fluid type changes the size per width; small targets with the same selector are counted in one line; a width appears once under "also at".
- `render-check`: a page answering 401, 403, 429 or 5xx is reported and no longer measured.
- `slop-lint`: new rules `copy/staccato-slogan` and `copy/numbered-label`.
- `inventory`: new check `cms-example-page` for the example page and post of a fresh WordPress installation.
- `site-verify`: compare claims across pages and pop-ups for contradictions.
- One spelling for script paths in all skills: `<skills>/<skill>/scripts/<script>`, run from the project root.

## 0.5.0 (2026-11-18)

Skills

- `site-direction`: style position on five measurable axes (density, type contrast, shape, color budget, imagery), a direction template with front matter, and five starting points for variants, each chosen by the material the brand has. The brand profile can set a site-wide position under `style`.
- `site-design`, `site-polish`: web platform rules: image priority for the largest image of the first viewport, fluid type range, `font-size-adjust`, limits of `text-wrap: balance`, forced colors. Sources in `docs/EVIDENCE.md`.
- `site-verify`: render widths set in one place (short set 390 and 1440 px, full set from 320 to 1920 px), a CSS block, a style-position block and a corrected review order (final audit before the measurements).
- Order of SEO fixed: `site-seo` step 1 (search data) runs with `site-structure`, before direction and copy; steps 2 to 6 and the check stay before `site-verify`.
- `SCOPE.md`: legal and consent topics are out.
- Motion durations in `plain-css.md` follow `motion.md`; two dead references fixed.

`slop-lint` (53 rules)

- New rules: `css/fluid-type-range`, `perf/lazy-high-priority`, `perf/google-fonts`, `direction/shape`, `direction/type-contrast`.
- New option `--direction <file>`: reads the style position from a direction file; a file without one is a usage error.
- `design/hover-scale`: the fix no longer suggests a lift, which the skills forbid.
- Fixed: `failOn` from the config file was ignored; tab-indented front matter was not read.

`render-check`

- New check `image-priority`: largest `img` of the first viewport lazy-loaded or without `fetchpriority="high"`; more than two high-priority images.
- New option `--css-effect` with the check `css-no-effect`: removes each declaration of the page's own stylesheets in the browser and reports the ones whose removal changes no computed style. Framework and core stylesheets are left out; `--css-only` narrows the choice.
- New option `--direction <file>` with the check `style-position`: measures the style position on the render from computed values, so it also works where a framework sets radius and type through variables.
- A document answering HTTP 400 or above is an error (a block page was measured, not the site). A JavaScript dialog no longer hangs the run.
- Changed: the default widths start at 320 px instead of 360 px, the reflow minimum of WCAG 1.4.10.
- Fixed in the tests: the report-folder test failed on macOS.

Other scripts

- `seo-check`, `inventory`: `max-image-preview:none` is no longer read as noindex.
- `contrast.mjs` no longer exits silently when started through a symlinked skills folder.

## 0.4.0 (2026-11-13)

- New skill `site-styleguide`: styleguide for Automatic.css projects as a worksheet for the dashboard. Slop check before decisions are frozen, every value bound to a real token, contrast computed per surface, values without a slot listed, design file and dashboard kept in step.
- `acss-dashboard.md` in that skill: change dashboard values without clicking (Automatic.css 4.0.3 moved import and export out of WP admin) and change a font family, both run on a live site.

## 0.3.0 (2026-11-09)

- New skill `site-seo`: search data before copy, page basics, structured data that must match visible content, local SEO with consistent name/address/phone, indexing, visibility in AI search; ships `seo-check.mjs`.
- Wizard: new mode "SEO"; "Full website" runs `site-seo` before `site-verify`.

## 0.2.0 (2026-11-09)

- New skill `site-structure`: inventory crawler (`inventory.mjs`), page types by search intent, pillars and clusters with leading pages, navigation and click depth, content model, relaunch and redirect plan, template for `website-builder/structure.md`.
- Wizard: new mode "Structure or relaunch"; "Full website" now runs `site-structure` before `site-direction`.

## 0.1.1 (2026-11-09)

- Flat skill layout `skills/<name>/SKILL.md` for broader compatibility (Gemini/Antigravity, skills.sh, Grok Build).
- Install instructions for Grok Build and Antigravity CLI (native manifest `.antigravity-plugin/plugin.json`); Claude Code, Codex, Grok Build and Antigravity CLI tested.
- Plugin icon moved to `assets/icon.png`.

## 0.1.0 (2026-11-09)

First version, published as Website Builder Toolkit.

- Skills: `site-wizard` (start, six modes), `site-brand`, `site-direction`, `site-audit`, `site-design`, `site-copy`, `site-polish`, `site-handoff`, `site-verify`, `site-accessibility` (WCAG 2.2 AA, contrast checker), and the stack skills `site-acss`, `site-etch`, `site-bricks`.
- `slop-lint` in `site-audit`: zero-dependency checker with 48 rules across design, CSS, copy, brand, accessibility, Automatic.css and Tailwind patterns.
- Brand profile can mirror an external source of truth and is checked against it before use.
- Data folder `website-builder/` for setup, profile, directions, audits, handoffs, reports.
- Stack skills map content to native Etch and Bricks elements.
- `render-check` in `site-verify`: renders a URL in Chrome and checks reflow per width, text contrast (DevTools method), gradient text, endless animations, alt text, accessible names, target size, zoom lock and console errors.
- Plugin manifests for Claude Code and Codex, installable via skills.sh.
- German and English copy files in `site-copy`.
- `docs/EVIDENCE.md`: research behind the rules with strength labels.
