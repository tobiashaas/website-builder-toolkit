# Glossary

Terms the toolkit's skills share. Use them as defined; flag a new meaning instead of stretching an old one.

**Data folder**
`website-builder/` in the project (or in a local working folder for builder sites): setup, brand profile, structure, directions, copy, audits, handoffs, reports, screenshots. The tree is in `site-wizard`.

**Source of truth**
Where a brand's binding rules live when that is not `brand.md` itself (a wiki, an Obsidian vault, a design system). The profile then is a generated copy that `site-brand` checks against the source before use.

**Setup file**
The project's `website-builder/setup.md`, written by `site-wizard`: mode, brand, stack, language, pieces in this run, what is out of scope, and under "Steps" the skills of the mode in order. Every skill reads it first, ticks its step when done and names the next.

**Mode**
What a run covers: full website, structure or relaunch, SEO, design only, copy only, build only (no branding, no copy), anti-slop check, or design tool first. The skills of each mode are listed in `site-wizard`.

**Placeholder**
A marked stand-in for content that is missing, never invented content that looks final. Three forms: `[TEXT: headline about …]` for copy that is out of scope or not written yet, `[FACT: number of locations]` for a fact nobody has confirmed, `[ALT: what the image shows]` for an alt text nobody can write without seeing the image. Lint reports each one that is still open (`copy/marked-placeholder`).

**Brand profile**
The project's `website-builder/brand.md`, created with `site-brand` from the template. The single source of truth for colors, type, shape, imagery, motion stance, voice, banned words, facts and claims never to make.
_Avoid_: style guide (an input to the profile, not the profile), brand book

**Learned rule**
A rule in the profile's section "Learned rules" that came from a correction by the user, written by `site-brand` mode D after approval, with its reason, the date and the user's words.

**Tell**
A sign that a piece was generated or not designed: a purple gradient, an emoji icon, a hype word, a three-card grid. Listed with its fix in `slop-signs.md` (site-audit).
_Avoid_: slop (fine in conversation, not as a finding label)

**Page type**
What a page is for, chosen by the reader's intent: offer, product, guide, glossary, case study, location, help, news, landing page. One type, one job, one main search term per page.

**Pillar, cluster, leading page**
Pillar: top topic with a real hub page. Cluster: a group of at least three pages inside a pillar, led by one leading page. Navigation, breadcrumbs and sibling links follow from these levels.

**Direction**
Five lines (offer, character, world, moment, signature) plus one concept sentence, written by `site-direction` and confirmed by a person before styling starts. Confirmed means: `confirmed_by` in its front matter names that person.

**Style position**
Where a piece sits on five measurable axes: density, type contrast, shape, color budget, imagery. One stage per axis, set in the direction (or site-wide in the brand profile) and checked by lint and on the render.
_Avoid_: style, look, theme (they name a feeling, not a measurable stage)

**Starting point**
A named style position that variants begin from, chosen by the material the brand has, not by its industry. Never the result: at least one axis moves for the brand.

**Reference**
A site or page the user likes the look of, measured with `render-check --measure-style` (or judged by eye) to turn taste into stages of the style position. It gives stages and words, nothing else: no layout, copy, image, color, font or signature is copied from it.

**Concept**
The one sentence in the direction every later choice is checked against. It must survive the next state and rule something out.

**World**
The place, material or work a brand belongs to. Neutrals and accent are derived from it. It does not have to appear as a picture.

**Skeleton**
The sections of a piece in order, each with its components, its layout and the tokens in use, written with the direction and confirmed with it.

**Pass**
One step of `site-design` (spacing, color, icons, copy, type, layout, details, moment, motion), finished across the whole piece and checked before the next.

**Moment**
The one place a piece spends its richness, so it isn't a template. Behaviour, real content, proportion, type or an object from the world.

**Signature**
One small detail only this brand uses, consistently. Optional, and exempt from subtraction.

**Stack skill**
`site-acss`, `site-etch`, `site-bricks`: map the passes to one framework or builder. Loaded only when the project uses it.

**Fresh reviewer**
A person, or an agent with no context and only the render and the score table, who gives the score. The author never scores their own work.

**Render**
The piece as people will see it, at the size they will see it: the frontend, an exported frame, a social preview. Not the code, not the builder canvas.

## Relationships

- A **brand profile** feeds every **direction**.
- A **direction** contains one **concept** and one **style position**, and points at one **moment** and optionally a **signature**.
- **Passes** run after the **direction** is confirmed; each ends with a check on the **render**.
- **Tells** are found by `site-audit` and fixed in **passes**.
