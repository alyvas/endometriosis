# EndoScreen — project guide & roadmap

Cross-platform endometriosis screening + specialist-finder app. One Expo (React
Native + react-native-web) codebase targets **web, iOS, and Android**. Routing is
file-based via **Expo Router** (`app/`). Screening runs entirely on-device.

## Current state (resume here)

_Last updated: 2026-07-18 · working branch: `draft` (all commits land here)._

**Repo layout (reorganized 2026-07-18 to keep intermediate cache out of git):**
- `app/` + `src/` — the Expo static-site app (screens + shared UI/scores/theme). Stays at repo
  root because Expo Router resolves `app/` from the project root.
- `providers/runtime/` — app-facing: `surgeons.js`, `insurers.js`, `providers.generated.json`,
  `zip-prefix-to-state.json`.
- `providers/pipeline/` — all the scraping/pipeline `*.mjs` + `data/` (COMMITTED reference only:
  curated overlay, `cbgf-programs.json`).
- `providers/providers-included.json` — COMMITTED registry (`{npi, bio_url}` for endo-confirmed).
- `providers/temp/` — **GITIGNORED regenerable cache**: all intermediate JSON + crawl records +
  `bio-text/` + `providers-excluded.json`. Rebuild with the pipeline scripts; nothing here is
  authoritative. `build-registries.mjs` regenerates both registries.
- `tests/` — Playwright E2E (`site-test.mjs`) + `serve.mjs` (no-store + SPA-fallback static server).
- The three screening scores stay in `src/data/`.

**Done and shipped on `draft`:**
- All three screening scores (Chapron / SAFE / Fauconnier) — exact, validated, with
  age-based routing. Disclaimers + terms in place.
- Specialist finder: **state OR ZIP** search, insurance filter, per-card phone + website,
  provider **badges** (`providerBadges()`), "confirm they treat endometriosis" note for
  unsignalled providers (`needsEndoConfirmation()`), multi-location support (a provider shows
  in every practice state and at each of their ZIPs), and a **printable call-list**
  (`app/call-list.js`; `window.print()` on web, `expo-print` PDF on native).
- Provider pipeline (`scripts/fetch-providers.mjs`): live NPPES pull, taxonomy + physician
  filter, single-JSON diff/caching, curated-overlay merge, enrichment-field preservation on
  refresh. Schema consolidated (`specialty` enum + `specialtyLabel`, `fellowships[]`,
  descriptive `performs_endometriosis_excision` / `endometriosis_center_of_excellence` /
  `endometriosis_focus` flags).

**Current data coverage:** **nationwide (35 states)** — **448 providers** in
`providers.generated.json`. 238 are the original Ohio NPPES base; **210 net-new are the
MIGS-seed nationwide backbone** (213 total carry `fellowships:['MIGS']`). Top states: CA 31,
FL 24, NY 16, PA 15, AZ 14, MA 14, TX 13, MI 10. MIGS providers are **Tier B** (`verified:false`,
endo flags all honest-empty — MIGS-trained ≠ confirmed endo); 18 carry a **location override**
(roster current-practice state wins over a stale NPPES address, flagged `location_conflict`
`resolved:false` for re-check). States with no coverage still show an honest empty state.

**MIGS-seed nationwide MVP — SHIPPED (2026-07-18).** Ran locally: fetched the 59-program CBGF
list from `aagl.org`, crawled 53 US programs with **Codex `gpt-5.6-luna` xhigh** web-search
agents (institutional pages only), verified each crawl (served-model check + institutional
sources + on-page name re-fetch incl. PDF/JS), cross-matched 268 fellows to NPPES (OB/GYN
taxonomy hard gate + rare-surname bonus), and merged the 219 that cleared the ≥0.6 confidence
gate. 48 low-confidence/no-match names parked in `providers/temp/migs-review.json`
(honest, not dropped). Pipeline: `migs-crawl.mjs` → `verify-crawl.mjs` → `nppes-match.mjs` →
`build-migs-seed.mjs` → `fetch-providers.mjs --migs`.

**Directory is now endo-CONFIRMED only (2026-07-18).** Per owner directive, the app shows only
providers bio-confirmed to treat endometriosis; FPMRS is no longer surfaced as a fellowship, and
the "confirm they treat endometriosis" copy is gone. `searchSurgeons` filters on
`treatsEndometriosis()` (curated `verified` OR a bio-confirmed endo flag). Bio-confirmation ran a
Codex **`gpt-5.6-luna` xhigh** crawl per MIGS provider (`bio-confirm.mjs` → `apply-bio-confirm.mjs`;
reads the provider's own institutional bio, sets `endometriosis_focus`/`performs_endometriosis_excision`/
`endometriosis_center_of_excellence` only on an explicit on-page confirmation, model+source+quote
verified). Result: **72 confirmed** (34 excision, 6 center). 67 of 213 crawls returned empty because Codex
usage depleted mid-run — those became the input to the leaner pipeline below.

**LEAN bio pipeline — now the method (2026-07-18), ZERO Codex.** Codex web-search crawls were far
too expensive (692k input tokens/crawl — the model *searching* to find each page). Replaced by a
3-stage split: (1) **discover** — one Sonnet agent finds each doctor's institutional bio URL →
`bio-urls.json` (~91k tokens for 67 doctors, vs 229k *per* doctor before); (2) **fetch** —
`fetch-bios.mjs`, a DETERMINISTIC Playwright script that renders each URL headless (JS-capable),
cleans text → `bio-text/<npi>.txt` (no tokens, idempotent/cached, gitignored per the no-HTML-cache
principle); (3) **extract** — one Sonnet agent reads the saved text (no web) → `bio-extract.json`.
Merge = `apply-bio-extract.mjs`: sets endo flags where confidence ≥0.6 and the quote's words appear
in the saved text (deterministic, no re-fetch, no model-rollout check). Ran on the 67 unchecked →
**+31 confirmed** (13 excision, 2 center). **Directory now = 103 endo-confirmed providers, 30 states**
(CA 14, FL 11, MA 8, NY 8, AZ 7, TX 7 …). 8 of 67 still open (6 no URL found, 2 JS-blocked renders).
Prefer this pipeline for all future bio work; the old `bio-confirm.mjs` (Codex) is deprecated.

**UI: "Ink & Bloom" theme (2026-07-18).** `src/theme.js` rewritten — warm ivory ground, sage accent
(no pink), near-sharp corners, flat hairline shadows, serif display (`fonts.serif`) + sans body
(`fonts.sans`). No botanical illustrations. Applied via tokens app-wide + serif on headings/provider
names. A **printable screening result** was added (`app/results-print.js`, "Print / save my result"
button on results) mirroring the provider call-list (web `window.print`, native `expo-print`).

**In progress / next up:**
- **Re-run bio-confirm on the 67 unchecked** MIGS providers once Codex usage refreshes.
- **Backfill the tail**: MIGS-seed recall is precision-first/incomplete (missed pre-2015 grads
  + fellows with no NPI yet + non-OB/GYN same-names). Broad per-state NPPES sweeps +
  curated Tier A remain the recall backfill. Re-running `--migs` re-checks location conflicts.
- Optional: add a **signal-tier sort** (verified → endo-signal → MIGS/fellowship → location)
  ahead of the current location-only ordering in `searchSurgeons` — approved in principle,
  not yet wired.
- Enrichment subagents default to **Sonnet** via `.claude/settings.local.json` (git-ignored:
  `{"env":{"CLAUDE_CODE_SUBAGENT_MODEL":"claude-sonnet-5"}}`) — recreate this after a fresh clone.

**Provider record schema** (`providers.generated.json` → `providers[]`): `id`(=NPI), `npi`,
`name`, `credential`, `practice`, `taxonomyCode`, flat primary `address`/`city`/`state`/`zip`/
`phone`, `locations[]` + `zips[]` + `states[]` (all practice sites), `insurance[]`, `specialty`
(enum: `obgyn`|`gyn`|`urogyn`) + `specialtyLabel`, `fellowships[]`, `website`, the three
`*_endometriosis_*` booleans, `verified`, `status`, `needsReview`, `enriched_at`,
`website_confidence`, bookkeeping (`locationKey`, `missCount`, `firstSeen`, `lastSeen`).

## Architecture

- `app/` — screens/routes. `src/data/` — scoring models + provider data.
  `src/components/` — shared UI (`ui.js` has the a11y-labelled primitives).
  `src/state/ScreeningContext.js` — the only global state. `src/theme.js` — design tokens.
- **Three exact, validated screening scores** (do not "improve" the math — the
  coefficients are transcribed from the source papers):
  - `src/data/chapronScore.js` — Chapron Score 1, adults (8 factors, C-index 0.81).
  - `src/data/safeScore.js` — SAFE, teens/young adults (6 factors, cut-point ≥2).
  - `src/data/fauconnierScore.js` — Fauconnier ENDOPAIN-4D (21-item logistic, rule-in/out).
- **Everything is a screening aid, never a diagnosis.** Keep the disclaimers and
  "not a diagnostic test" / liability language (`app/terms.js`, `components/Disclaimer.js`).

## Provider search & data pipeline

- App reads `src/data/providers.generated.json` (via `src/data/surgeons.js`).
- `searchSurgeons({ zip, state, insurance })` filters on the provider's authoritative
  `state`; a typed ZIP is mapped to its state via `src/data/zip-prefix-to-state.json`.
  Ordering: **verified specialist → exact ZIP → distance (metro bonus) → city**. No national
  geocoding — distances show only for ZIPs in `ZIP_CENTROIDS`.
- **Refresh script:** `node scripts/fetch-providers.mjs --states=OH,NY` (live NPPES) or
  `--mock=path.json` (offline test). Pulls OB/GYN providers from the public-domain NPPES NPI
  registry, caches by NPI, and diffs: unchanged → reuse; moved → flag; missing → drop after
  2 misses; new → unverified. Merges `scripts/data/providers.curated.json` (hand-verified
  specialists: websites, `verified: true`, insurance) which always wins.
- **Data reality:** NPPES has **no "endometriosis specialist" taxonomy and no websites** —
  it gives the broad OB/GYN base (unverified); the curated overlay supplies the vetted signal.
- **Taxonomy filter:** single NPPES query on "Obstetrics & Gynecology", then keep only primary
  taxonomy `207V00000X` (OB/GYN) · `207VG0400X` (Gynecology) · `207VF0040X` (Urogyn/FPMRS), and
  physician credentials (MD/DO or blank). Gyn-Onc, Repro-Endo, and non-physicians (CNP/NP/PA)
  are dropped. OH: 733 raw → 238 kept.
- **Bio enrichment (no HTML cache):** subagents (Sonnet) read a provider's **own practice site
  or hospital bio only** — never aggregators (Healthgrades/Vitals/Doximity) or the ToS-protected
  specialist directories — and return derived facts only: `website`, `fellowships`, endo flags,
  with a confidence score. Merge is **confidence-gated (≥0.6)** and **preserves prior enrichment
  on refresh** (NPPES-owned fields refresh; enriched fields carried via `before?.x`).

## Provider discovery — decision log (how we find the RIGHT specialists)

The hard problem: NPPES returns *every* OB/GYN but can't tell who does endometriosis excision.
Settled approach after empirical testing — a three-tier signal model, **free/public/no-ToS** only:

- **Tier A — verified** (`verified:true`): hand-curated from vetted directories (iCareBetter
  double-blind video review / SRC / Nancy's Nook) entered by a human from public facts. Never scraped.
- **Tier B — signal:** NPPES surgical subspecialty (urogyn) + bio-enrichment flags (MIGS
  fellowship, endo call-outs). Honest "confirm focus" framing, not proof.
- **Tier C — general OB/GYN:** everyone else, labelled "confirm they treat endometriosis."

**Tested and REJECTED — Medicare CPT 58662 enrichment:** only 16 providers nationwide bill it
with ≥11 beneficiaries (endo patients are reproductive-age, not Medicare-eligible; CMS suppresses
<11-beneficiary cells). Zero signal — do not build.

**MIGS-seed MVP (current direction, validated by probe 2026-07-18):** rather than enriching all
~15–25k OB/GYNs, seed from the population most tied to endo excision — **FMIGS** (now branded
**CBGF**, Complex Benign Gynecology Fellowship, AAGL). Findings:
- Public program list at `aagl.org/cbgf/program-listing/` (~59 programs; freely viewable — the 403
  our fetch tools hit is bot-detection, not a ToS wall; loads locally). No directory-scrape ban.
- Whole living pool ≈ **650–700 US grads** (JMIG: 657 grads 2002–2024, ~50/yr) — ~40× smaller
  than "all OB/GYNs," far higher precision.
- Program pages always list **current** fellows; ~40–60% also list **recent** alumni; few show
  full history. Realistic recall of a "walk every program page" crawl ≈ **50–70%**, systematically
  missing pre-2015 grads and brand-new programs.
- **SHIPPED 2026-07-18.** 53 US programs crawled → 268 fellows → 219 merged (≥0.6). Nationwide,
  35 states. Backfill the tail from the broad NPPES sweep + curated tier later.
- **Web-crawl agents run on Codex** (owner directive), model **`gpt-5.6-luna` xhigh** (or
  `gpt-5.6-terra`; both approved). Web access is the model's native `web_search` tool under a
  read-only sandbox. `verify-crawl.mjs` asserts the *served* model == requested (reads the session
  rollout's `turn_context` — catches silent fallback), checks sources are institutional (hard
  blocklist), and re-fetches each cited page (HTML + PDF via `pdftotext`) to confirm names on-page.
  Launcher gotcha: `codex exec` hangs unless spawned with stdin closed (`stdio:['ignore',...]`).
- **Honest limits:** MIGS-trained ≠ confirmed endo (still bio-confirm; endo flags stay empty);
  not all endo specialists are MIGS (precision-first, incomplete recall). Three-tier model stays.

## Roadmap / TODO (future work)

1. **Cron automation** for `fetch-providers.mjs`: weekly GitHub Actions
   (`.github/workflows/refresh-providers.yml`) that runs the script and commits the updated
   JSON. Add the scaling step: full national data must NOT be bundled — split per-state
   (`providers/<ST>.json`, lazy-loaded) or fetch from a hosted endpoint. Live runs need
   outbound HTTPS to `npiregistry.cms.hhs.gov` (blocked in the current sandbox).
2. **Evidence / "The Science" page** (`app/science.js`): plain-language summary per study
   (Chapron / SAFE / Fauconnier) + a real hyperlink to each article. Add `url`/`doi` to the
   CITATION data in the three score files; render links with `Linking` (pattern in
   `app/surgeon/[id].js`). Surfaces the SAFE + Fauconnier citations About doesn't show.
3. **Style-template system** — refactor `src/theme.js` (static exports) into a
   `ThemeProvider` + `useTheme()` context with multiple palettes + dark mode and a settings
   switch. Migrate the ~11 files importing static `colors`. Default template per the owner's
   direction: **minimalist, elegant, nature-inspired flowing curves, black & white**
   ("Ink & Bloom": near-black on warm white, hairline botanical SVG line motifs, generous
   whitespace, one restrained accent), plus a warm/supportive alt and a high-contrast option.
4. **Full accessibility suite** — adjustable text size (scale-multiplier context),
   **color-blind-safe risk palette** (current red/amber/green risk colors fail CVD — add
   icons/patterns, not color alone), reduced-motion, complete screen-reader labels +
   results announcement, visible focus + web keyboard nav, WCAG AA/AAA contrast audit.
   (Baseline labels already added to the search/detail/call-list controls.)
5. **Internationalization** — `expo-localization` + i18next; externalize all hardcoded copy
   into locale files. Launch **Spanish** and **Simplified Chinese**, then other major US
   languages (Tagalog, Vietnamese, French, Arabic, Korean, Russian, Haitian Creole,
   Portuguese, German). Clinical wording must be **professionally translated**, not machine.
6. **Provider enrichment (optional)** — Google Places for websites/appointment links where
   the curated overlay is thin (note API cost + caching/ToS limits).

## Feasibility notes / gotchas

- NPPES can't identify excision specialists (OB/GYN taxonomy only) and has no websites →
  curated overlay carries `verified` + `website`. Label unverified results honestly.
- NPPES `skip` caps at 1000 → shard dense states by city/postal code.
- Coverage today = **Ohio only** (238 real NPPES providers, 5 bio-enriched with websites);
  other states show an honest empty state until their NPPES fetch is run. The 15 fictional
  curated samples are parked in `providers.curated.example.json` (live overlay is empty).
- Licensing: NPPES is US-Gov public domain (OK to cache/redistribute); curated specialist
  directories are ToS-protected (manual/partnership only); Google Places caching is restricted.
- Provider info in a health context → keep "last updated" date, "verify before booking",
  and keep the printable call-list generation on-device (no upload).

## Dev

- `npm run web` (dev) · `npx expo export --platform web` (static build → `dist/`).
- Verify changes by driving the real app (build → serve `dist/` with SPA fallback →
  Playwright with `/opt/pw-browsers/chromium-1194/chrome-linux/chrome`). Screenshot and look.
- **Working branch: `draft`** — all commits land here.
- **Resuming after a fresh clone:** `git checkout draft && npm install`; recreate
  `.claude/settings.local.json` (see "Current state") for Sonnet subagents. Run the live
  provider pipeline + MIGS-seed crawl **locally** — this sandbox blocks `npiregistry.cms.hhs.gov`
  and `aagl.org`.
