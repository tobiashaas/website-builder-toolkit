#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Tobias Haas
//
// contrast: WCAG 2.x contrast ratios for one color pair or a whole brand palette.
// Node 18+, zero dependencies. Usage: scripts/README.md
//
//   node scripts/contrast.mjs <fg> [bg] [--bg <color>] [--kind text|large|ui] [--level aa|aaa]
//        [--suggest] [--format text|json]
//   node scripts/contrast.mjs --brand website-builder/brand.md [--level aa|aaa] [--suggest]

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const VERSION = '0.1.0';

// WCAG 2.2 thresholds (1.4.3, 1.4.6, 1.4.11). Large text: >= 18pt (24 CSS px), or >= 14pt (18.66 CSS px) bold.
const LEVELS = [
  { key: 'aaNormal', label: 'AA normal text', min: 4.5, sc: '1.4.3' },
  { key: 'aaLarge', label: 'AA large text', min: 3, sc: '1.4.3' },
  { key: 'aaaNormal', label: 'AAA normal text', min: 7, sc: '1.4.6' },
  { key: 'aaaLarge', label: 'AAA large text', min: 4.5, sc: '1.4.6' },
  { key: 'ui', label: 'UI / graphics', min: 3, sc: '1.4.11' },
];
// Which check decides pass/fail for a given --kind and --level.
function requiredKey(kind, level) {
  if (kind === 'ui') return 'ui'; // 1.4.11 has no AAA counterpart
  if (kind === 'large') return level === 'aaa' ? 'aaaLarge' : 'aaLarge';
  return level === 'aaa' ? 'aaaNormal' : 'aaNormal';
}
const minFor = (key) => LEVELS.find((l) => l.key === key).min;

// ---------------------------------------------------------------------------
// Color parsing: hex (3/4/6/8), rgb()/rgba(), hsl()/hsla(), oklch(), a few keywords.
// Returns { r, g, b, a } with r/g/b in 0..255 (floats allowed) and a in 0..1.
// ---------------------------------------------------------------------------
const KEYWORDS = { black: '#000000', white: '#ffffff', transparent: '#00000000' };

function parseColor(input) {
  const s = String(input).trim().toLowerCase();
  if (KEYWORDS[s]) return parseColor(KEYWORDS[s]);
  let m = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((c) => c + c).join('');
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  m = /^(rgba?|hsla?|oklch)\((.*)\)$/.exec(s);
  if (!m) return null;
  const fn = m[1].slice(0, 3);
  // Accept both "r, g, b, a" and "r g b / a".
  let body = m[2].trim();
  let alphaPart = null;
  const slash = body.split('/');
  if (slash.length === 2) { body = slash[0].trim(); alphaPart = slash[1].trim(); }
  else if (slash.length > 2) return null;
  const parts = body.includes(',') ? body.split(',').map((x) => x.trim()) : body.split(/\s+/);
  if (alphaPart === null && parts.length === 4) alphaPart = parts.pop();
  if (parts.length !== 3) return null;
  const a = alphaPart === null ? 1 : num(alphaPart, 1);
  if (a === null) return null;
  if (fn === 'rgb') {
    const ch = parts.map((p) => num(p, 255));
    if (ch.some((v) => v === null)) return null;
    return { r: clamp(ch[0], 0, 255), g: clamp(ch[1], 0, 255), b: clamp(ch[2], 0, 255), a: clamp(a, 0, 1) };
  }
  if (fn === 'okl') {
    const [L, C, H] = parts.map((p) => (p === 'none' ? '0' : p));
    const l = num(L, 1), c = num(C, 0.4), h = angle(H);
    if (l === null || c === null || h === null) return null;
    const lin = oklchToLinear({ L: clamp(l, 0, 1), C: Math.max(0, c), h: (h * Math.PI) / 180 });
    // Outside sRGB each channel is clipped, as Chrome does on an sRGB canvas.
    const outside = lin.some((x) => x < -0.0005 || x > 1.0005);
    const [r, g, b] = lin.map((x) => fromLin(clamp(x, 0, 1)));
    return { r, g, b, a: clamp(a, 0, 1), ...(outside && { outside: true }) };
  }
  const hue = angle(parts[0]);
  const sat = num(parts[1], 1, true);
  const lig = num(parts[2], 1, true);
  if (hue === null || sat === null || lig === null) return null;
  return { ...hslToRgb(hue, clamp(sat, 0, 1), clamp(lig, 0, 1)), a: clamp(a, 0, 1) };
}
// Number or percentage; percent maps to 0..scale. pctOnly: plain numbers are read as percent (hsl s/l).
function num(t, scale, pctOnly = false) {
  const m = /^(-?\d*\.?\d+(?:e-?\d+)?)(%?)$/.exec(t);
  if (!m) return null;
  const v = parseFloat(m[1]);
  if (m[2] || pctOnly) return (v / 100) * scale;
  return v;
}
function angle(t) {
  const m = /^(-?\d*\.?\d+)(deg|turn|rad|grad)?$/.exec(t);
  if (!m) return null;
  const v = parseFloat(m[1]);
  const deg = { turn: v * 360, rad: (v * 180) / Math.PI, grad: v * 0.9 }[m[2]] ?? v;
  return ((deg % 360) + 360) % 360;
}
function hslToRgb(h, s, l) {
  const f = (n) => {
    const k = (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return { r: f(0), g: f(8), b: f(4) };
}
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Source-over compositing in sRGB space, as browsers paint.
function over(top, under) {
  const a = top.a + under.a * (1 - top.a);
  if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
  const mix = (t, u) => (t * top.a + u * under.a * (1 - top.a)) / a;
  return { r: mix(top.r, under.r), g: mix(top.g, under.g), b: mix(top.b, under.b), a };
}

function toHex(c) {
  const h = (v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0');
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
}

// ---------------------------------------------------------------------------
// WCAG 2.x relative luminance and contrast ratio (sRGB, threshold 0.04045 as in WCAG 2.2)
// ---------------------------------------------------------------------------
function channel(v8) {
  const c = v8 / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
function luminance(c) {
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}
function ratio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// ---------------------------------------------------------------------------
// OKLCH (Björn Ottosson's OKLab), used by --suggest to keep hue and chroma
// ---------------------------------------------------------------------------
const toLin = (v) => channel(v);
const fromLin = (c) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function rgbToOklch(c) {
  const r = toLin(c.r), g = toLin(c.g), b = toLin(c.b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L, C: Math.hypot(A, B), h: Math.atan2(B, A) };
}
function oklchToLinear({ L, C, h }) {
  const A = C * Math.cos(h), B = C * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}
// Map into sRGB by lowering chroma at constant L and h.
function oklchToRgb(lch) {
  const inGamut = (v) => v.every((x) => x >= -1e-6 && x <= 1 + 1e-6);
  let lin = oklchToLinear(lch);
  if (!inGamut(lin)) {
    let lo = 0, hi = lch.C;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklchToLinear({ ...lch, C: mid }))) lo = mid; else hi = mid;
    }
    lin = oklchToLinear({ ...lch, C: lo });
  }
  const [r, g, b] = lin.map((x) => fromLin(clamp(x, 0, 1)));
  return { r, g, b, a: 1 };
}
// Nearest darker and lighter shade of fg (same OKLCH hue) that reaches min on bg.
function suggest(fg, bg, min) {
  const start = rgbToOklch(fg);
  const out = {};
  for (const [dir, step] of [['darker', -0.002], ['lighter', 0.002]]) {
    for (let L = start.L + step; L >= 0 && L <= 1; L += step) {
      const c = parseColor(toHex(oklchToRgb({ ...start, L })));
      const r = ratio(c, bg);
      if (r >= min) { out[dir] = { hex: toHex(c), ratio: r, deltaL: +(L - start.L).toFixed(3) }; break; }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Brand profile front matter: the YAML subset parser of slop-lint.mjs, copied line for line (test/run.mjs compares
// the two copies), and the same data-folder lookup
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
// The front matter of a file. strict (the brand profile): a line, bracket or quote that cannot be placed is an error
// that names the line, and a profile without front matter is read as YAML as a whole. Without it (setup.md) such a
// line is skipped.
function frontMatter(file, strict = false) {
  const src = fs.readFileSync(file, 'utf8');
  const m = /^(\uFEFF?(?:[ \t]*\r?\n)*---[ \t]*\r?\n)((?:[\s\S]*?\r?\n)?)---/.exec(src);
  if (!strict) return (m && parseYaml(m[2])) || {};
  try { return parseYaml(m ? m[2] : src.replace(/^\uFEFF/, ''), true, m ? m[1].split('\n').length : 1) || {}; }
  catch (e) { throw new Error(m ? e.message : `${e.message} (no front matter between two --- lines found, so the whole file was read as YAML)`); }
}
function findBrand(start) {
  let dir = path.resolve(start);
  for (;;) {
    const data = path.join(dir, 'website-builder');
    const brand = path.join(data, 'brand.md');
    const setup = path.join(data, 'setup.md');
    if (fs.existsSync(brand) || fs.existsSync(setup)) {
      const s = fs.existsSync(setup) ? frontMatter(setup) : {};
      if (String(s.brand || '').toLowerCase() === 'none') return null;
      const cand = path.join(data, typeof s.brand === 'string' && s.brand.endsWith('.md') ? s.brand : 'brand.md');
      return fs.existsSync(cand) ? cand : null;
    }
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

// Matched by word against the role with "_" read as a space: text_muted, headings and links count.
const TEXT_ROLE = /\b(text|ink|foreground|fg|heading|body|copy|link)s?\b/i;
const SURFACE_ROLE = /\b(surface|background|bg|canvas|paper|base|page)s?\b/i;
const UI_ROLE = /\b(accent|primary|secondary|brand|ui|icon|border|focus|cta|button)s?\b/i;

// Reads the palette and the level. What cannot be read as written is an error, never a color that is left out.
function loadPalette(file) {
  const y = frontMatter(file, true);
  if (!y || typeof y !== 'object' || Array.isArray(y)) throw new Error('no key found (a profile is YAML front matter between two --- lines)');
  const empty = (v) => v === null || v === undefined || (typeof v === 'string' && !v.trim());
  if (!empty(y.colors) && !Array.isArray(y.colors)) throw new Error('colors: expected a list of { name, hex, role }');
  const colors = [];
  (y.colors || []).forEach((item, n) => {
    if (empty(item)) return;
    const map = typeof item === 'object' && !Array.isArray(item);
    if (Array.isArray(item)) throw new Error(`colors: item ${n + 1} is a list; expected { name, hex, role } or a color`);
    // A color on its own ("- #1E4D3A") is a color without name and role.
    const hex = map ? item.hex ?? item.value ?? item.color : item;
    if (empty(hex)) return; // not filled in yet
    const c = typeof hex === 'object' ? null : parseColor(String(hex));
    if (!c) throw new Error(`cannot parse color "${typeof hex === 'object' ? JSON.stringify(hex) : hex}" (${(map && item.name) || `item ${n + 1}`})`);
    colors.push({ name: String((map && item.name) || hex), input: String(hex), role: map && !empty(item.role) ? String(item.role).trim() : '', c });
  });
  const level = empty(y.contrast ?? y.contrast_level) ? '' : String(y.contrast ?? y.contrast_level).trim().toLowerCase();
  if (level && level !== 'aa' && level !== 'aaa') throw new Error(`contrast: "${y.contrast ?? y.contrast_level}" is not one of aa, aaa`);
  return { name: y.name || '', colors, level: level || null };
}

// ---------------------------------------------------------------------------
// Checking
// ---------------------------------------------------------------------------
function check(fg, bg, opts, meta = {}) {
  const base = bg.a < 1 ? over(bg, opts.page) : bg;
  const shown = fg.a < 1 ? over(fg, base) : fg;
  const r = ratio(shown, base);
  const checks = Object.fromEntries(LEVELS.map((l) => [l.key, r >= l.min]));
  const key = meta.kind ? requiredKey(meta.kind, opts.level) : requiredKey(opts.kind, opts.level);
  const res = {
    fg: meta.fgName ?? opts.fgInput, bg: meta.bgName ?? opts.bgInput,
    fgHex: toHex(shown), bgHex: toHex(base), kind: meta.kind || opts.kind,
    ratio: r, ratioText: fmtRatio(r), checks, required: { check: key, min: minFor(key) }, pass: checks[key],
  };
  if (fg.a < 1 || bg.a < 1) res.composited = true;
  // Mid-lightness fill: dark text passes by the formula, white fails, and the dark text still reads poorly.
  const lum = luminance(base);
  if (res.pass && res.kind !== 'ui' && luminance(shown) < lum && lum > 0.18 && lum < 0.37) {
    res.midFill = suggest(base, { r: 255, g: 255, b: 255, a: 1 }, minFor(requiredKey(res.kind, opts.level))).darker;
  }
  if (opts.suggest && !res.pass) {
    res.suggestions = { aa: suggest(shown, base, minFor(requiredKey(res.kind, 'aa'))) };
    if (opts.level === 'aaa' && res.kind !== 'ui') res.suggestions.aaa = suggest(shown, base, minFor(requiredKey(res.kind, 'aaa')));
  }
  return res;
}
// Two decimals, but never print a rounded value that looks like a pass when the raw ratio fails.
function fmtRatio(r) {
  const misleading = LEVELS.some((l) => r < l.min && +r.toFixed(2) >= l.min);
  return misleading ? (Math.floor(r * 1000) / 1000).toFixed(3) : r.toFixed(2);
}

function brandPairs(pal) {
  const is = (re, c) => re.test(c.role.replace(/_/g, ' '));
  const texts = pal.colors.filter((c) => is(TEXT_ROLE, c));
  const surfaces = pal.colors.filter((c) => is(SURFACE_ROLE, c));
  const uis = pal.colors.filter((c) => is(UI_ROLE, c) && !texts.includes(c) && !surfaces.includes(c));
  const pairs = [];
  if (texts.length && surfaces.length) {
    for (const t of texts) for (const s of surfaces) if (t !== s) pairs.push({ fg: t, bg: s, kind: null });
    for (const u of uis) for (const s of surfaces) pairs.push({ fg: u, bg: s, kind: 'ui' });
    // A role without one of the words is in no pair. Say so: a color left out is not a color that passed.
    const skipped = pal.colors.filter((c) => !texts.includes(c) && !surfaces.includes(c) && !uis.includes(c));
    return { mode: 'roles', pairs, skipped };
  }
  for (let i = 0; i < pal.colors.length; i++)
    for (let j = i + 1; j < pal.colors.length; j++) pairs.push({ fg: pal.colors[i], bg: pal.colors[j], kind: null });
  return { mode: 'all-pairs', pairs, skipped: [] };
}

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------
const pad = (s, n) => String(s).padEnd(n);
function printPair(res, opts) {
  const lines = [`${res.fg} on ${res.bg}  ${res.ratioText}:1${res.composited ? `  (composited: ${res.fgHex} on ${res.bgHex})` : ''}`];
  for (const l of LEVELS) {
    const mark = l.key === res.required.check ? '  <- required' : '';
    lines.push(`  ${pad(l.label, 16)} ${pad(`${l.min}:1`, 6)} ${res.checks[l.key] ? 'pass' : 'FAIL'}  (${l.sc})${mark}`);
  }
  lines.push(...midFillLines(res), ...suggestionLines(res));
  return lines.join('\n');
}
function midFillLines(res) {
  return res.midFill ? [`  note: passes, but dark text on a mid-lightness fill reads poorly; change the fill, e.g. white text on ${res.midFill.hex} (${fmtRatio(res.midFill.ratio)}:1) or a clearly lighter fill`] : [];
}
function suggestionLines(res) {
  if (!res.suggestions) return [];
  const out = [];
  for (const [lvl, s] of Object.entries(res.suggestions)) {
    const parts = ['darker', 'lighter'].filter((d) => s[d]).map((d) => `${d} ${s[d].hex} (${fmtRatio(s[d].ratio)}:1, dL ${s[d].deltaL})`);
    out.push(`  suggest ${lvl.toUpperCase()}: ${parts.length ? parts.join(', ') : 'no shade of this hue reaches the level on this background'}`);
  }
  return out;
}
function printMatrix(results, pal, file, opts, mode, skipped) {
  const lines = [`Brand: ${pal.name || path.basename(file)}  (${file})`, `Level: ${opts.level.toUpperCase()}  pairs: ${mode === 'roles' ? 'text and UI roles on surface roles' : 'all pairs (no text/surface roles found)'}`, ''];
  const w = Math.max(...results.map((r) => `${r.fg} on ${r.bg}`.length), 10);
  for (const r of results) {
    const kind = r.kind === 'ui' ? 'ui' : r.kind === 'large' ? 'large' : 'text';
    lines.push(`${r.pass ? 'pass' : 'FAIL'}  ${pad(`${r.fg} on ${r.bg}`, w)}  ${pad(`${r.ratioText}:1`, 9)} ${pad(`${kind} >= ${r.required.min}`, 11)} ${r.fgHex} / ${r.bgHex}`);
    lines.push(...midFillLines(r), ...suggestionLines(r));
  }
  for (const c of skipped) lines.push(`not checked  ${c.name} (${c.input}, ${c.role ? `role "${c.role}"` : 'no role'})`);
  return lines.join('\n');
}
const skippedNote = (skipped) => `${skipped.length} color(s) not checked: the role names no text, surface or UI word`;

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
function usage(msg) {
  if (msg) process.stderr.write(`contrast: ${msg}\n\n`);
  process.stderr.write(`Usage:
  node contrast.mjs <fg> [bg] [options]       one pair (bg defaults to --bg)
  node contrast.mjs --brand <brand.md>        matrix of the brand palette
  node contrast.mjs                           matrix of website-builder/brand.md, found upwards

Colors: #rgb #rgba #rrggbb #rrggbbaa, rgb()/rgba(), hsl()/hsla(), oklch(), black, white.

Options:
  --bg <color>          page background under translucent colors (default #ffffff)
  --kind text|large|ui  what the pair is used for (default text)
  --level aa|aaa        level that decides the exit code (default aa, or contrast: in the brand profile)
  --suggest             nearest darker/lighter shade of the foreground that passes
  --format text|json    output format (default text)
`);
  process.exit(2);
}
// A brand profile that cannot be used: the message alone, without the option list.
function fail(msg) { process.stderr.write(`contrast: ${msg}\n`); process.exit(2); }
// A path as the user would type it: relative to the current folder when it lies inside it.
const shown = (p) => { const r = path.relative(process.cwd(), p); return r && !r.startsWith('..') && !path.isAbsolute(r) ? r : p; };
function parseArgs(argv) {
  const a = { pos: [], bg: null, kind: 'text', level: null, suggest: false, format: 'text', brand: null };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    const val = () => { const eq = x.indexOf('='); if (eq > 0) return x.slice(eq + 1); if (i + 1 >= argv.length) usage(`${x} needs a value`); return argv[++i]; };
    const name = x.split('=')[0];
    if (name === '--bg') a.bg = val();
    else if (name === '--kind') a.kind = val();
    else if (name === '--level') a.level = val().toLowerCase();
    else if (name === '--format') a.format = val();
    else if (name === '--brand') a.brand = val();
    else if (x === '--suggest') a.suggest = true;
    else if (x === '-h' || x === '--help') usage();
    else if (x.startsWith('--')) usage(`unknown option ${x}`);
    else a.pos.push(x);
  }
  if (!['text', 'large', 'ui'].includes(a.kind)) usage(`--kind must be text, large or ui`);
  if (a.level && !['aa', 'aaa'].includes(a.level)) usage(`--level must be aa or aaa`);
  if (!['text', 'json'].includes(a.format)) usage(`--format must be text or json`);
  if (a.pos.length > 2) usage('at most two colors');
  return a;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const page = parseColor(args.bg ?? '#ffffff');
  if (!page) usage(`cannot parse --bg "${args.bg}"`);
  const pageOpaque = page.a < 1 ? over(page, { r: 255, g: 255, b: 255, a: 1 }) : page;
  const opts = { page: pageOpaque, kind: args.kind, level: args.level || 'aa', suggest: args.suggest };
  const json = args.format === 'json';

  if (args.pos.length) {
    const fg = parseColor(args.pos[0]);
    if (!fg) usage(`cannot parse color "${args.pos[0]}"`);
    let bg = pageOpaque, bgInput = args.bg ?? '#ffffff';
    if (args.pos[1]) { bg = parseColor(args.pos[1]); bgInput = args.pos[1]; if (!bg) usage(`cannot parse color "${args.pos[1]}"`); }
    if (fg.outside || bg.outside) process.stderr.write('contrast: color outside sRGB, clipped to it; a wide-gamut screen shows a slightly different color\n');
    const res = check(fg, bg, { ...opts, fgInput: args.pos[0], bgInput });
    if (json) process.stdout.write(JSON.stringify({ tool: 'contrast', version: VERSION, level: opts.level, results: [res], summary: { checked: 1, failed: res.pass ? 0 : 1 } }, null, 2) + '\n');
    else process.stdout.write(printPair(res, opts) + '\n');
    // No process.exit() after a write: on a pipe it cuts the output at the pipe buffer (64 KiB).
    process.exitCode = res.pass ? 0 : 1;
    return;
  }

  const file = args.brand ? path.resolve(args.brand) : findBrand(process.cwd());
  if (!file) usage('no colors given and no website-builder/brand.md found');
  let pal;
  try { pal = loadPalette(file); } catch (e) { fail(e.code ? `cannot read brand profile ${shown(file)}: ${e.message}` : `brand profile ${shown(file)}: ${e.message}`); }
  if (pal.colors.length < 2) fail(`brand profile ${shown(file)} lists fewer than two colors with a color value`);
  if (!args.level && pal.level) opts.level = pal.level;
  const { mode, pairs, skipped } = brandPairs(pal);
  const results = pairs.map((p) => check(p.fg.c, p.bg.c, opts, { fgName: p.fg.name, bgName: p.bg.name, kind: p.kind || opts.kind }));
  const failed = results.filter((r) => !r.pass).length;
  const left = skipped.map((c) => ({ name: c.name, color: c.input, role: c.role }));
  if (json) process.stdout.write(JSON.stringify({ tool: 'contrast', version: VERSION, brand: file, level: opts.level, mode, results, skipped: left, summary: { checked: results.length, failed, skipped: left.length } }, null, 2) + '\n');
  else process.stdout.write(printMatrix(results, pal, file, opts, mode, skipped) + `\n\ncontrast: ${failed} of ${results.length} pair(s) fail ${opts.level.toUpperCase()}${skipped.length ? `; ${skippedNote(skipped)}` : ''}\n`);
  if (json && skipped.length) process.stderr.write(`contrast: ${skippedNote(skipped)} (${skipped.map((c) => c.name).join(', ')})\n`);
  process.exitCode = failed ? 1 : 0;
}

// Run the CLI only when executed directly, so other scripts can import the formula.
export { parseColor, channel, luminance, ratio };
// Compare resolved paths: started through a symlinked skills folder, the two differ as plain strings.
const realPath = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const isMain = Boolean(process.argv[1]) && realPath(fileURLToPath(import.meta.url)) === realPath(process.argv[1]);
if (isMain) {
  // A reader that closes early (| head) is not an error. The write then fails with EPIPE, on macOS at times with
  // ENOTCONN or ECONNRESET, because the pipe to another process is a socket there.
  for (const stream of [process.stdout, process.stderr]) stream.on('error', (e) => { if (!['EPIPE', 'ENOTCONN', 'ECONNRESET'].includes(e.code)) throw e; });
  main();
}
