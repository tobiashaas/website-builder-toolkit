---
# Direction for one piece. Saved as website-builder/direction/<page>.md in the project (not in this toolkit).
# The front matter is read by slop-lint (--direction); the sections below are read by agents.
# Leave a value empty rather than guessing. Empty means "not decided".

page: ""                  # page, screen, carousel or campaign this direction is for
confirmed_by: ""          # the person who confirmed it; empty = not confirmed, do not style yet
confirmed_on: ""          # YYYY-MM-DD

style:                    # style position; an axis left empty falls back to the brand profile's style
  density: ""             # airy | regular | dense
  type_contrast: ""       # flat | medium | strong
  shape: ""               # sharp | soft | round
  color_budget: ""        # one-accent | two-families | colorful
  imagery: ""             # photo | illustration | type-only
---

# Direction: {page}

## Five lines

- **Offer:**
- **Character:**
- **World:**
- **Moment:**
- **Signature:**

Assumed: (a brand or product assumed for this piece, so that it can be overruled; empty when nothing is assumed)

## Concept

One sentence. It survives the next state and rules something out.

## References

Sites or pages the user likes the look of, each measured with `render-check <url> --measure-style --widths 1280` or judged by eye (then marked "judged"). Empty when the brand profile sets the style position.

| Reference | Measured (density, type contrast, shape, color budget, imagery) | Taken | Not taken |
| --- | --- | --- | --- |
|  |  |  |  |

## Style position

For each axis: the stage, the reason in a few words, and what it rules out on this piece. Where the piece deviates from the brand profile's style, say why.

| Axis | Stage | Reason | Rules out |
| --- | --- | --- | --- |
| Density |  |  |  |
| Type contrast |  |  |  |
| Shape |  |  |  |
| Color budget |  |  |  |
| Imagery |  |  |  |

Motion comes from the brand profile (`motion`).

## Skeleton

Sections in order, the components each uses, the layout of each section (columns, alignment, what gets the most space), and the tokens in use, each with what it is used for (`section padding: --space-4xl`, `button fill: --color-action`).

| Section | Components | Layout | Tokens |
| --- | --- | --- | --- |
|  |  |  |  |
