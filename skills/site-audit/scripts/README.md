# slop-lint

A mechanical checker for the tells that make a page look and read as generated: gradient text, purple-to-pink gradients, neon glows, `transition: all`, hype words, placeholder names, unsourced social proof, missing focus styles. It also checks a page against a brand profile (banned words, palette, fonts, address form, motion stance).

Written rules get skipped; a lint check does not. Every rule here is concrete, has an id, a severity and a fix, and can be silenced on a single line when you have a reason.

- Node 18 or newer, no dependencies, one file: `scripts/slop-lint.mjs`
- License: MIT (see `LICENSE` in the repository root)

## Project data folder

Without `--brand`, `--lang` or `--adapter`, the script looks for a `website-builder/` folder in the current directory or its parents. It reads `website-builder/setup.md` (`language`, `framework`, `builder`, `brand`) and uses `website-builder/brand.md` automatically, unless `brand: none`. Flags and `.slop-lint.json` always win.

## Usage

`<skills>` is the folder that holds the skill folders: `skills/` in this repository, your agent's skill folder after an install.

```sh
node <skills>/site-audit/scripts/slop-lint.mjs [paths...] [options]

node <skills>/site-audit/scripts/slop-lint.mjs src                          # core rules, language detected per file
node <skills>/site-audit/scripts/slop-lint.mjs src --brand website-builder/brand.md         # plus brand/* rules
node <skills>/site-audit/scripts/slop-lint.mjs src --adapter acss --lang de # plus acss/* and German rules
node <skills>/site-audit/scripts/slop-lint.mjs src --format json            # machine-readable, for agents
```

Paths can be files or folders. Folders are walked recursively. Skipped on the way: `node_modules`, `dist`, `build`, `vendor`, `coverage`, `website-builder`, the output folders `_site`, `out` and `storybook-static`, and every folder whose name starts with a dot (`.git`, `.next`, `.agents`, `.claude`). Symbolic links, to folders and to files, are not followed; a link to a folder or file that would have been checked is named in a note on stderr, and naming it as a path checks what it points to. A path given on the command line is always checked, whatever it is called. Checked file types: `.html .htm .css .scss .js .jsx .ts .tsx .vue .svelte .php .md .mdx .json .txt`. With no path, the current folder is checked.

| Option | Values | Default | Effect |
| --- | --- | --- | --- |
| `--brand <file>` | path to a brand profile | none | enables `brand/*` rules (see below) |
| `--direction <file>` | path to a confirmed direction | none | enables `direction/*` rules from the style position in its front matter (see below) |
| `--adapter <list>` | `acss`, `tailwind`, `etch`, `bricks` (comma-separated) | none | enables `acss/*` or `tailwind/*` rules; `etch` and `bricks` are accepted but add no rules yet, combine them with `acss` if the project uses Automatic.css |
| `--lang <code>` | `de`, `en`, `auto`, any other language code | `auto` | copy language; `auto` decides per file (`<html lang>`, else word frequency). Word lists exist for `de` and `en`; with any other code the remaining rules run |
| `--format <fmt>` | `text`, `json` | `text` | output format |
| `--fail-on <level>` | `error`, `warn`, `info`, `none` | `error` | exit code 1 if any finding is at or above this level |
| `--config <file>` | path | `./.slop-lint.json` if present | config file |
| `--md-code` | flag | off | also lint fenced `css`/`html`/`jsx` blocks inside Markdown (off by default: code in docs is usually an example) |
| `--list-rules` | flag | | print the rule table (`--format json` or `--format md` for other shapes) |

### Output

One line per finding, then a summary:

```
src/hero.html:12:7  error  design/gradient-text  Gradient text (background-clip: text over a gradient).  → Use a solid text color from the palette; carry emphasis with size, weight or position.

slop-lint: 1 error(s), 0 warning(s), 0 info in 1 of 14 file(s)
```

`--format json` prints `{ tool, version, filesScanned, summary: { error, warn, info, files }, options, findings: [{ file, line, column, severity, rule, message, fix }] }`.

Exit codes: `0` nothing at or above `--fail-on`, `1` findings at or above it, `2` usage or operational error: a bad option, a config or brand file that cannot be read, a brand profile with a line, key or value the linter cannot use, a path that does not exist, a file or folder that cannot be read. In the last two cases a message goes to stderr and everything else is still checked and reported.

## Severities

- **error**: almost always wrong, or an accessibility barrier. Fix before shipping.
- **warn**: a strong tell. Fix unless the brand profile or the design direction says otherwise.
- **info**: worth a look; often fine in context.

## Silencing findings

Inline directives are read from comments only, in the comment forms of the file type:

- `<!-- -->` in HTML, Vue, Svelte, PHP, Markdown and plain text
- `/* */` and `//` in CSS, SCSS, JS, TS, JSON and plain text files and inside `<style>` and `<script>` blocks; `{/* */}` in JSX and MDX is the same form
- `/* */`, `//` and `#` inside PHP blocks

Anywhere else the name of a directive is text: in prose, in a JSON string, and in Markdown inside a code fence or inline code (also with `--md-code`).

```css
/* slop-lint-disable-next-line css/transition-all */
.drawer { transition: all 200ms; }

.badge { font-weight: 900; } /* slop-lint-disable-line design/heavy-weight */

/* slop-lint-disable design/* */
…
/* slop-lint-enable */
```

`slop-lint-disable-file` silences the whole file. Rule lists take exact ids, group wildcards (`copy/*`), bare group names (`copy`, `a11y`) or nothing (all rules). The list ends at the first `--` or `:`; write the reason after it:

```html
<!-- slop-lint-disable-file copy/exclamation: the exclamation mark is part of the product name -->
```

```css
/* slop-lint-disable-next-line -- third-party widget, all rules off for this one line */
```

`slop-lint-disable` and `slop-lint-enable` work per rule: a second `disable` does not end the first, `enable` with ids switches only those rules back on, `enable` without ids ends every open range.

Text in a rule list that is no rule id or group is reported as `file/unknown-directive` (warn) at the line of the directive: a misspelled id (`copy/hype-wrod`), or a reason that comes first without `--` before it (`slop-lint-disable-next-line vendor snippet`). Such a directive disables only the ids it does name; when it names none, it disables nothing, never all rules. Plain words after the last id are read as the reason.

## Config file: `.slop-lint.json`

Looked up in the current folder, or passed with `--config`. All keys are optional; command-line options win.

```json
{
  "rules": { "copy/soft-hype-word": "off", "css/transition-all": "error" },
  "ignore": ["legacy/**", "**/*.generated.css"],
  "brand": "brand.md",
  "direction": "website-builder/direction/home.md",
  "adapter": "acss",
  "lang": "de",
  "failOn": "warn",
  "markdownCode": false,
  "thresholds": { "pxDistinct": 12, "important": 3, "rounded": 5, "glowBlurPx": 20, "scaleMax": 1.02, "scrollReveal": 3, "trackingEm": 0.05 }
}
```

- `rules`: per-rule severity override: `off`, `info`, `warn`, `error`. The findings of the engine itself (`file/minified-skipped`, `file/unknown-directive`, `file/read-error`, `direction/not-confirmed`) take the same overrides.
- `ignore`: globs relative to the current folder (`*`, `**`, `?`).
- `brand`, `direction`: resolved relative to the config file.
- `thresholds`: `pxDistinct` (distinct px values before `css/px-sprawl`), `important` (`!important` count before `css/important-overuse`), `rounded` (`rounded-2xl/3xl` uses before `tailwind/rounded-overuse`), `glowBlurPx` (minimum blur for `design/glow-shadow`), `scaleMax` (largest accepted hover scale), `scrollReveal` (elements animated in on scroll before `design/scroll-reveal`), `trackingEm` (letter-spacing that counts as wide for uppercase).

## Brand profile front matter

`--brand` reads the YAML front matter (between the first two `---` lines) of a brand profile, such as the template of the `site-brand` skill (`template.md`). The parser understands a small YAML subset: `key: value`, nested maps by indentation, `- item` lists, `[a, b]` lists and `{ key: value }` maps on one line or over several, `>` and `|` block scalars, quoted strings and `#` comments. A `#` after a blank starts a comment unless it stands inside quotes; a value that itself is `#` plus hex digits (an unquoted `hex: #1E4D3A`) stays a value. Empty values switch the matching rule off.

Nothing in the front matter is dropped silently. The run ends with exit 2 and a message that names the file and the line, key or value when

- a line cannot be placed: a plain value that goes on in the next line, an indent that fits no key, a bracket or quote that is not closed, a key given twice, a list that starts in the line of a list item (`- - a`);
- `address`, `gendering` or `motion` holds a value no rule understands (`address: formal`); the message lists the allowed values;
- a key is not read but is nearly one that is (`Address`, `banned_word`, `claims-never`); the message says which key was meant;
- a value under `hex` is no hex color, `fonts` holds something that is no family name, or a word list is no list of texts;
- the profile holds no key at all.

Other keys the linter does not read are ignored: the template has many of them.

| Key | Type | Used by |
| --- | --- | --- |
| `name` | string | output only |
| `address`, `address_overrides` (list of `{ path: glob, address }`, applied per file path), `register` | `Sie` \| `du` \| `you` | `Sie` → `brand/address-du`; `du` → `brand/address-sie` (both only for German text) |
| `gendering` | `none` \| `colon` \| `star` \| `pair` \| `neutral` | `none` → `brand/gendering` flags `:innen`, `*innen`, `_innen`, `/innen`, `Innen` |
| `motion` | `none` \| `subtle` \| `expressive` | `none` → `brand/motion-none` flags `@keyframes`, `animation`, `animate-*` |
| `colors` | list of `{ name, hex, role }` | every hex found anywhere under `colors` forms the palette for `brand/off-palette-color` (3, 4, 6 or 8 hex digits; under a `hex` key the `#` may be left out); near-neutral colors are always allowed; a purple palette color also switches off `design/ai-gradient` |
| `fonts` | list of family names (strings, or maps with `family`/`name`), or a map of roles (`heading: …`, `body: …`) | `brand/off-brand-font`; text after `(` or `,` is ignored, so `Inter (UI)` means `Inter`; generic families and `var(...)` are always allowed |
| `banned_words` | list of strings | `brand/banned-word` (whole words, case-insensitive) |
| `banned_phrases` | list of strings | `brand/banned-phrase` (any whitespace between words) |
| `claims_never` | list of strings | `brand/claim-never` |

`address` and `gendering` may also sit under `voice:`; `motion` may be a map with `stance:`. A list item that YAML reads as a map with one pair (`- Kurz gesagt: rundum sorglos`) counts as the text it is written as.

```yaml
---
name: "Harbor Joinery"
address: Sie
gendering: none
motion: subtle
colors:
  - { name: "Harbor", hex: "#1E4D3A", role: "accent" }
  - { name: "Sand", hex: "#E8DCC4", role: "surface" }
fonts: ["Source Serif 4", "Inter"]
banned_words: [Synergie]
banned_phrases: ["rundum sorglos"]
claims_never: ["100 % Verfügbarkeit"]
---
```

## Style position

`--direction` reads `style:` from the front matter of a direction file (`site-direction` skill, `template.md`). A brand profile may carry the same block as a site-wide default; the direction file wins axis by axis. An axis the direction leaves empty comes from the brand profile; with no axis in either, the `direction/*` rules are skipped with a note. An unknown stage is a usage error (exit 2).

A direction file with an empty or missing `confirmed_by` is reported once as `direction/not-confirmed` (warn), at the line of that key: nobody has confirmed it yet. Its style position is still checked, so that the rough drafts of variants can be compared before the user chooses.

| Axis | Stages | Checked by |
| --- | --- | --- |
| `shape` | `sharp` \| `soft` \| `round` | `direction/shape`: literal corner radius above 2 px (`sharp`) or 10 px (`soft`) in `border-radius` and `--*radius*` properties; percentages, `var()`, `calc()` and tokens named full, pill, round or circle are skipped; `round` has no upper bound |
| `type_contrast` | `flat` \| `medium` \| `strong` | `direction/type-contrast`: largest font size in a file (`font-size`, the size in a `font` shorthand, and size tokens such as `--text-xl` or `--h1`) above 2 times (`flat`) or 3.5 times (`medium`) body size; body size is the `html`, `body` or `:root` font size in that file, else 16 px; `clamp()` counts with its maximum |
| `density`, `color_budget`, `imagery` | see `site-direction` | read and validated, not checked yet |

```yaml
---
page: home
confirmed_by: "A. Person"
confirmed_on: 2026-11-17
style:
  density: regular
  type_contrast: medium
  shape: soft
  color_budget: one-accent
  imagery: photo
---
```

## What gets checked where

The linter builds three views of each file and runs each rule only on the view it is meant for:

- **CSS view**: `.css/.scss/.less` files, `<style>` blocks, `style="…"` attributes, CSS-in-JS template literals (`styled.x\`…\``, `css\`…\``). Comments are removed first.
- **Class view**: `class`, `className`, `:class` attribute values and `@apply` lines. Tailwind-style tells are matched here.
- **Text view**: only human-readable text: HTML/JSX/Vue/Svelte text nodes (not `script`, `style`, `pre`, `code`), the attributes `alt`, `title`, `aria-label`, `placeholder`, meta descriptions, Markdown prose (without front matter, code fences, inline code, URLs and link targets), and JSON string values whose key ends in `title`, `heading`, `label`, `text`, `button`, `cta`, `description`, `caption` and similar. Each text piece knows its context (heading, button, link, label), so "emoji in a button" is a real check. The text is matched the way a reader sees it: soft hyphens are dropped and a no-break space counts as a space; in HTML, Vue, Svelte, PHP and Markdown, HTML entities (`&uuml;`, `&#8209;`) are decoded. In HTML, Vue, Svelte, PHP and JSX, word lists and the brand's banned words, phrases and claims are also matched on text that runs across inline tags (`next <em>level</em>`, `world-<wbr>class`, `rundum<br>sorglos`). Markdown text is not joined this way: a tag or an emphasis mark inside a word or term can still hide it. Positions still point at the source.

Markdown, plain text, HTML, Vue, Svelte, PHP and JSON files are checked at any line length. In CSS and script files a line longer than 2000 characters counts as minified or generated code: the line is skipped and reported as `file/minified-skipped` (info) with its line number and length. When more than a fifth of the lines are that long, or the file is named `*.min.*`, the whole file is skipped with one such finding. Positions are always line and column of the file on disk.

Three rules read markup and scripts as they are written, with comments blanked first: a setting that a comment or a sentence names is not set.

- `a11y/zoom-disabled` counts on the viewport meta tag, and in a script on a line that reads like its content (`width=device-width` or `initial-scale=`).
- `perf/google-fonts` counts where the host starts a URL in an attribute or a string (`href="https://fonts.googleapis.com/…"`), and in CSS.
- `design/scroll-reveal` reads attributes such as `data-aos` in markup and script files. In Markdown they count only in the code blocks that `--md-code` asks for, in plain text never.

`a11y/outline-none` reports a rule that takes the outline away (`outline: none` or `0`, `outline-style: none`, `outline-width: 0`, `outline-color: transparent`) when no focus style stands in for it. A focus style is an outline, a `box-shadow`, a border or a `text-decoration` with a value that draws something: `box-shadow: none` and `border: 0` are a second removal, and an outline in `transparent` shows in forced colors only.

- It stands in the same rule, when that is a `:focus` rule, or in another `:focus`, `:focus-visible` or `:focus-within` rule of the file.
- For a link or a form control (`a`, `button`, `input`, `select`, `textarea`, `summary`) the other rule has to be for the same elements: for every element (`:focus-visible { … }`), or with a type, a class, an id or an attribute in common. `.btn` and `.btn--primary` count as one family. The finding then names the selector and says that the focus styles of the file are for other selectors.
- For a class or an id alone the linter cannot say what the element is. Any focus style in the file is taken as its replacement.
- Not reported: `:focus:not(:focus-visible)`, where the browser shows no focus ring anyway; an element that only a script can focus (`[tabindex="-1"]`, `main:focus`, `h1:focus`); `:hover` and `:active` without `:focus`.

Copy rules switch their word lists with the language: German files get the German hype words and stock phrases, English files the English ones. A word that is hype in one sentence and a plain fact in another is a warning (`copy/soft-hype-word`), not an error: `seamless`, `unlock`, `cutting edge` without the hyphen, `nahtlos`, `optimal`. "Seamless gutters" and "die optimale Lagertemperatur" are facts. `copy/placeholder-content` reads `Acme` as a name when it is written that way, and in any case with a company form (`ACME Corp`). `ACME` alone in capitals is the certificate protocol.

In Markdown and plain text, words in quotes or emphasis and lines that list several tells (`supercharge, seamless, unlock`) count as mentions, not use, so docs about tells stay quiet. For such a list the words of `copy/hype-word` and `copy/soft-hype-word` count together, also when one of the two rules is switched off. A mark opens or closes such a span only with a non-space character on its inner side and no letter or digit on its outer side, and `**…**` is read before `*…*`: two bold labels on one line, a gender star or an inch mark (`24"`) do not turn the text between them into a mention. `brand/*` rules have no such exemption. Neither has a file inside a `website-builder/copy/` folder, where `site-copy` saves copy: there a line in quotes or in bold is copy.

`copy/marked-placeholder` holds in quotes and emphasis too, and finds a placeholder that a formatter wrapped over several lines. One that is never closed, and one in inline code or a code fence, is not reported.

## Rules

<!-- slop-lint-disable copy/sparkle-emoji copy/marked-placeholder: the table quotes the emoji and the placeholders that the rules flag -->
<!-- RULES:START -->
| Rule | Severity | Needs | Flags | Fix |
| --- | --- | --- | --- | --- |
| `design/gradient-text` | error | core | Gradient text (background-clip: text over a gradient). | Use a solid text color from the palette; carry emphasis with size, weight or position. |
| `design/ai-gradient` | warn | core | Purple/violet to blue/pink gradient, the default generated-UI look. | Use a flat surface or a gradient within one palette family; derive color from the brand profile. |
| `design/glow-shadow` | warn | core | Colored glow shadow (saturated color with a large blur). | Use a neutral, low-alpha shadow for depth, or a border; never a neon glow. |
| `design/hover-scale` | warn | core | Hover scale above 1.02 (cards and buttons that grow on hover). | Signal hover with a color, border or surface step. Do not grow or lift the element. |
| `design/scroll-reveal` | warn | core | Content that fades or slides in on scroll, several times on one page. | Show content at once; keep one entrance at most. When removing the animation, remove its start state (opacity: 0, the hiding class) too, or the content stays invisible. |
| `design/infinite-animation` | warn | core | Infinite or attention-seeking animation on a non-loading element. | Animate once on a state change, or only on loading indicators; respect prefers-reduced-motion. |
| `design/heavy-weight` | warn | core | Font weight 800/900 (extrabold/black). | Use the weights defined in the brand profile; hierarchy usually needs size and spacing, not 900. |
| `design/uppercase-tracking` | warn | core | Uppercase text with wide letter-spacing (the generated "eyebrow" label). | Use sentence case; if a label must be uppercase, keep tracking small and use it once per view. |
| `design/negative-tracking-small` | warn | core | Negative letter-spacing on small or body text (heuristic). | Tighten tracking only on large display sizes; keep body and UI text at normal tracking. |
| `design/decorative-dashed-border` | info | core | Dotted or dashed border used as decoration. | Reserve dashed borders for real states (drop zones, placeholders); use solid hairlines or spacing. |
| `css/transition-all` | warn | core | transition: all (or a transition without a property, which means all). | Name the properties: transition: opacity 150ms ease-out, transform 150ms ease-out. |
| `css/animate-layout` | warn | core | Animating layout properties (width, height, top, left, ...). | Animate transform and opacity; for size changes use transform: scale or grid-template-rows. |
| `css/important-overuse` | info | core | Many !important declarations in one file. | Fix specificity at the source (layers, lower-specificity selectors) instead of stacking !important. |
| `css/px-sprawl` | info | core | Many distinct one-off pixel values in one file. | Map sizes to a spacing/type scale (tokens or rem steps) instead of hand-picked pixels. |
| `css/arbitrary-px` | info | core | Arbitrary pixel value in a utility class (e.g. p-[13px]). | Use the spacing/type scale; add a token if the value is a real, repeated need. |
| `css/fluid-type-range` | warn | core | Fluid font size whose maximum is more than 2.5 times its minimum. | Keep clamp() max at or below 2.5 × min (rem), so browser zoom can still reach 200 % text size (WCAG 1.4.4). |
| `css/viewport-height` | info | core | Height set with 100vh, which is taller than the visible area on phones. | min-height: 100svh for a hero or first screen (100dvh for an app shell). Keep the 100vh line above it only as a fallback for old browsers. |
| `css/hover-move-ungated` | info | core | Element moves or grows on :hover, also on touch screens, where the hover state stays after a tap. | Put the rule inside @media (hover: hover) and (pointer: fine) { … }, and give touch a pressed state with :active. |
| `css/contrast-color-fallback` | warn | core | contrast-color() without a working fallback color. | Set a static color first and put the contrast-color() line inside @supports (color: contrast-color(red)) { … }. With var() inside, an earlier color line in the same rule is not used as fallback. |
| `perf/lazy-high-priority` | error | core | Image with both loading="lazy" and fetchpriority="high". | The largest image of the first viewport gets fetchpriority="high" and no lazy loading; images further down get loading="lazy" and no fetchpriority. |
| `perf/google-fonts` | warn | core | Fonts loaded from Google servers (fonts.googleapis.com, fonts.gstatic.com). | Host the font files on the site itself (woff2, @font-face). That saves the connections to two other servers before text can render, and the font can be preloaded. |
| `copy/hype-word` | error | core | Hype word. | Say what the product does, concretely: the task, the number, the result. |
| `copy/soft-hype-word` | warn | core | Inflated word that usually hides a missing specific. | Replace with the concrete claim (what changes, for whom, by how much) or delete. A word that is meant literally stays ("seamless gutters"). |
| `copy/ai-phrase` | warn | core | Stock phrase typical of generated copy. | Start with the reader's situation or the concrete offer; cut the throat-clearing. |
| `copy/staccato-slogan` | warn | core | Slogan made of clipped sentences ("Plan better. Plan faster. Plan together."). | One sentence that says what the reader gets, with a reason or a number. |
| `copy/numbered-label` | warn | core | Numbered labels ("01 / Service", "02 · Delivery") on content that has no order. | Drop the numbers. Keep them only where the reader does the steps in that order. |
| `copy/greeting-headline` | warn | core | Greeting as a headline ("Welcome back"). | Lead with the most useful information or the next action, not a greeting. |
| `copy/placeholder-content` | error | core | Placeholder content left in. | Replace with real content from the brand profile or the user; never ship filler names or numbers. |
| `copy/marked-placeholder` | warn | core | Marked placeholder still open ([TEXT: …], [FACT: …] or [ALT: …]). | Replace it with approved content from the brand profile or the user, or list it in the report as open. |
| `copy/unsourced-social-proof` | warn | core | Social proof claim without a visible source. | Use only numbers listed in the brand profile facts, with source; otherwise remove the claim. |
| `copy/emoji-in-ui` | warn | core | Emoji in a heading, button, link or label. | Remove the emoji; use an icon from the project icon set if the element needs one. |
| `copy/sparkle-emoji` | warn | core | Sparkle emoji (✨), the signature of generated copy. | Delete it. |
| `copy/exclamation` | warn | core | Exclamation mark in a heading or button. | End with a period or nothing; let the content carry the energy. |
| `copy/button-period` | warn | core | Button text ends with a period. | Write button labels as verbs without end punctuation ("Send request"). |
| `copy/change-without-reference` | info | core | Percentage change without a reference ("+12%" compared to what?). | Add the baseline and period ("+12% vs. Q1 2025") or drop the number. |
| `copy/de-straight-quotes` | info | lang de | Straight quotes in German prose. | Use German quotation marks: „…“ (or »…« if the brand uses them). |
| `copy/en-straight-apostrophe` | info | --lang en | Straight apostrophe in English prose. | Use ’ (the baker’s, don’t). |
| `brand/banned-word` | error | brand | Word banned by the brand profile. | Rephrase without it (see banned_words in the brand profile). |
| `brand/banned-phrase` | error | brand | Phrase banned by the brand profile. | Rephrase (see banned_phrases in the brand profile). |
| `brand/claim-never` | error | brand | Claim the brand never makes. | Remove it; only state facts listed in the brand profile. |
| `brand/address-du` | error | brand + lang de | du-address, but the brand profile says address: Sie. | Address the reader with Sie/Ihnen/Ihr. |
| `brand/address-sie` | warn | brand + lang de | Sie-address, but the brand profile says address: du. | Address the reader with du/dich/dein. |
| `brand/gendering` | error | brand | Gender form (:innen, *innen, _innen, Innen), but the brand profile says gendering: none. | Use the forms the brand profile specifies. |
| `brand/off-palette-color` | warn | brand | Color not in the brand palette. | Use a palette color or its token (see colors in the brand profile). |
| `brand/off-brand-font` | warn | brand | Font family not listed in the brand profile. | Use a family from fonts in the brand profile. |
| `brand/motion-none` | warn | brand | Animation, but the brand profile says motion: none. | Remove the animation; show state changes instantly. |
| `direction/shape` | warn | style position | Corner radius outside the confirmed shape. | Use the radius of the confirmed shape (sharp: 0 to 2 px, soft: 3 to 10 px), or change the style position and have it confirmed again. |
| `direction/type-contrast` | warn | style position | Largest font size outside the confirmed type contrast. | Bring the largest size within the confirmed range (flat: up to 2 times body size, medium: up to 3.5 times), or change the style position and have it confirmed again. |
| `a11y/outline-none` | error | core | Focus outline removed without a replacement focus style. | Keep the outline or add :focus-visible { outline: 2px solid <token>; outline-offset: 2px }. |
| `a11y/zoom-disabled` | error | core | Pinch zoom disabled (user-scalable=no / maximum-scale=1). | Use <meta name="viewport" content="width=device-width, initial-scale=1">. |
| `a11y/img-alt` | error | core | Image without alt text. | Add alt describing the content, or alt="" if purely decorative. |
| `a11y/nav-menu-role` | warn | core | Links in <nav> with application menu roles (menu, menubar, menuitem). | Remove the roles; use a list of links, and a <button aria-expanded> for each submenu. Keep them only with the full arrow-key pattern of the ARIA menubar, and then disable this line with the reason. |
| `a11y/nav-hash-toggle` | warn | core | Submenu in <nav> opened by a link that goes nowhere (href="#"). | Use <button type="button" aria-expanded="false"> as the trigger. If the parent item has its own page, keep that link and put the button next to it. |
| `a11y/hover-only-submenu` | info | core | Submenu shown on :hover, with no keyboard or open state in this file. | Open the submenu with a <button aria-expanded> and style the open state; hover may stay as an extra. Ignore this if the open state is in another file. |
| `a11y/vague-link-text` | warn | core | Vague link text ("Click here", "Hier klicken"). | Make the link text name the destination ("Download the price list"). |
| `acss/raw-px` | warn | --adapter acss | Raw px value in an ACSS project. | Use an ACSS token (spacing/text/radius variable) or wrap one-offs in to-rem(). |
| `acss/hardcoded-hex` | warn | --adapter acss | Hardcoded hex color in component CSS. | Use the ACSS color tokens of the project palette instead of hex values. |
| `acss/bg-var-in-class` | warn | --adapter acss | background: var(--bg-…) inside an own class. | Put the bg--* utility class on the element so ACSS color relationships (text, links, buttons) follow. |
| `acss/max-width-media` | info | --adapter acss | max-width media query (desktop-first). | Write mobile-first: base styles stacked, then @media (width >= to-rem(…)). |
| `tailwind/purple-gradient` | warn | --adapter tailwind | Gradient utility with purple/violet/fuchsia/indigo stops. | Use a flat brand color or a gradient within one brand family defined in the theme. |
| `tailwind/rounded-overuse` | info | --adapter tailwind | rounded-2xl/rounded-3xl used everywhere. | Define one radius scale in the theme and vary it by element size. |
| `tailwind/shadow-2xl` | info | --adapter tailwind | shadow-2xl (heavy floating-card shadow). | Use a small neutral shadow or a border; reserve large shadows for overlays. |
| `tailwind/arbitrary-value` | warn | --adapter tailwind | Arbitrary px value in a utility (e.g. p-[13px]). | Use the theme scale; extend the theme if the value is a real, repeated need. |
| `tailwind/uppercase-tracking` | warn | --adapter tailwind | uppercase combined with tracking-wide*. | Use sentence case; if uppercase is required, drop the wide tracking. |
<!-- RULES:END -->
<!-- slop-lint-enable copy/sparkle-emoji copy/marked-placeholder -->

Regenerate this table with `node <skills>/site-audit/scripts/slop-lint.mjs --list-rules --format md`.

## Adding a rule

Rules live in the `RULES` array at the top of `slop-lint.mjs`. A rule is a plain object:

```js
{ id: 'copy/hype-word', severity: 'error',
  message: 'Hype word.',
  fix: 'Say what the product does, concretely.',
  when: (env) => env.lang === 'en',        // optional gate: env.lang, env.brand, env.adapters
  adapter: 'tailwind',                      // optional: only with --adapter tailwind
  detect: [
    { scope: 'text', ctx: ['heading', 'button'], re: /…/i },   // regex per text piece
    { scope: 'decl', check: (decl, block, file, env) => … },     // per CSS declaration
  ] }
```

Scopes: `text` (per text piece, with `ctx` / `notCtx` filters; `joined: true` also runs the detector on text that continues across inline tags), `class` (per class attribute value), `decl` (per CSS declaration: `prop`, `value`, `index`, `valueIndex`), `block` (per CSS rule: `chain` selector, `decls`), `css` (whole CSS view), `raw` (raw markup/script source), `markup` (facts collected while parsing, such as images without `alt`), `file` (per-file aggregates). A detector either has `re` (a RegExp or `env => RegExp`) with an optional `unless(match, text, index)`, or a `check` that returns an index, a list of indexes, or `{ index, message }` objects. Group ids by prefix: `design/`, `css/`, `copy/`, `brand/`, `a11y/`, and one prefix per adapter.

Every new rule needs a fixture that triggers it in `test/fixtures/tells/` and must stay silent on `test/fixtures/clean/`.

## Tests

```sh
node scripts/test/run.mjs
```

The runner calls the CLI with `--format json` on the fixtures and checks expected rule ids, counts, exit codes, config handling and inline directives. Clean fixtures must produce zero findings. Trees that cannot be kept as fixtures (folders that start with a dot, symbolic links, a file and a folder without read permission, a file large enough to fill a pipe) are built in a temp folder and removed afterwards; where links or permission bits are not available, those cases are skipped and counted as skipped.

## Known limitations

- Heuristics, not a parser. HTML and JSX are tokenized with regular expressions; deeply nested JSX expressions in attributes or TypeScript generics can confuse the text view (code-looking text is dropped rather than flagged).
- Rules see one file at a time. A gradient set in one class and `background-clip: text` in another, or a focus style defined in a different file, is not connected.
- `design/negative-tracking-small` and `design/uppercase-tracking` only see values written in the same rule block; token values (`var(--…)`) are not resolved.
- Language detection needs a few common words; very short files may need `--lang de`.
- `brand/address-du` cannot tell a quoted du-sentence (a testimonial) from the brand's own voice; silence it on that line.
- Unsourced social proof is matched by pattern. The linter cannot know whether a number is listed in the brand profile's facts; the agent or reviewer must check.
- JSX inline style objects (`style={{ … }}`) are not read as CSS.
