# Credits and sources

## Adapted material

- **unslop** by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), [github.com/heydamir/unslop](https://github.com/heydamir/unslop), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The tell list in `site-audit` (slop-signs.md) and parts of the passes are adapted from it, via the merged version in [charles-unslop](https://github.com/LemonFace0309/charles-skills) by Charles Liu. Changes: rewritten for builder- and framework-agnostic use, site-brand driven, German tells added, checks moved into `slop-lint` (in the `site-audit` skill).

## Ideas, not copied

These works shaped the approach. No text or code from them is included; where they are relevant, the docs link to them.

- [charles-skills](https://github.com/LemonFace0309/charles-skills) by Charles Liu: charles-polish and charles-unreasonable-craft, which build on Emil Kowalski's design engineering material and Josh Puckett's Interface Craft.
- [emilkowalski/skills](https://github.com/emilkowalski/skills) by Emil Kowalski (MIT): measuring layout shift on a slow, cold load (`fix-layout-shift`), worst-case content (`break-ui`), phone details (`mobile-native`), what to remove together with an animation (`remove-animations`), and turning the user's corrections into rules (`learn-taste`).
- [Gearyco Agentic Toolkit for Etch](https://github.com/kevingeary/gearyco-agentic-toolkit-for-etch) by Kevin Geary: the shape of a tool-agnostic `AGENTS.md` with context modules.
- [mattpocock/skills](https://github.com/mattpocock/skills) by Matt Pocock (MIT): the structure of small composable skills, a router skill, a shared glossary, a scope file, interviews in rounds with a recommended answer, plugin packaging, and from the writing guide `writing-for-agents`: short descriptions with one trigger per case, and reference material in sibling files behind a pointer.
- [Bricks Builder](https://bricksbuilder.io) agent skills and documentation.
- [Automatic.css](https://automaticcss.com) documentation.

## Research

The evidence behind the rules is listed in `docs/EVIDENCE.md`. Most sources are preprints; the file marks the strength of each.

## Licenses in this repository

- Documentation and skill files: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Keep the attribution above in copies and adaptations.
- Scripts in `scripts/`: MIT, see the header of each file.
