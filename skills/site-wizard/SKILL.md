---
name: site-wizard
description: "Start here. Set up a project for the Website Builder Toolkit: what the user wants, what exists, the open questions, then website-builder/setup.md and the first skill. Use when the user says wizard, start or setup, or doesn't know which skill to use."
license: CC-BY-4.0
disable-model-invocation: true
---

<!-- last-reviewed: 2026-12-19 -->
# Site wizard

Sets the scope before any work starts, so each skill knows what is in and what is out. It explores, asks, writes one small config file, and hands over. It does not design or write copy itself.

Every skill can also be started on its own (for example `site-copy` for text only, `site-audit` for an anti-slop check). The wizard is for when the scope isn't clear yet or several skills are needed.

## 1. Explore first

Look before asking. Report what you found in a few lines:

- `website-builder/setup.md` already present? Then show it and ask only what changed.
- `website-builder/brand.md` (or a brand guide, style sheet, approved texts) present?
- Stack: Automatic.css loaded (stylesheet, plugin, `automatic.css` in uploads; in a connected Etch Studio tab, an `acss` skill in the tab's skill list: ACSS is a project switch there, and turning it on is the user's decision)? Etch or Bricks in use (plugins, connector config, theme)? Tailwind or plain CSS?
- Language of existing content.
- Design files mentioned or linked (Figma, Paper, Pencil)?
- Existing site? Look at its home page and its navigation. The full inventory (`site-structure`) comes later, once the data folder exists.

## 2. Ask, one section at a time

Lead each section with the recommended answer so the user can accept it with a word. Skip a section when exploration already settled it.

**A. What do you want to do?**

| Mode | What runs | Brand needed |
| --- | --- | --- |
| **Full website** | `site-brand` → `site-structure` with `site-seo` step 1 (search data per page) → per page: `site-direction` → `site-design` with `site-copy` → `site-polish` → `site-seo` steps 2 to 6 and its check → `site-verify` | yes |
| **Design only** | `site-direction` → `site-design` without pass 4 → `site-polish` → `site-verify`; copy stays as it is | yes, or none |
| **Copy only** | `site-seo` step 1 for pages that should rank → `site-copy` → lint from `site-audit` → `site-verify` (lint and content checks) | voice and facts |
| **Build only** (no branding, no copy) | `site-direction` (offer, style position and skeleton) → `site-design` with neutral tokens, passes 1–3 and 5–9, a marked placeholder for every text → `site-verify` without the content checks and the score | no |
| **Anti-slop check** | `site-audit`; then optionally `site-direction` → `site-design` → `site-verify` | helpful, not required |
| **Structure or relaunch** | `site-structure` (inventory, page types, sitemap, navigation, redirects) with `site-seo` step 1; a page that is also built in this run then takes the steps of Full website from `site-direction` on | helpful; needed for pages that are built |
| **SEO** | `site-seo` (search data, titles and descriptions with `site-copy`, structured data, local, indexing), with the inventory from `site-structure` | voice and facts |
| **Design tool first** | `site-brand` → `site-direction` → frames with `site-handoff` (it runs `site-design` and `site-audit` on the frames) → build with the project's build tooling → compare build and frames (`site-handoff`) → `site-polish` → `site-verify` | yes |

In `site-design`, a new piece is built from the confirmed skeleton first; then the passes run. Where a flow runs `site-verify` on a page, run `site-accessibility` with it before handing over.

**B. Brand.** Use the existing `website-builder/brand.md` / import existing guidelines with `site-brand` / interview with `site-brand` / none. Recommend import when material exists and interview when nothing exists. None is for build only, and for design only when no brand is to be applied: the skills then use neutral tokens.

**C. Stack.** CSS framework: Automatic.css / Tailwind / plain CSS / none (no CSS is written in this run). Builder: Etch / Bricks / other / none. Load `site-acss`, `site-etch`, `site-bricks` only for what is in use. Ask for the build tooling the project already uses (for Etch, for example, the Etch connector with the skills in its tab, or Kevin Geary's toolkit); this toolkit doesn't write into builders by itself.

**D. Language** of the copy: German, English, other.

**E. Pages or pieces** in this run, in order. Recommend one page or one section per session.

**F. Where the project data lives.** All files from this toolkit go into one folder named `website-builder/`, so their origin is clear and they don't collide with the project's own folders. Recommend:
- a code project (static site, app, theme): `website-builder/` in the repository root;
- a site edited through a builder (Etch, Bricks, Etch Studio) that has no local repository: a local working folder per site, for example `<workspace>/projects/<site>/website-builder/`, because the site itself has no local repository. Sessions for that site start in `<workspace>/projects/<site>/`, so that every skill and script finds `website-builder/`.

Note the address the pages are served at, and whether that is the live site, a staging copy or a local server. The checks run against it. Where the address asks for a login (HTTP Basic auth), note that it does and never the login: the user gives it for the run, as `https://user:password@host/`, and the scripts keep it out of their reports.

**G. Out of scope** for this run (for example SEO texts, legal pages, images). Recorded so no skill drifts into it.

## 3. Write `website-builder/setup.md`

Create the data folder if it doesn't exist:

```
website-builder/
  setup.md                        mode, brand, stack, language, scope, steps
  brand.md                        brand profile (site-brand)
  structure.md                    pages, page types, navigation, main search terms (site-structure, site-seo)
  structure/inventory-<date>/     crawl of the existing site (site-structure)
  styleguide.md                   dashboard values of an Automatic.css project (site-styleguide)
  direction/<page>.md             confirmed direction and skeleton (site-direction)
  copy/<page>.md                  copy that is not written straight into the project's files (site-copy)
  audits/<date>-<page>.md         anti-slop findings (site-audit)
  handoff/<page>.md               design tool to code (site-handoff)
  reports/<date>-<page>.md        verification report (site-verify), <date>-<page>-a11y.md (site-accessibility)
  reports/<date>-<slug>-render/   report and screenshots of render-check
  reports/<date>-<slug>-seo/      report of seo-check for one page; <date>-seo/ for several
  screenshots/<date>-<page>/      other evidence at real size; keep out of git
```

Nothing in `structure/`, `audits/` and `reports/` is replaced. A second file or folder with the same name gets `-02` behind it, a third `-03`: the state before a fix stays next to the state after it. The scripts name their folders this way themselves.

`setup.md`:

```markdown
---
mode: full | structure | design | copy | build | audit | seo | design-tool
brand: brand.md | none
framework: acss | tailwind | plain | none
builder: etch | bricks | other | none
design_tool: figma | paper | pencil | none
language: de | en | other language code (fr, es, …)
---

# Website Builder setup

- Data folder: …
- Site address: … (live | staging | local)
- Pieces in this run: …
- Out of scope: …
- Build tooling: …
- Decided on: YYYY-MM-DD, by: …

## Steps

The first open box is the next step. Tick a box when its step is done. A step that cannot be finished stays open: write under it what is missing and who has to act.

- [ ] site-brand
- [ ] site-structure, with site-seo step 1

### home

- [ ] site-direction
- [ ] site-design with site-copy
- [ ] site-polish
- [ ] site-seo steps 2 to 6 and its check
- [ ] site-verify with site-accessibility

### services

- [ ] site-direction
- [ ] …
```

- **Steps** is the row of the chosen mode from section A (the example is Full website): first the steps that run once, then one block per piece from section E with the steps that run per piece. A site of more than one page gets the once-step `- [ ] shared parts (site template, header, footer, data sources): site-direction and site-design` after site-structure; without it, the first page's direction decides them unseen. The working agent has only this file, not this skill: write every step out for every piece, leave none implied, and keep the sentence above the list.
- `framework: plain` means own CSS with tokens (`plain-css.md` in `site-design`); `none` means no CSS is written in this run.

Every skill reads this file first, ticks its step when it is done and names the next one.

With `brand: none` the skills use the neutral tokens (`plain-css.md` in `site-design`, or the framework's defaults) and never invent brand values. Text that is out of scope and does not exist yet (mode `build`) becomes a marked placeholder like `[TEXT: headline about …]`. Copy that exists stays as it is (mode `design`).

## 4. Hand over

Name the first skill and start it, with the first piece from section E. From here on the steps in `setup.md` lead: each skill ticks its step, says what comes next and waits for the user to continue. At the end of a session in which the user corrected design or copy, offer once: `site-brand` mode D turns the corrections into rules of the profile.

A new session does not know that the setup exists. Offer once to add this line to the rule file of the project or of the working folder (`AGENTS.md`, or `CLAUDE.md` for Claude Code), and add it only when the user says yes:

```
For website work, read website-builder/setup.md first and go on at the first open step under "Steps".
```

## Prohibitions

- Do not ask what you can find out yourself.
- Do not ask all sections at once; one section, one answer.
- Do not start designing or writing inside the wizard.
- Do not overwrite an existing `website-builder/setup.md` or `website-builder/brand.md` without showing the change first.
