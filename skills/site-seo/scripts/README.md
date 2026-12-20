# seo-check

On-page SEO check for a list of URLs: head basics, headings, images, links, JSON-LD structured data against a subset of Google's rich-result requirements, whether structured data matches the visible text and the brand profile, and an indexability summary per page. Reports only; it never changes the site.

- Node 18 or newer, no dependencies, one file: `scripts/seo-check.mjs`
- GET requests only, no forms, no JavaScript execution; fetched content is treated as data
- License: MIT (see `LICENSE` in the repository root)

## Usage

`<skills>` is the folder that holds the skill folders: `skills/` in this repository, your agent's skill folder after an install.

```sh
node <skills>/site-seo/scripts/seo-check.mjs https://example.com/
node <skills>/site-seo/scripts/seo-check.mjs https://example.com/ https://example.com/kontakt/ --brand website-builder/brand.md
node <skills>/site-seo/scripts/seo-check.mjs --from-inventory website-builder/structure/inventory-2026-11-09/inventory.json --format md
```

| Option | Values | Default | Effect |
| --- | --- | --- | --- |
| `<url...>` | URLs | | pages to check; duplicates are removed |
| `--from-inventory <file>` | path | | adds the pages of an `inventory.json` from `site-structure/scripts/inventory.mjs`: status 200, HTML, no redirect, not folded into a canonical |
| `--brand <file>` | path | `website-builder/brand.md` if it exists | brand profile for the name, address and phone comparison; `--no-brand` turns it off |
| `--max` | integer | `200` | at most this many URLs; the rest is counted as `skippedByMax` |
| `--delay` | ms | `250` | pause between requests; a larger `Crawl-delay` in `robots.txt` wins (capped at 10 s) |
| `--format` | `text`, `json`, `md` | `text` | what goes to stdout |
| `--out <dir>` | path | see below | folder for `report.md` and `seo-check.json` |
| `--no-out` | flag | | write no files, even inside a project |
| `--user-agent` | string | `website-builder-toolkit-seo/0.1 (+https://github.com/tobiashaas/website-builder-toolkit)` | request header; `robots.txt` groups are matched against its first token |

Without `--out`, files go to a new folder in `website-builder/reports/` when a `website-builder/` folder exists in the current directory or a parent; otherwise only stdout is written. One URL on the command line gets `<YYYY-MM-DD>-<slug>-seo/` (the slug is host and path of the page, as in `render-check`); several URLs and `--from-inventory` get `<YYYY-MM-DD>-seo/`.

A run never writes into the folder of an earlier one. When the name is taken it writes `…-seo-02/`, then `…-seo-03/`. The path is in the last line on stderr and `outDir` in the JSON. With `--out` the folder is your choice and the run writes into it, over an older report.

A staging copy behind HTTP Basic auth is read when the address carries the login (`https://user:password@staging.example.com/`). The login is sent as a header to that origin only, so not after a redirect to another host, and it is in no output and no file. An address that is turned down (`not an http(s) URL`) is not repeated in the error line when it has an `@` in it, because it may hold a login.

URLs that `robots.txt` disallows are not requested; they get a `robots-txt` finding. Redirects are followed (up to 10 hops) and checked at their target.

## Checks

| Group | Check | Severity | What |
| --- | --- | --- | --- |
| Indexability | `status` | error | fetch failed or final status other than 200 |
| | `redirect` | info | the URL redirects; chain listed |
| | `robots-txt` | warn | disallowed by `robots.txt`, not fetched |
| | `noindex`, `nofollow` | warn | meta `robots`/`googlebot` or `X-Robots-Tag` |
| | `canonical-target` | error | canonical points to a checked URL that redirects, is blocked by `robots.txt`, could not be loaded, does not answer 200 or is noindex. A URL that another checked URL redirects to is not a redirect itself |
| | `not-html` | warn | content type is not HTML |
| Head | `missing-title` | error | no or empty `<title>` |
| | `multiple-title` | warn | |
| | `duplicate-title`, `duplicate-description` | warn | indexable checked pages share the value (case-insensitive) |
| | `missing-description` | warn | |
| | `title-length`, `description-length` | info | title under 15 or over 60, description under 50 or over 160 characters |
| | `missing-h1`, `multiple-h1` | warn | exactly one `<h1>` expected |
| | `h1-title-generic` | warn | H1 and title are identical and generic ("Home", "Startseite", the brand name alone) |
| | `missing-canonical`, `canonical-relative` | warn | |
| | `multiple-canonical` | error | more than one canonical with different targets |
| | `canonical-other` | warn | canonical points elsewhere; info for URLs with query parameters |
| | `missing-lang`, `invalid-lang`, `missing-viewport` | warn | |
| | `open-graph` | info | `og:title`, `og:description` or `og:image` missing |
| hreflang | `hreflang-code`, `hreflang-conflict` | error | invalid language code; one code for two URLs |
| | `hreflang-return` | error | an alternate that was checked in the same run does not link back |
| | `hreflang-self` | warn | the set does not include the page itself |
| | `hreflang-x-default`, `hreflang-unchecked` | info | no `x-default`; alternates not in this run, so return links are not verified |
| Headings | `heading-skip`, `empty-heading` | warn | e.g. h2 followed by h4 |
| Images | `image-alt` | error | `img` without `alt` attribute (`alt=""` is fine) |
| | `image-dimensions`, `image-filename` | info | no `width`/`height`; file name of 8+ characters without a word (`IMG_2024…`, hashes) |
| Links | `empty-anchor` | error | no text, image alt, `aria-label`, `aria-labelledby`, `title`, and no svg inside that has an `aria-label` or a `<title>` (an svg with `aria-hidden="true"` names nothing) |
| | `generic-anchor` | warn | "hier", "mehr", "weiterlesen", "mehr erfahren", "click here", "read more" and similar, unless `aria-label` says more |
| | `internal-nofollow`, `insecure-link` | warn | `rel=nofollow` on internal links; `http://` links from an `https` page |
| Structured data | `jsonld-syntax` | error | a `application/ld+json` block is not valid JSON (block index given) |
| | `jsonld-required` | error | a required property for the type is missing |
| | `jsonld-recommended` | info | recommended properties missing |
| | `jsonld-faq-eligibility` | info | FAQ rich results are retired; structure checked only |
| Consistency | `jsonld-not-visible` | error | FAQ questions and answers, product name and price, `aggregateRating` values, event start date, job title or breadcrumb names are not in the visible text. A breadcrumb entry that is an icon counts with its `aria-label`, image alt or svg title |
| | `nap-mismatch` | warn | name, phone, street or postal code in Organization/LocalBusiness JSON-LD or in footer/`<address>`/`tel:` text differs from the brand profile; both values are given |

Findings with `info` are notes, not defects.

## Structured data rules

Checked against the Google Search Central docs on 2026-11-09 (`https://developers.google.com/search/docs/appearance/structured-data/<page>`). Recommended lists are a practical subset. `@graph` members are checked as top-level nodes; `{"@id": …}` references are resolved across all blocks of the page.

| Type | Required | Source page |
| --- | --- | --- |
| Organization (and subtypes) | none (recommended: name, url, logo, address, telephone or contactPoint, sameAs) | `organization` |
| LocalBusiness (and subtypes, also in `@type` arrays) | name, address | `local-business` |
| WebSite | name, url | `/search/docs/appearance/site-names` |
| BreadcrumbList | itemListElement; each ListItem position, name; item on all but the last | `breadcrumb` |
| Article, BlogPosting, NewsArticle | none (recommended: headline, image, datePublished, dateModified, author with name) | `article` |
| Product | name and one of review, aggregateRating, offers; Offer price; AggregateOffer lowPrice and priceCurrency; AggregateRating ratingValue and ratingCount or reviewCount; Review author and reviewRating.ratingValue | `product-snippet`, `review-snippet` |
| Event (and subtypes) | name, startDate, location, location.address | `event` |
| JobPosting | datePosted, description, hiringOrganization, title, jobLocation (with address.addressCountry) or applicantLocationRequirements | `job-posting` |
| FAQPage | mainEntity; each Question name and acceptedAnswer.text (schema.org structure; Google retired FAQ rich results in 2026 and removed the page) | changelog `/search/updates` |
| VideoObject | name, thumbnailUrl, uploadDate | `video` |
| Person, ProfilePage | Person name or alternateName; ProfilePage mainEntity | `profile-page` |

Merchant-listing requirements (image, priceCurrency, shipping, return policy) are not checked.

## Brand profile

From `brand.md` the script reads `name` in the front matter and the first column of the table under `## Facts`. A fact counts as a phone number when it is labelled (Telefon, Tel, Phone, Fon, Mobil) or starts with `+` or `00`; facts labelled only Fax are skipped. Streets are read name first (`<name>straße|str.|weg|platz|allee|… <number>`) and number first (`7 Orchard Row`, `221B Baker Street`, `1600 Bayview Avenue`, `12 Main St.`: a number, one to four capitalized words and a street word such as road, street, avenue, lane, row, close, crescent, terrace, square, place, quay, mews or their short forms). Postal codes are read as five digits followed by a place name, as UK postcodes (`SW1A 1AA`) and as US ZIP codes after a state (`IL 62704`); spaces and case do not count when they are compared. Nothing is guessed: a value that is not in the profile is not compared. Phone numbers match when their digits are equal apart from a country code (`+49 7721 …` equals `07721 …`).

## Output and exit codes

- `report.md`: summary, per page an indexability line and findings grouped by check group, counts per check.
- `seo-check.json`: `{ tool, version, generatedAt, options, brand, summary, pages: [{ url, finalUrl, status, error, redirects, canonical, canonicalSelf, noindex, robotsDisallow, title, jsonLdTypes }], findings: [{ url, check, severity, detail }] }`.
- A one-line summary goes to stderr.

Exit codes: `0` when no finding has severity `error`; `1` when at least one does, on a usage error, or when a page cannot be fetched (a `status` error).

## Tests

```sh
node scripts/test/run.mjs
```

Serves `scripts/test/fixtures/site/` on a random local port and checks the CLI against `fixtures/brand.md`: a clean page with no errors or warnings, a page without title, description and H1, two pages with the same title, a JSON-LD syntax error in block 2, a LocalBusiness subtype without name and address, an FAQPage with a question that is not on the page, a Product whose price is not on the page, a valid BreadcrumbList, an hreflang pair without return link, generic and empty anchors, a footer phone and street that differ from the brand profile, English addresses (number first, UK postcode, US ZIP) that match and that differ, against `fixtures/brand-en.md`, an Event and JobPosting, a `robots.txt` disallow, a redirect, a 404, the data-folder defaults and `--from-inventory`. A second set of pages holds structured data that is on the page in a form that is easy to miss, each next to one claim that is not there: a price after an article number, a name split by a soft hyphen, dates as a range and in Spanish, a breadcrumb of icons, links named by an svg, and canonical targets behind a redirect in every order of the URLs.

## Known limitations

- HTML is parsed with tolerant regular expressions, not a DOM. Content rendered by JavaScript, including JSON-LD injected by scripts, is not seen.
- "Visible text" is all body text outside `script`, `style`, `template` and `noscript`; text hidden with CSS still counts, so the visibility check catches markup without any text on the page, not text that is styled away.
- Long FAQ answers count as visible when 80 % of their word trigrams appear on the page. Text is read twice, with inline elements (`span`, `strong`, `wbr`, …) as a gap and as none, and a claim counts when one reading has it.
- Prices and ratings match as numbers in both `1,234.56` and `1.234,56` notation. Numbers that stand next to each other are read one by one, and a space joins them only as a thousands separator (`1 234,56`). A price whose cents sit in their own element without a separator (`49` and `99`) is not found.
- The event date is the day of `startDate`: numeric (`5.12.`, `05.12.2026`, `12/5/26`, `2026-12-05`), with the month as a word, as the start of a range (`5.–7. Dezember`, `December 5–7`) and as `12月5日`. Month names are German and English, plus the language in the `lang` attribute of the page where the Node runtime has its locale data. The year is not compared.
- Rich-result eligibility also depends on policies, image sizes and site quality that a static check cannot see. Use Google's Rich Results Test for a final check.
- The name check accepts a JSON-LD name that contains the brand name or the reverse, ignoring legal forms (GmbH, AG, …). Street and postal-code patterns know German, British and US addresses; what they do not know is not compared (a French `8 rue de Rivoli`, a Dutch `1012 AB` postcode).
- Duplicate and hreflang checks only cover the pages in the run.
- The `insecure-link` check is not covered by the tests (the fixture server is plain http).
