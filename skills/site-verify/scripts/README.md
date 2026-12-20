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
node <skills>/site-verify/scripts/render-check.mjs https://example.com/ --color-scheme dark
node <skills>/site-verify/scripts/render-check.mjs https://example.com/ --format json --no-out
node <skills>/site-verify/scripts/render-check.mjs https://example.com/ --widths 390,1280 --css-effect
node <skills>/site-verify/scripts/render-check.mjs https://example.com/ --direction website-builder/direction/home.md
node <skills>/site-verify/scripts/render-check.mjs https://example.com/ --measure-style --widths 1280 --no-out
node <skills>/site-verify/scripts/render-check.mjs https://new.example.com/menu/ --compare https://old.example.com/menu/
```

| Option | Values | Default | Effect |
| --- | --- | --- | --- |
| `--widths` | comma-separated CSS px | `320,390,768,1024,1280,1440,1920` (320 px is the WCAG 1.4.10 reflow minimum) | viewport widths; below 768 the page is emulated as a phone (`mobile: true`, touch, height 844) |
| `--format` | `text`, `json` | `text` | output format |
| `--out <dir>` | path | see below | folder for `report.md` and `<width>.png`; with `--compare` also `old-<width>.png` and `compare-<width>.png` |
| `--no-out` | flag | | write no files, even inside a project |
| `--reduced-motion` | flag | off | emulate `prefers-reduced-motion: reduce`; animations that still run become errors |
| `--color-scheme` | `light`, `dark` | `light` | the `prefers-color-scheme` the page is rendered with. It is set by the run and never taken from the machine; a page with a dark variant gets a second run with `dark` |
| `--level` | `aa`, `aaa` | `aa` | contrast level: 4.5:1 and 3:1 (AA) or 7:1 and 4.5:1 (AAA) |
| `--wait` | ms | `3000` | wait after the load event, before the page is scrolled through once and measured |
| `--timeout` | seconds | `30` | how long the page may take to answer. Without an answer by then the run ends with a `load` error and the normal report; the widths after that one are not tried and are listed in its `alsoAt` |
| `--chrome <path>` | path | auto | browser binary; `CHROME_PATH` works too |
| `--direction <file>` | path to a confirmed direction | none | also measure the style position from the file's front matter on the render (check `style-position`); axes the file leaves empty come from `website-builder/brand.md` |
| `--measure-style` | | off | also print the style position the page renders, the stage per axis with the numbers behind it, without a direction: for references (`site-direction`). See below |
| `--layout-shift` | flag | off | load the page once more without cache on slow 4G (and a four times slower processor on phones), scroll through it and report what moved (check `layout-shift`); at the tested widths closest to 390 and 1440 px. Adds 15 to 40 s per width |
| `--long-content` | flag | off | add one long word to every text in turn and report where it no longer fits (check `long-content`). Adds up to 10 s per width |
| `--css-effect` | flag | off | also report declarations that change nothing (check `css-no-effect`), in every stylesheet of the page that is not framework or core |
| `--css-only <pattern>` | text, comma-separated | | like `--css-effect`, but only for stylesheets whose URL or `<style#id>` contains the pattern; a named framework stylesheet is checked too |
| `--compare <old-url>` | http(s) address | | also compare the page with its old rendering, element by element and pixel by pixel, at every tested width (check `compare`): after a move to another host, builder or theme. Loads both pages once more per width, and runs the other checks on the old page too, so a run takes about twice as long |

Without `--out`, files go to `website-builder/reports/<YYYY-MM-DD>-<slug>-render/` when a `website-builder/` folder exists in the current directory or a parent (same convention as the other scripts); otherwise nothing is written. The date is the local date, the slug is host and path of the page.

A run never writes into the report folder of an earlier one. When the name is taken it writes `…-render-02/`, then `…-render-03/`, so the run with `--reduced-motion` and the run after a fix stand next to the first. The text report names the path (`report and screenshots: …`), the JSON has it as `outDir`. With `--out` the folder is your choice: the run writes into it, over files of the same name, and screenshots of widths this run did not test stay there.

A user name and password in the address (`https://user:password@staging.example.com/`) reach the browser. They are cut from the output, from `report.md` and from every URL a finding names. An address that is turned down (`not an http(s) URL`) is not repeated in the error line when it has an `@` in it, because it may hold a login.

Chrome is looked up in the usual install paths: `Program Files`, `Program Files (x86)` and `%LOCALAPPDATA%` on Windows, `/Applications` and `~/Applications` on macOS, `google-chrome`, `chromium` and friends on the Linux `PATH`. Startup can take more than 10 s; the script waits up to 30 s. The Chrome it started is ended and the temporary profile removed on every way out, also after Ctrl+C, `SIGTERM` or a closed terminal. So is the folder Chrome keeps for the profile's socket in the temp folder (`com.google.Chrome.XXXXXX`, `org.chromium.Chromium.XXXXXX`), which Chrome leaves behind when it is ended by a signal. Chrome runs with `--disable-component-update`: a profile that lives for one run needs no updates, and the empty download folder they leave in the temp folder is not created.

## Checks

Per width, on a fresh tab:

| Check | Severity | What |
| --- | --- | --- |
| `reflow` | error | `scrollWidth > clientWidth` (WCAG 1.4.10). Lists the outermost elements past the right edge with width and right edge; skips `position: fixed` and everything inside a box with `overflow-x` other than `visible` (sliders, scroll containers) |
| `contrast` | error | text color against its background, WCAG 2.x ratio, large text at ≥ 24 px or ≥ 18.66 px and weight ≥ 700; up to 300 distinct text elements. The background comes from `CSS.getBackgroundColors` (the method DevTools uses) or, where styles cannot tell, from the rendered pixels (see below) |
| `contrast` | manual | text over a `url()` background image, `img`, `video` or `canvas` (one finding per image source); text whose background changes behind it; text that could not be measured. Never a guessed ratio |
| `focus` | error / manual | the page is walked with Tab, so `:focus-visible` applies. Each focus ring (the outline, and box-shadow rings with spread and no blur) is compared with the ground under it on every side, read from what is painted there: below 3:1 is an error (WCAG 1.4.11); the best ring counts, so an outline plus a box-shadow in another color is one indicator. Running transitions are finished first. Manual: a ring over an image; an element where nothing changes on focus (no ring, and the same color, background, border, underline, `::before` and `::after`, first children, neighbours and parent; WCAG 2.4.7); an element that gets focus but stays off screen. The browser's own `outline: auto` ring is left alone. Up to 60 Tab stops per width |
| `gradient-text` | warn | `background-clip: text` |
| `animation` | warn | running animations with `animation-iteration-count: infinite`, with their names |
| `reduced-motion` | error | with `--reduced-motion`: animations still infinite, or still moving (`transform`, `translate`, `rotate`, `scale`, offsets) |
| `scroll-reveal` | warn / manual | three or more elements below the first screen are transparent until they are scrolled to (warn, one finding with the count); an element in the normal flow that holds text and is still transparent after the page was scrolled through (manual: often the start state of a removed animation) |
| `layout-shift` | error / warn | with `--layout-shift`: cumulative layout shift of the slow load above 0.25 (error) or 0.1 (warn), computed as Chrome does, shifts after input left out. Each element that moved by 0.01 or more is listed with distance, time and the likely cause: an image, iframe or video without `width` and `height` or `aspect-ratio`, an element inserted just before, or a web font replacing the fallback. Shifts the browser does not record (transforms, off-screen content, cross-origin frames) are not found |
| `long-content` | warn | with `--long-content`: a text that is cut off, sticks out of its box or widens the page once a long word is added: a 20-letter word in headings, links, buttons and labels (`Datenschutzerklärung` on German pages, `internationalization` elsewhere), an e-mail address of 27 characters in other text. Sliders, tickers, scroll areas, texts with an ellipsis or line clamp and texts that are broken already are skipped; every text is put back. Up to 300 texts and 12 listed findings per width |
| `line-height` | warn | text whose computed line height is below 0.8 of its font size, typically an inherited px or `ex`-based line height under a class that raised the font size: lines overlap when it wraps, and a link gets a box lower than its text |
| `number-break` | warn | a number split over two lines: a price, time, year or count (digits with `.`, `,` or `:` inside, a currency sign before or `%` after) whose first digits end one line and whose rest starts the next. The finding shows where it broke. A number with a space inside (a phone number) may break at the space. Usual cause: `overflow-wrap: anywhere` or `word-break: break-all` on text in a flex or grid row, which lets the item shrink below the number |
| `address-break` | warn | an email or web address that breaks between two letters. A break after the `@`, at a dot, a hyphen or a slash still reads; a break inside a word does not. The finding shows where it broke. Usual cause: `overflow-wrap: anywhere` or `break-word` on an address in a column narrower than the address, often a value beside its label; the label above it, or a `<wbr>` after the `@`, gives a break that reads |
| `line-length` | warn | paragraphs, list items, `dd`, `blockquote` and `figcaption` at 0.85 to 1.35 times the body size whose lines run past 80 characters (box width over the average glyph width of the text, or the whole text where it is shorter; `site-polish` asks for 45 to 75). An element whose text sits in block children, such as a list item that holds paragraphs, is left to those children. The finding gives an `em` width for about 70 characters in that font |
| `image-alt` | error | rendered `img` without an `alt` attribute |
| `image-priority` | error, warn | the largest `img` in the first viewport (at least 15 % of it, a stand-in for the LCP image) has `loading="lazy"` (error) or no `fetchpriority="high"` (warn); more than two images with `fetchpriority="high"` (warn). CSS background images are not considered |
| `image-upscaled` | warn | a raster `img` drawn more than 1.15 times larger than its file (the width descriptor of the `srcset` candidate the browser picked, in the `img` or a `<source>` of its `<picture>`, or the file itself), with `object-fit` taken into account; SVG and images under 32 px are left out. With `srcset`, the finding names the `sizes` that made the browser pick the small file. Where `object-fit: cover` fills a box of another shape, it names the drawn width instead: the files want the shape of the box |
| `accessible-name` | error | link or button without text, `aria-label`, `aria-labelledby`, `title` or an `img alt` inside |
| `nav-current` | warn / manual | a navigation links to the current page without `aria-current="page"` (warn; footers and logo, language and jump links are skipped; a query string on the page URL is ignored unless the link has one); the mark sits on a link to another page instead, or a second link has `aria-current="page"` as well (warn: a template that marks the same link on every page); the current link differs from its neighbors at most by color (manual) |
| `nav-fit` | warn / manual | links of the navigation in the page header are cut off or overlap another link or button (warn), or run over several rows (manual, wrapping can be intended). Measured at normal text size; test 200 % by hand |
| `target-size` | warn | `a`, `button`, `input`, `select`, `textarea`, `[role=button]` smaller than 24 × 24 CSS px (WCAG 2.5.8), and, in their own findings, smaller than the toolkit's hit area from `site-polish`: 44 × 44 px at widths below 1024 px, 40 × 40 px from 1024 px (checkboxes and radio buttons from 24 px, their label is the hit area). Inline links inside running text are exempt from both |
| `viewport-meta` | error | `user-scalable=no` or `maximum-scale` below 2; warn when the tag is missing |
| `console` | warn | exceptions, `console.error`, error log entries, failed requests and HTTP 4xx/5xx responses |
| `compare` | warn / error / manual | with `--compare`: elements whose computed style, box or own text differs from the old page, parts that only one of the pages has, font faces that only one of them loaded, and areas whose pixels look different where no difference in styles or text explains them (warn); the old page or the page did not load at a width (error); more than 4000 elements on a page, pixels not compared or only down to 16000 px (manual). See below |
| `load` | error/warn | navigation failed, no answer within `--timeout`, the document answered HTTP 400 or above (after 401, 403, 429 and 5xx nothing else is measured: often bot protection against headless Chrome), or no load event within 45 s. The status is the one of the document the navigation ends on, after every redirect and however the URL was spelled; after a redirect the finding names the final URL |

The same finding at several widths is reported once, at the first width, with the other widths in `alsoAt`. Sizes may differ between the widths (fluid type); the first one is shown. Small targets with the same selector are one finding with their number and the smallest size.

### `contrast`

The text color is the computed `-webkit-text-fill-color`: the `color`, unless the page sets another fill. The background is what `CSS.getBackgroundColors` reports, or the background colors and gradient stops in the paint stack under the middle of the element. Inactive controls (`:disabled`, `aria-disabled="true"`) are left out, as in WCAG 1.4.3. Texts that look the same on the same background are measured once; on a panel, a shape or a gradient they count as the same only when they sit on the same part of it.

Where styles cannot say what reaches the screen, both colors are read from the rendered pixels. The place of the text is captured twice, once with the text hidden and once with its line boxes filled with the text color, and the two are compared pixel by pixel. This is done when:

- the text or an ancestor has an `opacity` below 1, a `filter` or a blend mode
- a `::before` or `::after` draws a box of at least a fifth of the text's size (a panel, an overlay, an image) on an ancestor or on an element under the text, or an inline SVG lies under the text
- a layer under the text has a filter, a backdrop filter or a blend mode, or is see-through without being an ancestor
- a gradient passes at one stop and fails at another, or runs from lighter than the text to darker
- the browser and the paint stack name different backgrounds

| What the pixels show | Finding |
| --- | --- |
| at most 2 % of the text is below the minimum | none |
| all of it is below | error with the measured pair, ending in `measured on the rendered pixels (<reason>)`; over a changing background the pair of the lowest spot |
| a part of it is below | manual: `the background changes behind "…": NN % of the text is below …, lowest …` |
| the text is not drawn where it is: hidden, clipped, off the screen, covered | manual, one finding per width with the number of texts |
| not measured: another element is drawn over the text, what lies behind it has a running animation, or more than 60 screens per width hold such text | manual, one finding per reason with the number of texts |

In JSON a pair that was read from the pixels carries `measured: "pixels"`.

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

**Measured position (`--measure-style`).** The same measures, printed for any page as the stage each axis lands in, with the numbers behind it: for references a direction starts from (`site-direction`), or to see where a page stands before a direction exists. No direction file is needed and no finding is added. Measured at the tested width closest to 1280 px, from 1024 px up; without such a width at the widest one, and then without density and type contrast. For a reference, `--widths 1280` is enough.

```
style position, measured at 1280 px (stages as in site-direction):
  density       airy          median section padding 120 px over 3 section(s)
  type contrast strong        largest font size 72 px is 4.50 times body size 16 px (main > section > h1)
  shape         round         median corner radius 14 px over 2 button(s) and input(s); 2 box(es) with rounded corners, median 14 px
  color budget  two-families  2 hue families besides neutrals: #166534 (background of section > div.card > span.badge), #1d4ed8 (background of main > section > button.button)
  imagery       –             photo or illustration: tell by the screenshot; main > section > img.hero-image covers 28 % of the first viewport
```

- Shape is the median radius of buttons and inputs that show a box (fill, border or shadow); boxes with rounded corners are counted beside them, square ones are not (page bands and images are square in every shape). Without such buttons and inputs, the boxes give the stage.
- Imagery names the images that cover 10 % of the first viewport or more. Whether they are photos or drawings is not judged: the screenshot tells.
- JSON output carries `stylePosition: { width, density, type_contrast, shape, color_budget, imagery }`, each with `stage` (`null` when not measured or not judged, with a `note`) and its numbers; `report.md` has a table "Style position, measured".

### `css-no-effect` (with `--css-effect`)

The check reads the stylesheets the rendered page really loads. It leaves out the ones nobody on the project edits: WordPress core (`/wp-includes/`, `/wp-admin/`, core inline styles), plugins (`/plugins/`), the compiled Automatic.css (`/automatic-css/`, or a file named like `acss-framework.css` in a static export), files named `reset` or `normalize`, the Bricks theme and `node_modules`. Etch writes its core defaults (`:where([data-etch-element="…"])`, zero specificity, there to be overridden) into the project's own stylesheet; those rules are left out too and listed as "Etch core defaults". The report names what was checked and what was left out. `--css-only` overrides the choice.

For every declaration in those stylesheets the check removes it, compares the computed style of the elements its rule matches, and puts it back. A declaration is reported (warn) when its removal changed nothing at any tested width: another rule, the framework or the browser default already gives that value. Where the value uses a `var()` without a fallback whose custom property is not defined on the matched elements (a token name that does not exist), the finding names it: the declaration is invalid at computed-value time and falls back to the inherited or initial value.

- The computed value is compared (`auto`, `50%`, `1.5`), not the pixels it comes to at the tested width. `margin: 0 auto` on a container as wide as the screen and `height: auto` on a picture that is not squeezed come to the same pixels as without them, and are not reported.
- A declaration without effect is tested again with the classes and inline styles the page had before scripts changed them: as it was loaded, before the scroll pass, and as it was parsed. The start state of a scroll reveal (`.reveal { opacity: 0 }` under `.reveal.is-in { opacity: 1 }`) has an effect there and is not reported. A state that only a click or a timer brings about is not seen.
- Every matched element is compared, up to 300 per rule; beyond that an even spread, and the finding says "300 sampled of N".
- Shorthands are judged as one declaration, as the browser serializes them (`border: 1px solid …`, not seventeen longhands).
- Two rules that set the same value are both reported, because each alone is redundant. Where the twin has the same selector, the finding names its stylesheet ("the same declaration is also in …"), framework included. Remove one and run again.
- Nested rules are judged with their resolved selector (`:is(.card) .card__title`). Several `<style>` blocks without an id are numbered: `<style>`, `<style> (2)`.
- Rules that match no element on this page are summed up in one manual finding. They may match other pages; run the check on each template before deleting.
- Not judged, and counted in the report: selectors with a state or pseudo-element (`:hover`, `:focus-visible`, `::before`), rules inside `@container` or `@scope`, `transition`, `animation` and `border-image` properties, media queries that are false at every tested width, rules whose text does not survive a round trip through the browser (a shorthand with `var()` next to one of its longhands, the `all` shorthand), and stylesheets from another origin (one manual finding).
- The check runs after the screenshot and leaves the stylesheets as they were; if a rule cannot be restored exactly, a manual finding says so.
- Up to 4000 declarations are tested per width; the first 80 findings are listed. JSON output carries `cssEffect: { sheets, skipped, tested, noEffect, unmatched, unchecked, capped }`.
- The list of left-out stylesheets is a guess from paths and ids. If a stylesheet of the project lands in `skipped`, or a vendor one is checked, name the right ones with `--css-only`.

### `compare` (with `--compare`)

The check that proves a move: the page and its old rendering, loaded fresh in the same way at the same width, compared element by element. Every other check can pass on the new page while a margin, a background or a line height changed, because none of these breaks a rule. Typical causes: a builder that emits the rules in another order (a modifier before its block, at the same specificity), its reset and default styles, a class or wrapper it adds, a file that did not come along.

- Both pages are scrolled through once, as for the other checks; then every animation that ends is finished and every endless one stopped at its start, and the elements of the body are read in document order.
- Elements are paired by tag and the classes both pages use, as the longest common sequence in document order. A class that only one page has (added by a builder, or renamed) is left out of the pairing, so it still finds the partner. An element without a partner is listed once, at its outermost box: a missing section is one finding, with the number of elements inside it.
- Compared per pair: 95 computed properties (box model, flex and grid, type, color, background, borders, shadows, transform, opacity, visibility, `content` of `::before` and `::after`), the box (position and size, more than 1 px off), and the element's own text. Colors are compared as the sRGB pixel they paint, so the same color in another notation is the same color. Of `font-family` only the first family is compared, of `background-image` not the file: a move often renames files.
- A difference a child takes over from its parent (an inherited property with the same old and new value) is reported at the parent only, and a border or underline color that follows `color` is the difference in `color`, reported once.
- A box changes size when anything inside it moves, so the boxes are one finding per width: how many moved, and the first of them that holds no other.
- Elements with the same difference (the same styles changed in the same way and showing the same, or the same text) are one finding, at the first of them, ending with how many more there are: `the same in 6 more element(s): li.price (4), p.small (2)`. Up to three are named; more are counted by tag and the classes both pages use.
- **Pixels.** Each page is also captured as one screenshot, with video, canvas and frames hidden and the text cursor transparent in both. Each paired element is compared where none of its children lies, from its own corner in each page: what only moved looks the same, and a difference is found in the element that paints it. An element that moved by a fraction of a pixel is painted a little differently: there a pixel counts as the same when its color lies within the colors one pixel around it in the other page. A color channel that differs by 8 of 255 or less counts as the same.
- **Whether a difference in the styles shows.** Each finding about other styles ends with what the pixels say:

  | Ending | Meaning |
  | --- | --- |
  | `it looks the same` | the difference does not show, or it only moves the element (the finding about boxes says where) |
  | `it is the old picture moved 1 px up` | the content moved inside a box that stayed, by up to 3 px |
  | `it looks different` | the pixels differ; `compare-<width>.png` shows where |
  | `it is not drawn at this width` | no box in either page, such as a menu button that is hidden on wide screens |
  | `it is drawn only in the old page`, `… only in the new page` | a box in one page only |
  | `it lies outside the screenshot` | beside the page or below the compared height |

  Counted are the element's own pixels, those of everything inside it that only differs by what it inherits from it, and the content of an element whose other background, opacity, transform, filter or blend mode makes it look different itself. The pixels of a `::before` or `::after` are those of its element. A change also counts up to 3 px beyond the element's box (the edge of a glyph, a box that ends between two pixels), as far as a shadow that changed reaches, and in the list marker beside a list item.
- **What no style explains.** The remaining differences, in elements without other styles or text, are listed as areas: differences closer than 24 px are one area, named after the smallest element that holds all of it, with the number of pixels, the box, how far apart the colors are, and up to three elements inside that hold most of it. These are what no style carries: another image file, a changed svg drawing, a glyph that sits elsewhere. A small area that matches the old page moved by up to 3 px says so ("it is the old picture moved 1 px up"). An element's first area is one finding for all widths, listed at the first one with its numbers there; its second area is one with the second areas at the other widths.
- **Which findings the old page has too.** The other checks run on the old page as well, at every width (not `css-effect` and `style-position`, which are about the new page). A finding of the new page that the old page has at the same element (its partner in the pairing) ends with `[also in the old page]`, one the old page has another way with `[in the old page: …]` and the old finding. So what the move broke stands apart from what was there before. A finding about no element (the console, the document) counts only when it is the same; addresses of the old host are read as those of the new one. At an element, which file an address names is not compared: a move often renames files. What only the old page has is listed after the comparison lines, once for all widths: `only the old page has, at 390, 1280 px: contrast error p.eyebrow …`. Each width line counts the old page's findings: how many there are, the same here, another way here, not here.
- The pixels are compared down to 16000 px from the top. Something that moves by itself (a carousel, a ticker) can look different only because of the moment of the screenshot.
- With a report folder (`--out`, or the data folder), `old-<width>.png` (the old page) and `compare-<width>.png` (the new page faded, what looks different tinted magenta, each area framed, also those a finding about styles or text explains) are written next to `<width>.png`; `report.md` shows them under "Compared with the old page".
- Not compared: states (hover, focus, open menus and dialogs, what a click does), the `head` (title, description, social image, structured data: compare them in the source of both pages, or with `seo-check`), the content of an `iframe`, a `canvas` or a `video`. Shadow DOM and what an `svg` draws are compared as pixels only.
- The first 40 differences in the styles, 40 in the text and 40 areas that look different, and 8 parts per page without a partner, are listed per width; the rest is summed up. JSON output carries `compare: { url, runs: [{ width, paired, old, new, styled, moved, text, onlyOld, onlyNew, height, pixels: { compared, areas, px, images }, oldChecks: { findings, same, other, gone } }] }`: `styled` and `text` count elements, `areas` the areas listed, `px` every pixel that looks different, `gone` holds the findings only the old page has (`oldChecks` is `{ failed }` when the old page did not load for its checks). A finding the old page has too carries `old: "same"`, or `old: "other"` with `oldSeverity` and `oldDetail`.

A difference is not always a fault: a builder's reset can set another line height on a button whose box stays the same, and its label sits 1 px higher (`it is the old picture moved 1 px up`). Each one is fixed or explained.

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

`--format json` prints `{ tool, version, url, [finalUrl], browser, level, colorScheme, reducedMotion, widths, outDir, summary: { error, warn, manual }, findings: [{ width, check, severity, selector, detail, alsoAt, [ratio, fg, bg, measured], [old, oldSeverity, oldDetail] }] }` (`old…` with `--compare`).

After a redirect `url` stays the URL that was asked for and `finalUrl` is the one that was measured; the text output has a second line `redirected to <url>`, `report.md` a line `Redirected to: <url>`.

With an output folder: `report.md` (one table per width, screenshot linked) and `<width>.png` (full page, at most 16000 px tall).

Exit codes: `0` no error-level finding, `1` at least one, `2` usage error, Node older than 22, Chrome not found or not starting, or a run that could not be finished: Chrome ended or closed the connection, the tab crashed, Chrome did not answer a command within 120 s (the page may be stuck in a script; the CSS effect probe has 600 s), a file could not be written. Such a run ends with a message on stderr and without a report.

## Tests

```sh
node scripts/test/run.mjs
```

Serves the pages in `scripts/test/fixtures/` on a random local port: one with deliberate problems (overflow, low contrast, gradient text, endless animation, image without alt, icon-only button, tiny target, zoom lock, exception, 404), one clean, one with guarded and unguarded motion, and pages for single checks, among them text on panels, overlays and shapes whose colors only the pixels show. Skips with a message when Chrome or Node 22 is missing. A few tests give a run its own temp folder and end the run or its browser on purpose, by process id; these are skipped on Windows, the one that ends the browser also where `ps` is missing.

## Known limitations

- Automated checks only. Keyboard, focus order, screen reader output, 200 % and 400 % zoom and text spacing need a person (`site-accessibility`).
- One state per page: the load state after one scroll pass. Menus, dialogs, hover, focus and form errors are not opened. `--compare` compares that one state too.
- Contrast leaves out `text-shadow`, text over other text, the colors of `::first-letter` and `::first-line`, and text inside an SVG. The paint stack is read under the middle of the element only. What a pseudo-element draws is seen when its element is an ancestor of the text or lies under the middle of it, not otherwise.
- The pixels are read once per width, with the text a quarter down the screen. A background that stays in place while the page scrolls is measured at that one position.
- One color scheme per run. A dark variant that a switch on the page turns on is a state, and states are not opened.
- Animations driven by `requestAnimationFrame` (GSAP, many sliders) are invisible to `document.getAnimations()`; watch them with `--reduced-motion` in a real browser.
- Target size doesn't apply the spacing exception of 2.5.8; check listed targets by hand.
- `--hide-scrollbars` is on, so desktop widths have no classic scrollbar; layouts that only break with a 15 px scrollbar won't show.
- Fixed and sticky elements stretch along with an overflowing page on phones; the outermost non-fixed offender is the cause to fix.
