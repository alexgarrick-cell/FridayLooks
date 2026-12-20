#!/usr/bin/env node
/* Builds data/brands.txt, the brand list behind the Brand field's autocomplete and the
   clean-up of AI brand guesses, from the hand-edited lists in tools/brands/*.txt.

   Run after editing a list:   node tools/build-brands.mjs
   Check only (exit 1 on issues, used in CI):   node tools/build-brands.mjs --check

   Source format: one brand per line, other names after " | " (typing one finds the
   brand; an AI guess that says one becomes the brand's name). Lines starting with # are
   notes. _top.txt holds the most common brands: they rank first in suggestions.
   Every file is read, duplicates are merged into the first spelling seen (so _top.txt
   wins, then files in name order), and names that only differ by case, accents,
   spaces or punctuation count as the same brand.

   Output format: line 1 is "#top=N"; then one brand per line, the first N being the
   common ones, other names after "|". */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'tools/brands'), outFile = join(root, 'data/brands.txt');
const check = process.argv.includes('--check');

// Same key as app.js uses for matching: no accents, lowercase, letters and digits only.
const fold = t => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const tidy = t => t.normalize('NFC').replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim();

const files = readdirSync(srcDir).filter(f => f.endsWith('.txt')).sort((a, b) => (a === '_top.txt' ? -1 : b === '_top.txt' ? 1 : a.localeCompare(b)));
const entries = [], byKey = new Map(), issues = [], notes = [];
const rows = [];
for (const f of files) {
  readFileSync(join(srcDir, f), 'utf8').split('\n').forEach((line, i) => {
    line = line.trim();
    if (!line || line.startsWith('#')) return;
    const [name, ...alts] = line.split(' | ').map(tidy);
    if (!name || name.includes('|')) { issues.push(`${f}:${i + 1} can't read "${line}"`); return; }
    if (name.length > 40) issues.push(`${f}:${i + 1} "${name}" is over 40 characters (the Brand field's limit)`);
    rows.push({ f, line: i + 1, name, alts, top: f === '_top.txt' });
  });
}
// Pass 1: brand names. Pass 2: other names, so a real brand name always beats an alias.
for (const r of rows) {
  const k = fold(r.name);
  if (!k) { issues.push(`${r.f}:${r.line} "${r.name}" has no letters or digits`); continue; }
  const have = byKey.get(k);
  if (have) { have.alts.push(...r.alts); if (have.name !== r.name && !r.top) notes.push(`"${r.name}" merged into "${have.name}"`); continue; }
  const e = { name: r.name, top: r.top, alts: [...r.alts], keys: new Set([k]) };
  byKey.set(k, e); entries.push(e);
}
const aliasOf = new Map();
for (const e of entries) {
  const keep = [];
  for (const a of e.alts) {
    const k = fold(a);
    if (!k || e.keys.has(k)) continue;
    const owner = byKey.get(k) || aliasOf.get(k);
    if (owner && owner !== e) { notes.push(`other name "${a}" for "${e.name}" skipped, it already means "${owner.name}"`); continue; }
    aliasOf.set(k, e); e.keys.add(k); keep.push(a);
  }
  e.alts = keep;
}

const top = entries.filter(e => e.top), rest = entries.filter(e => !e.top).sort((a, b) => fold(a.name).localeCompare(fold(b.name)));
const out = `#top=${top.length}\n` + [...top, ...rest].map(e => [e.name, ...e.alts].join('|')).join('\n') + '\n';

if (issues.length) { console.error(issues.join('\n')); process.exit(1); }
if (check) {
  let cur = ''; try { cur = readFileSync(outFile, 'utf8'); } catch {}
  if (cur !== out) { console.error('data/brands.txt is out of date: run node tools/build-brands.mjs'); process.exit(1); }
  console.log(`data/brands.txt is up to date (${entries.length} brands)`);
} else {
  writeFileSync(outFile, out);
  if (process.argv.includes('-v')) console.log(notes.join('\n'));
  console.log(`Wrote data/brands.txt: ${entries.length} brands (${top.length} common), ${aliasOf.size} other names, ${(Buffer.byteLength(out) / 1024).toFixed(1)} KB`);
}
