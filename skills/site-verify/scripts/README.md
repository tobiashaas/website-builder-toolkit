# render-check

Renders a live URL in the locally installed Chrome at several widths and measures what a screenshot doesn't show: horizontal overflow, text contrast over the real background, gradient text, endless animations, missing alt text and names, small targets, zoom lock, console errors. Saves a full-page screenshot per width.

- Node 22 or newer (global `WebSocket`), no dependencies, one file: `scripts/render-check.mjs`
- Google Chrome, Chromium or Edge installed locally; driven through the Chrome DevTools Protocol, headless, with a temporary profile
- License: MIT (see `LICENSE` in the repository root)

## Usage

`<skills>` is the folder that holds the skill folders: `skills/` in this repository, your agent's skill folder after an install.

```sh
node <skills>/site-verify/scripts/render-check.mjs https://example.com/
node <skills>/site-verify/scripts/render-check.mjs https://example.com/ --widths 390,1440 --reduced-motion
node <skills>/site-verify/scripts/render-check.mjs https://example.com/ --format json --no-out
node <skills>/site-verify/scripts/render-check.mjs https://example.com/ --widths 390,1280 --css-effect
node <skills>/site-verify/scripts/render-check.mjs https://example.com/ --direction website-builder/direction/home.md
```

| Option | Values | Default | Effect |
| --- | --- | --- | --- |
| `--widths` | comma-separated CSS px | `320,390,768,1024,1280,1440,1920` (320 px is the WCAG 1.4.10 reflow minimum) | viewport widths; below 768 the page is emulated as a phone (`mobile: true`, touch, height 844) |
| `--format` | `text`, `json` | `text` | output format |
| `--out <dir>` | path | see below | folder for `report.md` and `<width>.png` |
| `--no-out` | flag | | write no files, even inside a project |
| `--reduced-motion` | flag | off | emulate `prefers-reduced-motion: reduce`; animations that still run become errors |
| `--level` | `aa`, `aaa` | `aa` | contrast level: 4.5:1 and 3:1 (AA) or 7:1 and 4.5:1 (AAA) |
| `--wait` | ms | `3000` | wait after the load event, before the page is scrolled through once and measured |
| `--timeout` | seconds | `30` | how long the page may take to answer. Without an answer by then the run ends with a `load` error and the normal report; the widths after that one are not tried and are listed in its `alsoAt` |
| `--chrome <path>` | path | auto | browser binary; `CHROME_PATH` works too |
| `--direction <file>` | path to a confirmed direction | none | also measure the style position from the file's front matter on the render (check `style-position`); axes the file leaves empty come from `website-builder/brand.md` |
| `--layout-shift` | flag | off | load the page once more without cache on slow 4G (and a four times slower processor on phones), scroll through it and report what moved (check `layout-shift`); at the tested widths closest to 390 and 1440 px. Adds 15 to 40 s per width |
| `--long-content` | flag | off | add one long word to every text in turn and report where it no longer fits (check `long-content`). Adds up to 10 s per width |
| `--css-effect` | flag | off | also report declarations that change nothing (check `css-no-effect`), in every stylesheet of the page that is not framework or core |
| `--css-only <pattern>` | text, comma-separated | | like `--css-effect`, but only for stylesheets whose URL or `<style#id>` contains the pattern; a named framework stylesheet is checked too |

Without `--out`, files go to `website-builder/reports/<YYYY-MM-DD>-<slug>-render/` when a `website-builder/` folder exists in the current directory or a parent (same convention as the other scripts); otherwise nothing is written.

Chrome is looked up in the usual install paths: `Program Files`, `Program Files (x86)` and `%LOCALAPPDATA%` on Windows, `/Applications` and `~/Applications` on macOS, `google-chrome`, `chromium` and friends on the Linux `PATH`. Startup can take more than 10 s; the script waits up to 30 s. The Chrome it started is ended and the temporary profile removed on every way out, also after Ctrl+C, `SIGTERM` or a closed terminal.

## Checks

Per width, on a fresh tab:

| Check | Severity | What |
| --- | --- | --- |
| `reflow` | error | `scrollWidth > clientWidth` (WCAG 1.4.10). Lists the outermost elements past the right edge with width and right edge; skips `position: fixed` and everything inside a box with `overflow-x` other than `visible` (sliders, scroll containers) |
| `contrast` | error | text color against `CSS.getBackgroundColors` (the method DevTools uses), WCAG 2.x ratio, large text at ≥ 24 px or ≥ 18.66 px and weight ≥ 700; up to 300 distinct text elements |
| `contrast` | manual | text over a `url()` background image, `img`, `video` or `canvas`, a gradient where some stops pass and some fail, or a filter or blend mode; one finding per image source, never a guessed ratio |
| `gradient-text` | warn | `background-clip: text` |
| `animation` | warn | running animations with `animation-iteration-count: infinite`, with their names |
| `reduced-motion` | error | with `--reduced-motion`: animations still infinite, or still moving (`transform`, `translate`, `rotate`, `scale`, offsets) |
| `scroll-reveal` | warn / manual | three or more elements below the first screen are transparent until they are scrolled to (warn, one finding with the count); an element in the normal flow that holds text and is still transparent after the page was scrolled through (manual: often the start state of a removed animation) |
| `layout-shift` | error / warn | with `--layout-shift`: cumulative layout shift of the slow load above 0.25 (error) or 0.1 (warn), computed as Chrome does, shifts after input left out. Each element that moved by 0.01 or more is listed with distance, time and the likely cause: an image, iframe or video without `width` and `height` or `aspect-ratio`, an element inserted just before, or a web font replacing the fallback. Shifts the browser does not record (transforms, off-screen content, cross-origin frames) are not found |
| `long-content` | warn | with `--long-content`: a text that is cut off, sticks out of its box or widens the page once a long word is added: a 20-letter word in headings, links, buttons and labels (`Datenschutzerklärung` on German pages, `internationalization` elsewhere), an e-mail address of 27 characters in other text. Sliders, tickers, scroll areas, texts with an ellipsis or line clamp and texts that are broken already are skipped; every text is put back. Up to 300 texts and 12 listed findings per width |
| `image-alt` | error | rendered `img` without an `alt` attribute |
| `image-priority` | error, warn | the largest `img` in the first viewport (at least 15 % of it, a stand-in for the LCP image) has `loading="lazy"` (error) or no `fetchpriority="high"` (warn); more than two images with `fetchpriority="high"` (warn). CSS background images are not considered |
| `accessible-name` | error | link or button without text, `aria-label`, `aria-labelledby`, `title` or an `img alt` inside |
| `nav-current` | warn / manual | a navigation links to the current page without `aria-current="page"` (warn; footers and logo, language and jump links are skipped); the current link differs from its neighbors at most by color (manual) |
| `nav-fit` | warn / manual | links of the navigation in the page header are cut off or overlap another link or button (warn), or run over several rows (manual, wrapping can be intended). Measured at normal text size; test 200 % by hand |
| `target-size` | warn | `a`, `button`, `input`, `select`, `textarea`, `[role=button]` smaller than 24 × 24 CSS px (WCAG 2.5.8); inline links inside running text are exempt |
| `viewport-meta` | error | `user-scalable=no` or `maximum-scale` below 2; warn when the tag is missing |
| `console` | warn | exceptions, `console.error`, error log entries, failed requests and HTTP 4xx/5xx responses |
| `load` | error/warn | navigation failed, no answer within `--timeout`, the document answered HTTP 400 or above (after 401, 403, 429 and 5xx nothing else is measured: often bot protection against headless Chrome), or no load event within 45 s. The status is the one of the document the navigation ends on, after every redirect and however the URL was spelled; after a redirect the finding names the final URL |

The same finding at several widths is reported once, at the first width, with the other widths in `alsoAt`. Sizes may differ between the widths (fluid type); the first one is shown. Small targets with the same selector are one finding with their number and the smallest size.

### `style-position` (with `--direction`)

Measures what the page renders against the stage confirmed per axis (`site-direction`). All findings are warnings. Computed values are read, so a radius or type scale that comes from a framework variable is measured like any other. A direction file with an empty or missing `confirmed_by` gets one more warning (selector `direction`): nobody has confirmed it yet. The stages are measured all the same, so that the rough drafts of variants can be compared.

| Axis | Measured | Reported when |
| --- | --- | --- |
| `shape` | computed corner radius of every visible box with a radius and of every control (buttons, inputs, selects, links with a `btn` or `button` class) | a radius above the stage (`sharp` up to 2 px, `soft` up to 10 px), or a control with a visible fill, border or shadow below it (`soft` from 3 px, `round` above 10 px). Fully round square elements (avatars, dots, icon buttons) are left out; pill buttons count as round |
| `type_contrast` | largest font size of visible text divided by the body font size | outside the stage (`flat` up to 2, `medium` 2 to 3.5, `strong` above 3.5) |
| `density` | median vertical padding of the outermost page sections (`main section`, children of `main`, `body > section`; at least 200 px high and 80 % wide; the first child's padding when the section has none) | outside the stage (`airy` from 96 px, `regular` 56 to 95 px, `dense` up to 55 px); a manual finding when no section with padding is found |
| `color_budget` | hue families among text colors and background fills of at least 2000 px²; hues within 25 degrees count as one family; neutrals, near black and light tints are left out | more families than the stage allows (`one-accent` 1, `two-families` 2). Status colors are not told apart from brand colors; images and gradients are not counted |
| `imagery` | images, videos, canvases, inline SVGs and CSS background images in the first viewport | `type-only` with an image covering 5 % or more; `photo` or `illustration` with no image of 10 % or more. Whether an image is a photo or a drawing is not judged |

Type contrast and density depend on the viewport and are judged at one width only: the tested width closest to 1280 px, from 1024 px up. Shape, color budget and imagery are judged at every width.

### `css-no-effect` (with `--css-effect`)

The check reads the stylesheets the rendered page really loads. It leaves out the ones nobody on the project edits: WordPress core (`/wp-includes/`, `/wp-admin/`, core inline styles), plugins (`/plugins/`), the compiled Automatic.css (`/automatic-css/`, or a file named like `acss-framework.css` in a static export), files named `reset` or `normalize`, the Bricks theme and `node_modules`. The report names what was checked and what was left out. `--css-only` overrides the choice.

For every declaration in those stylesheets the check removes it, compares the computed style of the elements its rule matches, and puts it back. A declaration is reported (warn) when its removal changed nothing at any tested width: another rule, the framework or the browser default already gives that value.

- Every matched element is compared, up to 300 per rule; beyond that an even spread, and the finding says "300 sampled of N".
- Shorthands are judged as one declaration, as the browser serializes them (`border: 1px solid …`, not seventeen longhands).
- Two rules that set the same value are both reported, because each alone is redundant. Where the twin has the same selector, the finding names its stylesheet ("the same declaration is also in …"), framework included. Remove one and run again.
- Nested rules are judged with their resolved selector (`:is(.card) .card__title`). Several `<style>` blocks without an id are numbered: `<style>`, `<style> (2)`.
- Rules that match no element on this page are summed up in one manual finding. They may match other pages; run the check on each template before deleting.
- Not judged, and counted in the report: selectors with a state or pseudo-element (`:hover`, `:focus-visible`, `::before`), rules inside `@container` or `@scope`, `transition`, `animation` and `border-image` properties, media queries that are false at every tested width, rules whose text does not survive a round trip through the browser (a shorthand with `var()` next to one of its longhands, the `all` shorthand), and stylesheets from another origin (one manual finding).
- The check runs after the screenshot and leaves the stylesheets as they were; if a rule cannot be restored exactly, a manual finding says so.
- Up to 4000 declarations are tested per width; the first 80 findings are listed. JSON output carries `cssEffect: { sheets, skipped, tested, noEffect, unmatched, unchecked, capped }`.
- The list of left-out stylesheets is a guess from paths and ids. If a stylesheet of the project lands in `skipped`, or a vendor one is checked, name the right ones with `--css-only`.

## Output and exit codes

Text output is grouped by width, then by check, and ends with a summary line:

```
390 px
  reflow
    error  html  document is 404 px wide in a 390 px viewport (horizontal scroll, WCAG 1.4.10)
    error  div.card__content > div.heading-wrapper > p.eyebrow  387 px wide, right edge at 403 px (width 386.531px, min-width auto)
  contrast
    manual section.hero > p.lede  background-image on section.hero: 4 text element(s) over it, first "…"; sample the lightest and darkest spot behind the text with contrast.mjs (needs up to 4.5:1)

render-check: 2 error(s), 0 warning(s), 1 manual check(s) at 2 width(s)
```

A finding that shows at several widths is listed once, at the first, with `(also at …)`. A width without findings of its own therefore reads one of three ways: `no findings` (clean), `no further findings, N listed above also apply`, or `not measured` (the page did not load there; the summary line counts these widths).

`--format json` prints `{ tool, version, url, [finalUrl], browser, level, reducedMotion, widths, outDir, summary: { error, warn, manual }, findings: [{ width, check, severity, selector, detail, alsoAt, [ratio, fg, bg] }] }`.

After a redirect `url` stays the URL that was asked for and `finalUrl` is the one that was measured; the text output has a second line `redirected to <url>`, `report.md` a line `Redirected to: <url>`.

With an output folder: `report.md` (one table per width, screenshot linked) and `<width>.png` (full page, at most 16000 px tall).

Exit codes: `0` no error-level finding, `1` at least one, `2` usage error, Node older than 22, Chrome not found or not starting, or a run that could not be finished: Chrome ended or closed the connection, the tab crashed, Chrome did not answer a command within 120 s (the page may be stuck in a script; the CSS effect probe has 600 s), a file could not be written. Such a run ends with a message on stderr and without a report.

## Tests

```sh
node scripts/test/run.mjs
```

Serves the pages in `scripts/test/fixtures/` on a random local port: one with deliberate problems (overflow, low contrast, gradient text, endless animation, image without alt, icon-only button, tiny target, zoom lock, exception, 404), one clean, one with guarded and unguarded motion. Skips with a message when Chrome or Node 22 is missing. A few tests give a run its own temp folder and end the run or its browser on purpose, by process id; these are skipped on Windows, the one that ends the browser also where `ps` is missing.

## Known limitations

- Automated checks only. Keyboard, focus order, screen reader output, 200 % and 400 % zoom and text spacing need a person (`site-accessibility`).
- One state per page: the load state after one scroll pass. Menus, dialogs, hover, focus and form errors are not opened.
- Contrast ignores `opacity` on ancestors, `text-shadow` and text over other text; the probe samples the paint stack at the element's center only.
- Animations driven by `requestAnimationFrame` (GSAP, many sliders) are invisible to `document.getAnimations()`; watch them with `--reduced-motion` in a real browser.
- Target size doesn't apply the spacing exception of 2.5.8; check listed targets by hand.
- `--hide-scrollbars` is on, so desktop widths have no classic scrollbar; layouts that only break with a 15 px scrollbar won't show.
- Fixed and sticky elements stretch along with an overflowing page on phones; the outermost non-fixed offender is the cause to fix.
