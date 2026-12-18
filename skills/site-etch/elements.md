<!-- last-reviewed: 2026-12-18 · tested with: Claude Code -->
# Etch elements

Which Etch element carries which content need. The rules for choosing are in `SKILL.md`, section "Native elements".

| Content need | Etch element (block type) | Notes |
|---|---|---|
| Page section | Section: `etch/element`, tag `section`, `data-etch-element="section"` | Comes with a Container. ACSS supplies padding and gutter. |
| Content width wrapper | Container: `etch/element`, tag `div`, `data-etch-element="container"` | Width and centering are built in; no `max-width` in its class. Has no gutter, so keep it inside a section. |
| Grid of cards | `etch/element` tag `ul` (or `div` for unrelated panels) with a grid class | Its own block (`.feature-list`), not `__grid`. Grid on this parent; the Loop sits inside it. |
| Card | Component instance (`etch/component`), root tag `li` or `article` | Root via Dynamic Element (`etch/dynamic-element`, `<etch:element tag={props.tag}>`) when used inside and outside lists. |
| Heading | Heading: `etch/element` tag `h1`–`h6` (default `h2`) | Text in an `etch/text` child. Level by outline. |
| Paragraph | Text: `etch/element` tag `p` with an `etch/text` child | One paragraph per element. Never several paragraphs in one Text. |
| Rich text | HTML element: `etch/raw-html` (`<etch:html />`) bound to the field | Only for HTML from the database or a prop. Post content in templates: `{@post-content}` (`etch/post-content`). Static copy is built from Heading and Text. |
| List | `etch/element` tag `ul`/`ol` with List Item (`li`) children | Add `role="list"` when list styles are removed. |
| Image | Dynamic Image: `etch/dynamic-image` (`<etch:img mediaId=… />`) | Alt, `srcset`, `sizes` from the media library. Plain Image (`etch/element` tag `img`) only for non-library sources. |
| Figure with caption | `etch/element` tag `figure` > Dynamic Image + Text with tag `figcaption` | No dedicated element; never a caption in a bare `div`. |
| Video | iFrame (`etch/element` tag `iframe`) for embeds; tag `video` for self-hosted | iFrame defaults to full width, 16:9. Set `title`. The docs page is thin; check it for updates. |
| Icon | SVG: `etch/svg` (`<etch:svg />`) | `stripColors` for monochrome icons so they take `currentColor`; never on multi-color logos. No icon fonts. |
| Button / CTA | Anchor (tag `a`) to navigate; Text or Div with tag `button` to act | ACSS `btn--*`, not own button classes. |
| Text link | Anchor inside a Text element | Real `href`. |
| Navigation | Basic Nav / Advanced Nav native component; else tag `nav` > `ul` > `li` > Anchor | Native nav reads its items from a loop in the Loop Manager; edit the loop, not the markup. |
| Accordion / FAQ | Accordion native component (pattern) | Answers go in a slot. Prefer it over a hand-rolled `details` stack. |
| Tabs | None yet (marked planned in the docs) | Check docs and patterns first; otherwise a component with real `button` tabs and ARIA roles. |
| Slider | Carousel, Logo Carousel or Scroll Snap native component | Slides from a Loop when the content repeats. |
| Form | The form plugin's block (passed through untouched) or its shortcode in an `etch/text` node | No native form element. A hand-written `form` needs labels, a backend and spam protection. |
| Posts / CPT items | Loop: `etch/loop` (`{#loop name as item}`) | Ghost element, no DOM. Query in the Loop Manager (WP Query, terms, users, JSON); templates use the main query. |
| Conditional content | Condition: `etch/condition` (`{#if …}`) | Ghost element. No else branch and no inline fallbacks: write the negated condition as a second block. Not for defensive checks. |
| Reusable pattern | Component: `etch/component`; slots `{@slot name}` (`etch/slot-placeholder`, filled by `etch/slot-content`) | Content as props; variants as a select prop on a `data-*` attribute, not class names built from props. |

**Before writing, look it up.** When an element, attribute or block type is not in this table, or the skills in the tab (`etch.skills.list()`) say otherwise, the skills in the tab win: they match the connected Etch version. Without them, read the Etch docs page, or check Kevin Geary's markup reference (<https://github.com/kevingeary/gearyco-agentic-toolkit-for-etch>), instead of guessing:

- Elements, all under `https://docs.etchwp.com/elements/`: `overview`, `section`, `container`, `div`, `text`, `heading`, `anchor`, `image`, `dynamic-image`, `svg`, `iframe`, `html`, `element` (Dynamic Element)
- Loops and conditions: <https://docs.etchwp.com/elements/loop>, <https://docs.etchwp.com/loops/basic-loops>, <https://docs.etchwp.com/elements/condition>, <https://docs.etchwp.com/conditional-logic/intro-to-conditional-logic>
- Components: <https://docs.etchwp.com/components/intro-components>, <https://docs.etchwp.com/components/slots>, native components <https://docs.etchwp.com/components-native/overview>, patterns <https://patterns.etchwp.com/>
- Third-party blocks (forms): <https://docs.etchwp.com/gutenberg/passthrough>; section defaults without ACSS: <https://docs.etchwp.com/how-to/basics/how-to-set-global-section-styles>
- ACSS on sections and containers: <https://docs.automaticcss.com/spacing/section-spacing>, <https://docs.automaticcss.com/spacing/automatic-spacing>, <https://docs.automaticcss.com/dimension/content-width>
