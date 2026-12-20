#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Tobias Haas
//
// slop-lint: mechanical checks for generic "AI look" tells in UI code and copy.
// Node 18+, zero dependencies. Usage and rule reference: scripts/README.md
//
//   node scripts/slop-lint.mjs [paths...] [--brand brand.md] [--adapter acss|tailwind|etch|bricks]
//        [--lang de|en] [--format text|json] [--fail-on error|warn] [--config .slop-lint.json]

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const WB = String.raw`[\p{L}\p{N}]`; // Unicode letter/digit, used for word boundaries

// ---------------------------------------------------------------------------
// Thresholds (override in .slop-lint.json under "thresholds")
// ---------------------------------------------------------------------------
const THRESHOLDS = {
  pxDistinct: 12,   // css/px-sprawl: distinct px values per file before reporting
  important: 3,     // css/important-overuse: !important count per file before reporting
  rounded: 5,       // tailwind/rounded-overuse: rounded-2xl/3xl uses per file before reporting
  glowBlurPx: 20,   // design/glow-shadow: minimum blur radius in px
  scaleMax: 1.02,   // design/hover-scale: largest acceptable hover scale
  scrollReveal: 3,  // design/scroll-reveal: elements animated in on scroll per file before reporting
  trackingEm: 0.05, // design/uppercase-tracking: letter-spacing (em) that counts as wide
};

// ---------------------------------------------------------------------------
// Word lists (regex fragments, matched with Unicode word boundaries, case-insensitive)
// ---------------------------------------------------------------------------
// A word that is hype in one sentence and a plain fact in another (seamless gutters, unlocked phones, the cutting edge
// of a blade, nahtlose Stahlrohre, die optimale Lagertemperatur) is in a soft list: a warning to look at, no error.
const LISTS = {
  hypeEn: ['supercharg(?:e|es|ed|ing)', 'revolutioni[sz](?:e|es|ed|ing)',
    'game[- ]?chang(?:er|ers|ing)', 'next[- ]level', 'cutting-edge', 'world[- ]class'],
  softHypeEn: ['elevat(?:e|es|ed|ing)', 'empower(?:s|ed|ing|ment)?', 'leverag(?:e|es|ed|ing)', 'robust(?:ly|ness)?',
    'seamless(?:ly)?', 'unlock(?:s|ed|ing)?', 'cutting edge'],
  hypeDe: ['revolution(?:ä|ae)r\\p{L}*', 'bahnbrechend\\p{L}*', 'einzigartig\\p{L}*', 'next[- ]level',
    'perfekt(?:e|en|em|er|es)?'],
  softHypeDe: ['innovativ\\p{L}*', 'ganzheitlich\\p{L}*', 'ma(?:ß|ss)geschneidert\\p{L}*', 'nahtlos\\p{L}*', 'optimal(?:e|en|em|er|es)?'],
  aiPhraseEn: ["in today['’]s (?:fast[- ]paced|digital|ever[- ]changing) (?:world|landscape|age)", 'look no further',
    'dive (?:deep )?into', "whether you['’]re an?", 'unleash(?:es|ed|ing)? (?:the|your) (?:power|potential)',
    'harness(?:es|ed|ing)? the power', "it['’]s not just (?:a|an|about)", 'take (?:it|your \\p{L}+) to the next level'],
  aiPhraseDe: ['in der heutigen (?:schnelllebigen|digitalen) (?:welt|zeit)', 'tauchen sie (?:ein|tiefer)', 'entdecken sie',
    'mehr als nur', 'nicht nur\\b[^.!?\\n]{1,80}?\\bsondern auch', 'auf das nächste level', 'lassen sie uns gemeinsam'],
  greeting: ['welcome back', 'willkommen zurück', 'hey there', 'hi there', 'hallo zusammen'],
  placeholder: ['lorem ipsum','john doe', 'jane doe', 'max mustermann', 'erika mustermann',
    'firma xy', 'musterfirma', 'beispiel gmbh', 'acme (?:inc|corp|corporation|gmbh|ltd|llc|co)\\.?'],
};

// ---------------------------------------------------------------------------
// RULES: data table. Each rule: id, severity (error|warn|info), message, fix, optional
// when(env) gate, optional adapter ('acss'|'tailwind'), and one or more detectors.
// Detector scopes:
//   text   regex/check per human-readable text segment (ctx: heading|button|link|label|title|attr|placeholder)
//   class  regex/check per class attribute value (Tailwind-style utilities, @apply)
//   decl   check(decl, block, file, env) per CSS declaration
//   block  check(block, file, env) per CSS rule block
//   css    regex/check on the CSS-only view of the file
//   raw    regex on raw markup/script source
//   markup check(file) on facts collected while parsing markup (e.g. img without alt)
//   file   check(file, env) for per-file aggregates
// re may be a RegExp or a function env => RegExp|null. check returns index(es) or {index,message}.
// Detector option skipAdapters: ['tailwind'] hides it when that adapter has a dedicated rule.
// Detector option joined: true (scope text) also runs it on text that continues across inline tags ("next <em>level</em>").
// ---------------------------------------------------------------------------
const RULES = [
  // ---------------- design ----------------
  { id: 'design/gradient-text', severity: 'error',
    message: 'Gradient text (background-clip: text over a gradient).',
    fix: 'Use a solid text color from the palette; carry emphasis with size, weight or position.',
    detect: [
      { scope: 'block', check: (b) => {
        const clip = b.decls.find((d) => /^(-webkit-)?background-clip$/.test(d.prop) && /\btext\b/.test(d.value));
        return clip && b.decls.some((d) => /gradient\(/i.test(d.value)) ? clip.index : null; } },
      { scope: 'class', check: (s) => {
        const m = /(?<![\w-])(?:[\w-]+:)*bg-clip-text(?![\w-])/.exec(s);
        return m && /(?<![\w-])(?:bg-(?:gradient-to|linear-to|linear|radial|conic)-|from-)/.test(s) ? m.index : null; } },
    ] },
  { id: 'design/ai-gradient', severity: 'warn',
    message: 'Purple/violet to blue/pink gradient, the default generated-UI look.',
    fix: 'Use a flat surface or a gradient within one palette family; derive color from the brand profile.',
    detect: [
      { scope: 'decl', check: (d, b, f, env) => {
        if (!/gradient\(/i.test(d.value)) return null;
        const fams = new Set(colorsIn(d.value).map((c) => c.fam));
        const hit = (fams.has('purple') && (fams.has('blue') || fams.has('pink'))) || (fams.has('blue') && fams.has('pink'));
        if (!hit || brandHasFamily(env.brand, 'purple')) return null;
        return d.valueIndex; } },
      { scope: 'class', skipAdapters: ['tailwind'], check: (s) => {
        if (!/(?<![\w-])bg-(?:gradient-to|linear-to|linear|radial|conic)/.test(s)) return null;
        const p = /(?<![\w-])(?:from|via|to)-(?:purple|violet|fuchsia)-\d/.exec(s);
        return p && /(?<![\w-])(?:from|via|to)-(?:blue|indigo|sky|cyan|pink|rose)-\d/.test(s) ? p.index : null; } },
    ] },
  { id: 'design/glow-shadow', severity: 'warn',
    message: 'Colored glow shadow (saturated color with a large blur).',
    fix: 'Use a neutral, low-alpha shadow for depth, or a border; never a neon glow.',
    detect: [
      { scope: 'decl', check: (d, b, f, env) => glowCheck(d, env) },
      { scope: 'class', re: /(?<![\w-])(?:[\w-]+:)*shadow-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}(?:\/\d+)?(?![\w-])/ },
    ] },
  { id: 'design/hover-scale', severity: 'warn',
    message: 'Hover scale above 1.02 (cards and buttons that grow on hover).',
    fix: 'Signal hover with a color, border or surface step. Do not grow or lift the element.',
    detect: [
      { scope: 'block', check: (b, f, env) => {
        if (!/:hover/.test(b.chain)) return null;
        for (const d of b.decls) {
          const m = d.prop === 'transform' ? /scale(?:3d|x|y)?\(\s*([\d.]+)/i.exec(d.value) : d.prop === 'scale' ? /^([\d.]+)/.exec(d.value) : null;
          if (m && parseFloat(m[1]) > env.t.scaleMax) return d.index;
        }
        return null; } },
      { scope: 'class', re: /(?<![\w-])(?:group-)?hover:(?:[\w-]+:)*scale-(?:10[3-9]|1[1-9]\d|[2-9]\d\d|\[1\.(?:0[3-9]|[1-9])\d*\])(?![\w-])/ },
    ] },
  { id: 'design/scroll-reveal', severity: 'warn',
    message: 'Content that fades or slides in on scroll, several times on one page.',
    fix: 'Show content at once; keep one entrance at most. When removing the animation, remove its start state (opacity: 0, the hiding class) too, or the content stays invisible.',
    detect: [{ scope: 'file', check: (f, env) => {
      const hits = [];
      // Attributes are read where the file is markup: not in a sentence that names them, not in a comment, and in
      // Markdown only in the code blocks that --md-code asks for.
      const code = codeView(f);
      for (const [a, b] of f.kind === 'markup' || f.kind === 'script' ? [[0, code.length]] : f.markupRanges) {
        for (const m of code.slice(a, b).matchAll(/\sdata-(?:aos|sal|scroll-reveal|sr)\s*=|\swhileInView\s*=|\sdata-(?:w-id|settings)=["'][^"']*(?:_animation|animation)[^"']*["']/g)) hits.push(a + m.index + 1);
      }
      for (const s of f.classSegs) for (const m of s.text.matchAll(/(?<![\w-])(?:wow|elementor-invisible|animate-on-scroll|reveal-on-scroll|scroll-reveal|aos-init)(?![\w-])/g)) hits.push(s.start + m.index);
      hits.sort((a, b) => a - b);
      return hits.length >= env.t.scrollReveal ? [{ index: hits[0], message: `${hits.length} elements animate in on scroll in this file.` }] : null; } }] },
  { id: 'design/infinite-animation', severity: 'warn',
    message: 'Infinite or attention-seeking animation on a non-loading element.',
    fix: 'Animate once on a state change, or only on loading indicators; respect prefers-reduced-motion.',
    detect: [
      { scope: 'decl', check: (d, b) => (/^animation(-iteration-count)?$/.test(d.prop) && /\binfinite\b/.test(d.value)
        && !LOADING_RE.test(b.chain) && !LOADING_RE.test(d.value)) ? d.index : null },
      { scope: 'class', re: /(?<![\w-])(?:[\w-]+:)*animate-(?:pulse|ping|bounce)(?![\w-])/, unless: (m, s) => LOADING_RE.test(s) },
    ] },
  { id: 'design/heavy-weight', severity: 'warn',
    message: 'Font weight 800/900 (extrabold/black).',
    fix: 'Use the weights defined in the brand profile; hierarchy usually needs size and spacing, not 900.',
    detect: [
      { scope: 'decl', check: (d, b) => (!/@font-face/.test(b.chain) && d.prop === 'font-weight'
        && /^(?:800|900|extra-?bold|black|heavy)$/i.test(d.value.trim())) ? d.valueIndex : null },
      { scope: 'class', re: /(?<![\w-])(?:[\w-]+:)*font-(?:extrabold|black|\[(?:800|900)\])(?![\w-])/ },
    ] },
  { id: 'design/uppercase-tracking', severity: 'warn',
    message: 'Uppercase text with wide letter-spacing (the generated "eyebrow" label).',
    fix: 'Use sentence case; if a label must be uppercase, keep tracking small and use it once per view.',
    detect: [
      { scope: 'block', check: (b, f, env) => {
        if (!b.decls.some((d) => d.prop === 'text-transform' && /uppercase/i.test(d.value))) return null;
        const ls = b.decls.find((d) => d.prop === 'letter-spacing');
        if (!ls) return null;
        const em = lenToEm(ls.value.trim());
        return em !== null && em >= env.t.trackingEm ? ls.index : null; } },
      { scope: 'class', skipAdapters: ['tailwind'], check: upperTrackingClass },
    ] },
  { id: 'design/negative-tracking-small', severity: 'warn',
    message: 'Negative letter-spacing on small or body text (heuristic).',
    fix: 'Tighten tracking only on large display sizes; keep body and UI text at normal tracking.',
    detect: [
      { scope: 'block', check: (b) => {
        const ls = b.decls.find((d) => d.prop === 'letter-spacing' && /^-\s*\d*\.?\d/.test(d.value.trim()));
        if (!ls) return null;
        const fs = b.decls.find((d) => d.prop === 'font-size');
        if (fs) return isSmallFontSize(fs.value) ? ls.index : null;
        const last = b.chain.split(/\s+/).pop() || '';
        return /\bh[1-3]\b|display|hero|title|headline|heading|jumbo|xxl|\bxl\b|big|large|lead/i.test(last) ? null : ls.index; } },
      { scope: 'class', check: (s) => {
        const m = /(?<![\w-])tracking-(?:tight|tighter|\[-[\d.]+\w*\])(?![\w-])/.exec(s);
        return m && /(?<![\w-])text-(?:xs|sm|base)(?![\w-])/.test(s) ? m.index : null; } },
    ] },
  { id: 'design/decorative-dashed-border', severity: 'info',
    message: 'Dotted or dashed border used as decoration.',
    fix: 'Reserve dashed borders for real states (drop zones, placeholders); use solid hairlines or spacing.',
    detect: [
      { scope: 'decl', check: (d) => /^border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?(?:-style)?$/.test(d.prop)
        && /\b(?:dotted|dashed)\b/.test(d.value) ? d.valueIndex : null },
      { scope: 'class', re: /(?<![\w-])(?:[\w-]+:)*border-(?:dashed|dotted)(?![\w-])/ },
    ] },

  // ---------------- css ----------------
  { id: 'css/transition-all', severity: 'warn',
    message: 'transition: all (or a transition without a property, which means all).',
    fix: 'Name the properties: transition: opacity 150ms ease-out, transform 150ms ease-out.',
    detect: [
      { scope: 'decl', check: (d) => {
        if (d.prop === 'transition-property') return /(^|,)\s*all\b/.test(d.value) ? d.valueIndex : null;
        if (d.prop !== 'transition') return null;
        return splitTop(d.value, ',').some((layer) => {
          const toks = splitTop(layer.trim(), ' ').filter(Boolean);
          if (toks[0] === 'all') return true;
          return toks.length > 0 && toks.some((t) => TIME_RE.test(t)) && toks.every((t) => TIME_RE.test(t) || EASING_RE.test(t));
        }) ? d.valueIndex : null; } },
      { scope: 'class', re: /(?<![\w-])(?:[\w-]+:)*transition-all(?![\w-])/ },
    ] },
  { id: 'css/animate-layout', severity: 'warn',
    message: 'Animating layout properties (width, height, top, left, ...).',
    fix: 'Animate transform and opacity; for size changes use transform: scale or grid-template-rows.',
    detect: [
      { scope: 'decl', check: (d, b) => {
        if (/^(?:transition|transition-property)$/.test(d.prop)) {
          return splitTop(d.value, ',').some((l) => LAYOUT_PROPS.test(splitTop(l.trim(), ' ')[0] || '')) ? d.valueIndex : null;
        }
        return b.ancestors.some((a) => /^@(?:-\w+-)?keyframes/.test(a)) && LAYOUT_PROPS.test(d.prop) ? d.index : null; } },
      { scope: 'class', re: /(?<![\w-])(?:[\w-]+:)*transition-\[(?:width|height|top|left|max-height)[^\]]*\](?![\w-])/ },
    ] },
  { id: 'css/important-overuse', severity: 'info',
    message: 'Many !important declarations in one file.',
    fix: 'Fix specificity at the source (layers, lower-specificity selectors) instead of stacking !important.',
    detect: [
      { scope: 'css', check: (f, env) => {
        const all = [...f.css.matchAll(/!\s*important\b/gi)];
        return all.length > env.t.important ? [{ index: all[0].index, message: `${all.length} !important declarations in this file.` }] : null; } },
    ] },
  { id: 'css/px-sprawl', severity: 'info',
    message: 'Many distinct one-off pixel values in one file.',
    fix: 'Map sizes to a spacing/type scale (tokens or rem steps) instead of hand-picked pixels.',
    detect: [
      { scope: 'file', check: (f, env) => {
        const seen = new Map();
        for (const b of f.blocks) for (const d of b.decls) for (const p of pxIn(d)) if (!seen.has(p.value)) seen.set(p.value, p.index);
        return seen.size > env.t.pxDistinct
          ? [{ index: [...seen.values()][0], message: `${seen.size} distinct px values in this file.` }] : null; } },
    ] },
  { id: 'css/arbitrary-px', severity: 'info',
    message: 'Arbitrary pixel value in a utility class (e.g. p-[13px]).',
    fix: 'Use the spacing/type scale; add a token if the value is a real, repeated need.',
    detect: [{ scope: 'class', skipAdapters: ['tailwind'], re: /(?<![\w-])(?:[\w-]+:)*-?[a-z][\w-]*-\[-?\d*\.?\d+px\](?![\w-])/ }] },
  { id: 'css/fluid-type-range', severity: 'warn',
    message: 'Fluid font size whose maximum is more than 2.5 times its minimum.',
    fix: 'Keep clamp() max at or below 2.5 × min (rem), so browser zoom can still reach 200 % text size (WCAG 1.4.4).',
    detect: [
      { scope: 'decl', check: (d) => {
        const v = fontSizeValue(d);
        const r = v === null ? null : clampRange(v);
        return r && r.max / r.min > 2.5
          ? { index: d.valueIndex, message: `Fluid font size: maximum is ${(r.max / r.min).toFixed(1)} times the minimum (limit 2.5).` } : null; } },
    ] },
  { id: 'css/viewport-height', severity: 'info',
    message: 'Height set with 100vh, which is taller than the visible area on phones.',
    fix: 'min-height: 100svh for a hero or first screen (100dvh for an app shell). Keep the 100vh line above it only as a fallback for old browsers.',
    detect: [
      { scope: 'decl', check: (d, b) => {
        if (!/^(?:min-)?(?:height|block-size)$/.test(d.prop) || !/(?<![\w.])100vh\b/i.test(d.value)) return null;
        if (b.chain.split(',').every((s) => /^(?:html|body|:root)$/i.test(s.trim()))) return null; // a page that fills the window, not a first screen
        return b.decls.some((x) => x.prop === d.prop && x.index > d.index && /\d[sd]vh\b/i.test(x.value)) ? null : d.valueIndex; } },
      { scope: 'class', re: /(?<![\w-])(?:[\w-]+:)*(?:min-)?h-screen(?![\w-])/, unless: (m, s) => /(?<![\w-])(?:[\w-]+:)*(?:min-)?h-[sd]vh(?![\w-])/.test(s) },
    ] },
  { id: 'css/hover-move-ungated', severity: 'info',
    message: 'Element moves or grows on :hover, also on touch screens, where the hover state stays after a tap.',
    fix: 'Put the rule inside @media (hover: hover) and (pointer: fine) { … }, and give touch a pressed state with :active.',
    detect: [
      { scope: 'css', check: (f) => {
        const hits = [];
        for (const b of f.blocks) {
          if (!/:hover/.test(b.chain) || b.ancestors.some((a) => /^@media\b[^{]*\((?:any-)?hover\s*:\s*hover\)/i.test(a))) continue;
          const d = b.decls.find((x) => (/^(?:transform|translate|scale|rotate)$/.test(x.prop) && !/^(?:none|0|1)$/.test(x.value)));
          if (d) hits.push(d.index);
        }
        return hits.length ? [{ index: hits[0], message: `${hits.length} :hover rule(s) move or grow an element, also on touch screens, where the hover state stays after a tap.` }] : null; } },
    ] },
  { id: 'css/contrast-color-fallback', severity: 'warn',
    message: 'contrast-color() without a working fallback color.',
    fix: 'Set a static color first and put the contrast-color() line inside @supports (color: contrast-color(red)) { … }. With var() inside, an earlier color line in the same rule is not used as fallback.',
    detect: [
      { scope: 'decl', check: (d, b) => {
        const at = d.value.search(/\bcontrast-color\(/i);
        if (at === -1) return null;
        if (b.ancestors.some((a) => /^@supports\b(?!\s*not\b)[^{]*contrast-color\(/i.test(a))) return null;
        // var() makes the declaration valid at parse time, so it fails late and the text inherits its color.
        if (!d.prop.startsWith('--') && !/\bvar\(/i.test(d.value) && b.decls.some((x) => x.prop === d.prop && x.index < d.index)) return null;
        return d.valueIndex + at; } },
    ] },

  // ---------------- perf ----------------
  { id: 'perf/lazy-high-priority', severity: 'error',
    message: 'Image with both loading="lazy" and fetchpriority="high".',
    fix: 'The largest image of the first viewport gets fetchpriority="high" and no lazy loading; images further down get loading="lazy" and no fetchpriority.',
    detect: [{ scope: 'markup', check: (f) => f.marks.imgLazyHigh }] },
  { id: 'perf/google-fonts', severity: 'warn',
    message: 'Fonts loaded from Google servers (fonts.googleapis.com, fonts.gstatic.com).',
    fix: 'Host the font files on the site itself (woff2, @font-face). That saves the connections to two other servers before text can render, and the font can be preloaded.',
    detect: [
      // In markup and scripts the host counts as the start of a URL in an attribute or a string, not in a sentence that names it.
      { scope: 'raw', re: /\bfonts\.(?:googleapis|gstatic)\.com\b/i, unless: (m, text, i) => !/["'`(=]\s*(?:https?:)?\/\/$/i.test(text.slice(Math.max(0, i - 16), i)) },
      { scope: 'css', re: /\bfonts\.(?:googleapis|gstatic)\.com\b/i },
    ] },

  // ---------------- copy ----------------
  { id: 'copy/hype-word', severity: 'error',
    message: 'Hype word.',
    fix: 'Say what the product does, concretely: the task, the number, the result.',
    listWith: ['copy/soft-hype-word'],
    detect: [
      { scope: 'text', joined: true, re: (env) => langRe(env, LISTS.hypeDe, LISTS.hypeEn) },
    ] },
  { id: 'copy/soft-hype-word', severity: 'warn',
    message: 'Inflated word that usually hides a missing specific.',
    fix: 'Replace with the concrete claim (what changes, for whom, by how much) or delete. A word that is meant literally stays ("seamless gutters").',
    listWith: ['copy/hype-word'],
    detect: [
      { scope: 'text', joined: true, re: (env) => langRe(env, LISTS.softHypeDe, LISTS.softHypeEn) },
    ] },
  { id: 'copy/ai-phrase', severity: 'warn',
    message: 'Stock phrase typical of generated copy.',
    fix: 'Start with the reader\'s situation or the concrete offer; cut the throat-clearing.',
    detect: [
      { scope: 'text', joined: true, re: (env) => langRe(env, LISTS.aiPhraseDe, LISTS.aiPhraseEn) },
    ] },
  { id: 'copy/staccato-slogan', severity: 'warn',
    message: 'Slogan made of clipped sentences ("Plan better. Plan faster. Plan together.").',
    fix: 'One sentence that says what the reader gets, with a reason or a number.',
    detect: [
      // Three or more sentences of one to three words, or two that start with the same word.
      { scope: 'blocktext', check: (s) => {
        const m = /^\s*((?:\p{L}[\p{L}'’-]*(?:\s+\p{L}[\p{L}'’-]*){0,2}\s*[.!]\s*)+(?:\p{L}[\p{L}'’-]*(?:\s+\p{L}[\p{L}'’-]*){0,2})?)\s*$/u.exec(s);
        if (!m) return null;
        const parts = m[1].split(/[.!]/).map((x) => x.trim().split(/\s+/)).filter((x) => x[0]);
        if (parts.length < 2 || parts.some((w) => w.length === 1 && w[0].length < 4)) return null; // Mon. Tue. Wed., abbreviations
        const first = parts.map((w) => w[0].toLowerCase());
        const echo = parts[0].length > 1 && (first.every((w) => w === first[0]) || first.every((w) => /^(?:one|two|three|four|eine?|zwei|drei|vier)$/.test(w)));
        return parts.length >= 3 || echo ? s.search(/\S/) : null; } },
      { scope: 'text', re: /\b(?:built|made|designed|created|run) by (\p{L}{3,}),? for \1(?!\p{L})/iu },
      { scope: 'text', re: /(?<!\p{L})von (\p{L}{4,}?)n? für \1n?(?!\p{L})/iu },
    ] },
  { id: 'copy/numbered-label', severity: 'warn',
    message: 'Numbered labels ("01 / Service", "02 · Delivery") on content that has no order.',
    fix: 'Drop the numbers. Keep them only where the reader does the steps in that order.',
    detect: [{ scope: 'file', check: (f) => {
      const hits = f.blockText.filter((b) => /^\s*0\d\s*[/·|–—-]\s*\p{L}/u.test(b.text));
      const seen = (d) => hits.some((b) => b.text.trim().startsWith(d));
      return seen('01') && seen('02') ? hits[0].start + hits[0].text.search(/\S/) : null; } }] },
  { id: 'copy/greeting-headline', severity: 'warn',
    message: 'Greeting as a headline ("Welcome back").',
    fix: 'Lead with the most useful information or the next action, not a greeting.',
    detect: [{ scope: 'text', joined: true, ctx: ['heading', 'title'], re: wordRe(LISTS.greeting) }] },
  { id: 'copy/placeholder-content', severity: 'error',
    message: 'Placeholder content left in.',
    fix: 'Replace with real content from the brand profile or the user; never ship filler names or numbers.',
    detect: [
      { scope: 'text', joined: true, notCtx: ['placeholder'], re: wordRe(LISTS.placeholder) },
      // Acme as a name. ACME in capitals without a company form is the certificate protocol, acme in small letters a word.
      { scope: 'text', joined: true, notCtx: ['placeholder'], re: /(?<![\p{L}\p{N}])Acme(?![\p{L}\p{N}])(?!\.sh)/u },
      { scope: 'text', notCtx: ['placeholder'], re: /\[(?:X{1,3}|Y|N|Name|Company|Firma|Product|Produkt|Kunde|Client|City|Ort|Date|Datum|TBD|TODO|Insert[^\]\n]{0,30})\]/,
        unless: (m, s, i) => /(?:^|\n)\s*(?:[-*+]|\d+\.)\s*$/.test(s.slice(0, i)) },
      { scope: 'text', notCtx: ['placeholder'], re: /(?<![\d.,])123[.,]456(?!\d)|(?<![\w.-])[\w.-]+@example\.(?:com|org|net)\b/ },
    ] },
  { id: 'copy/marked-placeholder', severity: 'warn',
    message: 'Marked placeholder still open ([TEXT: …], [FACT: …] or [ALT: …]).',
    fix: 'Replace it with approved content from the brand profile or the user, or list it in the report as open.',
    mentionsOk: true,
    // A formatter may wrap a long placeholder: it may run over line breaks, not over an empty line.
    detect: [{ scope: 'text', check: (text) => [...text.matchAll(/\[(?:TEXT|FACT|ALT):(?:[^\]\n]|\n(?![ \t]*\n)){0,300}\]/g)].map((m) => {
      const shown = m[0].replace(/\s+/g, ' ');
      return { index: m.index, end: m.index + m[0].length, message: `Marked placeholder still open: ${shown.length > 60 ? `${shown.slice(0, 59)}…]` : shown}` };
    }) }] },
  { id: 'copy/unsourced-social-proof', severity: 'warn',
    message: 'Social proof claim without a visible source.',
    fix: 'Use only numbers listed in the brand profile facts, with source; otherwise remove the claim.',
    detect: [
      { scope: 'text', re: /\b(?:trusted|loved|used|chosen|relied on)\s+by\s+(?:over\s+|more than\s+)?\d[\d.,]*\s*[kKmM]?\+?/i },
      { scope: 'text', re: /\bjoin\s+(?:over\s+|more than\s+)?\d[\d.,]*\s*[kKmM]?\+?\s+\p{L}+/iu },
      { scope: 'text', re: /\d[\d.,]*\s*[kKmM]?\+\s+(?:happy\s+|satisfied\s+)?(?:customers|users|teams|companies|clients|kunden|nutzer)/i },
      { scope: 'text', re: /(?<![\p{L}])(?:über|mehr als|bereits)\s+\d[\d.,]*\+?\s+(?:zufriedene[n]?\s+|glückliche[n]?\s+)?(?:kunden|kund\p{L}*|nutzer\p{L}*|unternehmen|firmen|teams|mandanten)(?![\p{L}])/iu },
      { scope: 'text', re: /\b(?:5|five)[- ]stars?\b|★{4,}|⭐{3,}|\b5\s?\/\s?5\b|\b(?:5|fünf)\s+sterne/i },
    ] },
  { id: 'copy/emoji-in-ui', severity: 'warn',
    message: 'Emoji in a heading, button, link or label.',
    fix: 'Remove the emoji; use an icon from the project icon set if the element needs one.',
    detect: [{ scope: 'text', ctx: ['heading', 'button', 'link', 'label'], re: /(?![©®™\u2194-\u2199\u21A9\u21AA\u2122\u2139\u3030\u303D\u3297\u3299])\p{Extended_Pictographic}/u }] },
  { id: 'copy/sparkle-emoji', severity: 'warn',
    message: 'Sparkle emoji (✨), the signature of generated copy.',
    fix: 'Delete it.',
    detect: [{ scope: 'text', notCtx: ['heading', 'button', 'link', 'label'], re: /✨/u }] },
  { id: 'copy/exclamation', severity: 'warn',
    message: 'Exclamation mark in a heading or button.',
    fix: 'End with a period or nothing; let the content carry the energy.',
    detect: [{ scope: 'text', ctx: ['heading', 'button'], re: /!(?![=\w])/ }] },
  { id: 'copy/button-period', severity: 'warn',
    message: 'Button text ends with a period.',
    fix: 'Write button labels as verbs without end punctuation ("Send request").',
    detect: [{ scope: 'text', ctx: ['button'], re: /(?<![.…])\.\s*$/ }] },
  { id: 'copy/change-without-reference', severity: 'info',
    message: 'Percentage change without a reference ("+12%" compared to what?).',
    fix: 'Add the baseline and period ("+12% vs. Q1 2025") or drop the number.',
    detect: [{ scope: 'text', re: /(?<![\w.,])[+±\u2212-]\s?\d+(?:[.,]\d+)?\s?%/u,
      unless: (m, s, i) => /\b(?:vs\.?|versus|ggü\.?|gegenüber|compared|im vergleich|than|als|yoy|year[- ]over[- ]year|vorjahr|since|seit)/i.test(s.slice(i + m[0].length, i + m[0].length + 25)) }] },
  { id: 'copy/de-straight-quotes', severity: 'info', needs: 'lang de', when: (env) => env.lang === 'de', mentionsOk: true,
    message: 'Straight quotes in German prose.',
    fix: 'Use German quotation marks: „…“ (or »…« if the brand uses them).',
    detect: [{ scope: 'text', notCtx: ['attr'], re: /"[^"\n<>{}=]{2,120}"/ }] },
  // English only where the language is given: docs and code comments in English use straight apostrophes, site copy
  // does not. Only the apostrophe inside a word: quotes around a phrase are often delimiters in a copy file.
  { id: 'copy/en-straight-apostrophe', severity: 'info', needs: '--lang en', when: (env) => env.lang === 'en' && env.langSet, mentionsOk: true,
    message: 'Straight apostrophe in English prose.',
    fix: 'Use ’ (the baker’s, don’t).',
    detect: [{ scope: 'text', notCtx: ['attr'], re: /(?<=\p{L})'(?=\p{L})/u }] },

  // ---------------- brand (need --brand) ----------------
  { id: 'brand/banned-word', severity: 'error', when: (env) => !!env.brandRe.words,
    message: 'Word banned by the brand profile.', fix: 'Rephrase without it (see banned_words in the brand profile).',
    detect: [{ scope: 'text', joined: true, re: (env) => env.brandRe.words }] },
  { id: 'brand/banned-phrase', severity: 'error', when: (env) => !!env.brandRe.phrases,
    message: 'Phrase banned by the brand profile.', fix: 'Rephrase (see banned_phrases in the brand profile).',
    detect: [{ scope: 'text', joined: true, re: (env) => env.brandRe.phrases }] },
  { id: 'brand/claim-never', severity: 'error', when: (env) => !!env.brandRe.claims,
    message: 'Claim the brand never makes.', fix: 'Remove it; only state facts listed in the brand profile.',
    detect: [{ scope: 'text', joined: true, re: (env) => env.brandRe.claims }] },
  { id: 'brand/address-du', severity: 'error', needs: 'brand + lang de', when: (env) => env.lang === 'de' && env.brand?.address === 'sie',
    message: 'du-address, but the brand profile says address: Sie.', fix: 'Address the reader with Sie/Ihnen/Ihr.',
    detect: [{ scope: 'text', notCtx: ['placeholder'], re: new RegExp(`(?<!${WB})(?:[Dd]u|[Dd]ich|[Dd]ir|[Dd]ein(?:e|en|em|er|es)?|[Ee]uch|[Ee]uer|[Ee]ure[mnrs]?)(?!${WB})`, 'u') }] },
  { id: 'brand/address-sie', severity: 'warn', needs: 'brand + lang de', when: (env) => env.lang === 'de' && env.brand?.address === 'du',
    message: 'Sie-address, but the brand profile says address: du.', fix: 'Address the reader with du/dich/dein.',
    detect: [{ scope: 'text', re: new RegExp(`(?<![.!?:»"„“]\\s{0,3})(?<!^\\s{0,3})(?:Sie|Ihnen|Ihre[mnrs]?)(?!${WB})`, 'u') }] },
  { id: 'brand/gendering', severity: 'error', when: (env) => env.brand?.gendering === 'none',
    message: 'Gender form (:innen, *innen, _innen, Innen), but the brand profile says gendering: none.',
    fix: 'Use the forms the brand profile specifies.',
    detect: [{ scope: 'text', re: /\p{L}+(?:[:*_\/·]innen|(?<=\p{Ll})Innen)(?!\p{L})/u }] },
  { id: 'brand/off-palette-color', severity: 'warn', when: (env) => env.palette.length > 0,
    message: 'Color not in the brand palette.', fix: 'Use a palette color or its token (see colors in the brand profile).',
    detect: [
      { scope: 'decl', check: (d, b, f, env) => d.prop.startsWith('$') ? null : hexIn(d.value)
        .filter((h) => !inPalette(h.hex, env.palette)).map((h) => ({ index: d.valueIndex + h.index, message: `Color ${h.hex} is not in the brand palette.` })) },
      { scope: 'class', check: (s, env) => [...s.matchAll(/\[(#[0-9a-f]{3,8})\]/gi)]
        .filter((m) => !inPalette(m[1], env.palette)).map((m) => ({ index: m.index + 1, message: `Color ${m[1]} is not in the brand palette.` })) },
    ] },
  { id: 'brand/off-brand-font', severity: 'warn', when: (env) => env.fonts.length > 0,
    message: 'Font family not listed in the brand profile.', fix: 'Use a family from fonts in the brand profile.',
    detect: [{ scope: 'decl', check: (d, b, f, env) => {
      if (d.prop !== 'font-family') return null;
      // A face whose only source is local() gives an installed font a second name: the fallback face with size-adjust
      // that site-polish asks for, not another typeface.
      if (/@font-face/.test(b.chain) && b.decls.some((x) => x.prop === 'src' && /local\(/i.test(x.value) && !/url\(/i.test(x.value))) return null;
      const first = splitTop(d.value, ',')[0].trim().replace(/^['"]|['"]$/g, '').toLowerCase();
      if (!first || /^(?:var\(|inherit|initial|unset|revert|system-ui|sans-serif|serif|monospace|cursive|ui-|-apple-system|blinkmacsystemfont)/.test(first)) return null;
      return env.fonts.includes(first) ? null : { index: d.valueIndex, message: `Font "${first}" is not in the brand profile.` }; } }] },
  { id: 'brand/motion-none', severity: 'warn', when: (env) => env.brand?.motion === 'none',
    message: 'Animation, but the brand profile says motion: none.', fix: 'Remove the animation; show state changes instantly.',
    detect: [
      { scope: 'css', re: /@(?:-\w+-)?keyframes\b|(?<![\w-])animation(?:-name)?\s*:/ },
      { scope: 'class', re: /(?<![\w-])(?:[\w-]+:)*animate-(?!none\b)[\w-]+/ },
    ] },

  // ---------------- direction ----------------
  { id: 'direction/shape', severity: 'warn', needs: 'style position',
    when: (env) => env.style?.shape === 'sharp' || env.style?.shape === 'soft',
    message: 'Corner radius outside the confirmed shape.',
    fix: 'Use the radius of the confirmed shape (sharp: 0 to 2 px, soft: 3 to 10 px), or change the style position and have it confirmed again.',
    detect: [
      { scope: 'decl', check: (d, b, f, env) => {
        if (!RADIUS_PROP_RE.test(d.prop) || RADIUS_FULL_TOKEN_RE.test(d.prop)) return null;
        const max = STYLE_LIMITS.shape[env.style.shape];
        const r = radiusPx(d.value);
        return r > max ? { index: d.valueIndex, message: `Corner radius ${fmtPx(r)} with shape "${env.style.shape}" (up to ${max} px).` } : null; } },
    ] },
  { id: 'direction/type-contrast', severity: 'warn', needs: 'style position',
    when: (env) => env.style?.type_contrast === 'flat' || env.style?.type_contrast === 'medium',
    message: 'Largest font size outside the confirmed type contrast.',
    fix: 'Bring the largest size within the confirmed range (flat: up to 2 times body size, medium: up to 3.5 times), or change the style position and have it confirmed again.',
    detect: [
      { scope: 'file', check: (f, env) => {
        const max = STYLE_LIMITS.type_contrast[env.style.type_contrast];
        let body = 16, top = null;
        for (const b of f.blocks) for (const d of b.decls) {
          const v = fontSizeValue(d);
          const px = v === null ? null : fontSizePx(v);
          if (px === null) continue;
          if (d.prop === 'font-size' && /^(?:html|body|:root)(?:\s*,\s*(?:html|body|:root))*$/.test((b.sel || '').trim())) { body = px; continue; }
          if (!top || px > top.px) top = { px, index: d.valueIndex };
        }
        return top && top.px / body > max
          ? [{ index: top.index, message: `Largest font size ${fmtPx(top.px)} is ${(top.px / body).toFixed(1)} times body size with type contrast "${env.style.type_contrast}" (up to ${max}).` }] : null; } },
    ] },

  // ---------------- a11y ----------------
  { id: 'a11y/outline-none', severity: 'error',
    message: 'Focus outline removed without a replacement focus style.',
    fix: 'Keep the outline or add :focus-visible { outline: 2px solid <token>; outline-offset: 2px }.',
    detect: [
      { scope: 'block', check: (b, f) => {
        const d = b.decls.find(outlineGone);
        if (!d) return null;
        const styles = f.focusStyles || (f.focusStyles = focusStylesOf(f));
        const own = b.decls.some(focusStyle);
        const prefix = b.ancestors.filter((a) => !a.startsWith('@')).join(' ');
        const open = [];
        for (const part of b.sel === '[style]' ? ['*'] : splitTop(b.sel, ',')) {
          const full = `${prefix} ${part}`.trim().toLowerCase();
          if (!full || outlineNotNeeded(full)) continue;
          if (own && FOCUS_RE.test(dropNot(full))) continue; // the rule itself draws the replacement
          // A removal on a link or a form control needs a focus style for it. For a class or an id it cannot be said
          // what the element is, so any focus style in the file is taken as the replacement.
          const keys = selKeys(full), strict = INTERACTIVE_RE.test(dropNot(full).split(/[\s>+~]+/).pop());
          if (styles.some((st) => !st.size || !strict || relatedKeys(keys, st))) continue;
          open.push(part.trim());
        }
        if (!open.length) return null;
        return styles.length ? { index: d.index, message: `Focus outline removed on ${open.join(', ')}; the focus styles in this file are for other selectors.` } : d.index; } },
      { scope: 'class', check: (s) => {
        // With or without a variant: outline-none, focus:outline-none, focus-visible:outline-0.
        const m = /(?<![\w:-])(?:[^\s"'`:]+:)*!?outline-(?:none|hidden|0)(?![\w-])/.exec(s);
        // A replacement is a focus style that shows something: not the removal itself, nor ring-0, border-0 or shadow-none.
        return m && !/(?:focus|focus-visible|focus-within)\]?:(?:[\w-]+:)*!?(?!(?:outline-(?:none|hidden|0)|ring-0|border-(?:0|none)|shadow-none)(?![\w-]))(?:ring|outline|border|shadow)/.test(s) ? m.index : null; } },
    ] },
  { id: 'a11y/zoom-disabled', severity: 'error',
    message: 'Pinch zoom disabled (user-scalable=no / maximum-scale=1).',
    fix: 'Use <meta name="viewport" content="width=device-width, initial-scale=1">.',
    detect: [{ scope: 'raw', re: /user-scalable\s*=\s*(?:no|0)\b|maximum-scale\s*=\s*1(?:\.0+)?(?![\d.])/i, unless: (m, text, i, f) => !inViewport(text, i, f) }] },
  { id: 'a11y/img-alt', severity: 'error',
    message: 'Image without alt text.',
    fix: 'Add alt describing the content, or alt="" if purely decorative.',
    detect: [{ scope: 'markup', check: (f) => f.marks.imgNoAlt }] },
  { id: 'a11y/nav-menu-role', severity: 'warn',
    message: 'Links in <nav> with application menu roles (menu, menubar, menuitem).',
    fix: 'Remove the roles; use a list of links, and a <button aria-expanded> for each submenu. Keep them only with the full arrow-key pattern of the ARIA menubar, and then disable this line with the reason.',
    detect: [{ scope: 'markup', check: (f) => f.marks.navMenuRole }] },
  { id: 'a11y/nav-hash-toggle', severity: 'warn',
    message: 'Submenu in <nav> opened by a link that goes nowhere (href="#").',
    fix: 'Use <button type="button" aria-expanded="false"> as the trigger. If the parent item has its own page, keep that link and put the button next to it.',
    detect: [{ scope: 'markup', check: (f) => f.marks.navHashToggle }] },
  { id: 'a11y/hover-only-submenu', severity: 'info',
    message: 'Submenu shown on :hover, with no keyboard or open state in this file.',
    fix: 'Open the submenu with a <button aria-expanded> and style the open state; hover may stay as an extra. Ignore this if the open state is in another file.',
    detect: [
      { scope: 'block', check: (b, f) => {
        if (!b.chain.split(',').some((s) => SUBMENU_HOVER_RE.test(s.trim()))) return null;
        const d = b.decls.find((x) => (x.prop === 'display' && x.value !== 'none') || (x.prop === 'visibility' && x.value === 'visible') || (x.prop === 'opacity' && parseFloat(x.value) > 0));
        return d && !SUBMENU_OPEN_RE.test(f.css) ? d.index : null; } },
    ] },
  { id: 'a11y/vague-link-text', severity: 'warn',
    message: 'Vague link text ("Click here", "Hier klicken").',
    fix: 'Make the link text name the destination ("Download the price list").',
    detect: [
      { scope: 'text', re: /\b(?:click here|klicken sie hier|hier klicken)\b/i },
      { scope: 'text', ctx: ['link'], re: /^\s*(?:here|hier|click|klick)\s*[.:]?\s*$/i },
    ] },

  // ---------------- adapter: acss ----------------
  { id: 'acss/raw-px', severity: 'warn', adapter: 'acss',
    message: 'Raw px value in an ACSS project.',
    fix: 'Use an ACSS token (spacing/text/radius variable) or wrap one-offs in to-rem().',
    detect: [{ scope: 'decl', check: (d) => { const p = pxIn(d); return p.length ? { index: p[0].index, message: `Raw px value ${p[0].value}px.` } : null; } }] },
  { id: 'acss/hardcoded-hex', severity: 'warn', adapter: 'acss',
    message: 'Hardcoded hex color in component CSS.',
    fix: 'Use the ACSS color tokens of the project palette instead of hex values.',
    detect: [{ scope: 'decl', check: (d) => /^(?:--|\$)/.test(d.prop) ? null : hexIn(d.value).map((h) => d.valueIndex + h.index) }] },
  { id: 'acss/bg-var-in-class', severity: 'warn', adapter: 'acss',
    message: 'background: var(--bg-…) inside an own class.',
    fix: 'Put the bg--* utility class on the element so ACSS color relationships (text, links, buttons) follow.',
    detect: [{ scope: 'decl', check: (d) => /^background(?:-color)?$/.test(d.prop) && /^var\(\s*--bg-/.test(d.value.trim()) ? d.valueIndex : null }] },
  { id: 'acss/max-width-media', severity: 'info', adapter: 'acss',
    message: 'max-width media query (desktop-first).',
    fix: 'Write mobile-first: base styles stacked, then @media (width >= to-rem(…)).',
    detect: [{ scope: 'css', re: /@media[^{;]*\bmax-width\b/ }] },

  // ---------------- adapter: tailwind ----------------
  { id: 'tailwind/purple-gradient', severity: 'warn', adapter: 'tailwind',
    message: 'Gradient utility with purple/violet/fuchsia/indigo stops.',
    fix: 'Use a flat brand color or a gradient within one brand family defined in the theme.',
    detect: [{ scope: 'class', check: (s) => {
      if (!/(?<![\w-])bg-(?:gradient-to|linear-to|linear|radial|conic)/.test(s)) return null;
      const m = /(?<![\w-])(?:from|via|to)-(?:purple|violet|fuchsia|indigo)-\d/.exec(s);
      return m ? m.index : null; } }] },
  { id: 'tailwind/rounded-overuse', severity: 'info', adapter: 'tailwind',
    message: 'rounded-2xl/rounded-3xl used everywhere.',
    fix: 'Define one radius scale in the theme and vary it by element size.',
    detect: [{ scope: 'file', check: (f, env) => {
      const hits = [];
      for (const s of f.classSegs) for (const m of s.text.matchAll(/(?<![\w-])(?:[\w-]+:)*rounded-(?:2xl|3xl)(?![\w-])/g)) hits.push(s.start + m.index);
      return hits.length > env.t.rounded ? [{ index: hits[0], message: `rounded-2xl/3xl used ${hits.length} times in this file.` }] : null; } }] },
  { id: 'tailwind/shadow-2xl', severity: 'info', adapter: 'tailwind',
    message: 'shadow-2xl (heavy floating-card shadow).',
    fix: 'Use a small neutral shadow or a border; reserve large shadows for overlays.',
    detect: [{ scope: 'class', re: /(?<![\w-])(?:[\w-]+:)*shadow-2xl(?![\w-])/ }] },
  { id: 'tailwind/arbitrary-value', severity: 'warn', adapter: 'tailwind',
    message: 'Arbitrary px value in a utility (e.g. p-[13px]).',
    fix: 'Use the theme scale; extend the theme if the value is a real, repeated need.',
    detect: [{ scope: 'class', re: /(?<![\w-])(?:[\w-]+:)*-?[a-z][\w-]*-\[-?\d*\.?\d+px\](?![\w-])/ }] },
  { id: 'tailwind/uppercase-tracking', severity: 'warn', adapter: 'tailwind',
    message: 'uppercase combined with tracking-wide*.',
    fix: 'Use sentence case; if uppercase is required, drop the wide tracking.',
    detect: [{ scope: 'class', check: upperTrackingClass }] },
];

// Meta findings emitted by the engine itself.
const META_RULES = {
  'file/minified-skipped': { severity: 'info', message: 'Minified or generated code skipped.', fix: 'Lint the source file instead; break a hand-written line that is this long.' },
  'file/read-error': { severity: 'info', message: 'File could not be read.', fix: 'Check permissions and encoding.' },
  'direction/not-confirmed': { severity: 'warn', message: 'Direction is not confirmed: confirmed_by is empty.', fix: 'Have the user confirm the direction and the skeleton, then enter who confirmed it and when. Until then only the rough drafts of variants are styled from it.' },
  'file/unknown-directive': { severity: 'warn', message: 'Directive with text that is no rule id or group.', fix: 'Use rule ids or groups from --list-rules (copy/hype-word, copy/*, copy), or no id for all rules; put the reason after "--".' },
};
const MAX_LINE = 2000; // CSS and script lines longer than this count as minified or generated code

// ---------------------------------------------------------------------------
// Constants used by detectors
// ---------------------------------------------------------------------------
const LOADING_RE = /load|spin|skeleton|progress|busy|pending|shimmer|placeholder/i;
const TIME_RE = /^-?\d*\.?\d+m?s$/;
const EASING_RE = /^(?:ease|ease-in|ease-out|ease-in-out|linear|step-start|step-end|cubic-bezier\(.*\)|steps\(.*\)|linear\(.*\))$/;
const LAYOUT_PROPS = /^(?:width|height|max-height|min-height|max-width|min-width|top|left|right|bottom|inset)$/;
// a11y/outline-none: what takes the outline away, what draws a focus style, and which selectors belong together.
const FOCUS_RE = /:focus(?:-visible|-within)?(?![\w-])/;
const INTERACTIVE_RE = /^(?:a|button|input|select|textarea|summary)(?![\w-])/;
const NO_VALUE_RE = /^(?:none|0(?:px|r?em)?|transparent|unset|initial|inherit|revert)$/i;
const outlineGone = (d) => (/^outline(?:-style)?$/.test(d.prop) && /^(?:none|0)\b/i.test(d.value.trim()))
  || (d.prop === 'outline-width' && /^0(?:px|r?em)?$/i.test(d.value.trim()))
  || (d.prop === 'outline-color' && /^transparent$/i.test(d.value.trim()));
// A declaration that draws something: an outline, a shadow, a border or an underline. Their removal draws nothing, and
// an outline in transparent is seen in forced colors only.
const focusStyle = (d) => {
  const v = d.value.trim();
  if (NO_VALUE_RE.test(v)) return false;
  if (d.prop === 'outline') return !/^(?:none|0)\b/i.test(v) && !/\btransparent\b/i.test(v);
  return /^(?:outline-(?:style|width|color)|box-shadow|border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?(?:-(?:color|width|style))?|text-decoration(?:-(?:line|color|thickness))?)$/.test(d.prop);
};
// A selector without its :not(…) parts: what stands in them is what the rule does not apply to.
function dropNot(sel) {
  let out = '';
  for (let i = 0; i < sel.length;) {
    if (!sel.startsWith(':not(', i)) { out += sel[i++]; continue; }
    for (let depth = 0; i < sel.length; i++) {
      if (sel[i] === '(') depth++;
      else if (sel[i] === ')' && --depth === 0) { i++; break; }
    }
  }
  return out;
}
// What a selector names: element types, classes, ids and attribute names (lower case, without html and body).
function selKeys(sel) {
  const keys = new Set();
  for (const m of dropNot(sel).replace(/\[\s*([\w-]+)[^\]]*\]/g, ' [$1] ').matchAll(/\[[\w-]+\]|[.#][\w-]+|(?<![\w.#:-])[a-z][\w-]*(?![\w-]*\()/g)) keys.add(m[0]);
  keys.delete('html'); keys.delete('body');
  return keys;
}
// Two selectors belong together when they name the same thing, or classes of one family (.btn and .btn--primary).
const relatedKeys = (a, b) => [...a].some((k) => b.has(k) || (k[0] === '.' && [...b].some((x) => x[0] === '.' && [`${k}-`, `${k}_`].some((p) => x.startsWith(p)) || k[0] === '.' && x[0] === '.' && [`${x}-`, `${x}_`].some((p) => k.startsWith(p)))));
// A removal that takes nothing from someone who uses the keyboard: where the browser shows no focus ring anyway
// (:focus:not(:focus-visible)), on an element that only a script can focus (tabindex="-1", the main area a skip link
// leads to, a heading), and while the pointer is on the element (:hover, :active).
const outlineNotNeeded = (sel) => /:not\(\s*:focus-visible\s*\)/.test(sel)
  || /\[\s*tabindex\s*=\s*["']?-1["']?\s*\]/.test(sel)
  || /(?:^|[\s>+~])(?:main|body|html|h[1-6])(?:\[[^\]]*\])*(?::focus(?:-visible)?)+$/.test(sel)
  || (/:(?:hover|active)(?![\w-])/.test(sel) && !FOCUS_RE.test(dropNot(sel)));
// The focus rules of a file that draw something, each as the set of what its selector names (empty: for every element).
function focusStylesOf(f) {
  const out = [];
  for (const b of f.blocks) {
    if (b.sel === '[style]' || !b.decls.some(focusStyle)) continue;
    const prefix = b.ancestors.filter((a) => !a.startsWith('@')).join(' ');
    for (const part of splitTop(b.sel, ',')) {
      const full = `${prefix} ${part}`.trim().toLowerCase();
      if (FOCUS_RE.test(dropNot(full))) out.push(selKeys(full));
    }
  }
  return out;
}
// A viewport setting counts on the viewport meta tag, and in a script on a line that reads like its content.
// A comment or a sentence that names the setting is no viewport.
function inViewport(text, i, f) {
  const lt = text.lastIndexOf('<', i);
  if (lt > text.lastIndexOf('>', i)) {
    const end = text.indexOf('>', i);
    const tag = text.slice(lt, end < 0 ? text.length : end);
    if (/^<meta\b/i.test(tag) && /\bname\s*=\s*["']?viewport\b/i.test(tag)) return true;
  }
  if (f.kind !== 'script') return false;
  const to = text.indexOf('\n', i);
  return /\b(?:width\s*=\s*device-width|initial-scale\s*=)/i.test(text.slice(text.lastIndexOf('\n', i) + 1, to < 0 ? text.length : to));
}
const EXT_KIND = {
  css: 'css', scss: 'css', less: 'css',
  html: 'markup', htm: 'markup', vue: 'markup', svelte: 'markup', php: 'markup',
  js: 'script', jsx: 'script', ts: 'script', tsx: 'script', mjs: 'script', cjs: 'script',
  md: 'md', mdx: 'md', json: 'json', txt: 'txt',
};
const DEFAULT_EXTS = new Set(['html', 'htm', 'css', 'scss', 'js', 'jsx', 'ts', 'tsx', 'vue', 'svelte', 'php', 'md', 'mdx', 'json', 'txt']);
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'vendor', '.next', '.nuxt', '.svelte-kit', 'coverage', '.cache', 'website-builder', '_site', 'out', 'storybook-static']); // website-builder/: toolkit data (profile, audits quoting tells); folders whose name starts with a dot are skipped as well
const SKIP_FILES = new Set(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'composer.lock', '.slop-lint.json']);
const SEV_RANK = { info: 1, warn: 2, error: 3 };

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
// "li:hover > ul", "li:hover .sub-menu": the hovered item reveals a list or a panel named like a submenu.
const SUBMENU_HOVER_RE = /:hover\b[^,]*[\s>+~](?:(?:ul|ol)(?![\w-])|[\w-]*\.[\w-]*(?:sub-?menu|dropdown)[\w-]*)[^\s>+~]*$/i;
const SUBMENU_OPEN_RE = /:focus-within|aria-expanded|:popover-open|\[open\]|\.(?:is-|--)?(?:open|active|expanded)\b|-(?:open|expanded)\b/i;
// Word lists exist for German and English; any other language gets none of them.
function langRe(env, de, en) { return env.lang === 'de' ? wordRe(de) : env.lang === 'en' ? wordRe(en) : null; }
function wordRe(list, flags = 'iu') {
  const parts = (list || []).filter(Boolean);
  return parts.length ? new RegExp(`(?<!${WB})(?:${parts.join('|')})(?!${WB})`, flags) : null;
}
function esc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function phraseRe(list) {
  return wordRe((list || []).map((p) => String(p).trim()).filter(Boolean).map((p) => esc(p).replace(/\s+/g, '\\s+')));
}
function blank(s) { return s.replace(/[^\n]/g, ' '); }
function maskRe(s, re) { return s.replace(re, (m) => blank(m)); }
function globalize(re) { return re.flags.includes('g') ? new RegExp(re.source, re.flags) : new RegExp(re.source, re.flags + 'g'); }
function* matchAll(re, s) {
  const g = globalize(re);
  let m;
  while ((m = g.exec(s))) { yield m; if (m[0] === '') g.lastIndex++; }
}
function splitTop(s, sep) {
  const out = []; let depth = 0, q = null, cur = '';
  for (const ch of s) {
    if (q) { if (ch === q) q = null; cur += ch; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '(') depth++; else if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && (sep === ' ' ? /\s/.test(ch) : ch === sep)) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return sep === ' ' ? out.filter((x) => x !== '') : out;
}
function lenToEm(v) {
  const m = /^(-?\d*\.?\d+)(em|rem|px)?$/.exec(v);
  if (!m) return null;
  const n = parseFloat(m[1]);
  return m[2] === 'px' ? n / 16 : m[2] ? n : (n === 0 ? 0 : null);
}
function isSmallFontSize(v) {
  v = v.trim().toLowerCase();
  const m = /^(\d*\.?\d+)(px|rem|em)$/.exec(v);
  if (m) return m[2] === 'px' ? parseFloat(m[1]) <= 20 : parseFloat(m[1]) <= 1.25;
  return /^(?:small|smaller|x-small|xx-small|medium)$/.test(v) || /var\(\s*--(?:text|font-size|fs)-(?:xs|s|m|sm|base|small|body)\b/.test(v);
}
function pxIn(d) {
  const out = [];
  for (const m of matchAll(/(?<![\w.#-])(-?\d*\.?\d+)px\b/, d.value)) {
    const n = Math.abs(parseFloat(m[1]));
    if (n <= 1) continue;
    const before = d.value.slice(0, m.index);
    const open = before.lastIndexOf('to-rem(');
    if (open !== -1 && before.indexOf(')', open) === -1) continue;
    if (inVarFallback(d.value, m.index)) continue; // var(--token, 1366px): the token is in use, the px only stands in
    out.push({ value: m[1], index: d.valueIndex + m.index });
  }
  return out;
}
// Is position `at` inside the fallback of a var() (after its first comma), at any depth?
function inVarFallback(v, at) {
  const stack = [];
  for (let i = 0; i < at; i++) {
    if (v[i] === '(') stack.push({ name: (/([\w-]*)$/.exec(v.slice(0, i))[1] || '').toLowerCase(), comma: false });
    else if (v[i] === ')') stack.pop();
    else if (v[i] === ',' && stack.length && stack[stack.length - 1].name === 'var') stack[stack.length - 1].comma = true;
  }
  return stack.some((f) => f.name === 'var' && f.comma);
}
function hexIn(v) {
  return [...v.matchAll(/#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![0-9a-z_-])/gi)].map((m) => ({ hex: m[0], index: m.index }));
}
function upperTrackingClass(s) {
  const m = /(?<![\w-])(?:[\w-]+:)*uppercase(?![\w-])/.exec(s);
  return m && /(?<![\w-])(?:[\w-]+:)*tracking-(?:wide|wider|widest|\[0?\.\d+(?:em|rem)\]|\[\d+px\])(?![\w-])/.test(s) ? m.index : null;
}

// ---- color ----
const NAMED_COLORS = {
  purple: '#800080', violet: '#ee82ee', indigo: '#4b0082', fuchsia: '#ff00ff', magenta: '#ff00ff', blueviolet: '#8a2be2',
  mediumpurple: '#9370db', darkviolet: '#9400d3', rebeccapurple: '#663399', blue: '#0000ff', royalblue: '#4169e1',
  dodgerblue: '#1e90ff', deepskyblue: '#00bfff', cyan: '#00ffff', aqua: '#00ffff', pink: '#ffc0cb', hotpink: '#ff69b4',
  deeppink: '#ff1493', red: '#ff0000', orange: '#ffa500', yellow: '#ffff00', green: '#008000', lime: '#00ff00', teal: '#008080',
};
const COLOR_TOKEN_RE = new RegExp(`#[0-9a-f]{3,8}(?![0-9a-z])|(?:rgba?|hsla?|oklch)\\([^()]*\\)|\\b(?:${Object.keys(NAMED_COLORS).join('|')})\\b`, 'gi');
function hexToRgb(hex) {
  let h = hex.replace('#', '').toLowerCase();
  if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/.test(h)) return null;
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
}
function num(v, scale = 1) { return v.endsWith('%') ? (parseFloat(v) / 100) * scale : parseFloat(v); }
// Style position: where a piece sits on the style axes (site-direction). Read from --direction or the brand profile.
const STYLE_AXES = {
  density: ['airy', 'regular', 'dense'],
  type_contrast: ['flat', 'medium', 'strong'],
  shape: ['sharp', 'soft', 'round'],
  color_budget: ['one-accent', 'two-families', 'colorful'],
  imagery: ['photo', 'illustration', 'type-only'],
};
// Upper bounds the linter can check in CSS: corner radius in px, largest font size as a multiple of body size.
const STYLE_LIMITS = { shape: { sharp: 2, soft: 10 }, type_contrast: { flat: 2, medium: 3.5 } };
const RADIUS_PROP_RE = /^(?:(?:-webkit-)?border(?:-(?:top|bottom|start|end)-(?:left|right|start|end))?-radius|--(?:[\w-]+-)?radius(?:-[\w-]+)?)$/;
// Tokens that are meant to be fully round (avatars, dots) are not part of the shape.
const RADIUS_FULL_TOKEN_RE = /^--.*(?:full|pill|round|circle)/;
const fmtPx = (v) => `${Math.round(v * 10) / 10} px`;
// Reads a style position; returns { style } or { error }. Empty values mean "not set".
function parseStyle(raw) {
  const style = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { style };
  for (const [axis, allowed] of Object.entries(STYLE_AXES)) {
    const v = raw[axis] ?? raw[axis.replace('_', '-')];
    if (v === undefined || v === null || v === '') continue;
    const s = String(v).trim().toLowerCase();
    if (!allowed.includes(s)) return { error: `style.${axis}: "${v}" is not one of ${allowed.join(', ')}` };
    style[axis] = s;
  }
  return { style };
}
// Largest literal corner radius in a value, in px (rem and em counted as 16 px). Percentages, var() and calc() are skipped.
function radiusPx(value) {
  let max = 0;
  for (const tok of value.split(/[\s/]+/)) {
    const m = /^(\d*\.?\d+)(px|rem|em)$/i.exec(tok);
    if (m) max = Math.max(max, parseFloat(m[1]) * (m[2].toLowerCase() === 'px' ? 1 : 16));
  }
  return max;
}
// A font size in px: the maximum of a clamp(), or a px or rem literal. Relative sizes (em, %) and var() give null.
function fontSizePx(value) {
  const c = clampRange(value);
  if (c) return c.max;
  const m = /^(\d*\.?\d+)(px|rem)$/i.exec(value.trim());
  return m ? parseFloat(m[1]) * (m[2].toLowerCase() === 'px' ? 1 : 16) : null;
}
// Custom properties that hold a font size: --text-xl, --font-size-h1, --fs-2, --h1.
const TYPE_TOKEN_RE = /^--(?:[\w-]+-)?(?:text|font-size|fs|h[1-6])(?:-[\w-]+)?$/;
// ...but not their neighbours: --text-width, --h1-margin, --hero-text-gap hold other things.
const NOT_SIZE_TOKEN_RE = /(?:^|-)(?:margin|padding|gap|width|height|shadow|color|colour|weight|spacing|leading|lh|line|family|align|indent|decoration|transform|wrap|radius|opacity|offset|stroke|space|ratio|scale)(?:-|$)/;
const isTypeToken = (prop) => TYPE_TOKEN_RE.test(prop) && !NOT_SIZE_TOKEN_RE.test(prop.slice(2));
// The value that holds the font size of a declaration: the value itself, or the size part of a font shorthand. Null if the property is not about font size.
function fontSizeValue(d) {
  if (d.prop === 'font-size' || isTypeToken(d.prop)) return d.value;
  if (d.prop !== 'font') return null;
  for (const tok of splitTop(d.value, ' ')) {
    const head = splitTop(tok, '/')[0];
    if (/^clamp\(/i.test(head) || /^\d*\.?\d+(?:px|rem)$/i.test(head)) return head;
  }
  return null;
}
// Min and max of the first clamp() in a value, in px (rem and em counted as 16 px), or null.
function clampRange(value) {
  const at = value.search(/\bclamp\(/i);
  if (at < 0) return null;
  let depth = 0, end = -1;
  for (let i = value.indexOf('(', at); i < value.length; i++) {
    if (value[i] === '(') depth++;
    else if (value[i] === ')' && --depth === 0) { end = i; break; }
  }
  if (end < 0) return null;
  const parts = splitTop(value.slice(value.indexOf('(', at) + 1, end), ',').map((x) => x.trim());
  if (parts.length !== 3) return null;
  const px = (v) => { const m = /^(\d*\.?\d+)(rem|em|px)$/i.exec(v); return m ? parseFloat(m[1]) * (m[2].toLowerCase() === 'px' ? 1 : 16) : null; };
  const min = px(parts[0]), max = px(parts[2]);
  return min && max ? { min, max } : null;
}
function hslFam(h, s, l) {
  if (s < 0.15 || l < 0.1 || l > 0.94) return 'neutral';
  if (h < 15 || h >= 345) return 'red';
  if (h < 45) return 'orange';
  if (h < 70) return 'yellow';
  if (h < 165) return 'green';
  if (h < 195) return 'cyan';
  if (h < 250) return 'blue';
  if (h < 295) return 'purple';
  return 'pink';
}
// Returns { fam, sat (0..1), a } or null.
function parseColor(tok) {
  const t = tok.trim().toLowerCase();
  let rgb = null;
  if (t.startsWith('#')) rgb = hexToRgb(t);
  else if (NAMED_COLORS[t]) rgb = hexToRgb(NAMED_COLORS[t]);
  else if (t.startsWith('rgb')) {
    const p = t.slice(t.indexOf('(') + 1, -1).split(/[\s,/]+/).filter(Boolean);
    if (p.length >= 3) rgb = { r: num(p[0], 255), g: num(p[1], 255), b: num(p[2], 255), a: p[3] ? num(p[3]) : 1 };
  } else if (t.startsWith('hsl')) {
    const p = t.slice(t.indexOf('(') + 1, -1).split(/[\s,/]+/).filter(Boolean);
    if (p.length >= 3) { const s = num(p[1]) / (p[1].endsWith('%') ? 1 : 100), l = num(p[2]) / (p[2].endsWith('%') ? 1 : 100);
      return { fam: hslFam(parseFloat(p[0]) % 360, s, l), sat: s, a: p[3] ? num(p[3]) : 1 }; }
  } else if (t.startsWith('oklch')) {
    const p = t.slice(t.indexOf('(') + 1, -1).split(/[\s/]+/).filter(Boolean);
    if (p.length >= 3) {
      const L = num(p[0]), C = parseFloat(p[1]), H = parseFloat(p[2]);
      let fam = 'neutral';
      if (C >= 0.03 && L > 0.1 && L < 0.97) {
        fam = H < 20 || H >= 345 ? 'pink' : H < 50 ? 'red' : H < 85 ? 'orange' : H < 115 ? 'yellow' : H < 175 ? 'green'
          : H < 225 ? 'cyan' : H < 280 ? 'blue' : H < 320 ? 'purple' : 'pink';
      }
      return { fam, sat: Math.min(1, C / 0.2), a: p[3] ? num(p[3]) : 1 };
    }
  }
  if (!rgb) return null;
  const r = rgb.r / 255, g = rgb.g / 255, b = rgb.b / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const dlt = max - min;
    s = l > 0.5 ? dlt / (2 - max - min) : dlt / (max + min);
    h = max === r ? (g - b) / dlt + (g < b ? 6 : 0) : max === g ? (b - r) / dlt + 2 : (r - g) / dlt + 4;
    h *= 60;
  }
  return { fam: hslFam(h, s, l), sat: s, a: rgb.a };
}
function colorsIn(v) { return [...v.matchAll(COLOR_TOKEN_RE)].map((m) => parseColor(m[0])).filter(Boolean); }
function glowCheck(d, env) {
  let layers = [];
  if (d.prop === 'box-shadow' || d.prop === 'text-shadow') layers = splitTop(d.value, ',');
  for (const m of d.value.matchAll(/drop-shadow\(((?:[^()]|\([^()]*\))*)\)/g)) layers.push(m[1]);
  for (const layer of layers) {
    const cols = [...layer.matchAll(COLOR_TOKEN_RE)];
    if (!cols.length) continue;
    const c = parseColor(cols[0][0]);
    if (!c || c.fam === 'neutral' || c.sat < 0.4 || c.a < 0.2) continue;
    const lens = layer.replace(COLOR_TOKEN_RE, ' ').split(/\s+/).filter((t) => /^-?\d*\.?\d+(px|rem|em)?$/.test(t))
      .map((t) => { const e = lenToEm(t); return e === null ? 0 : e * 16; });
    if ((lens[2] || 0) >= env.t.glowBlurPx) return d.valueIndex;
  }
  return null;
}
function normHex(h) { const c = hexToRgb(h); return c ? c : null; }
function inPalette(hex, palette) {
  const c = normHex(hex);
  if (!c) return true;
  const pc = parseColor(hex);
  if (pc && (pc.fam === 'neutral' || pc.sat < 0.12)) return true; // near-neutrals are allowed
  return palette.some((p) => Math.abs(p.r - c.r) <= 4 && Math.abs(p.g - c.g) <= 4 && Math.abs(p.b - c.b) <= 4);
}
function brandHasFamily(brand, fam) {
  return !!brand && (brand._hex || []).some((h) => parseColor(h)?.fam === fam);
}

// ---------------------------------------------------------------------------
// Minimal YAML subset parser (front matter): maps, lists, [..] and {..} (also over several lines),
// > and | block scalars, quoted and plain scalars, # comments
// ---------------------------------------------------------------------------
// Removes the comment of a line. st carries the bracket depth and the last character from line to line inside [..] or {..}.
function stripYamlComment(line, st = { depth: 0, prev: '' }) {
  if (!st.depth) st.prev = '';
  // lead: 0 while only blanks came, 1 after the dashes of list items ("- - "), 2 after anything else.
  let q = null, end = line.length, lead = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '\\' && q === '"') i++;
      else if (ch === q && q === "'" && line[i + 1] === "'") i++;
      else if (ch === q) { q = null; st.prev = ch; }
      continue;
    }
    if (/\s/.test(ch)) continue;
    const first = lead === 0, gap = i > 0 && /\s/.test(line[i - 1]);
    // A value starts after "key: ", after the dash of a list item, and inside brackets after "[", "{", "," or ":".
    const valueStart = st.depth ? '[{,:'.includes(st.prev) : (st.prev === ':' && gap) || lead === 1;
    if (ch === '#' && (i === 0 || gap)) {
      // "hex: #1E4D3A" is a value. Every other " #" starts a comment, also "#decade-old rule" behind a value.
      if (!(valueStart && /^#[0-9a-fA-F]+(?=\s*$|\s+#|\s*[,\]}])/.test(line.slice(i)))) { end = i; break; }
    } else if ((ch === '"' || ch === "'") && (valueStart || first)) q = ch;
    else if ((ch === '[' || ch === '{') && (st.depth || valueStart || first)) st.depth++;
    else if ((ch === ']' || ch === '}') && st.depth) st.depth--;
    st.prev = ch;
    lead = ch === '-' && lead < 2 && /\s/.test(line[i + 1] || '') ? 1 : 2;
  }
  st.quote = !!q;
  return line.slice(0, end).trimEnd();
}
// Splits the inside of [..] or {..} at its commas. A quote counts only where a value starts, so "it's" stays one piece.
function splitFlow(s) {
  const out = [];
  let depth = 0, q = null, cur = '', prev = ',';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      cur += ch;
      if ((ch === '\\' && q === '"' && i + 1 < s.length) || (ch === q && q === "'" && s[i + 1] === "'")) cur += s[++i];
      else if (ch === q) { q = null; prev = ch; }
      continue;
    }
    if ((ch === '"' || ch === "'") && '[{,:'.includes(prev)) q = ch;
    else if ('[{('.includes(ch)) depth++;
    else if (']})'.includes(ch)) depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) { out.push(cur); cur = ''; prev = ','; continue; }
    cur += ch;
    if (!/\s/.test(ch)) prev = ch;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter((x) => x !== '');
}
function yamlScalar(s, strict) {
  s = s.trim();
  if (s === '') return null;
  if (s.length > 1 && s[0] === '"' && s.endsWith('"')) return s.slice(1, -1).replace(/\\(["\\])/g, '$1');
  if (s.length > 1 && s[0] === "'" && s.endsWith("'")) return s.slice(1, -1).replace(/''/g, "'");
  if (s[0] === '[' && s.endsWith(']')) return splitFlow(s.slice(1, -1)).map((x) => yamlScalar(x, strict));
  if (s[0] === '{' && s.endsWith('}')) {
    const o = {};
    for (const part of splitFlow(s.slice(1, -1))) {
      const m = /^("[^"]*"\s*|'[^']*'\s*|[^:]*):([\s\S]*)$/.exec(part), key = m ? m[1].trim() : '';
      if (key) o[key.replace(/^['"]|['"]$/g, '')] = yamlScalar(m[2], strict);
      else if (strict) throw new Error(`cannot place "${part}" inside { }`);
    }
    return o;
  }
  if (strict && /^["'[{]/.test(s)) throw new Error(`"${s[0]}" is not closed, or text follows after it closes`);
  if (/^(true|false)$/i.test(s)) return s.toLowerCase() === 'true';
  if (/^(null|~)$/i.test(s)) return null;
  if (/^-?\d+(\.\d+)?$/.test(s) && !/^-?0\d/.test(s)) return parseFloat(s); // 001122 stays text: it may be a hex color
  return s;
}
// A list item written as "- key: value" on one line carries its text as written under this key.
const YAML_TEXT = Symbol('text');
// strict: a line that fits nowhere ends with an error that names the line (firstLine is the number of the first line of src);
// without it such a line is skipped.
function parseYaml(src, strict = false, firstLine = 1) {
  const fail = (n, msg) => { throw new Error(`line ${n}: ${msg}`); };
  const clip = (s) => (s.length > 60 ? `${s.slice(0, 60)}…` : s);
  const indent = (l) => l.match(/^ */)[0].length;
  const raw = src.split(/\r?\n/).map((l) => l.replace(/^\t+/, (m) => '  '.repeat(m.length)));
  const L = [];
  for (let k = 0; k < raw.length; k++) {
    const n = firstLine + k, st = { depth: 0, prev: '' };
    const t = stripYamlComment(raw[k], st);
    if (!t.trim() || /^(?:---|\.\.\.)$/.test(t)) continue;
    const e = { ind: indent(t), s: t.trim(), n };
    if (st.depth && !st.quote) {
      // [..] or {..} that closes on a later line is one value.
      let j = k, all = e.s;
      while (st.depth && !st.quote && ++j < raw.length) all += ` ${stripYamlComment(raw[j], st).trim()}`;
      if (!st.depth) { e.s = all; k = j; }
      else if (strict) fail(n, st.quote ? 'a quote is not closed' : '"[" or "{" is not closed');
    } else if (st.quote && strict) fail(n, 'a quote is not closed');
    const bs = /^((?:-\s+)*-|\S.*:)\s+([>|])[+-]?\d?[+-]?$/.exec(e.s);
    if (bs) {
      // Block scalar: the lines below that are deeper than its key are one text; ">" joins them with spaces, "|" keeps
      // the lines. In "- name: >" the key starts after the dash, so the next key of that item is no part of the text.
      const base = e.ind + /^(?:-\s+)*/.exec(bs[1])[0].length, body = [];
      while (k + 1 < raw.length && (!raw[k + 1].trim() || indent(raw[k + 1]) > base)) body.push(raw[++k]);
      while (body.length && !body[body.length - 1].trim()) body.pop();
      const cut = Math.min(...body.filter((b) => b.trim()).map(indent));
      const text = body.map((b) => b.slice(cut).trimEnd()).join('\n');
      e.s = bs[1];
      e.val = bs[2] === '>' ? text.replace(/\n+/g, (m) => (m.length === 1 ? ' ' : '\n'.repeat(m.length - 1))) : text;
    }
    L.push(e);
  }
  let i = 0;
  const isItem = (s) => s === '-' || s.startsWith('- ');
  const scalar = (e, s) => { try { return yamlScalar(s, strict); } catch (err) { return fail(e.n, err.message); } };
  function block(ind) {
    if (i >= L.length) return null;
    if (isItem(L[i].s)) {
      const arr = [];
      while (i < L.length && L[i].ind === ind && isItem(L[i].s)) {
        const e = L[i], rest = e.s.slice(1).trimStart(), at = i;
        if (rest === '') { i++; arr.push(e.val !== undefined ? e.val : i < L.length && L[i].ind > ind ? block(L[i].ind) : null); continue; }
        if (strict && isItem(rest)) fail(e.n, `cannot place "${clip(e.s)}" (a list that starts in the line of a list item)`);
        if (/^[^'"{\[][^:]*:(\s|$)/.test(rest)) {
          L[i] = { ...e, ind: ind + (e.s.length - rest.length), s: rest };
          const v = block(L[i].ind);
          if (i === at + 1 && e.val === undefined && v) v[YAML_TEXT] = rest;
          arr.push(v);
        } else { arr.push(scalar(e, rest)); i++; }
      }
      return arr;
    }
    if (/^[[{]/.test(L[i].s)) return scalar(L[i], L[i++].s); // [..] or {..} on the line after its key
    const obj = {};
    while (i < L.length && L[i].ind === ind && !isItem(L[i].s)) {
      const e = L[i], m = /^("[^"]*"|'[^']*'|[^:]+?)\s*:(?:\s+(.*))?$/.exec(e.s);
      i++;
      if (!m) { if (strict) fail(e.n, `cannot place "${clip(e.s)}"`); continue; }
      const key = m[1].replace(/^['"]|['"]$/g, '');
      if (strict && Object.hasOwn(obj, key)) fail(e.n, `key "${key}" is given twice`);
      if (e.val !== undefined) obj[key] = e.val;
      else if (m[2] !== undefined && m[2] !== '') obj[key] = scalar(e, m[2]);
      else if (i < L.length && (L[i].ind > ind || (L[i].ind === ind && isItem(L[i].s)))) obj[key] = block(L[i].ind);
      else obj[key] = null;
    }
    return obj;
  }
  const out = L.length ? block(L[0].ind) : {};
  if (strict && i < L.length) fail(L[i].n, `cannot place "${clip(L[i].s)}" (a value that goes on in the next line, or an indent that fits no key)`);
  return out;
}
// Keys of the front matter that the linter reads, and the values its rules understand.
const BRAND_KEYS = ['name', 'address', 'voice', 'register', 'address_overrides', 'gendering', 'motion', 'colors', 'fonts', 'style', 'banned_words', 'banned_phrases', 'claims_never'];
const BRAND_VALUES = { address: ['Sie', 'du', 'you'], gendering: ['none', 'colon', 'star', 'pair', 'neutral'], motion: ['none', 'subtle', 'expressive'] };
const HEX_COLOR_RE = /^#?(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
// Reads the front matter of a brand profile. What cannot be read as written is an error, never a rule that stays silent.
function loadBrand(file) {
  const src = fs.readFileSync(file, 'utf8');
  const m = /^(\uFEFF?(?:[ \t]*\r?\n)*---[ \t]*\r?\n)((?:[\s\S]*?\r?\n)?)---/.exec(src);
  let y;
  try { y = parseYaml(m ? m[2] : src.replace(/^\uFEFF/, ''), true, m ? m[1].split('\n').length : 1); }
  catch (e) { throw new Error(m ? e.message : `${e.message} (no front matter between two --- lines found, so the whole file was read as YAML)`); }
  if (!y || typeof y !== 'object' || Array.isArray(y) || !Object.keys(y).length) throw new Error('no key found (a profile is YAML front matter between two --- lines)');
  const norm = (k) => k.toLowerCase().replace(/[-_\s]/g, '');
  for (const k of Object.keys(y)) {
    if (BRAND_KEYS.includes(k)) continue;
    const near = BRAND_KEYS.find((b) => [norm(b), `${norm(b)}s`, norm(b).replace(/s$/, '')].includes(norm(k)));
    if (near) throw new Error(`key "${k}": did you mean "${near}"?`);
  }
  const empty = (v) => v === null || v === undefined || (typeof v === 'string' && !v.trim());
  const isMap = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const show = (v) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > 60 ? `${s.slice(0, 60)}…` : s; };
  const str = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : v && typeof v === 'object' ? str(v.stance || v.value || v.form) : '');
  // address, gendering, motion: checked like the style axes. Empty means "not set".
  const pick = (key, v, label = key) => {
    if (isMap(v) && ['stance', 'value', 'form'].some((k) => k in v)) v = v.stance || v.value || v.form;
    if (empty(v)) return '';
    const hit = BRAND_VALUES[key].find((a) => typeof v === 'string' && a.toLowerCase() === v.trim().toLowerCase());
    if (!hit) throw new Error(`${label}: "${show(v)}" is not one of ${BRAND_VALUES[key].join(', ')}`);
    return hit.toLowerCase();
  };
  const list = (key) => {
    if (isMap(y[key])) throw new Error(`${key}: expected a list of texts`);
    return (Array.isArray(y[key]) ? y[key] : [y[key]]).map((x, n) => {
      if (empty(x)) return '';
      if (typeof x !== 'object') return String(x);
      // "- Kurz gesagt: rundum sorglos" is a map with one pair for YAML; here it is the text as written.
      if (x[YAML_TEXT] === undefined) throw new Error(`${key}: item ${n + 1} is not a text; put it in quotes`);
      return x[YAML_TEXT];
    }).map((x) => readable(x, false).text.trim()).filter(Boolean);
  };
  const hexes = [];
  (function walk(v, hex) {
    if (Array.isArray(v)) v.forEach((x) => walk(x, hex));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, hex || k.toLowerCase() === 'hex');
    else if (!empty(v) && (hex || String(v).trim()[0] === '#')) {
      // Under "hex" the # may be missing; elsewhere under colors only a text that starts with # is a color.
      const s = String(v).trim();
      if (!HEX_COLOR_RE.test(s)) throw new Error(`colors: "${show(s)}" is not a hex color (3, 4, 6 or 8 hex digits)`);
      hexes.push(s[0] === '#' ? s : `#${s}`);
    }
  })(y.colors, false);
  const families = [];
  // fonts: one name, a list of names or of maps with family or name, or a map of roles (heading: …, body: …).
  (function font(f, where) {
    if (empty(f)) return;
    if (typeof f === 'string') families.push(f);
    else if (Array.isArray(f)) f.forEach((x, n) => font(x, `${where}, item ${n + 1}`));
    else if (isMap(f) && ('family' in f || 'name' in f)) font(f.family ?? f.name, where);
    else if (isMap(f) && where === 'fonts') for (const [k, x] of Object.entries(f)) font(x, `fonts.${k}`);
    else throw new Error(`${where}: "${show(f)}" is not a font family`);
  })(y.fonts, 'fonts');
  const fonts = families.map((f) => f.split(/[(,]/)[0].trim().replace(/^['"]|['"]$/g, '').toLowerCase()).filter(Boolean);
  const overrides = empty(y.address_overrides) ? [] : Array.isArray(y.address_overrides) ? y.address_overrides : [y.address_overrides];
  return {
    name: y.name || '',
    address: pick('address', y.address ?? y.voice?.address),
    gendering: pick('gendering', y.gendering ?? y.voice?.gendering),
    motion: pick('motion', y.motion),
    banned_words: list('banned_words'),
    banned_phrases: list('banned_phrases'),
    claims_never: list('claims_never'),
    register: str(y.register),
    address_overrides: overrides.map((o, n) => {
      const where = `address_overrides, item ${n + 1}`;
      if (!isMap(o)) throw new Error(`${where}: expected a map with path and address`);
      if (empty(o.path) && empty(o.address)) return null;
      if (empty(o.path) || empty(o.address)) throw new Error(`${where}: needs both path and address`);
      return { path: String(o.path), address: pick('address', o.address, `${where}: address`), re: globToRe(String(o.path)) };
    }).filter(Boolean),
    fonts,
    style: y.style,
    _hex: hexes,
  };
}

// ---------------------------------------------------------------------------
// File model: CSS view, CSS blocks/declarations, class segments, text segments
// ---------------------------------------------------------------------------
const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr', 'path', 'circle', 'rect', 'line', 'polygon', 'polyline', 'ellipse', 'use', 'stop']);
const RAW_TAGS = new Set(['script', 'style', 'pre', 'code', 'textarea', 'noscript', 'kbd', 'samp']);
const ATTR_SRC = String.raw`(?:\s+[^\s"'<>\/={}]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}|[^\s"'=<>\x60]+))?|\s+\{(?:[^{}]|\{[^{}]*\})*\})*`;
const TAG_RE = new RegExp(String.raw`<!--[\s\S]*?-->|<(\/?)([A-Za-z][\w.:-]*)(` + ATTR_SRC + String.raw`)\s*(\/?)>`, 'g');
const ATTR_RE = /([^\s"'<>\/={}]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|(\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\})|([^\s"'=<>`]+)))?/g;
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+|\b[\w.-]+\.(?:com|de|org|net|io|dev)\/[^\s<>"')\]]*/g;
const CODEISH_RE = /[;=]|=>|&&|\|\||^\s*[.)(]|\(\s*$|\b(?:return|const|let|var|import|export|function|async|await)\b/;

// Project data folder written by site-wizard: <project>/website-builder/{setup.md,brand.md}
function findProjectData(start) {
  let dir = path.resolve(start);
  for (;;) {
    const cand = path.join(dir, 'website-builder');
    if (fs.existsSync(path.join(cand, 'setup.md')) || fs.existsSync(path.join(cand, 'brand.md'))) return cand;
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}
// Direction file (site-direction): the style position sits under style: in the front matter.
// confirmedLine: 0 when someone is named under confirmed_by, otherwise the line a finding points to.
function loadDirection(file) {
  const src = fs.readFileSync(file, 'utf8');
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(src);
  const fm = (m && parseYaml(m[1])) || {};
  const by = fm.confirmed_by;
  const confirmed = (typeof by === 'string' || typeof by === 'number') && String(by).trim() !== '';
  const at = m ? m[1].split(/\r?\n/).findIndex((l) => /^confirmed_by\s*:/.test(l)) : -1;
  return { style: fm.style, confirmedLine: confirmed ? 0 : at + 2 };
}
function loadSetup(dataDir) {
  const f = dataDir && path.join(dataDir, 'setup.md');
  if (!f || !fs.existsSync(f)) return {};
  const src = fs.readFileSync(f, 'utf8');
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(src);
  return (m && parseYaml(m[1])) || {};
}

function createFile(rel, raw, kind, ext) {
  return { rel, raw, kind, ext, cssRanges: [], markupRanges: [], inline: [], classSegs: [], textSegs: [], joined: [], blockText: [], fences: [], marks: { imgNoAlt: [], imgLazyHigh: [], navMenuRole: [], navHashToggle: [] }, htmlLang: null };
}
function lineInfo(raw) {
  const starts = [0];
  for (let i = 0; i < raw.length; i++) if (raw.charCodeAt(i) === 10) starts.push(i + 1);
  return (idx) => {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= idx) lo = mid; else hi = mid - 1; }
    return { line: lo + 1, col: idx - starts[lo] + 1 };
  };
}
// HTML entities in common use. Numeric ones (&#252; or &#xFC;) are decoded as well.
const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00A0', shy: '\u00AD', ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009', zwnj: '\u200C', zwj: '\u200D',
  ndash: '–', mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„', laquo: '«', raquo: '»', lsaquo: '‹', rsaquo: '›',
  bull: '•', middot: '·', copy: '©', reg: '®', trade: '™', euro: '€', pound: '£', yen: '¥', cent: '¢', sect: '§', para: '¶', deg: '°', micro: 'µ',
  plusmn: '±', times: '×', divide: '÷', minus: '−', frac12: '½', frac14: '¼', frac34: '¾', sup2: '²', sup3: '³', larr: '←', rarr: '→', uarr: '↑', darr: '↓',
  auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', agrave: 'à', aacute: 'á', acirc: 'â', atilde: 'ã', aring: 'å', aelig: 'æ', ccedil: 'ç',
  egrave: 'è', eacute: 'é', ecirc: 'ê', euml: 'ë', igrave: 'ì', iacute: 'í', icirc: 'î', iuml: 'ï', ntilde: 'ñ', ograve: 'ò', oacute: 'ó', ocirc: 'ô', otilde: 'õ', oslash: 'ø',
  oelig: 'œ', ugrave: 'ù', uacute: 'ú', ucirc: 'û', yacute: 'ý', yuml: 'ÿ', Agrave: 'À', Aacute: 'Á', Acirc: 'Â', Aring: 'Å', AElig: 'Æ', Ccedil: 'Ç', Egrave: 'È', Eacute: 'É',
  Ecirc: 'Ê', Iacute: 'Í', Ntilde: 'Ñ', Oacute: 'Ó', Ocirc: 'Ô', Oslash: 'Ø', OElig: 'Œ', Uacute: 'Ú',
};
const READ_RE = /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z][A-Za-z0-9]{1,30}));|[\u00AD\u200B\u00A0\u202F\u2007\u2010\u2011]/g;
// Text as a reader sees it: entities decoded, soft hyphens and zero-width spaces dropped, a no-break space is a space,
// a non-breaking hyphen is a hyphen. map is null while every character is still at its place; else it lists
// [index in text, index in s] for each place from where the two run in step again.
function readable(s, entities = true) {
  if (!/[&\u00AD\u200B\u00A0\u202F\u2007\u2010\u2011]/.test(s)) return { text: s, map: null };
  let text = '', last = 0, map = null;
  for (const m of s.matchAll(READ_RE)) {
    let ch = m[0];
    if (ch[0] === '&') {
      if (!entities) continue;
      const code = m[3] ? null : parseInt(m[1] || m[2], m[1] ? 10 : 16);
      ch = m[3] ? (Object.hasOwn(ENTITIES, m[3]) ? ENTITIES[m[3]] : undefined) : code > 0 && code <= 0x10FFFF && (code < 0xD800 || code > 0xDFFF) ? String.fromCodePoint(code) : undefined;
      if (ch === undefined) continue;
    }
    const to = ch === '\u00AD' || ch === '\u200B' ? '' : ch === '\u2010' || ch === '\u2011' ? '-' : /[\u00A0\u202F\u2007]/.test(ch) ? ' ' : ch;
    text += s.slice(last, m.index) + to;
    last = m.index + m[0].length;
    if (to.length !== m[0].length) {
      if (!map) map = [[0, 0]];
      if (to) map.push([text.length - to.length, m.index]);
      map.push([text.length, last]);
    }
  }
  return { text: text + s.slice(last), map };
}
// Offset in the file of character i of a text segment.
function segPos(seg, i) {
  if (!seg.map) return seg.start + i;
  let lo = 0, hi = seg.map.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (seg.map[mid][0] <= i) lo = mid; else hi = mid - 1; }
  return seg.start + seg.map[lo][1] + (i - seg.map[lo][0]);
}
// Returns the segment in any case; only text with a letter is kept for the text rules.
function pushText(f, start, text, ctx) {
  const masked = maskRe(maskRe(text, URL_RE), /\{\{[\s\S]*?\}\}/g);
  const seg = { start, ...readable(masked, f.kind !== 'txt' && f.kind !== 'json'), ctx: new Set(ctx) };
  if (/\p{L}/u.test(seg.text)) f.textSegs.push(seg);
  return seg;
}
// A run of text pieces that inline tags split up ("next <em>level</em>"), as one text.
function joinRun(f, run) {
  let text = '', ctx = null;
  const map = [];
  for (const p of run) {
    for (const [t, s] of p.map || [[0, 0]]) map.push([text.length + t, p.start + s]);
    text += p.text;
    if (p.ctx) ctx = ctx ? new Set([...ctx].filter((c) => p.ctx.has(c))) : p.ctx;
  }
  if (/\p{L}/u.test(text)) f.joined.push({ start: 0, text, map, ctx: ctx || new Set() });
}
function maskBraces(s) {
  let out = '', depth = 0;
  for (const ch of s) {
    if (ch === '{') depth++;
    out += depth > 0 && ch !== '\n' ? ' ' : ch;
    if (ch === '}' && depth > 0) depth--;
  }
  return out;
}

const TEXT_BLOCK_RE = /^(?:h[1-6]|p|span|div|li)$/;
// Tags that sit inside a sentence. The text on both sides of them is also read as one run (f.joined).
const INLINE_TAGS = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'cite', 'data', 'del', 'dfn', 'em', 'font', 'i', 'ins', 'mark', 'nobr', 'q', 's', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr']);
function analyzeMarkup(f, work, from, to, jsx) {
  const stack = [];
  let last = from, run = [];
  const re = new RegExp(TAG_RE.source, 'g');
  re.lastIndex = from;
  const endRun = () => { if (run.filter((p) => p.ctx).length > 1) joinRun(f, run); run = []; };
  const handleText = (start, text) => {
    if (!text.trim()) { if (text && run.length) run.push({ start, text: ' ' }); return; }
    if (jsx && !stack.length) return endRun();
    let t = maskBraces(text);
    if (jsx && CODEISH_RE.test(t)) return endRun();
    const ctx = new Set();
    for (const e of stack) for (const c of e.ctx) ctx.add(c);
    run.push(pushText(f, start, t, ctx));
  };
  let m;
  while ((m = re.exec(work)) && m.index < to) {
    handleText(last, work.slice(last, m.index));
    last = re.lastIndex;
    if (m[0].startsWith('<!--')) continue;
    const closing = m[1] === '/', name = m[2].toLowerCase(), attrs = m[3] || '', self = m[4] === '/';
    // <br> separates words, <wbr> and the other inline tags separate nothing, every other tag ends the run.
    if (name === 'br') { if (run.length) run.push({ start: m.index, text: ' ' }); }
    else if (!INLINE_TAGS.has(name)) endRun();
    if (closing) {
      const k = stack.map((e) => e.name).lastIndexOf(name);
      if (k !== -1) {
        // Whole text of a heading, paragraph or label, tags blanked so that positions stay right.
        // A "<" in the text that no ">" follows must not cost a scan to the end of the block for each of them: a tag is
        // read up to the next bracket, or, with a "<" inside it, for at most 2000 characters (MAX_LINE).
        if (TEXT_BLOCK_RE.test(name) && !jsx) f.blockText.push({ start: stack[k].from, text: maskRe(work.slice(stack[k].from, m.index), /<(?:[^<>]*|[^>]{0,2000})>/g) });
        stack.length = k;
      }
      continue;
    }
    const attrBase = m.index + 1 + m[2].length;
    const ctx = processAttrs(f, name, attrs, attrBase, m.index, jsx);
    const nav = checkNav(f, stack, name, attrs, m.index);
    if (RAW_TAGS.has(name) && !self) {
      const close = new RegExp(`</${name}\\s*>`, 'ig');
      close.lastIndex = re.lastIndex;
      const cm = close.exec(work);
      const end = cm && cm.index < to ? cm.index : to;
      if (name === 'style') f.cssRanges.push([re.lastIndex, end]);
      last = cm && cm.index < to ? cm.index + cm[0].length : to;
      re.lastIndex = last;
      continue;
    }
    if (!self && !VOID_TAGS.has(name)) stack.push({ name, ctx, from: re.lastIndex, ...nav });
  }
  handleText(last, work.slice(last, to));
  endRun();
}

// Menu roles and dead submenu triggers inside <nav>. Returns the state the element passes on to its children.
function checkNav(f, stack, name, attrs, tagIndex) {
  const attr = (k) => { const m = new RegExp(`(?:^|\\s)${k}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|\\{\\s*["']([^"']*)["']\\s*\\})`, 'i').exec(attrs); return m ? (m[1] ?? m[2] ?? m[3]).trim().toLowerCase() : null; };
  const parent = stack[stack.length - 1];
  const inNav = name === 'nav' || attr('role') === 'navigation' || !!parent?.inNav;
  if (!inNav) return {};
  // The outermost element with a menu role is the one to report, and only if links sit in it:
  // a command menu made of buttons is a legitimate use.
  const menuRole = parent?.menuRole ?? (/^menu(?:bar|item(?:checkbox|radio)?)?$/.test(attr('role') || '') ? tagIndex : null);
  const href = name === 'a' ? attr('href') : null;
  if (href !== null && menuRole !== null && !f.marks.navMenuRole.includes(menuRole)) f.marks.navMenuRole.push(menuRole);
  if (href !== null && (href === '#' || href === '' || href.startsWith('javascript:'))) {
    if (attr('aria-haspopup') !== null || attr('aria-expanded') !== null) f.marks.navHashToggle.push(tagIndex);
    else if (parent) parent.hashLink = tagIndex; // reported when a nested list follows; "back to top" has none
  } else if ((name === 'ul' || name === 'ol') && parent?.hashLink !== undefined) {
    f.marks.navHashToggle.push(parent.hashLink);
    delete parent.hashLink;
  }
  return { inNav, menuRole };
}

function processAttrs(f, name, attrs, base, tagIndex, jsx) {
  const found = {};
  for (const a of attrs.matchAll(ATTR_RE)) {
    const key = a[1].toLowerCase();
    const val = a[2] ?? a[3] ?? a[4] ?? a[5];
    const vStart = val === undefined ? -1 : base + a.index + a[0].length - val.length - (a[2] !== undefined || a[3] !== undefined ? 1 : 0);
    found[key] = val === undefined ? '' : val;
    if (val === undefined) continue;
    if (/^(?:class|classname|:class|v-bind:class|class:list|ngclass|\[ngclass\])$/.test(key)) f.classSegs.push({ start: vStart, text: val });
    else if (key === 'style' && a[4] === undefined) f.inline.push({ start: vStart, text: val });
    else if (/^(?:alt|title|aria-label)$/.test(key) && a[4] === undefined) pushText(f, vStart, val, ['attr']);
    else if (key === 'placeholder' && a[4] === undefined) pushText(f, vStart, val, ['attr', 'placeholder']);
  }
  if (name === 'img' && !('alt' in found) && !/\{\s*\.\.\./.test(attrs)) f.marks.imgNoAlt.push(tagIndex);
  if (name === 'img' || name === 'image') {
    const attr = (k) => { const hit = Object.keys(found).find((x) => x.toLowerCase() === k); return hit ? String(found[hit] ?? '').replace(/[{}"'\s]/g, '').toLowerCase() : ''; };
    if (attr('loading') === 'lazy' && attr('fetchpriority') === 'high') f.marks.imgLazyHigh.push(tagIndex);
  }
  if (name === 'html' && found.lang) f.htmlLang = found.lang.toLowerCase().slice(0, 2);
  if (name === 'meta' && /description|og:title|og:description/i.test(found.name || found.property || '') && found.content) {
    const i = attrs.indexOf(found.content);
    if (i !== -1) pushText(f, base + i, found.content, ['attr']);
  }
  if (name === 'input' && /^(?:submit|button)$/i.test(found.type || '') && found.value) {
    const i = attrs.indexOf(found.value);
    if (i !== -1) pushText(f, base + i, found.value, ['button']);
  }
  const ctx = [];
  const cls = found.class ?? found.classname ?? '';
  if (/^h[1-6]$/.test(name) || found.role === 'heading') ctx.push('heading');
  // Class-based detection only for elements that can act as a control, and only for a whole class token
  // ("btn", "button--primary", "cta"), never for "cta-heading" or "button-group".
  const textBlock = /^(h[1-6]|p|li|figcaption|blockquote|label|span)$/.test(name);
  const btnClass = /^(a|input)$/.test(name) && cls.split(/\s+/).some((t) => /^(?:[\w-]*(?:__|-))?(?:btn|button|cta)(?:--[\w-]+)?$/i.test(t));
  if (name === 'button' || name === 'summary' || found.role === 'button' || (!textBlock && btnClass)) ctx.push('button');
  if (name === 'a') ctx.push('link');
  if (/^(?:label|th|legend)$/.test(name)) ctx.push('label');
  if (name === 'title') ctx.push('title');
  return ctx;
}

function analyzeMarkdown(f, mdCode) {
  const raw = f.raw;
  const work = maskRe(raw, /<!--[\s\S]*?-->/g).replace(/\r/g, ' ');
  const lines = work.split('\n');
  let off = 0, i = 0;
  if (/^\uFEFF?---\s*$/.test(lines[0] || '')) {
    let j = 1;
    while (j < lines.length && !/^---\s*$/.test(lines[j])) j++;
    for (let k = 0; k <= Math.min(j, lines.length - 1); k++) off += lines[k].length + 1;
    i = j + 1;
  }
  let para = null, fence = null, prevBlank = true;
  const flush = () => { if (para) { pushText(f, para.start, para.parts.join('\n'), []); para = null; } };
  for (; i < lines.length; i++) {
    const l = lines[i], lineStart = off;
    off += l.length + 1;
    const fm = /^\s{0,3}(`{3,}|~{3,})\s*([\w+-]*)/.exec(l);
    if (fence) {
      if (fm && fm[1][0] === fence.marker[0] && fm[1].length >= fence.marker.length && !fm[2]) {
        if (!mdCode) { /* fenced code is usually an example; lint it only with --md-code */ }
        else if (/^(?:css|scss|less)$/.test(fence.lang)) f.cssRanges.push([fence.start, lineStart]);
        else if (/^(?:html|htm|vue|svelte|jsx|tsx|xml)$/.test(fence.lang)) { f.markupRanges.push([fence.start, lineStart]); analyzeMarkup(f, work, fence.start, lineStart, /sx$/.test(fence.lang)); }
        f.fences.push([fence.open, off]);
        fence = null;
      }
      continue;
    }
    if (fm) { flush(); fence = { marker: fm[1], lang: fm[2].toLowerCase(), start: off, open: lineStart }; continue; }
    if (!l.trim()) { flush(); prevBlank = true; continue; }
    if (!para && prevBlank && /^(?: {4}|\t)/.test(l) && !/^\s*(?:[-*+]|\d+\.)\s/.test(l)) { prevBlank = false; continue; }
    prevBlank = false;
    if (/^\s*\[[^\]]+\]:\s*\S+/.test(l) || /^\s*\|?[\s:|-]+\|?\s*$/.test(l) && /-{3,}/.test(l)) {
      if (para) para.parts.push(blank(l)); // keep offsets aligned inside the paragraph
      continue;
    }
    const heading = /^\s{0,3}(#{1,6})\s+/.exec(l);
    const ml = mdMaskLine(f, l, lineStart, heading ? ['heading'] : []);
    if (heading) { flush(); pushText(f, lineStart, ' '.repeat(heading[0].length) + ml.slice(heading[0].length), ['heading']); continue; }
    if (!para) para = { start: lineStart, parts: [] };
    para.parts.push(ml.replace(/^(\s*)>/, '$1 '));
  }
  flush();
  if (fence) f.fences.push([fence.open, raw.length]);
}
function mdMaskLine(f, l, lineStart, extraCtx) {
  let s = maskRe(l, /(`+)[^`]*?\1/g);
  // A line can be very long. A bracket that is never closed must not cost a scan to its end: what stands between two
  // brackets is at most 2000 characters long (MAX_LINE), except a link target without a blank and a tag without "<".
  s = s.replace(/!\[([^\]]{0,2000})\]\(([^)\s]*(?:\s[^)]{0,2000})?)\)/g, (m, alt, src, idx) => {
    if (!alt.trim()) f.marks.imgNoAlt.push(lineStart + idx);
    else pushText(f, lineStart + idx + 2, alt, ['attr']);
    return blank(m);
  });
  s = s.replace(/\[([^\]\n]{1,2000})\](?:\(([^)\s]*(?:\s[^)]{0,2000})?)\)|\[[^\]]{0,2000}\])/g, (m, text, dest, idx) => {
    pushText(f, lineStart + idx + 1, text, ['link', ...extraCtx]);
    return blank(m);
  });
  s = s.replace(/<img\b(?:[^<>]*|[^>]{0,2000})>/gi, (m, idx) => { if (!/\balt\s*=/.test(m)) f.marks.imgNoAlt.push(lineStart + idx); return blank(m); });
  s = maskRe(s, /<\/?[A-Za-z](?:[^<>]*|[^>]{0,2000})>/g);
  return maskRe(s, URL_RE);
}
function analyzeJson(f) {
  const keyRe = /(?:title|heading|headline|label|text|button|cta|description|subtitle|subheading|caption|tagline|body|content|message|summary|copy|intro|teaser|eyebrow)$/i;
  for (const m of f.raw.matchAll(/"([^"\\]*)"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) {
    const key = m[1];
    if (!keyRe.test(key) || !/\p{L}{2,}\s/u.test(m[2])) continue;
    const ctx = /(?:^|[^b])title$|heading$|headline$/i.test(key) && !/sub/i.test(key) ? ['heading']
      : /button|cta/i.test(key) ? ['button'] : /label$/i.test(key) ? ['label'] : [];
    pushText(f, m.index + m[0].length - m[2].length - 1, m[2], ctx);
  }
}
function analyzeTxt(f) {
  let start = 0;
  for (const part of f.raw.split(/\n\s*\n/)) {
    pushText(f, start, part, []);
    start += part.length;
    const sep = /\n\s*\n/.exec(f.raw.slice(start));
    start += sep ? sep[0].length : 0;
  }
}

function buildCssView(f) {
  const ranges = f.cssRanges.slice().sort((a, b) => a[0] - b[0]);
  let out = '', pos = 0;
  for (const [a, b] of ranges) {
    if (b <= pos) continue;
    const s = Math.max(a, pos);
    out += blank(f.raw.slice(pos, s)) + f.raw.slice(s, b);
    pos = b;
  }
  out += blank(f.raw.slice(pos));
  out = maskRe(out, /\/\*[\s\S]*?\*\//g);
  if (f.ext === 'scss' || f.ext === 'less' || f.kind === 'script') out = out.replace(/(^|[^:\\'"])(\/\/[^\n]*)/gm, (m, a, b) => a + blank(b));
  if (f.kind === 'script') out = maskRe(out, /\$\{[^}]*\}/g);
  return out;
}
function parseDecls(body, bodyStart) {
  const decls = [];
  let pos = 0;
  for (const piece of splitTop(body, ';')) {
    const m = /^(\s*)([-\w$@]+)\s*:/.exec(piece);
    if (m && !m[2].startsWith('@')) {
      const index = bodyStart + pos + m[1].length;
      const rawVal = piece.slice(m[0].length);
      const lead = rawVal.match(/^\s*/)[0].length;
      decls.push({ prop: m[2].toLowerCase(), value: rawVal.trim().replace(/\s*!\s*important\s*$/i, ''), index, valueIndex: index + (m[0].length - m[1].length) + lead });
    }
    pos += piece.length + 1;
  }
  return decls;
}
function parseCssBlocks(css) {
  const blocks = [], stack = [];
  let segStart = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '{') {
      const sel = css.slice(segStart, i).trim().replace(/\s+/g, ' ');
      stack.push({ sel, open: i, children: [] });
      segStart = i + 1;
    } else if (c === '}') {
      const b = stack.pop();
      segStart = i + 1;
      if (!b) continue;
      if (stack.length) stack[stack.length - 1].children.push([b.open, i + 1]);
      let body = css.slice(b.open + 1, i);
      for (const [x, y] of b.children) body = body.slice(0, x - b.open - 1) + blank(body.slice(x - b.open - 1, y - b.open - 1)) + body.slice(y - b.open - 1);
      // a selector can follow a declaration without a semicolon only inside nested blocks; trim to last ';'
      const ancestors = stack.map((s) => s.sel);
      const chain = [...ancestors.filter((a) => !a.startsWith('@')), b.sel].join(' ');
      blocks.push({ sel: b.sel, chain, ancestors, bodyStart: b.open + 1, decls: parseDecls(body, b.open + 1) });
    } else if (c === ';' && stack.length) {
      segStart = i + 1;
    }
  }
  return blocks;
}

function buildModel(rel, raw, ext, opts = {}) {
  const kind = EXT_KIND[ext] || 'txt';
  const f = createFile(rel, raw, kind, ext);
  if (kind === 'css') f.cssRanges.push([0, raw.length]);
  if (kind === 'markup' || (kind === 'script' && ext !== 'ts')) {
    const work = ext === 'php' ? maskRe(raw, /<\?(?:php|=)?[\s\S]*?(?:\?>|$)/g) : raw;
    analyzeMarkup(f, work, 0, raw.length, kind === 'script');
  }
  if (kind === 'script' || ext === 'vue' || ext === 'svelte') {
    for (const m of raw.matchAll(/(?:styled(?:\.\w+|\([^)]*\))(?:\.attrs\([^)]*\))?|\bcss|createGlobalStyle|keyframes)\s*`([^`]*)`/g)) {
      const s = m.index + m[0].length - m[1].length - 1;
      f.cssRanges.push([s, s + m[1].length]);
    }
  }
  if (kind === 'md') analyzeMarkdown(f, opts.mdCode);
  if (kind === 'json') analyzeJson(f);
  if (kind === 'txt') analyzeTxt(f);
  f.css = buildCssView(f);
  f.blocks = parseCssBlocks(f.css);
  for (const s of f.inline) f.blocks.push({ sel: '[style]', chain: '[style]', ancestors: [], bodyStart: s.start, decls: parseDecls(s.text, s.start) });
  for (const m of f.css.matchAll(/@apply\s+([^;{}]+)/g)) f.classSegs.push({ start: m.index + m[0].length - m[1].length, text: m[1] });
  return f;
}

function detectLang(f) {
  if (/^[a-z]{2}$/.test(f.htmlLang || '')) return f.htmlLang === 'de' || f.htmlLang === 'en' ? f.htmlLang : 'other';
  const txt = f.textSegs.map((s) => s.text).join(' ').slice(0, 30000);
  const de = (txt.match(/(?<!\p{L})(?:und|der|die|das|nicht|mit|für|Sie|wir|ist|eine?|auf|zu|auch|oder|wie|bei|Ihre?)(?!\p{L})/gu) || []).length;
  const en = (txt.match(/(?<!\p{L})(?:the|and|with|for|you|your|is|are|to|of|we|this|that|or|on|in)(?!\p{L})/gu) || []).length;
  return de >= 3 && de > en ? 'de' : 'en';
}

// ---------------------------------------------------------------------------
// Inline directives, read from comments only: slop-lint- plus disable-next-line, disable-line, disable-file,
// disable or enable, then rule ids, then "--" or ":" and the reason
// ---------------------------------------------------------------------------
const RULE_IDS = new Set([...RULES.map((r) => r.id), ...Object.keys(META_RULES)]);
const RULE_BY_ID = new Map(RULES.map((r) => [r.id, r]));
const RULE_GROUPS = new Set([...RULE_IDS].map((id) => id.split('/')[0]));
const DIRECTIVE_RE = /slop-lint-(disable-next-line|disable-line|disable-file|disable|enable)\b([^\n]*)/g;
const C_BLOCK = String.raw`\/\*[\s\S]*?\*\/`, C_LINE = String.raw`(?<![:\\'"])\/\/[^\n]*`, C_HTML = String.raw`<!--[\s\S]*?-->`;
// The comments of a file as [start, end] offsets, end before the closing mark. Only they can hold a directive.
function commentSpans(f) {
  const raw = f.raw, out = [];
  // Every match of src between from and to is a comment, unless it filled group 1 (quoted text, inline code).
  const scan = (src, from = 0, to = raw.length) => {
    const re = new RegExp(src, 'g');
    re.lastIndex = from;
    for (let m; (m = re.exec(raw)) && m.index < to;) {
      if (m[1] === undefined) out.push([m.index, Math.min(to, re.lastIndex) - (m[0].startsWith('<!--') ? 3 : m[0].startsWith('/*') ? 2 : 0)]);
    }
  };
  const inside = (re, src) => { for (const m of raw.matchAll(re)) scan(src, m.index, m.index + m[0].length); };
  if (f.kind === 'css' || f.kind === 'script') scan(`${C_BLOCK}|${C_LINE}`);
  else if (f.kind === 'json') scan(String.raw`("(?:[^"\\\n]|\\.)*")|${C_BLOCK}|\/\/[^\n]*`);
  else if (f.kind === 'txt') scan(`${C_HTML}|${C_BLOCK}|${C_LINE}`);
  else if (f.kind === 'md') {
    // Inline code and fences hold examples: a comment inside them is text. MDX also has {/* */}.
    scan('(`+)[^`\\n]*?\\1|' + C_HTML + (f.ext === 'mdx' ? `|${C_BLOCK}` : ''));
    return out.filter(([a]) => !f.fences.some(([x, y]) => a >= x && a < y));
  } else {
    scan(C_HTML);
    inside(/<(style|script)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, `${C_BLOCK}|${C_LINE}`);
    if (f.ext === 'php') inside(/<\?(?:php|=)?[\s\S]*?(?:\?>|$)/g, String.raw`${C_BLOCK}|(?<![:\\'"])(?:\/\/|#)(?:(?!\?>)[^\n])*`);
  }
  return out;
}
// The source with its comments blanked, same length: what a rule reads that looks at markup or script as it is
// written. A setting that a comment names is not set.
function codeView(f) {
  if (f.code === undefined) {
    const parts = [];
    let pos = 0;
    for (const [a, b] of commentSpans(f).sort((x, y) => x[0] - y[0])) {
      if (a < pos) continue;
      parts.push(f.raw.slice(pos, a), blank(f.raw.slice(a, b)));
      pos = b;
    }
    parts.push(f.raw.slice(pos));
    f.code = parts.join('');
  }
  return f.code;
}
// The rule ids of a directive: what stands between its name and the first "--" or ":".
// Returns { ids, unknown }: unknown is the text that is no rule id or group, if there is any to report.
function directiveIds(rest) {
  const area = rest.split(/--|:/)[0].trim();
  if (!area) return { ids: ['*'] };
  const toks = [...area.matchAll(/([^\s,]+)\s*(,?)/g)].map((m) => ({ raw: m[1], id: m[1].toLowerCase().replace(/[.;]+$/, ''), comma: m[2] === ',' }));
  const known = (t) => t === '*' || RULE_IDS.has(t) || RULE_GROUPS.has(t.endsWith('/*') ? t.slice(0, -2) : t);
  const ids = [], typos = [];
  let i = 0;
  for (; i < toks.length; i++) {
    if (known(toks[i].id)) ids.push(toks[i].id);
    // "copy/hype-wrod", or any word after a comma, is meant as an id: report it, keep reading.
    else if ((i && toks[i - 1].comma) || /^[a-z0-9-]+\/[a-z0-9*-]+$/.test(toks[i].id)) typos.push(toks[i].raw);
    else break;
  }
  // Words after the ids are a reason without "--". A group name right before them ("brand voice") is part of it,
  // unless it is the first word.
  if (i < toks.length) while (ids.length > 1 && !ids[ids.length - 1].includes('/') && ids[ids.length - 1] !== '*') ids.pop();
  return ids.length ? { ids, unknown: typos.join(', ') } : { ids, unknown: area };
}
function parseDirectives(f, pos) {
  const dir = { byLine: new Map(), file: [], ranges: new Map(), unknown: [] };
  if (!f.raw.includes('slop-lint-')) return dir;
  const found = new Map();
  for (const [a, b] of commentSpans(f)) for (const m of f.raw.slice(a, b).matchAll(DIRECTIVE_RE)) found.set(a + m.index, m);
  // Ranges are kept per rule id: a second disable does not end the first, enable <id> ends only that id.
  const open = new Map();
  const close = (id, to) => { (dir.ranges.get(id) || dir.ranges.set(id, []).get(id)).push({ from: open.get(id), to }); open.delete(id); };
  for (const at of [...found.keys()].sort((x, y) => x - y)) {
    const [, name, rest] = found.get(at), ln = pos(at).line;
    let { ids, unknown } = directiveIds(rest);
    if (unknown) dir.unknown.push({ index: at, text: unknown, none: !ids.length });
    if (name === 'enable') {
      // An enable that names nothing known ends every range: never leave more disabled than was asked for.
      if (!ids.length) ids = ['*'];
      for (const id of [...open.keys()]) if (ids.some((p) => idMatches(p, id))) close(id, ln);
    } else if (name === 'disable') {
      for (const id of RULE_IDS) if (!open.has(id) && ids.some((p) => idMatches(p, id))) open.set(id, ln);
    } else if (name === 'disable-file') dir.file.push(...ids);
    else {
      const target = name === 'disable-next-line' ? ln + 1 : ln;
      dir.byLine.set(target, [...(dir.byLine.get(target) || []), ...ids]);
    }
  }
  for (const id of [...open.keys()]) close(id, Infinity);
  return dir;
}
function idMatches(pattern, id) {
  if (pattern === '*' || pattern === id) return true;
  if (pattern.endsWith('/*')) return id.startsWith(pattern.slice(0, -1));
  return !pattern.includes('/') && id.startsWith(pattern + '/');
}
function isDisabled(dir, id, line) {
  if (dir.file.some((p) => idMatches(p, id))) return true;
  if ((dir.byLine.get(line) || []).some((p) => idMatches(p, id))) return true;
  return (dir.ranges.get(id) || []).some((r) => line >= r.from && line <= r.to);
}

// ---------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------
// Emphasis and quote spans in prose. A mark opens only with no letter or digit before it and no space after it,
// and closes the other way round: 24" opens nothing, the * in Kund*innen neither. **…** is taken before *…*.
const MENTION_RE = (() => {
  // A span is at most MAX_LINE characters long: an opening mark that is never closed must not cost a scan to the end of a long line.
  const span = (open, close, inner) => String.raw`(?<![\p{L}\p{N}])${open}(?=\S)${inner}{0,${MAX_LINE}}?(?<=\S)${close}(?![\p{L}\p{N}])`;
  return new RegExp([
    span(String.raw`\*\*`, String.raw`\*\*`, String.raw`(?:(?!\*\*)[^\n])`), span('__', '__', String.raw`(?:(?!__)[^\n])`),
    span(String.raw`(?<!\*)\*(?!\*)`, String.raw`\*(?!\*)`, String.raw`[^*\n]`), span('(?<!_)_(?!_)', '_(?!_)', String.raw`[^_\n]`),
    span('"', '"', String.raw`[^"\n]`), span('“', '”', String.raw`[^”\n]`), span('„', '[“”]', String.raw`[^“”\n]`),
    span('‘', '’', String.raw`[^\n]`), span('»', '«', String.raw`[^«\n]`),
  ].join('|'), 'gu');
})();
function quotedRanges(s) {
  return [...s.matchAll(MENTION_RE)].map((m) => [m.index, m.index + m[0].length]);
}
// Is index i inside one of the ranges? They are sorted and do not overlap.
function inRanges(ranges, i) {
  let lo = 0, hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (i < ranges[mid][0]) hi = mid - 1; else if (i >= ranges[mid][1]) lo = mid + 1; else return true;
  }
  return false;
}
// Docs often list tells ("Hype words: supercharge, seamless, unlock"). When a line holds two or more
// hits and every hit stands alone between list separators, treat them as mentions. The hits are those of the rule
// and of the rules that share such lists with it (others): the three words above belong to two rules.
// Returns the hits of the rule that remain.
function dropMentionLists(raw, hits, others = []) {
  const byLine = new Map();
  let ls = 0, le = -1;
  for (const h of others.length ? [...hits, ...others].sort((a, b) => a.index - b.index) : hits) {
    if (h.end === undefined) continue;
    // The hits come sorted by place, so the line is looked up only when a hit lies past the last one found.
    if (h.index > le) { ls = raw.lastIndexOf('\n', h.index - 1) + 1; le = raw.indexOf('\n', h.index); if (le === -1) le = raw.length; }
    (byLine.get(ls) || byLine.set(ls, []).get(ls)).push(h);
  }
  const drop = new Set();
  for (const [ls, list] of byLine) {
    if (list.length < 2) continue;
    let le = raw.indexOf('\n', ls); if (le === -1) le = raw.length;
    const ok = list.every((h) => /(?:^|[,:;(|\/]|^\s*(?:[-*+]|\d+\.))\s*["“„]?$/.test(raw.slice(ls, h.index))
      && /^["”“]?\s*(?:[,;)|\/…]|\*\*|$)/.test(raw.slice(h.end, le)));
    if (ok) list.forEach((h) => drop.add(h));
  }
  return drop.size ? hits.filter((h) => !drop.has(h)) : hits;
}
function normalizeHits(r, base = 0) {
  if (r === null || r === undefined || r === false) return [];
  const arr = Array.isArray(r) ? r : [r];
  return arr.filter((x) => x !== null && x !== undefined).map((x) => (typeof x === 'number' ? { index: base + x } : { ...x, index: base + x.index }));
}
function runRegex(re, text, base, unless, f) {
  const out = [];
  if (!re) return out;
  for (const m of matchAll(re, text)) {
    if (unless && unless(m, text, m.index, f)) continue;
    out.push({ index: base + m.index, end: base + m.index + Math.max(1, m[0].length) });
  }
  return out;
}

function lintFile(f, cfg) {
  let brand = cfg.brand;
  const ov = brand?.address_overrides?.find((o) => o.re.test(f.rel));
  if (ov) brand = { ...brand, address: ov.address };
  const env = {
    lang: cfg.lang === 'auto' ? detectLang(f) : cfg.lang, langSet: cfg.lang !== 'auto',
    adapters: cfg.adapters, brand, brandRe: cfg.brandRe, palette: cfg.palette, fonts: cfg.brand?.fonts || [], t: cfg.thresholds, style: cfg.style,
  };
  const prose = f.kind === 'md' || f.kind === 'txt';
  const joinedText = f.joined.length ? f.textSegs.concat(f.joined) : f.textSegs;
  const findings = [];
  // In docs, quoted or emphasized words are usually mentions, not use. A brand rule holds for them as well,
  // and in a copy file (website-builder/copy/) every word is copy.
  const mentionsFor = (rule) => prose && !f.copyFile && !rule.id.startsWith('brand/');
  // The hits of a rule in this file, sorted by place, before lists of mentions are taken out. Kept, because a rule
  // that shares its lists with another one (listWith) asks for that one's hits too.
  const collected = new Map();
  const collect = (rule) => {
    if (collected.has(rule.id)) return collected.get(rule.id);
    const ruleHits = [];
    collected.set(rule.id, ruleHits);
    if ((rule.adapter && !env.adapters.has(rule.adapter)) || (rule.when && !rule.when(env))) return ruleHits;
    const mentions = mentionsFor(rule);
    for (const d of rule.detect) {
      if (d.skipAdapters && d.skipAdapters.some((a) => env.adapters.has(a))) continue;
      const re = typeof d.re === 'function' ? d.re(env) : d.re;
      let hits = [];
      if (d.scope === 'text') {
        for (const seg of d.joined ? joinedText : f.textSegs) {
          if (d.ctx && !d.ctx.some((c) => seg.ctx.has(c))) continue;
          if (d.notCtx && d.notCtx.some((c) => seg.ctx.has(c))) continue;
          let h = d.check ? normalizeHits(d.check(seg.text, env)) : runRegex(re, seg.text, 0, d.unless);
          if (mentions && !rule.mentionsOk && h.length) {
            const q = seg.quoted || (seg.quoted = quotedRanges(seg.text));
            h = h.filter((x) => !inRanges(q, x.index));
          }
          // From the place in the text back to the place in the file.
          for (const x of h) hits.push({ ...x, index: segPos(seg, x.index), ...(x.end === undefined ? {} : { end: segPos(seg, x.end) }) });
        }
      } else if (d.scope === 'blocktext') {
        for (const seg of f.blockText) hits.push(...normalizeHits(d.check(seg.text, env), seg.start));
      } else if (d.scope === 'class') {
        for (const seg of f.classSegs) hits.push(...(d.check ? normalizeHits(d.check(seg.text, env), seg.start) : runRegex(re, seg.text, seg.start, d.unless)));
      } else if (d.scope === 'decl') {
        for (const b of f.blocks) for (const decl of b.decls) hits.push(...normalizeHits(d.check(decl, b, f, env)));
      } else if (d.scope === 'block') {
        for (const b of f.blocks) hits.push(...normalizeHits(d.check(b, f, env)));
      } else if (d.scope === 'css') {
        hits = d.check ? normalizeHits(d.check(f, env)) : runRegex(re, f.css, 0, d.unless);
      } else if (d.scope === 'raw') {
        if (f.kind === 'markup' || f.kind === 'script') hits = runRegex(re, codeView(f), 0, d.unless, f);
      } else if (d.scope === 'markup') {
        hits = normalizeHits(d.check(f, env));
      } else if (d.scope === 'file') {
        hits = normalizeHits(d.check(f, env));
      }
      ruleHits.push(...hits);
    }
    return ruleHits.sort((a, b) => a.index - b.index);
  };
  for (const rule of RULES) {
    const sev = cfg.overrides[rule.id] ?? rule.severity;
    if (sev === 'off') continue;
    if (rule.adapter && !env.adapters.has(rule.adapter)) continue;
    if (rule.when && !rule.when(env)) continue;
    let ruleHits = collect(rule);
    if (mentionsFor(rule)) ruleHits = dropMentionLists(f.raw, ruleHits, (rule.listWith || []).flatMap((id) => collect(RULE_BY_ID.get(id))));
    let lastEnd = -1;
    for (const h of ruleHits) {
      if (h.end !== undefined && h.index < lastEnd) continue; // overlapping matches of one rule count once
      lastEnd = Math.max(lastEnd, h.end ?? h.index + 1);
      findings.push({ rule: rule.id, severity: sev, index: h.index, message: h.message || rule.message, fix: rule.fix });
    }
  }
  return findings;
}

// A finding of the engine itself that the config sets to "off" is not reported, like any other rule.
const on = (list) => list.filter((x) => x.severity !== 'off');
function lintPath(abs, rel, cfg) {
  let raw;
  try { raw = fs.readFileSync(abs, 'utf8'); } catch (e) {
    // Something was not checked: the run ends with exit 2.
    process.stderr.write(`slop-lint: cannot read ${rel}${e.code ? ` (${e.code})` : ''}\n`);
    cfg.unreadable.push(rel);
    return on([mkMeta(rel, 'file/read-error', cfg)]);
  }
  const ext = path.extname(abs).slice(1).toLowerCase(), kind = EXT_KIND[ext] || 'txt';
  if (/\.min\.[a-z]+$/i.test(abs)) return on([mkMeta(rel, 'file/minified-skipped', cfg, 1, 'File skipped: ".min." in its name marks it as minified.')]);
  const meta = [];
  // A very long line in a CSS or script file is minified or generated code. Prose, HTML and JSON are linted
  // at any line length, and positions are always those of the file on disk.
  if (kind === 'css' || kind === 'script') {
    const lines = raw.split('\n');
    const long = [];
    lines.forEach((l, i) => { if (l.length > MAX_LINE) long.push(i); });
    const total = lines.length - (lines.length > 1 && !lines[lines.length - 1] ? 1 : 0); // the piece after the last line break is no line
    if (long.length / total > 0.2) {
      return on([mkMeta(rel, 'file/minified-skipped', cfg, 1, `File skipped as minified or generated code: ${long.length} of ${total} lines are longer than ${MAX_LINE} characters.`)]);
    }
    // Single long lines (an embedded blob) are emptied, with a finding each; line numbers stay.
    for (const i of long) {
      meta.push(mkMeta(rel, 'file/minified-skipped', cfg, i + 1, `Line skipped as minified or generated code: ${lines[i].length} characters (limit ${MAX_LINE}).`));
      lines[i] = '';
    }
    if (long.length) raw = lines.join('\n');
  }
  const f = buildModel(rel, raw, ext, { mdCode: cfg.mdCode });
  // site-copy saves copy that is not written into the project's files in website-builder/copy/.
  f.copyFile = /(?:^|\/)website-builder\/copy\//.test(abs.split(path.sep).join('/'));
  const pos = lineInfo(raw);
  const dir = parseDirectives(f, pos);
  for (const u of dir.unknown) {
    const { line, col } = pos(u.index);
    const text = u.text.length > 60 ? `${u.text.slice(0, 60)}…` : u.text;
    meta.push(mkMeta(rel, 'file/unknown-directive', cfg, line, `Directive text "${text}" is no rule id or group${u.none ? '; the directive disables nothing' : ''}.`, col));
  }
  const seen = new Set();
  const out = on(meta).filter((x) => !isDisabled(dir, x.rule, x.line));
  for (const x of lintFile(f, cfg)) {
    const { line, col } = pos(Math.max(0, Math.min(x.index, raw.length)));
    const key = `${x.rule}:${line}:${col}`;
    if (seen.has(key) || isDisabled(dir, x.rule, line)) continue;
    seen.add(key);
    out.push({ file: rel, line, column: col, severity: x.severity, rule: x.rule, message: x.message, fix: x.fix });
  }
  return out.sort((a, b) => a.line - b.line || a.column - b.column);
}
function mkMeta(rel, id, cfg, line = 1, message, column = 1) {
  const m = META_RULES[id];
  return { file: rel, line, column, severity: cfg.overrides[id] ?? m.severity, rule: id, message: message || m.message, fix: m.fix };
}

// ---------------------------------------------------------------------------
// Files, config, CLI
// ---------------------------------------------------------------------------
function globToRe(g) {
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') { re += '.*'; i++; if (g[i + 1] === '/') i++; }
    else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += esc(c);
  }
  return new RegExp(`^(?:${re})$|^(?:${re})/`);
}
const lintable = (p) => DEFAULT_EXTS.has(path.extname(p).slice(1).toLowerCase()) && !SKIP_FILES.has(path.basename(p));
// ent is the directory entry of a path found while walking. A path named on the command line has none and is always linted.
function walk(p, out, cfg, ent) {
  const rel = path.relative(process.cwd(), p).split(path.sep).join('/') || path.basename(p);
  // Hidden folders hold tools and their data, not the site.
  const skipped = ent && (SKIP_DIRS.has(ent.name) || ent.name.startsWith('.'));
  let isDir;
  if (ent && ent.isSymbolicLink()) {
    // Links are not followed: no endless walk, no file twice. A link to something that would have been checked is
    // named at the end of the run, so a linked content folder is not left out silently.
    let to = null;
    try { to = fs.statSync(p); } catch { /* the link points nowhere */ }
    if (to && (to.isDirectory() ? !skipped : lintable(p)) && !cfg.ignore.some((re) => re.test(rel))) cfg.links.push(rel);
    return;
  }
  if (ent) {
    isDir = ent.isDirectory();
    if (isDir && skipped) return;
  } else {
    try { isDir = fs.statSync(p).isDirectory(); } catch { process.stderr.write(`slop-lint: cannot read ${p}\n`); return; }
  }
  if (cfg.ignore.some((re) => re.test(rel))) return;
  if (isDir) {
    let list;
    try { list = fs.readdirSync(p, { withFileTypes: true }); } catch (e) {
      // The rest is still linted, but the run ends with exit 2: something was not checked.
      process.stderr.write(`slop-lint: cannot read folder ${rel}${e.code ? ` (${e.code})` : ''}\n`);
      cfg.unreadable.push(rel);
      return;
    }
    for (const e of list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) walk(path.join(p, e.name), out, cfg, e);
  } else if (lintable(p)) {
    out.push({ abs: p, rel });
  }
}
function parseArgs(argv) {
  const a = { paths: [], format: 'text', failOn: null, lang: null, adapters: null, brand: null, direction: null, config: null, listRules: false, mdCode: false };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    const val = () => { const [k, v] = x.split('='); if (v !== undefined) return v; if (i + 1 >= argv.length) usage(`missing value for ${k}`); return argv[++i]; };
    if (x === '-h' || x === '--help') usage();
    else if (x.startsWith('--brand')) a.brand = val();
    else if (x.startsWith('--direction')) a.direction = val();
    else if (x.startsWith('--adapter')) a.adapters = val();
    else if (x.startsWith('--lang')) a.lang = val();
    else if (x.startsWith('--format')) a.format = val();
    else if (x.startsWith('--fail-on')) a.failOn = val();
    else if (x.startsWith('--config')) a.config = val();
    else if (x === '--list-rules') a.listRules = true;
    else if (x === '--md-code') a.mdCode = true;
    else if (x.startsWith('--')) usage(`unknown option ${x}`);
    else a.paths.push(x);
  }
  return a;
}
function usage(err) {
  const txt = `Usage: node slop-lint.mjs [paths...] [options]
  --brand <brand.md>        brand profile (YAML front matter) for brand/* rules
  --direction <file>        confirmed direction (YAML front matter with style:) for direction/* rules
  --adapter <list>          acss | tailwind | etch | bricks (comma-separated)
  --lang <de|en|auto|...>   copy language (default: auto per file); other codes skip the word lists
  --format <text|json|md>   output format (md only with --list-rules)
  --fail-on <error|warn|info|none>   exit 1 if findings at/above this level (default: error)
  --config <file>           config file (default: ./.slop-lint.json if present)
  --md-code                 also lint fenced css/html code blocks in Markdown
  --list-rules              print the rule table
`;
  if (err) { process.stderr.write(`slop-lint: ${err}\n${txt}`); process.exit(2); }
  process.stdout.write(txt); process.exit(0);
}
// A config, profile or direction file that cannot be used: the message alone, without the option list.
function fail(err) { process.stderr.write(`slop-lint: ${err}\n`); process.exit(2); }
// A path as the user would type it: relative to the current folder when it lies inside it.
const shown = (p) => { const r = path.relative(process.cwd(), p); return r && !r.startsWith('..') && !path.isAbsolute(r) ? r : p; };
function listRules(format) {
  const rows = RULES.map((r) => ({ id: r.id, severity: r.severity, adapter: r.needs || (r.adapter ? `--adapter ${r.adapter}` : r.id.startsWith('brand/') ? 'brand' : ''), message: r.message, fix: r.fix }));
  if (format === 'json') return process.stdout.write(JSON.stringify(rows, null, 2) + '\n');
  if (format === 'md') {
    process.stdout.write('| Rule | Severity | Needs | Flags | Fix |\n| --- | --- | --- | --- | --- |\n');
    for (const r of rows) process.stdout.write(`| \`${r.id}\` | ${r.severity} | ${r.adapter || 'core'} | ${r.message.replace(/\|/g, '\\|')} | ${r.fix.replace(/\|/g, '\\|')} |\n`);
    return;
  }
  for (const r of rows) process.stdout.write(`${r.id.padEnd(34)} ${r.severity.padEnd(5)} ${r.message}\n`);
}

function main() {
  // A reader that stops early (| head -1) is no error: end quietly, with the exit code decided so far. The write then
  // fails with EPIPE, on macOS at times with ENOTCONN or ECONNRESET, because the pipe to another process is a socket there.
  for (const stream of [process.stdout, process.stderr]) stream.on('error', (e) => { if (['EPIPE', 'ENOTCONN', 'ECONNRESET'].includes(e.code)) process.exit(); else throw e; });
  const args = parseArgs(process.argv.slice(2));
  if (args.listRules) return listRules(args.format);
  let fileCfg = {}, cfgDir = process.cwd();
  const cfgPath = args.config || (fs.existsSync('.slop-lint.json') ? '.slop-lint.json' : null);
  if (cfgPath) {
    try { fileCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); cfgDir = path.dirname(path.resolve(cfgPath)); }
    catch (e) { fail(`cannot read config ${cfgPath}: ${e.message}`); }
  }
  const overrides = {};
  for (const [id, v] of Object.entries(fileCfg.rules || {})) {
    const s = typeof v === 'string' ? v : v && v.severity;
    if (!['off', 'info', 'warn', 'error'].includes(s)) fail(`invalid severity for ${id} in config`);
    overrides[id] = s;
  }
  const dataDir = findProjectData(process.cwd());
  const setup = loadSetup(dataDir);
  const setupAdapters = [setup.framework, setup.builder].map((v) => String(v || '').toLowerCase()).filter((v) => ['acss', 'tailwind', 'etch', 'bricks'].includes(v)).join(',');
  const adapters = new Set(String(args.adapters ?? fileCfg.adapter ?? fileCfg.adapters ?? setupAdapters).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
  for (const a of adapters) if (!['acss', 'tailwind', 'etch', 'bricks'].includes(a)) usage(`unknown adapter ${a}`);
  // de-AT counts as de; every other language tag runs the rules that don't depend on a word list.
  const langIn = String(args.lang ?? fileCfg.lang ?? setup.language ?? 'auto').trim().toLowerCase() || 'auto';
  if (langIn !== 'auto' && langIn !== 'other' && !/^[a-z]{2,3}(?:[-_][a-z0-9]+)*$/.test(langIn)) usage(`unknown lang ${langIn}`);
  const lang = langIn === 'auto' ? 'auto' : /^(?:de|en)(?![a-z0-9])/.test(langIn) ? langIn.slice(0, 2) : 'other';
  if (lang === 'other') process.stderr.write(`slop-lint: no word lists for language "${langIn}"; copy is checked by the language-neutral and brand rules only\n`);
  const format = args.format;
  if (!['text', 'json'].includes(format)) usage(`unknown format ${format}`);
  const failOn = args.failOn ?? fileCfg.failOn ?? 'error';
  if (!['error', 'warn', 'info', 'none'].includes(failOn)) usage(`invalid --fail-on ${failOn}`);
  let brandPath = args.brand ?? (fileCfg.brand ? path.resolve(cfgDir, fileCfg.brand) : null);
  if (!brandPath && dataDir && String(setup.brand || '').toLowerCase() !== 'none') {
    const cand = path.resolve(dataDir, typeof setup.brand === 'string' && setup.brand.endsWith('.md') ? setup.brand : 'brand.md');
    if (fs.existsSync(cand)) brandPath = cand;
  }
  let brand = null;
  if (brandPath) {
    try { brand = loadBrand(brandPath); } catch (e) { fail(e.code ? `cannot read brand profile ${shown(brandPath)}: ${e.message}` : `brand profile ${shown(brandPath)}: ${e.message}`); }
  }
  // Style position: the direction file wins over the brand profile, axis by axis.
  const directionPath = args.direction ?? (fileCfg.direction ? path.resolve(cfgDir, fileCfg.direction) : null);
  let directionStyle, direction = null;
  if (directionPath) {
    try { direction = loadDirection(directionPath); } catch (e) { fail(`cannot read direction ${directionPath}: ${e.message}`); }
    directionStyle = direction.style;
  }
  const brandStyle = parseStyle(brand?.style), dirStyle = parseStyle(directionStyle);
  if (brandStyle.error) fail(`brand profile ${shown(brandPath)}: ${brandStyle.error}`);
  if (dirStyle.error) fail(`direction ${directionPath}: ${dirStyle.error}`);
  const style = { ...brandStyle.style, ...dirStyle.style };
  if (directionPath && !Object.keys(style).length) process.stderr.write(`slop-lint: no style position in ${directionPath} or the brand profile; direction/* rules skipped\n`);
  const cfg = {
    lang, adapters, brand, overrides, style,
    thresholds: { ...THRESHOLDS, ...(fileCfg.thresholds || {}) },
    brandRe: { words: brand && wordRe(brand.banned_words.map(esc)), phrases: brand && phraseRe(brand.banned_phrases), claims: brand && phraseRe(brand.claims_never) },
    palette: brand ? brand._hex.map(hexToRgb).filter(Boolean) : [],
    ignore: (fileCfg.ignore || []).map(globToRe),
    mdCode: args.mdCode || !!fileCfg.markdownCode,
    unreadable: [],
    links: [],
  };
  const files = [];
  // A path that isn't there means something was not checked: exit 2, never a clean result.
  const missing = args.paths.filter((p) => !fs.existsSync(path.resolve(p)));
  for (const p of args.paths.length ? args.paths : ['.']) walk(path.resolve(p), files, cfg);
  // The brand profile lists banned words on purpose: never lint it as copy, only report that it parsed.
  let profileNamed = false;
  if (brandPath) {
    const bp = path.resolve(brandPath);
    const before = files.length;
    for (let i = files.length - 1; i >= 0; i--) if (path.resolve(files[i].abs) === bp) files.splice(i, 1);
    profileNamed = files.length < before;
    if (profileNamed && format === 'text') {
      process.stdout.write(`brand profile ${path.relative(process.cwd(), bp)}: parsed, ${brand.banned_words.length} banned words, ${brand.banned_phrases.length} banned phrases, ${brand.claims_never.length} claims never, ${brand._hex.length} colors, ${brand.fonts.length} fonts. Not linted as copy.\n`);
    }
  }
  const findings = [];
  for (const f of files) findings.push(...lintPath(f.abs, f.rel, cfg));
  const flagged = new Set(findings.map((x) => x.file)).size;
  // A direction nobody confirmed: said once, before the findings that are measured against it. It is no checked file.
  if (direction?.confirmedLine) findings.unshift(...on([mkMeta(shown(directionPath), 'direction/not-confirmed', cfg, direction.confirmedLine)]));
  const count = { error: 0, warn: 0, info: 0 };
  for (const x of findings) count[x.severity]++;
  if (format === 'json') {
    process.stdout.write(JSON.stringify({ tool: 'slop-lint', version: 1, filesScanned: files.length, missing, summary: { ...count, files: flagged },
      options: { lang, adapters: [...adapters], brand: brandPath || null, direction: directionPath || null, style, failOn }, findings }, null, 2) + '\n');
  } else {
    for (const x of findings) process.stdout.write(`${x.file}:${x.line}:${x.column}  ${x.severity.padEnd(5)}  ${x.rule}  ${x.message}  → ${x.fix}\n`);
    process.stdout.write(`${findings.length ? '\n' : ''}slop-lint: ${count.error} error(s), ${count.warn} warning(s), ${count.info} info in ${flagged} of ${files.length} file(s)\n`);
  }
  const min = SEV_RANK[failOn] || Infinity;
  process.exitCode = findings.some((x) => SEV_RANK[x.severity] >= min) ? 1 : 0;
  if (cfg.links.length) {
    const more = cfg.links.length - 10;
    process.stderr.write(`slop-lint: ${cfg.links.length} symbolic link(s) not followed: ${cfg.links.slice(0, 10).join(', ')}${more > 0 ? `, and ${more} more` : ''} (name a link as a path to check what it points to)\n`);
  }
  if (missing.length || cfg.unreadable.length) process.exitCode = 2;
  else if (!files.length && !profileNamed) process.stderr.write('slop-lint: no file to check (wrong folder, file type or ignore list?)\n');
}

main();
