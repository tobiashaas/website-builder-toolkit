#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Tobias Haas
//
// Test runner for contrast.mjs: runs the CLI on known pairs and brand fixtures,
// checks ratios, pass/fail, suggestions and exit codes.
// Usage: node scripts/test/run.mjs

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, '..', 'contrast.mjs');
const fx = (p) => path.join(here, 'fixtures', p);

function run(args, cwd = here) {
  const r = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
  let json = null;
  if (args.includes('--format') && r.stdout) json = JSON.parse(r.stdout);
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, json };
}
const pair = (fg, bg, ...extra) => run([fg, ...(bg ? [bg] : []), ...extra, '--format', 'json']);
const near = (a, b, tol = 0.005) => Math.abs(a - b) <= tol;

let failed = 0;
let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`ok    ${name}`); }
  catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

// ---------------- known pairs ----------------
const known = [
  ['#000', '#fff', 21, 0],
  ['#000000', '#ffffff', 21, 0],
  ['#777', '#fff', 4.48, 1],         // the classic near miss
  ['#767676', '#fff', 4.54, 0],      // lightest grey that passes AA on white
  ['#292929', '#ffffff', 14.55, 0],
  ['#ffffff', '#292929', 14.55, 0],  // order does not matter for the ratio
  ['#fff', '#fff', 1, 1],
  ['#f00', '#fff', 4.0, 1],
  ['#0000ff', '#ffffff', 8.59, 0],
];
for (const [fg, bg, want, status] of known) {
  test(`${fg} on ${bg} = ${want}:1`, () => {
    const r = pair(fg, bg);
    const res = r.json.results[0];
    assert(near(res.ratio, want), `ratio ${res.ratio}`);
    assert(r.status === status, `exit ${r.status}, want ${status}`);
  });
}

test('#777 on #fff: AA large and UI pass, AA normal fails, display not rounded up', () => {
  const res = pair('#777', '#fff').json.results[0];
  assert(res.checks.aaLarge && res.checks.ui && !res.checks.aaNormal && !res.checks.aaaNormal, JSON.stringify(res.checks));
  assert(res.ratioText === '4.48', res.ratioText);
});

test('a ratio just under 4.5 is never printed as 4.50', () => {
  // #767776 on #fff is about 4.496:1: rounding to 2 decimals would read as a pass.
  const res = pair('#767776', '#fff').json.results[0];
  assert(!res.checks.aaNormal, `raw ${res.ratio} should fail`);
  assert(res.ratioText !== '4.50' && parseFloat(res.ratioText) < 4.5, res.ratioText);
});

// ---------------- color syntax ----------------
const same = [
  ['#292929', '#292929ff'],
  ['#abc', '#aabbcc'],
  ['#abcf', '#aabbcc'],
  ['rgb(41, 41, 41)', '#292929'],
  ['rgb(41 41 41)', '#292929'],
  ['rgba(41,41,41,1)', '#292929'],
  ['rgb(100% 0% 0%)', '#ff0000'],
  ['hsl(0, 100%, 50%)', '#ff0000'],
  ['hsl(120deg 100% 25%)', 'rgb(0 127.5 0)'],
  ['hsl(0.5turn 100% 50%)', '#00ffff'],
  ['hsla(240, 100%, 50%, 1)', '#0000ff'],
  ['white', '#ffffff'],
  // Reference values read from a Chrome 159 sRGB canvas.
  ['oklch(0.5 0.1 250)', 'rgb(50 102 154)'],
  ['oklch(70% 0.3 150)', 'rgb(0 203 0)'],
  ['oklch(0.4 40% 0.5turn)', 'oklch(0.4 0.16 180deg)'],
  ['oklch(0.9 none none)', 'rgb(222 222 222)'],
];
for (const [a, b] of same) {
  test(`parse ${a}`, () => {
    const ra = pair(a, '#fff').json.results[0].ratio;
    const rb = pair(b, '#fff').json.results[0].ratio;
    assert(near(ra, rb, 0.02), `${ra} vs ${rb}`);
  });
}

test('oklch() with alpha is composited', () => assert(pair('oklch(0.6 0.25 30 / 50%)', '#fff').json.results[0].composited, 'not composited'));

// ---------------- alpha compositing ----------------
test('rgba(0,0,0,.5) over #fff composites to mid grey (~3.95-4.0:1)', () => {
  const res = pair('rgba(0,0,0,.5)', '#fff').json.results[0];
  assert(res.composited && res.fgHex === '#808080', res.fgHex);
  assert(res.ratio > 3.9 && res.ratio < 4.0, `${res.ratio}`);
});
test('#00000080 equals rgb(0 0 0 / 50%) within 8-bit alpha precision', () => {
  const a = pair('#00000080', '#fff').json.results[0].ratio;
  const b = pair('rgb(0 0 0 / 50%)', '#fff').json.results[0].ratio;
  assert(near(a, b, 0.03), `${a} vs ${b}`);
});
test('single color uses --bg as background', () => {
  const res = pair('rgba(255,255,255,.9)', null, '--bg', '#000').json.results[0];
  assert(res.bgHex === '#000000' && res.fgHex === '#e6e6e6', `${res.fgHex} on ${res.bgHex}`);
});
test('translucent background is composited over --bg first', () => {
  const res = pair('#000', 'rgba(255,255,255,.5)', '--bg', '#000').json.results[0];
  assert(res.bgHex === '#808080', res.bgHex);
});

// ---------------- kind and level ----------------
test('--kind ui: red on white passes 3:1', () => {
  const r = pair('#f00', '#fff', '--kind', 'ui');
  assert(r.status === 0 && r.json.results[0].required.min === 3, `exit ${r.status}`);
});
test('--kind large --level aaa: #767676 on #fff passes 4.5:1', () => {
  const r = pair('#767676', '#fff', '--kind', 'large', '--level', 'aaa');
  assert(r.status === 0 && r.json.results[0].required.check === 'aaaLarge', `exit ${r.status}`);
});
test('--level aaa: #767676 on #fff fails 7:1', () => {
  assert(pair('#767676', '#fff', '--level', 'aaa').status === 1, 'should fail');
});

// ---------------- suggestions ----------------
test('--suggest #777 on #fff proposes a darker passing shade', () => {
  const res = pair('#777', '#fff', '--suggest').json.results[0];
  const d = res.suggestions.aa.darker;
  assert(d && d.ratio >= 4.5, JSON.stringify(res.suggestions));
  const check = pair(d.hex, '#fff').json.results[0];
  assert(check.ratio >= 4.5, `suggested ${d.hex} re-checks at ${check.ratio}`);
  assert(!res.suggestions.aa.lighter, 'nothing lighter can pass on white');
});
test('--suggest --level aaa adds an AAA shade that keeps the hue', () => {
  const res = pair('#1e7a4a', '#ffffff', '--suggest', '--level', 'aaa').json.results[0];
  const s = res.suggestions.aaa.darker;
  assert(s && s.ratio >= 7, JSON.stringify(res.suggestions));
  const hex = s.hex.slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  assert(g > r && g > b, `hue drifted: ${s.hex}`);
});
test('--suggest on a dark surface proposes a lighter shade', () => {
  const res = pair('#555555', '#1a1a1a', '--suggest').json.results[0];
  assert(res.suggestions.aa.lighter && res.suggestions.aa.lighter.ratio >= 4.5, JSON.stringify(res.suggestions));
});
test('passing pairs carry no suggestions', () => {
  assert(!pair('#000', '#fff', '--suggest').json.results[0].suggestions, 'unexpected suggestions');
});

// ---------------- mid-lightness fills ----------------
test('dark text on a mid-lightness fill passes with a note and a darker fill', () => {
  const r = run(['#111111', '#4575f3', '--format', 'json']);
  const x = JSON.parse(r.stdout).results[0];
  assert(r.status === 0 && x.pass && x.midFill && x.midFill.ratio >= 4.5, r.stdout);
});
test('no note on light fills, for white text and for UI colors', () => {
  for (const a of [['#111111', '#ffd400'], ['#ffffff', '#1d4ed8'], ['#111111', '#4575f3', '--kind', 'ui']]) assert(!/note:/.test(run(a).stdout), a.join(' '));
});

// ---------------- brand matrix ----------------
test('brand fixture: text and accent roles on surfaces, 4 of 8 fail', () => {
  const r = run(['--brand', fx('brand.md'), '--format', 'json']);
  assert(r.status === 1, `exit ${r.status}`);
  assert(r.json.mode === 'roles' && r.json.summary.checked === 8 && r.json.summary.failed === 4, JSON.stringify(r.json.summary));
  const fails = r.json.results.filter((x) => !x.pass).map((x) => `${x.fg}/${x.bg}`).sort();
  assert(fails.join() === ['Mint/Sand', 'Mint/White', 'Muted/Sand', 'Muted/White'].join(), fails.join());
  const tanne = r.json.results.find((x) => x.fg === 'Tanne' && x.bg === 'Sand');
  assert(tanne.kind === 'ui' && tanne.required.min === 3, JSON.stringify(tanne.required));
});
test('brand fixture with --suggest suggests for every failing pair', () => {
  const r = run(['--brand', fx('brand.md'), '--suggest', '--format', 'json']);
  assert(r.json.results.filter((x) => !x.pass).every((x) => x.suggestions?.aa), 'missing suggestion');
});
test('brand contrast: aaa sets the default level; --level aa overrides it', () => {
  const r = run(['--brand', fx('brand-aaa.md'), '--format', 'json']);
  assert(r.json.level === 'aaa' && r.json.results[0].required.min === 7 && r.status === 0, JSON.stringify(r.json.results[0].required));
  const o = run(['--brand', fx('brand-aaa.md'), '--level', 'aa', '--format', 'json']);
  assert(o.json.level === 'aa', o.json.level);
});
test('brand without roles falls back to all pairs', () => {
  const r = run(['--brand', fx('brand-noroles.md'), '--format', 'json']);
  assert(r.json.mode === 'all-pairs' && r.json.summary.checked === 3 && r.json.summary.failed === 1, JSON.stringify(r.json.summary));
  assert(r.status === 1, `exit ${r.status}`);
});
test('auto-detects website-builder/brand.md in a parent folder', () => {
  const r = run(['--format', 'json'], fx('project/sub'));
  assert(r.status === 0 && /project[\\/]website-builder[\\/]brand\.md$/.test(r.json.brand), r.stderr || r.json.brand);
});
test('setup.md with brand: none disables auto-detection', () => {
  const r = run([], fx('none'));
  assert(r.status === 2 && /no website-builder\/brand\.md/.test(r.stderr), r.stderr);
});
test('text matrix output names pairs and summary', () => {
  const r = run(['--brand', fx('brand.md')]);
  assert(/FAIL\s+Muted on Sand/.test(r.stdout) && /4 of 8 pair\(s\) fail AA/.test(r.stdout), r.stdout);
});

// ---------------- roles the script does not know, hex without "#" ----------------
test('roles with underscores and plurals are checked; unknown roles are listed as not checked', () => {
  const r = run(['--brand', fx('brand-roles.md'), '--format', 'json']);
  const pairs = r.json.results.map((x) => `${x.fg}/${x.bg}`);
  for (const want of ['Caption/Paper', 'Headline/Wall', 'Ink/Wall', 'Signal/Paper']) assert(pairs.includes(want), `${want} not checked: ${pairs.join(' ')}`);
  assert(r.json.results.find((x) => x.fg === 'Signal').kind === 'ui', 'Signal (role buttons) is not a UI pair');
  assert(r.json.skipped.map((c) => c.name).join() === 'Muted,Card' && r.json.summary.skipped === 2, JSON.stringify(r.json.skipped));
  assert(r.status === 1 && !r.json.results.find((x) => x.fg === 'Caption' && x.bg === 'Paper').pass, 'Caption on Paper (2.32:1) must fail');
  assert(/2 color\(s\) not checked/.test(r.stderr) && /Muted, Card/.test(r.stderr), r.stderr);
});
test('text output names the colors that were not checked', () => {
  const r = run(['--brand', fx('brand-roles.md')]);
  assert(/not checked  Muted \(#999999, role "muted"\)/.test(r.stdout) && /not checked  Card \(#F5F5F5, no role\)/.test(r.stdout), r.stdout);
  assert(/pair\(s\) fail AA; 2 color\(s\) not checked/.test(r.stdout), r.stdout);
});
test('a profile where every role is known lists nothing as not checked', () => {
  const r = run(['--brand', fx('brand.md'), '--format', 'json']);
  assert(r.json.skipped.length === 0 && r.json.summary.skipped === 0 && r.stderr === '', `${JSON.stringify(r.json.skipped)} ${r.stderr}`);
  assert(!/not checked/.test(run(['--brand', fx('brand.md')]).stdout), 'text output mentions "not checked"');
});
test('hex without quotes and without "#": leading zeros survive', () => {
  const r = run(['--brand', fx('brand-hex.md'), '--format', 'json']);
  const got = r.json.results.map((x) => `${x.fg} ${x.fgHex}`).join(', ');
  assert(got === 'Nacht #001122, Schwarz #000000, Kohle #112233', got);
  assert(r.status === 0, `exit ${r.status}`);
});

// ---------------- output larger than the pipe buffer ----------------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'contrast-'));
const big = path.join(tmp, 'brand.md');
{
  const grey = (n) => `#${n.toString(16).padStart(2, '0').repeat(3)}`;
  const colors = [];
  for (let i = 0; i < 20; i++) colors.push(`  - { name: Text ${i + 1}, hex: "${grey(i * 4)}", role: text }`);
  for (let i = 0; i < 14; i++) colors.push(`  - { name: Surface ${i + 1}, hex: "${grey(255 - i * 4)}", role: surface }`);
  fs.writeFileSync(big, `---\nname: Large palette\ncolors:\n${colors.join('\n')}\n---\n`);
}
test('a matrix larger than the pipe buffer arrives whole', () => {
  const r = spawnSync(process.execPath, [cli, '--brand', big, '--format', 'json'], { encoding: 'utf8' });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch {}
  assert(json?.results.length === 280, `JSON cut or broken at ${r.stdout.length} bytes, exit ${r.status}`);
  assert(r.stdout.length > 100000, `only ${r.stdout.length} bytes: the test needs more than the pipe buffer`);
  assert(r.status === 0, `exit ${r.status}`);
});
// Reads the first chunk, then closes the pipe, as `| head -1` does.
const head = await new Promise((resolve) => {
  const p = spawn(process.execPath, [cli, '--brand', big, '--format', 'json']);
  let stderr = '';
  p.stderr.on('data', (d) => { stderr += d; });
  p.stdout.once('data', () => p.stdout.destroy());
  p.on('close', (status) => resolve({ status, stderr }));
});
test('a reader that closes the pipe early: exit code of the run, no stack trace', () => {
  assert(head.status === 0 && head.stderr === '', `exit ${head.status}\n${head.stderr}`);
});

// ---------------- the profile is read as written, or not at all ----------------
const profile = (name, yaml) => { const f = path.join(tmp, name); fs.writeFileSync(f, `---\nname: Testwerk GmbH\n${yaml}---\n\n# Brand profile\n`); return f; };
test('a color written over two lines is read, and the level after it holds', () => {
  const r = run(['--brand', profile('two-lines.md', 'colors:\n  - { name: Tinte, hex: "#1A1A1A", role: text }   # body\n  - { name: Papier, hex: "#FAF8F5", role: surface }\n  - { name: Nebel, hex: "#C9C9C9",\n      role: text }\ncontrast: aaa\n'), '--format', 'json']);
  const got = r.json.results.map((x) => `${x.fg} on ${x.bg} ${x.pass ? 'pass' : 'FAIL'}`).join(', ');
  assert(got === 'Tinte on Papier pass, Nebel on Papier FAIL', got);
  assert(r.json.level === 'aaa' && r.status === 1, `level ${r.json.level}, exit ${r.status}`);
});
test('a color list in brackets over several lines is read in full', () => {
  const r = run(['--brand', profile('brackets.md', 'colors: [\n  { name: Tinte, hex: "#1A1A1A", role: text },\n  { name: Papier, hex: "#FAF8F5", role: surface },   # light\n  { name: Tanne, hex: #1E4D3A, role: accent },\n]\n'), '--format', 'json']);
  assert(r.json.results.length === 2 && r.json.skipped.length === 0 && r.status === 0, `${r.json.results.length} pair(s), exit ${r.status}`);
});
test('a line that cannot be placed: exit 2 with file and line, nothing is checked', () => {
  const r = run(['--brand', profile('continued.md', 'colors:\n  - { name: Tinte, hex: "#1A1A1A", role: text }\n  - { name: Papier, hex: "#FAF8F5", role: surface }\noffer: Wir bauen Küchen\n  nach Maß.\ncontrast: aaa\n')]);
  assert(r.status === 2 && r.stdout === '' && /continued\.md: line 7: cannot place "nach Maß\."/.test(r.stderr), `exit ${r.status}\n${r.stdout}${r.stderr}`);
});
test('contrast: a value that is no level is an error, not AA', () => {
  const r = run(['--brand', profile('level.md', 'colors:\n  - { name: Tinte, hex: "#1A1A1A", role: text }\n  - { name: Papier, hex: "#FAF8F5", role: surface }\ncontrast: aa+\n')]);
  assert(r.status === 2 && /level\.md: contrast: "aa\+" is not one of aa, aaa/.test(r.stderr), `exit ${r.status}\n${r.stderr}`);
});
test('colors written on their own are checked; colors as a map are an error', () => {
  const r = run(['--brand', profile('plain.md', 'colors:\n  - "#1A1A1A"\n  - "#FAF8F5"\n'), '--format', 'json']);
  assert(r.json.mode === 'all-pairs' && r.json.results.length === 1 && r.status === 0, `${r.json.mode}, ${r.json.results.length} pair(s), exit ${r.status}`);
  const m = run(['--brand', profile('map.md', 'colors:\n  tinte: "#1A1A1A"\n  papier: "#FAF8F5"\n')]);
  assert(m.status === 2 && /map\.md: colors: expected a list/.test(m.stderr), `exit ${m.status}\n${m.stderr}`);
});
// contrast.mjs and slop-lint.mjs read the same profile: the parser is a copy and has to stay one.
test('the profile parser is the same as in slop-lint.mjs', () => {
  const other = path.join(here, '..', '..', '..', 'site-audit', 'scripts', 'slop-lint.mjs');
  if (!fs.existsSync(other)) return console.log('      skipped: site-audit is not installed next to this skill');
  const parser = (file) => { const s = fs.readFileSync(file, 'utf8'); const a = s.indexOf('function stripYamlComment('); return s.slice(a, s.indexOf('\n}\n', s.indexOf('function parseYaml(')) + 3); };
  const [mine, theirs] = [parser(cli), parser(other)];
  assert(mine.length > 2000 && mine === theirs, 'the two copies differ: copy the block from stripYamlComment to the end of parseYaml from one file to the other');
});
fs.rmSync(tmp, { recursive: true, force: true });

// ---------------- usage errors ----------------
for (const args of [['#zzz', '#fff'], ['#000', '#fff', '--level', 'a'], ['#000', '--kind', 'huge'], ['--nope'], ['#000', '#fff', '#111']]) {
  test(`usage error: ${args.join(' ')}`, () => {
    assert(run(args).status === 2, 'want exit 2');
  });
}

// ---------------- the checklist of the skill ----------------
// SKILL.md promises every criterion of WCAG 2.2 at level A and AA. The list is the one of the
// Recommendation of 12 December 2024 (31 at A, 24 at AA); 4.1.1 is obsolete and no criterion.
test('checklist.md names all 55 criteria of WCAG 2.2 level A and AA', () => {
  const wanted = ('1.1.1 1.2.1 1.2.2 1.2.3 1.2.4 1.2.5 1.3.1 1.3.2 1.3.3 1.3.4 1.3.5 1.4.1 1.4.2 1.4.3 1.4.4 1.4.5 1.4.10 1.4.11 1.4.12 1.4.13 '
    + '2.1.1 2.1.2 2.1.4 2.2.1 2.2.2 2.3.1 2.4.1 2.4.2 2.4.3 2.4.4 2.4.5 2.4.6 2.4.7 2.4.11 2.5.1 2.5.2 2.5.3 2.5.4 2.5.7 2.5.8 '
    + '3.1.1 3.1.2 3.2.1 3.2.2 3.2.3 3.2.4 3.2.6 3.3.1 3.3.2 3.3.3 3.3.4 3.3.7 3.3.8 4.1.2 4.1.3').split(' ');
  const text = fs.readFileSync(path.join(here, '..', '..', 'checklist.md'), 'utf8');
  const items = text.split('\n').filter((l) => l.startsWith('- [ ] '));
  const named = new Set(items.flatMap((l) => l.match(/(?<![\d.])\d\.\d\.\d+(?![\d.])/g) || []));
  const missing = wanted.filter((n) => !named.has(n));
  assert(wanted.length === 55 && missing.length === 0, `not in any item of the checklist: ${missing.join(', ')}`);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
