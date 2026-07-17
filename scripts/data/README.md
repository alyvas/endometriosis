# Provider data pipeline

The app reads `src/data/providers.generated.json`. That file is **generated** by
`scripts/fetch-providers.mjs` from two inputs:

1. **NPPES** — the public-domain CMS NPI registry (the broad OB/GYN base, unverified).
2. **`providers.curated.json`** — a hand-maintained overlay of *verified* endometriosis
   specialists (real websites, phone numbers, `verified: true`, insurance). Overlay fields
   always win over NPPES.

On this `draft` branch both `providers.curated.json` and `providers.generated.json` are
**empty on purpose** — so a real fetch produces real data only, with no placeholder
providers mixed in. The old fictional sample set is preserved in
`providers.curated.example.json` as a format reference (fake `example.com` sites and
`555-01xx` phone numbers — do not ship it).

## Run it (needs outbound HTTPS to npiregistry.cms.hhs.gov)

```bash
# A few states:
node scripts/fetch-providers.mjs --states=OH,NY,PA

# Everything (all 50 states + DC) — large, see the size note below:
node scripts/fetch-providers.mjs --states=ALL

# Offline pipeline test (no network):
node scripts/fetch-providers.mjs --mock=path/to/nppes-response.json
```

This writes `src/data/providers.generated.json` (app data) and
`scripts/data/providers.cache.json` (working cache, git-ignored).

## Caching / diff

A re-run reuses unchanged providers and reports a diff:
`unchanged` (same address + phone → reuse) · `moved` (flagged for review) ·
`new` (unverified) · `dropped` (missing from NPPES for 2 consecutive runs).

## Notes / gotchas

- **Proxies:** Node's built-in `fetch` ignores `HTTP(S)_PROXY`. On a proxied network,
  configure an undici `ProxyAgent` global dispatcher, or run where egress is direct.
- **NPPES limits:** `skip` caps at 1000 (≤1200 records per state+taxonomy). Dense states
  will log a truncation warning — shard those by city/postal code.
- **NPPES has no websites and no "endometriosis specialist" taxonomy.** The base is
  general OB/GYN (marked `verified: false`); real specialist verification + websites come
  from the curated overlay.
- **Size:** a full `--states=ALL` OB/GYN pull is tens of thousands of records — too large to
  bundle whole. Before shipping nationwide, split per-state (`src/data/providers/<ST>.json`,
  lazy-loaded) or serve from a hosted endpoint (see root `CLAUDE.md`).
- **Verify the first real run:** the pipeline is mock-tested, but the live NPPES response
  shape and `taxonomy_description` matching haven't been exercised against the real API —
  check the counts and a few records on the first run.
