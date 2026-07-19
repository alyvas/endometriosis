# EndoScreen — project guide & roadmap

Cross-platform endometriosis **screening + specialist-finder** app. One Expo (React
Native + react-native-web) codebase targets **web, iOS, and Android**; routing is
file-based via **Expo Router** (`app/`). Screening runs entirely on-device. The
specialist finder shows **only providers bio-confirmed to treat endometriosis**.

_Working branch: `draft` (all commits land here)._

## Repo layout

- `app/` + `src/` — the Expo app (screens + shared UI / screening scores / theme).
  Stays at repo root: Expo Router resolves `app/` from the project root (fully
  isolating it would need an npm-workspace/monorepo — deferred).
- `providers/runtime/` — app-facing: `surgeons.js` (search + badges + zip geo),
  `insurers.js`, `providers.generated.json` (the directory data), `zip-prefix-to-state.json`.
- `providers/pipeline/` — the data pipeline (`*.mjs`) + `data/` (**committed reference
  only**: curated overlay, `cbgf-programs.json`).
- `providers/providers-included.json` — **committed** registry: `{npi, bio_url}` for every
  endo-confirmed provider (the app-visible set).
- `providers/temp/` — **gitignored, regenerable cache**: all intermediate JSON, the
  `migs-crawl/` + `bio-confirm/` records, `bio-text/`, and `providers-excluded.json`
  (`{npi, name, reason}`). Nothing here is authoritative — rebuild it with the scripts.
- `tests/` — Playwright E2E (`site-test.mjs`), `data-integrity.mjs`, and `serve.mjs`
  (no-store + SPA-fallback static server for driving the export).

## Current state

**Coverage: 122 endo-confirmed providers** in `providers.generated.json` (~608 total
records; the rest are OB/GYNs bio-checked-no-endo or not-yet-processed, all hidden by the
search filter). Each confirmed provider carries an endo flag (`endometriosis_focus` /
`performs_endometriosis_excision` / `endometriosis_center_of_excellence`) set from their own
institutional bio, plus `endo_source` (the bio URL) and `endo_quote`.

**National sweep IN PROGRESS** (roadmap 1). The full US NPPES pull is cached (gitignored) at
`providers/temp/nppes-cache/<state>.json` — 21,151 raw OB/GYN-taxonomy records, 56
states/territories, ZIP3-sharded so dense states aren't truncated (CA 2158, NY 1719, FL 1622,
TX 1385 all recovered past the 1200 ceiling). After the pipeline's physician + endo-taxonomy
filter that's **~5,844 net-new candidate physicians** beyond the original 448. Candidates are
folded into the directory in batches (see below); base-rate confirmation is ~1–2 per 40
(most OB/GYNs are generalists), so full coverage spans multiple nights.

**The app is shipped and driven-verified** (build → `tests/serve.mjs` → Playwright, 21/21).

## The provider directory — how it's built

Three-tier signal model, **free / public-domain / no-ToS sources only**:
- **Tier A — verified** (`verified:true`): hand-curated from vetted directories, entered
  by a human from public facts. Never scraped.
- **Tier B — bio-confirmed**: endo flag set from the provider's own institutional bio.
- The app shows only A ∪ B (`searchSurgeons` filters on `treatsEndometriosis()`).

**NPPES base** (`fetch-providers.mjs`): pulls OB/GYN physicians from the public-domain
NPPES NPI registry, keeps primary taxonomy `207V00000X` (OB/GYN) · `207VG0400X` (Gyn) ·
`207VF0040X` (Urogyn/FPMRS) and **MD/DO credentials only** (owner directive 2026-07-19 — the
strict `isMdOrDo` gate, period/space-insensitive so `M.D.`/`M. D.`/`MD, FACOG` pass; blanks and
nurse/PA creds NP/CNM/PA-C/ARNP/DNP excluded), drops Gyn-Onc / Repro-Endo / non-physicians. NPPES has **no endometriosis taxonomy and no websites** — it's only the
base; the endo signal comes from bio confirmation. NPPES `skip` caps at 1000 (~1200 records
/query) → dense states are **sharded by ZIP3 postal prefix** (`postal_code=NNN*`), derived by
inverting `zip-prefix-to-state.json`, recursively sub-sharding metros (100xx/900xx) by a 4th
digit. `--states=ALL --cache-only` stages the whole country to `providers/temp/nppes-cache/`
(gitignored) without rewriting `generated.json`; territories (PR/VI/GU/AS/MP) use a plain
per-state query. Fast path: one un-sharded state query, ZIP3 fallback only on truncation.

**LEAN bio pipeline — the method (ZERO Codex, cheap, deterministic middle).** Three stages:
1. **discover** — one Sonnet agent finds each doctor's own institutional bio URL →
   `providers/temp/bio-urls.json`. Institutional pages only; never aggregators
   (Healthgrades/Vitals/Doximity/Zocdoc/etc.) or ToS directories (iCareBetter/Nook) or
   LinkedIn. (~91k tokens for 67 doctors.)
2. **fetch** — `fetch-bios.mjs`: a **deterministic Playwright** script renders each URL
   headless (handles JS-rendered bios), cleans text → `providers/temp/bio-text/<npi>.txt`.
   No model tokens; idempotent + resumable (only missing URLs re-fetch), so it's a free cache.
3. **extract** — one Sonnet agent reads the saved text (no web) →
   `providers/temp/bio-extract.json`.
   Merge: `apply-bio-extract.mjs` sets endo flags where confidence ≥0.6 AND the quote's
   significant words appear in the saved text (deterministic word-overlap — no re-fetch, no
   model check needed since the text is on disk).

`build-registries.mjs` then projects the directory into `providers-included.json` +
`providers/temp/providers-excluded.json`. Registry exclusion reasons (enum): `no_endo_signal`
(general OB/GYN, never signalled) · `bio_no_endo` (bio checked, no endo) · `no_bio_found` ·
`render_blocked` · `migs_unchecked` (+ `rei_specialist`/`non_physician`/`not_obgyn`/`gyn_onc`
reserved for the national NPPES sweep).

**Deprecated:** the old Codex web-search crawl (`gpt-5.6-luna/terra` xhigh, `migs-crawl.mjs` /
`bio-confirm.mjs`) — ~692k input tokens per crawl (the model *searching* to find pages) and it
shares the ChatGPT rate limit. The lean pipeline above replaces it. The MIGS-seed still seeded
the initial nationwide backbone (53 CBGF programs → NPPES-matched fellows, `fellowships:['MIGS']`,
Tier B); those records remain, now bio-confirmed via the lean pipeline.

**Honest limits:** MIGS-trained ≠ treats-endo (that's why we bio-confirm). Recall is
precision-first/incomplete. Where a program roster's current-practice state beats a stale
NPPES address, the roster wins and is flagged `location_conflict{resolved:false}` for re-check.

## The app

**Screening** — three exact, validated scores (do **not** "improve" the transcribed math):
`chapronScore.js` (adults, C-index 0.81), `safeScore.js` (teens/young adults, cut ≥2),
`fauconnierScore.js` (ENDOPAIN-4D). Everything is a **screening aid, never a diagnosis** —
keep the disclaimers + liability language (`app/terms.js`, `components/Disclaimer.js`). A
**printable result** (`app/results-print.js`, web `window.print` / native `expo-print`).

**Finder** (`app/find-care.js`):
- **Live search** — results auto-populate as you type ZIP or pick a state; **no "Search" button**.
- **ZIP or state** filter (state via a typed ZIP → `zip-prefix-to-state.json`). Both verified working.
- **Fellowship filter** (chips from the result set); **FPMRS is not a filter** (urogyn
  credential, not an endo signal). Plain-language **fellowship definitions** (MIGS, FPMRS)
  shown on results + the detail page.
- Each provider card: name (serif), the **fellowship/signal on one line**, then specialty ·
  practice, then location — plus **phone**, **View bio** (links to `endo_source`), and Details.
- **No insurance filter** — NPPES has no plan-participation data, so it filtered on empty and
  always broke. Searching MIGS specialists *by insurer* isn't possible from any free/public
  source (would need paid network data or manual curation).
- **No gratuitous emojis** anywhere.
- **Printable call list** (`app/call-list.js`) — shows each provider's real signal (NOT a blanket
  "General OB/GYN"), fellowship on one line, details below; web `window.print` / native `expo-print`.

**Theme: "Viridian"** (`src/theme.js`) — cool near-white ground, near-black ink, a single
restrained **viridian (blue-green) accent `#14776B`**, near-sharp corners, flat hairline
shadows, serif display (`fonts.serif`) + sans body (`fonts.sans`). No illustrations. Tokens
propagate app-wide; `radius`/`fonts`/`shadow` are also tokens.

## Roadmap / next up

**1 — National OB/GYN sweep (the big one) — IN PROGRESS, machinery built & proven.**
Goal: bio-confirm/exclude **every MD/DO OB/GYN in the US + territories**. The NPPES pull,
ZIP3 sharding, national cache, and incremental candidate injection are all built; what
remains is grinding the ~5,844 candidates through the lean pipeline over multiple nights
(base-rate ~1–2 confirmed / 40; the rest become bio-evidenced exclusions).

**The resumable per-batch loop** (each stage is idempotent; `bio-text/<npi>.txt` is the resume key):
```
node providers/pipeline/add-candidates.mjs --limit=40 [--state=CA]   # fold national cache → generated.json (proportional growth)
node providers/pipeline/prep-batch.mjs --limit=40 [--state=CA]       # next unprocessed → bio-targets.json (MIGS-first)
#  → spawn ONE sonnet agent: bio-targets.json → bio-urls-batchN.json (institutional only; null if none)
node providers/pipeline/merge-batch.mjs providers/temp/bio-urls.json providers/temp/bio-urls-batchN.json
node providers/pipeline/fetch-bios.mjs                               # Playwright render → bio-text/ (only new URLs)
node providers/pipeline/pre-extract.mjs                              # batch NPIs with text & no extract → extract-todo.json
#  → spawn ONE sonnet agent: reads bio-text/<npi>.txt → bio-extract-batchN.json (name_matches + verbatim endo quote)
node providers/pipeline/apply-extract-batch.mjs N                    # merge name-matched; PURGE wrong/blocked pages → re-enter discovery (item 2g)
node providers/pipeline/apply-bio-extract.mjs                        # set endo flags, gated + deterministic quote check
node providers/pipeline/build-registries.mjs && node tests/data-integrity.mjs   # must pass
git add providers/runtime/providers.generated.json providers/providers-included.json && git commit
```
Discovery/extract agents run **Sonnet** (`CLAUDE_CODE_SUBAGENT_MODEL` + explicit `model: sonnet`).
Wrong-person / blocked renders (`name_matches:false`) are quarantined to `bio-mismatch.json`
and their cache purged so a later batch retries them — never poisoning the directory.
- **`add-candidates`** grows `generated.json` only by what we bio-process (not all 5,844 at
  once); `--count` reports remaining. Existing 448 (incl. the Ohio base) are already folded &
  deduped by NPI. To refresh raw cache: `fetch-providers.mjs --states=ALL --cache-only`.
- **`data-integrity.mjs`** must pass every batch: NPIs valid + unique within each file + no
  cross-file overlap, every included has an https bio_url, valid exclusion reasons, and every
  registry NPI exists in `providers.generated.json`.

**2 — Finder UX rework.** Map view of providers; a **ZIP / state / map toggle**; **write-in
(autocomplete) state** field instead of the long dropdown. (Playwright E2E now guards regressions.)

**3 — Other.** Signal-tier sort (verified → endo → fellowship → location) ahead of the
location-only ordering; per-state NPPES cron (`.github/workflows/`) with per-state split so
national data isn't bundled; "The Science" page linking each study; full a11y suite
(color-blind-safe risk palette, text scaling, reduced motion, WCAG AA); i18n (Spanish +
Simplified Chinese first, professionally translated).

## Provider record schema

`providers.generated.json → providers[]`: `id`(=NPI), `npi`, `name`, `credential`, `practice`,
`taxonomyCode`, flat primary `address`/`city`/`state`/`zip`/`phone`, `locations[]` + `zips[]` +
`states[]` (all practice sites), `specialty` (`obgyn`|`gyn`|`urogyn`) + `specialtyLabel`,
`fellowships[]`, `website`, the three `*_endometriosis_*` booleans, `verified`, `status`,
`needsReview`, and bio provenance (`endo_source`, `endo_quote`, `endo_confidence`, `endo_method`,
`endo_confirmed_at`), plus `location_conflict` where the roster overrode a stale NPPES state.

## Dev

- `npm run web` (dev) · `npx expo export --platform web` (static build → `dist/`).
- Drive the real app: `node tests/serve.mjs 8099 &` then `node tests/site-test.mjs`
  (Playwright, needs `dist/`). Data checks: `node tests/data-integrity.mjs`.
- Pipeline (all under `providers/pipeline/`, cache in `providers/temp/`):
  `fetch-providers.mjs --states=OH,NY` (live NPPES; needs outbound HTTPS to
  `npiregistry.cms.hhs.gov`; `--states=ALL --cache-only` stages the national raw cache;
  `--refresh` re-pulls a cached state). National sweep loop: `add-candidates.mjs` →
  `prep-batch.mjs` → Sonnet discovery agent → `merge-batch.mjs` → `fetch-bios.mjs` →
  `pre-extract.mjs` → Sonnet extract agent → `apply-extract-batch.mjs N` →
  `apply-bio-extract.mjs` → `build-registries.mjs` → `data-integrity.mjs` (see Roadmap 1).
- Enrichment/discovery subagents default to **Sonnet** via `.claude/settings.local.json`
  (git-ignored: `{"env":{"CLAUDE_CODE_SUBAGENT_MODEL":"claude-sonnet-5"}}`) — recreate after a fresh clone.
