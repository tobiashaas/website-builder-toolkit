<!-- last-reviewed: 2026-12-19 -->
# Plain CSS and Tailwind tokens

**Use this if** the output is hand-written HTML and CSS, a static site, a component library, or a project styled with Tailwind CSS (v3 config file or v4 CSS-first `@theme`). There is no builder to protect and no framework dashboard, so the token layer is yours to define and yours to keep honest. This is also where the generic AI look is most recognisable: Tailwind's defaults make purple gradients, `rounded-2xl` cards, `shadow-xl` and `hover:scale-105` one keystroke away. This adapter maps the core passes to CSS custom properties and Tailwind theme values and lists the class patterns that give generated pages away. References: MDN for CSS (<https://developer.mozilla.org/en-US/docs/Web/CSS>), Tailwind docs (<https://tailwindcss.com/docs>).

Brand values (colors, fonts, scale, radius, voice) come from the project's brand profile (`website-builder/brand.md`, template in the `site-brand` skill). Translate them once into tokens (custom properties or the Tailwind theme). This adapter never supplies them. With `brand: none` in the setup, use the neutral token set below and tell the user so.

## Token layer

- **All values come from one token file.** Plain CSS: custom properties on `:root` in one file (`tokens.css`). Tailwind v4: `@theme { … }` in the main CSS file. Tailwind v3: `theme.extend` in `tailwind.config.js`. Components reference tokens, never literals.
- **Name tokens by role, not by appearance:** `--color-surface`, `--color-text`, `--color-text-muted`, `--color-action`, `--space-m`, `--radius`. Not `--purple`, `--big-gap`.
- **Restrict the Tailwind palette to the brand.** Replace or trim the default colors (v4: reset with `--color-*: initial;` inside `@theme`, then define your own; v3: set `theme.colors` rather than only extending it). If `bg-purple-500` still compiles in a project whose brand has no purple, the default palette is leaking.
- **One spacing scale, one type scale, one radius, at most two shadows.** If the brand profile does not ask for more, do not add more.
- **Fluid sizes with `clamp()` in the token,** not breakpoint overrides on every component.
- **Fluid type: minimum and maximum in `rem`, maximum at most 2.5 times the minimum.** Viewport units don't grow with browser zoom, so a wider range stops text from reaching 200 % (WCAG 1.4.4).
  - Fix: `clamp(2rem, 1.5rem + 2.5vw, 4rem)`, not `clamp(1rem, 5vw, 4rem)`. Lint: `css/fluid-type-range`.
- **Dark mode is a token swap,** not a second set of classes on every element: redefine the role tokens under `prefers-color-scheme` or a `data-theme` attribute, or use `light-dark()`.

## Neutral token set

For `brand: none`: no hue, no web font, nothing that could be taken for a brand. In a framework project the framework's own defaults take the place of this set.

```css
:root {
  --color-surface: #ffffff;
  --color-surface-alt: #f5f5f5;
  --color-text: #1f1f1f;        /* 16.48:1 on surface, 15.12:1 on surface-alt */
  --color-text-muted: #5c5c5c;  /* 6.69:1 and 6.13:1 */
  --color-border: #8a8a8a;      /* edges of inputs and controls: 3.45:1 and 3.17:1 */
  --color-line: #d9d9d9;        /* separators that carry no meaning */
  --color-action: #1f1f1f;      /* no accent: the primary action is the text color */
  --color-action-hover: #5c5c5c; /* white text on it: 6.69:1 */
  --color-on-action: #ffffff;
  --font-body: system-ui, sans-serif;
  --space-2xs: 0.25rem; --space-xs: 0.5rem; --space-s: 0.75rem; --space-m: 1rem; --space-l: 1.5rem;
  --space-xl: 2rem; --space-2xl: 3rem; --space-3xl: 4rem; --space-4xl: 6rem; --space-5xl: 8rem;
}
```

The focus ring is `--color-text` with an offset of 2px, so that it also shows around the action. Other states (disabled, selected) use these roles; do not add a color.

Shape, density and type contrast are not in the set. They follow the style position the user confirmed in the direction:

| Axis | Token per stage |
| --- | --- |
| Shape | `--radius`: `sharp` 0, `soft` 6px, `round` 14px |
| Density | vertical padding of a section: `dense` `--space-2xl`, `regular` `--space-3xl`, `airy` `--space-4xl` |
| Type contrast | largest font size at 1280 px wide, with body text at 1rem: `flat` 2rem, `medium` 3rem, `strong` 4rem. A fluid size is measured at that width, not at its maximum |

## Subtract

- **No decorative layers without a job.** Remove background blobs, blurred gradient orbs, grid-dot patterns, glassmorphism panels and floating badges unless the brand profile names them.
- **No CSS that restates defaults** (`display: block` on a `div`, `font-weight: 400` on body text, `margin: 0` already handled by your reset).
  - Check: `render-check <url> --css-effect` (in `site-verify`) lists every declaration that changes nothing on the render.
- **No duplicate components.** One card component with variants, not three cards with slightly different padding.
- **No unused utilities or dead rules.** In Tailwind, a class list longer than about 12 utilities on one element is a component waiting to be extracted (`@apply` sparingly, or a framework component).

## Spacing

- **Spacing from the scale only.** No arbitrary values (`mt-[13px]`, `p-[22px]`, `gap-[18px]`). If the scale lacks a step the design needs repeatedly, add a token.
  - Fix: round to the nearest scale step or add a named step to the theme.
- **Gap over margin:** use `gap` on flex/grid parents (`gap-6`, `space-y-*` only for flow content) instead of margins on children.
- **Consistent section rhythm:** one or two section padding values, from tokens, not a different `py-*` on every section.
- **Uniform padding everywhere is a tell.** Inner spacing tighter than outer spacing; related items closer than unrelated ones.

## Color

- **No purple-to-pink or blue-to-purple gradients** (`bg-gradient-to-r from-purple-500 to-pink-500`, `from-indigo-500 via-purple-500`), and no gradient text (`bg-clip-text text-transparent`) unless the brand profile defines that gradient.
- **One brand family first.** Build from the brand color and its shades plus neutrals before adding an accent. The accent has a budget (the profile's accent budget); use it on the one thing that should be noticed.
- **Neutrals carry the page.** Tint neutrals slightly toward the brand hue instead of default `gray-*` / `slate-*`.
- **Contrast is computed.** Body text at least 4.5:1, large text and meaningful graphics at least 3:1. Light tints are backgrounds, not text colors on white.
- **No pure `#000` text on pure `#fff`** for long reading; use the darkest neutral token.
- **Borders, separators and states also work in forced colors.** Windows High Contrast removes `box-shadow` and gradient backgrounds. An input edge or a selected state carried only by a shadow or a gradient disappears.
  - Fix: a real `border` or `outline`, or one under `@media (forced-colors: active)` with a system color (`CanvasText`, `ButtonText`, `Highlight`).
- **`contrast-color()` only where the background is unknown while you write the CSS** (picked in the CMS or by the user). It returns only black or white, so a fixed brand surface keeps the text color from the profile. The specification asks browsers only for the contrast of large text (3:1); measure the rendered pair.
  - Fix: a static text and background pair first, then the function inside `@supports (color: contrast-color(red)) { … }`. With `var()` inside, a `color` line above it does not work as a fallback (lint `css/contrast-color-fallback`).
- **Opacity for color is a smell.** `text-white/60` on a photo or gradient has unpredictable contrast; use a defined muted token on a defined surface.

## Icons

- **One icon set, one stroke width, one size scale.** Do not mix outline and solid sets or icon libraries.
- **Icons are sized relative to text** (`1em`, or `size-4`/`size-5` matched to the text size), aligned to the first line, colored with `currentColor`.
- **No icon in a colored rounded square above every feature card.** That pattern (`rounded-xl bg-purple-100 p-3` around an icon) is one of the strongest generated-page tells. Use an icon only where it helps scanning.
- **Decorative icons get `aria-hidden="true"`;** icon-only buttons get an accessible name.

## Copy

No framework rules here; apply `site-copy`, its language file (`de.md` or `en.md`), and the brand voice. Markup-level rules:

- **Real headings in order** (`h1` once, no skipped levels), real `button` for actions and `a` for navigation.
- **No placeholder copy shipped** (`Lorem ipsum`, `Feature one`, `Your headline here`), and no invented numbers, logos or testimonials.

## Type

- **No `font-extrabold` / `font-black` headlines by default.** Heavy weights read as generated unless the brand type calls for them. Use the weights in the brand profile.
- **No `tracking-widest uppercase` eyebrows over every section.** One small label style at most, with modest tracking, used where it carries information.
- **Type scale from tokens** (`text-*` mapped to your scale). No arbitrary `text-[17px]`.
- **Line length 45 to 75 characters for body text:** `max-inline-size: 28em` (Tailwind `max-w-[28em]`) gives about 65 to 70 characters in common text faces; `render-check` measures the face in use. Not `65ch` and not `max-w-prose` (65ch as well): `ch` is the width of the digit 0, wider than the average letter, and 65ch measured 86 to 93 characters per line.
- **Variable fonts self-hosted,** one `@font-face` per family with a weight range, `font-display: swap`, a fallback face tuned with `size-adjust` (site-polish, layout shift), and a preload only where the swap of the above-the-fold face still moves the layout: a preload competes with the stylesheet for the first paint. No fonts from Google's servers: they cost connections to two other hosts before text can render (lint `perf/google-fonts`).
- **`font-size-adjust: <number>` on text set in a web font,** with the web font's own aspect value (x-height ÷ em, from the font file). The fallback font then takes the same x-height and the text jumps less when the web font arrives. Do not use `from-font` for this: while the web font loads, it takes the value of the fallback font and changes nothing.
- **`text-wrap: balance` on headings, `pretty` on paragraphs** where supported. Not on `*` (it costs layout time), and no `balance` on an element with a visible background or border: the box keeps its width and shows a gap at the end.

## Layout

- **Grid when the parent owns the columns,** flex for content-sized rows that wrap. Children of a grid carry no width hacks.
- **Mobile-first:** base styles are the stacked layout; columns arrive at a breakpoint (`md:grid-cols-2`, or `@media (width >= 48rem)` in CSS). No `max-width` queries that undo a desktop layout.
- **Not every section is centered.** A page of centered hero, centered three-card row, centered CTA is the template look. Take the layout of each section from the skeleton of the direction.
- **No three equal cards as the default answer** to every content group. Choose the layout from the content (list, table, split, single statement).
- **Logical properties in plain CSS** (`margin-inline`, `padding-block`, `max-inline-size`).
- **Container queries** for components that live in different widths.

## Details

- **No `rounded-2xl` (or larger) on everything.** One radius token for the brand; inner radius smaller than outer radius on nested elements.
- **No `shadow-xl` / `shadow-2xl` on resting cards.** Elevation means something: a border or a subtle shadow at rest, more only for overlays.
- **States for every interactive element:** hover, `focus-visible` (visible ring with sufficient contrast), active, disabled, loading. `outline-none` without a replacement focus style is a defect.
- **Hit targets at least 44 by 44 px** for touch (toolkit rule; WCAG 2.5.8 asks for 24 px). Links inside a sentence are exempt. Detail: `site-accessibility`, checklist 2.5.8.
- **Images have `width`/`height` or `aspect-ratio`,** `alt`, `loading="lazy"` below the fold, and `srcset`/`sizes`.
- **The largest image of the first viewport gets `fetchpriority="high"` and no `loading="lazy"`.** At most two images per page carry `fetchpriority="high"`. Images that sit in the first viewport but start hidden (carousel slides, mega menu) get `fetchpriority="low"`. Images below the fold get `loading="lazy"` and no `fetchpriority`.
  - Lint: `perf/lazy-high-priority`; on the rendered page `render-check` reports `image-priority`.

## Motion

- **No `transition-all`.** Name the properties (`transition-colors`, `transition-[transform,opacity]`).
- **No `hover:scale-105` on cards and buttons** as the default hover. Prefer a color, border or shadow change that matches the brand's motion stance.
- **No `animate-pulse` / `animate-bounce` / `animate-ping` as decoration.** `animate-pulse` is for loading skeletons only; bounce and ping almost never belong on a marketing page.
- **Durations and curves from `site-polish` (motion.md):** 100 to 150 ms for hover and press, up to 300 ms for dialogs and drawers; ease-out for entering, never linear for UI.
- **`motion-safe:` / `motion-reduce:`** variants or a `prefers-reduced-motion` query on every animation.
- Detail: `site-polish` (motion.md).

## Verify

- **Render at real sizes:** the widths set in `site-verify` (short set while working, full set before handing over), plus 200 percent zoom.
- **Contrast checked by computation** for every text and surface pair used.
- **Console clean, no 404s,** fonts loaded for every weight used (`document.fonts.check`).
- **Purge check (Tailwind):** the production build contains only classes you use; no dynamically concatenated class names that the scanner cannot see.
- **Run `slop-lint` (in the `site-audit` skill)** on the HTML and CSS before calling the work done.
- Detail: `site-verify`.

## What lint checks, and what it does not

`slop-lint` (in the `site-audit` skill) reports these; the Tailwind rules need `--adapter tailwind`:

- a gradient with purple, violet, fuchsia or indigo stops (`tailwind/purple-gradient`); `bg-clip-text` over a gradient (`design/gradient-text`)
- `rounded-2xl` or `rounded-3xl` more than five times in a file (`tailwind/rounded-overuse`); `shadow-2xl` (`tailwind/shadow-2xl`)
- `animate-pulse`, `animate-bounce`, `animate-ping` (`design/infinite-animation`)
- `transition-all` and `transition: all` (`css/transition-all`); `hover:scale-*` (`design/hover-scale`); in CSS, a `:hover` rule that moves an element outside `@media (hover: hover)` (`css/hover-move-ungated`)
- a pixel value in a utility, such as `mt-[13px]` or `text-[17px]` (`tailwind/arbitrary-value`)
- `font-extrabold` and `font-black` (`design/heavy-weight`); `uppercase` with `tracking-wide`, `-wider` or `-widest` (`tailwind/uppercase-tracking`)
- `outline-none` and `focus:outline-none` without a focus style (`a11y/outline-none`); `<img>` without `alt` (`a11y/img-alt`)
- fonts from `fonts.googleapis.com` and `fonts.gstatic.com` (`perf/google-fonts`); `loading="lazy"` with `fetchpriority="high"` (`perf/lazy-high-priority`)
- `100vh` and `h-screen` (`css/viewport-height`); `data-aos`, `whileInView`, `wow` three times or more (`design/scroll-reveal`); a `clamp()` font size with a maximum above 2.5 times the minimum (`css/fluid-type-range`)
- `Lorem ipsum`, `John Doe`, `Acme` (`copy/placeholder-content`)

Not checked by lint. Look for these by hand:

- a gradient in other hues, `rounded-full` on cards, `shadow-xl` on a resting element, `hover:-translate-y-*`
- a color written into a utility (`bg-[#ff00aa]`), hex literals in component CSS outside the token file, `@media (max-width`
- glass panels: `backdrop-blur` with `bg-white/<n>`
- the icon tile: `rounded-xl bg-<color>-100 p-3` around an `svg`
- more than about 12 utilities on one element
- `text-white/<n>` and `text-gray-400` on a light surface; `render-check` measures the contrast that results
- `<img>` without `width` and `height` (`render-check --layout-shift` shows the jump); `<div onclick>` where a `button` belongs
- placeholder lines such as `Feature one` and `Your headline here`; fonts and scripts from other CDNs
