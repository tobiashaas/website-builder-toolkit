#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Tobias Haas
//
// Test runner for slop-lint: runs the CLI on fixtures and checks rule ids, counts and exit codes.
// Usage: node scripts/test/run.mjs

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const lint = path.join(here, '..', 'slop-lint.mjs');
const fx = (p) => path.join(here, 'fixtures', p);
const brand = fx('brand.md');

// partial: the run may end with exit 2 after it linted what it could read; its result is still returned.
function run(args, cwd = here, partial = false) {
  const r = spawnSync(process.execPath, [lint, ...args, '--format', 'json'], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 60000 });
  if ((r.status === 2 && !partial) || !r.stdout) throw new Error(`CLI failed (${r.status}): ${String(r.stderr || r.error || '').slice(0, 2000)}`);
  return { ...JSON.parse(r.stdout), status: r.status, stderr: r.stderr };
}
// Text output: the line that says a brand profile was parsed is not part of the JSON.
const text = (args) => spawnSync(process.execPath, [lint, ...args], { cwd: here, encoding: 'utf8' }).stdout;
const places = (r) => r.findings.map((x) => `${x.line}:${x.column} ${x.rule}`).join(', ');
const unique = (r) => new Set(r.findings.map((x) => `${x.file}:${x.line}:${x.column} ${x.rule}`)).size === r.findings.length;

// Trees that cannot be kept as fixtures (folders that start with a dot, links, missing read permission, a large file)
// are built in a temp folder and removed when the runner ends.
const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'slop-lint-test-'));
const TELL = '.a { transition: all 1s; }\n';
const put = (rel, content = TELL) => { const p = path.join(tmp, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, content); return p; };
for (const d of ['src', '.agents/skills/site-audit', '.claude/skills/site-audit', '.output/public', '_site', 'out', 'storybook-static']) put(`walk/${d}/a.css`);
put('links/site/a.css');
let links = true;
try {
  for (const name of ['loop1', 'loop2']) fs.symlinkSync('.', path.join(tmp, 'links/site', name), 'dir');
  fs.symlinkSync('site', path.join(tmp, 'links/current'), 'dir');
  fs.symlinkSync('a.css', path.join(tmp, 'links/site/b.css'), 'file');
  // Not named in the note: a link that points nowhere, one to a file type that is not checked, one in a skipped folder.
  fs.symlinkSync('gone.css', path.join(tmp, 'links/site/dead.css'), 'file');
  fs.symlinkSync('a.css', path.join(tmp, 'links/site/picture.png'), 'file');
  fs.symlinkSync('site', path.join(tmp, 'links/.cache'), 'dir');
} catch { links = false; }
put('locked/src/a.css'); put('locked/closed/a.css'); put('unreadable/a.css'); put('unreadable/b.css');
let closed = false;
try {
  fs.chmodSync(path.join(tmp, 'locked/closed'), 0); fs.chmodSync(path.join(tmp, 'unreadable/a.css'), 0);
  try { fs.readdirSync(path.join(tmp, 'locked/closed')); } catch { closed = true; }
} catch { /* no permission bits here */ }
// 40,000 times a "<" that no ">" follows, on one line: took 14 s when every one of them was scanned to the end of the block.
const stray = put('slow/stray.html', `<p>${'a < b '.repeat(40000)}</p>\n`);
const many = put('pipe/many.css', Array.from({ length: 6000 }, (_, i) => `.a${i} { transition: all 1s; }\n`).join(''));
process.on('exit', () => {
  for (const p of ['locked/closed', 'unreadable/a.css']) try { fs.chmodSync(path.join(tmp, p), 0o700); } catch { /* gone already */ }
  fs.rmSync(tmp, { recursive: true, force: true });
});
// A reader that stops after the first chunk (as "| head -1" does): resolves with the exit code and what came on stderr.
const leaveEarly = (args) => new Promise((done) => {
  const child = spawn(process.execPath, [lint, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '';
  child.stderr.on('data', (d) => { err += d; });
  child.stdout.once('data', () => child.stdout.destroy());
  child.on('close', (code) => done({ code, err }));
});

const cases = [
  { name: 'html tells', args: [fx('tells/landing.html')], status: 1,
    expect: ['a11y/zoom-disabled', 'a11y/img-alt', 'a11y/outline-none', 'a11y/vague-link-text', 'design/gradient-text',
      'design/ai-gradient', 'design/glow-shadow', 'design/hover-scale', 'design/infinite-animation', 'design/heavy-weight',
      'design/uppercase-tracking', 'design/decorative-dashed-border', 'css/transition-all', 'copy/hype-word',
      'copy/soft-hype-word', 'copy/emoji-in-ui', 'copy/sparkle-emoji', 'copy/exclamation', 'copy/greeting-headline',
      'copy/placeholder-content', 'copy/unsourced-social-proof', 'copy/change-without-reference', 'copy/button-period'],
    count: { 'a11y/img-alt': 1 } },
  { name: 'css tells', args: [fx('tells/components.css')],
    expect: ['design/ai-gradient', 'design/glow-shadow', 'css/transition-all', 'design/negative-tracking-small',
      'css/animate-layout', 'css/important-overuse', 'css/px-sprawl', 'perf/google-fonts'],
    absent: ['design/infinite-animation'] },
  { name: 'jsx/tailwind tells, no adapter', args: [fx('tells/app.jsx')],
    expect: ['design/gradient-text', 'design/ai-gradient', 'design/hover-scale', 'css/transition-all', 'design/glow-shadow',
      'design/infinite-animation', 'design/heavy-weight', 'design/uppercase-tracking', 'css/arbitrary-px', 'a11y/outline-none',
      'copy/hype-word', 'copy/exclamation'],
    absent: ['tailwind/shadow-2xl'], count: { 'design/infinite-animation': 1 } },
  { name: 'jsx with --adapter tailwind', args: [fx('tells/app.jsx'), '--adapter', 'tailwind'],
    expect: ['tailwind/purple-gradient', 'tailwind/rounded-overuse', 'tailwind/shadow-2xl', 'tailwind/arbitrary-value', 'tailwind/uppercase-tracking'],
    absent: ['css/arbitrary-px', 'design/uppercase-tracking', 'design/ai-gradient'] },
  { name: 'markdown tells', args: [fx('tells/readme.md')],
    expect: ['copy/emoji-in-ui', 'copy/hype-word', 'copy/ai-phrase', 'copy/unsourced-social-proof', 'copy/placeholder-content',
      'a11y/vague-link-text', 'a11y/img-alt'],
    absent: ['css/transition-all'], count: { 'a11y/vague-link-text': 2 } },
  { name: 'markdown fenced code with --md-code', args: [fx('tells/readme.md'), '--md-code'], expect: ['css/transition-all'] },
  { name: 'json copy', args: [fx('tells/strings.json')], expect: ['copy/hype-word', 'copy/exclamation', 'copy/button-period'],
    count: { 'copy/hype-word': 1, 'copy/soft-hype-word': 1 } },
  { name: 'german copy without brand (auto lang)', args: [fx('tells/angebot-de.md')],
    expect: ['copy/ai-phrase', 'copy/hype-word', 'copy/soft-hype-word', 'copy/unsourced-social-proof', 'copy/de-straight-quotes',
      'copy/placeholder-content', 'copy/greeting-headline', 'a11y/vague-link-text'],
    absent: ['brand/address-du', 'brand/gendering'], count: { 'copy/ai-phrase': 2 } },
  { name: 'english copy with --lang en: a straight apostrophe in a word, not in an attribute, a curly one or quotes around a phrase', args: [fx('tells/quotes-en.html'), '--lang', 'en'],
    expect: ['copy/en-straight-apostrophe'], count: { 'copy/en-straight-apostrophe': 2 } },
  { name: 'english copy without --lang: docs keep their straight apostrophes', args: [fx('tells/quotes-en.html')], absent: ['copy/en-straight-apostrophe'] },
  { name: 'german copy with brand', args: [fx('tells/angebot-de.md'), '--brand', brand, '--lang', 'de'],
    expect: ['brand/address-du', 'brand/gendering', 'brand/banned-word', 'brand/banned-phrase', 'brand/claim-never'],
    count: { 'brand/gendering': 2 } },
  { name: '--lang en disables German rules', args: [fx('tells/angebot-de.md'), '--brand', brand, '--lang', 'en'],
    absent: ['copy/de-straight-quotes', 'brand/address-du'], expect: ['brand/gendering', 'brand/banned-word'] },
  { name: 'brand css: palette, fonts, motion none', args: [fx('tells/brand.css'), '--brand', brand],
    expect: ['brand/off-palette-color', 'brand/off-brand-font', 'brand/motion-none'],
    // Comic Sans and the Lobster face (a web font); the local() face is a fallback for Inter, not another typeface.
    count: { 'brand/off-palette-color': 1, 'brand/off-brand-font': 2 } },
  { name: 'acss adapter', args: [fx('tells/acss.css'), '--adapter', 'acss'],
    expect: ['acss/raw-px', 'acss/hardcoded-hex', 'acss/bg-var-in-class', 'acss/max-width-media'],
    count: { 'acss/raw-px': 1, 'acss/hardcoded-hex': 1 } },
  { name: 'acss rules off without adapter', args: [fx('tells/acss.css')], absent: ['acss/raw-px', 'acss/hardcoded-hex'] },
  { name: 'inline disable comments', args: [fx('tells/ignored.css')],
    count: { 'css/transition-all': 1 }, absent: ['design/heavy-weight', 'design/glow-shadow'] },
  { name: 'config file: overrides, ignore globs, thresholds', args: ['.'], cwd: fx('config'), status: 1,
    expect: ['css/transition-all', 'css/px-sprawl'], absent: ['design/heavy-weight'],
    check: (r) => r.findings.every((x) => !x.file.startsWith('skip/')) && r.findings.find((x) => x.rule === 'css/transition-all').severity === 'error' },
  { name: '--fail-on warn', args: [fx('tells/components.css'), '--fail-on', 'warn'], status: 1 },
  { name: 'button period: only real buttons, never headings or wrappers', args: [fx('tells/buttons.html'), '--lang', 'de'], count: { 'copy/button-period': 3 } },
  { name: 'platform rules: fluid type range, lazy + high priority', args: [fx('tells/platform.html')], status: 1,
    expect: ['css/fluid-type-range', 'perf/lazy-high-priority', 'perf/google-fonts'],
    count: { 'css/fluid-type-range': 2, 'perf/lazy-high-priority': 2 } },
  { name: 'platform rules: fluid type within range, lazy image below the fold pass', args: [fx('clean/platform.css'), fx('clean/platform.html')], status: 0, total: 0 },
  { name: 'navigation: menu roles, dead submenu triggers, hover-only submenu, contrast-color fallback', args: [fx('tells/nav.html')],
    count: { 'a11y/nav-menu-role': 1, 'a11y/nav-hash-toggle': 2, 'a11y/hover-only-submenu': 1, 'css/contrast-color-fallback': 4 } },
  { name: 'navigation: native disclosure, command menu, back to top and gated contrast-color pass', args: [fx('clean/nav.html')],
    absent: ['a11y/nav-menu-role', 'a11y/nav-hash-toggle', 'a11y/hover-only-submenu', 'css/contrast-color-fallback'] },
  { name: 'direction: sharp shape and flat type contrast', args: [fx('tells/direction.css'), '--direction', fx('direction-sharp.md')],
    count: { 'direction/shape': 3, 'direction/type-contrast': 1 },
    check: (r) => r.options.style.shape === 'sharp' && /4\.5 times body size/.test(r.findings.find((x) => x.rule === 'direction/type-contrast').message) },
  { name: 'direction: no style position, no direction rules', args: [fx('tells/direction.css')], absent: ['direction/shape', 'direction/type-contrast'] },
  { name: 'direction: style position from the brand profile (soft, medium)', args: [fx('tells/direction.css'), '--brand', fx('brand-style.md')],
    count: { 'direction/shape': 2, 'direction/type-contrast': 1 } },
  { name: 'direction: direction file overrides the brand profile per axis', args: [fx('tells/direction.css'), '--brand', fx('brand-style.md'), '--direction', fx('direction-sharp.md')],
    count: { 'direction/shape': 3 }, check: (r) => r.options.style.shape === 'sharp' && r.options.style.imagery === 'photo' },
  { name: 'direction: unknown axis value is a usage error', args: [fx('tells/direction.css'), '--direction', fx('direction-invalid.md')],
    usageError: /style\.shape: "pointy" is not one of sharp, soft, round/ },
  { name: 'direction: font shorthand counts, tokens that only look like sizes do not', args: [fx('tells/direction-font.css'), '--direction', fx('direction-sharp.md')],
    count: { 'direction/type-contrast': 1, 'css/fluid-type-range': 1, 'direction/shape': 0 },
    check: (r) => /96 px is 6\.0 times/.test(r.findings.find((x) => x.rule === 'direction/type-contrast').message) },
  { name: 'direction: tab-indented front matter is read', args: [fx('tells/direction.css'), '--direction', fx('direction-tabs.md')], count: { 'direction/shape': 3 } },
  { name: 'direction: a file without a style position falls back to the brand profile', args: [fx('tells/direction.css'), '--brand', fx('brand-style.md'), '--direction', fx('direction-empty.md')],
    count: { 'direction/shape': 2, 'direction/type-contrast': 1 } },
  { name: 'direction: no style position anywhere skips the direction rules', args: [fx('tells/direction.css'), '--direction', fx('direction-empty.md')], absent: ['direction/shape', 'direction/type-contrast'] },
  { name: 'direction: one nobody confirmed is reported once, at the line of confirmed_by, and its rules still run', args: [fx('tells/direction.css'), '--direction', fx('direction-unconfirmed.md')],
    count: { 'direction/not-confirmed': 1, 'direction/shape': 3 },
    check: (r) => { const x = r.findings[0]; return x.rule === 'direction/not-confirmed' && x.severity === 'warn' && x.line === 3 && x.file.endsWith('direction-unconfirmed.md') && r.summary.files === 1 && r.status === 0; } },
  { name: 'direction: without the key confirmed_by the finding points to line 1', args: [fx('tells/direction.css'), '--direction', fx('direction-empty.md')],
    count: { 'direction/not-confirmed': 1 }, check: (r) => r.findings[0].line === 1 },
  { name: 'direction: a confirmed one is not reported', args: [fx('tells/direction.css'), '--direction', fx('direction-sharp.md')], absent: ['direction/not-confirmed'] },
  { name: 'direction: no direction file, no finding about confirmation', args: [fx('tells/direction.css'), '--brand', fx('brand-style.md')], absent: ['direction/not-confirmed'] },
  { name: 'marked placeholders: [TEXT: …], [FACT: …] and [ALT: …] in text and attributes, each named', args: [fx('tells/placeholders.html')], status: 0,
    count: { 'copy/marked-placeholder': 8 }, absent: ['copy/placeholder-content'],
    check: (r) => r.findings.every((x) => x.severity === 'warn') && r.findings.some((x) => x.message === 'Marked placeholder still open: [FACT: founding year]')
      && r.findings.some((x) => x.line === 12 && /\[ALT: the workbench/.test(x.message)) && !r.findings.some((x) => x.line === 16) },
  { name: 'marked placeholders: in Markdown copy they count, as code they are a mention', args: [fx('tells/placeholders.md')],
    count: { 'copy/marked-placeholder': 2 }, check: (r) => places(r) === '1:3 copy/marked-placeholder, 3:17 copy/marked-placeholder' },
  { name: 'marked placeholders: one wrapped over two lines is found, one that is never closed is not', args: [fx('tells/placeholders-wrapped.html'), fx('tells/placeholders-wrapped.md')],
    count: { 'copy/marked-placeholder': 2 }, check: (r) => places(r) === '7:5 copy/marked-placeholder, 3:11 copy/marked-placeholder'
      && r.findings[1].message === 'Marked placeholder still open: [FACT: number of employees]' },
  { name: 'copy file: in website-builder/copy/ a quoted or bold word and a list of words are copy', args: [fx('copyfile/website-builder/copy/home.md'), '--lang', 'en'],
    count: { 'copy/hype-word': 2, 'copy/soft-hype-word': 3 }, check: (r) => places(r).startsWith('5:2 copy/hype-word, 7:3 copy/soft-hype-word, 11:17 copy/hype-word, 11:30 copy/soft-hype-word, 11:40 copy/soft-hype-word') },
  { name: 'copy file: also when the run starts inside the folder', args: ['home.md', '--lang', 'en'], cwd: fx('copyfile/website-builder/copy'), count: { 'copy/hype-word': 2, 'copy/soft-hype-word': 3 } },
  { name: 'copy file: the same text in any other Markdown file is a mention', args: [fx('copyfile/notes.md'), '--lang', 'en'], absent: ['copy/hype-word', 'copy/soft-hype-word'] },
  { name: 'mentions: a list of words from the error and the warning list is one list, also with the warning rule off', args: [fx('copyfile/notes.md'), '--lang', 'en', '--config', fx('mentions/soft-off.json')],
    absent: ['copy/hype-word', 'copy/soft-hype-word'] },
  { name: 'language without word lists: other rules still run', args: [fx('tells/fr.html'), '--lang', 'fr'], absent: ['copy/hype-word', 'copy/soft-hype-word', 'copy/ai-phrase'], count: { 'a11y/img-alt': 1 } },
  { name: 'language without word lists: taken from <html lang> too', args: [fx('tells/fr.html')], absent: ['copy/hype-word', 'copy/soft-hype-word', 'copy/ai-phrase'] },
  { name: 'clipped slogans and numbered labels', args: [fx('tells/slogans.html')], count: { 'copy/staccato-slogan': 3, 'copy/numbered-label': 1 } },
  { name: 'short sentences, abbreviations and dates are no slogans', args: [fx('clean/short-sentences.html')], absent: ['copy/staccato-slogan', 'copy/numbered-label'] },
  { name: 'phone height and ungated hover movement', args: [fx('tells/mobile.css')], count: { 'css/viewport-height': 2, 'css/hover-move-ungated': 1 }, check: (r) => /^2 :hover/.test(r.findings.find((x) => x.rule === 'css/hover-move-ungated').message) },
  { name: 'svh after vh, page height, gated hover and color hover are fine', args: [fx('clean/mobile.css')], absent: ['css/viewport-height', 'css/hover-move-ungated'] },
  { name: 'scroll reveals from three on, h-screen without svh', args: [fx('tells/reveal.html')], count: { 'design/scroll-reveal': 1, 'css/viewport-height': 1 } },
  { name: 'one entrance is fine', args: [fx('clean/reveal.html')], absent: ['design/scroll-reveal'] },
  { name: 'language: de-AT counts as de', args: [fx('tells/angebot-de.md'), '--lang', 'de-AT'], expect: ['copy/hype-word'], check: (r) => r.options.lang === 'de' },
  { name: 'missing path: exit 2, also next to a good one', args: [fx('clean/page.html'), fx('nope.html')], usageError: /cannot read .*nope\.html/ },
  { name: 'unknown language value is a usage error', args: [fx('clean/page.html'), '--lang', 'x1!'], usageError: /unknown lang/ },
  { name: 'config file: failOn is honored', args: ['.'], cwd: fx('config-failon'), status: 1, expect: ['css/transition-all'] },
  { name: 'clean fixtures: zero findings', args: [fx('clean')], status: 0, total: 0 },
  { name: 'clean fixtures with brand + adapters: zero errors', args: [fx('clean'), '--brand', brand, '--adapter', 'tailwind'], status: 0, errors: 0 },
  { name: 'clean German file with brand', args: [fx('clean/termine-de.md'), '--brand', brand], status: 0, total: 0 },
  { name: 'directives: a group name with a digit (a11y) disables that group only', args: [fx('directives/group.html')],
    count: { 'copy/soft-hype-word': 2, 'copy/exclamation': 1, 'a11y/img-alt': 0 } },
  { name: 'directives: text after "--" or ":" is the reason, not a rule list', args: [fx('directives/reason.css')],
    check: (r) => places(r) === '6:39 design/heavy-weight, 7:18 css/transition-all' },
  { name: 'directives: disable-file with one id and a reason disables that rule only', args: [fx('directives/reason.html'), '--brand', brand],
    expect: ['brand/off-palette-color', 'brand/off-brand-font', 'brand/banned-word'], absent: ['copy/exclamation'] },
  { name: 'directives: text that is no rule id disables nothing and is reported', args: [fx('directives/unknown.css')],
    count: { 'file/unknown-directive': 2, 'css/transition-all': 2, 'design/heavy-weight': 0 },
    check: (r) => { const u = r.findings.filter((x) => x.rule === 'file/unknown-directive');
      return u.every((x) => x.severity === 'warn') && u[0].line === 1 && /"legacy markup\.".*disables nothing/.test(u[0].message) && u[1].line === 3 && /"css\/transition-al"/.test(u[1].message); } },
  { name: 'directives: a name in prose, inline code or a fence is no directive', args: [fx('directives/prose.md'), fx('directives/prose.html')],
    count: { 'copy/greeting-headline': 2, 'copy/soft-hype-word': 3, 'copy/exclamation': 1, 'a11y/img-alt': 1, 'file/unknown-directive': 0 } },
  { name: 'directives: ranges are kept per rule id', args: [fx('directives/ranges.css')],
    check: (r) => places(r) === '6:39 design/heavy-weight, 8:18 css/transition-all' },
  { name: 'brand profile: lists over several lines and block scalars are read', args: [fx('profile/page.html'), '--brand', fx('profile/multiline.md')],
    count: { 'brand/banned-word': 1, 'brand/banned-phrase': 1, 'brand/claim-never': 1, 'brand/off-brand-font': 1, 'brand/off-palette-color': 1 },
    check: () => /parsed, 2 banned words, 1 banned phrases, 1 claims never, 1 colors, 2 fonts\./.test(text([fx('profile/multiline.md'), '--brand', fx('profile/multiline.md')])) },
  { name: 'brand profile: a text over several lines in the line of a list item ends before the next key of that item', args: [fx('profile/page.html'), '--brand', fx('profile/block-item.md')],
    count: { 'brand/off-palette-color': 0, 'brand/off-brand-font': 0 },
    check: () => /parsed, 0 banned words, 0 banned phrases, 0 claims never, 2 colors, 1 fonts\./.test(text([fx('profile/block-item.md'), '--brand', fx('profile/block-item.md')])) },
  { name: 'brand profile: a list inside a list item is a usage error with file and line', args: [fx('profile/page.html'), '--brand', fx('profile/nested-list.md')],
    usageError: /nested-list\.md: line 4: cannot place "- - Synergie"/ },
  { name: 'brand profile: a line the parser cannot place is a usage error with file and line', args: [fx('profile/page.html'), '--brand', fx('profile/continued.md')],
    usageError: /continued\.md: line 4: cannot place "never on body text"/ },
  { name: 'brand profile: a key that is nearly a read key is a usage error', args: [fx('profile/page.html'), '--brand', fx('profile/near-miss.md')],
    usageError: /near-miss\.md: key "Banned-Word": did you mean "banned_words"\?/ },
  { name: 'brand profile: unknown address value is a usage error', args: [fx('profile/page.html'), '--brand', fx('profile/value-address.md')],
    usageError: /address: "formal" is not one of Sie, du, you/ },
  { name: 'brand profile: unknown gendering value is a usage error', args: [fx('profile/page.html'), '--brand', fx('profile/value-gendering.md')],
    usageError: /gendering: "keine" is not one of none, colon, star, pair, neutral/ },
  { name: 'brand profile: unknown motion value is a usage error', args: [fx('profile/page.html'), '--brand', fx('profile/value-motion.md')],
    usageError: /motion: "off" is not one of none, subtle, expressive/ },
  { name: 'brand profile: comments after values, hex without "#", fonts as a map of roles', args: [fx('profile/page.html'), '--brand', fx('profile/comments.md')],
    count: { 'brand/gendering': 1, 'brand/motion-none': 1, 'brand/banned-word': 1, 'brand/address-du': 1, 'brand/off-brand-font': 1, 'brand/off-palette-color': 1 },
    check: () => /parsed, 1 banned words, 0 banned phrases, 0 claims never, 2 colors, 2 fonts\./.test(text([fx('profile/comments.md'), '--brand', fx('profile/comments.md')])) },
  { name: 'brand profile: a value under hex that is no hex color is a usage error', args: [fx('profile/page.html'), '--brand', fx('profile/bad-hex.md')],
    usageError: /colors: "1E4D3" is not a hex color/ },
  { name: 'brand profile: a list item with ": " stays one text', args: [fx('profile/colon.html'), '--brand', fx('profile/colon-items.md')],
    check: (r) => places(r) === '1:26 brand/banned-phrase, 1:55 brand/claim-never' },
  { name: 'brand profile: a profile without any key is a usage error', args: [fx('profile/page.html'), '--brand', fx('profile/empty.md')],
    usageError: /empty\.md: no key found/ },
  { name: 'long lines: prose, JSON values and HTML are linted, positions are those of the file', args: [fx('long/long.md'), fx('long/long.json'), fx('long/pretty.html')], status: 1,
    count: { 'copy/hype-word': 1, 'copy/soft-hype-word': 5, 'copy/greeting-headline': 2, 'a11y/img-alt': 1, 'file/minified-skipped': 0 },
    check: (r) => places({ findings: r.findings.filter((x) => x.file.endsWith('pretty.html')) }) === '5:5 copy/greeting-headline, 7:1 a11y/img-alt, 8:5 copy/soft-hype-word' },
  { name: 'long lines: a skipped line in a CSS file gets a finding that names it', args: [fx('long/blob.css')],
    count: { 'file/minified-skipped': 1, 'css/transition-all': 1 },
    check: (r) => { const m = r.findings.find((x) => x.rule === 'file/minified-skipped'); return m.line === 2 && /^Line skipped .*: 2073 characters \(limit 2000\)\.$/.test(m.message); } },
  { name: 'config: an unconfirmed direction set to "off" is not reported', args: [fx('tells/direction.css'), '--direction', fx('direction-unconfirmed.md'), '--config', fx('meta-off.json')],
    absent: ['direction/not-confirmed'], count: { 'direction/shape': 3 } },
  { name: 'config: a finding of the engine set to "off" is not reported', args: [fx('long/blob.css'), fx('long/mostly-long.css'), fx('directives/unknown.css'), '--config', fx('meta-off.json')],
    count: { 'file/minified-skipped': 0, 'file/unknown-directive': 0, 'css/transition-all': 3 } },
  { name: 'long lines: a skipped file says how many lines are long', args: [fx('long/mostly-long.css')], total: 1,
    check: (r) => /^File skipped .*: 1 of 3 lines are longer than 2000 characters\.$/.test(r.findings[0].message) },
  { name: 'mentions: bold labels and inch marks do not hide copy', args: [fx('mentions/labels.md'), fx('mentions/inch.txt')], status: 1,
    count: { 'copy/hype-word': 4, 'copy/soft-hype-word': 3 }, check: (r) => r.findings.every((x) => !(x.file.endsWith('labels.md') && x.line === 7)) },
  { name: 'mentions: brand rules also apply inside emphasis and quotes', args: [fx('mentions/gender-star.md'), '--brand', brand, '--lang', 'de'],
    count: { 'brand/gendering': 2, 'brand/banned-word': 1, 'brand/address-du': 1, 'brand/banned-phrase': 2, 'brand/claim-never': 1 } },
  { name: 'entities, soft hyphens, no-break spaces and inline tags (German, brand)', args: [fx('entities/de.html'), '--brand', brand],
    count: { 'brand/banned-word': 2, 'brand/banned-phrase': 3, 'brand/claim-never': 1 }, check: unique },
  { name: 'entities, <wbr> and inline tags (English)', args: [fx('entities/en.html')],
    count: { 'copy/greeting-headline': 1, 'copy/ai-phrase': 1, 'copy/hype-word': 3, 'copy/soft-hype-word': 3 }, check: unique },
  { name: 'tailwind: outline removed behind a variant, also in @apply and className', args: [fx('tells/outline.html'), fx('tells/outline.css'), fx('tells/outline.jsx')],
    count: { 'a11y/outline-none': 6 } },
  { name: 'outline: a second removal is no replacement, and a removal counts on every outline property', args: [fx('tells/focus-gone.css')], status: 1,
    count: { 'a11y/outline-none': 6 }, check: (r) => places(r) === '2:14 a11y/outline-none, 3:15 a11y/outline-none, 4:11 a11y/outline-none, 5:11 a11y/outline-none, 6:15 a11y/outline-none, 7:10 a11y/outline-none' },
  { name: 'outline: a focus style for another selector does not stand in for links and buttons', args: [fx('tells/focus-other.css')], status: 1,
    count: { 'a11y/outline-none': 1 }, check: (r) => r.findings[0].line === 2 && /removed on a:focus, button:focus; the focus styles in this file are for other selectors/.test(r.findings[0].message) },
  { name: 'outline: :focus:not(:focus-visible), script-only focus targets and :hover need no replacement', args: [fx('clean/focus-reset.css')], status: 0, total: 0 },
  { name: 'outline: a replacement for the same elements is found (same rule, parent with :focus-within, same type, class of one family)', args: [fx('clean/focus-kept.css')], status: 0, total: 0 },
  { name: 'word lists: a word with a literal sense is a warning, ACME in capitals is the protocol (English)', args: [fx('literal/en.html')], status: 0,
    count: { 'copy/soft-hype-word': 4, 'copy/hype-word': 0, 'copy/placeholder-content': 0 } },
  { name: 'word lists: a word with a literal sense is a warning (German)', args: [fx('literal/de.html')], status: 0,
    count: { 'copy/soft-hype-word': 2, 'copy/hype-word': 0 } },
  { name: 'placeholder: Acme as a name and with a company form', args: [fx('tells/names.html')], status: 1,
    count: { 'copy/placeholder-content': 2 }, check: (r) => places(r) === '6:28 copy/placeholder-content, 6:34 copy/placeholder-content' },
  { name: 'comments and sentences that name a setting set nothing: viewport, font host, scroll attributes', args: [fx('clean/named.html'), fx('clean/attributes.txt')], status: 0, total: 0 },
  { name: 'scroll attributes in a Markdown code block count with --md-code only', args: [fx('mentions/reveal-docs.md'), '--md-code'],
    count: { 'design/scroll-reveal': 1 }, check: (r) => r.findings[0].line === 7 && run([fx('mentions/reveal-docs.md')]).findings.length === 0 },
  { name: 'script: a viewport string and a font URL count, a comment does not', args: [fx('tells/viewport.js')],
    count: { 'a11y/zoom-disabled': 1, 'perf/google-fonts': 1 }, check: (r) => places(r) === '3:54 a11y/zoom-disabled, 5:23 perf/google-fonts' },
  { name: 'walk: hidden folders and output folders are skipped, a named one is linted', args: ['.'], cwd: path.join(tmp, 'walk'),
    count: { 'css/transition-all': 1 },
    check: (r) => r.filesScanned === 1 && r.findings[0].file === 'src/a.css' && run(['.agents', '_site'], path.join(tmp, 'walk')).filesScanned === 2 },
  { name: 'walk: linked folders and files are not followed (no endless walk, no file twice) and are named on stderr', skip: !links && 'no symbolic links here',
    args: [path.join(tmp, 'links')], count: { 'css/transition-all': 1 }, check: (r) => r.filesScanned === 1,
    stderr: /4 symbolic link\(s\) not followed: \S*links\/current, \S*links\/site\/b\.css, \S*links\/site\/loop1, \S*links\/site\/loop2 \(name a link/ },
  { name: 'walk: a link named as a path is followed', skip: !links && 'no symbolic links here',
    args: [path.join(tmp, 'links/current')], count: { 'css/transition-all': 1 }, check: (r) => r.filesScanned === 1 && /links\/current\/a\.css$/.test(r.findings[0].file) },
  { name: 'walk: a folder that cannot be read is reported, the rest is linted, exit 2', skip: !closed && 'read permission cannot be taken away here',
    args: [path.join(tmp, 'locked')], status: 2, count: { 'css/transition-all': 1 }, stderr: /cannot read folder .*closed/ },
  { name: 'a file that cannot be read: exit 2', skip: !closed && 'read permission cannot be taken away here',
    args: [path.join(tmp, 'unreadable')], status: 2, count: { 'file/read-error': 1, 'css/transition-all': 1 }, stderr: /cannot read .*a\.css/ },
  { name: 'a long line with many "<" in the text is linted in linear time', args: [stray],
    count: { 'file/minified-skipped': 0 }, check: () => { const t = Date.now(); run([stray]); return Date.now() - t < 5000; } },
  { name: 'pipe: large output arrives whole, a reader that leaves early gets no stack trace', args: [many],
    count: { 'css/transition-all': 6000 }, check: async () => { const r = await leaveEarly([many]); return r.code === 0 && r.err === ''; } },
  // The rule table in the README is generated: after a change to a rule it is written again with --list-rules.
  { name: 'README: the rule table is the output of --list-rules --format md', args: [fx('clean/named.html')],
    check: () => {
      const lf = (t) => t.replace(/\r\n/g, '\n').trim();
      const readme = fs.readFileSync(path.join(here, '..', 'README.md'), 'utf8');
      const from = readme.indexOf('<!-- RULES:START -->'), to = readme.indexOf('<!-- RULES:END -->');
      return from > 0 && to > from && lf(readme.slice(from + '<!-- RULES:START -->'.length, to)) === lf(text(['--list-rules', '--format', 'md']));
    } },
];

let failed = 0, skipped = 0;
// Script paths in the docs: one spelling, and the file exists. Test runs (scripts/test/run.mjs) are for this repository only.
{
  const root = path.join(here, '..', '..', '..', '..');
  const md = fs.readdirSync(root, { recursive: true }).filter((p) => /\.md$/.test(p) && !/node_modules|\.git\/|CHANGELOG/.test(p));
  const bad = [];
  for (const f of md) for (const m of fs.readFileSync(path.join(root, f), 'utf8').matchAll(/\bnode ([^\s`]*\.mjs)/g)) {
    if (m[1] === 'scripts/test/run.mjs') continue;
    if (!/^<skills>\//.test(m[1]) || !fs.existsSync(path.join(root, m[1].replace('<skills>', 'skills')))) bad.push(`${f}: ${m[1]}`);
  }
  if (bad.length) failed++;
  console.log(`${bad.length ? 'FAIL' : 'ok  '}  docs: script paths${bad.length ? `\n      ${bad.join('\n      ')}` : ''}`);
}
for (const c of cases) {
  if (c.skip) { skipped++; console.log(`skip  ${c.name} (${c.skip})`); continue; }
  const problems = [];
  let r;
  try { r = run(c.args, c.cwd, c.status === 2); if (c.usageError) problems.push('expected a usage error'); }
  catch (e) { if (!c.usageError || !c.usageError.test(e.message)) problems.push(e.message); }
  if (c.usageError) r = null;
  if (r) {
    const ids = r.findings.map((x) => x.rule);
    for (const id of c.expect || []) if (!ids.includes(id)) problems.push(`missing ${id}`);
    for (const id of c.absent || []) if (ids.includes(id)) problems.push(`unexpected ${id}`);
    for (const [id, n] of Object.entries(c.count || {})) {
      const got = ids.filter((x) => x === id).length;
      if (got !== n) problems.push(`${id}: expected ${n}, got ${got}`);
    }
    if (c.status !== undefined && r.status !== c.status) problems.push(`exit ${r.status}, expected ${c.status}`);
    if (c.total !== undefined && r.findings.length !== c.total) problems.push(`expected ${c.total} findings, got ${r.findings.length}: ${ids.join(', ')}`);
    if (c.errors !== undefined && r.summary.error !== c.errors) problems.push(`expected ${c.errors} errors, got ${r.summary.error}`);
    if (c.stderr && !c.stderr.test(r.stderr)) problems.push(`stderr does not match ${c.stderr}: ${r.stderr.trim()}`);
    // A check that throws (it reads a finding that is not there) has failed, too.
    if (c.check && !(await Promise.resolve().then(() => c.check(r)).catch(() => false))) problems.push('custom check failed');
  }
  if (problems.length) { failed++; console.log(`FAIL  ${c.name}\n      ${problems.join('\n      ')}`); }
  else console.log(`ok    ${c.name}`);
}
console.log(`\n${cases.length - skipped - failed}/${cases.length - skipped} passed${skipped ? `, ${skipped} skipped` : ''}`);
process.exit(failed ? 1 : 0);
