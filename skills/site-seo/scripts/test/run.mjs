#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Tobias Haas
//
// Test runner for seo-check.mjs: serves the fixture site on a random local port and checks
// findings, consistency checks against the brand fixture, output files and exit codes.
// Usage: node scripts/test/run.mjs

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, '..', 'seo-check.mjs');
const fixtures = path.join(here, 'fixtures');
const brandFile = path.join(fixtures, 'brand.md');

function run(args, cwd = here) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [cli, ...args], { cwd });
    let stdout = '', stderr = '';
    p.stdout.on('data', (d) => { stdout += d; });
    p.stderr.on('data', (d) => { stderr += d; });
    p.on('close', (status) => {
      let json = null;
      if (args.includes('json') && stdout) { try { json = JSON.parse(stdout); } catch {} }
      resolve({ status, stdout, stderr, json });
    });
  });
}
// Reads the first chunk, then closes the pipe, as `| head -1` does.
function runHead(args) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [cli, ...args], { cwd: here });
    let stderr = '';
    p.stderr.on('data', (d) => { stderr += d; });
    p.stdout.once('data', () => p.stdout.destroy());
    p.on('close', (status) => resolve({ status, stderr }));
  });
}

let failed = 0, passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`ok    ${name}`); }
  catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

// ---------------- fixture server ----------------
const root = path.join(fixtures, 'site');
const requests = [];
const server = http.createServer((req, res) => {
  const origin = `http://${req.headers.host}`;
  const pathname = decodeURIComponent(new URL(req.url, origin).pathname);
  requests.push({ method: req.method, path: pathname, ua: req.headers['user-agent'] });
  if (pathname === '/moved/') { res.writeHead(301, { location: '/clean/' }); res.end(); return; }
  // A page whose canonical points to another path of the fixture site: /canon/clean/ to /clean/
  const canon = pathname.match(/^\/canon\/([\w-]+)\/$/);
  if (canon) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Variante der Seite ${canon[1]}</title><link rel="canonical" href="${origin}/${canon[1]}/"></head><body><main><h1>Variante der Seite ${canon[1]}</h1><p>Derselbe Inhalt unter einer zweiten Adresse.</p></main></body></html>`);
    return;
  }
  const bulk = pathname.match(/^\/bulk\/(\d+)\/$/);
  if (bulk) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Leistung ${bulk[1]}</title></head><body><main><h1>Leistung ${bulk[1]}</h1><p>Beschreibung der Leistung ${bulk[1]}.</p><img src="/media/bild-${bulk[1]}.jpg"></main></body></html>`);
    return;
  }
  let file = path.join(root, pathname);
  if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) { res.writeHead(404, { 'content-type': 'text/html' }); res.end('<h1>Not found</h1>'); return; }
  const body = fs.readFileSync(file, 'utf8').replaceAll('{{origin}}', origin);
  res.writeHead(200, { 'content-type': file.endsWith('.txt') ? 'text/plain' : 'text/html; charset=utf-8' });
  res.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const S = `http://127.0.0.1:${server.address().port}`;
const fast = ['--delay', '0', '--no-out'];
const PAGES = ['clean', 'bad-head', 'dup-a', 'dup-b', 'jsonld-syntax', 'local', 'faq', 'product', 'breadcrumb', 'en', 'de', 'anchors', 'footer-phone', 'event', 'private'].map((p) => `${S}/${p}/`);

// ---------------- usage errors ----------------
const noUrl = await run([]);
test('no URL: exit 1 with usage', () => assert(noUrl.status === 1 && /no URL/.test(noUrl.stderr), `status ${noUrl.status}, ${noUrl.stderr}`));
const badFormat = await run([`${S}/clean/`, '--format', 'xml']);
test('bad --format: exit 1', () => assert(badFormat.status === 1 && /--format/.test(badFormat.stderr), `status ${badFormat.status}`));
const ftp = await run(['ftp://example.org/']);
test('non-http URL: exit 1', () => assert(ftp.status === 1, `status ${ftp.status}`));
// An address that is turned down is named in the error, unless it may hold a login.
test('non-http URL: named in the error line', () => assert(/not an http\(s\) URL: ftp:\/\/example\.org\//.test(ftp.stderr), ftp.stderr.split('\n')[0]));
for (const bad of ['ftp://demo:s3cret@example.com/x', 'https://demo:s3cret@example.com:99999/', 'demo:s3cret@example.com', 'https://demo:s3/cret@example.com/']) {
  const turned = await run([bad, '--no-out']);
  test(`turned-down address with a login is not echoed back: ${bad.replace('s3', 'x')}`, () => {
    assert(turned.status === 1 && /not an http\(s\) URL/.test(turned.stderr), `status ${turned.status}, ${turned.stderr.split('\n')[0]}`);
    assert(!/s3|cret/.test(turned.stdout + turned.stderr), `the password is in the output: ${turned.stderr.split('\n')[0]}`);
  });
}
const badInv = await run(['--from-inventory', path.join(here, 'missing.json')]);
test('missing inventory file: exit 1', () => assert(badInv.status === 1 && /inventory/.test(badInv.stderr), `status ${badInv.status}`));

// ---------------- full run ----------------
requests.length = 0;
const r = await run([...PAGES, `${S}/moved/`, `${S}/gone/`, '--brand', brandFile, '--format', 'json', ...fast]);
const reqs = requests.slice();
const f = (p, check, sev) => r.json?.findings.filter((x) => x.url === `${S}${p}` && x.check === check && (!sev || x.severity === sev)) ?? [];
const has = (p, check, sev, re) => {
  const hit = f(p, check, sev).filter((x) => !re || re.test(x.detail));
  assert(hit.length, `${check}${sev ? `/${sev}` : ''}${re ? ` ${re}` : ''} not reported for ${p}: ${JSON.stringify(r.json?.findings.filter((x) => x.url === `${S}${p}`))}`);
};

test('run: exit 1 (error findings), JSON parsed', () => assert(r.status === 1 && r.json, `status ${r.status}, stderr ${r.stderr}`));
test('only GET with the seo user agent', () => assert(reqs.every((x) => x.method === 'GET' && /^website-builder-toolkit-seo\/0\.1 /.test(x.ua)), JSON.stringify(reqs.slice(0, 3))));
test('findings have url, check, severity, detail', () => assert(r.json.findings.every((x) => x.url && x.check && ['error', 'warn', 'info'].includes(x.severity) && typeof x.detail === 'string'), 'bad finding shape'));
test('clean page: no errors or warnings', () => {
  const bad = r.json.findings.filter((x) => x.url === `${S}/clean/` && x.severity !== 'info');
  assert(!bad.length, JSON.stringify(bad));
  const pg = r.json.pages.find((p) => p.url === `${S}/clean/`);
  assert(pg.canonicalSelf === true && pg.noindex === false && pg.status === 200, JSON.stringify(pg));
  assert(pg.jsonLdTypes.includes('LocalBusiness') && pg.jsonLdTypes.includes('WebSite'), JSON.stringify(pg.jsonLdTypes));
});
test('bad head: missing title, description, H1, lang, viewport, canonical', () => {
  has('/bad-head/', 'missing-title', 'error');
  has('/bad-head/', 'missing-description', 'warn');
  has('/bad-head/', 'missing-h1');
  has('/bad-head/', 'missing-lang');
  has('/bad-head/', 'missing-viewport');
  has('/bad-head/', 'missing-canonical');
});
test('duplicate title across pages, description not duplicate', () => {
  has('/dup-a/', 'duplicate-title', 'warn', /dup-b/);
  has('/dup-b/', 'duplicate-title', 'warn', /dup-a/);
  assert(!f('/dup-a/', 'duplicate-description').length, 'descriptions differ');
});
test('JSON-LD syntax error reported with block index', () => {
  has('/jsonld-syntax/', 'jsonld-syntax', 'error', /^block 2:/);
  assert(!f('/jsonld-syntax/', 'jsonld-syntax').some((x) => /^block 1/.test(x.detail)), 'block 1 is valid');
});
test('LocalBusiness subtype missing required name and address', () => {
  has('/local/', 'jsonld-required', 'error', /missing required name/);
  has('/local/', 'jsonld-required', 'error', /missing required address/);
});
test('FAQ: invisible question and answer flagged, visible one passes', () => {
  has('/faq/', 'jsonld-not-visible', 'error', /Ersatzwagen/);
  has('/faq/', 'jsonld-not-visible', 'error', /immer kostenlos/);
  assert(!f('/faq/', 'jsonld-not-visible').some((x) => /Inspektion|Stunden/.test(x.detail)), 'visible FAQ flagged');
  has('/faq/', 'jsonld-faq-eligibility', 'info');
});
test('Product: price not on page, name and rating visible', () => {
  has('/product/', 'jsonld-not-visible', 'error', /price .*"49\.99"/);
  assert(f('/product/', 'jsonld-not-visible').length === 1, JSON.stringify(f('/product/', 'jsonld-not-visible')));
  assert(!f('/product/', 'jsonld-required').length, 'Product is complete');
});
test('BreadcrumbList: valid, names visible, last item without item allowed', () => {
  const bad = r.json.findings.filter((x) => x.url === `${S}/breadcrumb/` && x.severity === 'error');
  assert(!bad.length, JSON.stringify(bad));
});
test('hreflang without return link', () => {
  has('/en/', 'hreflang-return', 'error', /de →/);
  assert(!f('/de/', 'hreflang-return').length, '/de/ has no hreflang at all');
});
test('anchors: generic, empty (aria-label counts), internal nofollow', () => {
  has('/anchors/', 'generic-anchor', 'warn', /3 link/);
  has('/anchors/', 'empty-anchor', 'error', /1 link/);
  has('/anchors/', 'internal-nofollow', 'warn', /\/en\//);
  // the fixture server is plain http, so http links are not mixed content here
  assert(!f('/anchors/', 'insecure-link').length, 'insecure-link on an http page');
});
test('anchors page: heading skip, empty heading, image alt, file name', () => {
  has('/anchors/', 'heading-skip', 'warn', /h2 → h4/);
  has('/anchors/', 'empty-heading', 'warn');
  has('/anchors/', 'image-alt', 'error', /1 image/);
  has('/anchors/', 'image-dimensions', 'info');
  has('/anchors/', 'image-filename', 'info', /2 image/);
});
test('brand: footer phone, street and JSON-LD name differ', () => {
  has('/footer-phone/', 'nap-mismatch', 'warn', /footer\/contact phone "07721 654321".*\+49 7721 123456/);
  has('/footer-phone/', 'nap-mismatch', 'warn', /footer\/contact street "Bahnhofstraße 3"/);
  has('/footer-phone/', 'nap-mismatch', 'warn', /name "Andere Firma AG"/);
  const nap = f('/footer-phone/', 'nap-mismatch');
  assert(!nap.some((x) => /telephone|streetAddress|postalCode|999999/.test(x.detail)), `matching values or fax flagged: ${JSON.stringify(nap)}`);
});
test('brand: values read from profile', () => {
  const b = r.json.brand;
  assert(b.name === 'Muster Werkstatt GmbH' && b.phones.length === 1 && b.streets[0] === 'Hauptstraße 12' && b.postalCodes[0] === '78050', JSON.stringify(b));
});
// English addresses: number before the street name, UK postcodes, US ZIP codes after the state.
const brandEn = path.join(fixtures, 'brand-en.md');
const en = await run([`${S}/en-address/`, `${S}/en-address-off/`, '--brand', brandEn, '--format', 'json', ...fast]);
const enNap = (page) => en.json.findings.filter((x) => x.url.endsWith(page) && x.check === 'nap-mismatch');
test('brand, English: streets number first, UK postcode and US ZIP read from the profile', () => {
  const b = en.json.brand;
  assert(b.streets.includes('7 Orchard Row') && b.streets.includes('1600 Bayview Avenue') && b.postalCodes.includes('ZX4 7QT') && b.postalCodes.includes('62704'), JSON.stringify(b));
});
test('brand, English: matching footer and JSON-LD pass, a different number, street or postcode is reported', () => {
  assert(enNap('/en-address/').length === 0, JSON.stringify(enNap('/en-address/')));
  const off = enNap('/en-address-off/').map((x) => x.detail).join('\n');
  assert(/footer\/contact street "9 Orchard Row"/.test(off) && /footer\/contact postal code "ZX4 7QB"/.test(off) && /streetAddress "9 Orchard Row"/.test(off) && /postalCode "ZX4 7QB"/.test(off), off);
});
test('Event date and job title visible; JobPosting requirements', () => {
  assert(!f('/event/', 'jsonld-not-visible').length, JSON.stringify(f('/event/', 'jsonld-not-visible')));
  has('/event/', 'jsonld-required', 'error', /JobPosting is missing required datePosted/);
  has('/event/', 'jsonld-required', 'error', /jobLocation.*addressCountry/);
});
test('robots.txt disallow: reported, not fetched', () => {
  has('/private/', 'robots-txt', 'warn');
  assert(!reqs.some((x) => x.path === '/private/'), '/private/ requested');
});
test('redirect and 404 reported', () => {
  has('/moved/', 'redirect', 'info');
  has('/gone/', 'status', 'error', /404/);
});

// ---------------- structured data that is on the page, links named by an icon, canonical targets ----------------
const on = await run(['visible', 'dates', 'dates-es', 'breadcrumb-icons', 'anchors-named'].map((p) => `${S}/${p}/`).concat('--no-brand', '--format', 'json', ...fast));
const onPage = (p, check) => on.json?.findings.filter((x) => x.url === `${S}${p}` && x.check === check) ?? [];
test('numbers next to each other are read one by one: price after an article number, a year or an old price, rating next to the count', () => {
  const nv = onPage('/visible/', 'jsonld-not-visible');
  assert(nv.length === 1 && /product price .*"17\.25"/.test(nv[0].detail), JSON.stringify(nv));
});
test('a name split by a soft hyphen, <wbr> or an inline element is visible', () => assert(!onPage('/visible/', 'jsonld-not-visible').some((x) => /name/.test(x.detail)), JSON.stringify(onPage('/visible/', 'jsonld-not-visible'))));
test('event date: zero-padded day, range, ordinal, two-digit year, second occurrence; a month alone is not the day', () => {
  const nv = onPage('/dates/', 'jsonld-not-visible');
  assert(nv.length === 1 && /event startDate .*"2027-07-20"/.test(nv[0].detail), JSON.stringify(nv));
});
test('event date: the month in the language of the page', () => assert(!onPage('/dates-es/', 'jsonld-not-visible').length, JSON.stringify(onPage('/dates-es/', 'jsonld-not-visible'))));
test('breadcrumb entry that is an icon: aria-label, image alt and svg title name it, a hidden svg does not', () => {
  const nv = onPage('/breadcrumb-icons/', 'jsonld-not-visible');
  assert(nv.length === 1 && /breadcrumb name .*"Angebote"/.test(nv[0].detail), JSON.stringify(nv));
});
test('empty-anchor: svg aria-label, svg title and aria-labelledby name a link; a hidden svg and a missing id do not', () => {
  const empty = onPage('/anchors-named/', 'empty-anchor');
  assert(empty.length === 1 && /^2 link\(s\)/.test(empty[0].detail) && /: \/de\/, \/en\/$/.test(empty[0].detail), JSON.stringify(empty));
  const generic = onPage('/anchors-named/', 'generic-anchor');
  assert(generic.length === 1 && /1 link.*"Mehr" → \/dup-a\//.test(generic[0].detail), JSON.stringify(generic));
});
{
  const ct = (res, p) => res.json?.findings.filter((x) => x.url === `${S}${p}` && x.check === 'canonical-target') ?? [];
  const orders = [['moved', 'clean', 'canon/clean'], ['clean', 'moved', 'canon/clean'], ['canon/clean', 'moved'], ['moved', 'canon/clean']];
  const runs = [];
  for (const o of orders) runs.push(await run([...o.map((p) => `${S}/${p}/`), '--no-brand', '--format', 'json', ...fast]));
  test('canonical-target: a target that another URL redirects to is no redirect, in any order of the URLs', () => {
    runs.forEach((res, i) => assert(res.json && !ct(res, '/canon/clean/').length, `${orders[i].join(', ')}: ${JSON.stringify(ct(res, '/canon/clean/'))}`));
  });
  const bad = await run([...['canon/moved', 'moved', 'canon/private', 'private', 'canon/gone', 'gone'].map((p) => `${S}/${p}/`), '--no-brand', '--format', 'json', ...fast]);
  test('canonical-target: a target that redirects, is blocked by robots.txt or answers 404 is an error with its reason', () => {
    const one = (p, re) => { const hit = ct(bad, p); assert(hit.length === 1 && hit[0].severity === 'error' && re.test(hit[0].detail), `${p}: ${JSON.stringify(hit)}`); };
    one('/canon/moved/', /\/moved\/ redirects to .*\/clean\/$/);
    one('/canon/private/', /\/private\/ is blocked by robots\.txt \(\/private\/\)$/);
    one('/canon/gone/', /\/gone\/ answers HTTP 404$/);
  });
}

{
  const hits = [];
  const srv = await new Promise((ok) => { const s = http.createServer((q, a) => { hits.push(q.url);
    if (q.url === '/robots.txt') { a.end('User-agent: *\nDisallow: /\n\nUser-agent: website-builder-toolkit-seo\nDisallow: /private/\n'); return; }
    a.writeHead(200, { 'content-type': 'text/html' }); a.end('<!doctype html><title>Open</title><h1>Open</h1>'); }); s.listen(0, '127.0.0.1', () => ok(s)); });
  const o = `http://127.0.0.1:${srv.address().port}`;
  await run([`${o}/open/`, `${o}/private/`, '--no-brand', ...fast]);
  test('robots.txt: the own group applies alone, * is ignored', () => assert(hits.includes('/open/') && !hits.includes('/private/'), JSON.stringify(hits)));
  srv.close();
}

// ---------------- formats ----------------
const text = await run([`${S}/clean/`, `${S}/bad-head/`, '--no-brand', ...fast]);
test('text format: grouped by page and check, summary', () => {
  assert(text.status === 1, `status ${text.status}`);
  assert(text.stdout.includes(`${S}/bad-head/`) && /\n  Head\n/.test(text.stdout) && /error missing-title/.test(text.stdout) && /Summary by check/.test(text.stdout), text.stdout);
});
const clean = await run([`${S}/clean/`, '--brand', brandFile, '--format', 'md', ...fast]);
test('clean page alone: exit 0, markdown', () => assert(clean.status === 0 && clean.stdout.startsWith('# SEO check'), `status ${clean.status}\n${clean.stdout}`));

// ---------------- robustness ----------------
const tel = await run([`${S}/tel-malformed/`, '--no-brand', '--format', 'json', ...fast]);
test('malformed escape in a tel: link: the run completes', () => assert(tel.json?.pages.length === 1 && !/URIError/.test(tel.stderr), `status ${tel.status}\n${tel.stderr}`));
const bulkArgs = [...Array.from({ length: 150 }, (_, i) => `${S}/bulk/${i + 1}/`), '--no-brand', '--format', 'json', ...fast];
const bulk = await run(bulkArgs);
test('a report larger than the pipe buffer arrives whole', () => {
  assert(bulk.json?.pages.length === 150, `JSON cut or broken at ${bulk.stdout.length} bytes, status ${bulk.status}`);
  assert(bulk.stdout.length > 200000, `only ${bulk.stdout.length} bytes: the test needs more than the pipe buffer`);
  assert(bulk.status === 1 && /150 page\(s\)/.test(bulk.stderr), `status ${bulk.status}, ${bulk.stderr}`);
});
const head = await runHead(bulkArgs);
test('a reader that closes the pipe early: same exit code, no stack trace', () => {
  assert(head.status === bulk.status, `status ${head.status}, full run ${bulk.status}`);
  assert(!/EPIPE|\n\s+at /.test(head.stderr) && /150 page\(s\)/.test(head.stderr), head.stderr);
});

// ---------------- data folder, brand auto-detect, inventory input ----------------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-check-'));
fs.mkdirSync(path.join(tmp, 'website-builder'));
fs.copyFileSync(brandFile, path.join(tmp, 'website-builder', 'brand.md'));
const inv = path.join(tmp, 'inventory.json');
fs.writeFileSync(inv, JSON.stringify({ tool: 'inventory', pages: [
  { url: `${S}/footer-phone/`, status: 200, redirectHops: 0, contentType: 'text/html', canonicalisedTo: null },
  { url: `${S}/moved/`, status: 200, redirectHops: 1, contentType: 'text/html', canonicalisedTo: null },
  { url: `${S}/gone/`, status: 404, redirectHops: 0, contentType: 'text/html', canonicalisedTo: null },
] }));
const d = await run(['--from-inventory', inv, '--delay', '0', '--format', 'json'], tmp);
test('inventory input: only 200 HTML pages without redirect', () => assert(d.json && d.json.pages.length === 1 && d.json.pages[0].url === `${S}/footer-phone/`, JSON.stringify(d.json?.pages)));
test('data folder: brand auto-detected, report written', () => {
  assert(d.json.brand?.name === 'Muster Werkstatt GmbH', JSON.stringify(d.json.brand));
  const dirs = fs.readdirSync(path.join(tmp, 'website-builder', 'reports'));
  assert(dirs.length === 1 && /^\d{4}-\d{2}-\d{2}-seo$/.test(dirs[0]), JSON.stringify(dirs));
  const out = path.join(tmp, 'website-builder', 'reports', dirs[0]);
  assert(fs.existsSync(path.join(out, 'report.md')) && fs.existsSync(path.join(out, 'seo-check.json')), fs.readdirSync(out).join(', '));
});
// Report folders: one URL gets a folder with the page in its name, several URLs and an inventory <date>-seo, and a run
// that finds its name taken writes next to it.
const reports = path.join(tmp, 'website-builder', 'reports');
const day = fs.readdirSync(reports)[0].slice(0, 10);
const firstReport = fs.readFileSync(path.join(reports, `${day}-seo`, 'seo-check.json'), 'utf8');
const onePage = await run([`${S}/clean/`, '--delay', '0', '--format', 'json'], tmp);
const onePageAgain = await run([`${S}/clean/`, '--delay', '0', '--format', 'json'], tmp);
const twoPages = await run([`${S}/clean/`, `${S}/footer-phone/`, '--delay', '0', '--format', 'json'], tmp);
test('report folder: one URL writes <date>-<page>-seo, a second run of it <name>-02', () => {
  assert(path.basename(onePage.json.outDir) === `${day}-127-0-0-1-clean-seo`, `outDir ${onePage.json.outDir}`);
  assert(path.basename(onePageAgain.json.outDir) === `${day}-127-0-0-1-clean-seo-02`, `outDir ${onePageAgain.json.outDir}`);
  for (const r of [onePage, onePageAgain]) assert(fs.readdirSync(r.json.outDir).sort().join() === 'report.md,seo-check.json', fs.readdirSync(r.json.outDir).join());
});
test('report folder: several URLs write <date>-seo, next to the report of the earlier run', () => {
  assert(path.basename(twoPages.json.outDir) === `${day}-seo-02`, `outDir ${twoPages.json.outDir}`);
  assert(fs.readFileSync(path.join(reports, `${day}-seo`, 'seo-check.json'), 'utf8') === firstReport, 'the first report was changed');
  assert(fs.readdirSync(reports).length === 4, fs.readdirSync(reports).join());
});
// With --out the folder is the user's choice: the run writes into it, also a second time.
const named = path.join(tmp, 'named');
await run([`${S}/clean/`, '--delay', '0', '--format', 'json', '--out', named], tmp);
const namedAgain = await run([`${S}/footer-phone/`, '--delay', '0', '--format', 'json', '--out', named], tmp);
test('report folder: --out writes into the named folder every time', () => {
  assert(namedAgain.json.outDir === named && !fs.existsSync(`${named}-02`), `outDir ${namedAgain.json.outDir}`);
  assert(JSON.parse(fs.readFileSync(path.join(named, 'seo-check.json'), 'utf8')).pages[0].url === `${S}/footer-phone/`, 'the named folder holds the last run');
});

// ---------------- login in the address ----------------
// A staging copy behind HTTP Basic auth: the login is sent as a header, to that origin only, and no output names it.
const basic = `Basic ${Buffer.from('demo:s3cret!').toString('base64')}`;
const page = (title) => `<!doctype html><html lang="en"><head><title>${title}</title></head><body><h1>${title}</h1>`;
const elsewhereHits = [], stagingHits = [];
const elsewhere = await new Promise((r) => { const s = http.createServer((q, a) => { elsewhereHits.push(q.headers.authorization); a.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); a.end(page('Elsewhere')); }); s.listen(0, '127.0.0.1', () => r(s)); });
const staging = await new Promise((r) => { const s = http.createServer((q, a) => {
  stagingHits.push({ url: q.url, auth: q.headers.authorization });
  if (q.headers.authorization !== basic) { a.writeHead(401, { 'www-authenticate': 'Basic realm="staging"' }); a.end('login needed'); return; }
  if (q.url === '/away/') { a.writeHead(302, { location: `http://127.0.0.1:${elsewhere.address().port}/landing/` }); a.end(); return; }
  if (q.url === '/robots.txt') { a.writeHead(404); a.end(); return; }
  a.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  a.end(page('Staging'));
}); s.listen(0, '127.0.0.1', () => r(s)); });
const G = `127.0.0.1:${staging.address().port}`;
const withLogin = await run([`http://demo:s3cret%21@${G}/page/`, `http://demo:s3cret%21@${G}/away/`, '--delay', '0', '--format', 'json'], tmp);
const hitsWithLogin = [...stagingHits];
const noLogin = await run([`http://${G}/page/`, '--delay', '0', '--format', 'json', '--no-out']);
test('login in the address: sent as a header, the page is read', () => {
  const [p, away] = withLogin.json?.pages ?? [];
  assert(p?.url === `http://${G}/page/` && p.status === 200 && p.title === 'Staging', JSON.stringify(p));
  assert(away?.status === 200 && away.title === 'Elsewhere', JSON.stringify(away));
  assert(hitsWithLogin.some((h) => h.url === '/robots.txt') && hitsWithLogin.every((h) => h.auth === basic), `robots.txt and the pages are asked for with the login: ${JSON.stringify(hitsWithLogin.map((h) => [h.url, Boolean(h.auth)]))}`);
});
test('login in the address: not sent to another origin', () => assert(elsewhereHits.length >= 1 && elsewhereHits.every((h) => h === undefined), JSON.stringify(elsewhereHits)));
test('login in the address: in no output and no file', () => {
  const dir = withLogin.json.outDir;
  const all = withLogin.stdout + withLogin.stderr + fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('');
  assert(fs.readdirSync(dir).length === 2 && !/s3cret|demo[:@]/.test(all), `the login is in the output: ${all.match(/.{0,60}(?:s3cret|demo[:@]).{0,30}/)}`);
});
test('without the login the page answers 401 and the run says so', () => assert(noLogin.status === 1 && noLogin.json.findings.some((f) => f.check === 'status' && f.detail === 'HTTP 401'), JSON.stringify(noLogin.json?.findings)));
staging.close();
elsewhere.close();
fs.rmSync(tmp, { recursive: true, force: true });

server.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
