#!/usr/bin/env node
/*
 * Sanity-check data.json before deploying.
 * Run from the repo root:  node scripts/validate-data.js
 *
 * Checks:
 *   - data.json parses as JSON
 *   - each project has title, shorthand, and description
 *   - every referenced image actually exists in images/
 *   - warns about image files on disk that nothing references (optional cleanup)
 * Exits non-zero if anything is wrong, so it can gate a deploy.
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const errors = [];
const warnings = [];

let data;
try {
  data = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
} catch (e) {
  console.error('✗ data.json does not parse:\n  ' + e.message);
  process.exit(1);
}

const imagesDir = path.join(root, 'images');
const onDisk = new Set(fs.readdirSync(imagesDir));
const referenced = new Set();

// The site serves WebP variants from images-manifest.json; the original
// raster is only a fallback for images not in the manifest. So a reference
// is valid if the manifest has variants for it OR the original is on disk.
let manifest = {};
try {
  manifest = JSON.parse(fs.readFileSync(path.join(root, 'images-manifest.json'), 'utf8'));
} catch {
  warnings.push('images-manifest.json missing or unparseable — falling back to on-disk check only');
}

const projects = Array.isArray(data.projects) ? data.projects : [];
if (!projects.length) errors.push('no projects found');

projects.forEach((p, i) => {
  const who = p.title || p.shorthand || `project[${i}]`;
  if (!p.title) errors.push(`${who}: missing title`);
  if (!p.shorthand) errors.push(`${who}: missing shorthand`);
  if (!p.description) errors.push(`${who}: missing description`);
  (p.images || []).forEach(src => {
    const file = src.split('/').pop();
    referenced.add(file);
    const served = (manifest[file] && manifest[file].variants && manifest[file].variants.length) || onDisk.has(file);
    if (!served) errors.push(`${who}: image not found (no WebP variants and no file) — ${src}`);
  });
});

// phrases sanity
const ph = data.phrases || {};
if (!(ph.openings || []).length) warnings.push('phrases.openings is empty');
if (!(ph.closings || []).length) warnings.push('phrases.closings is empty');

// unreferenced originals (ignore webp variants, icons, and the social image)
const keep = /(-\d+w\.webp$)|^(favicon|webclip|j-momentsafter)\./;
[...onDisk].forEach(f => {
  if (/\.(jpe?g|png)$/i.test(f) && !keep.test(f) && !referenced.has(f)) {
    warnings.push(`unreferenced image on disk: images/${f}`);
  }
});

warnings.forEach(w => console.warn('⚠ ' + w));
if (errors.length) {
  errors.forEach(e => console.error('✗ ' + e));
  console.error(`\n${errors.length} error(s). Fix before deploying.`);
  process.exit(1);
}
console.log(`✓ data.json OK — ${projects.length} projects, all images present.`);
