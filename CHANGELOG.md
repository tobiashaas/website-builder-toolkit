# Changelog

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
