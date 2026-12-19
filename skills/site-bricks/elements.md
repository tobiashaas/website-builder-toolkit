<!-- last-reviewed: 2026-12-18 · tested with: Claude Code -->
# Bricks elements

Which Bricks element carries which content need. The rules for choosing are in `SKILL.md`, section "Native elements".

| Content need | Bricks element (`name`) | Notes |
|---|---|---|
| Page section | Section (`section`) | Root level only. ACSS or the theme style supplies padding. |
| Content width wrapper | Container (`container`) | Theme-style width (ACSS: `--content-width`). At root or inside a section; nest Blocks, not Containers, inside it. |
| Grid of cards | Block (`block`) or Div (`div`) with tag `ul`, grid on its class | The grid parent never loops; the looped card sits inside it. |
| Card | Block (`block`), tag `li` or `article`; usually a component instance | Block is a flex column with `align-items: flex-start`; stretch children on the class if needed. |
| Heading | Heading (`heading`), tag `h1`–`h6` | Level by outline. |
| Paragraph | Basic Text (`text-basic`), tag `p` | Default tag is `div`; set `p`. |
| Rich text | Rich Text (`text`) | WYSIWYG for mixed headings, lists, inline links, and editor fields from dynamic data. |
| List | Rich Text list, or Div/Block tag `ul` with Div children tag `li` | The List element (`list`) is a styled repeater (title, meta, description), not a general `ul`. |
| Image | Image (`image`) | Alt text, `srcset`, lazy loading. Never a `_background` image for content. |
| Figure with caption | Image (`image`), tag `figure`, caption type set | Default tag is already `figure`; Bricks keeps it when a caption exists. |
| Video | Video (`video`) | YouTube, Vimeo, media library or file. Set the iframe title. The element has a privacy-enhanced mode for YouTube; whether it is used is the site owner's decision. |
| Icon | Icon (`icon`) or SVG (`svg`) | Prefer SVG sources over icon fonts; color via `currentColor`. |
| Button / CTA | Button (`button`) | Tag `a` with a link, `button` for actions. |
| Text link | Text link (`text-link`); inline links inside Basic or Rich Text | Not a Button styled as text. |
| Navigation | Nav (Nestable) (`nav-nested`); Nav Menu (`nav-menu`) for a WordPress menu | Mobile toggle is configured on the parent; Dropdown (`dropdown`) for submenus. |
| Accordion / FAQ | Accordion (Nestable) (`accordion-nested`) | Bricks handles `aria-expanded` and keys; do not add duplicate JS. |
| Tabs | Tabs (Nestable) (`tabs-nested`) | Tab buttons and panels match by order. |
| Slider | Slider (Nestable) (`slider-nested`) | Loop the slider itself to make one slide per item. |
| Form | Form (`form`) | Fields, actions and anti-spam per the Academy page. Test the email action where mail is really sent, and ask the user first: a test sends mail and can create an entry. |
| Posts / CPT items | "Use Query Loop" on `container`, `section`, `block` or `div` (also accordion, slider, tabs) | The looped element is the repeating cell; grid or flex goes on its non-looping parent. |
| Conditional content | Element conditions (`_conditions`) on any element | Hidden elements are not rendered. OR groups, AND items; verify on the frontend. |
| Reusable pattern | Component (instance `{ "cid": … }`) with properties; Slot (`slot`) for free content | Properties must be connected to controls; variants as a global-class property. |

**Before writing, look it up.** When an element or setting is not in this table, fetch the Academy page or the element schema instead of guessing:

- Overview and layout: <https://academy.bricksbuilder.io/builder/elements/>, <https://academy.bricksbuilder.io/builder/styling/layout/>; layout elements under `https://academy.bricksbuilder.io/builder/elements/layout/`: `section/`, `container/`, `block/`, `div/`
- Basic elements under `https://academy.bricksbuilder.io/builder/elements/basic/`: `heading/`, `text-basic/`, `text/`, `text-link/`, `button/`, `image/`, `video/`, `icon/`; SVG: <https://academy.bricksbuilder.io/builder/elements/media/svg/>
- Nestable widgets under `https://academy.bricksbuilder.io/builder/elements/general/`: `nav-nested/`, `accordion-nested/`, `tabs-nested/`, `offcanvas/`; slider: <https://academy.bricksbuilder.io/builder/elements/media/slider-nested/>
- Forms and code: <https://academy.bricksbuilder.io/builder/elements/general/form/>, <https://academy.bricksbuilder.io/builder/elements/general/code/>
- Loops, conditions, components: <https://academy.bricksbuilder.io/builder/dynamic-content/query-loop/>, <https://academy.bricksbuilder.io/builder/features/element-conditions/>, <https://academy.bricksbuilder.io/builder/features/components/>, <https://academy.bricksbuilder.io/builder/elements/general/slot/>
- ACSS on sections and containers: <https://docs.automaticcss.com/spacing/section-spacing>, <https://docs.automaticcss.com/dimension/content-width>
