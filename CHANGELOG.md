# Changelog

## 0.12.0 (2026-12-20)

A check for a site that moved to another host, builder or theme, or was rebuilt to look as before. Every other check can pass on the new page while a margin, a background or a line height changed, since none of them breaks a rule. Tested on a fictional site of three pages rebuilt in a builder that renames classes and files, with faults planted in the move, and on a build in Etch Studio.

`render-check`

- New option `--compare <old-url>` (check `compare`): the page and its old rendering, loaded the same way at every tested width, compared element by element. Elements are paired by tag and the classes both pages use, in document order, so a class a builder adds or renames does not break the pairing. Compared are 95 computed properties, the box and the element's own text, and the pixels of each pair from its own corner, so what only moved is not counted again. A difference a child inherits is reported at the parent; parts only one page has are listed at their outermost box; the boxes that moved are one finding per width.
- Each finding about other styles says whether it shows: `it looks the same`, `it looks different`, `it is the old picture moved 1 px up`, `it is not drawn at this width`. A change counts where it paints: the content it passes on, the content of an element whose background, opacity, transform or filter changed, `::before` and `::after`, 3 px beyond the box, as far as a changed shadow reaches, and the list marker beside a list item. A builder's reset that sets another line height on a button reads as a 1 px move, not as a broken page.
- Areas that look different are listed only where no difference in styles or text explains them: another image file, a changed svg drawing. On the test site the areas left were the two planted ones, a logo and a photo; without this rule, each page would list dozens of areas that a changed style already names. With a report folder, `old-<width>.png` and `compare-<width>.png` (the new page faded, every difference tinted and framed) are written next to the screenshot.
- Elements with the same difference are one finding that says how many more there are: on one page of the test, 16 notes with one and the same new color are one finding.
- The other checks run on the old page too. A finding of the new page ends with `[also in the old page]`, or with `[in the old page: …]` and the old finding when the old page had it another way; what only the old page had is listed once. In the test this told what the old site already had (small footer links, long lines, a map wider than the screen) from what the move brought (pale notes, a focus ring the color of its ground). At an element, a renamed file counts as the same. A run takes about twice as long.
- New option `--measure-style`: the style position a page renders, the stage per axis with the numbers behind it, for any address and without a direction file. It is how `site-direction` turns references into stages.
- `nav-current` also reports a navigation that marks another page as current while the link to this page has no mark, and a second link marked as the current page. Before, a second mark went unreported, and a mark on the wrong link was reported only as a missing one.

Skills

- `site-direction`: a new step, References. The user names two to four sites they like the look of, with one thing they like and one they do not; each is measured with `render-check --measure-style` (or judged by eye) and turned into stages. Where the references agree, that stage is the proposal. References give stages and words for taste; no layout, copy, image, color, font or signature is copied from them. The direction template has a section for them, and `GLOSSARY.md` an entry.
- `site-verify`: a Move checklist: `render-check --compare` on every page at the full set of widths, each finding fixed or listed with its reason; by hand, the states the comparison does not see (hover, focus, menus, dialogs) and the head of both pages.
- `site-etch`: CSS that moves into class records keeps its order. Etch Studio publishes the records in the order they were created, so a modifier created before its block lost to it at the same specificity. A new section lists what an Etch Studio build runs into and the tab's skills do not say: a `title` inside an inline svg replaces the page title; braces in text are read as expressions and backslashes are removed, in the head too; an uploaded `.js` file does not run from `<script src>`; comparisons in attribute expressions render nothing; and Etch's reset and defaults change a ported page.

## 0.11.0 (2026-12-20)

Two test runs, each a fictional restaurant site of six pages built by following the skills and checked with the scripts and a fresh reviewer: one in Etch Studio with Automatic.css, one designed in Paper and built in plain CSS. What the runs found missing or wrong is fixed here.

`render-check`

- `target-size` reports the toolkit's hit area as its own warning: below 44 × 44 px under 1024 px wide, below 40 × 40 px from 1024 px (`site-polish`), next to the 24 × 24 px of WCAG 2.5.8. Before, footer and list links of 34 px passed, and `site-accessibility` left the 44 px to a measurement by hand.
- New check `line-height`: an element with text whose line height is below 0.8 of its font size. An inherited line height in px, or one computed from `ex` on the root as in ACSS, does not grow with a larger font size: a phone link set in `--h2` kept a 25 px line for 46 px text, its box was lower than its text and its lines overlapped when it wrapped.
- New check `line-length`: running text (`p`, `li`, `dd`, `blockquote`, `figcaption` at body size) with more than 80 characters per line, from the box width and the glyph width of its font, with an `em` width for about 70 characters. Before, notes of 125 and 150 characters per line at 1280 px passed. A list item whose text sits in paragraphs is left to the paragraphs.
- New check `image-upscaled`: an image drawn more than 1.15 times larger than its file, at the device pixel ratio and with `object-fit`; where the browser picked the file from `srcset`, the finding names `sizes`. Before, a 480 px file shown 768 px wide passed, after the breakpoint had moved and `sizes` had not.
- `nav-current` ignores a query string on the page URL unless the link has one. A cache-busting `?v=2` made every link look not current, and a missing `aria-current` went unreported.
- `layout-shift` names every web font that finished loading in the window of a shift, and the remedy: a fallback `@font-face` with `size-adjust`. Before, it named the first font in the list; two preloaded fonts arrived together, and the finding blamed the sans while the serif had moved the text.
- New check `number-break`: a number split over two lines, with the place of the break. A price in a flex row broke over two lines at 390 px: `overflow-wrap: anywhere`, the fix `site-polish` gives for long words, let the row's price shrink below its own width, and no check reported it.
- New check `address-break`: an email or web address that breaks between two letters. At 768 px an email address beside its label broke as "…exam" over "ple" in a half column; `number-break` looks at digits only, and nothing reported it.
- `image-upscaled` reads the file width from the `<source>` of a `<picture>` the browser took the file from. Before, an AVIF source was measured at the width `sizes` asked for, not at its descriptor. Where `object-fit: cover` fills a box of another shape, the finding names the drawn width and says to crop the files: a landscape photo in a 4:5 box was drawn 1.9 times the box width, and the advice to fix `sizes`, which matched the box, did not help.
- New check `focus`: the page is walked with Tab, as a keyboard user does, so `:focus-visible` applies. Each ring is compared with the ground under it on every side, read from what is painted there, so a transparent header over a dark band counts as dark; below 3:1 is an error (WCAG 1.4.11). Transitions are finished before reading, so a ring that fades in is read at its end color. An element without a ring is a manual check only when nothing else changes on focus, and focus that stays off screen (a link in a closed drawer) is one too (WCAG 2.4.7). A review found a dark ring at 1.1:1 on a navy section: the site set a light ring for one dark class, and the section used another. Nothing reported it.
- `--css-effect` leaves out Etch's core defaults (`:where([data-etch-element])`) and lists them as skipped; every page of an Etch site reported them. A declaration whose `var()` has no fallback and names a property that is not defined there gives that as the reason (`--space-2xs is not defined there`).

`slop-lint`

- `acss/raw-px` no longer reports a px value that is the fallback of `var()`: `max-inline-size: var(--content-width, 1366px)`, Etch's own container rule, uses the token.
- New rule `copy/en-straight-apostrophe` (info, with `--lang en`): a straight apostrophe inside a word in English copy. `site-polish` asks for the language's quotation marks, and nothing checked them in English: a review found straight apostrophes in possessives on every page. It runs only when the language is given, since docs and code comments keep straight apostrophes.
- `brand/off-brand-font` skips an `@font-face` whose only source is `local()`: it gives an installed font a second name, the fallback face with `size-adjust` that `site-polish` asks for. Four tuned fallback faces were reported as fonts outside the brand profile.

`seo-check`

- Addresses in English are compared with the brand profile: streets with the number first (`7 Orchard Row`, `221B Baker Street`, `12 Main St.`), UK postcodes, and US ZIP codes after the state; postcodes are compared without spaces and case. Before, a profile line such as "Address: 7 Orchard Row, Exampleton ZX4 7QT" gave no street and no postcode, and a wrong address in the footer or the JSON-LD of an English site was never reported.

Skills

- `site-acss`, layout and type: the stacked base of a grid is `grid-template-columns: var(--grid-1)`; a grid without a template sized its column to the longest word. The width tokens are shares of the content width: `--width-40` is about 65 characters of body text, `--width-60` about 100. A class that raises the font size of an element that is not a heading sets the line height with it.
- `site-acss`, color and states: the compiled `--primary` is compared with the profile, since "Unify Brand Lightness" moves it (a red of 48 % lightness compiled to 65 % and failed 4.5:1). A link hover equal to the link color is no hover (both were `--text-light` on `bg--dark`). Focus rings are checked on light surfaces too: the button focus color defaults to the light shade of the button color and measured 1.49:1 on a cream surface, with Lighthouse at 100.
- `site-acss`, motion: ACSS's link and button transitions use `--transition`, which names no property, so the focus ring grew in from a 3 px ring without offset. The skill names the dashboard settings that give them named properties.
- `site-polish`: hit areas include navigation, footer and list links, and padding that grows a link keeps the rhythm with the plain lines next to it. Layout shift names a fallback `@font-face` with `size-adjust`, a preload only where the swap still moves the layout (on a local HTTP/1.1 server with tuned fallbacks, two preloads held the first paint on Slow 3G back from 6.1 to 7.5 s and kept no shift away; `site-design`'s plain-CSS fonts say the same), and a row height set by an element with a fixed ratio; `font-size-adjust` matches the x-height only. Numbers set large get lining figures. A focus ring appears at once. A template condition is rendered in both states. The defects a reviewer lists are fixed in the same round, and routine pages that share their parts go into one round. The values of a fallback face come from the browser: canvas `measureText` in the web font and the local fallback gives `size-adjust` and the ascent and descent overrides, one face per size class for a font with optical sizes. Untuned fallbacks broke 129 of 1,482 text blocks of the second site differently from the web font and changed 28 of 30 page heights; tuned faces broke 1 and changed none. Long words: `overflow-wrap: anywhere` is paired with `white-space: nowrap` on numbers, prices and times.
- `site-polish`, motion: page transitions fade through the page color, share an element only where its box has the same size and crop on both pages, and leave out a named element that is off screen or under an open dialog; a check pauses the transition half way. A fresh review of the second site found two headings on top of each other, a card and a photo shown twice while they moved between boxes of different sizes, and the header drawn over the open menu.
- `site-accessibility`: the target-size step names both lines that `render-check` reports.
- `site-design`: tabular figures go on the element that holds only the number; some faces widen colons and periods with them. In plain CSS, line length is set in `em`: `28em` gives about 65 to 70 characters, while `65ch` and `max-w-prose` measured 86 to 93 per line, past the 80 that `render-check` reports.
- `site-direction`: a new business may build with stand-in photos when the setup lists them as open. On a builder that serves one stylesheet for every page, the variants are compared with `render-check` per draft URL.
- `site-wizard`: ACSS in a connected Etch Studio tab is a project switch, shown by the tab's skill list. The data folder advice covers builder sites without a repository, Etch Studio included. A site of more than one page gets a step for the shared parts before the first page.
- `acss-dashboard.md`, font family: in Etch Studio with ACSS on, the files go into the dashboard's font slots.

## 0.10.0 (2026-12-19)

The rest of the review of 0.8.1: the false alarms script by script, actions on a live site, `site-etch` cut down to the toolkit's own rules, reports that no longer replace each other, and the test suites on every push.

`render-check`

- Contrast is read from the rendered pixels where styles cannot say what reaches the screen: the place of the text is captured once with the text hidden and once with its line boxes filled with the text color, and the two are compared. Before, light text on a dark panel that a `::before` draws, on an inline SVG shape or with a blend mode was an error "1.00:1 #ffffff on #ffffff", measured against the page behind the panel. Text made unreadable by `opacity`, by a `filter` or by an overlay that an `::after` draws was not reported at all.
- A text that fails on a part of its background (it runs off its panel, a gradient gets too light under it) is a manual finding with the share that fails and the lowest pair. Text that is not drawn where it is, and text that cannot be measured (another element over it, a running animation behind it), is one manual finding per reason. No ratio is printed that was not measured.
- The text color is `-webkit-text-fill-color` where the page sets one. Inactive controls (`:disabled`, `aria-disabled="true"`) are no longer measured; WCAG 1.4.3 exempts them. The background of `body` is taken where the browser draws it, at the root: text over a fixed layer with a negative `z-index` is measured against that layer. Two texts with the same look on different parts of a panel, a shape or a gradient are both measured.
- New option `--color-scheme light|dark`, default `light`: the page is rendered with that `prefers-color-scheme`. Before, the setting of the machine decided which variant of a page was measured. The scheme is named in the text header, in `report.md` and in JSON (`colorScheme`).
- Chrome is started with `--force-color-profile=srgb`, so the colors in a screenshot are the CSS colors on every display.
- `--css-effect` tests a declaration without effect again with the classes and inline styles the page had before scripts changed them: as it was loaded, before the scroll pass, and as it was parsed. Before, the start state of a scroll reveal (`.reveal { opacity: 0 }` under `.reveal.is-in { opacity: 1 }`) was reported on every page that was scrolled through, and deleting it removes the start of the animation.
- `--css-effect` compares computed values (`auto`, percentages, numbers), not the pixels they come to at the tested widths. Before, `margin: 0 auto` on a container as wide as the screen and `height: auto` on a picture that is not squeezed were reported at 390 and 1440 px, the widths of the short set.

`slop-lint`

- `a11y/outline-none` no longer reports the removals that take nothing from keyboard users: `:focus:not(:focus-visible)`, an element that only a script can focus (`[tabindex="-1"]`, `main:focus`, `h1:focus`), and `:hover` or `:active` without `:focus`.
- `a11y/outline-none`: one focus rule anywhere in the file no longer stands in for every removal. A second removal is no replacement (`outline: none; box-shadow: none`, `outline: 0; border: 0`), and for a link or a form control the focus style has to be for the same elements: `a:focus, button:focus { outline: none }` next to `.logo:focus-visible { outline: … }` is reported and names the selector. `outline-width: 0` and `outline-color: transparent` count as removals. For a class or an id alone, any focus style in the file still counts.
- Words that are hype in one sentence and a plain fact in another moved from `copy/hype-word` (error) to `copy/soft-hype-word` (warn): `seamless`, `unlock`, `cutting edge` without the hyphen, `nahtlos`, `optimal`. Before, "Seamless gutters for your home" and "Die optimale Lagertemperatur liegt bei 12 Grad" were errors. `cutting-edge` with the hyphen stays an error.
- A line that lists tells (`supercharge, seamless, unlock`) is one list of mentions also when its words belong to both word rules, and when one of the two is switched off.
- `copy/placeholder-content` reads `Acme` as a name when it is written that way, and in any case with a company form (`ACME Corp`). `ACME` alone in capitals is the certificate protocol and `acme.sh` a program.
- `a11y/zoom-disabled`, `perf/google-fonts` and the attributes of `design/scroll-reveal` are read with comments blanked. The viewport rule counts on the viewport meta tag (in a script on a line that reads like its content), the font host where it starts a URL in an attribute or a string. Before, `<!-- removed: user-scalable=no -->` above a correct viewport tag was an error, and a sentence that names `fonts.googleapis.com` a warning.
- `design/scroll-reveal` reads its attributes in markup and scripts only. Before, a Markdown file with an example in a code block and a text file that names `data-aos` three times were reported; in Markdown the code blocks count with `--md-code`.

`seo-check`

- `jsonld-not-visible`: numbers that stand next to each other are read one by one. Before, the price `49,99 €` after `Art.-Nr. 12345`, after a year or after a struck-through old price, and a rating next to its count (`4.6` and `27 reviews`) ran together into one number and were reported as not on the page, an error that ends the run with exit code 1.
- `jsonld-not-visible`: a name split by a soft hyphen, a zero-width space, `<wbr>` or an inline element (`Super<span>Phone</span>`) is found. The event date is found zero-padded (`05. Dezember`), as the start of a range (`5.–7. Dezember`, `5. bis 7.12.`), with an ordinal (`5th December`), with a two-digit year (`12/5/26`), at a later place than the first match (`bis 25.12., Termin 5.12.`) and with the month in the language of the page (`14 de agosto`), from the locale data of Node. A breadcrumb entry that is an icon counts with its `aria-label`, image alt or svg title.
- `empty-anchor`: a link is named by the `aria-label` or the `<title>` of an svg inside it and by `aria-labelledby`. An svg with `aria-hidden="true"` and an id that is not on the page still name nothing.
- `canonical-target`: the target is looked up under its own URL. Before, a URL in the run that redirects to the target was taken for it, depending on the order of the URLs, and the target was reported as a redirect. A target blocked by `robots.txt` is named as that instead of `HTTP null`.

Actions on a live site

- `acss-dashboard.md`: the backup comes before the write. It asked to keep a backup that was only made after the request was sent. The file name carries the time and an existing backup is never replaced; the backup is checked (it parses, it holds all keys) before anything is written, because a backup that a tool cut off is none.
- `acss-dashboard.md`: a way back for each way of writing (`wp acss settings import`, "Import settings" in the dashboard, the request with the backup), and a check afterwards. The user is asked with the list of keys, old and new values.
- `acss-dashboard.md`: the documented ways come first. In a connected Etch tab that lists an `acss` skill, that skill is the way. With shell access, `wp acss settings set` changes one key and checks the value; the dashboard menu has export and import since 4.0.2 (the file said 4.0.3). The request the dashboard sends is not documented and was run on 4.0.3 only: on another version it is compared with the dashboard's own request before it is sent. Checked against the Automatic.css docs on 2026-12-19.
- `acss-dashboard.md`, font family: the old family's `@font-face` rules stay until the new family is verified. They were removed in step 3, two steps before the dashboard named the new family, so the site showed the fallback font in between and had no way back.
- `site-polish`, worst-case content: test entries go to a staging or local copy where the setup names one. On the live site the user is asked first, every entry carries one mark in its title, and all of them are deleted and searched for again when the check is done.
- `site-bricks`: the email action of a form is tested with the user's yes; a test sends mail.

`site-etch`

- Cut down to what the toolkit asks on top of Etch's own skills (2,643 and 754 words to 1,491). Etch serves its build mechanics as skills in the connected tab: how pages, classes, components and templates are written, where CSS goes, when to save. The sections that repeated them are gone: write paths through the API, native elements, managed styles and stylesheets, naming, components and templates, scripts. `elements.md` is removed for the same reason.
- The line that overrides the file stands first: the skills in the tab win. The skill covers Etch for WordPress and Etch Studio; it said WordPress only.
- New: where the tab comes from (the build tooling named in `setup.md`) and what to do without one. What the tab's skills name no way for is handed to the user and not written through another door: on a site without routes that holds for titles, descriptions, Open Graph and JSON-LD. The flow test of 0.9.0 had found no file that said where they go.
- Saving follows the guide of the connection: in a person's open tab the save is theirs. The skill told the agent to save in the same script run.
- Rules that contradicted another file are gone or reworded: "no `main` around the sections" against the checklist's "`main` once"; brand values "in one global variables stylesheet" against "no `:root` sheet"; "a heading one level down" per section. Self-hosting is a flat rule; "where privacy rules apply" asked for a legal judgment (`site-bricks`: the privacy mode of a video is the site owner's decision).
- The lint hints are now a list of what to look for by hand, without the patterns that belonged to the removed sections. `--adapter etch` adds no rules.
- Read against the skills of an Etch Studio tab on 2026-12-19 (`etch-studio`, `acss`, `bem`) and against the Etch connector 0.6.0. One fact was tested in the tab: block ids change on every load.

Reports

- A run never writes into the report folder of an earlier one. `render-check`, `seo-check` and `inventory` wrote to one folder per day, `render-check` per page: the run with `--reduced-motion`, the run after a fix and the inventory after a relaunch replaced the first, and `inventory` did so for another site too. A run that finds its name taken writes next to it, as `…-02/`, then `…-03/`. With `--out` the folder stays the user's choice and is written into.
- `seo-check` with one URL writes `reports/<date>-<slug>-seo/`, with the page in the name as `render-check` has it; `site-verify` runs it per page. Several URLs and `--from-inventory` keep `reports/<date>-seo/`. The folder of a run is `outDir` in the JSON and in the last line on stderr.
- `render-check` names its folder and dates its report with the local date, as the other scripts do. It took the UTC date, so for some hours of every day its folder carried another date than the reports next to it.
- `render-check`: a run that ends before it wrote a file leaves no empty report folder, also after `SIGINT` and `SIGTERM`.
- A login in the address (`https://user:password@host/`) reaches no report. `render-check` printed it in the first line of `report.md` and of the output, and Chrome names every URL of such a page with it: the target of a redirect, a failed request, the script of an error. It is cut from the output, the file and every finding.
- `seo-check` and `inventory` read a staging copy behind HTTP Basic auth. With a login in the address every request failed ("Request cannot be constructed from a URL that includes credentials") and the report held the password. The login is taken out of the address and sent as a header to that origin only, so not after a redirect to another host, and it is in no output and no file.
- An address that a script turns down (`not an http(s) URL`) is not repeated in the error line when it has an `@` in it. A typing mistake in an address with a login, such as a missing `https://` or a port that does not exist, printed the password.
- `site-wizard`: nothing in `structure/`, `audits/` and `reports/` is replaced, and a second file or folder of the same name gets `-02`. The setup notes that an address asks for a login, never the login. `site-verify`, `site-accessibility`, `site-seo` and `site-structure` say where a later run lands.

What a run of `render-check` leaves behind

- Chrome's own folder in the temp folder is gone after a run. Chrome keeps the socket of a profile in a folder of its own there (`com.google.Chrome.XXXXXX`, on Linux `org.chromium.Chromium.XXXXXX`) and leaves it when it is ended by a signal, which is how every run ends it. The script removes the folder its own profile links to, once Chrome is gone: the two files Chrome puts there, and the folder when it is empty then.
- Chrome starts with `--disable-component-update`. A profile that lives for one run began downloads during the measurement and left one more, empty folder per run.
- The test for an empty temp folder now sees what Chrome leaves behind on macOS too. There Chrome takes its temp folder from `MAC_CHROMIUM_TMPDIR` and not from `TMPDIR`, so the test passed while the folders collected in the user's temp folder. A run of the suite on Linux showed it.

Skills, maintenance

- Every skill file carries a `last-reviewed` date. It was missing in `site-audit`, `site-brand` and `site-handoff` and in `slop-signs.md`, `de.md`, `en.md` and `plain-css.md`; the seven were read against the scripts as they are now. The three templates carry none, because they are copied into the project (`SCOPE.md` says so).
- `plain-css.md`: the list "Lint hints" named patterns the lint "could flag" and marked some of them as implemented, among them several that were implemented without the mark and several that are not checked at all. It is now two lists: what `slop-lint` reports, with the rule ids, and what to look for by hand. Each line was tested with one example of its pattern.
- `slop-signs.md`, `de.md`, `en.md`: a word that is meant literally is no finding, as in the word lists of `slop-lint`.
- `site-audit`, `site-verify`, `site-accessibility`: a report that exists is not replaced; the second one of a day ends in `-02`.

All scripts

- The five test suites run on GitHub Actions for every push to `main` and every pull request (`.github/workflows/tests.yml`): the four suites without a browser and the repository's own lint on Node 18, 20, 22, 24 and 26, `render-check` on Node 22 with Chrome.
- `slop-lint` tests that the rule table in its README is the output of `--list-rules --format md`.
- A reader that closes the pipe early (`| head -1`) ends the run quietly on macOS too. There the write fails at times with `ENOTCONN` or `ECONNRESET` instead of `EPIPE`, because the pipe to another process is a socket; `slop-lint` then ended with a stack trace and exit code 1, in about 4 of 100 runs of its own test for this case.

## 0.9.0 (2026-12-19)

The second part of the review of 0.8.1: the flow reaches an agent that has only the installed skills, the accessibility checklist covers level AA in full, and three checks test what their text says.

Tested with two agents that had only the `skills/` folder and an invented project (the next page of a full run on a builder site; a build without brand and copy). Both found the next step from `setup.md` and the right skill. What they could not follow is fixed below or listed in `TODO.md`; those fixes were not tested a second time.

`slop-lint`

- New rule `copy/marked-placeholder` (warn): the toolkit's own placeholders `[TEXT: …]`, `[FACT: …]` and `[ALT: …]` that are still open, in page text, `alt`, `title`, `aria-label`, `placeholder`, meta descriptions and Markdown prose, also when a formatter wrapped one over several lines. The linter reported none of them before, so "no placeholder text" was a check by eye. 63 rules.
- New finding `direction/not-confirmed` (warn): `--direction` with a file whose `confirmed_by` is empty or missing. Its style rules still run, so the drafts of variants can be compared.
- A file inside a `website-builder/copy/` folder is copy: a line in quotes or in bold is checked like any other. In other Markdown files such words count as mentions, so copy saved there by `site-copy` would have passed unchecked.

`render-check`

- `--direction` with an unconfirmed direction adds one `style-position` warning (selector `direction`). The position is still measured.

The flow

- Every working skill starts the same way ("Start"): read `website-builder/setup.md`, the brand profile and the direction of the piece, check the profile against its source when it names one, load the stack skill before reading or changing the site, tick the step, name the next and start it when the user says so. What the setup lists as out of scope is not worked on. Before, only `site-design` read the setup file, and the other steps stood in `AGENTS.md`, which an installed copy does not load. The stack skills point to it.
- `site-wizard`: `setup.md` gets a "Steps" list: the steps that run once, then one block per piece with every step written out. The first open box is the next step; a step that cannot be finished stays open with a line that says what is missing. A new session no longer has to know the mode table of the wizard, which the model cannot load. The setup also holds the address of the site and whether it is live, staging or local.
- `site-wizard` offers to add one line to the rule file of the project or working folder (`AGENTS.md`, `CLAUDE.md`), so that a new session reads `setup.md` first. It adds it only when the user says yes.
- `site-wizard`, mode rows that did not add up: Build only gets a direction (offer, style position, skeleton) and runs `site-verify` without the content checks and the score; Design only skips the copy pass; Structure builds a page between direction and verify; Copy only and SEO name `site-copy` and where `structure.md` comes from; Design tool first names the build and the polish step. The data-folder tree lists every folder the skills and scripts write.
- `site-design`, "Build first": a new piece is built from the confirmed skeleton with the project's build tooling before the passes rework it, and `checklist.md` of `site-accessibility` is read before a form, a navigation or a dialog is built. The skill says what modes `design` and `build` skip, that a missing form or link target is asked for, and that the final audit belongs to the review in `site-verify`.
- The skeleton names the layout of each section and what each token is used for (`site-direction`, its template). A list of tokens without a property left the builder guessing.
- `site-direction`, variant drafts: what a draft is, one file per variant with `confirmed_by` empty, where drafts live, which checks compare them and what happens after the choice. Without a brand it writes the offer, the style position and the skeleton only. The template has a line for what was assumed.
- `site-copy`: where the copy goes when it is not written into the project's files (`website-builder/copy/<page>.md`); titles and descriptions are kept there too. `site-structure`: the check asks for the user's confirmation that the template has fields for.
- `site-seo`: creates `structure.md` when the mode ran without `site-structure`. When the step runs for one piece of several, the boxes about the whole site hold for the pages built so far. A box that needs an account the agent does not have is answered `not checked`. A staging copy keeps its `noindex`. The check says that `seo-check` compares address and phone only when the facts table of the profile holds them.

Profile and rules

- When the brand profile and a rule disagree, the profile wins for style (a gradient, a weight, an uppercase label, a radius) and the rule wins for accessibility (contrast, visible focus, zoom, reduced motion, target size, text alternatives). Stated in `site-design` and in the tell list; the lint finding is switched off at that place with the line of the profile as the reason. The profile template has lines for type weights, the spacing scale and the marks of the brand that the style rules would otherwise remove.
- The profile template says what the role `accent` means and that a color that is also text needs a text role (`accent, link`), so that `contrast.mjs` measures it at 4.5:1 and not at 3:1.
- `plain-css.md`: the neutral token set for `brand: none` has values. Three places pointed to it and the file held none. Greys without a hue, the text color as the action color with one hover step, the system font, one spacing scale; the contrast of each pair is measured with `contrast.mjs`. Radius, section padding and the largest font size follow the confirmed style position.

Checks

- A check that cannot be run with the tools at hand (no browser control, no real device) is listed as `not run` and is due again in `site-verify`; it is not called checked (`site-design`).
- `site-design`: the spacing check says what lint covers. `css/arbitrary-px` sees arbitrary values in utility classes only, `css/px-sprawl` counts different px values per file; a one-off value in plain CSS is found by comparing the changed values with the scale. "Clean" means no finding of the named rules at any level.
- `site-verify`: the short check runs `render-check --widths 390,1440` (it ran seven widths), with a direction also at 1280 px, where type contrast and density are judged; `--brand` is left out with `brand: none`; "fix errors" and "clean" are told apart; local pages are served over http first, as `render-check` and `seo-check` take no file paths; `--level aaa` when the profile sets `contrast: aaa`; open placeholders and an unconfirmed direction are items of the lint block; the content checks and the score do not apply in mode `build`; the score is reported and gates nothing.
- Target size has one owner, checklist item 2.5.8: 24 px is the pass line that `render-check` measures, 44 px at phone widths is a toolkit rule, links inside a sentence are exempt. `site-verify`, `site-polish` and `plain-css.md` point there; they gave three different rules before.

`site-accessibility`

- The checklist holds all 55 criteria of level A and AA. Twelve were missing: 1.2.4, 1.2.5, 1.3.3, 1.3.4, 1.4.2, 1.4.5, 2.1.4, 2.2.1, 2.4.5, 2.5.1, 2.5.2 and 2.5.4. A test compares the checklist with the list of the Recommendation.
- With `brand: none` the contrast pairs in use are checked singly; there is no profile for the matrix.
- A fourth answer, `not tested`, with the reason and who has to test it. It is not a pass and stands at the top of the report. Until a person has listened with a screen reader, the announcement of errors and status messages is `not tested`.
- Toolkit rules are marked and reported as such, not as failed criteria: one `h1`, no skipped levels, landmarks, the skip link as the first focusable element, the page name first in the title, 44 px targets, no dark text on a mid-lightness fill. AAA options are recommendations; with `contrast: aaa` in the profile 1.4.6 becomes a requirement.
- The manual checks say what an agent with browser automation runs itself (key presses, emulated media features, the accessibility tree, the 1.4.12 values as a stylesheet) and what needs a person. A form on a live site is submitted only after the user said yes.
- Standards instead of laws: WCAG 2.2, the WCAG 3.0 draft and EN 301 549 V4.1.1 with what the EN asks beyond WCAG, checked at W3C and ETSI on 2026-12-19. The European Accessibility Act, the German BFSG and their dates are gone; which law applies to a site is outside the scope of the toolkit. The rule against the verdicts "accessible" and "compliant" holds in every language.

Docs

- `GLOSSARY.md`: eight modes (it listed six), the three placeholder forms, the setup file with its steps. `AGENTS.md`: go on at the first open step; `--adapter` with `tailwind`; the README of `render-check`. `README.md`: a rule for the project's rule file to continue at the first open step, and the fourth answer in the accessibility rule.

## 0.8.2 (2026-12-19)

Fixes from a full review of the five scripts and the skill texts: results that were wrong without any sign of it, and runs that hung or crashed. Each fix has a test.

All scripts

- A report over 64 KiB was cut at the pipe buffer when stdout was a pipe (seen on macOS), so `--format json | …` could end in the middle: `seo-check`, `contrast`, `inventory`, `render-check`. A reader that closes early (`| head -1`) now ends every script quietly, with the exit code of the run.

`slop-lint`

- Directives are read from comments only. The name of a directive in prose, in a code fence or in a JSON string switched rules off before.
- `slop-lint-disable-file a11y` disabled every rule: group names with a digit were not recognised. Text after `--` or `:` is the reason and no longer changes what is disabled. Ranges are kept per rule. Text that is no rule id is reported as `file/unknown-directive` and never means "all rules".
- Brand profile: lists and maps over several lines and `>` / `|` texts are read. Everything after such a construct was dropped before, and the run said "parsed". A line, key or value that cannot be used now ends the run with exit 2 and names the file and the line: unknown values of `address`, `gendering` and `motion`, keys that are nearly right (`banned_word`), values under `hex` that are no color.
- A banned phrase with ": " in it (`- Kurz gesagt: rundum sorglos`) was matched as the text "[object Object]".
- Markdown, plain text, HTML and JSON are checked at any line length; a line over 2000 characters was skipped without a finding. Positions in HTML with long lines are those of the file. In CSS and scripts each skipped line gets a finding.
- Mentions: two bold labels on a line, a gender star or an inch mark no longer hide the copy between them. Brand rules also apply inside quotes and emphasis.
- Words split by entities, soft hyphens, no-break spaces or inline tags are found (`seam&shy;less`, `next <em>level</em>`).
- `a11y/outline-none`: Tailwind `focus:outline-none` and `outline-0` are reported; the removal itself counted as the replacement before.
- Folders that start with a dot and the output folders `_site`, `out` and `storybook-static` are skipped: a copy of the toolkit in `.agents/skills/` added 121 findings to a project. A path named on the command line is always checked.
- Symbolic links are not followed (two links to their own folder never ended the walk) and are named on stderr. A file or folder that cannot be read ends the run with exit 2.
- A finding of the engine itself (`file/minified-skipped`) set to `off` in the config was still reported.
- HTML text with many `<` that no `>` follows took seconds (14 s for 240 KB); now linear.
- An unusable config, profile or direction file prints one line instead of the option list. Checking the profile itself no longer adds "no file to check".

`contrast`

- Roles are matched with `_` as a space and without a plural `s` (`text_muted`, `headings`). A color whose role the script does not know is listed as `not checked` (`skipped` in JSON); it was left out silently and the run said "0 of 1 pair(s) fail".
- `hex: 000000` and `hex: 001122` without quotes were dropped or read as another color.
- The profile is read with the parser of `slop-lint`, and a test keeps the two copies the same. A color written over two lines was left out and the `contrast: aaa` after it ignored; now it is read, or the run ends with exit 2 and the line. `contrast:` with a value other than `aa` or `aaa` is an error and no longer means AA.

`render-check`

- An error or block page was measured as the site when the URL was not spelled as Chrome normalizes it (`http://host` without the slash), and after a redirect the status was never checked. The status of the final document counts now: 401, 403, 429 and 5xx are a `load` error and nothing is measured. The reports name the final URL (`finalUrl`).
- New `--timeout <seconds>` (default 30) for the page load. A server that never answers hung the run forever; a dead browser ended it with exit 0 and no output. Exit 2 now means the run did not finish.
- Chrome and its profile folder are removed on every way out, also after Ctrl+C and SIGTERM.
- A width that was not measured reads `not measured`, a width that shares its findings with an earlier one `no further findings, N listed above also apply`. Both read `no findings` before.

`inventory`

- URLs are requested as they are linked. Every URL was rewritten to the more common trailing-slash form of the site first, which reported existing pages as 404 and left others out. `/x` and `/x/` become one row only when both answer and one names the other as its canonical.
- A redirect that ends on the URL's own address dropped the page; a start URL that redirects ended the crawl after one row.
- A link to a redirecting URL counts for that URL and for its target. `linked-redirect` is also reported when the sitemap lists the URL.

`seo-check`

- One `tel:` link with a malformed escape (`tel:100%`) ended the whole run.

Skills and docs

- `site-acss`: token names checked against the current Automatic.css catalog. `--text-letter-spacing` exists; the jump example is `--text-xxl-to-m`; `--border-color-dark` is the dark line for light surfaces; `bg--*` switches only the colors the dashboard defines for that relationship.
- `site-brand`: the profile check names the right path and says what the answer must show.
- `site-verify`: how to read a `load` error and exit 2. `site-accessibility`: a color listed as `not checked` has not passed.
- `README.md`: the first rule asks the user to start `site-wizard`; the model cannot invoke it in Claude Code.

## 0.8.1 (2026-12-18)

Shorter skills, after the writing guide in mattpocock/skills (`writing-for-agents`, MIT).

- Descriptions of all 16 skills shortened: one trigger per case, no summary of the skill's content. Median 415 to 240 characters; they are loaded in every session.
- `site-accessibility`: the WCAG checklist moved to `checklist.md` (`SKILL.md` 2,236 to 1,199 words).
- `site-etch`, `site-bricks`: the element table and the docs links moved to `elements.md` (3,207 to 2,541 and 3,146 to 2,589 words). The rules for choosing an element stay in `SKILL.md`.
- `site-etch`, `site-acss`, `site-wizard`: for build mechanics, point first to the skills Etch serves in a connected tab (`etch.skills.list()`); they match the connected version. The Etch docs and Kevin Geary's toolkit stay as the fallback.
- `README.md`: rules for the project's rule file that make an agent use the skills; the skills.sh install route is tested.

## 0.8.0 (2026-12-18)

- `site-brand`: mode D turns the user's corrections of a session into rules of the brand profile: collected with the user's words, filtered to what applies to other pages too, worded with a reason and written only after approval. Banned words, phrases and claims go to the front matter, where `slop-lint` checks them. Method after `learn-taste` in emilkowalski/skills (MIT).
- Brand profile template: section "Learned rules".

## 0.7.0 (2026-12-17)

Four checks taken as ideas from emilkowalski/skills (MIT), see `CREDITS.md`.

- `render-check --layout-shift`: loads the page once more without cache on slow 4G, scrolls through it and reports what moved, with the likely cause (image without size, inserted element, web font).
- `render-check --long-content`: adds one long word to every text in turn and reports where it is cut off, sticks out of its box or widens the page.
- `render-check`: new check `scroll-reveal` for content that stays transparent until it is scrolled to, and for text that is still transparent afterwards.
- `slop-lint` (62 rules): `css/viewport-height`, `css/hover-move-ungated`, `design/scroll-reveal`.
- `site-polish`: worst-case content table, phone row, layout shift measured instead of judged; `motion.md`: what to remove together with an animation.
- `site-verify`: both new options in the render block, worst-case content for templates filled from data, three checks on a real phone.

## 0.6.0 (2026-12-17)

Six rules drafted from Modern Web Guidance v1.0.5 and reworked after a vote of five review agents.

- `site-accessibility`: no menu roles on site navigation, submenus with a real button and never by hover alone, current page marked with `aria-current="page"` and more than color.
- `site-design`: header navigation links are never cut off or overlapping; `contrast-color()` only for backgrounds unknown while writing the CSS, with `@supports`.
- `site-polish`: skeletons reserve space, respect reduced motion and announce loading once.
- `slop-lint` (59 rules): `a11y/nav-menu-role`, `a11y/nav-hash-toggle`, `a11y/hover-only-submenu`, `css/contrast-color-fallback`.
- `render-check`: new checks `nav-current` and `nav-fit`.

Fixes from the same review

- `render-check`: text with the same classes and color was measured only once, so a readable element could hide an unreadable one on another background. The background is now part of the comparison.
- `slop-lint`: a path that doesn't exist ends with exit 2 instead of a clean result.
- `slop-lint`: languages other than German and English no longer stop the run. The word lists are skipped, everything else is checked.
- `slop-lint`, `render-check`: a direction without a style position falls back to the brand profile, as documented, instead of stopping.
- `inventory`, `seo-check`: a `robots.txt` group for this crawler applies alone and is no longer mixed with the `*` group.
- `inventory`: redirects and sitemap files no longer lead the crawler to other hosts, disallowed URLs or action links.
- `contrast`: reads `oklch()`.
- `contrast`: option `--apca` removed. Its formula has license terms of its own that don't fit this MIT repository, and the value was informational only.
- `font-size-adjust: from-font` removed; it does nothing while the web font loads. The rule now asks for the web font's aspect value.
- `contrast`: a note for dark text on a mid-lightness fill, which passes the formula and still reads poorly, with a darker fill for white text.

Fixes from a test on two live websites

- `render-check`: text on a CSS gradient was measured against the color behind the gradient when Chrome gave no background, so white on an orange button passed. All gradient stops count now.
- `render-check`: scrolls instantly. On pages with `scroll-behavior: smooth` lazy images stayed blank in the screenshots.
- `render-check`: the same finding is listed once even when fluid type changes the size per width; small targets with the same selector are counted in one line; a width appears once under "also at".
- `render-check`: a page answering 401, 403, 429 or 5xx is reported and no longer measured.
- `slop-lint`: new rules `copy/staccato-slogan` and `copy/numbered-label`.
- `inventory`: new check `cms-example-page` for the example page and post of a fresh WordPress installation.
- `site-verify`: compare claims across pages and pop-ups for contradictions.
- One spelling for script paths in all skills: `<skills>/<skill>/scripts/<script>`, run from the project root.

## 0.5.0 (2026-11-18)

Skills

- `site-direction`: style position on five measurable axes (density, type contrast, shape, color budget, imagery), a direction template with front matter, and five starting points for variants, each chosen by the material the brand has. The brand profile can set a site-wide position under `style`.
- `site-design`, `site-polish`: web platform rules: image priority for the largest image of the first viewport, fluid type range, `font-size-adjust`, limits of `text-wrap: balance`, forced colors. Sources in `docs/EVIDENCE.md`.
- `site-verify`: render widths set in one place (short set 390 and 1440 px, full set from 320 to 1920 px), a CSS block, a style-position block and a corrected review order (final audit before the measurements).
- Order of SEO fixed: `site-seo` step 1 (search data) runs with `site-structure`, before direction and copy; steps 2 to 6 and the check stay before `site-verify`.
- `SCOPE.md`: legal and consent topics are out.
- Motion durations in `plain-css.md` follow `motion.md`; two dead references fixed.

`slop-lint` (53 rules)

- New rules: `css/fluid-type-range`, `perf/lazy-high-priority`, `perf/google-fonts`, `direction/shape`, `direction/type-contrast`.
- New option `--direction <file>`: reads the style position from a direction file; a file without one is a usage error.
- `design/hover-scale`: the fix no longer suggests a lift, which the skills forbid.
- Fixed: `failOn` from the config file was ignored; tab-indented front matter was not read.

`render-check`

- New check `image-priority`: largest `img` of the first viewport lazy-loaded or without `fetchpriority="high"`; more than two high-priority images.
- New option `--css-effect` with the check `css-no-effect`: removes each declaration of the page's own stylesheets in the browser and reports the ones whose removal changes no computed style. Framework and core stylesheets are left out; `--css-only` narrows the choice.
- New option `--direction <file>` with the check `style-position`: measures the style position on the render from computed values, so it also works where a framework sets radius and type through variables.
- A document answering HTTP 400 or above is an error (a block page was measured, not the site). A JavaScript dialog no longer hangs the run.
- Changed: the default widths start at 320 px instead of 360 px, the reflow minimum of WCAG 1.4.10.
- Fixed in the tests: the report-folder test failed on macOS.

Other scripts

- `seo-check`, `inventory`: `max-image-preview:none` is no longer read as noindex.
- `contrast.mjs` no longer exits silently when started through a symlinked skills folder.

## 0.4.0 (2026-11-13)

- New skill `site-styleguide`: styleguide for Automatic.css projects as a worksheet for the dashboard. Slop check before decisions are frozen, every value bound to a real token, contrast computed per surface, values without a slot listed, design file and dashboard kept in step.
- `acss-dashboard.md` in that skill: change dashboard values without clicking (Automatic.css 4.0.3 moved import and export out of WP admin) and change a font family, both run on a live site.

## 0.3.0 (2026-11-09)

- New skill `site-seo`: search data before copy, page basics, structured data that must match visible content, local SEO with consistent name/address/phone, indexing, visibility in AI search; ships `seo-check.mjs`.
- Wizard: new mode "SEO"; "Full website" runs `site-seo` before `site-verify`.

## 0.2.0 (2026-11-09)

- New skill `site-structure`: inventory crawler (`inventory.mjs`), page types by search intent, pillars and clusters with leading pages, navigation and click depth, content model, relaunch and redirect plan, template for `website-builder/structure.md`.
- Wizard: new mode "Structure or relaunch"; "Full website" now runs `site-structure` before `site-direction`.

## 0.1.1 (2026-11-09)

- Flat skill layout `skills/<name>/SKILL.md` for broader compatibility (Gemini/Antigravity, skills.sh, Grok Build).
- Install instructions for Grok Build and Antigravity CLI (native manifest `.antigravity-plugin/plugin.json`); Claude Code, Codex, Grok Build and Antigravity CLI tested.
- Plugin icon moved to `assets/icon.png`.

## 0.1.0 (2026-11-09)

First version, published as Website Builder Toolkit.

- Skills: `site-wizard` (start, six modes), `site-brand`, `site-direction`, `site-audit`, `site-design`, `site-copy`, `site-polish`, `site-handoff`, `site-verify`, `site-accessibility` (WCAG 2.2 AA, contrast checker), and the stack skills `site-acss`, `site-etch`, `site-bricks`.
- `slop-lint` in `site-audit`: zero-dependency checker with 48 rules across design, CSS, copy, brand, accessibility, Automatic.css and Tailwind patterns.
- Brand profile can mirror an external source of truth and is checked against it before use.
- Data folder `website-builder/` for setup, profile, directions, audits, handoffs, reports.
- Stack skills map content to native Etch and Bricks elements.
- `render-check` in `site-verify`: renders a URL in Chrome and checks reflow per width, text contrast (DevTools method), gradient text, endless animations, alt text, accessible names, target size, zoom lock and console errors.
- Plugin manifests for Claude Code and Codex, installable via skills.sh.
- German and English copy files in `site-copy`.
- `docs/EVIDENCE.md`: research behind the rules with strength labels.
