---
name: site-etch
description: "Toolkit rules for sites built with Etch (Etch for WordPress or Etch Studio): Etch's own skills first, brand values in one place, not overwriting the user's edits, checking the served page. Use whenever an agent reads or writes an Etch site."
license: CC-BY-4.0
---

<!-- last-reviewed: 2026-12-20 -->
# Etch

**Use this if** the site is built with Etch: Etch for WordPress or Etch Studio. Both are scripted through the same `etch.*` API from a connected tab.

**Etch's own skills win.** This file does not say how to build. In the connected tab, run `etch.skills.list()` and read every skill it returns with `etch.skills.get(name)` before the first write; references load with `etch.skills.getReference(name, file)`. They say which of the two products the tab is, which parts of the API it backs, how pages, classes, components and templates are written, where CSS goes and when to save. They match the connected version and win over every other source, this file included. Without `etch.skills`: the Etch docs (<https://docs.etchwp.com/>) and Kevin Geary's Agentic Toolkit for Etch (<https://github.com/kevingeary/gearyco-agentic-toolkit-for-etch>).

What follows is what the toolkit asks on top. Most Etch sites run Automatic.css; read `site-acss` alongside this file when they do. Read `website-builder/setup.md` and the brand profile first, as every skill of the toolkit does; the work itself follows the skill for the task (`site-design`, `site-copy`, `site-verify`).

## The tab

- **The tab comes from the project's build tooling**, named under "Build tooling" in `setup.md`. That is the Etch connector, where the user connects an open builder tab (`etch-connector --help` says how, `etch-connector tabs` lists what is connected), or a hosted connection that opens a builder of its own and brings its own guide.
- **No connected tab: say so and ask the user to connect one.** Do not write another way: no WordPress core route (`wp/v2/pages`, `wp/v2/templates`), no post meta, no database, no edit in the DOM of the canvas. A template made through a core route is a foreign document to Etch.
- **What the tab's skills name no way for is handed over, not worked around.** Titles, descriptions, Open Graph and JSON-LD: the skills say where they are written on this site (where the site has routes, on the route). Where they name no way, keep the texts in `website-builder/copy/<page>.md`, put the JSON-LD into the report, and say that a person has to enter them.

## Brand values and styles

- **Brand values are set once.** Colors, fonts, scale and radius come from the brand profile (`website-builder/brand.md`). With ACSS they are ACSS settings: the tab's `acss` skill says how they are changed, `acss-dashboard.md` in `site-styleguide` covers a site without it. Ask the user first; a setting reaches every page. Without ACSS they are the project's global variables, in one place. Never literals in a component class.
- **No reset and no base element rules of your own.** Etch ships a reset, and ACSS owns the base styles.
- **Write only the difference.** Etch gives sections and containers their layout (a centered flex column, the content width on the container); ACSS adds section padding, the gutter and the type scale. A class that restates any of it changes nothing. After the work, `render-check <url> --css-effect` (`site-verify`) lists the declarations without effect.
- **CSS that moves into class records keeps its order.** Etch Studio publishes the class records in the order they were created (seen on 2026-12-20), and of two rules with the same specificity the later one wins. Create a modifier's record after the record of its block. A port that creates each record where its class first appears in the old stylesheet breaks this when a shared rule near the top names a modifier, a focus rule for example. To move a record to the end, delete it and create it again; the delete takes its class off every block, so put the class back afterwards, and ask before deleting. Then compare the published page with the old one: `render-check <new-url> --compare <old-url>` (`site-verify`).
- **Reuse before creating.** Search the existing styles for a class with the same role before adding one. Classes are shared by every page, so a near-duplicate made on one page shows up everywhere.
- **One place registers the fonts.** The tab's skills say which it is on this site. A second source (the WordPress font library, `theme.json`) ends in doubled faces and 404s.
- **Assets are self-hosted:** fonts, scripts, styles. No third-party CDN on a production site.

## Markup

The tab's skills list the elements and say how they are written. The toolkit asks this of the result:

- **The element that carries the job.** A heading is a heading, a link a link, an image from the library the image element with its `alt` and `sizes`. A plain `div` only groups, and has a class with a reason.
- **The semantic tag sits on the element,** not on an extra wrapper: `header`, `footer`, `nav`, `article`, `ul`/`li`, `figure`/`figcaption`.
- **A link navigates, a button acts.** No `a href="#"` with a click handler.
- **Headings follow the outline.** One `h1` per page and no skipped level; the size comes from a class.
- **A list without bullets is still a list.** Etch's reset takes bullets and padding from a list with a class. Add `role="list"` to it: Safari with VoiceOver otherwise announces no list.
- **Copy lives in elements,** so that the user can edit it in the builder: not in raw HTML, and never in a script's `innerHTML`.
- **A widget built by hand** follows the keyboard and ARIA items of the checklist in `site-accessibility`. Check first whether Etch ships the widget.

## Not overwriting the user's edits

- **Saving follows the guide of the connection.** In a person's open tab the save is theirs unless they ask for it; a builder of your own is saved when the work is done. Either way, end by saying what is still unsaved and what was already written: some parts of the API persist at once.
- **Someone else has the project open: ask the user before you write.**
- **Smallest change that satisfies the request.** Do not remove or rewrite what you were not asked to touch.
- **A save writes the state of the tab, not your change.** After a script failed or returned something you did not expect, do not save: reload the tab and look first.
- **Read again after the user worked in the builder.** Never write from a state you read before that.
- **Block ids change on every load** (seen in Etch Studio on 2026-12-19). Find the target by class, attribute or structure in the same run; never keep an id for the next one.
- **A second run changes nothing.** Find or create, then update: no doubled blocks, styles or stylesheets.
- **One script at a time per tab.** A script that timed out may still be running.
- **Copies that look the same may differ on purpose.** Before the headers of several templates become one component, compare their structure, classes and content.
- **Deleting needs the user's yes:** styles, components, templates or content that may still be in use.

## Where the passes land

The pass rules are in `site-design`. What Etch changes:

| Pass | In Etch |
| --- | --- |
| Subtract | Remove declarations that restate the defaults of Etch or ACSS ("Brand values and styles" above). Delete a style only after confirming that no block uses it. |
| Spacing | Sections and containers are flex columns: the distance between their children is `gap` on the class, not a margin on a child. Tokens: `site-acss`. |
| Color | Dark and light surfaces through the ACSS `bg--*` utility, not through `background` in a class (`site-acss`). |
| Type | No `font-size` on a heading or a text that only restates the scale. |
| Layout | The flex column of a container is a default, not a reason to use flex: any class overrides it. Grid goes on the parent that owns the columns. |
| Details | A fix to a header or footer is made in every template that carries a copy, or once in a component. Find out which before calling it done. |
| Motion | Every animation has a calm variant for `prefers-reduced-motion` (`site-polish`). |

## Etch Studio

What a build in Etch Studio runs into and the tab's skills do not say, seen on a published site on 2026-12-20. Etch changes fast: check a point on the published page before you rely on it, and delete it here when it no longer holds. Where the tab's skills say otherwise, they win.

- **A `title` element inside an inline `svg` replaces the page title.** The published head loses the route's `<title>`, and `og:title` carries the text of the svg's title. Name an svg with `aria-label`, and with `aria-describedby` for a longer description. Check: the head of the published page carries the route's `<title>` and `og:title`; `seo-check` reports a page without a title as `missing-title`.
- **Braces in text are read as expressions:** in the text of an element and in attribute values, the text of a `script` element in the head included (JSON-LD, a script that has to run before the first render). Write a brace that stays a brace as `{'{'}` and `{'}'}`. The script field of an element takes its code as written.
- **Backslashes in text are removed,** in the head too: JSON-LD with an escaped quote or a `\u` escape no longer parses, and a regular expression with `\d` matches something else. Write the characters themselves (`é`, typographic quotes) and `[0-9]` for `\d`. Keep the code in a script field free of backslashes as well; whether it keeps them was not checked. Check: `seo-check` on the published page reports JSON-LD that does not parse (`jsonld-syntax`); for a script, compare the published source with yours.
- **An uploaded `.js` file does not run from `<script src>`.** Assets are served as `application/octet-stream` with `nosniff`, so the browser refuses the script; `render-check` lists it under `console` ("Refused to execute script"). Put the code into the script field of an element: it is published in the head as `type="module"`, so it runs after the page is parsed, and `document.currentScript` is `null` in it. A script that has to run before the first render (a `js` class on `html`, a `pagereveal` handler) goes into the head as the text of a `script` element, under the two rules above.
- **Comparisons in attribute expressions render nothing** (`==`, `===`, `? :`); `||` works. The `.equal(value, ifTrue, ifFalse)` modifier compares: `aria-current="{getPath().equal('/about/', 'page', 'false')}"` on a link of a layout template. Check: no `nav-current` finding of `render-check` on any page.
- **Etch's reset and defaults change a ported page.** The reset comes first, in a cascade layer, then the class records, then the global stylesheets in the order of their ids. It sets `font: inherit` on buttons, `display: block` on media and on links that do not sit in text, removes the padding of a list with a class and makes `body` a flex column; sections and containers marked with `data-etch-element` get Etch's layout. Check: `render-check <new-url> --compare <old-url>` (`site-verify`).

## Verify

- **Check the page as it is served, never the canvas.** The canvas shows builder-only styles and unsaved state. The checks of `site-verify` run against the address in `setup.md`.
- **Make sure the page shows your change.** It is saved, and published where the site is published by a deploy; a deploy needs the user's yes. Add a query string to get past the cache, and confirm that the served CSS contains the change.
- **Check again after the user worked in the builder.**
- On the served page, `render-check` reports console errors and failed requests (a font that returns 404 is one), `render-check --reduced-motion` what still moves, and `seo-check` skipped heading levels.

## Not checked by lint

`slop-lint` reads files, not the builder, and `--adapter etch` adds no rules yet. Look for these by hand in the block tree and the styles:

- content as raw HTML, or built in a script, where elements could carry it
- an `a` with `href="#"` or without `href` that runs an action
- `div`s without a class, nested more than three levels deep
- three or more sibling subtrees with the same tags and classes that are copies and not a loop or a component
- `@font-face` for one family in more than one source
- URLs of a third-party CDN (`cdn.jsdelivr.net`, `unpkg.com`, `fonts.googleapis.com`) in production assets
