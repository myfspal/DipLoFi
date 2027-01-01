#!/usr/bin/env node
/**
 * v5 WO-0.1: CHANGELOG.md → src/changelog.json, for the "What's new" card and the guide's footer.
 *
 * Reads the Keep a Changelog sections ("## [5.1.0] - 2026-12-18", then "### Added" / "### Changed" /
 * "### Fixed" with "- " items) and keeps the newest five released versions ([Unreleased] is skipped).
 * Markdown is reduced to plain text: the app shows these lines as text, never as HTML.
 *
 *   node scripts/build-changelog.cjs           write src/changelog.json
 *   node scripts/build-changelog.cjs --check   fail if src/changelog.json is out of date
 *   node scripts/build-changelog.cjs --notes 5.1.0   print that version's section (for a GitHub Release)
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const md = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

const plain = (s) => s.replace(/`([^`]*)`/g, '$1').replace(/\*\*([^*]*)\*\*/g, '$1').replace(/\*([^*\s](?:[^*]*[^*\s])?)\*/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim();

const versions = [];
const raw = {};
let cur = null;
let kind = '';
for (const line of md.split('\n')) {
  const v = /^## \[([^\]]+)\](?:\s*-\s*(\d{4}-\d{2}-\d{2}))?/.exec(line);
  if (v) {
    cur = v[1] === 'Unreleased' ? null : { version: v[1], date: v[2] || '', items: [] };
    if (cur) { versions.push(cur); raw[cur.version] = []; }
    kind = '';
    continue;
  }
  if (!cur) continue;
  raw[cur.version].push(line);
  const k = /^### (\w+)/.exec(line);
  if (k) { kind = k[1].toLowerCase(); continue; }
  const item = /^- (.+)/.exec(line);
  if (item && kind) cur.items.push({ kind, text: plain(item[1]) });
}

const arg = process.argv[2];
if (arg === '--notes') {
  const want = (process.argv[3] || '').replace(/^v/, '');
  if (!raw[want]) { console.error(`No section for ${want} in CHANGELOG.md`); process.exit(1); }
  process.stdout.write(raw[want].join('\n').trim() + '\n');
  process.exit(0);
}

if (versions.length && versions[0].version !== pkg.version) {
  console.error(`CHANGELOG.md's newest version is ${versions[0].version}, package.json says ${pkg.version}: add a section for ${pkg.version}.`);
  process.exit(1);
}
const out = JSON.stringify(versions.slice(0, 5), null, 2) + '\n';
const file = path.join(root, 'src', 'changelog.json');
if (arg === '--check') {
  const have = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (have !== out) { console.error('src/changelog.json is out of date: run npm run changelog'); process.exit(1); }
  console.log('src/changelog.json is up to date');
} else {
  fs.writeFileSync(file, out);
  console.log(`src/changelog.json: ${versions.slice(0, 5).map((v) => v.version).join(', ')}`);
}
