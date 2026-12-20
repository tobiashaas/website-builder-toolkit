---
name: site-direction
description: "Write the design direction and skeleton for a page, screen or campaign and get it confirmed before anything is styled. Use at the start of a design or redesign, after an audit with many tells, when the user wants options, or when the user names sites whose look they like."
license: CC-BY-4.0
---

<!-- last-reviewed: 2026-12-20 -->
# Direction

Composes with: `site-brand` (the profile it reads), `site-audit` (findings it responds to), `site-design` (runs after it).

The direction is written before anything is styled and confirmed by a human. Research on coding agents found that a human-set direction with the agent evaluating beats an agent-invented direction, and that structure given up front cuts failures sharply (see `docs/EVIDENCE.md` in the toolkit's repository). Treat that as the reason this step is not optional.

## Start

1. Read `website-builder/setup.md` (in the project root; for a builder site in its local working folder): mode, stack, language, the address of the site, and under "Steps" the first open box, which is the next step. What it lists as out of scope is not worked on; a check that depends on it is reported as open. No setup file: go on if the request is one clear task; if the scope is open, ask the user to start `site-wizard`.
2. Read `website-builder/brand.md`, unless the setup says `brand: none`. If it names a `source_of_truth`, run `site-brand` mode C first. No profile: ask whether to create one with `site-brand`; never invent brand values.
3. Read the direction of the piece when it exists: `website-builder/direction/<page>.md`. It is confirmed when `confirmed_by` names a person.
4. Before reading or changing the site, its markup or its CSS, load the stack skill for what the setup names: `site-acss`, `site-etch`, `site-bricks`.
5. When the step is done, tick its box in `setup.md`, tell the user which step comes next and start it when the user says so. A step that cannot be finished stays open, with a line under it that says what is missing. A skill that only helps inside another step ticks nothing.

If `website-builder/structure.md` exists, take the page's job, audience, type and main search term from it; do not redefine them here.

## Five lines

Derive each from the brand profile and the job of this piece, never from what is trending.

- **Offer:** what this piece is for and who reads it, in one sentence.
- **Character:** two or three concrete words, taken from the profile. Banned: modern, clean, sleek, minimal, premium, innovative. They describe every template.
- **World:** the place, material or work the brand belongs to. It sets neutrals and accent. It does not have to become a picture.
- **Moment:** the one or two places the piece gets its richness (see the moment list in `site-design`).
- **Signature:** one small detail only this brand uses. Take it from the profile if it has one; otherwise propose one and mark it as a proposal.

Then one **concept sentence** that every later choice is checked against. Two tests before keeping it:

1. **Does it survive the next state?** Walk it through empty, in use and done. A concept that only works on the first frame is a poster.
2. **Does it rule something out?** If it only justifies what you already wanted, it filters nothing.

## References

Taste is easier to show than to describe. When the brand profile sets no style position, ask the user for two to four references: sites or pages they like the look of, from anywhere (a design gallery such as Refero, a shop they buy from, a site in another trade). For each, ask for one thing they like and one they do not.

1. **Measure each one:** `render-check <reference-url> --measure-style --widths 1280 --no-out` (in `site-verify`) prints the stage the page renders on each axis of the style position (below), with the numbers. Only those lines matter here; the findings about someone else's site are not yours to fix. A gallery screenshot is measured on the live page it shows. A reference that cannot be loaded (a page behind a login, a picture) is judged by eye against the table and marked "judged".
2. **Translate the likes into stages:** "lots of room" is a density, "big headlines" a type contrast, "almost square buttons" a shape. A like that no axis holds (a kind of photo, a typeface) is a note for the five lines, to be met with the brand's own material.
3. **Propose the stages:** where the references agree on an axis, that stage is the proposal; where they differ, ask which the user means, or show both as variants.

References give stages and words for taste. Nothing is copied from them: no layout, copy, image, color, font or signature. Those come from the brand profile and the job of the piece. Write each reference into the direction under "References" (template), with what is taken and what is not.

## Style position

The five lines say what the piece is. The style position says how it looks, in stages that can be measured. Set one stage per axis and write next to it what it rules out on this piece.

| Axis | Stages | Measured as |
| --- | --- | --- |
| Density | `airy`, `regular`, `dense` | vertical padding of a standard section at 1280 px wide: 96 px or more, 56 to 95 px, 55 px or less |
| Type contrast | `flat`, `medium`, `strong` | largest font size divided by body size: up to 2, up to 3.5, above 3.5 |
| Shape | `sharp`, `soft`, `round` | corner radius of cards, buttons and inputs: 0 to 2 px, 3 to 10 px, more than 10 px. Pill buttons count as `round`; fully round avatars and dots are not part of the shape |
| Color budget | `one-accent`, `two-families`, `colorful` | hue families besides neutrals and status colors: one, two, three or more |
| Imagery | `photo`, `illustration`, `type-only` | what the first viewport shows besides text: photographs, drawn images, nothing |

Motion is not an axis here. It comes from the brand profile (`motion`).

- Do not describe the style in adjectives. Name the stage; the stage carries the numbers.
- Do not set a stage the brand cannot fill. `photo` needs real photos of the brand's work; without them choose `type-only` or `illustration`. A new business whose photos come later may build with stand-ins when the setup lists them as open ("photos: stand-ins until the shoot"); `site-verify` reports them as open until they are replaced.
- Do not invent a position when the brand profile sets one under `style`. Take it, and deviate on a piece only with a reason written into the direction.
- Do not change the position during styling. A different stage is a new direction and needs a new confirmation.
- **Check on the render:** `render-check <url> --direction website-builder/direction/<page>.md` (in `site-verify`) measures all five axes from computed values and reports what lies outside the confirmed stage (`style-position`). This is the check that counts, also where radius and type scale come from framework variables.
- **Check while writing CSS:** `slop-lint --direction website-builder/direction/<page>.md` reports literal corner radii and font sizes above the stage (`direction/shape`, `direction/type-contrast`).

With references, start from where they agree. Without them, and for variants, begin from [starting-points.md](starting-points.md), unless the brand profile already sets the position.

## Where it goes

Save the confirmed direction and skeleton as `website-builder/direction/<page>.md` (create the folder if it is missing), with the date and who confirmed it. Use [template.md](template.md); the style position goes into its front matter so the linter can read it.

## Skeleton

Together with the direction, write the skeleton: sections in order, the components each uses, the layout of each section (columns, alignment, what gets the most space), and the tokens or variables in use, each with what it is used for (`section padding: --space-4xl`, `button fill: --color-action`). The human confirms both; enter who and when in the front matter. Styling starts after that. The one exception is the rough drafts of variants.

## Variants for important pieces

For a homepage, a landing page or a campaign visual, render two or three genuinely different directions as rough drafts side by side at real size. Genuinely different means the style positions differ on at least two axes. Where the brand profile fixes the position under `style`, the variants keep it and differ in concept, moment and layout instead. For routine pieces one direction is enough.

- **A draft** is the first viewport and one more section, in the tokens of its variant. Nothing else is styled before a direction is confirmed.
- **One file per variant:** `website-builder/direction/<page>-a.md`, `<page>-b.md`, `<page>-c.md`, each with `confirmed_by` empty.
- **Drafts stay off published pages.** In a code project they are local files or a branch; on a builder site a draft page that is deleted after the choice.
- **Compare, then let the user choose.** Run `slop-lint --direction <variant file>` on each draft and `render-check <draft URL> --direction <variant file>` (in `site-verify`). Both report that the direction is not confirmed, which is expected here. A builder that serves one stylesheet for every page (Etch) puts the CSS of all drafts into each one: lint that stylesheet once, and compare the variants with `render-check` per draft URL. Do not polish the first draft through more prompting.
- **After the choice:** rename the chosen file to `<page>.md`, enter who confirmed it and when, and delete the other variant files and drafts.

## When there is no brand profile

- Mode `build` or `brand: none` in the setup: write the offer line, the style position and the skeleton. Leave character, world, moment and signature empty. The tokens are the neutral set (`plain-css.md` in `site-design`, or the framework's defaults). The user confirms as usual.
- Otherwise ask for the profile, or run the `site-brand` skill.
- If you were told to proceed anyway: write `Brand (assumed): …` on the line "Assumed" of the direction and keep everything neutral and reversible. Do not invent facts, claims, logos or colors that look like a real brand's.

## When the piece names no product

Mock or demo: assume one specific, plausible product with a particular world and write `Product (assumed): …` on the line "Assumed" of the direction so it can be overruled. Do not default to a generic software product. The assumption must fit the features being kept.

## Category-typical, not template

First impressions favour low visual complexity and layouts that look typical for their category. Distinctiveness comes from voice, real imagery and the signature, not from an unfamiliar layout in the first screen. "Typical" means the structure readers expect (navigation, a clear headline, one action); "template" means the default details (gradient hero, three equal cards, stock copy). Keep the first, remove the second.
