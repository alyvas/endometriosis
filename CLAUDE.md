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

**Coverage: 103 endo-confirmed providers, 30 states** (CA 14, FL 11, MA 8, NY 8, AZ 7,
TX 7 …) in `providers.generated.json` (448 total records; the rest are OB/GYNs not yet
confirmed and are hidden by the search filter). Each confirmed provider carries an endo
flag (`endometriosis_focus` / `performs_endometriosis_excision` / `endometriosis_center_of_excellence`)
set from their own institutional bio, plus `endo_source` (the bio URL) and `endo_quote`.

**The app is shipped and driven-verified** (build → `tests/serve.mjs` → Playwright, 21/21).

## The provider directory — how it's built

Three-tier signal model, **free / public-domain / no-ToS sources only**:
- **Tier A — verified** (`verified:true`): hand-curated from vetted directories, entered
  by a human from public facts. Never scraped.
- **Tier B — bio-confirmed**: endo flag set from the provider's own institutional bio.
- The app shows only A ∪ B (`searchSurgeons` filters on `treatsEndometriosis()`).

**NPPES base** (`fetch-providers.mjs`): pulls OB/GYN physicians from the public-domain
NPPES NPI registry, keeps primary taxonomy `207V00000X` (OB/GYN) · `207VG0400X` (Gyn) ·
`207VF0040X` (Urogyn/FPMRS) and MD/DO (or blank) credentials, drops Gyn-Onc / Repro-Endo /
non-physicians. NPPES has **no endometriosis taxonomy and no websites** — it's only the
base; the endo signal comes from bio confirmation. `skip` caps at 1000 → dense states must
be **sharded by city/postal** (not yet built — needed for the national sweep below).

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

**1 — National OB/GYN sweep (the big one).** Build the full US + territories directory:
find bio URLs for **every MD/DO OB/GYN in the US + territories**, Playwright-fetch their bio
text, extract endo confirmation, then write the final `providers-included` / `providers-excluded`.
- Start from a **clean NPPES NPI run**: pull all OB/GYN physician NPIs nationwide (needs the
  city/postal **sharding** for dense states — build it into `fetch-providers.mjs`). Fold in
  the existing 448 (incl. the broad Ohio base — **don't drop it**; delete only clearly
  irrelevant/duplicate records) and **dedupe NPIs**.
- Run the lean pipeline in **batches** (Sonnet discovery ≤~40 doctors/agent → `fetch-bios.mjs`
  → Sonnet extract → `apply-bio-extract.mjs`), resumable via the `bio-text/` cache.
- **`build-registries.mjs`** writes the final registries; **`tests/data-integrity.mjs`** must
  pass: NPIs valid + unique within each file + no overlap across files, every included has a
  bio_url + required fields, valid exclusion reasons, and every registry NPI exists in
  `providers.generated.json`. Add further checks as the data reveals needs.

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
  `npiregistry.cms.hhs.gov`) — Sonnet discovery agent → `fetch-bios.mjs` → Sonnet extract →
  `apply-bio-extract.mjs` → `build-registries.mjs`.
- Enrichment/discovery subagents default to **Sonnet** via `.claude/settings.local.json`
  (git-ignored: `{"env":{"CLAUDE_CODE_SUBAGENT_MODEL":"claude-sonnet-5"}}`) — recreate after a fresh clone.
