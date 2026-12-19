#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Tobias Haas
//
// Test runner for inventory.mjs: serves two fixture sites on random local ports (one with
// robots.txt, sitemap index and deliberate problems, one without sitemap) and three small
// sites defined below (limits of the crawler, trailing slashes and redirects, a large report),
// and checks the inventory, findings, output files and exit codes.
// Usage: node scripts/test/run.mjs

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, '..', 'inventory.mjs');
const fixtures = path.join(here, 'fixtures');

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

let failed = 0, passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`ok    ${name}`); }
  catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

// ---------------- fixture servers ----------------
const TYPES = { '.html': 'text/html; charset=utf-8', '.xml': 'application/xml', '.txt': 'text/plain' };
const requests = [];
function serve(root) {
  const routesFile = path.join(root, '_routes.json');
  const routes = fs.existsSync(routesFile) ? JSON.parse(fs.readFileSync(routesFile, 'utf8')) : {};
  const server = http.createServer((req, res) => {
    const origin = `http://${req.headers.host}`;
    const pathname = decodeURIComponent(new URL(req.url, origin).pathname);
    requests.push({ root: path.basename(root), method: req.method, path: pathname, url: req.url, ua: req.headers['user-agent'] });
    const route = routes[pathname];
    if (route) { res.writeHead(route.status, { location: route.location }); res.end(); return; }
    let file = path.join(root, pathname);
    if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file) || path.basename(file).startsWith('_')) { res.writeHead(404, { 'content-type': 'text/html' }); res.end('<h1>Not found</h1>'); return; }
    const body = fs.readFileSync(file, 'utf8').replaceAll('{{origin}}', origin);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));
}
const serverA = await serve(path.join(fixtures, 'site-a'));
const serverB = await serve(path.join(fixtures, 'site-b'));
const A = `http://127.0.0.1:${serverA.address().port}`;
const B = `http://127.0.0.1:${serverB.address().port}`;
const fast = ['--delay', '0', '--no-out'];

// ---------------- usage errors ----------------
const noUrl = await run([]);
test('no URL: exit 1 with usage', () => assert(noUrl.status === 1 && /no URL/.test(noUrl.stderr), `status ${noUrl.status}, ${noUrl.stderr}`));
const badFormat = await run([`${A}/`, '--format', 'xml']);
test('bad --format: exit 1', () => assert(badFormat.status === 1 && /--format/.test(badFormat.stderr), `status ${badFormat.status}`));
const badMax = await run([`${A}/`, '--max', '0']);
test('bad --max: exit 1', () => assert(badMax.status === 1, `status ${badMax.status}`));
const ftp = await run(['ftp://example.org/']);
test('non-http URL: exit 1', () => assert(ftp.status === 1, `status ${ftp.status}`));
// An address that is turned down is named in the error, unless it may hold a login.
test('non-http URL: named in the error line', () => assert(/is not an http\(s\) URL: ftp:\/\/example\.org\//.test(ftp.stderr), ftp.stderr.split('\n')[0]));
for (const bad of [['ftp://demo:s3cret@example.com/x'], ['https://demo:s3cret@example.com:99999/'], ['demo:s3cret@example.com'], ['http://127.0.0.1:9/', '--sitemap', 'ftp://demo:s3cret@example.com/sitemap.xml']]) {
  const turned = await run([...bad, '--no-out']);
  test(`turned-down address with a login is not echoed back: ${bad.join(' ').replace('s3', 'x')}`, () => {
    assert(turned.status === 1 && /is not an http\(s\) URL/.test(turned.stderr), `status ${turned.status}, ${turned.stderr.split('\n')[0]}`);
    assert(!/s3|cret/.test(turned.stdout + turned.stderr), `the password is in the output: ${turned.stderr.split('\n')[0]}`);
  });
}

// Start URL that cannot be fetched: closed port
const closed = http.createServer();
await new Promise((r) => closed.listen(0, '127.0.0.1', r));
const deadPort = closed.address().port;
await new Promise((r) => closed.close(r));
const dead = await run([`http://127.0.0.1:${deadPort}/`, ...fast]);
test('unreachable start URL: exit 1', () => assert(dead.status === 1 && /could not be fetched/.test(dead.stderr), `status ${dead.status}, ${dead.stderr}`));
const start404 = await run([`${A}/gone/`, ...fast]);
test('start URL 404: exit 1', () => assert(start404.status === 1, `status ${start404.status}`));

// ---------------- site A: sitemap index, robots, problems ----------------
requests.length = 0;
const a = await run([`${A}/`, '--format', 'json', ...fast]);
const reqA = requests.slice();
const page = (p) => a.json?.pages.find((r) => r.url === `${A}${p}`);
const findings = (check) => a.json?.findings.filter((f) => f.check === check) ?? [];
const hasUrl = (check, p, sev) => {
  const hit = findings(check).filter((f) => (!sev || f.severity === sev) && f.urls.some((u) => u === `${A}${p}` || u.startsWith(`${A}${p} `)));
  assert(hit.length, `${check}${sev ? `/${sev}` : ''} not reported for ${p}: ${JSON.stringify(findings(check))}`);
};

test('site A: exit 0, JSON parsed', () => assert(a.status === 0 && a.json, `status ${a.status}, stderr ${a.stderr}`));
test('site A: sitemap index followed', () => {
  assert(a.json.sitemaps.some((s) => s.type === 'index') && a.json.sitemaps.some((s) => s.type === 'urlset' && s.urls === 11), JSON.stringify(a.json.sitemaps));
  assert(a.json.summary.sitemapUrls === 11, `sitemapUrls ${a.json.summary.sitemapUrls}`);
});
test('site A: lastmod from sitemap', () => assert(page('/about/')?.sitemapLastmod === '2026-10-01', JSON.stringify(page('/about/'))));
test('site A: robots.txt rule applied, /private/ never requested', () => {
  assert(!reqA.some((r) => r.path.startsWith('/private/')), 'private requested');
  assert(a.json.blocked.includes(`${A}/private/area/`), JSON.stringify(a.json.blocked));
  hasUrl('sitemap-blocked', '/private/area/', 'warn');
});
test('site A: other bot group ignored', () => assert(page('/about/'), 'about missing: Disallow: / of another bot applied'));
test('site A: only GET with the tool user agent', () => assert(reqA.every((r) => r.method === 'GET' && /^website-builder-toolkit-inventory\/0\.1 /.test(r.ua)), JSON.stringify(reqA.slice(0, 3))));
test('site A: unsafe query link not fetched', () => assert(!reqA.some((r) => /add-to-cart/.test(r.url)) && a.json.skippedUnsafe.some((u) => /add-to-cart/.test(u)), JSON.stringify(a.json.skippedUnsafe)));
test('site A: /about and /about/#team normalised to /about/', () => {
  assert(!a.json.pages.some((r) => r.url === `${A}/about`), '/about without slash kept');
  assert(a.json.slashConvention === 'slash', a.json.slashConvention);
});
test('site A: query variant with canonical folded into canonical', () => {
  const q = page('/about/?ref=home');
  assert(q && q.canonicalisedTo === `${A}/about/`, JSON.stringify(q));
  assert(!findings('duplicate-title').some((f) => f.urls.includes(`${A}/about/?ref=home`)), 'query variant in duplicate titles');
});
test('site A: duplicate title', () => {
  const f = findings('duplicate-title');
  assert(f.length === 1 && f[0].urls.includes(`${A}/about/`) && f[0].urls.includes(`${A}/services/web/`) && f[0].urls.length === 2, JSON.stringify(f));
});
test('site A: missing H1', () => hasUrl('missing-h1', '/contact/', 'warn'));
test('site A: multiple H1', () => hasUrl('multiple-h1', '/services/', 'warn'));
test('site A: redirect chain of 2 recorded', () => {
  const r = page('/old-page/');
  assert(r && r.redirectHops === 2 && r.status === 200 && r.finalUrl === `${A}/about/`, JSON.stringify(r));
  assert(r.redirectChain[0].status === 301 && r.redirectChain[1].status === 302, JSON.stringify(r.redirectChain));
  hasUrl('redirect-chain', '/old-page/', 'warn');
});
test('site A: 404 in sitemap is an error', () => {
  assert(page('/gone/')?.status === 404, JSON.stringify(page('/gone/')));
  hasUrl('status', '/gone/', 'error');
});
test('site A: orphan page', () => {
  hasUrl('orphan', '/orphan/', 'warn');
  const urls = findings('orphan').flatMap((f) => f.urls);
  assert(urls.length === 1, `unexpected orphans: ${JSON.stringify(urls)}`);
});
test('site A: noindex in sitemap is an error', () => { assert(page('/noindex/')?.noindex === true, 'noindex not parsed'); hasUrl('noindex-in-sitemap', '/noindex/', 'error'); });
test('site A: deep page at 4 clicks', () => {
  assert(page('/level1/level2/level3/level4/')?.clickDepth === 4, JSON.stringify(page('/level1/level2/level3/level4/')?.clickDepth));
  hasUrl('click-depth', '/level1/level2/level3/level4/', 'warn');
  assert(!findings('click-depth').some((f) => f.urls.some((u) => u.startsWith(`${A}/level1/level2/level3/ `))), 'level3 flagged');
});
test('site A: level pages found by links, not in sitemap', () => {
  assert(page('/level1/')?.source === 'link' && page('/level1/').inSitemap === false, JSON.stringify(page('/level1/')));
  hasUrl('not-in-sitemap', '/level1/', 'info');
});
test('site A: canonical pointing elsewhere', () => hasUrl('canonical-elsewhere', '/contact/', 'warn'));
test('site A: home page fields', () => {
  const h = page('/');
  assert(h.title === 'Fixture home page' && h.lang === 'en' && h.h1Count === 1 && h.h1First === 'Fixture home', JSON.stringify(h));
  assert(h.h2.join(',') === 'First,Second', JSON.stringify(h.h2));
  assert(h.canonicalSelf === true, `canonicalSelf ${h.canonicalSelf}`);
  assert(h.hreflang.length === 2 && h.hreflang.some((x) => x.lang === 'de' && x.href === `${A}/de/`), JSON.stringify(h.hreflang));
  assert(h.jsonLdTypes.includes('Organization') && h.jsonLdTypes.includes('WebSite'), JSON.stringify(h.jsonLdTypes));
  assert(h.images === 2 && h.imagesWithoutAlt === 1, `${h.images}/${h.imagesWithoutAlt}`);
  assert(h.externalLinks === 1, `external ${h.externalLinks}`);
  assert(h.wordCount >= 150 && h.wordCount < 220, `wordCount ${h.wordCount} (nav, header, footer must be excluded)`);
  assert(h.outlinks.includes(`${A}/services/`) && !h.outlinks.some((u) => u.includes('#')), JSON.stringify(h.outlinks));
});
test('site A: thin page as info', () => hasUrl('thin', '/de/', 'info'));
test('site A: title length as info', () => hasUrl('title-length', '/de/', 'info'));
test('site A: URL patterns (uppercase, underscore, parameters, depth)', () => {
  hasUrl('url-uppercase', '/Upper_Case/', 'info');
  hasUrl('url-underscore', '/Upper_Case/', 'info');
  hasUrl('url-parameters', '/about/?ref=home', 'info');
  hasUrl('url-depth', '/level1/level2/level3/level4/', 'info');
});
test('site A: inbound link counts', () => assert(page('/services/web/')?.inboundInternal === 1 && page('/orphan/')?.inboundInternal === 0, `${page('/services/web/')?.inboundInternal}`));
test('site A: link graph exported', () => assert(a.json.links.some(([f, t]) => f === `${A}/services/` && t === `${A}/services/web/`), 'edge missing'));
test('site A: summary counts match findings', () => {
  for (const s of ['error', 'warn', 'info']) assert(a.json.summary[s] === a.json.findings.filter((f) => f.severity === s).length, `${s} mismatch`);
});

// --max caps the fetches
const capped = await run([`${A}/`, '--format', 'json', '--max', '3', ...fast]);
test('site A --max 3: three URLs, rest listed as not fetched', () => {
  assert(capped.status === 0 && capped.json.pages.length <= 4 && capped.json.summary.notFetched > 0, `pages ${capped.json?.pages.length}, notFetched ${capped.json?.summary.notFetched}`);
  assert(capped.json.findings.some((f) => f.check === 'max-reached'), 'max-reached missing');
});

// Explicit --sitemap
const explicit = await run([`${A}/`, '--format', 'json', '--sitemap', `${A}/sitemap-pages.xml`, ...fast]);
test('site A --sitemap: explicit sitemap used', () => assert(explicit.json?.sitemaps.length === 1 && explicit.json.sitemaps[0].url === `${A}/sitemap-pages.xml` && explicit.json.summary.sitemapUrls === 11, JSON.stringify(explicit.json?.sitemaps)));

// ---------------- site B: no sitemap, crawl fallback ----------------
const b = await run([`${B}/`, '--format', 'json', ...fast]);
const pb = (p) => b.json?.pages.find((r) => r.url === `${B}${p}`);
test('site B: exit 0, crawled by links', () => {
  assert(b.status === 0 && b.json, `status ${b.status}, ${b.stderr}`);
  assert(b.json.summary.sitemapUrls === 0 && b.json.findings.some((f) => f.check === 'no-sitemap'), 'no-sitemap missing');
  assert(['/', '/a', '/b', '/c'].every((p) => pb(p)?.status === 200), JSON.stringify(b.json.pages.map((r) => r.url)));
  assert(b.json.pages.length === 4, `pages ${b.json.pages.length}`);
});
test('site B: no-slash convention kept', () => assert(b.json.slashConvention === 'noslash', b.json.slashConvention));
test('site B: click depth from links', () => assert(pb('/')?.clickDepth === 0 && pb('/a')?.clickDepth === 1 && pb('/c')?.clickDepth === 2, JSON.stringify(b.json.pages.map((r) => [r.url, r.clickDepth]))));
test('site B: no orphan findings without a sitemap', () => assert(!b.json.findings.some((f) => f.check === 'orphan'), 'orphan reported'));
test('site B: robots.txt missing is fine', () => assert(b.json.robots.found === false && b.json.robots.status === 404, JSON.stringify(b.json.robots)));

// ---------------- output files ----------------
const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'inventory-test-'));
fs.mkdirSync(path.join(proj, 'website-builder'));
const d = new Date();
const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const inProj = await run([`${A}/`, '--delay', '0'], proj);
const outDir = path.join(proj, 'website-builder', 'structure', `inventory-${today}`);
test('data folder: default output folder written', () => {
  assert(inProj.status === 0, `status ${inProj.status}, ${inProj.stderr}`);
  for (const f of ['inventory.csv', 'inventory.json', 'report.md']) assert(fs.existsSync(path.join(outDir, f)), `${f} missing in ${outDir}`);
});
test('data folder: CSV has BOM, stable header, one row per URL', () => {
  const csv = fs.readFileSync(path.join(outDir, 'inventory.csv'), 'utf8');
  assert(csv.charCodeAt(0) === 0xfeff, 'no BOM');
  const lines = csv.slice(1).trim().split('\r\n');
  assert(lines[0].startsWith('url,source,in_sitemap,sitemap_lastmod,status,final_url,redirect_hops'), lines[0]);
  const j = JSON.parse(fs.readFileSync(path.join(outDir, 'inventory.json'), 'utf8'));
  assert(lines.length - 1 === j.pages.length, `${lines.length - 1} rows vs ${j.pages.length} pages`);
});
test('data folder: report.md sections', () => {
  const md = fs.readFileSync(path.join(outDir, 'report.md'), 'utf8');
  for (const h of ['## Summary', '### Errors', '### Warnings', '### Info', '## URL tree', '## Click depth']) assert(md.includes(h), `${h} missing`);
  assert(/\| 4 \| 1 \|/.test(md), 'depth 4 row missing in histogram');
  assert(md === inProj.stdout, 'stdout (md) differs from report.md');
});
const noOut = path.join(proj, 'sub');
fs.mkdirSync(noOut);
const csvRun = await run([`${B}/`, '--format', 'csv', '--no-out', '--delay', '0'], noOut);
test('--no-out inside a project writes nothing; --format csv prints CSV', () => {
  assert(!fs.existsSync(path.join(proj, 'website-builder', 'structure', `inventory-${today}`, 'x')), 'unexpected');
  assert(fs.readdirSync(path.join(proj, 'website-builder', 'structure')).length === 1, 'second folder written');
  assert(csvRun.stdout.startsWith('url,source,'), csvRun.stdout.slice(0, 40));
});
const explicitOut = path.join(proj, 'custom');
await run([`${B}/`, '--out', explicitOut, '--delay', '0']);
test('--out writes to the given folder', () => assert(fs.existsSync(path.join(explicitOut, 'report.md')), 'report.md missing'));
// A second run on the same day, here of another site: its own folder, and the first inventory as it was.
const firstInventory = fs.readFileSync(path.join(outDir, 'inventory.json'), 'utf8');
const second = await run([`${B}/`, '--delay', '0', '--format', 'json'], proj);
test('data folder: a second run on that day writes inventory-<date>-02 and leaves the first one alone', () => {
  assert(second.status === 0 && second.json?.outDir === `${fs.realpathSync(outDir)}-02`, `status ${second.status}, outDir ${second.json?.outDir}`);
  assert(fs.readdirSync(path.join(proj, 'website-builder', 'structure')).sort().join() === `inventory-${today},inventory-${today}-02`, fs.readdirSync(path.join(proj, 'website-builder', 'structure')).join());
  assert(JSON.parse(fs.readFileSync(path.join(`${outDir}-02`, 'inventory.json'), 'utf8')).startUrl === `${B}/`, 'the second folder holds the second site');
  assert(fs.readFileSync(path.join(outDir, 'inventory.json'), 'utf8') === firstInventory, 'the first inventory was changed');
});
// With --out the folder is the user's choice: the run writes into it, also a second time.
const explicitAgain = await run([`${A}/`, '--out', explicitOut, '--delay', '0', '--format', 'json']);
test('--out writes into the named folder every time', () => {
  assert(explicitAgain.json?.outDir === explicitOut && !fs.existsSync(`${explicitOut}-02`), `outDir ${explicitAgain.json?.outDir}`);
  assert(JSON.parse(fs.readFileSync(path.join(explicitOut, 'inventory.json'), 'utf8')).startUrl === `${A}/`, 'the named folder holds the last run');
});
fs.rmSync(proj, { recursive: true, force: true });

// ---------------- site L: behind HTTP Basic auth ----------------
// The login in the address is sent as a header, to that origin only, and no output names it.
const basic = `Basic ${Buffer.from('demo:s3cret!').toString('base64')}`;
const doc = (title) => `<!doctype html><html lang="en"><head><title>${title}</title></head><body><h1>${title}</h1>`;
const otherHits = [];
const other = await new Promise((r) => { const s = http.createServer((q, a) => { otherHits.push(q.headers.authorization); a.writeHead(200, { 'content-type': 'text/html' }); a.end(doc('Other')); }); s.listen(0, '127.0.0.1', () => r(s)); });
const O = `http://127.0.0.1:${other.address().port}`;
const siteL = await new Promise((r) => { const s = http.createServer((q, a) => {
  if (q.headers.authorization !== basic) { a.writeHead(401, { 'www-authenticate': 'Basic realm="staging"' }); a.end('login needed'); return; }
  if (q.url === '/away/') { a.writeHead(302, { location: `${O}/landing/` }); a.end(); return; }
  if (q.url === '/robots.txt' || q.url.endsWith('.xml')) { a.writeHead(404); a.end(); return; }
  a.writeHead(200, { 'content-type': 'text/html' });
  a.end(`${doc('L')}${q.url === '/' ? '<a href="/inside/">a</a><a href="/away/">b</a>' : ''}`);
}); s.listen(0, '127.0.0.1', () => r(s)); });
const L = `127.0.0.1:${siteL.address().port}`;
const projL = fs.mkdtempSync(path.join(os.tmpdir(), 'inventory-test-'));
fs.mkdirSync(path.join(projL, 'website-builder'));
const withLogin = await run([`http://demo:s3cret%21@${L}/`, '--sitemap', `${O}/sitemap.xml`, '--delay', '0', '--format', 'json'], projL);
const noLogin = await run([`http://${L}/`, ...fast]);
test('login in the address: sent as a header, the site is read', () => {
  assert(withLogin.status === 0 && withLogin.json, `status ${withLogin.status}, ${withLogin.stderr}`);
  assert(['/', '/inside/'].every((p) => withLogin.json.pages.find((r) => r.url === `http://${L}${p}`)?.status === 200), JSON.stringify(withLogin.json.pages.map((r) => [r.url, r.status])));
  assert(withLogin.json.startUrl === `http://${L}/`, withLogin.json.startUrl);
});
test('login in the address: not sent to another origin (redirect target, sitemap)', () => {
  assert(otherHits.length >= 2 && otherHits.every((h) => h === undefined), JSON.stringify(otherHits));
});
test('login in the address: in no output and no file', () => {
  const dir = withLogin.json.outDir;
  const all = withLogin.stdout + withLogin.stderr + fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('');
  assert(fs.readdirSync(dir).length === 3 && !/s3cret|demo[:@]/.test(all), `the login is in the output: ${all.match(/.{0,60}(?:s3cret|demo[:@]).{0,30}/)}`);
});
test('without the login the start page answers 401 and the run says so', () => assert(noLogin.status === 1 && /HTTP 401/.test(noLogin.stderr), `status ${noLogin.status}, ${noLogin.stderr}`));
fs.rmSync(projL, { recursive: true, force: true });
siteL.close();
other.close();

// ---------------- site C: limits of the crawler ----------------
// Foreign host on 127.0.0.1, site on localhost: different host names, same machine.
const foreignHits = [], siteHits = [];
const foreign = await new Promise((r) => { const s = http.createServer((q, a) => { foreignHits.push(q.url); a.end('<h1>Foreign</h1>'); }); s.listen(0, '127.0.0.1', () => r(s)); });
const F = `http://127.0.0.1:${foreign.address().port}`;
const siteC = await new Promise((r) => { const s = http.createServer((q, a) => {
  siteHits.push(q.url);
  const go = { '/away/': `${F}/landing/`, '/to-private/': '/private/', '/to-logout/': '/account/?action=logout', '/fine/': '/target/' }[q.url];
  if (go) { a.writeHead(302, { location: go }); a.end(); return; }
  const origin = `http://${q.headers.host}`;
  const page = (b) => { a.writeHead(200, { 'content-type': 'text/html' }); a.end(`<!doctype html><title>C</title><h1>C</h1>${b}`); };
  if (q.url === '/robots.txt') { a.end(`User-agent: *\nDisallow: /open/\n\nUser-agent: website-builder-toolkit-inventory\nDisallow: /private/\n\nSitemap: ${origin}/index.xml\nSitemap: ${F}/listed.xml\n`); return; }
  if (q.url === '/index.xml') { a.end(`<sitemapindex><sitemap><loc>${F}/child.xml</loc></sitemap><sitemap><loc>${origin}/own.xml</loc></sitemap></sitemapindex>`); return; }
  if (q.url === '/own.xml') { a.end(`<urlset><url><loc>${origin}/open/</loc></url></urlset>`); return; }
  if (q.url === '/') { page('<a href="/away/">a</a><a href="/to-private/">b</a><a href="/to-logout/">c</a><a href="/fine/">d</a><a href="/sample-page/">e</a><a href="/blog/hello-world/">f</a>'); return; }
  page('');
}); s.listen(0, 'localhost', () => r(s)); });
const C = `http://localhost:${siteC.address().port}`;
const c = await run([`${C}/`, '--format', 'json', ...fast]);
test('site C: no request to the other host (redirect, robots.txt sitemap, sitemap index)', () => assert(foreignHits.length === 0, JSON.stringify(foreignHits)));
test('site C: redirects to disallowed and logout URLs are not followed', () => assert(!siteHits.some((u) => u.startsWith('/private') || u.startsWith('/account')), JSON.stringify(siteHits)));
test('site C: the three stopped redirects are listed, not reported as errors', () => {
  const hit = c.json.findings.filter((x) => x.check === 'redirect-not-followed');
  assert(hit.length === 1 && hit[0].urls.length === 3, JSON.stringify(hit));
  assert(!c.json.findings.some((x) => x.check === 'status'), JSON.stringify(c.json.findings.filter((x) => x.check === 'status')));
});
test('site C: WordPress example page is listed, a post with a similar path is not', () => { const hit = c.json.findings.filter((x) => x.check === 'cms-example-page'); assert(hit.length === 1 && hit[0].urls.length === 1 && /\/sample-page\//.test(hit[0].urls[0]), JSON.stringify(hit)); });
test('site C: a normal redirect is still followed', () => assert(siteHits.includes('/target/'), JSON.stringify(siteHits)));
test('site C: the own robots.txt group applies alone', () => assert(siteHits.includes('/open/'), JSON.stringify(siteHits)));
foreign.close();
siteC.close();

// ---------------- site D: trailing slashes and redirects ----------------
// Strict about the trailing slash: every path exists in one spelling only, most of them without a slash.
const linksD = {
  '/': ['/about', '/pricing', '/contact', '/team', '/docs/', '/blog/', '/moved', '/promo'],
  '/about': ['/moved'], '/pricing': [], '/contact': [], '/team': [],
  '/docs/': ['/docs/setup/'], '/docs/setup/': [], '/guide/': [],
  '/blog/': ['/blog/post-1/', '/blog/post-2/'], '/blog/post-1/': [], '/blog/post-2/': [],
  '/promo?utm_source=site': ['/promo-details'], '/promo-details': [],
};
const movedD = { '/blog': '/blog/', '/moved': '/pricing', '/promo': '/promo?utm_source=site' };
const sitemapD = ['/', '/about', '/pricing', '/contact', '/team', '/guide/'];
const hitsD = [];
const siteD = await new Promise((r) => { const s = http.createServer((q, a) => {
  hitsD.push(q.url);
  const origin = `http://${q.headers.host}`;
  if (q.url === '/sitemap.xml') { a.writeHead(200, { 'content-type': 'application/xml' }); a.end(`<urlset>${sitemapD.map((p) => `<url><loc>${origin}${p}</loc></url>`).join('')}</urlset>`); return; }
  if (movedD[q.url]) { a.writeHead(301, { location: movedD[q.url] }); a.end(); return; }
  if (!linksD[q.url]) { a.writeHead(404, { 'content-type': 'text/html' }); a.end('<h1>Not found</h1>'); return; }
  a.writeHead(200, { 'content-type': 'text/html' });
  a.end(`<!doctype html><html lang="en"><title>Site D page ${q.url}</title><h1>D</h1>${linksD[q.url].map((l) => `<a href="${l}">x</a>`).join('')}</html>`);
}); s.listen(0, '127.0.0.1', () => r(s)); });
const D = `http://127.0.0.1:${siteD.address().port}`;
const dMain = await run([`${D}/`, '--format', 'json', ...fast]);
const reqD = hitsD.slice();
const dBlog = await run([`${D}/blog`, '--format', 'json', ...fast]);
const pd = (p, res = dMain) => res.json?.pages.find((r) => r.url === `${D}${p}`);
const urlsD = (check) => dMain.json?.findings.filter((f) => f.check === check).flatMap((f) => f.urls) ?? [];
test('site D: URLs are requested as linked or listed, with and without a trailing slash', () => {
  assert(dMain.status === 0 && dMain.json, `status ${dMain.status}, stderr ${dMain.stderr}`);
  for (const p of ['/about', '/pricing', '/docs/', '/docs/setup/', '/guide/', '/blog/', '/blog/post-1/', '/blog/post-2/']) assert(pd(p)?.status === 200 && pd(p).title, `${p} is not a page: ${JSON.stringify(pd(p))}`);
  // Nothing but robots.txt, the sitemap guesses and the URLs the site names (links, sitemap entries, redirect targets) may be requested or reported.
  const named = new Set(['/robots.txt', '/sitemap.xml', '/sitemap_index.xml', '/wp-sitemap.xml', ...sitemapD, ...Object.values(linksD).flat(), ...Object.values(movedD)]);
  const invented = reqD.filter((u) => !named.has(u));
  assert(!invented.length, `requested, but neither linked nor in the sitemap: ${JSON.stringify(invented)}`);
  const reported = dMain.json.findings.flatMap((f) => f.urls.map((u) => u.split(' ')[0])).filter((u) => !named.has(u.replace(D, '')));
  assert(!reported.length, `finding for a URL that is neither linked nor in the sitemap: ${JSON.stringify(reported)}`);
  assert(!urlsD('status').length, `status errors: ${JSON.stringify(urlsD('status'))}`);
});
test('site D: a redirect to the same URL keeps the page; a redirecting start URL leads to its target and on', () => {
  // /promo answers 301 to itself plus a tracking parameter: one row, the page, with the redirect recorded
  const promo = pd('/promo');
  assert(promo?.status === 200 && promo.title === 'Site D page /promo?utm_source=site', JSON.stringify(promo));
  assert(promo.redirectHops === 1 && promo.redirectChain[0].status === 301 && promo.finalUrl === `${D}/promo?utm_source=site`, JSON.stringify(promo));
  assert(urlsD('thin').some((u) => u.startsWith(`${D}/promo `)), '/promo is not checked like a page');
  assert(pd('/promo-details')?.status === 200, 'the link on /promo was not followed');
  // Start at /blog, which answers 301 to /blog/
  assert(dBlog.status === 0 && dBlog.json, `status ${dBlog.status}, stderr ${dBlog.stderr}`);
  const from = pd('/blog', dBlog), to = pd('/blog/', dBlog);
  assert(from?.redirectHops === 1 && from.redirectChain[0].status === 301 && from.finalUrl === `${D}/blog/`, JSON.stringify(from));
  assert(to?.status === 200 && to.title === 'Site D page /blog/' && to.redirectHops === 0, JSON.stringify(to));
  for (const p of ['/blog/post-1/', '/blog/post-2/']) assert(pd(p, dBlog)?.status === 200 && pd(p, dBlog).clickDepth === 1, `${p}: ${JSON.stringify(pd(p, dBlog))}`);
});
test('site D: internal links to a redirecting URL are counted and reported as linked-redirect', () => {
  assert(pd('/moved')?.redirectHops === 1 && pd('/moved').inboundInternal === 2, JSON.stringify(pd('/moved')));
  assert(urlsD('linked-redirect').includes(`${D}/moved → ${D}/pricing (2 linking page(s))`), JSON.stringify(urlsD('linked-redirect')));
  assert(pd('/pricing')?.inboundInternal === 2, `the target counts the same two pages once: ${pd('/pricing')?.inboundInternal}`);
});
siteD.close();

// ---------------- site G: both spellings answer 200 ----------------
// /x and /x/ are one page and /x names /x/ as its canonical: one row. /y and /y/ declare nothing: two rows.
const pagesG = {
  '/': { links: ['/x', '/x/', '/y', '/y/', '/gone'] },
  '/x': { canonical: '/x/', links: ['/only-from-x'] }, '/x/': { canonical: '/x/', links: [] },
  '/y': { links: [] }, '/y/': { links: [] }, '/only-from-x': { links: [] }, '/target': { links: [] },
};
const hitsG = [];
const siteG = await new Promise((r) => { const s = http.createServer((q, a) => {
  hitsG.push(q.url);
  const origin = `http://${q.headers.host}`;
  if (q.url === '/sitemap.xml') { a.writeHead(200, { 'content-type': 'application/xml' }); a.end(`<urlset><url><loc>${origin}/</loc></url><url><loc>${origin}/gone</loc></url></urlset>`); return; }
  if (q.url === '/gone') { a.writeHead(301, { location: '/target' }); a.end(); return; }
  const pg = pagesG[q.url];
  if (!pg) { a.writeHead(404, { 'content-type': 'text/html' }); a.end('<h1>Not found</h1>'); return; }
  a.writeHead(200, { 'content-type': 'text/html' });
  a.end(`<!doctype html><html lang="en"><title>Site G page ${q.url.replace(/\/$/, '') || 'home'}</title>${pg.canonical ? `<link rel="canonical" href="${origin}${pg.canonical}">` : ''}<h1>G</h1>${pg.links.map((l) => `<a href="${l}">x</a>`).join('')}</html>`);
}); s.listen(0, '127.0.0.1', () => r(s)); });
const G = `http://127.0.0.1:${siteG.address().port}`;
const gRun = await run([`${G}/`, '--format', 'json', ...fast]);
const rowG = (p) => gRun.json?.pages.find((r) => r.url === `${G}${p}`);
const urlsG = (check) => gRun.json?.findings.filter((f) => f.check === check).flatMap((f) => f.urls) ?? [];
test('site G: two spellings become one row only when one names the other as canonical', () => {
  assert(gRun.status === 0 && gRun.json, `status ${gRun.status}, stderr ${gRun.stderr}`);
  for (const p of ['/x', '/x/', '/y', '/y/']) assert(hitsG.includes(p), `${p} was not requested as linked`);
  assert(!rowG('/x') && rowG('/x/')?.status === 200, `rows: ${JSON.stringify(gRun.json.pages.map((r) => r.url))}`);
  assert(rowG('/x/').inboundInternal === 1, `the start page links both spellings, that is one linking page: ${rowG('/x/').inboundInternal}`);
  // The link that only the folded spelling carries is followed and now belongs to the kept row
  assert(rowG('/only-from-x')?.status === 200 && rowG('/only-from-x').inboundInternal === 1 && rowG('/only-from-x').clickDepth === 2, JSON.stringify(rowG('/only-from-x')));
  assert(gRun.json.links.some(([from, to]) => from === `${G}/x/` && to === `${G}/only-from-x`) && !gRun.json.links.some(([from]) => from === `${G}/x`), JSON.stringify(gRun.json.links));
  assert(rowG('/y')?.status === 200 && rowG('/y/')?.status === 200, 'without a canonical both spellings stay');
  assert(urlsG('duplicate-title').some((u) => u.includes(`${G}/y`)) && !urlsG('duplicate-title').some((u) => u.includes(`${G}/x`)), JSON.stringify(urlsG('duplicate-title')));
});
test('site G: a linked redirect is reported even when the sitemap lists the URL', () => {
  assert(rowG('/gone')?.inSitemap && rowG('/gone').redirectHops === 1, JSON.stringify(rowG('/gone')));
  assert(urlsG('linked-redirect').includes(`${G}/gone → ${G}/target (1 linking page(s))`), JSON.stringify(urlsG('linked-redirect')));
  assert(urlsG('sitemap-redirect').some((u) => u.startsWith(`${G}/gone `)), JSON.stringify(urlsG('sitemap-redirect')));
});
siteG.close();

// ---------------- site E: a report larger than a pipe buffer ----------------
// 41 pages that all link to each other, each with ten long H2: over 128 KiB as JSON and as CSV.
const PAGES_E = 40;
const longE = (i, n) => `Section ${n} of page ${i}: ${'invented filler words for a long heading '.repeat(10)}`.trim();
const siteE = await new Promise((r) => { const s = http.createServer((q, a) => {
  const i = q.url === '/' ? 0 : Number(/^\/p\/([1-9]\d*)\/$/.exec(q.url)?.[1]);
  if (!(i <= PAGES_E)) { a.writeHead(404, { 'content-type': 'text/html' }); a.end('<h1>Not found</h1>'); return; }
  a.writeHead(200, { 'content-type': 'text/html' });
  a.end(`<!doctype html><html lang="en"><title>Site E page number ${i}</title><h1>E ${i}</h1>${Array.from({ length: 10 }, (_, n) => `<h2>${longE(i, n + 1)}</h2>`).join('')}${Array.from({ length: PAGES_E }, (_, k) => `<a href="/p/${k + 1}/">x</a>`).join('')}</html>`);
}); s.listen(0, '127.0.0.1', () => r(s)); });
const E = `http://127.0.0.1:${siteE.address().port}`;
// Like run, but the reader closes the pipe after the first chunk, as `| head -1` does.
function runCut(args) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [cli, ...args], { cwd: here });
    let stderr = '';
    p.stdout.once('data', () => p.stdout.destroy());
    p.stderr.on('data', (x) => { stderr += x; });
    p.on('close', (status, signal) => resolve({ status, signal, stderr }));
  });
}
const big = await run([`${E}/`, '--format', 'json', ...fast]);
const bigCsv = await run([`${E}/`, '--format', 'csv', ...fast]);
const cut = await runCut([`${E}/`, '--format', 'json', ...fast]);
test('site E: a report over 128 KiB arrives whole through a pipe; a reader that closes the pipe ends the run quietly', () => {
  const size = (s) => Buffer.byteLength(s);
  assert(big.status === 0 && size(big.stdout) > 128 * 1024, `JSON: status ${big.status}, ${size(big.stdout)} bytes`);
  assert(big.json && big.json.pages.length === PAGES_E + 1 && big.json.links.length === (PAGES_E + 1) * PAGES_E, `JSON does not parse or is incomplete: ${big.stdout.slice(-60)}`);
  const lines = bigCsv.stdout.split('\r\n');
  assert(bigCsv.status === 0 && size(bigCsv.stdout) > 128 * 1024, `CSV: status ${bigCsv.status}, ${size(bigCsv.stdout)} bytes`);
  assert(lines.length === PAGES_E + 3 && lines.at(-1) === '' && lines.at(-2).startsWith(`${E}/p/`), `CSV: ${lines.length} lines, last: ${lines.at(-2)?.slice(0, 60)}`);
  assert(cut.status === 0 && /^inventory: 41 URL\(s\)/m.test(cut.stderr) && !/EPIPE|^\s+at /m.test(cut.stderr), `closed pipe: status ${cut.status}, signal ${cut.signal}, stderr ${cut.stderr}`);
});
siteE.close();

serverA.close();
serverB.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
