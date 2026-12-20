#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Tobias Haas
//
// Test runner for render-check.mjs: serves the fixture pages on a random local port,
// runs the CLI against them in the local Chrome and checks the findings and exit codes.
// Skips (exit 0) with a message when Chrome or Node 22+ is missing.
// Usage: node scripts/test/run.mjs

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, '..', 'render-check.mjs');
const fixtures = path.join(here, 'fixtures');

function run(args, cwd = here, env = {}) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [cli, ...args], { cwd, env: { ...process.env, ...env } });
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

// The same run, but alone: it is its own process group and gets its own, empty temp folder (TMPDIR), so what it leaves
// behind can be counted. A run that does not end is killed after `limit` ms, by the id of the child started here,
// together with what that child started. Nothing else is ever killed.
function runAlone(args, { limit = 60000, onStart, cwd = here } = {}) {
  return new Promise((resolve) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'render-check-test-'));
    const group = process.platform !== 'win32';
    // MAC_CHROMIUM_TMPDIR: on macOS Chrome takes its temp folder from there and not from TMPDIR. Without it, what Chrome
    // leaves behind is not in the folder that is counted here.
    const p = spawn(process.execPath, [cli, ...args], { cwd, detached: group, env: { ...process.env, TMPDIR: tmp, TMP: tmp, TEMP: tmp, MAC_CHROMIUM_TMPDIR: tmp } });
    const killAll = () => { try { if (group) process.kill(-p.pid, 'SIGKILL'); else p.kill('SIGKILL'); } catch {} };
    let stdout = '', stderr = '', killed = false;
    p.stdout.on('data', (d) => { stdout += d; });
    p.stderr.on('data', (d) => { stderr += d; });
    const timer = setTimeout(() => { killed = true; killAll(); }, limit);
    if (onStart) onStart(p);
    p.on('close', async (status, signal) => {
      clearTimeout(timer);
      await new Promise((r) => setTimeout(r, 300)); // a folder that comes back just after the exit is left behind too
      const left = fs.readdirSync(tmp);
      let running = false; // is a process of the run still there, its browser for example?
      if (group) { try { process.kill(-p.pid, 0); running = true; } catch {} }
      if (running) { killAll(); await new Promise((r) => setTimeout(r, 300)); }
      try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
      let json = null;
      if (args.includes('json') && stdout) { try { json = JSON.parse(stdout); } catch {} }
      resolve({ status, signal, stdout, stderr, json, left, running, killed });
    });
  });
}

let failed = 0, passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`ok    ${name}`); }
  catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const find = (r, pred) => (r.json ? r.json.findings.filter(pred) : []);
const has = (r, pred, msg) => assert(find(r, pred).length > 0, `${msg}\n      findings: ${JSON.stringify(r.json?.findings?.map((f) => [f.width, f.check, f.severity, f.selector]))}${r.stderr ? `\n      stderr: ${r.stderr}` : ''}`);
const none = (r, pred, msg) => { const hit = find(r, pred); assert(hit.length === 0, `${msg}: ${JSON.stringify(hit)}`); };
// Exactly one line from the script on stderr, and no stack trace.
const oneLine = (r) => r.stderr.split('\n').filter((l) => l.startsWith('render-check: ')).length === 1 && !/^\s+at /m.test(r.stderr);

// ---------------- usage errors (no Chrome needed) ----------------
const usageNoUrl = await run([]);
test('no URL: exit 2', () => assert(usageNoUrl.status === 2 && /no URL/.test(usageNoUrl.stderr), `status ${usageNoUrl.status}, ${usageNoUrl.stderr}`));
const usageFtp = await run(['ftp://example.org/']);
test('non-http URL: exit 2, named in the error line', () => assert(usageFtp.status === 2 && /not an http\(s\) URL: ftp:\/\/example\.org\//.test(usageFtp.stderr), `status ${usageFtp.status}, ${usageFtp.stderr.split('\n')[0]}`));
for (const bad of ['ftp://demo:s3cret@example.com/x', 'https://demo:s3cret@example.com:99999/', 'demo:s3cret@example.com', 'https://demo:s3/cret@example.com/']) {
  const turned = await run([bad]);
  test(`turned-down address with a login is not echoed back: ${bad.replace('s3', 'x')}`, () => {
    assert(turned.status === 2 && /not an http\(s\) URL/.test(turned.stderr), `status ${turned.status}, ${turned.stderr.split('\n')[0]}`);
    assert(!/s3|cret/.test(turned.stdout + turned.stderr), `the password is in the output: ${turned.stderr.split('\n')[0]}`);
  });
}
const usageLevel = await run(['http://localhost/', '--level', 'x']);
test('bad --level: exit 2', () => assert(usageLevel.status === 2, `status ${usageLevel.status}`));
const usageWidths = await run(['http://localhost/', '--widths', '390,abc']);
test('bad --widths: exit 2', () => assert(usageWidths.status === 2, `status ${usageWidths.status}`));
const usageTimeout = await run(['http://localhost/', '--timeout', '0']);
const usageScheme = await run(['http://localhost/', '--color-scheme', 'sepia']);
test('bad --color-scheme: exit 2', () => assert(usageScheme.status === 2 && /--color-scheme is light or dark/.test(usageScheme.stderr), `status ${usageScheme.status}, ${usageScheme.stderr}`));
const usageCompare = await run(['http://localhost/', '--compare', 'ftp://old.example/']);
test('bad --compare: exit 2, named in the error line', () => assert(usageCompare.status === 2 && /--compare takes the http\(s\) address of the old page: ftp:\/\/old\.example\//.test(usageCompare.stderr), `status ${usageCompare.status}, ${usageCompare.stderr.split('\n')[0]}`));
test('bad --timeout: exit 2', () => assert(usageTimeout.status === 2 && /--timeout takes seconds/.test(usageTimeout.stderr), `status ${usageTimeout.status}, ${usageTimeout.stderr}`));

// ---------------- fixture server ----------------
const served = [];
const hanging = []; // requests to /hang: they are never answered
let onHang = null; // called once, when the next of them arrives
const server = http.createServer((req, res) => {
  const name = path.basename(new URL(req.url, 'http://x').pathname);
  const file = path.join(fixtures, name);
  served.push(name);
  if (name === 'blocked.html' || name === '') { res.writeHead(403, { 'content-type': 'text/html' }); res.end('<a href="/" style="font-size:8px;color:#eee">x</a>'); }
  else if (name === 'moved' || name === 'moved-ok') { res.writeHead(302, { location: name === 'moved' ? '/missing.html' : '/clean.html' }); res.end(); }
  else if (name === 'hang') { hanging.push(res); if (onHang) { const f = onHang; onHang = null; f(); } }
  else if (name === 'lazy.svg') { res.writeHead(200, { 'content-type': 'image/svg+xml' }); res.end('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"/>'); }
  else if (name === 'tall.svg') setTimeout(() => { res.writeHead(200, { 'content-type': 'image/svg+xml' }); res.end('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"/>'); }, 1200);
  // Two late web fonts from one file: bars.ttf, made for this test with fontTools (every ASCII letter a bar 0.4 em
  // wide, no outlines from another font), so text set in it is far narrower than its monospace fallback.
  else if (name === 'font-a.ttf' || name === 'font-b.ttf') setTimeout(() => { res.writeHead(200, { 'content-type': 'font/ttf' }); res.end(fs.readFileSync(path.join(fixtures, 'bars.ttf'))); }, 1200);
  else if (name.endsWith('.html') && fs.existsSync(file)) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(fs.readFileSync(file)); }
  else { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const common = ['--format', 'json', '--wait', '200', '--no-out'];

const bad = await run([`${base}/bad.html`, '--widths', '390,1280', ...common]);
if (bad.status === 2 && /Chrome not found|Node 22/.test(bad.stderr)) {
  console.log(`skip  browser tests: ${bad.stderr.trim()}`);
  server.close();
  console.log(`\n${passed} passed, ${failed} failed (browser tests skipped)`);
  process.exit(failed ? 1 : 0);
}

test('bad: exit 1, JSON parsed', () => assert(bad.status === 1 && bad.json, `status ${bad.status}, stderr ${bad.stderr}`));
test('bad: reflow error at 390', () => has(bad, (f) => f.width === 390 && f.check === 'reflow' && f.selector === 'html' && /in a 390 px viewport/.test(f.detail), 'no document overflow'));
test('bad: overflow offender is div.wide', () => has(bad, (f) => f.check === 'reflow' && /div\.wide$/.test(f.selector), 'div.wide not listed'));
test('bad: clipped slider not listed', () => none(bad, (f) => f.check === 'reflow' && /slide/.test(f.selector), 'slide listed'));
test('bad: no reflow at 1280', () => none(bad, (f) => f.check === 'reflow' && (f.width === 1280 || (f.alsoAt || []).includes(1280)), 'reflow at 1280'));
test('bad: low contrast is an error with the ratio', () => has(bad, (f) => f.check === 'contrast' && f.severity === 'error' && /p\.low$/.test(f.selector) && Math.abs(f.ratio - 2.32) < 0.02, 'p.low contrast missing'));
test('bad: low contrast next to an inline child is measured', () => has(bad, (f) => f.check === 'contrast' && f.severity === 'error' && /p\.low-mixed$/.test(f.selector), 'p.low-mixed contrast missing'));
test('bad: 4.54:1 passes AA', () => none(bad, (f) => f.check === 'contrast' && /p\.mid$/.test(f.selector), 'p.mid flagged at AA'));
test('bad: text over background image is manual', () => has(bad, (f) => f.check === 'contrast' && f.severity === 'manual' && /background-image on .*div\.photo/.test(f.detail), 'photo manual missing'));
test('bad: dark default text not flagged', () => none(bad, (f) => f.check === 'contrast' && f.severity === 'error' && /h1/.test(f.selector), 'h1 flagged'));
test('bad: gradient text warns', () => has(bad, (f) => f.check === 'gradient-text' && f.severity === 'warn' && /h2\.grad/.test(f.selector), 'gradient text missing'));
test('bad: infinite animation warns with name', () => has(bad, (f) => f.check === 'animation' && f.severity === 'warn' && /span\.spin/.test(f.selector) && /"spin"/.test(f.detail), 'animation missing'));
test('bad: img without alt is an error', () => has(bad, (f) => f.check === 'image-alt' && f.severity === 'error', 'image-alt missing'));
test('bad: img with alt not flagged', () => assert(find(bad, (f) => f.check === 'image-alt').length === 1, 'more than one image-alt finding'));
test('bad: icon-only button without name', () => has(bad, (f) => f.check === 'accessible-name' && /button\.icon-only/.test(f.selector), 'accessible-name missing'));
test('bad: tiny target warns', () => has(bad, (f) => f.check === 'target-size' && /a\.tiny/.test(f.selector) && /12 × 12/.test(f.detail), 'target-size missing'));
test('bad: inline link in text exempt', () => none(bad, (f) => f.check === 'target-size' && /p > a$/.test(f.selector), 'inline link flagged'));
test('bad: viewport meta user-scalable=no', () => has(bad, (f) => f.check === 'viewport-meta' && f.severity === 'error' && /user-scalable=no/.test(f.detail), 'user-scalable missing'));
test('bad: viewport meta maximum-scale=1', () => has(bad, (f) => f.check === 'viewport-meta' && /maximum-scale=1/.test(f.detail), 'maximum-scale missing'));
test('bad: exception reported', () => has(bad, (f) => f.check === 'console' && f.severity === 'warn' && /fixture boom/.test(f.detail), 'exception missing'));
test('bad: 404 request reported', () => has(bad, (f) => f.check === 'console' && /HTTP 404/.test(f.detail) && /missing\.png/.test(f.detail), '404 missing'));
test('bad: findings deduped across widths', () => has(bad, (f) => f.check === 'image-alt' && f.alsoAt.includes(1280), 'no alsoAt'));
test('bad: summary counts match', () => assert(bad.json.summary.error === bad.json.findings.filter((f) => f.severity === 'error').length, 'summary mismatch'));

const rm = await run([`${base}/bad.html`, '--widths', '390', '--reduced-motion', '--level', 'aaa', ...common]);
test('bad --level aaa: 4.54:1 fails 7:1', () => has(rm, (f) => f.check === 'contrast' && f.severity === 'error' && /p\.mid$/.test(f.selector) && /needs 7:1/.test(f.detail), 'p.mid not flagged at AAA'));
test('bad --reduced-motion: infinite spin is an error', () => has(rm, (f) => f.check === 'reduced-motion' && f.severity === 'error' && /span\.spin/.test(f.detail + f.selector), 'reduced-motion error missing'));

const motion = await run([`${base}/motion.html`, '--widths', '390', ...common]);
test('motion: both infinite animations warn', () => {
  has(motion, (f) => f.check === 'animation' && /div\.pulse/.test(f.selector), 'pulse missing');
  has(motion, (f) => f.check === 'animation' && /div\.always/.test(f.selector), 'always missing');
  assert(motion.status === 0, `status ${motion.status}`);
});
const motionRm = await run([`${base}/motion.html`, '--widths', '390', '--reduced-motion', ...common]);
test('motion --reduced-motion: guarded animation stops, unguarded is an error', () => {
  none(motionRm, (f) => /div\.pulse/.test(f.selector), 'pulse still reported');
  has(motionRm, (f) => f.check === 'reduced-motion' && /div\.always/.test(f.selector), 'always missing');
  assert(motionRm.status === 1, `status ${motionRm.status}`);
});

// Image priority: lazy hero image, too many high-priority images, and the correct setup.
const prio = await run([`${base}/priority.html`, '--widths', '390,1280', ...common]);
test('priority: lazy-loaded largest image in the first viewport is an error', () => has(prio, (f) => f.check === 'image-priority' && f.severity === 'error' && /loading="lazy"/.test(f.detail), 'lazy hero missing'));
test('priority: more than two fetchpriority="high" images is a warning', () => has(prio, (f) => f.check === 'image-priority' && f.severity === 'warn' && /^3 images/.test(f.detail), 'high count missing'));
test('priority: exit 1', () => assert(prio.status === 1, `status ${prio.status}`));
const prioOk = await run([`${base}/priority-ok.html`, '--widths', '390,1280', ...common]);
test('priority: high-priority hero and lazy image below the fold pass', () => none(prioOk, (f) => f.check === 'image-priority', 'image-priority flagged'));
const prioBad = find(bad, (f) => f.check === 'image-priority');
test('priority: small images are not treated as the hero', () => assert(prioBad.length === 0, JSON.stringify(prioBad)));

// Contrast: same classes, same text color, different background. The readable one must not hide the unreadable one.
const twin = await run([`${base}/contrast-twin.html`, '--widths', '1280', ...common]);
test('contrast: unreadable text after an identical readable element is found', () => assert(find(twin, (f) => f.check === 'contrast' && f.severity === 'error' && /"Unreadable (one|two)"/.test(f.detail)).length === 2, JSON.stringify(find(twin, (f) => f.check === 'contrast'))));
test('contrast: the readable twin is not reported', () => none(twin, (f) => f.check === 'contrast' && /"Readable/.test(f.detail), 'readable text flagged'));

// CSS gradients behind the text, smooth scrolling, fluid type, error pages.
const grad = await run([`${base}/gradient-smooth.html`, '--widths', '390,1280', ...common]);
const gradHit = (re) => find(grad, (f) => f.check === 'contrast' && f.severity === 'error' && re.test(f.detail));
test('gradient: white on orange fails at the worst stop', () => assert(gradHit(/2\.80:1.*"Orange button"/).length === 1 && gradHit(/2\.80:1.*"Moving gradient"/).length === 1, JSON.stringify(grad.json?.findings)));
test('gradient: dark blue button and a 2 px line are not reported', () => assert(!gradHit(/Blue button|Underlined/).length, JSON.stringify(gradHit(/./))));
test('fluid type: one finding for both widths', () => assert(String(gradHit(/Orange/)[0]?.alsoAt) === '1280', JSON.stringify(gradHit(/Orange/))));
test('target-size: same selector is one line with the count', () => { const t = find(grad, (f) => f.check === 'target-size' && /a\.tiny/.test(f.selector)); assert(t.length === 1 && /^3 elements, smallest/.test(t[0].detail), JSON.stringify(t)); });
test('smooth scrolling: lazy image at the end is loaded', () => assert(served.includes('lazy.svg'), 'lazy image never requested'));

// Contrast where styles cannot say what is drawn: the colors are read from the rendered pixels.
const px = await run([`${base}/contrast-pixels.html`, '--widths', '1280', ...common]);
const pxHit = (severity, re) => find(px, (f) => f.check === 'contrast' && f.severity === severity && re.test(f.detail));
const pxAll = () => JSON.stringify(find(px, (f) => f.check === 'contrast').map((f) => [f.severity, f.detail]));
test('pixels: text on a panel that ::before draws is measured against the panel', () => {
  none(px, (f) => f.check === 'contrast' && /"Light text on a pseudo-element panel"/.test(f.detail), 'light text on the dark panel flagged');
  const low = pxHit('error', /"Dark text on a pseudo-element panel"/);
  assert(low.length === 1 && low[0].measured === 'pixels' && low[0].fg === '#2b3a48' && low[0].bg === '#16202a' && Math.abs(low[0].ratio - 1.41) < 0.03 && /::before is drawn here/.test(low[0].detail), pxAll());
});
test('pixels: an image on a pseudo-element and an svg shape behind the text are measured', () => {
  none(px, (f) => f.check === 'contrast' && /"Light text on a dark (pseudo-element image|shape)"/.test(f.detail), 'light text on a dark image or shape flagged');
  const pale = pxHit('error', /"Light text on a pale (pseudo-element image|shape)"/);
  assert(pale.length === 2 && pale.every((f) => f.measured === 'pixels' && f.bg === '#dddddd'), pxAll());
});
test('pixels: text that runs off its panel is a manual finding with the share that fails', () => {
  assert(pxHit('manual', /^the background changes behind "Light text that starts on a narrow panel.*: \d+ % of the text is below 4\.5:1, lowest 1\.00:1/).length === 1, pxAll());
  assert(!pxHit('error', /Light text that starts/).length, pxAll());
});
test('pixels: an overlay that ::after draws over the text counts', () => {
  const veil = pxHit('error', /"Light text under a veil"/);
  assert(veil.length === 1 && veil[0].measured === 'pixels' && Math.abs(veil[0].ratio - 2.85) < 0.05, pxAll());
});
test('pixels: opacity on the text or an ancestor and a filter are in the measured colors', () => {
  const faded = pxHit('error', /"(Faded text|Text in a faded group)".*opacity on the text or an ancestor/);
  assert(faded.length === 2 && faded.every((f) => f.measured === 'pixels' && f.ratio > 1.9 && f.ratio < 2.3 && f.bg === '#ffffff'), pxAll());
  const dim = pxHit('error', /"Text in a dimmed box".*a filter on the text or an ancestor/);
  assert(dim.length === 1 && dim[0].ratio > 2.7 && dim[0].ratio < 3, pxAll());
});
test('pixels: opacity that leaves enough contrast and a blend mode that darkens the text are not reported', () => none(px, (f) => f.check === 'contrast' && /"(Muted|Blended) text"/.test(f.detail), 'readable text flagged'));
test('contrast: the text fill color is the color that is measured', () => {
  const fill = pxHit('error', /"Text with a pale fill"/);
  assert(fill.length === 1 && fill[0].fg === '#eeeeee' && fill[0].bg === '#ffffff' && !fill[0].measured, pxAll());
});
test('contrast: inactive controls are not measured', () => none(px, (f) => f.check === 'contrast' && /Inactive (button|link)/.test(f.detail), 'inactive control flagged'));
test('pixels: text that is clipped, covered or over a moving panel is a manual finding, never a ratio', () => {
  assert(pxHit('manual', /^1 text element\(s\) do not reach the screen where they are, first "Text in a shut box"/).length === 1, pxAll());
  assert(pxHit('manual', /not measured \(something else is drawn over the text at this spot\), first "Text under a lid"/).length === 1, pxAll());
  assert(pxHit('manual', /not measured \(what lies behind the text moves\), first "Light text on a moving panel"/).length === 1, pxAll());
  assert(!pxHit('error', /Text in a shut box|Text under a lid|Light text on a moving panel/).length, pxAll());
});
// The background of body is drawn by the root, under a layer with a negative z-index.
const rootBg = await run([`${base}/contrast-root.html`, '--widths', '1280', ...common]);
test('contrast: a fixed layer above the page background is what the text is measured against', () => {
  none(rootBg, (f) => f.check === 'contrast' && /"Light (heading|text) over a fixed backdrop"/.test(f.detail), 'light text over the dark layer flagged');
  has(rootBg, (f) => f.check === 'contrast' && f.severity === 'error' && /"Low text over a fixed backdrop"/.test(f.detail) && f.bg === '#16202a', 'low text over the dark layer missing');
});
// The color scheme is set by the run, not by the machine it runs on.
const scheme = await run([`${base}/contrast-scheme.html`, '--widths', '1280', ...common]);
const schemeDark = await run([`${base}/contrast-scheme.html`, '--widths', '1280', '--color-scheme', 'dark', ...common]);
test('color scheme: light is measured unless the run asks for dark', () => {
  assert(scheme.json?.colorScheme === 'light', `colorScheme ${scheme.json?.colorScheme}`);
  has(scheme, (f) => f.check === 'contrast' && f.severity === 'error' && /"Hint that is too pale/.test(f.detail) && f.bg === '#ffffff', 'pale hint on white missing');
  none(scheme, (f) => f.check === 'contrast' && /"Note that is too dark/.test(f.detail), 'note flagged in the light scheme');
});
test('--color-scheme dark: the dark variant is measured', () => {
  assert(schemeDark.json?.colorScheme === 'dark', `colorScheme ${schemeDark.json?.colorScheme}`);
  has(schemeDark, (f) => f.check === 'contrast' && f.severity === 'error' && /"Note that is too dark/.test(f.detail) && f.bg === '#111111', 'dark note on the dark page missing');
  none(schemeDark, (f) => f.check === 'contrast' && /"Hint that is too pale/.test(f.detail), 'hint flagged in the dark scheme');
});
const blocked = await run([`${base}/blocked.html`, '--widths', '390', ...common]);
test('status 403: reported, nothing else measured', () => assert(blocked.status === 1 && find(blocked, (f) => f.check === 'load' && /HTTP 403/.test(f.detail)).length === 1 && blocked.json.findings.every((f) => f.check === 'load'), JSON.stringify(blocked.json?.findings)));

// Layout shift on a slow load, long words, content that waits for the scroll position.
const shift = await run([`${base}/shift.html`, '--widths', '390', '--layout-shift', ...common]);
test('layout-shift: image without size moves the text, cause named', () => has(shift, (f) => f.check === 'layout-shift' && /p\.text/.test(f.selector) && /200 px down/.test(f.detail) && /img\.late has no reserved size/.test(f.detail) && /links or buttons/.test(f.detail), 'shift missing'));
const shiftOk = await run([`${base}/shift-ok.html`, '--widths', '390', '--layout-shift', ...common]);
test('layout-shift: image with width and height is quiet', () => none(shiftOk, (f) => f.check === 'layout-shift', 'shift reported'));
const shiftFont = await run([`${base}/shift-font.html`, '--widths', '390', '--layout-shift', ...common]);
test('layout-shift: web fonts that arrive together are all named, with the remedy', () => has(shiftFont, (f) => f.check === 'layout-shift' && /p\.below/.test(f.selector) && /web fonts "Test (Display|Text)" and "Test (Display|Text)" replaced their fallbacks/.test(f.detail) && /size-adjust/.test(f.detail), 'font shift missing or one font named'));
const numbers = await run([`${base}/number-break.html`, '--widths', '390', ...common]);
test('number-break: a price split in a flex row is reported with the place of the break; nowrap and plain numbers are quiet', () => {
  const n = find(numbers, (f) => f.check === 'number-break');
  assert(n.length === 1 && /\.broken/.test(n[0].selector) && /"£1750" is split over two lines/.test(n[0].detail) && /white-space: nowrap/.test(n[0].detail), JSON.stringify(n));
});
const addresses = await run([`${base}/address-break.html`, '--widths', '390', ...common]);
test('address-break: an email address broken between two letters beside its label is reported; a <wbr>, the label above it and running text are quiet', () => {
  const a = find(addresses, (f) => f.check === 'address-break');
  assert(a.length === 1 && /beside-value/.test(a[0].selector) && /"bookings@kitchen\.example" breaks between two letters/.test(a[0].detail) && /<wbr>/.test(a[0].detail), JSON.stringify(a));
});
const rings = await run([`${base}/focus-ring.html`, '--widths', '1024', ...common]);
const focus = (severity) => find(rings, (f) => f.check === 'focus' && f.severity === severity);
test('focus: a dark ring on a dark ground is an error with both colors', () => {
  const r = focus('error');
  assert(r.length === 1 && /\.lost/.test(r[0].selector) && /#222222 on #102a43/.test(r[0].detail) && /3:1/.test(r[0].detail), JSON.stringify(find(rings, (f) => f.check === 'focus')));
});
test('focus: nothing changing on focus and focus in an off-screen drawer are manual checks', () => {
  const r = focus('manual');
  assert(r.length === 2 && r.some((f) => /\.flat/.test(f.selector) && /nothing changes/.test(f.detail) && /2\.4\.7/.test(f.detail)) && r.some((f) => /\.away/.test(f.selector) && /off screen/.test(f.detail)), JSON.stringify(r));
});
test('focus: underline instead of a ring, a ring that fades in, a bar over a dark band, two rings and a label ring are quiet', () => none(rings, (f) => f.check === 'focus' && /underline|fade|on-band|double|check|kept|native|\.ring|under-rule/.test(f.selector), 'quiet case reported'));
const long = await run([`${base}/long.html`, '--widths', '390', '--long-content', ...common]);
const longHit = (re) => find(long, (f) => f.check === 'long-content' && re.test(f.selector));
test('long-content: fixed button and clipped heading are reported', () => assert(/sticks out/.test(longHit(/fixed/)[0]?.detail) && /cut off/.test(longHit(/clip/)[0]?.detail), JSON.stringify(find(long, (f) => f.check === 'long-content'))));
test('long-content: ellipsis, wrapping, scrolling and plain text are quiet', () => assert(longHit(/./).length === 2, JSON.stringify(longHit(/./))));
const rev = await run([`${base}/reveal.html`, '--widths', '390', ...common]);
test('scroll-reveal: three fading sections are one warning', () => { const r = find(rev, (f) => f.check === 'scroll-reveal' && f.severity === 'warn'); assert(r.length === 1 && /^3 elements/.test(r[0].detail), JSON.stringify(r)); });
test('scroll-reveal: leftover start state is a manual check, a hover overlay is not', () => { const r = find(rev, (f) => f.check === 'scroll-reveal' && f.severity === 'manual'); assert(r.length === 1 && /left/.test(r[0].selector), JSON.stringify(r)); });
test('without the flags no slow load and no changed texts', () => none(rev, (f) => /layout-shift|long-content/.test(f.check), 'ran without flag'));

// Navigation: current page marked, links fit in the header.
// The page URL carries a query string (a cache-busting ?v=), the links do not: still the same page.
const nav = await run([`${base}/nav-bad.html?v=2`, '--widths', '390,1280', ...common]);
const navHit = (check, severity, re) => (f) => f.check === check && f.severity === severity && re.test(f.detail);
test('nav: link to this page without aria-current is a warning, also with a query string on the page URL', () => has(nav, navHit('nav-current', 'warn', /"This page"/), 'missing aria-current'));
test('nav: current page marked by color alone is a manual check', () => has(nav, navHit('nav-current', 'manual', /"This page"/), 'color only missing'));
test('nav: cut-off link is a warning', () => has(nav, navHit('nav-fit', 'warn', /cut off/), 'cut off missing'));
test('nav: overlapping links are a warning', () => has(nav, navHit('nav-fit', 'warn', /overlaps/), 'overlap missing'));
test('nav: wrapped header navigation is a manual check, once', () => assert(find(nav, navHit('nav-fit', 'manual', /rows/)).length === 1, JSON.stringify(find(nav, (f) => f.check === 'nav-fit'))));
const navOk = await run([`${base}/nav-ok.html`, '--widths', '390,1280', ...common]);
const navWrong = await run([`${base}/nav-wrong.html`, '--widths', '390', ...common]);
test('nav: a mark on a link to another page, with the link to this page unmarked, is a warning', () => has(navWrong, navHit('nav-current', 'warn', /^"Start" carries aria-current, but the link to this page \("This page"\) does not$/), 'mark elsewhere'));
test('nav: a second link marked as the current page is a warning', () => has(navWrong, navHit('nav-current', 'warn', /^"Workshop" is marked as the current page too/), 'second mark'));
test('nav: logo, language switcher, jump links, closed menu, scroll strip, wrapped footer and ::after bar pass', () => none(navOk, (f) => f.check === 'nav-current' || f.check === 'nav-fit', JSON.stringify(find(navOk, (f) => f.check.startsWith('nav-')))));

// Polish details: the toolkit hit area next to WCAG 2.5.8, line height below the font size, line length, images drawn larger than their file.
const pol = await run([`${base}/polish.html`, '--widths', '390,1280', ...common]);
const polHit = (check, re) => (f) => f.check === check && f.severity === 'warn' && re.test(f.selector);
test('target-size: above 24 but below the toolkit hit area is its own warning, at phone and desktop width', () => has(pol, (f) => polHit('target-size', /ul\.short > li > a$/)(f) && /toolkit's hit area/.test(f.detail) && f.alsoAt.includes(1280), 'toolkit hit area missing'));
test('target-size: padded links and the tight 24 px rule stay apart', () => { none(pol, polHit('target-size', /padded/), 'padded link flagged'); none(pol, (f) => f.check === 'target-size' && /below 24 × 24/.test(f.detail), 'WCAG wording on a 31 px link'); });
test('line-height: below 0.8 of the font size is a warning, on a link and on a paragraph', () => { has(pol, polHit('line-height', /a\.phone$/), 'link missing'); has(pol, polHit('line-height', /p\.number$/), 'paragraph missing'); });
test('line-height: tight display leading (0.9) passes', () => none(pol, polHit('line-height', /display/), 'display line flagged'));
test('line-length: a wide paragraph is a warning at 1280 only, with an em width to use; the measured one and a list item of paragraphs pass', () => {
  const l = find(pol, (f) => f.check === 'line-length');
  const chars = l.length ? Number((/about (\d+) characters/.exec(l[0].detail) || [])[1]) : 0;
  assert(l.length === 1 && l[0].width === 1280 && /p\.wide$/.test(l[0].selector) && chars > 80 && /max-inline-size: \d+(?:\.5)?em/.test(l[0].detail), JSON.stringify(l));
});
test('image-upscaled: a small file drawn large is a warning; with srcset the finding names sizes', () => {
  has(pol, (f) => polHit('image-upscaled', /img\.large$/)(f) && /3× larger than its file \(100 px wide/.test(f.detail) && /serve a larger file/.test(f.detail), 'plain img missing');
  has(pol, (f) => polHit('image-upscaled', /img\.large\.picked$/)(f) && /sizes="50px"/.test(f.detail), 'srcset img missing');
});
test('image-upscaled: an image at the size of its file passes', () => none(pol, polHit('image-upscaled', /true-size/), 'true-size flagged'));
test('image-upscaled: a file from a <picture> source is measured at its descriptor, and a cover crop names the shape', () => has(pol, (f) => polHit('image-upscaled', /img\.cropped$/)(f) && /2\.5× larger than its file \(100 px wide/.test(f.detail) && /file of 100 × 50 px, drawn 250 px wide/.test(f.detail) && /shape of the box/.test(f.detail), 'cropped picture missing or measured at its natural width'));

// CSS effect: declarations whose removal changes no computed style. Framework and core stylesheets are left out on their own.
const css = await run([`${base}/css-effect.html`, '--widths', '390,1280', '--css-effect', ...common]);
const noEffect = (prop, sel) => (f) => f.check === 'css-no-effect' && f.severity === 'warn' && f.selector.endsWith(`› ${sel}`) && f.detail.startsWith(`${prop}:`);
test('css-effect: value the framework already sets is reported', () => has(css, noEffect('font-size', 'h1'), 'h1 font-size missing'));
test('css-effect: browser default and inherited value are reported at both widths', () => {
  has(css, (f) => noEffect('display', '.box')(f) && f.width === 390 && f.alsoAt.includes(1280), 'display: block missing');
  has(css, noEffect('color', '.box'), 'inherited color missing');
});
test('css-effect: declaration that changes the render is not reported', () => {
  none(css, (f) => f.check === 'css-no-effect' && /^border:/.test(f.detail), 'border flagged');
  none(css, (f) => f.check === 'css-no-effect' && /^max-width:/.test(f.detail), 'max-width flagged');
});
test('css-effect: base padding has an effect at 390, the repeat in the media query has none', () => {
  const pad = find(css, (f) => f.check === 'css-no-effect' && /^padding:/.test(f.detail));
  assert(pad.length === 1 && pad[0].width === 1280 && pad[0].alsoAt.length === 0, JSON.stringify(pad));
});
test('css-effect: transition and :hover are not judged', () => none(css, (f) => f.check === 'css-no-effect' && (/^transition/.test(f.detail) || /:hover/.test(f.selector)), 'unchecked declaration flagged'));
test('css-effect: unmatched rules are one manual note', () => has(css, (f) => f.check === 'css-no-effect' && f.severity === 'manual' && /^1 rule\(s\) match nothing/.test(f.detail) && /\.ghost/.test(f.detail), 'unmatched note missing'));
test('css-effect: the framework stylesheet is left out and listed', () => {
  none(css, (f) => f.check === 'css-no-effect' && /automatic/.test(f.selector), 'framework sheet checked');
  assert(css.json.cssEffect.skipped.some((x) => /automatic-inline-css/.test(x)), JSON.stringify(css.json.cssEffect.skipped));
});
test('css-effect: summary in JSON, exit 0 (warnings only)', () => assert(css.status === 0 && css.json.cssEffect.noEffect === 4 && css.json.cssEffect.sheets.length === 1, `status ${css.status}, ${JSON.stringify(css.json.cssEffect)}`));
const cssNone = await run([`${base}/css-effect.html`, '--widths', '390', '--css-only', 'nothing-like-this', ...common]);
test('css-only: pattern without a match names the stylesheets on the page', () => has(cssNone, (f) => f.check === 'css-no-effect' && /no stylesheet matches/.test(f.detail) && /style#automatic-inline-css/.test(f.detail), 'no-match note missing'));
const cssOnly = await run([`${base}/css-effect.html`, '--widths', '390', '--css-only', 'automatic', ...common]);
test('css-only: a named stylesheet is checked even when it is a framework one', () => assert(cssOnly.json.cssEffect.sheets.length === 1 && /automatic/.test(cssOnly.json.cssEffect.sheets[0]) && cssOnly.json.cssEffect.tested > 0, JSON.stringify(cssOnly.json.cssEffect)));
const cssVendorOnly = await run([`${base}/clean.html`, '--widths', '390', '--css-effect', ...common]);
test('css-effect: summary is present on a page with its own stylesheet', () => assert(cssVendorOnly.json.cssEffect && cssVendorOnly.json.cssEffect.sheets.length >= 1, JSON.stringify(cssVendorOnly.json.cssEffect)));
test('css-effect: off by default', () => none(prioOk, (f) => f.check === 'css-no-effect', 'ran without the flag'));

// CSS effect: builder core defaults inside the project's stylesheet are left out; a var() of an undefined custom property is named.
const core = await run([`${base}/css-core.html`, '--widths', '390', '--css-effect', ...common]);
test('css-effect: Etch core defaults (:where([data-etch-element])) are left out and listed, matched or not', () => {
  none(core, (f) => f.check === 'css-no-effect' && /data-etch-element/.test(`${f.selector} ${f.detail}`), 'core rule reported');
  assert(core.json.cssEffect.skipped.some((x) => /^Etch core defaults in/.test(x)) && core.json.cssEffect.unmatched === 0, JSON.stringify(core.json.cssEffect));
});
test('css-effect: an undefined custom property is named as the reason; a var() with a fallback has an effect', () => {
  has(core, (f) => f.check === 'css-no-effect' && f.selector.endsWith('› .list') && /--space-2xs is not defined there/.test(f.detail), 'undefined var reason missing');
  none(core, (f) => f.check === 'css-no-effect' && /list-fallback/.test(f.selector), 'fallback flagged');
});

// CSS effect, edge cases: anonymous style blocks, twin rules, var() shorthands, rules with many matches.
const edge = await run([`${base}/css-edge.html`, '--widths', '390', '--css-effect', ...common]);
const edgeCss = find(edge, (f) => f.check === 'css-no-effect');
test('css-edge: two anonymous <style> blocks are kept apart', () => {
  assert(edge.json.cssEffect.sheets.length === 2 && edge.json.cssEffect.sheets[1] === '<style> (2)', JSON.stringify(edge.json.cssEffect.sheets));
  assert(edgeCss.some((f) => f.selector === '<style> (2) › body' && /^color:/.test(f.detail)), 'body color in the second block missing');
});
test('css-edge: twin rules are both reported and name each other', () => {
  const twins = edgeCss.filter((f) => f.selector.endsWith('› .twin'));
  assert(twins.length === 2 && twins.every((f) => /the same declaration is also in <style>/.test(f.detail)), JSON.stringify(twins));
});
test('css-edge: a rule that one of many matched elements depends on is not reported', () => {
  assert(!edgeCss.some((f) => f.selector.endsWith('› li')), 'li flagged although the list outside nav needs it');
  assert(edgeCss.some((f) => f.selector.endsWith('› nav li')), 'nav li (covered by li) missing');
});
test('css-edge: shorthand with var() next to its longhand is left untouched', () => {
  assert(!edgeCss.some((f) => f.selector.endsWith('› .var')), 'var() rule judged');
  assert(!edgeCss.some((f) => /could not be restored/.test(f.detail)), 'page altered by the probe');
  assert(edge.json.cssEffect.unchecked >= 1, JSON.stringify(edge.json.cssEffect));
});

test('css-edge: nested rules are judged with their resolved selector', () => {
  assert(edgeCss.some((f) => f.selector.endsWith('› :is(.card) .card__text') && /^color:/.test(f.detail)), `nested color missing: ${JSON.stringify(edgeCss.map((f) => [f.selector, f.detail.slice(0, 30)]))}`);
  assert(!edgeCss.some((f) => /card__title/.test(f.selector)), 'nested declarations with an effect flagged');
  assert(!edgeCss.some((f) => /card__text/.test(f.selector) && /^margin:/.test(f.detail)), 'nested margin flagged');
});

// A declaration that is the start state of something a script changes later has an effect, although it has none any
// more once the page was scrolled through.
const cssReveal = await run([`${base}/css-reveal.html`, '--widths', '390,1280', '--css-effect', ...common]);
const cssList = (r) => JSON.stringify(find(r, (f) => f.check === 'css-no-effect').map((f) => [f.selector, f.detail.slice(0, 40)]));
test('css-effect: the start state of a reveal is not reported, whether the class comes on scroll, on load, on body or in two steps', () => {
  none(cssReveal, (f) => f.check === 'css-no-effect' && /› \.reveal$/.test(f.selector) && /^(opacity|transform):/.test(f.detail), 'start state of the scroll reveal flagged');
  none(cssReveal, (f) => f.check === 'css-no-effect' && /› \.js \.intro$/.test(f.selector), 'start state behind html.js flagged');
  none(cssReveal, (f) => f.check === 'css-no-effect' && /› \.note$/.test(f.selector), 'start state behind body.ready flagged');
  none(cssReveal, (f) => f.check === 'css-no-effect' && /› \.step\.is-armed$/.test(f.selector), 'start state that a script armed before the scroll flagged');
});
test('css-effect: a declaration that never did anything on these elements is still reported', () => {
  const hit = find(cssReveal, noEffect('display', '.reveal'));
  assert(hit.length === 1 && String(hit[0].alsoAt) === '1280' && /the 2 matched/.test(hit[0].detail), cssList(cssReveal));
  assert(cssReveal.json.cssEffect.noEffect === 1 && cssReveal.json.cssEffect.unmatched === 0, JSON.stringify(cssReveal.json.cssEffect));
});
// Computed values are compared, not the pixels they come to at the tested widths.
const cssComputed = await run([`${base}/css-computed.html`, '--widths', '390,1440', '--css-effect', ...common]);
test('css-effect: margin auto and height auto are not reported where they come to the same pixels', () => {
  none(cssComputed, (f) => f.check === 'css-no-effect' && /^(margin|height|max-width):/.test(f.detail), 'auto value flagged');
  assert(find(cssComputed, noEffect('display', '.wrap')).length === 1 && cssComputed.json.cssEffect.noEffect === 1, cssList(cssComputed));
});

// Style position: measured on the render against a direction file.
const dirFile = (n) => path.join(fixtures, n);
const sp = (r) => find(r, (f) => f.check === 'style-position');
const styleOk = await run([`${base}/style.html`, '--widths', '390,1280', '--direction', dirFile('direction-match.md'), '--measure-style', ...common]);
test('style: a page inside its confirmed position has no style findings', () => assert(sp(styleOk).length === 0 && styleOk.json.style.shape === 'round', JSON.stringify(sp(styleOk))));
const styleOff = await run([`${base}/style.html`, '--widths', '390,1280', '--direction', dirFile('direction-off.md'), ...common]);
test('style: shape above the stage is reported for control and card', () => {
  assert(sp(styleOff).some((f) => /button\.button/.test(f.selector) && /corner radius 14 px with shape "sharp"/.test(f.detail)), JSON.stringify(sp(styleOff)));
  assert(sp(styleOff).some((f) => /div\.card/.test(f.selector) && /corner radius 14 px/.test(f.detail)), 'card missing');
});
test('style: type contrast and density are judged at the reference width only', () => {
  const type = sp(styleOff).filter((f) => /largest font size 72 px is 4\.5 times body size/.test(f.detail));
  const dens = sp(styleOff).filter((f) => /median section padding 120 px over 3 section\(s\) with density "dense"/.test(f.detail));
  assert(type.length === 1 && type[0].width === 1280 && dens.length === 1 && dens[0].width === 1280, JSON.stringify(sp(styleOff).map((f) => [f.width, f.detail.slice(0, 60)])));
});
test('style: color budget counts hue families', () => assert(sp(styleOff).some((f) => f.selector === 'colors' && /^2 hue families besides neutrals with color budget "one-accent"/.test(f.detail)), JSON.stringify(sp(styleOff).map((f) => f.detail.slice(0, 70)))));
test('style: an image in the first viewport breaks type-only', () => assert(sp(styleOff).some((f) => /img\.hero-image/.test(f.selector) && /with imagery "type-only"/.test(f.detail)), 'imagery missing'));
test('style: findings are warnings, exit 0', () => assert(styleOff.status === 0 && sp(styleOff).every((f) => f.severity === 'warn'), `status ${styleOff.status}`));
const styleOpen = await run([`${base}/style.html`, '--widths', '390,1280', '--direction', dirFile('direction-unconfirmed.md'), ...common]);
test('style: a direction nobody confirmed is reported once, as a warning, and is still measured', () => {
  const open = sp(styleOpen).filter((f) => f.selector === 'direction');
  assert(open.length === 1 && open[0].severity === 'warn' && /not confirmed \(confirmed_by is empty\)/.test(open[0].detail), JSON.stringify(sp(styleOpen)));
  assert(sp(styleOpen).length === 1 && styleOpen.json.style.shape === 'round' && styleOpen.status === 0, `status ${styleOpen.status} ${JSON.stringify(sp(styleOpen))}`);
});
test('style: a confirmed direction gets no such note', () => assert(!sp(styleOk).some((f) => f.selector === 'direction') && !sp(styleOff).some((f) => f.selector === 'direction'), 'note on a confirmed direction'));
const styleBad = await run(['http://localhost/', '--direction', dirFile('direction-invalid.md')]);
test('style: unknown stage is a usage error', () => assert(styleBad.status === 2 && /style\.shape: "pointy"/.test(styleBad.stderr), `status ${styleBad.status} ${styleBad.stderr}`));
test('style: off without --direction', () => assert(sp(prioOk).length === 0, 'ran without the flag'));
// The measured position of any page, without a direction: the stage per axis and what it was measured from.
test('measure style: each axis lands in a stage, with the numbers behind it', () => {
  const m = styleOk.json.stylePosition;
  assert(m && m.width === 1280 && m.density.stage === 'airy' && m.density.median === 120 && m.type_contrast.stage === 'strong' && m.type_contrast.ratio === 4.5
    && m.shape.stage === 'round' && m.shape.controls.count === 2 && m.color_budget.stage === 'two-families' && m.color_budget.families.length === 2
    && m.imagery.stage === null && /img\.hero-image/.test(m.imagery.images[0].selector), JSON.stringify(m));
  assert(sp(styleOk).length === 0, 'measuring added style findings');
});
const measureNarrow = await run([`${base}/style.html`, '--widths', '390', '--measure-style', '--wait', '200', '--no-out']);
test('measure style: without a width of 1024 px or more, density and type contrast are not measured', () => {
  assert(measureNarrow.status === 0 && /style position, measured at 390 px/.test(measureNarrow.stdout), `status ${measureNarrow.status} ${measureNarrow.stdout.slice(-900)}`);
  assert(/density +– +measured at 1024 px or wider/.test(measureNarrow.stdout) && /shape +round +median corner radius 14 px over 2 button\(s\) and input\(s\)/.test(measureNarrow.stdout), measureNarrow.stdout.slice(-900));
});
test('measure style: off without the flag', () => assert(styleOff.json.stylePosition === undefined, 'measured without the flag'));

// A page that opens an alert must not hang; an error status of the document is an error.
const dialog = await run([`${base}/dialog.html`, '--widths', '390', ...common]);
test('dialog: alert is dismissed and reported, the run finishes', () => has(dialog, (f) => f.check === 'console' && f.selector === 'dialog' && /alert dialog dismissed/.test(f.detail), 'dialog note missing'));
const gone = await run([`${base}/missing.html`, '--widths', '390', ...common]);
test('status: a document answering 404 is an error', () => { has(gone, (f) => f.check === 'load' && f.severity === 'error' && /HTTP 404/.test(f.detail), 'status error missing'); assert(gone.status === 1, `status ${gone.status}`); });

// The status that counts is the one of the document the navigation ends on, however the URL is spelled.
const bare = await run([base, '--widths', '390', ...common]); // no slash after the host: Chrome asks for <base>/
test('status 403 for a URL without a trailing slash: reported, nothing else measured', () => assert(bare.status === 1 && find(bare, (f) => f.check === 'load' && /HTTP 403/.test(f.detail)).length === 1 && bare.json.findings.every((f) => f.check === 'load'), `status ${bare.status} ${JSON.stringify(bare.json?.findings)}`));
const moved = await run([`${base}/moved`, '--widths', '390', ...common]);
test('status after a redirect: the 404 of the final document is an error and its URL is named', () => {
  has(moved, (f) => f.check === 'load' && f.severity === 'error' && /HTTP 404/.test(f.detail) && f.detail.includes(`redirected to ${base}/missing.html`), 'status error with the final URL missing');
  assert(moved.status === 1 && moved.json.url === `${base}/moved` && moved.json.finalUrl === `${base}/missing.html`, `status ${moved.status}, url ${moved.json.url}, finalUrl ${moved.json.finalUrl}`);
});
const movedOk = await run([`${base}/moved-ok`, '--widths', '390', '--wait', '200', '--no-out']); // text format
test('redirect to a working page: measured, the report names the final URL', () => assert(movedOk.status === 0 && movedOk.stdout.split('\n')[1] === `redirected to ${base}/clean.html` && /390 px  no findings/.test(movedOk.stdout), `status ${movedOk.status}\n${movedOk.stdout}`));

// A report larger than a pipe holds (64 KiB) arrives whole, with the exit code it had. A reader that closes the pipe early ends the run quietly.
const many = await runAlone([`${base}/many.html`, '--widths', '1280', ...common]);
const shut = await runAlone([`${base}/bad.html`, '--widths', '390', ...common], { onStart: (p) => p.stdout.destroy() });
test('pipe: a report over 64 KiB arrives whole; a closed pipe ends the run without a stack trace', () => {
  const bytes = Buffer.byteLength(many.stdout);
  assert(many.status === 1 && bytes > 2 * 65536, `status ${many.status}, ${bytes} bytes`);
  assert(many.json && many.json.findings.length >= 560 && many.json.summary.error === many.json.findings.filter((f) => f.severity === 'error').length, `${bytes} bytes, ${many.json ? `${many.json.findings.length} findings` : 'not JSON'}`);
  assert(shut.status === 1 && shut.stderr === '', `closed pipe: status ${shut.status}, stderr ${shut.stderr}`);
});

// A server that takes the connection and never answers: the run ends at --timeout, with a load error and the normal report.
const hang = await runAlone([`${base}/hang`, '--widths', '390,1280', '--timeout', '1', ...common], { limit: 30000 });
const asked = served.filter((n) => n === 'hang').length;
test('time limit: a page that never answers is a load error after --timeout, the other widths are not tried', () => {
  assert(!hang.killed, 'still running after 30 s');
  assert(hang.status === 1 && hang.json && hang.json.findings.length === 1, `status ${hang.status} ${hang.stderr} ${hang.stdout.slice(0, 300)}`);
  has(hang, (f) => f.width === 390 && f.check === 'load' && f.severity === 'error' && /did not answer within 1 s/.test(f.detail) && String(f.alsoAt) === '1280', 'load error missing');
  assert(asked === 1, `the page was asked for ${asked} times`);
});

// A width at which nothing was measured must not read as clean, in the text report and in report.md.
const blockedTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'render-check-test-'));
const blockedText = await run([`${base}/blocked.html`, '--widths', '390,1280', '--wait', '200', '--out', blockedTmp]);
const goneText = await run([`${base}/missing.html`, '--widths', '390,1280', '--wait', '200', '--no-out']);
test('text and report.md: a width that was not measured says so; a width with only shared findings says so', () => {
  assert(blockedText.status === 1 && /\n1280 px  not measured\n/.test(blockedText.stdout) && !/no findings/.test(blockedText.stdout), blockedText.stdout);
  assert(/at 2 width\(s\), 2 of them not measured/.test(blockedText.stdout), blockedText.stdout);
  const md = fs.readFileSync(path.join(blockedTmp, 'report.md'), 'utf8');
  assert(/## 1280 px\n\nNot measured\.\n/.test(md) && !/\.png\)/.test(md) && !/No findings/.test(md), md);
  // 404: the error page is measured at both widths and its findings are listed once, at the first
  assert(/\n1280 px  no further findings, \d+ listed above also apply\n/.test(goneText.stdout) && !/not measured/.test(goneText.stdout), goneText.stdout);
});
fs.rmSync(blockedTmp, { recursive: true, force: true });

// The browser dies in the middle of a run, the run is ended by a signal: the temp folder of the run shows what is left behind.
// The browser is the child process of the run and is killed by its id.
const posix = process.platform !== 'win32';
const childrenOf = (pid) => execFileSync('ps', ['-A', '-o', 'pid=', '-o', 'ppid='], { encoding: 'utf8' }).split('\n').map((l) => l.trim().split(/\s+/).map(Number)).filter((l) => l[1] === pid).map((l) => l[0]);
let ps = posix;
if (ps) { try { childrenOf(process.pid); } catch { ps = false; } }
if (!posix) console.log('skip  dead browser, SIGTERM: not on Windows');
else if (!ps) console.log('skip  dead browser: ps is missing');
else {
  const dead = await runAlone([`${base}/hang`, '--widths', '390', ...common], { onStart: (p) => { onHang = () => { for (const pid of childrenOf(p.pid)) { try { process.kill(pid, 'SIGKILL'); } catch {} } }; } });
  test('dead browser: one line on stderr and exit 2, never exit 0 without output', () => {
    assert(!dead.killed, 'still running after 60 s');
    assert(dead.status === 2 && dead.stdout === '' && oneLine(dead) && /Chrome ended or closed the connection/.test(dead.stderr), `status ${dead.status}, stdout ${JSON.stringify(dead.stdout.slice(0, 100))}, stderr ${JSON.stringify(dead.stderr)}`);
    // Neither the profile nor the folder Chrome keeps for the profile's socket: the browser was killed and could not tidy up.
    assert(dead.left.length === 0, `left in the temp folder: ${dead.left}`);
  });
}
const term = posix ? await runAlone([`${base}/hang`, '--widths', '390', ...common], { onStart: (p) => { onHang = () => p.kill('SIGTERM'); } }) : null;
test('cleanup: the temp folder is empty after a normal run and after SIGTERM, and Chrome is gone', () => {
  assert(many.left.length === 0 && !many.running, `after a normal run: ${many.left}${many.running ? ', a process is still running' : ''}`);
  if (!term) return;
  assert(term.signal === 'SIGTERM' && !term.killed && term.stdout === '' && term.stderr === '', `ended with status ${term.status}, signal ${term.signal}, stderr ${term.stderr}`);
  assert(term.left.length === 0 && !term.running, `after SIGTERM: ${term.left}${term.running ? ', a process is still running' : ''}`);
});

// The same signal inside a project: the run had made its report folder and wrote nothing into it. It is gone again,
// so the next run of the page is not numbered -02 next to an empty folder.
if (posix) {
  const stopped = fs.mkdtempSync(path.join(os.tmpdir(), 'render-check-test-'));
  fs.mkdirSync(path.join(stopped, 'website-builder'));
  const termIn = await runAlone([`${base}/hang`, '--widths', '390', '--wait', '200'], { cwd: stopped, onStart: (p) => { onHang = () => p.kill('SIGTERM'); } });
  test('cleanup: a run ended by SIGTERM leaves no empty report folder', () => {
    assert(termIn.signal === 'SIGTERM' && !termIn.killed, `ended with status ${termIn.status}, signal ${termIn.signal}, stderr ${termIn.stderr}`);
    assert(fs.readdirSync(path.join(stopped, 'website-builder', 'reports')).length === 0, `reports: ${fs.readdirSync(path.join(stopped, 'website-builder', 'reports'))}`);
  });
  fs.rmSync(stopped, { recursive: true, force: true });
}

// Errors of the run itself are one line on stderr and exit 2, not a stack trace with the exit code for findings.
const ops = fs.mkdtempSync(path.join(os.tmpdir(), 'render-check-test-'));
fs.writeFileSync(path.join(ops, 'file'), '');
const outOnFile = await run([`${base}/clean.html`, '--widths', '390', '--out', path.join(ops, 'file')]);
test('operational error: --out on an existing file is one line and exit 2', () => assert(outOnFile.status === 2 && outOnFile.stdout === '' && oneLine(outOnFile), `status ${outOnFile.status}\n${outOnFile.stderr}`));
const noProgram = await runAlone([`${base}/clean.html`, '--widths', '390', '--no-out', '--chrome', path.join(ops, 'file')]);
test('operational error: --chrome on a file that is no program is one line and exit 2, nothing is left', () => assert(noProgram.status === 2 && oneLine(noProgram) && /could not be started/.test(noProgram.stderr) && noProgram.left.length === 0, `status ${noProgram.status}, left ${noProgram.left}\n${noProgram.stderr}`));
fs.rmSync(ops, { recursive: true, force: true });

// Clean page inside a project with website-builder/: default report folder, screenshots, exit 0.
// realpath: on macOS os.tmpdir() sits behind a symlink and the CLI reports the resolved path.
const proj = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'render-check-test-')));
fs.mkdirSync(path.join(proj, 'website-builder'));
const clean = await run([`${base}/clean.html`, '--widths', '390,1440', '--wait', '200']); // text format, default --out
// The date of a folder is the local date. dateIn gives the date of today in a time zone.
const dateIn = (timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const localToday = dateIn(Intl.DateTimeFormat().resolvedOptions().timeZone);
const reports = path.join(proj, 'website-builder', 'reports');
const outDir = path.join(reports, `${localToday}-127-0-0-1-clean-render`);
const cleanInProj = await run([`${base}/clean.html`, '--widths', '390,1440', '--wait', '200', '--format', 'json'], proj);
test('clean: exit 0, no errors, warnings or manual checks', () => {
  assert(cleanInProj.status === 0, `status ${cleanInProj.status} ${cleanInProj.stderr}`);
  assert(cleanInProj.json.findings.length === 0, `findings: ${JSON.stringify(cleanInProj.json.findings)}`);
});
test('clean: report.md and screenshots in website-builder/reports/<date>-<slug>-render/', () => {
  assert(cleanInProj.json.outDir === outDir, `outDir ${cleanInProj.json.outDir}`);
  for (const f of ['report.md', '390.png', '1440.png']) assert(fs.existsSync(path.join(outDir, f)), `${f} missing`);
  const md = fs.readFileSync(path.join(outDir, 'report.md'), 'utf8');
  assert(/^# Render check: /.test(md) && /No findings\./.test(md) && /^- Color scheme: light /m.test(md), 'report.md content');
  const png = fs.readFileSync(path.join(outDir, '390.png'));
  assert(png.readUInt32BE(16) === 390, `390.png is ${png.readUInt32BE(16)} px wide`);
});
// A second run of the same page on the same day: its own folder, and the first one as it was.
const firstReport = fs.readFileSync(path.join(outDir, 'report.md'), 'utf8');
const again = await run([`${base}/clean.html`, '--widths', '320', '--wait', '200', '--reduced-motion', '--format', 'json'], proj);
test('report folder: a second run of the page on that day writes <name>-02 and leaves the first report alone', () => {
  assert(again.status === 0 && again.json.outDir === `${outDir}-02`, `status ${again.status}, outDir ${again.json && again.json.outDir}`);
  assert(fs.readdirSync(`${outDir}-02`).sort().join() === '320.png,report.md', `second folder: ${fs.readdirSync(`${outDir}-02`)}`);
  assert(fs.readdirSync(outDir).sort().join() === '1440.png,390.png,report.md', `first folder: ${fs.readdirSync(outDir)}`);
  assert(fs.readFileSync(path.join(outDir, 'report.md'), 'utf8') === firstReport, 'the first report was changed');
});
// With --out the folder is the user's choice: the run writes into it, also a second time.
const named = path.join(proj, 'named');
const namedOne = await run([`${base}/clean.html`, '--widths', '390', '--wait', '200', '--format', 'json', '--out', named], proj);
const namedTwo = await run([`${base}/clean.html`, '--widths', '390', '--wait', '200', '--format', 'json', '--out', named], proj);
test('report folder: --out writes into the named folder every time', () => {
  assert(namedOne.json.outDir === named && namedTwo.json.outDir === named, `${namedOne.json.outDir} ${namedTwo.json.outDir}`);
  assert(!fs.existsSync(`${named}-02`) && fs.readdirSync(named).sort().join() === '390.png,report.md', `${fs.readdirSync(proj)}`);
});
// A run that ends before it wrote a file leaves no empty folder, and takes no number from the next run.
const before = fs.readdirSync(reports).sort().join();
const noChrome = await run([`${base}/clean.html`, '--widths', '390', '--chrome', path.join(proj, 'website-builder')], proj);
test('report folder: a run that fails before the first file leaves no folder behind', () => {
  assert(noChrome.status === 2, `status ${noChrome.status} ${noChrome.stderr}`);
  assert(fs.readdirSync(reports).sort().join() === before, `reports: ${fs.readdirSync(reports)}`);
});
// The date in the name is the date where the user is. A zone is picked in which that is not the UTC date right now.
const zone = new Date().getUTCHours() >= 12 ? 'Pacific/Kiritimati' : 'Etc/GMT+12';
const farAway = await run([`${base}/clean.html`, '--widths', '390', '--wait', '200', '--format', 'json'], proj, { TZ: zone });
test('report folder: the date in the name is the local date, not the UTC date', () => {
  assert(dateIn(zone) !== new Date().toISOString().slice(0, 10), `zone ${zone} has the UTC date; the test proves nothing`);
  assert(path.basename(farAway.json.outDir) === `${dateIn(zone)}-127-0-0-1-clean-render`, `outDir ${farAway.json.outDir}, expected date ${dateIn(zone)}`);
  assert(new RegExp(`^- Date: ${dateIn(zone)}$`, 'm').test(fs.readFileSync(path.join(farAway.json.outDir, 'report.md'), 'utf8')), 'date in report.md');
});
// A user name and password in the address reach the browser, not the report. Chrome names every URL of such a page
// with them: the redirect target, the failed request and the script of an error are checked too.
const login = (p) => `${base.replace('://', '://demo:s3cret@')}${p}`;
const withLogin = await run([login('/clean.html'), '--widths', '390', '--wait', '200', '--format', 'json'], proj);
const withLoginText = await run([login('/clean.html'), '--widths', '390', '--wait', '200', '--no-out']);
const withLoginMoved = await run([login('/moved'), '--widths', '390', '--wait', '200', '--format', 'json'], proj);
const withLoginBad = await run([login('/bad.html'), '--widths', '390', '--wait', '200', '--no-out']);
test('report: a user name and password in the URL are not printed or saved', () => {
  assert(withLogin.status === 0 && withLogin.json.findings.length === 0, `status ${withLogin.status} ${withLogin.stderr} ${withLogin.stdout.slice(0, 300)}`);
  assert(withLogin.json.url === `${base}/clean.html` && !withLogin.json.finalUrl, `url ${withLogin.json.url}, finalUrl ${withLogin.json.finalUrl}`);
  const saved = (r) => fs.readFileSync(path.join(r.json.outDir, 'report.md'), 'utf8');
  const all = [withLogin, withLoginText, withLoginMoved, withLoginBad].map((r) => r.stdout + r.stderr).join('') + saved(withLogin) + saved(withLoginMoved);
  assert(!/s3cret|demo:|demo@/.test(all), `the login is in the output: ${all.match(/.{0,80}(?:s3cret|demo[:@]).{0,40}/)}`);
  assert(withLoginText.status === 0 && withLoginText.stdout.startsWith(`render-check ${base}/clean.html\n`), withLoginText.stdout.slice(0, 200));
  // The findings still name their URLs, without the login.
  assert(withLoginMoved.json.finalUrl === `${base}/missing.html`, `finalUrl ${withLoginMoved.json.finalUrl}`);
  assert(withLoginMoved.json.findings.some((f) => f.check === 'load' && f.detail.includes(`(redirected to ${base}/missing.html)`)), JSON.stringify(withLoginMoved.json.findings));
  assert(saved(withLoginMoved).includes(`- Redirected to: ${base}/missing.html`), 'redirect line in report.md');
  assert(withLoginBad.stdout.includes(`(${base}/missing.png)`) && withLoginBad.stdout.includes(`(${base}/bad.html`), withLoginBad.stdout.slice(0, 900));
});
test('clean: text format without data folder writes nothing and prints summary', () => {
  assert(clean.status === 0, `status ${clean.status} ${clean.stderr}`);
  assert(/390 px  no findings/.test(clean.stdout) && /render-check: 0 error\(s\), 0 warning\(s\), 0 manual check\(s\) at 2 width\(s\)/.test(clean.stdout), clean.stdout);
  assert(/, color scheme light, /.test(clean.stdout), `no color scheme in the header: ${clean.stdout}`);
  assert(!/report and screenshots/.test(clean.stdout), 'wrote files without a data folder');
});
fs.rmSync(proj, { recursive: true, force: true });

// ---------------- compare: the page after a move against the old one ----------------
// compare-new.html is compare-old.html after a move to a builder: two rules in another order, a lost note, one word
// of the text changed, a class and a wrapper added by the builder, another line height on a menu button that is
// hidden from 768 px.
const cmp = await run([`${base}/compare-new.html`, '--compare', `${base}/compare-old.html`, '--widths', '390,1280', ...common]);
const cmpSame = await run([`${base}/compare-old.html`, '--compare', `${base}/compare-old.html`, '--widths', '390', ...common]);
const cmpGone = await run([`${base}/compare-old.html`, '--compare', `${base}/missing.html`, '--widths', '390', ...common]);
const cmpLogin = await run([`${base}/compare-old.html`, '--compare', login('/compare-old.html'), '--widths', '390', ...common]);
const compared = (r) => find(r, (f) => f.check === 'compare');
test('compare: a rule order the move flipped is named where it changes the value', () => {
  assert(cmp.status === 0 && cmp.json && cmp.json.compare, `status ${cmp.status} ${cmp.stderr}`);
  has(cmp, (f) => f.check === 'compare' && f.width === 390 && /section\.band\.band--dark$/.test(f.selector) && /background-color rgb\(35, 50, 74\) → rgb\(246, 243, 238\)/.test(f.detail) && f.alsoAt.includes(1280), 'dark band without its background');
  has(cmp, (f) => f.check === 'compare' && /p\.lead\.flush$/.test(f.selector) && /^other styles/.test(f.detail) && /margin-top 24px → 0px/.test(f.detail), 'margin of the lead');
});
test('compare: what children inherit, and colors that follow color, are reported once at the parent', () => {
  none(cmp, (f) => f.check === 'compare' && /band--dark > (?:h2|p)$/.test(f.selector), 'children of the dark band');
  none(cmp, (f) => f.check === 'compare' && /border-top-color|text-decoration-color/.test(f.detail), 'colors that follow color');
});
test('compare: lost and added parts, other text, and the first moved box', () => {
  has(cmp, (f) => f.check === 'compare' && /p\.note$/.test(f.selector) && /^only in the old page/.test(f.detail) && /Closed on public holidays/.test(f.detail), 'lost note');
  has(cmp, (f) => f.check === 'compare' && /div\.stack$/.test(f.selector) && /^only in the new page/.test(f.detail), 'added wrapper');
  has(cmp, (f) => f.check === 'compare' && /other text than in the old page: "Order by Friday for a Saturday cake\." → "Order by Thursday for a Saturday cake\."/.test(f.detail), 'changed text');
  has(cmp, (f) => f.check === 'compare' && /p\.lead\.flush$/.test(f.selector) && /sit elsewhere or have another size/.test(f.detail), 'moved box not at the lead');
});
test('compare: a class only the new page has does not break the pairing', () => {
  none(cmp, (f) => f.check === 'compare' && /div\.card/.test(f.selector) && !/div\.stack$/.test(f.selector), 'the card');
  const r = cmp.json.compare.runs[0];
  assert(r.width === 390 && r.paired === 16 && r.old === 17 && r.new === 17 && r.styled === 4 && r.text === 1 && r.onlyOld === 1 && r.onlyNew === 1, JSON.stringify(r));
});
test('compare: a page against itself has no difference', () => {
  assert(cmpSame.status === 0 && compared(cmpSame).length === 0, `status ${cmpSame.status} ${JSON.stringify(compared(cmpSame))}`);
  const r = cmpSame.json.compare.runs[0];
  assert(r.paired === r.old && r.old === r.new && r.styled + r.moved + r.text + r.onlyOld + r.onlyNew === 0 && r.pixels.areas === 0 && r.pixels.px === 0, JSON.stringify(r));
});
test('compare: an old page that does not load is an error, and nothing is compared', () => {
  assert(cmpGone.status === 1, `status ${cmpGone.status}`);
  has(cmpGone, (f) => f.check === 'compare' && f.severity === 'error' && /the old page answered HTTP 404; nothing was compared/.test(f.detail), 'missing old page');
});
test('compare: a login in the address of the old page is not printed', () => {
  assert(cmpLogin.status === 0 && cmpLogin.json.compare.url === `${base}/compare-old.html`, `status ${cmpLogin.status}, url ${cmpLogin.json?.compare?.url}`);
  assert(!/s3cret|demo[:@]/.test(cmpLogin.stdout + cmpLogin.stderr), 'the login is in the output');
});

// The pixels, element by element: what only moved looks the same. A difference in the styles says whether it shows;
// what no difference in styles or text explains is named as an area where it is painted.
const cmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'render-check-test-'));
const cmpImages = await run([`${base}/compare-new.html`, '--compare', `${base}/compare-old.html`, '--widths', '390', '--format', 'json', '--wait', '200', '--out', cmpOut]);
const looks = (r, w) => find(r, (f) => f.check === 'compare' && f.width === w && /^looks different from the old page/.test(f.detail));
test('compare: the pixels show what the elements cannot, a logo drawn in another color, once for all widths', () => {
  has(cmp, (f) => f.check === 'compare' && f.width === 390 && /svg\.logo$/.test(f.selector) && /^looks different from the old page: \d+ px in an area of 36×36 px at /.test(f.detail) && f.alsoAt.includes(1280), 'logo');
  none(cmp, (f) => f.check === 'compare' && /svg\.logo$/.test(f.selector) && /^other styles/.test(f.detail), 'a style difference at the logo');
});
test('compare: a difference in the styles says whether it shows', () => {
  has(cmp, (f) => f.check === 'compare' && /span\.tag$/.test(f.selector) && /padding-top 6px → 5px; it is the old picture moved 1 px up$/.test(f.detail), 'label of the tag 1 px higher in a box of the same size');
  has(cmp, (f) => f.check === 'compare' && /p\.lead\.flush$/.test(f.selector) && /margin-top 24px → 0px; it looks the same$/.test(f.detail), 'margin of the lead');
  has(cmp, (f) => f.check === 'compare' && /section\.band\.band--dark$/.test(f.selector) && /background-color [^;]+; it looks different$/.test(f.detail) && f.alsoAt.includes(1280), 'dark band without its background');
  has(cmp, (f) => f.check === 'compare' && f.width === 1280 && /button\.menu$/.test(f.selector) && /line-height normal → [\d.]+px; it is not drawn at this width$/.test(f.detail), 'menu button, hidden from 768 px');
});
test('compare: an area is listed only where no difference in styles or text explains it, and what only moved looks the same', () => {
  const at = looks(cmp, 390).map((f) => f.selector);
  assert(at.length === 1 && /svg\.logo$/.test(at[0]) && looks(cmp, 1280).length === 0, JSON.stringify(at));
  assert(cmp.json.compare.runs.every((r) => r.pixels && r.pixels.areas === 1 && r.pixels.px > 0), JSON.stringify(cmp.json.compare.runs.map((r) => r.pixels)));
});
// What a change paints beyond its element: a background around content that did not change, a shadow outside the box,
// an ::after in its element's box, list markers next to their items. A transform that changes nothing does not hide a
// drawing inside it. Seven elements with one and the same new color. The other checks run on the old page too.
const paintOut = fs.mkdtempSync(path.join(os.tmpdir(), 'render-check-test-'));
const cmpPaint = await run([`${base}/compare-paint-new.html`, '--compare', `${base}/compare-paint-old.html`, '--widths', '390', '--format', 'json', '--wait', '200', '--out', paintOut]);
test('compare: a change explains what it paints beyond its element, and nothing more', () => {
  assert(cmpPaint.json && cmpPaint.json.compare, `status ${cmpPaint.status} ${cmpPaint.stderr}`);
  has(cmpPaint, (f) => f.check === 'compare' && /section\.band$/.test(f.selector) && /background-color [^;]+; it looks different$/.test(f.detail), 'band with another background');
  has(cmpPaint, (f) => f.check === 'compare' && /div\.panel$/.test(f.selector) && /box-shadow [^;]+; it looks different$/.test(f.detail), 'panel with another shadow');
  has(cmpPaint, (f) => f.check === 'compare' && /a\.more::after$/.test(f.selector) && /color [^;]+; it looks different$/.test(f.detail), 'arrow after the link');
  has(cmpPaint, (f) => f.check === 'compare' && /div\.frame$/.test(f.selector) && /transform none → [^;]+; it looks the same$/.test(f.detail), 'transform that changes nothing');
  const at = looks(cmpPaint, 390).map((f) => f.selector);
  assert(at.length === 1 && /svg\.mark$/.test(at[0]), JSON.stringify(at));
});
test('compare: elements with the same difference are one finding that says how many more there are', () => {
  has(cmpPaint, (f) => f.check === 'compare' && /li\.price$/.test(f.selector) && /color [^;]+; it looks different; the same in 6 more element\(s\): li\.price \(4\), p\.small \(2\)$/.test(f.detail), 'prices and small lines');
  none(cmpPaint, (f) => f.check === 'compare' && /p\.small$/.test(f.selector), 'a finding of its own for a small line');
  assert(cmpPaint.json.compare.runs[0].styled === 14, JSON.stringify(cmpPaint.json.compare.runs[0]));
});
test('compare: the checks run on the old page too, and a finding says whether the old page has it', () => {
  has(cmpPaint, (f) => f.check === 'target-size' && /a\.more$/.test(f.selector) && f.old === 'same', 'small link in both pages');
  has(cmpPaint, (f) => f.check === 'contrast' && /p\.hint$/.test(f.selector) && f.old === 'other' && f.oldSeverity === 'error' && /^3\.30:1 #8f8478 on #f6f3ee/.test(f.oldDetail), 'pale in both pages, paler here');
  has(cmpPaint, (f) => f.check === 'contrast' && /p\.fine$/.test(f.selector) && f.old === undefined, 'pale only here');
  const o = cmpPaint.json.compare.runs[0].oldChecks;
  assert(o && o.other === 1 && o.same >= 1 && o.gone.length === 1 && o.gone[0].check === 'contrast' && /p\.gone$/.test(o.gone[0].selector), JSON.stringify(o));
  const md = fs.readFileSync(path.join(paintOut, 'report.md'), 'utf8');
  assert(/\[also in the old page\]/.test(md) && /\[in the old page: 3\.30:1 #8f8478/.test(md) && /only the old page has, at 390 px: contrast error p\.gone/.test(md), md.slice(-1500));
});
fs.rmSync(paintOut, { recursive: true, force: true });
test('compare: with --out, the old page and the new one with what looks different marked', () => {
  assert(cmpImages.status === 0, `status ${cmpImages.status} ${cmpImages.stderr}`);
  for (const name of ['old-390.png', 'compare-390.png']) {
    const png = fs.readFileSync(path.join(cmpOut, name));
    assert(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && png.readUInt32BE(16) === 390, `${name} is no 390 px wide PNG`);
  }
  assert(JSON.stringify(cmpImages.json.compare.runs[0].pixels.images) === '["old-390.png","compare-390.png"]', JSON.stringify(cmpImages.json.compare.runs[0].pixels));
  const md = fs.readFileSync(path.join(cmpOut, 'report.md'), 'utf8');
  assert(/!\[390 px, the old page\]\(old-390\.png\) !\[390 px, what looks different\]\(compare-390\.png\)/.test(md), md.slice(-600));
});
fs.rmSync(cmpOut, { recursive: true, force: true });

for (const res of hanging) res.destroy();
server.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
