#!/usr/bin/env node
/**
 * prune-secondary-locations.mjs — display each provider at ONE practice site: their
 * primary NPPES location (owner directive 2026-07-27).
 *
 * THE BUG. NPPES is self-reported and providers rarely de-register a site they have
 * left, so a multi-location NPPES record is usually [current practice, ...training
 * hospitals]. `pickLocation()` in surgeons.js resolves a provider to the site matching
 * the SEARCH, so searching Ohio for Cynthia Arvizo — who practices at Weill Cornell in
 * New York — surfaced her at 9500 Euclid Ave, Cleveland, with Cleveland Clinic's phone
 * number. Her own fellowship evidence names Vanderbilt, and sure enough her third NPPES
 * address is Vanderbilt One Hundred Oaks in Nashville. We were advertising the hospitals
 * where she TRAINED as places a patient could go see her.
 *
 * The tell is that these addresses recur across unrelated providers: Mayo Jacksonville
 * 4x, Vanderbilt 4x, Magee-Womens Pittsburgh 2x, Barnes-Jewish 2x — residency and
 * fellowship sites, not satellite offices.
 *
 * THE RULE. Keep only the primary location. A patient who cannot find a real surgeon in
 * their state is inconvenienced; a patient who calls a hospital where the surgeon has not
 * worked in years is misled, and the phone number makes it worse. So this trades recall
 * for correctness deliberately.
 *
 * NOTHING IS LOST: the dropped sites move to `secondary_locations` on the same record
 * (never read by the app), so a later corroboration pass — e.g. matching a site against
 * the provider's own cached bio text — can promote real satellite offices back.
 *
 * SCOPE. The default drops EVERY secondary site. Note that only ~40% of multi-site
 * providers are multi-STATE; the rest have a second office in the same state, which is
 * far more likely to be a genuine satellite than a stale training site. Pass
 * `--out-of-state-only` to prune just the cross-state sites — that fixes the
 * wrong-state bug exactly while preserving same-state offices (and their ZIPs, which
 * ZIP-radius search uses).
 *
 * IDEMPOTENT: re-running is a no-op once `secondary_locations` is set. Run it before
 * build-final.mjs. Applies to ALL six files so a provider promoted out of a pool later
 * cannot smuggle stale sites back into the app.
 *
 * USAGE  node providers/pipeline/prune-secondary-locations.mjs [--dry-run] [--out-of-state-only]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const FILES = ['final', 'to-review', 'urls', 'error-urls', 'no-url', 'currently-fellows']
  .map((n) => ({ name: n, path: resolve(ROOT, `providers/runtime/providers.${n}.json`) }));
const DRY = process.argv.includes('--dry-run');
const OUT_OF_STATE_ONLY = process.argv.includes('--out-of-state-only');

const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();

/** The provider's real site: the location matching the flat primary fields, else the first. */
function primaryOf(p) {
  const locs = p.locations || [];
  if (!locs.length) return null;
  const byZip = locs.find((l) => l.zip && p.zip && String(l.zip) === String(p.zip)
    && norm(l.address) === norm(p.address));
  if (byZip) return byZip;
  const byAddr = locs.find((l) => norm(l.address) === norm(p.address));
  if (byAddr) return byAddr;
  const byCity = locs.find((l) => norm(l.city) === norm(p.city) && norm(l.state) === norm(p.state));
  return byCity || locs[0];
}

function main() {
  const totals = { scanned: 0, pruned: 0, sitesDropped: 0, alreadyPruned: 0 };
  const perFile = {};

  for (const { name, path } of FILES) {
    if (!existsSync(path)) continue;
    const doc = JSON.parse(readFileSync(path, 'utf8'));
    const providers = doc.providers || [];
    let pruned = 0, dropped = 0;

    for (const p of providers) {
      totals.scanned++;
      const locs = p.locations || [];
      if (locs.length <= 1) continue;
      if (p.secondary_locations) { totals.alreadyPruned++; continue; }

      const keep = primaryOf(p);
      if (!keep) continue;
      // Default: every other site is dropped. --out-of-state-only keeps same-state
      // offices (likely real satellites) and drops only the cross-state ones.
      const kept = OUT_OF_STATE_ONLY
        ? locs.filter((l) => l === keep || norm(l.state) === norm(keep.state))
        : [keep];
      const rest = locs.filter((l) => !kept.includes(l));
      if (!rest.length) continue;

      p.secondary_locations = rest;
      p.locations = kept;
      p.zips = [...new Set(kept.map((l) => l.zip).filter(Boolean))];
      p.states = [...new Set(kept.map((l) => l.state).filter(Boolean))];
      // Re-seat the flat fields on the kept site so address/phone can never disagree
      // with locations[0] (surgeons.js falls back to the flat fields).
      p.address = keep.address || p.address;
      p.city = keep.city || p.city;
      p.state = keep.state || p.state;
      p.zip = keep.zip || p.zip;
      p.phone = keep.phone || p.phone;
      p.location_pruned_at = '2026-07-27';
      pruned++; dropped += rest.length;
    }

    perFile[name] = { providers: providers.length, pruned, sitesDropped: dropped };
    totals.pruned += pruned; totals.sitesDropped += dropped;
    if (!DRY && pruned) writeFileSync(path, JSON.stringify(doc, null, 2) + '\n');
  }

  for (const [name, s] of Object.entries(perFile)) {
    console.log(`[prune-locations] ${name.padEnd(10)} ${String(s.providers).padStart(5)} providers · pruned ${s.pruned} · sites dropped ${s.sitesDropped}`);
  }
  console.log(`[prune-locations] total pruned ${totals.pruned}, ${totals.sitesDropped} stale sites moved to secondary_locations (already pruned: ${totals.alreadyPruned})${DRY ? ' [DRY RUN]' : ''}`);
  if (DRY) console.log('[prune-locations] DRY RUN — no files written.');
}
main();
