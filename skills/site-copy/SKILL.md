---
name: site-copy
description: "Write or rewrite copy in the brand's voice without AI tells, in German or English, from the facts of the brand profile only. Use whenever text is written or changed, or when copy sounds generic, hyped or machine-written."
license: CC-BY-4.0
---

<!-- last-reviewed: 2026-11-08 -->
# Copy and tone

Composes with: `site-brand` (voice, facts, banned words), `site-audit` (lint with `--lang` and `--brand`). Language files: [de.md](de.md), [en.md](en.md). Any other language: this file plus the brand profile's banned words; lint with its code (`--lang fr`), the word lists stay off. A native speaker reads the copy before it ships.

Copy comes from the brand profile's voice section. This file covers how to apply a voice and what reads as generated in any language. Language specifics: the language file in the `site-copy` skill.

## Start

1. Read `website-builder/setup.md` (in the project root; for a builder site in its local working folder): mode, stack, language, the address of the site, and under "Steps" the first open box, which is the next step. What it lists as out of scope is not worked on; a check that depends on it is reported as open. No setup file: go on if the request is one clear task; if the scope is open, ask the user to start `site-wizard`.
2. Read `website-builder/brand.md`, unless the setup says `brand: none`. If it names a `source_of_truth`, run `site-brand` mode C first. No profile: ask whether to create one with `site-brand`; never invent brand values.
3. Read the direction of the piece when it exists: `website-builder/direction/<page>.md`. It is confirmed when `confirmed_by` names a person.
4. Before reading or changing the site, its markup or its CSS, load the stack skill for what the setup names: `site-acss`, `site-etch`, `site-bricks`.
5. When the step is done, tick its box in `setup.md`, tell the user which step comes next and start it when the user says so. A step that cannot be finished stays open, with a line under it that says what is missing. A skill that only helps inside another step ticks nothing.

## Before writing

1. Read the profile's voice, approved lines, banned words, banned phrases, claims to avoid and the facts table.
2. Read text the brand or the user wrote themselves (approved pages, their messages). Match vocabulary, sentence length and directness, not their typos.
3. For a page that should rank, take the main search term from `website-builder/structure.md`. If it is missing or marked `(assumed)`, run `site-seo` step 1 first or say that the headline rests on an assumption. Do not write a title or H1 before that.
4. Collect the facts you will use. Every number, name and claim traces to the facts table or to the user. If something is missing, ask or leave a visible placeholder like `[FACT: number of locations]`. Never fill it in.

## Prohibitions

- Do not invent numbers, customers, quotes, reviews, response times or guarantees.
- Do not use banned words, banned phrases or anything in `claims_never`.
- Do not use hype words, exclamation marks, greeting headlines or rhetorical questions in body copy.
- Do not write headlines a competitor could use unchanged.
- Do not repeat on screen what the design already says (subtitle restating the title, description paraphrasing the button).
- Do not use placeholder names (John Doe, Max Mustermann, Acme) in anything a person sees.
- Do not use more than one emoji in a social post; none in headings, buttons or as word replacements.

## Register for B2B

Business buyers want to avoid a wrong decision more than they want to be excited. Show reliability and lower risk: who does the work, what happens when something breaks, what it costs per month, which customers already use it. Named people and checkable facts carry trust; adjectives don't. Calls to action stay quiet: most readers are not buying today, and the piece should be remembered when they are.

For value propositions, check claims against a structured list of value (functional, ease of doing business, individual, inspirational) instead of adding adjectives. If a claim has no fact behind it, cut it.

## Making it specific

- Use the brand's nouns: its products, places, numbers, people.
- Replace an adjective with the fact that earned it: "fast" → the time; "local" → the town; "experienced" → the years, if the profile lists them.
- One idea per sentence, full sentences. Avoid staccato fragments for rhythm.
- A contrast ("not X but Y") only when the contrast itself is the information.

## Dashboards and UI text

- Labels are nouns, no periods. Buttons are verbs for the action.
- Empty states say what to do next. Errors say what happened and keep what the user typed.
- Numbers carry their unit and comparison. Show the consequence ("3 contracts end in 14 days") rather than the raw value when the reader has to act.

## Social posts and carousels

- The first line carries the whole message; most readers stop there.
- Match the reader's phase: explain when they are discovering, show proof when they compare, give the date and place when they are ready.
- Relationship and real work (a customer project, a team member's observation) over pure product posts.
- Functional products get useful content: a checklist, a number, a fix. Not entertainment for its own sake.
- Links go where the platform rewards them (for LinkedIn usually the first comment), with one sentence on why to click.

## Where it goes

- A page that exists as files: write the copy into those files.
- A page on a builder site, or a page that is not built yet: save the copy as `website-builder/copy/<page>.md`, one heading per section. Whoever builds the page takes it from there.

Lint the file the copy is in.

## Check

- Lint with `--lang` and `--brand` clean.
- Every number and name ticked against the facts table.
- Read the headline with a competitor's name in it. If it still works, rewrite.
