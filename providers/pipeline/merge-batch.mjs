#!/usr/bin/env node
/**
 * merge-batch.mjs — deterministically merge a batch array into a canonical
 * array-of-{npi} file, keyed by NPI (batch entry wins; order preserved:
 * existing NPIs keep position, new ones append).
 *
 * The discovery/extract Sonnet agents write an ISOLATED batch file
 * (bio-urls-batchN.json / bio-extract-batchN.json). This merges it into the
 * canonical bio-urls.json / bio-extract.json without the agent ever rewriting
 * (and risking clobbering) the whole growing array.
 *
 * USAGE  node providers/pipeline/merge-batch.mjs <canonical.json> <batch.json>
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const [canonicalPath, batchPath] = process.argv.slice(2);
if (!canonicalPath || !batchPath) {
  console.error('usage: merge-batch.mjs <canonical.json> <batch.json>');
  process.exit(1);
}
const rd = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fb);

const canonical = rd(resolve(canonicalPath), []);
const batch = rd(resolve(batchPath), []);
if (!Array.isArray(canonical) || !Array.isArray(batch)) {
  console.error('both files must be JSON arrays'); process.exit(1);
}

const byNpi = new Map(canonical.map((e) => [String(e.npi), e]));
let updated = 0, added = 0, skipped = 0;
for (const e of batch) {
  if (!e || !e.npi) { skipped++; continue; }
  const npi = String(e.npi);
  if (byNpi.has(npi)) updated++; else added++;
  byNpi.set(npi, { ...e, npi });
}
const out = [...byNpi.values()];
writeFileSync(resolve(canonicalPath), JSON.stringify(out, null, 1) + '\n');
console.log(`[merge] ${canonicalPath}: +${added} new, ${updated} updated, ${skipped} skipped → ${out.length} total`);
