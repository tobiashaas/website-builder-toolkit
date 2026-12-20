#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Tobias Haas
//
// render-check: renders a live URL in the local Chrome through the Chrome DevTools Protocol
// and measures what a screenshot can't show: reflow, text contrast, gradient text, animations,
// alt text, accessible names, target size, zoom lock, console errors. Screenshots per width.
// Node 22+ (global WebSocket), zero dependencies. Usage: scripts/README.md
//
//   node scripts/render-check.mjs <url> [--widths 320,390,768,1024,1280,1440,1920]
//        [--format text|json] [--out <dir>|--no-out] [--reduced-motion] [--color-scheme light|dark] [--level aa|aaa]
//        [--wait 3000] [--timeout 30] [--chrome <path>] [--layout-shift] [--long-content] [--css-effect] [--css-only <pattern>] [--direction <file>]

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import zlib from 'node:zlib';
import { spawn, spawnSync } from 'node:child_process';

const VERSION = '0.1.0';
const DEFAULT_WIDTHS = [320, 390, 768, 1024, 1280, 1440, 1920]; // 320 px is the WCAG 1.4.10 reflow minimum
const START_TIMEOUT = 30000;
const LOAD_TIMEOUT = 45000;
const NAV_TIMEOUT = 30; // seconds a page may take to answer; --timeout changes it
const CDP_TIMEOUT = 120000; // one CDP command; without a limit a page that is stuck in a script holds the run for ever
const CSS_EFFECT_TIMEOUT = 600000; // the CSS effect probe is one command and takes minutes on a large page
const CONTRAST_CAP = 300;
const SAMPLE_WINDOWS = 60; // screens per width on which colors are read from the rendered pixels
const SAMPLE_MAX = 60000; // pixels read per text
const SHOT_MAX_HEIGHT = 16000;
const REVEAL_MIN = 3; // elements that fade in on scroll before it is a finding
const LONG_CAP = 300; // texts tested per width with --long-content
const LONG_BUDGET = 10000; // ms per width
const LONG_LIST = 12; // findings listed per width
const FOCUS_CAP = 60; // Tab stops walked per width
const SLOW_4G = { offline: false, latency: 562.5, downloadThroughput: 188744, uploadThroughput: 86400 }; // the DevTools preset
const CSS_EFFECT_CAP = 4000; // declarations tested per width
const CSS_EFFECT_LIST = 80; // findings listed before the rest is summed up
const CSS_EFFECT_SAMPLE = 300; // matched elements compared per rule; more are sampled evenly
// Stylesheets nobody on the project edits: WordPress core, plugins, the compiled Automatic.css (also by file name,
// as in static exports), reset and normalize files, the Bricks theme, packages.
// Left out of --css-effect unless --css-only names them.
const CSS_VENDOR = String.raw`/wp-includes/|/wp-admin/|/plugins/|/automatic-css/|/themes/bricks/|/node_modules/|/[^/?]*(?:automatic|acss|reset|normalize)[^/?]*\.css|<style#(?:global-styles|wp-block-library|classic-theme-styles|core-block-supports|wp-emoji|automatic)`;

// Style position (site-direction): one stage per axis, with the range each stage allows on the render.
// The same axes and stages as in slop-lint; that script reads literal CSS, this one measures computed values.
const STYLE_AXES = {
  density: { airy: [96, Infinity], regular: [56, 95.99], dense: [0, 55.99] }, // median vertical section padding in px
  type_contrast: { flat: [0, 2], medium: [2.01, 3.5], strong: [3.51, Infinity] }, // largest font size divided by body size
  shape: { sharp: [0, 2], soft: [3, 10], round: [10.01, Infinity] }, // corner radius in px
  color_budget: { 'one-accent': 1, 'two-families': 2, colorful: Infinity }, // hue families besides neutrals
  imagery: { photo: true, illustration: true, 'type-only': false }, // is there an image in the first viewport
};
const STYLE_LIST = 12; // findings listed per axis before the rest is summed up

// Reads the style: block from the front matter of a direction file or brand profile. Returns {} when there is none.
function readStyle(file) {
  const src = fs.readFileSync(file, 'utf8');
  const fm = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(src);
  const style = {};
  if (!fm) return style;
  let inside = false;
  for (const raw of fm[1].split(/\r?\n/)) {
    if (/^style\s*:\s*(#.*)?$/.test(raw)) { inside = true; continue; }
    if (!inside) continue;
    if (/^\S/.test(raw)) break;
    const m = /^\s+([\w-]+)\s*:\s*["']?([\w-]*)["']?\s*(?:#.*)?$/.exec(raw);
    if (!m || !m[2]) continue;
    const axis = m[1].replace('-', '_'), stage = m[2].toLowerCase();
    if (!STYLE_AXES[axis]) continue;
    if (!(stage in STYLE_AXES[axis])) throw new Error(`style.${axis}: "${m[2]}" is not one of ${Object.keys(STYLE_AXES[axis]).join(', ')}`);
    style[axis] = stage;
  }
  return style;
}

// Whether someone is named under confirmed_by in the front matter of a direction file.
function directionConfirmed(file) {
  const fm = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(fs.readFileSync(file, 'utf8'));
  const m = fm && /^confirmed_by[ \t]*:(.*)$/m.exec(fm[1]);
  return !!m && m[1].replace(/(^|\s)#.*$/, '').trim().replace(/^(["'])(.*)\1$/, '$2').trim() !== '';
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
function usage(msg) {
  if (msg) process.stderr.write(`render-check: ${msg}\n`);
  process.stderr.write(`usage: node render-check.mjs <url> [--widths 320,390,768,1024,1280,1440,1920]
       [--format text|json] [--out <dir>|--no-out] [--reduced-motion] [--color-scheme light|dark] [--level aa|aaa]
       [--wait <ms>] [--timeout <seconds>] [--chrome <path>] [--layout-shift] [--long-content] [--css-effect] [--css-only <pattern>] [--direction <file>]
`);
  process.exit(2);
}

function parseArgs(argv) {
  const a = { widths: DEFAULT_WIDTHS, format: 'text', out: undefined, reducedMotion: false, colorScheme: 'light', level: 'aa', wait: 3000, timeout: NAV_TIMEOUT, chrome: null, url: null, cssEffect: null, direction: null, layoutShift: false, longContent: false };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    const val = () => { const v = argv[++i]; if (v === undefined) usage(`${t} needs a value`); return v; };
    if (t === '--widths') {
      a.widths = val().split(',').map((s) => Number(s.trim()));
      if (!a.widths.length || a.widths.some((w) => !Number.isInteger(w) || w < 200 || w > 4000)) usage('--widths takes integers between 200 and 4000, comma-separated');
    } else if (t === '--format') { a.format = val(); if (!['text', 'json'].includes(a.format)) usage('--format is text or json'); }
    else if (t === '--out') a.out = val();
    else if (t === '--no-out') a.out = null;
    else if (t === '--reduced-motion') a.reducedMotion = true;
    else if (t === '--color-scheme') { a.colorScheme = val().toLowerCase(); if (!['light', 'dark'].includes(a.colorScheme)) usage('--color-scheme is light or dark'); }
    else if (t === '--level') { a.level = val().toLowerCase(); if (!['aa', 'aaa'].includes(a.level)) usage('--level is aa or aaa'); }
    else if (t === '--wait') { a.wait = Number(val()); if (!Number.isFinite(a.wait) || a.wait < 0) usage('--wait takes milliseconds'); }
    else if (t === '--timeout') { a.timeout = Number(val()); if (!(a.timeout > 0 && a.timeout <= 3600)) usage('--timeout takes seconds, above 0 and up to 3600'); }
    else if (t === '--chrome') a.chrome = val();
    else if (t === '--direction') a.direction = val();
    else if (t === '--layout-shift') a.layoutShift = true;
    else if (t === '--long-content') a.longContent = true;
    else if (t === '--css-effect') a.cssEffect = a.cssEffect || [];
    else if (t === '--css-only') a.cssEffect = val().split(',').map((x) => x.trim()).filter(Boolean);
    else if (t === '-h' || t === '--help') usage();
    else if (t.startsWith('--')) usage(`unknown option ${t}`);
    else if (!a.url) a.url = t;
    else usage(`unexpected argument ${t}`);
  }
  if (!a.url) usage('no URL given');
  try { const u = new URL(a.url); if (!/^https?:$/.test(u.protocol)) throw 0; } catch { usage(`not an http(s) URL: ${echoed(a.url)}`); }
  return a;
}

// ---------------------------------------------------------------------------
// Output folder: website-builder/reports/<date>-<slug>-render/ when a data folder exists; a later run of the same
// page on that day writes <date>-<slug>-render-02/ and so on
// ---------------------------------------------------------------------------
function findDataFolder(start) {
  let dir = path.resolve(start);
  for (;;) {
    const cand = path.join(dir, 'website-builder');
    if (fs.existsSync(cand) && fs.statSync(cand).isDirectory()) return cand;
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}
function slugFor(url) {
  const u = new URL(url);
  const s = `${u.hostname.replace(/^www\./, '')}${u.pathname}`.toLowerCase().replace(/\.(html?|php)$/, '');
  return s.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'page';
}
// The local date, as in the other scripts: late in the evening the UTC date is already the next day, or still the last.
const today = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
// A report folder is never written twice. A run that finds the name taken writes next to it, as <name>-02, <name>-03
// and so on. mkdir without `recursive` fails when the folder exists, so two runs that start at the same moment
// do not end in one folder either.
function freshFolder(base) {
  fs.mkdirSync(path.dirname(base), { recursive: true });
  for (let n = 1; n <= 999; n++) {
    const dir = n === 1 ? base : `${base}-${String(n).padStart(2, '0')}`;
    try { fs.mkdirSync(dir); return dir; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  throw new Error(`no free folder name left next to ${base}`);
}
// A run that ends before it wrote a file leaves no empty report folder behind, or the next run would be numbered -02
// next to nothing. rmdir removes an empty folder only.
let ownFolder = null;
const dropEmptyFolder = () => { if (ownFolder) { try { fs.rmdirSync(ownFolder); } catch {} } };
process.on('exit', dropEmptyFolder);
// The address of a staging copy can carry a login (https://user:password@host/). It reaches the browser and no report:
// printable() gives the URL without it, and withoutLogin() cuts it from a finished report, because Chrome names every
// URL of such a page with it (the document, its redirects, failed requests, the scripts of an error).
function printable(url) {
  try { const u = new URL(url); if (!u.username && !u.password) return url; u.username = ''; u.password = ''; return u.href; } catch { return url; }
}
function withoutLogin(url) {
  let u;
  try { u = new URL(url); } catch { return (s) => s; }
  if (!u.username && !u.password) return (s) => s;
  // Whatever stands as a login before this host is cut, however the browser spells it.
  const login = new RegExp(`://[^\\s/?#@]*@(?=${u.host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'g');
  return (s) => s.replace(login, '://');
}
// An address that is turned down is echoed back in the error message, but not when it has an @ in it: then it may
// hold a login, and where the login ends cannot be told in an address that is no web address.
const echoed = (u) => (String(u).includes('@') ? '(not shown: it has an @ in it and may hold a login)' : u);

// ---------------------------------------------------------------------------
// Chrome discovery and launch
// ---------------------------------------------------------------------------
function findChrome(explicit) {
  if (explicit) return fs.existsSync(explicit) ? explicit : null;
  const env = process.env.CHROME_PATH;
  if (env && fs.existsSync(env)) return env;
  const cands = [];
  if (process.platform === 'win32') {
    const roots = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
    for (const r of roots) cands.push(path.join(r, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    for (const r of roots) cands.push(path.join(r, 'Chromium', 'Application', 'chrome.exe'));
    for (const r of roots) cands.push(path.join(r, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
  } else if (process.platform === 'darwin') {
    for (const base of ['/Applications', path.join(os.homedir(), 'Applications')]) {
      cands.push(`${base}/Google Chrome.app/Contents/MacOS/Google Chrome`, `${base}/Chromium.app/Contents/MacOS/Chromium`, `${base}/Microsoft Edge.app/Contents/MacOS/Microsoft Edge`);
    }
  } else {
    for (const bin of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) {
      const r = spawnSync('which', [bin], { encoding: 'utf8' });
      if (r.status === 0 && r.stdout.trim()) cands.push(r.stdout.trim());
    }
    cands.push('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium');
  }
  return cands.find((c) => { try { return fs.statSync(c).isFile(); } catch { return false; } }) || null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The Chrome this run started is ended and its profile folder removed on every way out: normal end, error,
// time limit and signal. endChrome does that. stopping: a signal or an error is ending the run early; what set it
// ends Chrome and this process, everything else stays quiet.
let endChrome = async () => {};
let stopping = false;

// Chrome keeps the socket of a profile in a folder of its own in the temp folder (com.google.Chrome.XXXXXX on macOS,
// org.chromium.Chromium.XXXXXX on Linux) and leaves it there when it is ended by a signal. The profile links to it:
// that is how the folder of this run is told from the one of the user's own browser. Only the two files Chrome puts
// there are removed, and the folder only when it is empty then.
function socketFolderOf(profile) {
  try { return path.dirname(fs.readlinkSync(path.join(profile, 'SingletonSocket'))); } catch { return null; }
}
function removeSocketFolder(dir) {
  if (!dir || !path.isAbsolute(dir)) return;
  for (const name of ['SingletonSocket', 'SingletonCookie']) { try { fs.unlinkSync(path.join(dir, name)); } catch {} }
  try { fs.rmdirSync(dir); } catch {}
}

async function launchChrome(bin) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'render-check-'));
  // --disable-component-update: a profile that lives for one run needs no updates. Without it Chrome starts downloads
  // during the measurement and leaves an empty folder for them in the temp folder.
  const args = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--disable-background-networking', '--disable-component-update', '--disable-sync', '--hide-scrollbars', '--mute-audio', '--force-color-profile=srgb',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'];
  if (process.platform === 'linux' && process.getuid && process.getuid() === 0) args.unshift('--no-sandbox');
  let proc;
  // stderr is a pipe because Chrome's helper processes share it: it closes ('close') when the last of them is gone.
  try { proc = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] }); } catch (e) {
    fs.rmSync(profile, { recursive: true, force: true });
    throw new Error(`Chrome could not be started: ${e.message}`);
  }
  if (proc.stderr) proc.stderr.resume();
  let exited = false, closed = false, startError = null;
  proc.on('exit', () => { exited = true; });
  proc.on('close', () => { closed = true; });
  // A path that is no program or may not be run comes back as an 'error' event; without a listener that is an uncaught exception.
  proc.on('error', (e) => { if (proc.pid === undefined) { startError = e; exited = closed = true; } });
  const until = (ev, ms) => new Promise((res) => { if (ev === 'exit' ? exited : closed) return res(); const t = setTimeout(res, ms); proc.once(ev, () => { clearTimeout(t); res(); }); });
  let ended = null;
  const cleanup = () => (ended ||= (async () => {
    // Chrome has to be gone first, helper processes included: while they shut down they still write into the profile,
    // and a folder that is removed too early comes back.
    try { proc.kill(); } catch {}
    await until('exit', 5000);
    if (!exited) { try { proc.kill('SIGKILL'); } catch {} await until('exit', 2000); }
    await until('close', 2000);
    const socketFolder = socketFolderOf(profile); // read now: Chrome is gone and the profile is still there
    for (let i = 0; i < 10; i++) {
      try { fs.rmSync(profile, { recursive: true, force: true }); break; } catch { await sleep(300); }
    }
    removeSocketFolder(socketFolder);
  })());
  endChrome = cleanup;
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(sig, () => {
    stopping = true;
    // No handler is left by now (once), so the same signal ends this process the way it would have without one.
    // A signal ends the process without the exit event, so the empty report folder is removed here.
    cleanup().then(() => { dropEmptyFolder(); if (process.platform === 'win32') process.exit(130); else process.kill(process.pid, sig); });
  });
  // Chrome writes the chosen port into DevToolsActivePort; startup can take more than 10 s.
  const portFile = path.join(profile, 'DevToolsActivePort');
  const t0 = Date.now();
  while (Date.now() - t0 < START_TIMEOUT) {
    if (exited) break;
    try {
      const port = fs.readFileSync(portFile, 'utf8').split(/\r?\n/)[0].trim();
      if (port) {
        const info = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
        return { info, cleanup };
      }
    } catch {}
    await sleep(250);
  }
  await cleanup();
  throw new Error(startError ? `Chrome could not be started: ${startError.message}` : `Chrome did not open its debugging port within ${START_TIMEOUT / 1000} s (${bin})`);
}

// Minimal CDP client over one browser WebSocket, flat sessions. Every call ends: with its answer, at its time limit,
// or when the tab crashed or the connection is lost because the browser ended or was killed.
async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', () => rej(new Error('CDP WebSocket failed')), { once: true }); });
  let id = 0;
  const pending = new Map();
  const listeners = new Set();
  let lost = null; // the error every call and wait gets once the tab crashed or the connection is gone; neither answers any more
  let drop;
  const dropped = new Promise((_, rej) => { drop = rej; });
  dropped.catch(() => {});
  const fail = (i, err) => { const p = pending.get(i); if (!p) return; pending.delete(i); clearTimeout(p.timer); p.rej(err); };
  const end = (why) => { if (lost) return; lost = new Error(why); for (const i of [...pending.keys()]) fail(i, lost); drop(lost); };
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(typeof e.data === 'string' ? e.data : Buffer.from(e.data).toString());
    if (m.id && pending.has(m.id)) {
      const { res, rej, timer } = pending.get(m.id);
      pending.delete(m.id);
      clearTimeout(timer);
      if (m.error) rej(new Error(`${m.error.message}${m.error.data ? ` (${m.error.data})` : ''}`)); else res(m.result);
    } else if (m.method) {
      if (m.method === 'Inspector.targetCrashed') end('the tab with the page crashed');
      for (const l of listeners) l(m);
    }
  });
  ws.addEventListener('close', () => end('Chrome ended or closed the connection before the check was done'));
  const send = (method, params = {}, sessionId, limit = CDP_TIMEOUT) => new Promise((res, rej) => {
    if (lost) return rej(lost);
    const i = ++id;
    const timer = setTimeout(() => fail(i, Object.assign(new Error(`Chrome did not answer ${method} within ${limit / 1000} s (the page may be stuck in a script)`), { timedOut: true })), limit);
    pending.set(i, { res, rej, timer });
    ws.send(JSON.stringify(sessionId ? { id: i, method, params, sessionId } : { id: i, method, params }));
  });
  // wait: a pause that ends at once, with that error, when that happens.
  return { send, wait: (ms) => Promise.race([sleep(ms), dropped]), on: (fn) => listeners.add(fn), off: (fn) => listeners.delete(fn), close: () => ws.close() };
}

// ---------------------------------------------------------------------------
// WCAG 2.x contrast formula, shared with site-accessibility (single source).
import { luminance, ratio } from '../../site-accessibility/scripts/contrast.mjs';
function over(top, under) {
  const a = top.a + under.a * (1 - top.a);
  if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
  const mix = (t, u) => (t * top.a + u * under.a * (1 - top.a)) / a;
  return { r: mix(top.r, under.r), g: mix(top.g, under.g), b: mix(top.b, under.b), a };
}
const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
const fmtRatio = (r) => { const t = (Math.floor(r * 100) / 100).toFixed(2); return `${t}:1`; };
const isLarge = (px, weight) => px >= 24 || (px >= 18.66 && weight >= 700);
const minRatio = (large, level) => (level === 'aaa' ? (large ? 4.5 : 7) : (large ? 3 : 4.5));
const closeTo = (p, q) => Math.abs(p.r - q.r) <= 3 && Math.abs(p.g - q.g) <= 3 && Math.abs(p.b - q.b) <= 3;
const sameColors = (a, b) => a.every((p) => b.some((q) => closeTo(p, q))) && b.every((q) => a.some((p) => closeTo(p, q)));

// ---------------------------------------------------------------------------
// Colors from the rendered pixels. Where styles cannot say what lies behind a text or what color reaches the screen
// (a panel drawn by a pseudo-element, an svg, opacity, a filter, a blend mode), two screenshots of the text's place do:
// one with the text hidden, one with the text's line boxes filled with the text color. Both are drawn by the page as a
// highlight of the text (CSS Custom Highlight API), so everything the page does to the text is done to them.
// ---------------------------------------------------------------------------
// A PNG as Chrome writes it: 8 bit, RGB or RGBA, not interlaced.
function decodePng(buf) {
  let p = 8, w = 0, h = 0, type = 0;
  const idat = [];
  while (p + 8 <= buf.length) {
    const len = buf.readUInt32BE(p), name = buf.toString('latin1', p + 4, p + 8);
    if (name === 'IHDR') { w = buf.readUInt32BE(p + 8); h = buf.readUInt32BE(p + 12); type = buf[p + 17]; if (buf[p + 16] !== 8 || buf[p + 20] !== 0) throw new Error('PNG is not 8 bit or is interlaced'); }
    else if (name === 'IDAT') idat.push(buf.subarray(p + 8, p + 8 + len));
    p += 12 + len;
  }
  const bpp = type === 6 ? 4 : type === 2 ? 3 : 0;
  if (!bpp || !w || !h) throw new Error(`PNG color type ${type} is not supported`);
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * bpp, data = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? data[dst + x - bpp] : 0, b = y ? data[dst + x - stride] : 0, c = x >= bpp && y ? data[dst + x - stride - bpp] : 0;
      let v = raw[src + x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      data[dst + x] = v & 255;
    }
  }
  return { w, h, bpp, data };
}

// Runs in the page, one phase per call.
// begin: the rules for the highlights; text shadows and CSS animations rest while the pixels are read.
// window: scrolls to one screen, hides the texts named and returns their line boxes. solid: fills these boxes with
// each text's color. clear: takes the highlights away. end: takes the rules away.
function sampleStep(o) {
  const key = '__renderCheckSample';
  const st = window[key] || (window[key] = {});
  if (o.phase === 'begin') {
    // Without the highlight API (Chrome before 105) nothing is changed and nothing is measured.
    if (typeof Highlight === 'undefined' || !CSS.highlights) { delete window[key]; return false; }
    st.x = window.scrollX; st.y = window.scrollY;
    const off = 'color: transparent !important; -webkit-text-fill-color: transparent !important; -webkit-text-stroke-color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important;';
    st.still = new CSSStyleSheet();
    st.still.replaceSync('[data-rc-i] { transition: none !important; }');
    st.rules = new CSSStyleSheet();
    st.rules.replaceSync(`[data-rc-i] { text-shadow: none !important; } *, *::before, *::after { animation-play-state: paused !important; } ::highlight(rc-hide) { ${off} }${o.colors.map((c, n) => ` ::highlight(rc-${n}) { ${off} background-color: ${c} !important; }`).join('')}`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, st.still, st.rules];
    return true;
  }
  const clear = () => {
    CSS.highlights.delete('rc-hide');
    for (const n of (st.groups || new Map()).keys()) CSS.highlights.delete(`rc-${n}`);
  };
  if (o.phase === 'window') {
    window.scrollTo({ left: 0, top: o.y, behavior: 'instant' });
    st.groups = new Map();
    const all = [], rects = {}, later = [], taken = [];
    const meet = (a, b) => a[0] < b[0] + b[2] - 1 && b[0] < a[0] + a[2] - 1 && a[1] < b[1] + b[3] - 1 && b[1] < a[1] + a[3] - 1;
    for (const [i, n] of o.texts) {
      const el = document.querySelector(`[data-rc-i="${i}"]`);
      if (!el) continue;
      const boxes = [], ranges = [];
      for (const node of el.childNodes) {
        if (node.nodeType !== 3 || !node.nodeValue.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        ranges.push(range);
        for (const q of range.getClientRects()) {
          const x0 = Math.max(0, Math.ceil(q.left)), y0 = Math.max(0, Math.ceil(q.top)), x1 = Math.min(innerWidth, Math.floor(q.right)), y1 = Math.min(innerHeight, Math.floor(q.bottom));
          if (x1 - x0 >= 4 && y1 - y0 >= 4) boxes.push([x0 + Math.round(window.scrollX), y0 + Math.round(window.scrollY), x1 - x0, y1 - y0]);
        }
      }
      // Two texts in one place (one of them clipped or covered, slides that lie on top of each other) would be read as
      // one: the later one waits for a screen of its own.
      if (boxes.some((b) => taken.some((t) => meet(b, t)))) { later.push(i); continue; }
      taken.push(...boxes);
      all.push(...ranges);
      if (!st.groups.has(n)) st.groups.set(n, []);
      st.groups.get(n).push(...ranges);
      if (boxes.length) rects[i] = boxes.slice(0, 8);
    }
    CSS.highlights.set('rc-hide', new Highlight(...all));
    return { rects, later };
  }
  if (o.phase === 'solid') {
    CSS.highlights.delete('rc-hide');
    for (const [n, ranges] of st.groups) CSS.highlights.set(`rc-${n}`, new Highlight(...ranges));
    return true;
  }
  if (o.phase === 'clear') { clear(); st.groups = null; return true; }
  if (o.phase === 'end') {
    clear();
    // Shadows come back while transitions are still off, so that nothing fades in afterwards.
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== st.rules);
    void document.body.offsetHeight;
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== st.still);
    window.scrollTo({ left: st.x || 0, top: st.y || 0, behavior: 'instant' });
    delete window[key];
    return true;
  }
  return null;
}

// A: the screen with the texts hidden. B: with their line boxes filled with the text color. rects: the line boxes of
// one text inside both. A gives the background and B the text color, pixel by pixel.
function readSample(A, B, rects, text, need) {
  if (A.w !== B.w || A.h !== B.h) return null;
  const at = (img, x, y) => { const o = (y * img.w + x) * img.bpp; return (img.data[o] << 16) | (img.data[o + 1] << 8) | img.data[o + 2]; };
  const near = (p, q) => Math.abs((p >> 16) - (q >> 16)) <= 2 && Math.abs(((p >> 8) & 255) - ((q >> 8) & 255)) <= 2 && Math.abs((p & 255) - (q & 255)) <= 2;
  const rgb = (p) => ({ r: p >> 16, g: (p >> 8) & 255, b: p & 255, a: 1 });
  const most = (list) => { const m = new Map(); for (const v of list) m.set(v, (m.get(v) || 0) + 1); let best = null, n = 0; for (const [v, c] of m) if (c > n) { best = v; n = c; } return best; };
  const area = rects.reduce((n, r) => n + r[2] * r[3], 0);
  const step = Math.max(1, Math.ceil(Math.sqrt(area / SAMPLE_MAX)));
  const backs = [], fills = [];
  // One pixel in from every edge: an edge can be a blend of both colors.
  for (const [rx, ry, rw, rh] of rects) {
    for (let y = ry + 1; y < Math.min(ry + rh, A.h) - 1; y += step) for (let x = rx + 1; x < Math.min(rx + rw, A.w) - 1; x += step) { backs.push(at(A, x, y)); fills.push(at(B, x, y)); }
  }
  if (!backs.length) return null;
  // A color that looks flat can vary by a step or two: the most frequent value stands for it. And where the fill has
  // the color the styles give (the text color over this background), that exact color is taken.
  const bm = most(backs), fm = most(fills.filter((f, k) => !near(f, backs[k])));
  const pairs = new Map();
  let drawn = 0;
  for (let k = 0; k < backs.length; k++) {
    const bg = rgb(near(backs[k], bm) ? bm : backs[k]), styled = over(text, bg);
    let fg;
    if (near(fills[k], backs[k])) {
      // Nothing changed here: the text has the color of what lies behind it, or it is not drawn at this spot at all
      // (clipped, covered, hidden).
      if (ratio(styled, bg) >= 1.1) continue;
      fg = styled;
    } else {
      const seen = rgb(fills[k]);
      fg = closeTo(seen, styled) ? styled : near(fills[k], fm) ? rgb(fm) : seen;
    }
    drawn++;
    const id = `${hex(fg)}${hex(bg)}`;
    let e = pairs.get(id);
    if (!e) { e = { fg, bg, r: ratio(fg, bg), n: 0 }; pairs.set(id, e); }
    e.n++;
  }
  if (drawn < Math.max(8, backs.length * 0.05)) return { kind: 'covered' };
  const low = [...pairs.values()].filter((e) => e.r < need);
  const share = low.reduce((n, e) => n + e.n, 0) / drawn;
  if (share <= 0.02) return { kind: 'pass' };
  // The lowest ratio that a felt part of the text has; single pixels do not count.
  const felt = low.filter((e) => e.n >= drawn * 0.01);
  const worst = (felt.length ? felt : low).reduce((x, y) => (y.r < x.r ? y : x));
  if (share < 0.98) return { kind: 'mixed', share, worst };
  const common = low.reduce((x, y) => (y.n > x.n ? y : x));
  return common.n >= drawn * 0.9 ? { kind: 'pair', fg: common.fg, bg: common.bg, r: common.r } : { kind: 'pair', fg: worst.fg, bg: worst.bg, r: worst.r, varied: true };
}

// wanted: [{ t, text, need }], t from the probe, text its color. Returns what readSample says, by index of the text.
// Texts that lie within half a screen of each other share two screenshots; the first of them sits a quarter down its
// screen, below what sticks to the top edge.
async function samplePixels(s, wanted, viewH) {
  const step = async (o) => (await s('Runtime.evaluate', { expression: `(${sampleStep})(${JSON.stringify(o)})`, returnByValue: true })).result?.value;
  const colors = [...new Set(wanted.map((x) => x.t.color))];
  const todo = wanted.filter((x) => x.t.ty !== null).sort((a, b) => a.t.ty - b.t.ty);
  const out = new Map();
  if (!await step({ phase: 'begin', colors })) return out;
  for (const x of wanted) if (x.t.ty === null) out.set(x.t.i, { kind: 'covered' }); // no line of it has a size
  try {
    for (let screens = 0; todo.length; screens++) {
      if (screens === SAMPLE_WINDOWS) { for (const x of todo) out.set(x.t.i, { kind: 'late' }); break; }
      const first = todo[0].t.ty;
      let group = [];
      while (todo.length && todo[0].t.ty - first <= viewH / 2) group.push(todo.shift());
      const g = await step({ phase: 'window', y: Math.max(0, Math.round(first - viewH / 4)), texts: group.map((x) => [x.t.i, colors.indexOf(x.t.color)]) });
      if (g && g.later.length) {
        todo.unshift(...group.filter((x) => g.later.includes(x.t.i)));
        group = group.filter((x) => !g.later.includes(x.t.i));
      }
      // A text without a place on this screen: off to the side, or too small to read.
      if (g) for (const x of group) if (!g.rects[x.t.i]) out.set(x.t.i, { kind: 'covered' });
      const boxes = g ? Object.values(g.rects).flat() : [];
      if (boxes.length) {
        const x0 = Math.min(...boxes.map((r) => r[0])), y0 = Math.min(...boxes.map((r) => r[1]));
        const clip = { x: x0, y: y0, width: Math.max(...boxes.map((r) => r[0] + r[2])) - x0, height: Math.max(...boxes.map((r) => r[1] + r[3])) - y0, scale: 1 };
        const shot = async () => decodePng(Buffer.from((await s('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: false })).data, 'base64'));
        try {
          const A = await shot();
          await step({ phase: 'solid' });
          const B = await shot();
          for (const x of group) {
            const rects = g.rects[x.t.i];
            if (rects) out.set(x.t.i, readSample(A, B, rects.map(([rx, ry, w, h]) => [rx - x0, ry - y0, w, h]), x.text, x.need));
          }
        } catch (e) {
          if (e.timedOut) throw e; // a screenshot that cannot be read leaves these texts unmeasured
        }
      }
      await step({ phase: 'clear' });
    }
  } finally {
    await step({ phase: 'end' }).catch(() => {});
  }
  return out;
}

// ---------------------------------------------------------------------------
// In-page probe (stringified and run with Runtime.evaluate). Must be self-contained.
// ---------------------------------------------------------------------------
function pageProbe(opts) {
  const docEl = document.documentElement;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const colorCache = new Map();
  const rgba = (str) => {
    if (colorCache.has(str)) return colorCache.get(str);
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000';
    ctx.fillStyle = str;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    const c = { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
    if (/^\s*transparent\s*$/i.test(str) || /rgba\([^)]*,\s*0\s*\)$/.test(str)) c.a = 0;
    colorCache.set(str, c);
    return c;
  };
  if (opts.convert) return opts.convert.map(rgba);

  const sel = (el, pseudo) => {
    const parts = [];
    let e = el;
    for (let i = 0; i < 3 && e && e.nodeType === 1 && e !== document.body && e !== docEl; i++) {
      let s = e.tagName.toLowerCase();
      if (e.id) { parts.unshift(s + '#' + CSS.escape(e.id)); break; }
      const cls = [...e.classList].slice(0, e === el ? 4 : 2);
      if (cls.length) s += '.' + cls.map((c) => CSS.escape(c)).join('.');
      parts.unshift(s);
      e = e.parentElement;
    }
    return (parts.join(' > ') || el.tagName.toLowerCase()) + (pseudo || '');
  };
  const hiddenByOpacity = (el) => { for (let e = el; e; e = e.parentElement) if (getComputedStyle(e).opacity === '0') return true; return false; };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return false;
    if (getComputedStyle(el).visibility !== 'visible') return false;
    return !hiddenByOpacity(el);
  };
  const exposed = (el) => !el.closest('[aria-hidden="true"], [inert]');
  const splitLayers = (v) => { const out = []; let d = 0, from = 0; for (let i = 0; i < v.length; i++) { if (v[i] === '(') d++; else if (v[i] === ')') d--; else if (v[i] === ',' && !d) { out.push(v.slice(from, i).trim()); from = i + 1; } } out.push(v.slice(from).trim()); return out; };
  const sample = (t) => t.replace(/\s+/g, ' ').trim().slice(0, 50);
  const out = { vw: docEl.clientWidth, sw: docEl.scrollWidth, title: document.title, overflow: [], gradient: [], animations: [], images: [], names: [], targets: [], leading: [], measure: [], split: [], addresses: [], upscaled: [], text: [], viewport: null, hero: null, highPriority: 0, navs: [], style: null };

  // 1. Reflow: outermost elements past the right edge; skip fixed subtrees and descendants of x-clipping boxes.
  if (out.sw > out.vw) {
    const state = new Map();
    for (const el of document.body.querySelectorAll('*')) {
      const ps = state.get(el.parentElement) || {};
      if (ps.skip) { state.set(el, { skip: true }); continue; }
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' || cs.display === 'none') { state.set(el, { skip: true }); continue; }
      const r = el.getBoundingClientRect();
      const off = r.width > 0 && r.right > out.vw + 0.5;
      if (off && !ps.off) out.overflow.push({ selector: sel(el), width: Math.round(r.width), right: Math.round(r.right), minWidth: cs.minWidth, cssWidth: cs.width });
      // Any overflow-x other than visible (hidden, clip, auto, scroll) or paint containment keeps children out of the page width.
      state.set(el, { skip: cs.overflowX !== 'visible' || /paint|strict|content/.test(cs.contain), off: ps.off || off });
    }
  }

  // 3. Gradient text and animations.
  for (const el of document.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    if ((cs.backgroundClip === 'text' || cs.webkitBackgroundClip === 'text') && el.textContent.trim()) {
      out.gradient.push({ selector: sel(el), background: cs.backgroundImage.slice(0, 80), text: sample(el.textContent) });
    }
  }
  const TRANSFORMISH = new Set(['transform', 'translate', 'rotate', 'scale', 'offsetDistance', 'left', 'top', 'right', 'bottom', 'backgroundPosition']);
  for (const a of document.getAnimations()) {
    if (typeof CSSTransition !== 'undefined' && a instanceof CSSTransition) continue;
    const eff = a.effect;
    if (!eff || !eff.target) continue;
    const timing = eff.getComputedTiming();
    let props = [];
    try { props = [...new Set(eff.getKeyframes().flatMap((k) => Object.keys(k)))].filter((p) => !['offset', 'easing', 'composite', 'computedOffset'].includes(p)); } catch {}
    out.animations.push({
      selector: sel(eff.target, eff.pseudoElement || ''),
      name: a.animationName || a.id || 'script animation',
      infinite: timing.iterations === Infinity,
      running: a.playState === 'running',
      moves: props.some((p) => TRANSFORMISH.has(p)),
      props: props.slice(0, 6),
    });
  }

  // 4. Images without alt, links/buttons without an accessible name.
  for (const img of document.querySelectorAll('img:not([alt])')) {
    if (!exposed(img) || img.getClientRects().length === 0) continue;
    const role = img.getAttribute('role');
    if (role === 'presentation' || role === 'none') continue;
    out.images.push({ selector: sel(img), src: (img.currentSrc || img.getAttribute('src') || '').slice(0, 120) });
  }
  // 4b. Image priority: the largest img in the first viewport stands in for the LCP image.
  // Only <img> counts; CSS background images and text blocks are not considered.
  const vpArea = innerWidth * innerHeight;
  for (const img of document.querySelectorAll('img')) {
    const prio = (img.getAttribute('fetchpriority') || '').toLowerCase();
    if (prio === 'high') out.highPriority++;
    if (!visible(img)) continue;
    const r = img.getBoundingClientRect();
    const left = r.left + window.scrollX, top = r.top + window.scrollY;
    const w = Math.min(left + r.width, innerWidth) - Math.max(left, 0);
    const h = Math.min(top + r.height, innerHeight) - Math.max(top, 0);
    if (w <= 0 || h <= 0) continue;
    const share = (w * h) / vpArea;
    if (share < 0.15 || (out.hero && share <= out.hero.share)) continue;
    out.hero = { selector: sel(img), share, lazy: (img.getAttribute('loading') || '').toLowerCase() === 'lazy', high: prio === 'high', src: (img.currentSrc || img.getAttribute('src') || '').slice(0, 120) };
  }
  // 4c. Images drawn larger than their file look soft; often a sizes attribute that no longer matches the layout.
  // With w descriptors, naturalWidth is the width sizes asked for, not the file's: the chosen candidate's descriptor is.
  for (const img of document.querySelectorAll('img')) {
    if (!img.complete || !img.naturalWidth || !visible(img)) continue;
    const src = img.currentSrc || img.src || '';
    if (/^data:image\/svg|\.svg(?:[?#]|$)/i.test(src)) continue;
    const r = img.getBoundingClientRect();
    if (r.width < 32 || r.height < 32) continue;
    // In a <picture> the file may come from a <source>: its srcset holds the descriptor, its sizes picked it.
    let fileW = img.naturalWidth, sizes = img.getAttribute('sizes') || '';
    const owners = [img, ...(img.parentElement && img.parentElement.tagName === 'PICTURE' ? img.parentElement.querySelectorAll('source[srcset]') : [])];
    const set = owners.some((o) => o.getAttribute('srcset'));
    found: for (const o of owners) {
      for (const c of (o.getAttribute('srcset') || '').split(/,\s+/)) {
        const [u, d = '1x'] = c.trim().split(/\s+/);
        if (!u) continue;
        let abs = '';
        try { abs = new URL(u, document.baseURI).href; } catch {}
        if (abs !== src) continue;
        if (/^\d+w$/.test(d)) fileW = parseInt(d, 10);
        else if (/^[\d.]+x$/.test(d)) fileW = img.naturalWidth * parseFloat(d);
        sizes = o.getAttribute('sizes') || '';
        break found;
      }
    }
    const fileH = fileW * img.naturalHeight / img.naturalWidth;
    const fit = getComputedStyle(img).objectFit;
    const sx = r.width / fileW, sy = r.height / fileH;
    const scale = (fit === 'contain' ? Math.min(sx, sy) : fit === 'scale-down' ? Math.min(sx, sy, 1) : fit === 'none' ? 1 / devicePixelRatio : Math.max(sx, sy)) * devicePixelRatio;
    if (scale <= 1.15) continue;
    // object-fit: cover on a box of another shape draws the whole file wider (or taller) than the box and cuts it.
    const crop = fit === 'cover' && Math.max(sx, sy) / Math.min(sx, sy) > 1.1 ? { fileH: Math.round(fileH), drawnW: Math.round(fileW * Math.max(sx, sy)) } : null;
    out.upscaled.push({ selector: sel(img), src: /^data:/.test(src) ? `${src.slice(0, src.indexOf(',') + 1)}…` : src.slice(0, 120), fileW: Math.round(fileW), w: Math.round(r.width), h: Math.round(r.height), scale: Math.round(scale * 100) / 100, srcset: set, sizes, crop });
  }
  // 4c. Site navigation: is the current page marked, and do the links of the header navigation fit?
  // Origin and path; the query only where the link has one: a cache-busting ?v= on the page URL is no other page.
  const here = (u) => u.origin + (u.pathname.replace(/\/+$/, '') || '/');
  const CUES = ['fontWeight', 'fontStyle', 'textDecorationLine', 'borderTopWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderRightWidth', 'borderBottomColor', 'backgroundColor', 'backgroundImage', 'boxShadow', 'outlineStyle'];
  // The text color itself is left out, also where a border only follows it through currentColor.
  const look = (el) => [el, el.parentElement].map((e) => {
    const cs = getComputedStyle(e);
    const own = CUES.map((k) => (k === 'borderBottomColor' ? (parseFloat(cs.borderBottomWidth) > 0 ? cs[k] : '') : cs[k]));
    const pseudo = ['::before', '::after'].map((p) => { const ps = getComputedStyle(e, p); return ps.content === 'none' || ps.content === 'normal' ? '' : [ps.content, ps.width, ps.height, ps.backgroundColor, ps.opacity, ps.transform].join(); });
    return [...own, ...pseudo].join('|');
  }).join('||');
  const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
  const sameRow = (a, b) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) / 2;
  // The part of an element that is really on screen: cut by every ancestor that clips or scrolls.
  const shownRect = (el) => {
    const b = el.getBoundingClientRect();
    const r = { left: b.left, right: b.right, top: b.top, bottom: b.bottom };
    for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
      if (getComputedStyle(e).overflowX === 'visible') continue;
      const c = e.getBoundingClientRect();
      r.left = Math.max(r.left, c.left); r.right = Math.min(r.right, c.right); r.top = Math.max(r.top, c.top); r.bottom = Math.min(r.bottom, c.bottom);
    }
    return r;
  };
  const clipBox = (el, root) => {
    for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
      const o = getComputedStyle(e).overflowX;
      if (o === 'hidden' || o === 'clip') return e;
      if (o !== 'visible') return null; // a scrolling strip is reachable
      if (e === root) return null;
    }
    return null;
  };
  for (const nav of document.querySelectorAll('nav, [role="navigation"]')) {
    if (!exposed(nav)) continue;
    const links = [...nav.querySelectorAll('a[href]')].filter((a) => a.closest('nav, [role="navigation"]') === nav && exposed(a) && visible(a));
    if (links.length < 2) continue;
    const n = { selector: sel(nav), missing: null, colorOnly: null, clipped: null, crossing: null, rows: 1 };
    const isCurrent = (a) => { const v = a.getAttribute('aria-current'); return v !== null && v !== 'false' && v !== ''; };
    const marked = links.find(isCurrent);
    if (!marked && nav.closest('footer, [role="contentinfo"]')) {
      // Footer link lists repeat the main navigation; a missing mark there is no finding.
    } else if (!marked) {
      // Logo, language switcher and jump links may point at this page without being the current item.
      const hit = links.find((a) => {
        if (!(a.innerText || '').trim() || a.hasAttribute('hreflang') || a.hash || /#/.test(a.getAttribute('href')) || /logo|brand/i.test(a.className)) return false;
        try { const u = new URL(a.href), page = new URL(location.href); return here(u) === here(page) && (!u.search || u.search === page.search); } catch { return false; }
      });
      if (hit) n.missing = { selector: sel(hit), text: sample(hit.innerText) };
    } else {
      const peer = links.find((a) => a !== marked && !isCurrent(a) && !/logo|brand/i.test(a.className) && (a.innerText || '').trim());
      if (peer && look(peer) === look(marked)) n.colorOnly = { selector: sel(marked), text: sample(marked.innerText) };
    }
    const header = nav.closest('header, [role="banner"]');
    if (header && !header.closest('main, article')) {
      const inside = (a) => { const c = clipBox(a, header); if (!c) return true; const r = a.getBoundingClientRect(), b = c.getBoundingClientRect(); return r.left >= b.left - 1 && r.right <= b.right + 1 && r.top >= b.top - 1 && r.bottom <= b.bottom + 1; };
      const shown = links.filter(inside);
      // No link inside its clipping box: a closed menu, nothing to judge.
      if (shown.length) {
        const cut = links.find((a) => !inside(a));
        if (cut) n.clipped = { selector: sel(cut), text: sample(cut.innerText || '') };
        const controls = [...header.querySelectorAll('a[href], button')].filter((c) => exposed(c) && visible(c));
        for (const a of shown) {
          const c = controls.find((x) => x !== a && !x.contains(a) && !a.contains(x) && overlap(shownRect(a), shownRect(x)));
          if (c) { n.crossing = { selector: sel(a), text: sample(a.innerText || ''), other: sel(c) }; break; }
        }
        const rects = shown.map((a) => a.getBoundingClientRect());
        if (rects.length > 2 && sameRow(rects[0], rects[1])) {
          const rows = [];
          for (const r of rects) if (!rows.some((x) => sameRow(x, r))) rows.push(r);
          n.rows = rows.length;
        }
      }
    }
    out.navs.push(n);
  }
  const nameOf = (el) => {
    const lb = el.getAttribute('aria-labelledby');
    if (lb) { const t = lb.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ').trim(); if (t) return t; }
    if ((el.getAttribute('aria-label') || '').trim()) return el.getAttribute('aria-label').trim();
    if (el.tagName === 'INPUT') { if ((el.value || '').trim()) return el.value; if (el.labels && [...el.labels].some((l) => l.textContent.trim())) return 'label'; }
    const txt = (el.innerText || '').trim();
    if (txt) return txt;
    for (const img of el.querySelectorAll('img[alt], [role="img"][aria-label], svg[aria-label]')) {
      const t = (img.getAttribute('alt') || img.getAttribute('aria-label') || '').trim();
      if (t) return t;
    }
    for (const t of el.querySelectorAll('svg title')) if (t.textContent.trim()) return t.textContent.trim();
    if ((el.getAttribute('title') || '').trim()) return el.getAttribute('title').trim();
    return '';
  };
  for (const el of document.querySelectorAll('a[href], button, [role="button"], input[type="button"], input[type="submit"], input[type="reset"]')) {
    if (!exposed(el) || el.getClientRects().length === 0 || getComputedStyle(el).visibility !== 'visible') continue;
    if (!nameOf(el)) out.names.push({ selector: sel(el), tag: el.tagName.toLowerCase(), href: (el.getAttribute('href') || '').slice(0, 100) });
  }

  // 5. Target size: below 24 x 24 CSS px (WCAG 2.5.8), and below the toolkit's hit area (site-polish: 44 x 44 on touch,
  // taken as every width below 1024 px, and 40 x 40 from 1024 px). Inline links inside running text are exempt from both.
  const hit = innerWidth < 1024 ? 44 : 40;
  for (const el of document.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea, [role="button"]')) {
    if (!exposed(el) || !visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width >= hit && r.height >= hit) continue;
    if (['checkbox', 'radio'].includes(el.type) && r.width >= 24 && r.height >= 24) continue; // their label is the hit area
    const cs = getComputedStyle(el);
    if (el.tagName === 'A' && cs.display === 'inline') {
      let block = el.parentElement;
      while (block && getComputedStyle(block).display.startsWith('inline')) block = block.parentElement;
      const own = (el.innerText || '').trim().length;
      if (block && (block.innerText || '').trim().length > own + 1) continue;
    }
    out.targets.push({ selector: sel(el), w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, wcag: r.width < 24 || r.height < 24, hit });
  }

  // 5b. Line height below the font size: lines overlap when the text wraps, and a link's box is lower than its text.
  // An inherited line height in px (or computed from ex or rem on an ancestor) does not grow with a larger font size.
  for (const el of document.body.querySelectorAll('*')) {
    let own = false;
    for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { own = true; break; }
    if (!own || !exposed(el) || !visible(el)) continue;
    const cs = getComputedStyle(el);
    const fs = parseFloat(cs.fontSize), lh = parseFloat(cs.lineHeight); // "normal" is NaN and passes
    if (!fs || !(lh < fs * 0.8)) continue;
    out.leading.push({ selector: sel(el), fs: Math.round(fs * 10) / 10, lh: Math.round(lh * 10) / 10, text: sample(el.textContent) });
  }

  // 5c. Line length of running text (site-polish: 45 to 75 characters): the box width over the average glyph width,
  // or the whole text where it is shorter. Display sizes and small print are left out. An element whose text sits in
  // block children (a list item holding paragraphs) is left to those children: its own box says nothing about a line.
  const bodySize = parseFloat(getComputedStyle(document.body).fontSize) || 16;
  const pen = document.createElement('canvas').getContext('2d');
  const blockChild = (el) => [...el.children].some((c) => { const d = getComputedStyle(c).display; return d !== 'none' && d !== 'contents' && !d.startsWith('inline'); });
  for (const el of document.querySelectorAll('p, li, dd, blockquote, figcaption')) {
    if (!exposed(el) || !visible(el) || blockChild(el)) continue;
    const cs = getComputedStyle(el);
    const fs = parseFloat(cs.fontSize);
    if (!fs || fs < bodySize * 0.85 || fs > bodySize * 1.35) continue;
    const text = (el.innerText || '').replace(/\s+/g, ' ').trim();
    if (text.length <= 80) continue;
    pen.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const glyph = pen.measureText(text).width / text.length;
    const box = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (!glyph || box <= 0) continue;
    const line = Math.min(text.length, Math.round(box / glyph));
    if (line > 80) out.measure.push({ selector: sel(el), chars: line, text: sample(text), em: Math.round((70 * glyph / fs) * 2) / 2 });
  }

  // 5d. A number split over two lines: a price, time, year or count with its first digits at the end of one line and
  // the rest on the next. Text that may break anywhere (overflow-wrap: anywhere, word-break: break-all) lets a flex or
  // grid child shrink below its longest word, and the browser then breaks inside the number.
  const digits = /[£$€¥₹]?\d(?:[\d.,:]*\d)?%?/g;
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode(); node && out.split.length < 40; node = texts.nextNode()) {
    const el = node.parentElement;
    if (!el || !/\d/.test(node.nodeValue) || !exposed(el) || !visible(el) || el.closest('script, style, svg, pre, code')) continue;
    for (const m of node.nodeValue.matchAll(digits)) {
      if (m[0].length < 2) continue;
      const range = document.createRange();
      const lines = (from, to) => { range.setStart(node, from); range.setEnd(node, to); return [...range.getClientRects()].filter((x) => x.width > 0).map((x) => x.top + x.height / 2); };
      // One measurement for the whole number; only a number on more than one line is measured digit by digit.
      const all = lines(m.index, m.index + m[0].length);
      if (all.length < 2 || Math.max(...all) - Math.min(...all) < 2) continue;
      const first = lines(m.index, m.index + 1)[0];
      if (first === undefined) continue;
      for (let i = 1; i < m[0].length; i++) {
        const mid = lines(m.index + i, m.index + i + 1)[0];
        if (mid === undefined || Math.abs(mid - first) < 2) continue;
        out.split.push({ selector: sel(el), text: m[0], at: i });
        break;
      }
    }
  }

  // 5e. An email or web address split between two letters. overflow-wrap: anywhere or break-word keeps a long address
  // inside a narrow column, but breaks it at any letter; a break after the @, at a dot, a hyphen or a slash still reads.
  const address = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+|https?:\/\/[^\s<>"]+|www\.[^\s<>"]+/g;
  const atext = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = atext.nextNode(); node && out.addresses.length < 20; node = atext.nextNode()) {
    const el = node.parentElement;
    if (!el || !/@|https?:|www\./.test(node.nodeValue) || !exposed(el) || !visible(el) || el.closest('script, style, svg, pre, code')) continue;
    for (const m of node.nodeValue.matchAll(address)) {
      const range = document.createRange();
      const mid = (i) => { range.setStart(node, m.index + i); range.setEnd(node, m.index + i + 1); const r = [...range.getClientRects()].find((x) => x.width > 0); return r ? r.top + r.height / 2 : undefined; };
      const first = mid(0), last = mid(m[0].length - 1);
      if (first === undefined || last === undefined || Math.abs(last - first) < 2) continue;
      for (let i = 1, prev = first; i < m[0].length; i++) {
        const y = mid(i);
        if (y === undefined || Math.abs(y - prev) < 2) { if (y !== undefined) prev = y; continue; }
        if (/[\p{L}\p{N}]/u.test(m[0][i - 1]) && /[\p{L}\p{N}]/u.test(m[0][i])) out.addresses.push({ selector: sel(el), text: m[0], at: i });
        break;
      }
    }
  }

  // 7. Style position (with --direction): what the page really renders on each axis.
  if (opts.style) {
    const num = (v) => parseFloat(v) || 0;
    const st = { body: num(getComputedStyle(document.body).fontSize) || 16, top: null, sections: [], controls: [], boxes: [], colors: [], images: [] };
    const hsl = (c) => {
      const r = c.r / 255, g = c.g / 255, b = c.b / 255, max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
      if (max === min) return { h: 0, s: 0, l };
      const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return { h: h * 60, s, l };
    };
    const seenColor = new Set();
    const addColor = (str, kind, el) => {
      const c = rgba(str);
      if (c.a < 0.5) return;
      const v = hsl(c);
      if (v.s < 0.25 || v.l < 0.12 || v.l > 0.9) return; // neutrals, near black, light tints
      const key = `${kind}|${c.r},${c.g},${c.b}`;
      if (seenColor.has(key)) return;
      seenColor.add(key);
      st.colors.push({ h: Math.round(v.h), kind, selector: sel(el), color: '#' + [c.r, c.g, c.b].map((x) => x.toString(16).padStart(2, '0')).join('') });
    };
    const CONTROL = 'button, [role="button"], input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not([type="color"]), select, textarea, a[class*="btn"], a[class*="button"]';
    const share = (r) => {
      const left = r.left + window.scrollX, top = r.top + window.scrollY;
      const w = Math.min(left + r.width, innerWidth) - Math.max(left, 0), h = Math.min(top + r.height, innerHeight) - Math.max(top, 0);
      return w > 0 && h > 0 ? (w * h) / (innerWidth * innerHeight) : 0;
    };
    const seenBox = new Set();
    let count = 0;
    for (const el of document.body.querySelectorAll('*')) {
      if (++count > 8000) break;
      const tag = el.tagName.toLowerCase();
      if (el.closest('svg') && tag !== 'svg') continue;
      if (!visible(el)) continue;
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      if ([...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())) {
        const fs = num(cs.fontSize);
        if (!st.top || fs > st.top.px) st.top = { px: fs, selector: sel(el), text: sample(el.textContent) };
        addColor(cs.color, 'text', el);
      }
      const bg = rgba(cs.backgroundColor);
      const edged = num(cs.borderTopWidth) > 0 && rgba(cs.borderTopColor).a > 0;
      const control = el.matches(CONTROL);
      if ((bg.a > 0 || edged || cs.boxShadow !== 'none' || control) && r.width >= 24 && r.height >= 16) {
        const v = cs.borderTopLeftRadius.split(' ')[0];
        const half = Math.min(r.width, r.height) / 2;
        const radius = Math.min(v.endsWith('%') ? (Math.min(r.width, r.height) * parseFloat(v)) / 100 : num(v), half);
        const square = Math.abs(r.width - r.height) <= Math.max(r.width, r.height) * 0.1;
        // Fully round and square is an avatar, a dot or an icon button: not part of the shape.
        if (!(radius >= half - 0.5 && square) && (control || radius > 0)) {
          const key = `${sel(el)}|${Math.round(radius)}`;
          if (!seenBox.has(key)) { seenBox.add(key); (control ? st.controls : st.boxes).push({ selector: sel(el), radius: Math.round(radius * 10) / 10, tag, boxed: bg.a > 0 || edged || cs.boxShadow !== 'none' }); }
        }
      }
      if (bg.a >= 0.5 && r.width * r.height >= 2000) addColor(cs.backgroundColor, 'background', el);
      const isImage = /^(img|video|canvas|svg|picture)$/.test(tag) || /url\(/.test(cs.backgroundImage || '');
      if (isImage && tag !== 'picture') { const sh = share(r); if (sh >= 0.05) st.images.push({ selector: sel(el), share: Math.round(sh * 100) }); }
    }
    // Sections: the outermost page bands; their own vertical padding, or that of their first child when they have none.
    const bands = [...document.querySelectorAll('main section, main > *, body > section')].filter((el) => visible(el) && el.getBoundingClientRect().height >= 200 && el.getBoundingClientRect().width >= innerWidth * 0.8);
    for (const el of bands) {
      if (bands.some((o) => o !== el && o.contains(el))) continue;
      const pad = (e) => { const c = getComputedStyle(e); return (num(c.paddingTop) + num(c.paddingBottom)) / 2; };
      const own = pad(el);
      const value = own > 0 ? own : el.firstElementChild ? pad(el.firstElementChild) : 0;
      if (value > 0) st.sections.push({ selector: sel(el), pad: Math.round(value) });
    }
    out.style = st;
  }

  // 6. Viewport meta.
  const vm = document.querySelector('meta[name="viewport"]');
  out.viewport = vm ? vm.getAttribute('content') || '' : null;

  // 2. Text contrast candidates: elements with their own visible text, deduped, marked for CDP.
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const parents = new Set();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.nodeValue.trim()) parents.add(n.parentElement);
  const scrollX0 = window.scrollX, scrollY0 = window.scrollY;
  const media = /^(IMG|VIDEO|CANVAS|PICTURE|IFRAME|OBJECT|EMBED)$/;
  const isImage = (v) => /url\(|image-set\(|element\(|cross-fade\(/.test(v || '');
  const paints = (c) => rgba(c.backgroundColor).a > 0 || c.backgroundImage !== 'none';
  // The background of body is drawn by the root when the root has none of its own: under everything else on the page.
  const rootPaints = paints(getComputedStyle(docEl));
  // Opacity, a filter or a blend mode on the element or an ancestor change the colors that reach the screen.
  // kind names the nearest of them, sig holds all of them with their values.
  const effects = new Map();
  const effect = (e) => {
    if (!e) return null;
    if (effects.has(e)) return effects.get(e);
    const c = getComputedStyle(e), up = effect(e.parentElement);
    const own = parseFloat(c.opacity) < 1 ? 'opacity' : c.filter !== 'none' ? 'a filter' : c.mixBlendMode !== 'normal' ? 'a blend mode' : null;
    const v = own ? { kind: own, sig: `${up ? up.sig : ''}/${c.opacity} ${c.filter} ${c.mixBlendMode}` } : up;
    effects.set(e, v);
    return v;
  };
  // An svg by its markup: two that differ are not the same thing behind a text.
  const marks = new Map();
  const mark = (svg) => {
    if (!marks.has(svg)) { const h = svg.outerHTML; let n = 0; for (let i = 0; i < h.length; i++) n = (n * 31 + h.charCodeAt(i)) | 0; marks.set(svg, `${h.length}:${n}`); }
    return marks.get(svg);
  };
  const moving = new Set();
  for (const a of document.getAnimations()) if (a.playState === 'running' && a.effect && a.effect.target) moving.add(a.effect.target);
  // A ::before or ::after box that is drawn and large enough to lie behind the text. Where it sits in the paint
  // order cannot be read from the page, so such a text is measured on the pixels.
  const pseudoPaint = (e, tw, th) => {
    for (const which of ['::before', '::after']) {
      const ps = getComputedStyle(e, which);
      if (ps.content === 'none' || ps.content === 'normal' || ps.display === 'none' || ps.visibility !== 'visible' || ps.opacity === '0' || !paints(ps)) continue;
      // A bullet, an underline, an icon: too small to lie behind a fifth of the widest line.
      if (Math.min(parseFloat(ps.width), tw) * Math.min(parseFloat(ps.height), th) < tw * th / 5) continue;
      const m = /^matrix\(([^)]+)\)/.exec(ps.transform);
      if (m) { const [a, b, c, d] = m[1].split(',').map(Number); if (a * d - b * c === 0) continue; } // scaled to nothing
      return which;
    }
    return null;
  };
  let idx = 0;
  for (const el of parents) {
    if (idx >= opts.cap) break;
    if (!el || el.closest('script, style, noscript, template, svg, option, title')) continue;
    // Inactive controls are exempt from the contrast minimum (WCAG 1.4.3).
    if (el.closest(':disabled, [aria-disabled="true"]')) continue;
    if (!visible(el)) continue;
    const cs = getComputedStyle(el);
    if (cs.backgroundClip === 'text' || cs.webkitBackgroundClip === 'text') continue;
    // The color the glyphs are filled with: -webkit-text-fill-color where it is set, else color.
    const fill = cs.webkitTextFillColor || cs.color;
    const col = rgba(fill);
    if (col.a === 0) continue;
    // The text itself: the size of its widest line, to tell what is large enough to lie behind it, and where it is in
    // the document (ty: the middle of its first line, box: all of its lines).
    let tw = 0, th = 0, ty = null, box = null;
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.nodeValue.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const q of range.getClientRects()) {
        if (q.width <= 1 || q.height <= 1) continue;
        const x = q.left + window.scrollX, y = q.top + window.scrollY;
        if (ty === null) ty = y + q.height / 2;
        if (q.width > tw) { tw = q.width; th = q.height; }
        box = box ? [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x + q.width), Math.max(box[3], y + q.height)] : [x, y, x + q.width, y + q.height];
      }
    }
    // Where the text lies on a box behind it, in tenths of that box. Two texts that look the same are measured once,
    // unless they sit on different parts of a panel, a shape or a gradient.
    const spot = (g) => {
      const b = g.getBoundingClientRect();
      if (!box || !(b.width > 0 && b.height > 0)) return '';
      const gx = b.left + window.scrollX, gy = b.top + window.scrollY;
      const tenth = (v, from, size) => Math.round((v - from) / size * 10);
      return [tenth(box[0], gx, b.width), tenth(box[2], gx, b.width), tenth(box[1], gy, b.height), tenth(box[3], gy, b.height)].join(',');
    };
    // Image or video behind the text? Walk the paint stack under the element center, then ancestors.
    let behind = null;
    const r = el.getBoundingClientRect();
    // instant: with scroll-behavior: smooth a plain scrollTo would still be on its way when we measure.
    window.scrollTo({ left: 0, top: Math.max(0, r.top + window.scrollY - innerHeight / 2), behavior: 'instant' });
    const rr = el.getBoundingClientRect();
    const cx = Math.min(innerWidth - 1, Math.max(0, rr.left + Math.min(rr.width, innerWidth) / 2));
    const cy = Math.min(innerHeight - 1, Math.max(0, rr.top + rr.height / 2));
    const stack = document.elementsFromPoint(cx, cy);
    const at = stack.indexOf(el);
    // Something else drawn over the text at this spot (a dialog, a banner): the pixels would show that and not the text.
    // An ancestor listed above the text is there for its pseudo-element, which the pixels do show correctly.
    const above = stack.slice(0, Math.max(at, 0)).some((e) => !el.contains(e) && !e.contains(el) && (media.test(e.tagName) || paints(getComputedStyle(e))));
    const checkBox = (e) => {
      if (media.test(e.tagName)) return `${e.tagName.toLowerCase()} behind the text (${sel(e)})`;
      const ecs = getComputedStyle(e);
      // Where the root has no background, the one of body is drawn in its place.
      const src = rootPaints ? e : e === document.body ? null : e === docEl ? document.body : e;
      const bcs = src === e ? ecs : src ? getComputedStyle(src) : null;
      // Gradients are resolved by CSS.getBackgroundColors; url() images are ignored by it, so flag them.
      if (bcs && isImage(bcs.backgroundImage)) return `background-image on ${sel(src)}`;
      if (ecs.filter !== 'none' || (ecs.backdropFilter && ecs.backdropFilter !== 'none') || ecs.mixBlendMode !== 'normal' || (e !== el && parseFloat(ecs.opacity) < 1 && !e.contains(el))) complex = true;
      if (!bcs) return null;
      // Each layer is a list of possible colors: one for a flat color, all stops for a gradient. A gradient with its
      // own size (underline, dots, grid lines) does not fill the box and is left out.
      const sizes = bcs.backgroundSize.split(/,\s*/);
      for (const [n, img] of splitLayers(bcs.backgroundImage).entries()) {
        const fills = sizes[n % sizes.length].split(' ').every((v) => /^(?:auto|cover|contain)$/.test(v) || (/%$/.test(v) && parseFloat(v) >= 100));
        if (!/gradient\(/.test(img)) continue;
        if (!fills) { partial = true; continue; }
        const stops = [...new Set(img.match(/(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)/g) || [])];
        if (!stops.length) { complex = true; continue; }
        layers.push(stops);
        if (stops.length > 1 && !onGradient) onGradient = spot(src);
        if (stops.every((c) => rgba(c).a >= 1)) return 'stop';
      }
      const bgc = rgba(bcs.backgroundColor);
      if (bgc.a > 0) layers.push([bcs.backgroundColor]);
      return bgc.a >= 1 ? 'stop' : null;
    };
    // Own fallback when CSS.getBackgroundColors gives up (it does for text next to overlapping inline children):
    // the background colors and gradient stops in the paint stack, top to bottom, unless a filter or blend mode is involved.
    const layers = [];
    let complex = false, partial = false, why = null, animated = false, onWhy = '', onGradient = '';
    const list = at >= 0 ? stack.slice(at) : [];
    for (let e = el; e && !list.includes(e); e = e.parentElement) list.push(e); // ancestors when the stack misses the element
    for (const e of list) {
      if (moving.has(e)) animated = true;
      const pp = tw ? pseudoPaint(e, tw, th) : null;
      if (pp && !why) { why = `${sel(e, pp)} is drawn here`; onWhy = spot(e); }
      if (!why && e !== el && e.namespaceURI === 'http://www.w3.org/2000/svg') {
        const svg = e.ownerSVGElement || e;
        why = `an svg lies behind the text (${sel(svg)})`;
        onWhy = `${spot(svg)} ${mark(svg)}`;
      }
      const v = checkBox(e);
      if (v === 'stop') break;
      if (v) { behind = v; break; }
    }
    const fx = effect(el);
    // Same look on the same background is measured once. The background belongs in the key: a readable
    // element must not hide an unreadable one that only differs in what lies behind it. Where the layers behind cannot
    // be told from styles at all, every such text is measured.
    const key = [sel(el), fill, cs.fontSize, cs.fontWeight, behind, complex ? idx : '', why, onWhy, onGradient, fx ? fx.sig : '', ...layers.map(String), ...list.map((e) => getComputedStyle(e).backgroundImage).filter((b) => b !== 'none')].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    el.setAttribute('data-rc-i', String(idx));
    out.text.push({ i: idx, selector: sel(el), color: fill, fontSize: parseFloat(cs.fontSize), fontWeight: parseInt(cs.fontWeight, 10) || 400, text: sample(el.textContent), behind, layers: complex ? null : layers, partial, complex, why, fx: fx ? fx.kind : null, animated, above, ty });
    idx++;
  }
  window.scrollTo({ left: scrollX0, top: scrollY0, behavior: 'instant' });
  return out;
}

// ---------------------------------------------------------------------------
// Runs in the page before any of its scripts (with --css-effect): notes the class and style attribute an element had
// before a script changed it, as the page was parsed (first) and as it stood before the scroll pass (late). The CSS
// effect probe puts these back for a moment, to see whether a declaration is the start state of something.
// ---------------------------------------------------------------------------
function stateRecorder() {
  const first = new Map(), late = new Map();
  let marked = false;
  const note = (records) => {
    for (const m of records) {
      for (const map of marked ? [first, late] : [first]) {
        let was = map.get(m.target);
        if (!was) map.set(m.target, was = {});
        if (!(m.attributeName in was)) was[m.attributeName] = m.oldValue;
      }
    }
  };
  const mo = new MutationObserver(note);
  mo.observe(document, { attributes: true, attributeOldValue: true, attributeFilter: ['class', 'style'], subtree: true });
  Object.defineProperty(window, '__renderCheckStates', { configurable: true, value: {
    first, late,
    mark: () => { note(mo.takeRecords()); marked = true; },
    stop: () => { note(mo.takeRecords()); mo.disconnect(); },
  } });
}

// ---------------------------------------------------------------------------
// CSS effect probe (runs in the page): removes one declaration at a time and compares the computed
// style of the elements its rule matches. A declaration whose removal changes nothing is redundant
// at this width: another rule or the browser default already gives that value.
// What is compared is the computed value (auto, 50 %, 1.5), not the pixels it comes to on this screen: `margin: 0 auto`
// on a box as wide as the viewport and `height: auto` on an image that is not squeezed both come to the same pixels
// as without them. A declaration without effect is tested again in the states the page went through (stateRecorder).
// Status per declaration: effect | no-effect | unmatched (selector matches nothing) | inactive
// (media or supports condition false) | unchecked (state or pseudo-element selector, container
// query, transition and animation properties, over the cap).
// ---------------------------------------------------------------------------
function cssEffectProbe(opts) {
  const base = (sh) => (sh.href ? sh.href.replace(location.origin, '') : `<style${sh.ownerNode && sh.ownerNode.id ? '#' + sh.ownerNode.id : ''}>`);
  const seenLabel = new Map();
  const labels = new Map(); // stylesheet -> unique label; anonymous <style> blocks get a running number
  for (const sh of document.styleSheets) {
    const n = (seenLabel.get(base(sh)) || 0) + 1;
    seenLabel.set(base(sh), n);
    labels.set(sh, n > 1 ? `${base(sh)} (${n})` : base(sh));
  }
  const vendor = new RegExp(opts.vendor, 'i');
  const want = (name) => (opts.patterns.length ? opts.patterns.some((p) => name.includes(p)) : !vendor.test(name));
  const out = { decls: [], sheets: [], unreadable: [], others: [], capped: false, altered: [], error: null };
  const STATE = /:(?:hover|focus|focus-visible|focus-within|active|visited|target|checked|disabled|invalid|user-invalid|open|popover-open|placeholder-shown)\b|::|:(?:before|after|first-line|first-letter)\b/i;
  // Not judged: transitions and animations (frozen during the probe) and border-image, which the serializer adds to every border shorthand.
  const SKIP_PROP = /^(?:transition|animation|border-image)(?:-|$)/;
  // Declarations as the browser serializes them: longhands that came from one shorthand are judged together.
  const split = (cssText) => {
    const decls = [];
    let depth = 0, quote = null, cur = '';
    for (const ch of cssText + ';') {
      if (quote) { if (ch === quote) quote = null; cur += ch; continue; }
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '(') depth++;
      else if (ch === ')') depth--;
      if (ch === ';' && depth <= 0) { const at = cur.indexOf(':'); if (at > 0) decls.push({ prop: cur.slice(0, at).trim(), text: cur.trim() }); cur = ''; continue; }
      cur += ch;
    }
    return decls;
  };
  // Running transitions would hide a change: the computed value right after a removal is still the old one.
  // A constructed stylesheet is not subject to a style-src policy and does not appear in document.styleSheets.
  let freeze;
  try {
    freeze = new CSSStyleSheet();
    freeze.replaceSync('*,*::before,*::after{transition:none!important;animation:none!important}');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, freeze];
  } catch (e) { out.error = `transitions could not be frozen (${e.message})`; return out; }

  // CSS nesting, desugared the way the specification describes it: "&" stands for :is(parent),
  // and a nested selector without "&" is a descendant of the parent.
  const splitList = (sel) => {
    const parts = [];
    let depth = 0, cur = '';
    for (const ch of sel) {
      if (ch === '(' || ch === '[') depth++;
      else if (ch === ')' || ch === ']') depth--;
      if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; continue; }
      cur += ch;
    }
    if (cur.trim()) parts.push(cur.trim());
    return parts;
  };
  const resolve = (sel, parent) => (parent ? splitList(sel).map((s) => (s.includes('&') ? s.replace(/&/g, `:is(${parent})`) : `:is(${parent}) ${s}`)).join(', ') : sel);
  // Where each "selector { declaration }" occurs, over every readable stylesheet, framework included.
  const places = new Map();
  const collect = (rules, name, parent) => {
    for (const r of rules) {
      const type = r.constructor.name;
      const selector = type === 'CSSStyleRule' ? resolve(r.selectorText, parent) : parent;
      if (type === 'CSSStyleRule') for (const d of split(r.style.cssText)) { const k = `${selector}|${d.text}`; if (!places.has(k)) places.set(k, []); places.get(k).push(name); }
      if (type === 'CSSImportRule') { try { if (r.styleSheet) collect(r.styleSheet.cssRules, name, ''); } catch {} }
      else if (r.cssRules && !/Keyframes/.test(type)) collect(r.cssRules, name, selector);
    }
  };
  for (const sh of document.styleSheets) { try { collect(sh.cssRules, labels.get(sh), ''); } catch {} }

  let tested = 0;
  const scratch = document.createElement('i').style;
  const pick = (els) => (els.length > opts.sample ? Array.from({ length: opts.sample }, (_, i) => els[Math.floor(i * els.length / opts.sample)]) : els);
  // The computed value of a property; the resolved value (pixels) only where the browser has no other.
  const value = (map, cs, name) => { try { const v = map.getAll(name); if (v.length) return v.map(String).join(', '); } catch {} return cs.getPropertyValue(name); };
  // Does the declaration change the computed style of one of these elements? It is removed, read and put back.
  const changes = (st, saved, where, sample, prop, text) => {
    const tmp = document.createElement('i').style;
    tmp.cssText = text;
    const longhands = tmp.length ? [...tmp] : [prop];
    const read = () => sample.flatMap((e) => { const map = e.computedStyleMap(), cs = getComputedStyle(e); return longhands.map((l) => value(map, cs, l)); });
    const before = read();
    st.removeProperty(prop);
    const after = read();
    st.cssText = saved; // restores value, priority and order
    if (st.cssText !== saved) out.altered.push(where);
    return before.some((v, i) => v !== after[i]);
  };
  const again = []; // declarations without effect or without a match: tested once more in the earlier states of the page
  // Etch writes its core defaults into the project's stylesheet: zero specificity, there to be overridden, not the project's.
  const CORE = /^:where\(\[data-etch-element(?:="[^"]*")?\]\)$/;
  const core = new Set();
  // A var() without a fallback whose custom property is not defined on any of the elements: the declaration is
  // invalid at computed-value time, the reason it changes nothing.
  const undefinedVar = (text, sample) => {
    for (const m of text.matchAll(/var\(\s*(--[\w-]+)\s*(,)?/g)) {
      if (!m[2] && sample.every((e) => getComputedStyle(e).getPropertyValue(m[1]) === '')) return m[1];
    }
    return '';
  };
  const styleRule = (rule, sheet, key, ctx, selector) => {
    if (CORE.test(selector.trim())) { core.add(sheet); return; }
    const st = rule.style;
    const saved = st.cssText;
    const decls = split(saved);
    let els = null, fixed = null;
    // The probe restores a rule from its serialized text. Where that text does not survive a round trip
    // (a shorthand with var() next to one of its longhands, the all shorthand), the rule is left untouched.
    scratch.cssText = saved;
    if (!ctx.active) fixed = 'inactive';
    else if (ctx.unchecked || STATE.test(selector) || scratch.cssText !== saved || decls.length > 60 || /:\s*(?:;|$)/.test(saved)) fixed = 'unchecked';
    else {
      try { els = [...document.querySelectorAll(selector)]; } catch { fixed = 'unchecked'; }
      if (els && !els.length) fixed = 'unmatched';
    }
    // Every matched element up to the limit; beyond it an even spread, so the first elements in the document do not decide alone.
    const sample = pick(els || []);
    for (const { prop, text } of decls) {
      let status = fixed;
      if (!status && SKIP_PROP.test(prop)) status = 'unchecked';
      if (!status && tested >= opts.cap) { status = 'unchecked'; out.capped = true; }
      if (!status) {
        tested++;
        status = changes(st, saved, `${sheet} › ${selector}`, sample, prop, text) ? 'effect' : 'no-effect';
      }
      const twins = (places.get(`${selector}|${text}`) || []);
      const dup = twins.length > 1 ? [...new Set(twins.filter((x) => x !== sheet))].slice(0, 2).join(', ') || 'this stylesheet' : '';
      const entry = { key: `${key}|${prop}`, sheet, selector, text, status, n: els ? els.length : 0, sampled: sample.length, dup, undef: status === 'no-effect' && sample.length ? undefinedVar(text, sample) : '' };
      out.decls.push(entry);
      if ((status === 'no-effect' || status === 'unmatched') && !SKIP_PROP.test(prop)) again.push({ entry, st, saved, prop, text });
    }
  };
  const mediaOn = (media) => !media || !media.mediaText || matchMedia(media.mediaText).matches;
  const walk = (rules, sheet, key, ctx) => {
    for (let i = 0; i < rules.length; i++) {
      const r = rules[i], k = `${key}.${i}`, type = r.constructor.name;
      if (type === 'CSSStyleRule') {
        const selector = resolve(r.selectorText, ctx.parent);
        styleRule(r, sheet, k, ctx, selector);
        if (r.cssRules && r.cssRules.length) walk(r.cssRules, sheet, k, { ...ctx, parent: selector });
      }
      else if (type === 'CSSNestedDeclarations') { if (ctx.parent) styleRule(r, sheet, k, ctx, ctx.parent); }
      else if (type === 'CSSMediaRule') walk(r.cssRules, sheet, k, { ...ctx, active: ctx.active && mediaOn(r.media) });
      else if (type === 'CSSSupportsRule') walk(r.cssRules, sheet, k, { ...ctx, active: ctx.active && CSS.supports(r.conditionText) });
      else if (type === 'CSSLayerBlockRule') walk(r.cssRules, sheet, k, ctx);
      else if (type === 'CSSImportRule') {
        const on = ctx.active && mediaOn(r.media) && (!r.supportsText || CSS.supports(r.supportsText));
        try { if (r.styleSheet) walk(r.styleSheet.cssRules, sheet, k, { ...ctx, active: on }); } catch {}
      }
      else if (/^CSS(?:Keyframes|FontFace|Page|Property|CounterStyle|Namespace|LayerStatement|FontFeatureValues|FontPaletteValues)Rule$/.test(type)) continue;
      else if (r.cssRules) walk(r.cssRules, sheet, k, { ...ctx, unchecked: true }); // @container, @scope, @starting-style
    }
  };
  let index = 0;
  for (const sh of document.styleSheets) {
    index++;
    if (sh.disabled) continue;
    const name = labels.get(sh);
    if (!want(name)) { out.others.push(name); continue; }
    let rules;
    try { rules = sh.cssRules; } catch { out.unreadable.push(name); continue; }
    out.sheets.push(name);
    walk(rules, name, `${index}:${name}`, { active: mediaOn(sh.media), unchecked: false, parent: '' });
  }
  for (const name of core) out.others.push(`Etch core defaults in ${name} (:where([data-etch-element]))`);
  // A declaration can be the start state of something a script changes later: `.reveal { opacity: 0 }` under
  // `.reveal.is-in { opacity: 1 }` has no effect once the page was scrolled through. So what had no effect, or no match,
  // is tested again with the classes and inline styles the page had before, and counts as without effect only when it
  // had none then either.
  const states = window.__renderCheckStates;
  const earlier = (values) => {
    const undo = [];
    for (const [el, was] of values) {
      if (!el.isConnected) continue;
      for (const name of Object.keys(was)) {
        const now = el.getAttribute(name);
        if (now === was[name]) continue;
        undo.push([el, name, now]);
        if (was[name] === null) el.removeAttribute(name); else el.setAttribute(name, was[name]);
      }
    }
    if (!undo.length) return;
    const matched = new Map(); // selector -> the elements it matches in this state
    for (const c of again) {
      const e = c.entry;
      if (e.status === 'effect') continue;
      if (!matched.has(e.selector)) { let els = []; try { els = [...document.querySelectorAll(e.selector)]; } catch {} matched.set(e.selector, els); }
      const els = matched.get(e.selector);
      if (!els.length) continue;
      const sample = pick(els);
      if (changes(c.st, c.saved, `${e.sheet} › ${e.selector}`, sample, c.prop, c.text)) e.status = 'effect';
      else if (e.status === 'unmatched') { e.status = 'no-effect'; e.n = els.length; e.sampled = sample.length; }
    }
    for (const [el, name, now] of undo.reverse()) { if (now === null) el.removeAttribute(name); else el.setAttribute(name, now); }
  };
  if (states && again.length) {
    states.stop(); // what the probe changes from here on is no state of the page
    const root = (el) => el === document.documentElement || el === document.body;
    earlier(states.late); // as it was loaded, before the scroll pass
    earlier(new Map([...states.first].filter(([el]) => !root(el)))); // as it was parsed, with the classes scripts gave html and body
    if ([...states.first.keys()].some(root)) earlier(states.first); // as it was parsed
  }
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== freeze);
  return out;
}

// ---------------------------------------------------------------------------
// Scrolls through once so lazy content loads, and notes content that is transparent until it is scrolled to.
// ---------------------------------------------------------------------------
async function scrollThrough() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const go = (top) => window.scrollTo({ left: 0, top, behavior: 'instant' });
  const op = (e) => parseFloat(getComputedStyle(e).opacity);
  const name = (e) => {
    const one = (x) => x.tagName.toLowerCase() + (x.id ? '#' + CSS.escape(x.id) : [...x.classList].slice(0, 3).map((c) => '.' + CSS.escape(c)).join(''));
    return (e.parentElement && e.parentElement !== document.body ? one(e.parentElement) + ' > ' : '') + one(e);
  };
  const waiting = new Set();
  for (const e of document.body.querySelectorAll('*')) {
    if (op(e) > 0.01 || e.closest('nav, dialog, [role="dialog"], [aria-hidden="true"], [inert], [hidden], svg')) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 60 || r.height < 16 || r.top + scrollY < innerHeight || !(e.innerText?.trim() || e.matches('img') || e.querySelector('img'))) continue;
    if ([...waiting].some((p) => p.contains(e))) continue;
    let fixed = false;
    for (let p = e; p && !fixed; p = p.parentElement) fixed = getComputedStyle(p).position === 'fixed' || getComputedStyle(p).visibility === 'hidden';
    if (!fixed) waiting.add(e);
  }
  const revealed = [];
  const look = () => { for (const e of waiting) if (op(e) > 0.01) { revealed.push(name(e)); waiting.delete(e); } };
  const h = innerHeight;
  for (let y = 0, i = 0; y < document.documentElement.scrollHeight && i < 40; y += h, i++) { go(y); await wait(80); look(); }
  if (waiting.size) { await wait(800); look(); }
  go(0);
  const open = [...document.images].filter((i) => !i.complete && i.getClientRects().length);
  await Promise.race([Promise.all(open.map((i) => new Promise((r) => { i.addEventListener('load', r); i.addEventListener('error', r); }))), wait(3000)]);
  await wait(400);
  // Overlays and stacked slides are transparent on purpose: only elements in the normal flow count as stuck.
  const stuck = [...waiting].filter((e) => /^(?:static|relative)$/.test(getComputedStyle(e).position) && (e.innerText || '').trim().length >= 20).map(name);
  return { revealed, stuck };
}

// ---------------------------------------------------------------------------
// Focus: run after each Tab press. Reads the rings of the focused element (its outline and box-shadow rings) and the
// ground under each ring on every side, from the elements painted there (elementsFromPoint): a transparent header over a
// dark band is read as it is drawn. Running transitions are finished first, so a ring that fades in is read at its end
// color. An element without a ring is remembered and judged once focus has left it: does anything else change on focus
// (color, background, border, underline, ::before and ::after, its first children, the elements next to it, the parent)?
// Must be self-contained.
// ---------------------------------------------------------------------------
function focusProbe(blurFirst) {
  const docEl = document.documentElement;
  if (blurFirst && document.activeElement && document.activeElement.blur) document.activeElement.blur();
  let el = document.activeElement;
  while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
  const sel = (node) => {
    const parts = [];
    let e = node;
    for (let i = 0; i < 3 && e && e.nodeType === 1 && e !== document.body && e !== docEl; i++) {
      let t = e.tagName.toLowerCase();
      if (e.id) { parts.unshift(t + '#' + CSS.escape(e.id)); break; }
      const cls = [...e.classList].slice(0, e === node ? 4 : 2);
      if (cls.length) t += '.' + cls.map((c) => CSS.escape(c)).join('.');
      parts.unshift(t);
      e = e.parentElement;
    }
    return parts.join(' > ');
  };
  // Finish transitions and animations so the end state is read. On the parent only its own, its subtree may be the page.
  const finish = (node, subtree) => {
    try { for (const a of node.getAnimations({ subtree })) { try { a.finish(); } catch (e) { /* infinite */ } } } catch (e) { /* no Web Animations */ }
  };
  const settle = (node) => {
    finish(node, true);
    for (const n of [node.previousElementSibling, node.nextElementSibling]) if (n) finish(n, true);
    if (node.parentElement) finish(node.parentElement, false);
  };
  const look = (node, pseudo) => {
    const c = getComputedStyle(node, pseudo);
    return [c.color, c.backgroundColor, c.backgroundImage, c.textDecorationLine, c.textDecorationColor, c.borderTopColor, c.borderBottomColor, c.borderBottomWidth, c.outlineStyle, c.outlineColor, c.boxShadow, c.opacity, c.transform, c.fill, c.stroke, c.fontWeight, pseudo ? `${c.content} ${c.width} ${c.height}` : ''].join('|');
  };
  const snap = (node) => {
    const around = [node.previousElementSibling, node.nextElementSibling, node.parentElement].filter(Boolean);
    const kids = [...node.querySelectorAll('*')].slice(0, 6);
    return [look(node), look(node, '::before'), look(node, '::after'), ...kids.map((k) => look(k)), ...around.flatMap((n) => [look(n), look(n, '::before'), look(n, '::after')])].join('/');
  };
  const wait = (window.__rcFocusWait = window.__rcFocusWait || []);
  const judged = [];
  for (let i = wait.length - 1; i >= 0; i--) {
    const w = wait[i];
    if (w.node === el) continue;
    settle(w.node);
    judged.push({ selector: w.selector, text: w.text, changed: snap(w.node) !== w.snap });
    wait.splice(i, 1);
  }
  if (!el || el === document.body || el === docEl) return { judged };
  window.__rcFocusN = window.__rcFocusN || 0;
  if (!el.hasAttribute('data-rc-focus')) el.setAttribute('data-rc-focus', String(++window.__rcFocusN));
  const base = { id: el.getAttribute('data-rc-focus'), selector: sel(el), text: (el.innerText || el.getAttribute('aria-label') || el.value || el.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 40) };
  settle(el);
  const cs = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  if ((r.width > 0 || r.height > 0) && (r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight)) return { judged, cur: { ...base, kind: 'off-screen' } };
  // outline-style auto is the browser's own ring, drawn in two colors to show on any ground.
  if (cs.outlineStyle === 'auto') return { judged, cur: { ...base, kind: 'auto' } };
  const rings = [];
  const ow = parseFloat(cs.outlineWidth) || 0;
  if (cs.outlineStyle !== 'none' && cs.outlineStyle !== 'hidden' && ow >= 1) rings.push({ color: cs.outlineColor, at: (parseFloat(cs.outlineOffset) || 0) + ow / 2 });
  if (cs.boxShadow && cs.boxShadow !== 'none') {
    for (const sh of cs.boxShadow.split(/,(?![^(]*\))/)) {
      const color = (sh.match(/(?:rgba?|hsla?|color|oklch|oklab|lab|lch|hwb)\([^)]*\)|#[0-9a-f]{3,8}/i) || [])[0];
      const [x = 0, y = 0, blur = 0, spread = 0] = sh.replace(color || '', '').split(/\s+/).filter((v) => /px$/.test(v)).map(parseFloat);
      if (color && spread >= 1 && blur <= 1 && Math.abs(x) < 1 && Math.abs(y) < 1) rings.push({ color, at: /\binset\b/.test(sh) ? -spread / 2 : spread / 2 });
    }
  }
  // An invisible control (a checkbox at opacity 0, a 1 px input) shows focus on something else: judge it by what changes.
  const hidden = parseFloat(cs.opacity) === 0 || cs.visibility === 'hidden' || (r.width <= 2 && r.height <= 2);
  if (!rings.length || hidden) {
    wait.push({ node: el, snap: snap(el), selector: base.selector, text: base.text });
    return { judged, cur: { ...base, kind: 'none' } };
  }
  const ctx = (window.__rcFocusCtx = window.__rcFocusCtx || document.createElement('canvas').getContext('2d', { willReadFrequently: true }));
  const rgba = (c) => {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000';
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
  };
  // The ground at a point: background colors of what is painted there, from the top down to the first opaque one.
  const groundAt = (x, y) => {
    let image = false;
    const layers = [];
    for (const n of document.elementsFromPoint(x, y)) {
      if (/^(IMG|VIDEO|CANVAS|IFRAME|OBJECT|EMBED)$/.test(n.tagName)) { image = true; break; }
      const ns = getComputedStyle(n);
      if (ns.backgroundImage && ns.backgroundImage !== 'none') image = true;
      const c = rgba(ns.backgroundColor);
      if (c.a > 0) { layers.push(c); if (c.a >= 1) break; }
    }
    return { layers: layers.reverse(), image };
  };
  const out = rings.map((ring) => {
    const at = ring.at;
    const pts = [[r.left - at, r.top + r.height / 2], [r.right + at, r.top + r.height / 2], [r.left + r.width / 2, r.top - at], [r.left + r.width / 2, r.bottom + at]]
      .filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight);
    return { color: rgba(ring.color), grounds: pts.map(([x, y]) => groundAt(x, y)) };
  });
  return { judged, cur: { ...base, kind: 'ring', rings: out } };
}

// ---------------------------------------------------------------------------
// Long content (--long-content): adds one long, realistic word to every text in turn and looks whether it still fits.
// Runs in the page and puts every text back.
// ---------------------------------------------------------------------------
function longContentProbe(opts) {
  const docEl = document.documentElement;
  const t0 = performance.now();
  const de = /^de\b/i.test(docEl.lang);
  const WORD = de ? 'Datenschutzerklärung' : 'internationalization';
  const MAIL = 'customerservice@example.com';
  const name = (e) => {
    const one = (x) => x.tagName.toLowerCase() + (x.id ? '#' + CSS.escape(x.id) : [...x.classList].slice(0, 3).map((c) => '.' + CSS.escape(c)).join(''));
    const parts = [];
    for (let x = e, i = 0; x && x !== document.body && i < 3; x = x.parentElement, i++) parts.unshift(one(x));
    return parts.join(' > ') || 'body';
  };
  const boxed = (cs) => (cs.backgroundColor !== 'transparent' && !/, 0\)$/.test(cs.backgroundColor)) || cs.backgroundImage !== 'none' || (parseFloat(cs.borderRightWidth) > 0 && parseFloat(cs.borderLeftWidth) > 0);
  // Sliders, tickers and scroll areas cut their content on purpose: a box that already holds more than it shows, or moves.
  const moving = (el) => { for (let a = el; a && a !== document.body; a = a.parentElement) { const cs = getComputedStyle(a); if (/auto|scroll/.test(cs.overflowX) || cs.animationName !== 'none' || cs.scrollSnapType !== 'none' || (/hidden|clip/.test(cs.overflowX) && a.scrollWidth > a.clientWidth + 1)) return true; } return false; };
  const problem = (el, node, sw) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const r = range.getBoundingClientRect();
    if (!r.width) return null;
    const out = (b) => r.right > b.right + 1.5 || r.left < b.left - 1.5;
    let first = true;
    for (let a = el; a && a !== document.body && a !== docEl; a = a.parentElement) {
      const cs = getComputedStyle(a), b = a.getBoundingClientRect();
      if (cs.display === 'inline') continue;
      if (/auto|scroll/.test(cs.overflowX)) return null;
      const below = r.bottom > b.bottom + 4;
      if (/hidden|clip/.test(cs.overflowX) && (out(b) || below)) return cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none' ? null : `is cut off by ${name(a)}`;
      if (first && boxed(cs)) { if (out(b) || below) return `sticks out of ${a === el ? 'its box' : name(a)}`; first = false; }
    }
    if (docEl.scrollWidth > sw + 1) return `makes the page ${docEl.scrollWidth - docEl.clientWidth} px wider than the viewport`;
    return r.right > docEl.clientWidth + 1.5 ? 'runs out of the viewport' : null;
  };
  const hits = [], seen = new Set();
  let tested = 0, stopped = false;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const el = node.parentElement;
    if (!/\p{L}{2}/u.test(node.nodeValue) || !el || el.closest('script, style, noscript, template, svg, option, textarea, pre, code, [aria-hidden="true"], [inert]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1 || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const key = `${name(el)}|${Math.round(r.width)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (tested >= opts.cap || performance.now() - t0 > opts.budget) { stopped = true; break; }
    tested++;
    const sw = docEl.scrollWidth;
    if (moving(el) || problem(el, node, sw)) continue; // already broken without our word: reflow and nav-fit report that
    const old = node.nodeValue;
    const word = el.closest('h1, h2, h3, h4, h5, h6, a, button, label, summary, th, nav') ? WORD : MAIL;
    node.nodeValue = `${old.trimEnd()} ${word}`;
    const p = problem(el, node, sw);
    node.nodeValue = old;
    if (p && !hits.some((h) => h.selector === name(el))) hits.push({ selector: name(el), text: old.replace(/\s+/g, ' ').trim().slice(0, 40), word, problem: p });
  }
  return { hits, tested, stopped };
}

// ---------------------------------------------------------------------------
// Layout shift (--layout-shift): a fresh load without cache on slow 4G, then one scroll through the page.
// The recorder runs before any script of the page.
// ---------------------------------------------------------------------------
function shiftRecorder() {
  if (window.top !== window) return;
  const S = (window.__rcShift = { shifts: [], fonts: [] });
  const name = (n) => {
    const e = n && n.nodeType === 3 ? n.parentElement : n;
    if (!e || !e.tagName) return null;
    const one = (x) => x.tagName.toLowerCase() + (x.id ? '#' + CSS.escape(x.id) : [...x.classList].slice(0, 3).map((c) => '.' + CSS.escape(c)).join(''));
    return (e.parentElement && e.parentElement.tagName !== 'BODY' && e.tagName !== 'BODY' && e.tagName !== 'HTML' ? one(e.parentElement) + ' > ' : '') + one(e);
  };
  S.name = name;
  let added = [];
  new MutationObserver((list) => {
    if (document.readyState === 'loading') return; // still parsing: everything is "added" then
    for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) added.push({ n, t: performance.now() });
    if (added.length > 400) added = added.slice(-400);
  }).observe(document, { childList: true, subtree: true });
  document.fonts.addEventListener('loadingdone', (e) => { for (const f of e.fontfaces) S.fonts.push({ t: performance.now(), family: f.family.replace(/["']/g, '') }); });
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.hadRecentInput) continue;
      const nodes = e.sources.filter((x) => x.node).map((x) => {
        const el = x.node.nodeType === 3 ? x.node.parentElement : x.node;
        return { name: name(x.node), dx: Math.round(x.currentRect.x - x.previousRect.x), dy: Math.round(x.currentRect.y - x.previousRect.y), area: x.currentRect.width * x.currentRect.height, control: !!el && (el.matches('a, button, input, select, textarea') || !!el.closest('a, button') || !!el.querySelector('a, button')) };
      });
      if (!nodes.length) continue;
      const dy = Math.max(...nodes.map((x) => Math.abs(x.dy)));
      // Likely cause: something of about that height that had no reserved space or was inserted just now.
      const img = dy > 4 && [...document.querySelectorAll('img, iframe, video')].find((i) => !(i.hasAttribute('width') && i.hasAttribute('height')) && getComputedStyle(i).aspectRatio === 'auto' && Math.abs(i.getBoundingClientRect().height - dy) <= 8);
      const ins = dy > 4 && added.find((x) => x.n.isConnected && e.startTime - x.t < 1000 && Math.abs(x.n.getBoundingClientRect().height - dy) <= 24);
      S.shifts.push({ t: e.startTime, value: e.value, nodes, img: img ? name(img) : null, inserted: ins ? name(ins.n) : null });
    }
  }).observe({ type: 'layout-shift', buffered: true });
}

async function checkLayoutShift(cdp, url, width, timeout, colorScheme) {
  const findings = [];
  const add = (severity, selector, detail) => findings.push({ width, check: 'layout-shift', severity, selector, detail });
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p, limit) => cdp.send(m, p, sessionId, limit);
  let loaded = false;
  const onEvent = (m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Page.loadEventFired') loaded = true;
    if (m.method === 'Page.javascriptDialogOpening') s('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
  };
  cdp.on(onEvent);
  try {
    await Promise.all(['Page.enable', 'Runtime.enable', 'Network.enable'].map((m) => s(m)));
    const mobile = width < 768;
    await s('Emulation.setDeviceMetricsOverride', { width, height: mobile ? 844 : 900, deviceScaleFactor: 1, mobile });
    if (mobile) { await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); await s('Emulation.setCPUThrottlingRate', { rate: 4 }); }
    await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: colorScheme }] });
    await s('Network.setCacheDisabled', { cacheDisabled: true });
    await s('Network.emulateNetworkConditions', SLOW_4G);
    await s('Page.addScriptToEvaluateOnNewDocument', { source: `(${shiftRecorder})()` });
    const nav = await s('Page.navigate', { url }, timeout * 1000).catch((e) => { if (!e.timedOut) throw e; return { errorText: `no answer within ${timeout} s` }; });
    if (nav.errorText) { add('manual', 'html', `slow load failed: ${nav.errorText}`); return findings; }
    const t0 = Date.now();
    while (!loaded && Date.now() - t0 < LOAD_TIMEOUT * 2) await cdp.wait(100);
    await cdp.wait(3000); // late banners and fonts
    const r = await s('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async () => { const S = window.__rcShift; if (!S) return null; for (let y = 0, i = 0; y < document.documentElement.scrollHeight && i < 30; y += innerHeight * 0.8, i++) { scrollTo({ left: 0, top: y, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 400)); } await new Promise((r) => setTimeout(r, 2000)); return { shifts: S.shifts, fonts: S.fonts }; })()` });
    const data = r.result?.value;
    if (!data) { add('manual', 'html', 'layout shift could not be recorded on this page'); return findings; }
    // Cumulative Layout Shift as Chrome defines it: the largest window of shifts less than 1 s apart, at most 5 s long.
    let cls = 0, win = 0, start = -Infinity, last = -Infinity;
    for (const x of data.shifts) {
      if (x.t - last >= 1000 || x.t - start >= 5000) { win = 0; start = x.t; }
      win += x.value; last = x.t; cls = Math.max(cls, win);
    }
    const movers = new Map();
    for (const x of data.shifts) {
      const big = x.nodes.reduce((a, b) => (b.area > a.area ? b : a));
      // Every font that finished in the window is named: fonts preloaded together arrive together, and the first one
      // in the list is not the one that moved the text more often than the others.
      const fonts = [...new Set(data.fonts.filter((f) => x.t - f.t > -50 && x.t - f.t < 300).map((f) => `"${f.family}"`))];
      const fontCause = fonts.length > 1 ? `the web fonts ${fonts.slice(0, -1).join(', ')} and ${fonts.at(-1)} replaced their fallbacks` : fonts.length ? `the web font ${fonts[0]} replaced the fallback` : null;
      const cause = x.img ? `${x.img} has no reserved size (width and height, or aspect-ratio)` : x.inserted ? `${x.inserted} was inserted without reserved space` : fontCause ? `${fontCause}; a fallback @font-face with size-adjust tuned to the web font keeps the line breaks` : null;
      const g = movers.get(big.name) || { value: 0, n: 0, t: x.t, big, cause: null, control: false };
      g.value += x.value; g.n++; g.cause = g.cause || cause; g.control = g.control || x.nodes.some((y) => y.control);
      if (Math.hypot(big.dx, big.dy) > Math.hypot(g.big.dx, g.big.dy)) g.big = big;
      movers.set(big.name, g);
    }
    const listed = [...movers].filter(([, g]) => g.value >= 0.01).sort((a, b) => b[1].value - a[1].value);
    if (cls > 0.1) add(cls > 0.25 ? 'error' : 'warn', 'html', `layout shift ${cls.toFixed(2)} on a slow load (good is 0.1 or less, above 0.25 is poor)`);
    for (const [name, g] of listed.slice(0, 10)) {
      const move = [g.big.dy && `${Math.abs(g.big.dy)} px ${g.big.dy > 0 ? 'down' : 'up'}`, g.big.dx && `${Math.abs(g.big.dx)} px sideways`].filter(Boolean).join(' and ') || 'in size';
      add('warn', name, `moves ${move} after ${(g.t / 1000).toFixed(1)} s of a slow load (${g.value.toFixed(3)}${g.n > 1 ? ` in ${g.n} shifts` : ''})${g.control ? ', with links or buttons' : ''}; ${g.cause ? `likely cause: ${g.cause}` : 'look for what changed its height above it'}`);
    }
    return findings;
  } finally {
    cdp.off(onEvent);
    await cdp.send('Target.closeTarget', { targetId }, undefined, 10000).catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// One width
// ---------------------------------------------------------------------------
// One address in two spellings is the same page: Chrome asks for http://host/ when it is given http://host.
const sameUrl = (a, b) => { try { return new URL(a).href.split('#')[0] === new URL(b).href.split('#')[0]; } catch { return a === b; } };

async function checkWidth(cdp, url, width, args, outDir) {
  const findings = [];
  const add = (check, severity, selector, detail, extra = {}) => findings.push({ width, check, severity, selector, detail, ...extra });
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p, limit) => cdp.send(m, p, sessionId, limit);
  const console_ = [];
  const requests = new Map();
  let loaded = false;
  const docs = new Map(); // loader id -> status and URL of the answer to a document request
  let shown = null; // loader id of the document the main frame shows
  const onEvent = (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params;
    switch (m.method) {
      case 'Page.loadEventFired': loaded = true; break;
      case 'Page.frameNavigated': if (!p.frame.parentId) shown = p.frame.loaderId; break;
      case 'Runtime.exceptionThrown': {
        const d = p.exceptionDetails;
        console_.push({ kind: 'exception', text: (d.exception && d.exception.description) || d.text, where: d.url || '' });
        break;
      }
      case 'Runtime.consoleAPICalled':
        if (p.type === 'error' || p.type === 'assert') console_.push({ kind: 'console.error', text: p.args.map((x) => x.value ?? x.description ?? '').join(' ') });
        break;
      case 'Log.entryAdded':
        if (p.entry.level === 'error' && p.entry.source !== 'network') console_.push({ kind: `log (${p.entry.source})`, text: p.entry.text, where: p.entry.url || '' });
        break;
      case 'Network.requestWillBeSent': requests.set(p.requestId, p.request.url); break;
      case 'Network.responseReceived':
        if (p.type === 'Document') docs.set(p.loaderId, { status: p.response.status, url: p.response.url });
        if (p.response.status >= 400) console_.push({ kind: 'request', text: `HTTP ${p.response.status}`, where: p.response.url });
        break;
      case 'Page.javascriptDialogOpening':
        // An open alert, confirm or prompt blocks the page and every measurement after it.
        console_.push({ kind: 'dialog', text: `${p.type} dialog dismissed: ${String(p.message).slice(0, 120)}` });
        s('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
        break;
      case 'Network.loadingFailed':
        if (!p.canceled) console_.push({ kind: 'request', text: p.blockedReason ? `blocked (${p.blockedReason})` : p.errorText, where: requests.get(p.requestId) || '' });
        break;
    }
  };
  cdp.on(onEvent);
  try {
    await Promise.all(['Page.enable', 'Runtime.enable', 'Log.enable', 'Network.enable', 'DOM.enable', 'CSS.enable'].map((m) => s(m)));
    const mobile = width < 768;
    const viewH = mobile ? 844 : 900;
    await s('Emulation.setDeviceMetricsOverride', { width, height: viewH, deviceScaleFactor: 1, mobile });
    if (mobile) await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    // The color scheme is set and not left to the machine the check runs on: a page with a dark variant would be measured
    // in the one the operating system happens to ask for.
    await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: args.colorScheme }, ...(args.reducedMotion ? [{ name: 'prefers-reduced-motion', value: 'reduce' }] : [])] });
    if (args.cssEffect) await s('Page.addScriptToEvaluateOnNewDocument', { source: `(${stateRecorder})()` });
    const nav = await s('Page.navigate', { url }, args.timeout * 1000).catch((e) => { if (!e.timedOut) throw e; return null; });
    if (!nav) {
      // A server that takes the connection and never answers. The widths after this one would only wait as long again.
      args.noAnswer = true;
      args.notMeasured.push(width);
      add('load', 'error', 'document', `the page did not answer within ${args.timeout} s (--timeout); nothing was measured${width === args.widths.at(-1) ? '' : ', the widths after this one were not tried'}`);
      return findings;
    }
    if (nav.errorText) { args.notMeasured.push(width); add('load', 'error', 'document', `navigation failed: ${nav.errorText}`); return findings; }
    const t0 = Date.now();
    while (!loaded && Date.now() - t0 < LOAD_TIMEOUT) await cdp.wait(100);
    if (!loaded) add('load', 'warn', 'document', `load event did not fire within ${LOAD_TIMEOUT / 1000} s; measured anyway`);
    // The status that counts is the one of the document the main frame ends on: after every redirect, and however the URL was spelled.
    const doc = docs.get(shown);
    const docStatus = doc ? doc.status : null;
    const moved = doc && !sameUrl(doc.url, url) ? doc.url : null;
    if (moved && !args.finalUrl) args.finalUrl = moved;
    const to = moved ? ` (redirected to ${moved})` : '';
    if ([401, 403, 429].includes(docStatus) || docStatus >= 500) {
      args.notMeasured.push(width);
      add('load', 'error', 'document', `the page answered HTTP ${docStatus}${to}; nothing was measured, this is an error or block page and not the site (bot protection often blocks headless Chrome)`);
      return findings;
    }
    if (docStatus !== null && docStatus >= 400) add('load', 'error', 'document', `the page answered HTTP ${docStatus}${to}; what was measured is the error page`);
    await cdp.wait(args.wait);
    if (args.cssEffect) await s('Runtime.evaluate', { expression: 'window.__renderCheckStates && window.__renderCheckStates.mark()' });
    // Scroll through once so lazy content loads, then back to the top.
    const scroll = await s('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(${scrollThrough})()` });
    const reveal = scroll.result?.value || { revealed: [], stuck: [] };

    const ev = await s('Runtime.evaluate', { expression: `(${pageProbe})(${JSON.stringify({ cap: CONTRAST_CAP, style: !!args.style })})`, returnByValue: true });
    if (ev.exceptionDetails) throw new Error(`page probe failed: ${ev.exceptionDetails.exception?.description || ev.exceptionDetails.text}`);
    const p = ev.result.value;

    // 1. Reflow
    if (p.sw > p.vw) {
      add('reflow', 'error', 'html', `document is ${p.sw} px wide in a ${p.vw} px viewport (horizontal scroll, WCAG 1.4.10)`);
      for (const o of p.overflow.slice(0, 15)) add('reflow', 'error', o.selector, `${o.width} px wide, right edge at ${o.right} px (width ${o.cssWidth}, min-width ${o.minWidth})`);
      if (p.overflow.length > 15) add('reflow', 'error', '…', `${p.overflow.length - 15} more outermost offenders`);
    }

    // 2. Contrast. The background comes from CSS.getBackgroundColors, the method DevTools uses, or from the paint
    // stack the probe read. Where neither can know what is drawn, the colors are read from the pixels (samplePixels).
    if (p.text.length) {
      const { root } = await s('DOM.getDocument', { depth: 0 });
      const { nodeIds } = await s('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-rc-i]' });
      const byIdx = new Map();
      await Promise.all(nodeIds.map(async (nodeId) => {
        const { attributes } = await s('DOM.getAttributes', { nodeId });
        const k = attributes.indexOf('data-rc-i');
        const bg = await s('CSS.getBackgroundColors', { nodeId }).catch(() => ({}));
        byIdx.set(Number(attributes[k + 1]), bg);
      }));
      const strings = new Set();
      for (const t of p.text) { strings.add(t.color); for (const c of [...(byIdx.get(t.i)?.backgroundColors || []), ...(t.layers || []).flat()]) strings.add(c); }
      const list = [...strings];
      const conv = (await s('Runtime.evaluate', { expression: `(${pageProbe})(${JSON.stringify({ convert: list })})`, returnByValue: true })).result.value;
      const C = new Map(list.map((str, i) => [str, conv[i]]));
      const white = { r: 255, g: 255, b: 255, a: 1 };
      const fsz = (px) => `${Math.round(px * 10) / 10}px`;
      // First what the styles say about each text, and which texts need the pixels.
      const plans = [];
      for (const t of p.text) {
        const large = isLarge(t.fontSize, t.fontWeight);
        const plan = { t, need: minRatio(large, args.level), desc: `${fsz(t.fontSize)} ${t.fontWeight}${large ? ', large' : ''}`, text: C.get(t.color) };
        plans.push(plan);
        if (t.behind) continue;
        // Styles cannot say what reaches the screen here.
        plan.strong = t.fx ? `${t.fx} on the text or an ancestor` : t.complex ? 'a filter, a blend mode or a see-through layer behind the text' : t.why;
        if (!plan.strong) {
          // CDP colors: one is a flat background, several are gradient stops. When CDP gives up (it does for text
          // next to overlapping inline children), the paint-stack colors from the probe stand in.
          const bgs = byIdx.get(t.i)?.backgroundColors;
          const cdp = bgs && bgs.length ? bgs.map((b) => over(C.get(b), white)) : null;
          let stack = null;
          if (t.layers) {
            stack = [white];
            for (const stops of [...t.layers].reverse()) {
              const next = new Map();
              for (const b of stack) for (const c of stops) { const m = over(C.get(c), b); next.set(hex(m), m); }
              stack = [...next.values()].slice(0, 64);
            }
          }
          // CDP ignores background-size, so a gradient underline would count as the background: use the probe there too.
          const backs = cdp && !(t.partial && stack) ? cdp : stack;
          if (!backs) continue;
          plan.pairs = backs.map((bg) => { const fg = over(plan.text, bg); return { fg, bg, r: ratio(fg, bg) }; });
          plan.worst = plan.pairs.reduce((x, y) => (y.r < x.r ? y : x));
          // A gradient whose stops do not agree, or that runs from lighter than the text to darker: somewhere on it the
          // text may fail although a stop passes. And where the browser and the paint stack name different colors, one
          // of them misses a layer. The pixels settle both.
          const passes = plan.pairs.some((x) => x.r >= plan.need);
          const crosses = plan.pairs.some((x) => luminance(x.fg) > luminance(x.bg)) && plan.pairs.some((x) => luminance(x.fg) < luminance(x.bg));
          if (plan.pairs.length > 1 && passes && (plan.worst.r < plan.need || crosses)) plan.weak = 'a gradient behind the text';
          else if (cdp && stack && !t.partial && !sameColors(cdp, stack)) plan.weak = 'the layers behind the text are ambiguous';
        }
        if (plan.strong || plan.weak) plan.whyNot = t.above ? 'something else is drawn over the text at this spot' : t.animated ? 'what lies behind the text moves' : null;
      }
      const wanted = plans.filter((x) => (x.strong || x.weak) && !x.whyNot);
      const seenOnPixels = wanted.length ? await samplePixels(s, wanted, viewH) : new Map();
      await s('Runtime.evaluate', { expression: `document.querySelectorAll('[data-rc-i]').forEach(e => e.removeAttribute('data-rc-i'))` });

      const seenPair = new Set();
      const manualBySource = new Map(); // one manual finding per image source, not per text element
      const unmeasured = new Map(); // and one per reason why a text could not be measured
      for (const { t, need, desc, strong, weak, whyNot, pairs, worst } of plans) {
        if (t.behind) {
          const m = manualBySource.get(t.behind) || { first: t, count: 0, need: 0 };
          m.count++; m.need = Math.max(m.need, need);
          manualBySource.set(t.behind, m);
          continue;
        }
        const m = seenOnPixels.get(t.i);
        if (m && m.kind !== 'late') {
          const why = strong || weak;
          if (m.kind === 'covered') {
            // Hidden, clipped or covered where it is: a closed accordion as well as a panel drawn over the text.
            const u = unmeasured.get('covered') || { first: t, count: 0, need: 0, covered: true };
            u.count++; u.need = Math.max(u.need, need);
            unmeasured.set('covered', u);
          } else if (m.kind === 'mixed') add('contrast', 'manual', t.selector, `the background changes behind "${t.text}": ${Math.round(m.share * 100)} % of the text is below ${need}:1, lowest ${fmtRatio(m.worst.r)} (${hex(m.worst.fg)} on ${hex(m.worst.bg)}); measured on the rendered pixels (${why}), check where the text sits (${desc})`);
          else if (m.kind === 'pair') {
            const key = `${t.selector}|${hex(m.fg)}|${hex(m.bg)}`;
            if (seenPair.has(key)) continue;
            seenPair.add(key);
            add('contrast', 'error', t.selector, `${fmtRatio(m.r)} ${hex(m.fg)} on ${hex(m.bg)}${m.varied ? ' (lowest spot, all of the text is below)' : ''}, needs ${need}:1 (${desc}) "${t.text}"; measured on the rendered pixels (${why})`, { ratio: Math.round(m.r * 100) / 100, fg: hex(m.fg), bg: hex(m.bg), measured: 'pixels' });
          }
          continue;
        }
        if (strong) {
          const not = whyNot || (m ? `more than ${SAMPLE_WINDOWS} screens of such text at this width` : 'its place on the screen could not be read');
          const k = `${strong}|${not}`;
          const u = unmeasured.get(k) || { first: t, count: 0, need: 0, why: strong, whyNot: not };
          u.count++; u.need = Math.max(u.need, need);
          unmeasured.set(k, u);
          continue;
        }
        if (!pairs) {
          add('contrast', 'manual', t.selector, `background not measurable (filter, blend mode or complex stacking) behind "${t.text}"; sample the worst spot with contrast.mjs (${desc}, needs ${need}:1)`);
          continue;
        }
        if (worst.r >= need) continue;
        if (pairs.length > 1 && pairs.some((x) => x.r >= need)) {
          add('contrast', 'manual', t.selector, `gradient behind "${t.text}" (stops ${pairs.map((x) => `${hex(x.bg)} ${fmtRatio(x.r)}`).join(', ')}); check where the text sits (${desc}, needs ${need}:1)`);
          continue;
        }
        const key = `${t.selector}|${hex(worst.fg)}|${hex(worst.bg)}`;
        if (seenPair.has(key)) continue;
        seenPair.add(key);
        add('contrast', 'error', t.selector, `${fmtRatio(worst.r)} ${hex(worst.fg)} on ${hex(worst.bg)}${pairs.length > 1 ? ' (worst gradient stop)' : ''}, needs ${need}:1 (${desc}) "${t.text}"`, { ratio: Math.round(worst.r * 100) / 100, fg: hex(worst.fg), bg: hex(worst.bg) });
      }
      for (const [source, m] of manualBySource) {
        add('contrast', 'manual', m.first.selector, `${source}: ${m.count} text element(s) over it, first "${m.first.text}"; sample the lightest and darkest spot behind the text with contrast.mjs (needs up to ${m.need}:1)`);
      }
      for (const u of unmeasured.values()) {
        if (u.covered) add('contrast', 'manual', u.first.selector, `${u.count} text element(s) do not reach the screen where they are, first "${u.first.text}": hidden, clipped, off to the side, or something is drawn over them; not measured, check that this is meant`);
        else add('contrast', 'manual', u.first.selector, `${u.why}: ${u.count} text element(s) not measured (${u.whyNot}), first "${u.first.text}"; read the text color and the background from a screenshot and check them with contrast.mjs (needs up to ${u.need}:1)`);
      }
    }

    // 3. Gradient text, animations
    for (const g of p.gradient) add('gradient-text', 'warn', g.selector, `background-clip: text "${g.text}"; contrast can't be measured, use a solid color`);
    const anims = new Map();
    for (const a of p.animations) {
      const bad = args.reducedMotion ? a.running && (a.infinite || a.moves) : a.infinite && a.running;
      if (!bad) continue;
      const k = `${a.selector}|${a.name}`;
      if (!anims.has(k)) anims.set(k, a);
    }
    for (const a of anims.values()) {
      if (args.reducedMotion) add('reduced-motion', 'error', a.selector, `animation "${a.name}" still runs under prefers-reduced-motion: reduce (${a.infinite ? 'infinite' : 'finite'}${a.moves ? ', moves' : ''}; ${a.props.join(', ')})`);
      else add('animation', 'warn', a.selector, `infinite animation "${a.name}" (${a.props.join(', ')}); give it a pause control or stop it under prefers-reduced-motion`);
    }

    // 3b. Content that waits for the scroll position
    if (reveal.revealed.length >= REVEAL_MIN) add('scroll-reveal', 'warn', reveal.revealed[0], `${reveal.revealed.length} elements stay invisible until they are scrolled into view; show content at once and keep one entrance at most`);
    for (const x of reveal.stuck.slice(0, 10)) add('scroll-reveal', 'manual', x, 'holds text, but is still transparent after the page was scrolled through; check that it is not a leftover start state of a removed animation');

    // 4. Alt and names
    for (const i of p.images) add('image-alt', 'error', i.selector, `img without alt attribute (${i.src || 'no src'}); alt="" if decorative`);
    for (const n of p.names) add('accessible-name', 'error', n.selector, `${n.tag}${n.href ? ` href="${n.href}"` : ''} has no accessible name (text, aria-label, aria-labelledby, title or img alt)`);

    // 4b. Image priority
    if (p.hero) {
      if (p.hero.lazy) add('image-priority', 'error', p.hero.selector, `largest image in the first viewport has loading="lazy" (${p.hero.src || 'no src'}); remove it and set fetchpriority="high", lazy loading delays the largest paint`);
      else if (!p.hero.high) add('image-priority', 'warn', p.hero.selector, `largest image in the first viewport has no fetchpriority="high" (${p.hero.src || 'no src'}); set it so the browser fetches this image first`);
    }
    if (p.highPriority > 2) add('image-priority', 'warn', 'img[fetchpriority=high]', `${p.highPriority} images with fetchpriority="high"; keep it to one or two, more cancels the effect`);
    const upscaled = new Map();
    for (const u of p.upscaled) if (!upscaled.has(u.selector) || u.scale > upscaled.get(u.selector).scale) upscaled.set(u.selector, u);
    for (const u of [...upscaled.values()].slice(0, 20)) add('image-upscaled', 'warn', u.selector, `drawn ${u.scale}× larger than its file (${u.fileW} px wide, shown ${u.w} × ${u.h} px${u.src ? `: ${u.src}` : ''}), so it looks soft; ${u.crop ? `object-fit: cover fills the ${u.w} × ${u.h} box with a file of ${u.fileW} × ${u.crop.fileH} px, drawn ${u.crop.drawnW} px wide and cut to the box: give the files the shape of the box (crop them), or let sizes name the drawn width` : u.srcset ? `the browser picked this file from srcset by sizes="${u.sizes || '100vw (none given)'}": make sizes match the width the image has at this viewport` : 'serve a larger file, or srcset and sizes'}`);

    // 4c. Navigation
    for (const n of p.navs) {
      if (n.missing) add('nav-current', 'warn', n.missing.selector, `link to this page ("${n.missing.text}") has no aria-current="page"`);
      if (n.colorOnly) add('nav-current', 'manual', n.colorOnly.selector, `current page "${n.colorOnly.text}" shows no measured difference to its neighbors except possibly color; check for an underline, bar, weight or shape (WCAG 1.4.1)`);
      if (n.clipped) add('nav-fit', 'warn', n.clipped.selector, `navigation link "${n.clipped.text}" is cut off by its container; collapse the navigation earlier or shorten the labels`);
      if (n.crossing) add('nav-fit', 'warn', n.crossing.selector, `navigation link "${n.crossing.text}" overlaps ${n.crossing.other}; collapse the navigation earlier or shorten the labels`);
      if (n.rows > 1) add('nav-fit', 'manual', n.selector, `header navigation runs over ${n.rows} rows; fine if intended, otherwise collapse it earlier`);
    }

    // 5. Target size
    const targets = new Map(); // same selector, same problem: one finding with the count and the smallest element
    for (const t of p.targets) {
      const k = `${t.selector}|${t.wcag}`, g = targets.get(k);
      if (!g) targets.set(k, { ...t, n: 1 });
      else { g.n++; if (t.w * t.h < g.w * g.h) { g.w = t.w; g.h = t.h; } }
    }
    p.targets = [...targets.values()].sort((a, b) => b.wcag - a.wcag);
    for (const t of p.targets.slice(0, 40)) add('target-size', 'warn', t.selector, `${t.n > 1 ? `${t.n} elements, smallest ` : ''}${t.w} × ${t.h} px, ${t.wcag ? 'below 24 × 24 (WCAG 2.5.8; check spacing exception)' : `below the toolkit's hit area (44 × 44 px below 1024 px wide, 40 × 40 px from 1024 px; site-polish), though above the 24 × 24 of WCAG 2.5.8`}`);
    if (p.targets.length > 40) add('target-size', 'warn', '…', `${p.targets.length - 40} more small targets`);

    // 5b. Line height, line length
    const leading = new Map();
    for (const l of p.leading) if (!leading.has(l.selector)) leading.set(l.selector, l);
    for (const l of [...leading.values()].slice(0, 20)) add('line-height', 'warn', l.selector, `line height ${l.lh} px for ${l.fs} px text ("${l.text}"): lines overlap when it wraps, and a link or button gets a box lower than its text; set a line height on this element (an inherited px or ex-based value does not grow with the font size)`);
    const measure = new Map();
    for (const m of p.measure) if (!measure.has(m.selector) || m.chars > measure.get(m.selector).chars) measure.set(m.selector, m);
    const split = new Map();
    for (const x of p.split) if (!split.has(x.selector)) split.set(x.selector, x);
    for (const x of [...split.values()].slice(0, 20)) add('number-break', 'warn', x.selector, `"${x.text}" is split over two lines ("${x.text.slice(0, x.at)}" | "${x.text.slice(x.at)}"): a number, price or time stays on one line; white-space: nowrap on it (a <data>, <time> or span around it). overflow-wrap: anywhere and word-break: break-all let a flex or grid child shrink until the number breaks`);
    const addresses = new Map();
    for (const x of p.addresses) if (!addresses.has(x.selector)) addresses.set(x.selector, x);
    for (const x of [...addresses.values()].slice(0, 20)) add('address-break', 'warn', x.selector, `"${x.text}" breaks between two letters ("${x.text.slice(0, x.at)}" | "${x.text.slice(x.at)}"): an email or web address may break after its @, at a dot or a slash, not inside a word; give it the width it needs (the label above it, not beside it) or put a <wbr> after the @. overflow-wrap: anywhere and break-word break it at any letter once the column is narrower than the address`);
    for (const m of [...measure.values()].slice(0, 20)) add('line-length', 'warn', m.selector, `about ${m.chars} characters per line ("${m.text}"); 45 to 75 read best: limit the width of this text, for example max-inline-size: ${m.em}em (about 70 characters in this font; ch counts the digit 0 and gives longer lines)`);

    // 6. Viewport meta
    if (p.viewport === null) add('viewport-meta', 'warn', 'meta[name=viewport]', 'missing; phones render a 980 px layout and zoom out');
    else {
      const kv = Object.fromEntries(p.viewport.split(/[,;]/).map((x) => x.split('=').map((y) => y.trim().toLowerCase())).filter((x) => x[0]));
      const us = kv['user-scalable'];
      const max = kv['maximum-scale'] !== undefined ? parseFloat(kv['maximum-scale']) : null;
      if (us === 'no' || us === '0') add('viewport-meta', 'error', 'meta[name=viewport]', `"${p.viewport}" disables zoom (user-scalable=${us}); use width=device-width, initial-scale=1`);
      if (max !== null && max < 2) add('viewport-meta', 'error', 'meta[name=viewport]', `"${p.viewport}" limits zoom (maximum-scale=${kv['maximum-scale']}); remove maximum-scale`);
    }

    // 7. Style position (with --direction)
    if (args.style && p.style) for (const f of styleFindings(p.style, args.style, width === args.styleWidth)) add('style-position', f.severity, f.selector, f.detail);

    // 7b. Console and requests
    for (const c of console_) add('console', 'warn', c.kind, `${String(c.text).split('\n')[0].slice(0, 240)}${c.where ? ` (${c.where.slice(0, 160)})` : ''}`);

    // 8. Screenshot
    if (outDir) {
      const m = await s('Page.getLayoutMetrics');
      const size = m.cssContentSize || m.contentSize;
      const shot = await s('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.max(width, Math.ceil(size.width)), height: Math.min(SHOT_MAX_HEIGHT, Math.ceil(size.height)), scale: 1 } });
      fs.writeFileSync(path.join(outDir, `${width}.png`), Buffer.from(shot.data, 'base64'));
    }
    // 8b. Long content (opt-in), after the screenshot because it changes texts for a moment.
    if (args.longContent) {
      const lc = await s('Runtime.evaluate', { expression: `(${longContentProbe})(${JSON.stringify({ cap: LONG_CAP, budget: LONG_BUDGET })})`, returnByValue: true });
      if (lc.exceptionDetails) add('long-content', 'manual', 'page', `long content not checked: ${String(lc.exceptionDetails.exception?.description || lc.exceptionDetails.text).split('\n')[0]}`);
      else {
        const hits = lc.result.value.hits;
        if (hits.length > LONG_LIST) add('long-content', 'warn', '…', `${hits.length - LONG_LIST} more texts with the same kind of problem`);
        for (const x of hits.slice(0, LONG_LIST)) add('long-content', 'warn', x.selector, `with "${x.word}" added, "${x.text}" ${x.problem}; let it wrap (overflow-wrap: anywhere, min-width: 0 on flex and grid children, no fixed height)`);
        if (lc.result.value.stopped) add('long-content', 'manual', 'page', `stopped after ${lc.result.value.tested} texts; the rest of the page was not tested`);
      }
    }
    // 8c. Focus: walk the page with Tab as a keyboard user does, so :focus-visible applies. Each ring is compared with
    // the ground under it (WCAG 1.4.11, 3:1 for the indicator); an element without a ring is reported only when nothing
    // else changes on focus (WCAG 2.4.7). After the screenshot: the walk scrolls the page and finishes transitions.
    {
      await s('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
      const key = (type) => s('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
      const probe = async (blurFirst) => (await s('Runtime.evaluate', { expression: `(${focusProbe})(${blurFirst})`, returnByValue: true })).result?.value || {};
      const found = new Map();
      const judge = (list) => {
        for (const j of list || []) if (!j.changed) found.set(`none ${j.selector}`, ['manual', j.selector, `nothing changes when it gets focus${j.text ? ` ("${j.text}")` : ''}: no outline and no ring, and color, background, border, underline, ::before and ::after stay as they are; give :focus-visible an outline (WCAG 2.4.7)`]);
      };
      const white = { r: 255, g: 255, b: 255, a: 1 };
      let first = null, empty = 0;
      for (let i = 0; i < FOCUS_CAP; i++) {
        await key('rawKeyDown');
        await key('keyUp');
        const v = await probe(false);
        judge(v.judged);
        const r = v.cur;
        if (!r) { if (++empty > 2) break; continue; }
        empty = 0;
        if (r.id === first) break;
        if (first === null) first = r.id;
        if (r.kind === 'off-screen') found.set(`off ${r.selector}`, ['manual', r.selector, `gets focus but stays off screen${r.text ? ` ("${r.text}")` : ''}: a keyboard user loses the focus; take hidden content out of the tab order (inert, hidden or display: none) until it is shown (WCAG 2.4.7)`]);
        if (r.kind !== 'ring') continue;
        // The worst side of each ring; the best ring counts (an outline plus a box-shadow in another color is one indicator).
        let best = null;
        for (const ring of r.rings) {
          let worst = null;
          for (const gr of ring.grounds) {
            const bg = gr.layers.reduce((under, c) => over(c, under), white);
            const fg = over(ring.color, bg);
            const q = ratio(fg, bg);
            if (!worst || q < worst.q) worst = { q, fg, bg, image: gr.image };
          }
          if (worst && (!best || worst.q > best.q)) best = worst;
        }
        if (!best || best.q >= 3) continue;
        const pair = `${hex(best.fg)} on ${hex(best.bg)}`;
        found.set(`${pair} ${r.selector}`, best.image
          ? ['manual', r.selector, `focus ring ${pair}: ${fmtRatio(best.q)}, and an image is behind it: check the ring where it sits (3:1, WCAG 1.4.11)`]
          : ['error', r.selector, `focus ring ${pair}: ${fmtRatio(best.q)}, below 3:1 (WCAG 1.4.11)${r.text ? ` ("${r.text}")` : ''}; give the ring the light text color on dark grounds (an outline-color per ground), or two rings: an outline plus a box-shadow in the color of the ground`]);
      }
      judge((await probe(true)).judged);
      await s('Runtime.evaluate', { expression: `document.querySelectorAll('[data-rc-focus]').forEach((e) => e.removeAttribute('data-rc-focus')); window.__rcFocusWait = []` });
      for (const [severity, selector, detail] of [...found.values()].slice(0, 20)) add('focus', severity, selector, detail);
    }
    // 9. CSS effect (opt-in), after the screenshot because it touches the stylesheets. Collected per width, combined in main.
    if (args.cssEffect) {
      const ce = await s('Runtime.evaluate', { expression: `(${cssEffectProbe})(${JSON.stringify({ patterns: args.cssEffect, cap: CSS_EFFECT_CAP, sample: CSS_EFFECT_SAMPLE, vendor: CSS_VENDOR })})`, returnByValue: true }, CSS_EFFECT_TIMEOUT);
      if (ce.exceptionDetails) add('css-no-effect', 'manual', 'stylesheets', `CSS effect probe failed: ${String(ce.exceptionDetails.exception?.description || ce.exceptionDetails.text).split('\n')[0]}`);
      else if (ce.result.value.error) add('css-no-effect', 'manual', 'stylesheets', `CSS effect not checked: ${ce.result.value.error}`);
      else args.cssEffectRuns.push({ width, ...ce.result.value });
    }
    return findings;
  } finally {
    cdp.off(onEvent);
    await cdp.send('Target.closeTarget', { targetId }, undefined, 10000).catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Style position: compares what the probe measured with the confirmed stage per axis.
// Density and type contrast depend on the viewport, so they are judged at one reference width only.
// ---------------------------------------------------------------------------
function styleFindings(m, style, isRef) {
  const out = [];
  const warn = (selector, detail) => out.push({ severity: 'warn', selector, detail });
  // Stage bounds are stored with a small offset (2.01, 55.99) so neighbours do not overlap; print the plain number.
  const low = (v) => Math.floor(v * 10) / 10, high = (v) => (Math.round(v * 100) % 100 === 99 ? Math.floor(v) : v);
  const range = ([lo, hi]) => (hi === Infinity ? `above ${low(lo)}` : lo === 0 ? `up to ${high(hi)}` : `${low(lo)} to ${high(hi)}`);
  const listed = (items, each) => { items.slice(0, STYLE_LIST).forEach(each); if (items.length > STYLE_LIST) warn('…', `${items.length - STYLE_LIST} more`); };

  if (style.shape) {
    const [lo, hi] = STYLE_AXES.shape[style.shape];
    const high = [...m.controls, ...m.boxes].filter((b) => b.radius > hi);
    listed(high, (b) => warn(b.selector, `corner radius ${b.radius} px with shape "${style.shape}" (${range([lo, hi])} px)`));
    // Too small a radius is judged only on controls that show a box (fill, border or shadow): images and page
    // bands are square in every shape, and a text-only trigger has no corners to see.
    const small = m.controls.filter((b) => b.boxed && b.radius < Math.floor(lo));
    listed(small, (b) => warn(b.selector, `corner radius ${b.radius} px on <${b.tag}> with shape "${style.shape}" (${range([lo, hi])} px)`));
  }
  if (style.color_budget) {
    const max = STYLE_AXES.color_budget[style.color_budget];
    // Hue families: colors whose hues lie within 25 degrees of each other count as one.
    const sorted = [...m.colors].sort((a, b) => a.h - b.h);
    const families = [];
    for (const c of sorted) { const last = families[families.length - 1]; if (last && c.h - last[last.length - 1].h <= 25) last.push(c); else families.push([c]); }
    if (families.length > 1 && families[0][0].h + 360 - families[families.length - 1][families[families.length - 1].length - 1].h <= 25) families[0].push(...families.pop());
    if (families.length > max) warn('colors', `${families.length} hue families besides neutrals with color budget "${style.color_budget}" (${max}): ${families.map((f) => `${f[0].color} (${f[0].kind} of ${f[0].selector})`).slice(0, 5).join(', ')}`);
  }
  if (style.imagery) {
    const wants = STYLE_AXES.imagery[style.imagery];
    const big = m.images.filter((i) => i.share >= 10);
    if (!wants && m.images.length) warn(m.images[0].selector, `image covering ${m.images[0].share} % of the first viewport with imagery "type-only"`);
    if (wants && !big.length) warn('first viewport', `no image of at least 10 % of the first viewport with imagery "${style.imagery}"`);
  }
  if (!isRef) return out;
  if (style.type_contrast && m.top) {
    const [lo, hi] = STYLE_AXES.type_contrast[style.type_contrast];
    const ratio = m.top.px / m.body;
    if (ratio < lo - 0.005 || ratio > hi + 0.005) warn(m.top.selector, `largest font size ${Math.round(m.top.px * 10) / 10} px is ${ratio.toFixed(1)} times body size (${Math.round(m.body * 10) / 10} px) with type contrast "${style.type_contrast}" (${range([lo, hi])}) "${m.top.text}"`);
  }
  if (style.density) {
    const [lo, hi] = STYLE_AXES.density[style.density];
    const pads = m.sections.map((s) => s.pad).sort((a, b) => a - b);
    if (!pads.length) out.push({ severity: 'manual', selector: 'sections', detail: `no page section with vertical padding found; measure density "${style.density}" by hand` });
    else {
      const median = pads[Math.floor((pads.length - 1) / 2)];
      if (median < lo || median > hi) warn('sections', `median section padding ${median} px over ${pads.length} section(s) with density "${style.density}" (${range([lo, hi])} px); first: ${m.sections[0].selector}`);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// CSS effect: a declaration is reported when it had no effect at every width where it was tested
// and an effect at none. Rules that never matched are summed up, not listed: they may match other pages.
// ---------------------------------------------------------------------------
function cssEffectFindings(runs, patterns) {
  const findings = [];
  const add = (width, severity, selector, detail, alsoAt = []) => findings.push({ width, check: 'css-no-effect', severity, selector, detail, alsoAt });
  const first = runs[0];
  if (!first) return { findings, summary: null };
  const w0 = first.width;
  const sheets = [...new Set(runs.flatMap((r) => r.sheets))];
  const unreadable = [...new Set(runs.flatMap((r) => r.unreadable))];
  const skipped = [...new Set(runs.flatMap((r) => r.others))];
  if (!sheets.length && !unreadable.length) {
    const rest = skipped.slice(0, 12).join(', ') || 'none';
    add(w0, 'warn', 'stylesheets', patterns.length ? `no stylesheet matches "${patterns.join(', ')}"; on this page: ${rest}` : `no stylesheet of the project found; left out as framework or core: ${rest}. Name one with --css-only`);
    return { findings, summary: { sheets, skipped, tested: 0, noEffect: 0, unmatched: 0, unchecked: 0, capped: false } };
  }
  const byKey = new Map();
  for (const run of runs) for (const d of run.decls) {
    if (!byKey.has(d.key)) byKey.set(d.key, { ...d, at: {} });
    const e = byKey.get(d.key);
    e.at[run.width] = d.status;
    if (d.n > e.n) { e.n = d.n; e.sampled = d.sampled; }
  }
  const none = [], unmatched = new Set();
  let tested = 0, unchecked = 0;
  for (const d of byKey.values()) {
    const st = Object.values(d.at);
    if (st.includes('effect')) { tested++; continue; }
    if (st.includes('no-effect')) { tested++; none.push(d); continue; }
    if (st.includes('unmatched')) unmatched.add(`${d.sheet} › ${d.selector}`);
    else unchecked++;
  }
  for (const d of none.slice(0, CSS_EFFECT_LIST)) {
    const ws = Object.keys(d.at).filter((w) => d.at[w] === 'no-effect').map(Number);
    add(ws[0], 'warn', `${d.sheet} › ${d.selector}`, `${d.text} changes nothing on ${d.sampled < d.n ? `${d.sampled} sampled of ${d.n}` : `the ${d.n}`} matched element(s); ${d.undef ? `${d.undef} is not defined there, so the declaration falls back to the inherited or initial value: check the name` : d.dup ? `the same declaration is also in ${d.dup}` : 'another rule or the default already gives this value'}`, ws.slice(1));
  }
  if (none.length > CSS_EFFECT_LIST) add(w0, 'warn', '…', `${none.length - CSS_EFFECT_LIST} more declarations without effect`);
  if (unmatched.size) add(w0, 'manual', 'stylesheets', `${unmatched.size} rule(s) match nothing on this page (first: ${[...unmatched][0]}); check the other pages before deleting them`);
  if (unreadable.length) add(w0, 'manual', 'stylesheets', `not readable from the page (other origin): ${unreadable.slice(0, 8).join(', ')}`);
  const altered = [...new Set(runs.flatMap((r) => r.altered))];
  if (altered.length) add(w0, 'manual', 'stylesheets', `${altered.length} rule(s) could not be restored exactly after the probe (first: ${altered[0]}); results for this run are not reliable`);
  const capped = runs.some((r) => r.capped);
  return { findings, summary: { sheets, skipped, tested, noEffect: none.length, unmatched: unmatched.size, unchecked, capped } };
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------
const ORDER = ['load', 'reflow', 'contrast', 'focus', 'gradient-text', 'animation', 'reduced-motion', 'scroll-reveal', 'layout-shift', 'long-content', 'line-height', 'line-length', 'number-break', 'address-break', 'image-alt', 'image-priority', 'image-upscaled', 'accessible-name', 'nav-current', 'nav-fit', 'target-size', 'viewport-meta', 'style-position', 'css-no-effect', 'console'];
const countBy = (fs_) => ({ error: fs_.filter((f) => f.severity === 'error').length, warn: fs_.filter((f) => f.severity === 'warn').length, manual: fs_.filter((f) => f.severity === 'manual').length });
const summaryLine = (c, n, skipped = 0) => `render-check: ${c.error} error(s), ${c.warn} warning(s), ${c.manual} manual check(s) at ${n} width(s)${skipped ? `, ${skipped} of them not measured` : ''}`;
// shared: findings reported at an earlier width that list this one in alsoAt. measured: the page loaded at this width.
function grouped(findings, widths, notMeasured = []) {
  return widths.map((w) => {
    const fw = findings.filter((f) => f.width === w);
    const shared = findings.filter((f) => f.width !== w && f.alsoAt && f.alsoAt.includes(w)).length;
    return { width: w, shared, measured: !notMeasured.includes(w), checks: ORDER.map((c) => ({ check: c, items: fw.filter((f) => f.check === c) })).filter((g) => g.items.length) };
  });
}
// A width without findings of its own: not measured, nothing new, or clean. Only the last one may read as clean.
const emptyNote = (g) => (!g.measured ? 'not measured' : g.shared ? `no further findings, ${g.shared} listed above also apply` : 'no findings');
const also = (f) => (f.alsoAt && f.alsoAt.length ? ` (also at ${f.alsoAt.join(', ')})` : '');

const cssEffectLines = (c) => [
  `css-effect: ${c.tested} declaration(s) tested in ${c.sheets.length} stylesheet(s): ${c.sheets.join(', ') || 'none'}`,
  `css-effect: left out as framework or core${c.skipped.length ? `: ${c.skipped.join(', ')}` : ': nothing'}`,
  `css-effect: ${c.noEffect} without effect, ${c.unmatched} rule(s) without a match, ${c.unchecked} declaration(s) not judged (states, pseudo-elements, container rules, inactive media, transitions)${c.capped ? `; stopped at ${CSS_EFFECT_CAP} declarations per width` : ''}`,
];
function textReport(meta, findings) {
  const lines = [`render-check ${meta.url}`, `${meta.browser}, level ${meta.level.toUpperCase()}, color scheme ${meta.colorScheme}, reduced motion ${meta.reducedMotion ? 'emulated' : 'off'}`, ''];
  if (meta.finalUrl) lines.splice(1, 0, `redirected to ${meta.finalUrl}`);
  for (const g of grouped(findings, meta.widths, meta.notMeasured)) {
    lines.push(`${g.width} px${g.checks.length ? '' : `  ${emptyNote(g)}`}`);
    for (const c of g.checks) {
      lines.push(`  ${c.check}`);
      for (const f of c.items) lines.push(`    ${f.severity.padEnd(6)} ${f.selector}  ${f.detail}${also(f)}`);
    }
    lines.push('');
  }
  if (meta.cssEffect) lines.push(...cssEffectLines(meta.cssEffect), '');
  if (meta.outDir) lines.push(`report and screenshots: ${meta.outDir}`, '');
  lines.push(summaryLine(countBy(findings), meta.widths.length, new Set(meta.notMeasured).size));
  return lines.join('\n') + '\n';
}

function mdReport(meta, findings) {
  const c = countBy(findings);
  const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const l = [`# Render check: ${meta.url}`, '', `- Date: ${meta.date}`, `- Browser: ${meta.browser}`, `- Widths: ${meta.widths.join(', ')} px`, `- Contrast level: ${meta.level.toUpperCase()}`, `- Color scheme: ${meta.colorScheme} (prefers-color-scheme)`, `- Reduced motion: ${meta.reducedMotion ? 'emulated (prefers-reduced-motion: reduce)' : 'off'}`, `- Result: ${c.error} error(s), ${c.warn} warning(s), ${c.manual} manual check(s)`, '',
    'Automated checks only. Keyboard, screen reader, zoom and text spacing still need a person (`site-accessibility`).', ''];
  if (meta.finalUrl) l.splice(2, 0, `- Redirected to: ${meta.finalUrl}`);
  for (const g of grouped(findings, meta.widths, meta.notMeasured)) {
    // No screenshot exists for a width at which the page did not load.
    l.push(`## ${g.width} px`, '', ...(g.measured ? [`![${g.width} px](${g.width}.png)`, ''] : []));
    if (!g.checks.length) { const note = emptyNote(g); l.push(`${note[0].toUpperCase()}${note.slice(1)}.`, ''); continue; }
    l.push('| Check | Severity | Element | Detail |', '| --- | --- | --- | --- |');
    for (const ch of g.checks) for (const f of ch.items) l.push(`| ${f.check} | ${f.severity} | \`${esc(f.selector)}\` | ${esc(f.detail + also(f))} |`);
    l.push('');
  }
  if (meta.cssEffect) l.push('## CSS effect', '', ...cssEffectLines(meta.cssEffect).map((x) => `- ${x.replace(/^css-effect: /, '')}`), '');
  return l.join('\n');
}

// ---------------------------------------------------------------------------
async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (typeof WebSocket === 'undefined') {
    process.stderr.write(`render-check: needs Node 22 or newer (global WebSocket); this is Node ${process.versions.node}\n`);
    process.exit(2);
  }
  const bin = findChrome(args.chrome);
  if (!bin) {
    process.stderr.write(`render-check: Chrome not found${args.chrome ? ` at ${args.chrome}` : ''}. Install Google Chrome or Chromium, or pass --chrome <path> (or set CHROME_PATH).\n`);
    process.exit(2);
  }
  // Style position: the brand profile of the data folder first, then the direction file on top, axis by axis.
  if (args.direction) {
    try {
      const data = findDataFolder(process.cwd());
      const brand = data && fs.existsSync(path.join(data, 'brand.md')) ? readStyle(path.join(data, 'brand.md')) : {};
      const own = readStyle(args.direction);
      args.directionOpen = !directionConfirmed(args.direction);
      args.style = { ...brand, ...own };
      if (!Object.keys(args.style).length) {
        args.style = null;
        process.stderr.write(`render-check: no style position in ${args.direction} or the brand profile; style-position skipped\n`);
      }
    } catch (e) { usage(`direction ${args.direction}: ${e.message}`); }
    // Density and type contrast are judged at the tested width closest to 1280 px, from 1024 px up.
    const wide = args.widths.filter((w) => w >= 1024);
    args.styleWidth = wide.length ? wide.reduce((a, b) => (Math.abs(b - 1280) < Math.abs(a - 1280) ? b : a)) : null;
  }
  // --out names the folder and the run writes into it, also over an older report. The default folder is a new one.
  let outDir = null;
  if (args.out) { outDir = path.resolve(args.out); fs.mkdirSync(outDir, { recursive: true }); }
  else if (args.out === undefined) {
    const data = findDataFolder(process.cwd());
    if (data) {
      outDir = freshFolder(path.join(data, 'reports', `${today()}-${slugFor(args.url)}-render`));
      ownFolder = outDir;
    }
  }

  let chrome;
  try { chrome = await launchChrome(bin); } catch (e) { if (stopping) return; process.stderr.write(`render-check: ${e.message}\n`); process.exit(2); }
  const meta = { url: printable(args.url), browser: chrome.info.Browser || 'Chrome', level: args.level, colorScheme: args.colorScheme, reducedMotion: args.reducedMotion, widths: args.widths, date: today(), outDir };
  let cdp;
  const all = [];
  if (args.cssEffect) args.cssEffectRuns = [];
  args.notMeasured = []; // widths at which the page did not load
  try {
    cdp = await connect(chrome.info.webSocketDebuggerUrl);
    const seen = new Map();
    // Layout shift: one slow load at the tested widths closest to a phone and to a desktop.
    const near = (x) => args.widths.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));
    const shiftWidths = args.layoutShift ? [near(390), near(1440)] : [];
    for (const [i, w] of args.widths.entries()) {
      const fw = await checkWidth(cdp, args.url, w, args, outDir);
      const blocked = fw.length === 1 && fw[0].check === 'load' && fw[0].severity === 'error';
      if (shiftWidths.includes(w) && !blocked) fw.push(...await checkLayoutShift(cdp, args.url, w, args.timeout, args.colorScheme));
      for (const f of fw) {
        // The same finding at several widths is reported once, at the first width, with alsoAt.
        // Sizes change with fluid type, so they don't make it a new finding.
        const same = /^(?:target-size|layout-shift)$/.test(f.check) || (f.check === 'scroll-reveal' && f.severity === 'warn') ? '' : f.check === 'contrast' ? f.detail.replace(/\b\d+(?:\.\d+)?px\b/g, 'px') : f.detail;
        const key = `${f.check}|${f.severity}|${f.selector}|${same}`;
        const first = seen.get(key);
        if (first) { if (first.width !== w && !first.alsoAt.includes(w)) first.alsoAt.push(w); continue; }
        f.alsoAt = [];
        seen.set(key, f);
        all.push(f);
      }
      // No answer: the widths that were not tried are listed with the finding that says so, or they would read as clean.
      if (args.noAnswer) { fw[0].alsoAt = args.widths.slice(i + 1); args.notMeasured.push(...fw[0].alsoAt); break; }
    }
  } catch (e) {
    // After a signal or an error that nothing caught, the lost connection is no news.
    if (stopping) return;
    stopping = true;
    process.stderr.write(`render-check: ${e.message}\n`);
    try { cdp && cdp.close(); } catch {}
    await chrome.cleanup();
    process.exit(2);
  }
  try { cdp.close(); } catch {}
  await chrome.cleanup();
  if (stopping) return;
  if (args.finalUrl) args.finalUrl = printable(args.finalUrl);
  meta.finalUrl = args.finalUrl;
  meta.notMeasured = args.notMeasured;

  if (args.directionOpen) {
    all.unshift({ width: args.widths[0], check: 'style-position', severity: 'warn', selector: 'direction', detail: 'the direction is not confirmed (confirmed_by is empty); until the user confirms it, only the rough drafts of variants are styled from it', alsoAt: [] });
  }
  if (args.style && args.styleWidth === null && (args.style.density || args.style.type_contrast)) {
    all.push({ width: args.widths[0], check: 'style-position', severity: 'manual', selector: 'widths', detail: 'density and type contrast are measured at 1024 px or wider; add such a width', alsoAt: [] });
  }
  const cssEffect = args.cssEffect ? cssEffectFindings(args.cssEffectRuns, args.cssEffect) : null;
  if (cssEffect) { all.push(...cssEffect.findings); meta.cssEffect = cssEffect.summary; }
  const counts = countBy(all);
  const cut = withoutLogin(args.url);
  if (outDir) fs.writeFileSync(path.join(outDir, 'report.md'), cut(mdReport(meta, all)));
  let report;
  if (args.format === 'json') {
    report = JSON.stringify({ tool: 'render-check', version: VERSION, url: meta.url, finalUrl: args.finalUrl, browser: meta.browser, level: args.level, colorScheme: args.colorScheme, reducedMotion: args.reducedMotion, widths: args.widths, outDir, style: args.style || undefined, summary: counts, cssEffect: cssEffect ? cssEffect.summary : undefined, findings: all }, null, 2) + '\n';
  } else report = textReport(meta, all);
  report = cut(report);
  // The exit waits for the write: to a pipe it is asynchronous, and process.exit() right after it cuts a long report off
  // at the size of the pipe buffer (64 KiB). A reader that closed the pipe early (| head -1) ends the run quietly: the
  // write then fails with EPIPE, on macOS at times with ENOTCONN or ECONNRESET (the pipe is a socket there).
  process.exitCode = counts.error ? 1 : 0;
  process.stdout.on('error', () => {}); // reported by the callback
  process.stdout.write(report, (e) => {
    if (e && !['EPIPE', 'ENOTCONN', 'ECONNRESET'].includes(e.code)) { process.exitCode = 2; process.stderr.write(`render-check: the report could not be written: ${e.message}\n`); }
    process.exit();
  });
}

// Whatever was not handled further up is an operational error: one line and exit 2, not a stack trace with exit 1,
// the code for findings.
async function fatal(e) {
  if (stopping) return;
  stopping = true;
  process.stderr.write(`render-check: ${String((e && e.message) || e).split('\n')[0]}\n`);
  await endChrome().catch(() => {});
  process.exit(2);
}
process.on('uncaughtException', fatal);
process.exitCode = 2; // until the report is out: a run that ends before it is never a success
main().catch(fatal);
