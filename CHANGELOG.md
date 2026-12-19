# Changelog

## 0.9.0 (2026-12-19)

The second part of the review of 0.8.1: the flow reaches an agent that has only the installed skills, the accessibility checklist covers level AA in full, and three checks test what their text says.

Tested with two agents that had only the `skills/` folder and an invented project (the next page of a full run on a builder site; a build without brand and copy). Both found the next step from `setup.md` and the right skill. What they could not follow is fixed below or listed in `TODO.md`; those fixes were not tested a second time.

`slop-lint`

- New rule `copy/marked-placeholder` (warn): the toolkit's own placeholders `[TEXT: …]`, `[FACT: …]` and `[ALT: …]` that are still open, in page text, `alt`, `title`, `aria-label`, `placeholder`, meta descriptions and Markdown prose, also when a formatter wrapped one over several lines. The linter reported none of them before, so "no placeholder text" was a check by eye. 63 rules.
- New finding `direction/not-confirmed` (warn): `--direction` with a file whose `confirmed_by` is empty or missing. Its style rules still run, so the drafts of variants can be compared.
- A file inside a `website-builder/copy/` folder is copy: a line in quotes or in bold is checked like any other. In other Markdown files such words count as mentions, so copy saved there by `site-copy` would have passed unchecked.

`render-check`

- `--direction` with an unconfirmed direction adds one `style-position` warning (selector `direction`). The position is still measured.

The flow

- Every working skill starts the same way ("Start"): read `website-builder/setup.md`, the brand profile and the direction of the piece, check the profile against its source when it names one, load the stack skill before reading or changing the site, tick the step, name the next and start it when the user says so. What the setup lists as out of scope is not worked on. Before, only `site-design` read the setup file, and the other steps stood in `AGENTS.md`, which an installed copy does not load. The stack skills point to it.
- `site-wizard`: `setup.md` gets a "Steps" list: the steps that run once, then one block per piece with every step written out. The first open box is the next step; a step that cannot be finished stays open with a line that says what is missing. A new session no longer has to know the mode table of the wizard, which the model cannot load. The setup also holds the address of the site and whether it is live, staging or local.
- `site-wizard` offers to add one line to the rule file of the project or working folder (`AGENTS.md`, `CLAUDE.md`), so that a new session reads `setup.md` first. It adds it only when the user says yes.
- `site-wizard`, mode rows that did not add up: Build only gets a direction (offer, style position, skeleton) and runs `site-verify` without the content checks and the score; Design only skips the copy pass; Structure builds a page between direction and verify; Copy only and SEO name `site-copy` and where `structure.md` comes from; Design tool first names the build and the polish step. The data-folder tree lists every folder the skills and scripts write.
- `site-design`, "Build first": a new piece is built from the confirmed skeleton with the project's build tooling before the passes rework it, and `checklist.md` of `site-accessibility` is read before a form, a navigation or a dialog is built. The skill says what modes `design` and `build` skip, that a missing form or link target is asked for, and that the final audit belongs to the review in `site-verify`.
- The skeleton names the layout of each section and what each token is used for (`site-direction`, its template). A list of tokens without a property left the builder guessing.
- `site-direction`, variant drafts: what a draft is, one file per variant with `confirmed_by` empty, where drafts live, which checks compare them and what happens after the choice. Without a brand it writes the offer, the style position and the skeleton only. The template has a line for what was assumed.
- `site-copy`: where the copy goes when it is not written into the project's files (`website-builder/copy/<page>.md`); titles and descriptions are kept there too. `site-structure`: the check asks for the user's confirmation that the template has fields for.
- `site-seo`: creates `structure.md` when the mode ran without `site-structure`. When the step runs for one piece of several, the boxes about the whole site hold for the pages built so far. A box that needs an account the agent does not have is answered `not checked`. A staging copy keeps its `noindex`. The check says that `seo-check` compares address and phone only when the facts table of the profile holds them.

Profile and rules

- When the brand profile and a rule disagree, the profile wins for style (a gradient, a weight, an uppercase label, a radius) and the rule wins for accessibility (contrast, visible focus, zoom, reduced motion, target size, text alternatives). Stated in `site-design` and in the tell list; the lint finding is switched off at that place with the line of the profile as the reason. The profile template has lines for type weights, the spacing scale and the marks of the brand that the style rules would otherwise remove.
- The profile template says what the role `accent` means and that a color that is also text needs a text role (`accent, link`), so that `contrast.mjs` measures it at 4.5:1 and not at 3:1.
- `plain-css.md`: the neutral token set for `brand: none` has values. Three places pointed to it and the file held none. Greys without a hue, the text color as the action color with one hover step, the system font, one spacing scale; the contrast of each pair is measured with `contrast.mjs`. Radius, section padding and the largest font size follow the confirmed style position.

Checks

- A check that cannot be run with the tools at hand (no browser control, no real device) is listed as `not run` and is due again in `site-verify`; it is not called checked (`site-design`).
- `site-design`: the spacing check says what lint covers. `css/arbitrary-px` sees arbitrary values in utility classes only, `css/px-sprawl` counts different px values per file; a one-off value in plain CSS is found by comparing the changed values with the scale. "Clean" means no finding of the named rules at any level.
- `site-verify`: the short check runs `render-check --widths 390,1440` (it ran seven widths), with a direction also at 1280 px, where type contrast and density are judged; `--brand` is left out with `brand: none`; "fix errors" and "clean" are told apart; local pages are served over http first, as `render-check` and `seo-check` take no file paths; `--level aaa` when the profile sets `contrast: aaa`; open placeholders and an unconfirmed direction are items of the lint block; the content checks and the score do not apply in mode `build`; the score is reported and gates nothing.
- Target size has one owner, checklist item 2.5.8: 24 px is the pass line that `render-check` measures, 44 px at phone widths is a toolkit rule, links inside a sentence are exempt. `site-verify`, `site-polish` and `plain-css.md` point there; they gave three different rules before.

`site-accessibility`

- The checklist holds all 55 criteria of level A and AA. Twelve were missing: 1.2.4, 1.2.5, 1.3.3, 1.3.4, 1.4.2, 1.4.5, 2.1.4, 2.2.1, 2.4.5, 2.5.1, 2.5.2 and 2.5.4. A test compares the checklist with the list of the Recommendation.
- With `brand: none` the contrast pairs in use are checked singly; there is no profile for the matrix.
- A fourth answer, `not tested`, with the reason and who has to test it. It is not a pass and stands at the top of the report. Until a person has listened with a screen reader, the announcement of errors and status messages is `not tested`.
- Toolkit rules are marked and reported as such, not as failed criteria: one `h1`, no skipped levels, landmarks, the skip link as the first focusable element, the page name first in the title, 44 px targets, no dark text on a mid-lightness fill. AAA options are recommendations; with `contrast: aaa` in the profile 1.4.6 becomes a requirement.
- The manual checks say what an agent with browser automation runs itself (key presses, emulated media features, the accessibility tree, the 1.4.12 values as a stylesheet) and what needs a person. A form on a live site is submitted only after the user said yes.
- Standards instead of laws: WCAG 2.2, the WCAG 3.0 draft and EN 301 549 V4.1.1 with what the EN asks beyond WCAG, checked at W3C and ETSI on 2026-12-19. The European Accessibility Act, the German BFSG and their dates are gone; which law applies to a site is outside the scope of the toolkit. The rule against the verdicts "accessible" and "compliant" holds in every language.

Docs

- `GLOSSARY.md`: eight modes (it listed six), the three placeholder forms, the setup file with its steps. `AGENTS.md`: go on at the first open step; `--adapter` with `tailwind`; the README of `render-check`. `README.md`: a rule for the project's rule file to continue at the first open step, and the fourth answer in the accessibility rule.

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
