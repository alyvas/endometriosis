#!/usr/bin/env node
/**
 * resolve-location-conflicts.mjs — a provider whose NPPES address is stale (they moved,
 * but never updated the registry) was carrying BOTH their current practice AND the old
 * NPPES location, so they surfaced in the wrong state (e.g. a Dallas endo surgeon showing
 * up in an Arizona search because NPPES still lists Mayo Scottsdale).
 *
 * Each such record already carries `location_conflict{nppes_state, nppes_city, roster_state,
 * roster_city, resolved:false}` — the roster (current-practice) location was detected but the
 * stale NPPES one was never dropped. Per the roster-wins rule (CLAUDE.md), this pass, for every
 * UNRESOLVED conflict across all four runtime files:
 *   - removes the stale NPPES entry from `locations[]`,
 *   - recomputes `states[]` / `zips[]` and the flat primary fields from what remains (the roster),
 *   - marks `location_conflict.resolved = true` (kept for provenance).
 * If dropping the NPPES entry would empty `locations[]`, the record is left untouched (safety).
 *
 * USAGE  node providers/pipeline/resolve-location-conflicts.mjs [--dry-run]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const FILES = ['final', 'urls', 'error-urls', 'no-url'].map((k) =>
  resolve(ROOT, `providers/runtime/providers.${k}.json`));
const DRY = process.argv.includes('--dry-run');
const norm = (v) => (v || '').trim().toUpperCase();

let fixed = 0;
for (const path of FILES) {
  if (!existsSync(path)) continue;
  const doc = JSON.parse(readFileSync(path, 'utf8'));
  for (const p of doc.providers) {
    const c = p.location_conflict;
    if (!c || c.resolved !== false) continue;
    const locs = Array.isArray(p.locations) ? p.locations : [];
    if (locs.length < 2) { c.resolved = true; continue; } // nothing to drop
    // Drop the entry that matches the stale NPPES side of the conflict.
    const kept = locs.filter((l) => !(norm(l.state) === norm(c.nppes_state) && norm(l.city) === norm(c.nppes_city)));
    if (!kept.length || kept.length === locs.length) { c.resolved = true; continue; }
    p.locations = kept;
    p.states = [...new Set(kept.map((l) => norm(l.state)).filter(Boolean))];
    p.zips = [...new Set(kept.map((l) => (l.zip || '').trim()).filter(Boolean))];
    const primary = kept[0];
    p.address = primary.address; p.city = primary.city; p.state = norm(primary.state);
    p.zip = primary.zip || ''; if (primary.phone) p.phone = primary.phone;
    c.resolved = true; c.resolution = 'roster'; c.resolved_at = '2026-07-24';
    fixed++;
  }
  if (!DRY) writeFileSync(path, JSON.stringify({ generatedAt: '2026-07-24', providers: doc.providers }, null, 2) + '\n');
}
console.log(`[resolve-location-conflicts] dropped stale NPPES location on ${fixed} provider(s)${DRY ? ' [DRY RUN]' : ''}`);
