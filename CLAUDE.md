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
  `insurers.js`, `providers.final.json` (**the displayable set — the app imports this**) +
  `providers.urls.json` + `providers.error-urls.json` + `providers.no-url.json` (the directory data),
  `centers.json` (the COEMIG facility registry — see below), `zip-prefix-to-state.json`.
  **Only `providers.final.json` is committed to git** (owner directive 2026-07-24); the three pool
  files (`urls`/`error-urls`/`no-url`) are **gitignored, local-only working data** — regenerable
  via the pipeline (`fetch-providers.mjs` → … → `split-provider-files.mjs` → `build-final.mjs`). A
  fresh clone has `final.json` (the app runs) but not the pools (re-run the pipeline to rebuild them).
- `providers/pipeline/` — the data pipeline (`*.mjs`) + `data/` (**committed reference
  only**: curated overlay, `cbgf-programs.json`).
  **FOUR FILES, AND ONLY FOUR. Every provider lives in exactly one of them** (owner
  directive 2026-07-24 — `final.json` added as the displayable partition; the other three are pools):
  - `providers.final.json` — **the DISPLAYABLE set. The app imports THIS file ONLY.** A provider
    is in it iff they have a **working `bio_url`** (promoted out of `urls.json`) **AND** are
    **MIGS-fellowship-trained OR actively treat endometriosis** (verified / `*_endometriosis_*`
    flag). A broken link is NEVER displayed, so a working URL is a hard precondition — even an
    endo-confirmed provider with a dead link stays unshown in the pools below.
  - `providers.urls.json` — has a valid/working `bio_url` but is **NOT displayable** (neither MIGS
    nor endo-confirmed). The pool to re-extract from as new signal is found. **Never displayed.**
  - `providers.error-urls.json` — has a `bio_url` that ERRORED (bot-block / timeout / TLS /
    thin / 5xx). Carries `bio_error` (what went wrong). **Never displayed** — the recovery queue.
  - `providers.no-url.json` — no `bio_url`, or the URL was confirmed dead/wrong (404/DNS/410).
    **Never displayed.**
  No NPI may appear in more than one; `data-integrity.mjs` enforces it. `split-provider-files.mjs`
  partitions the three pools by URL status; `build-final.mjs` then carves the displayable
  providers out of `urls.json` into `final.json` (run it LAST, before `data-integrity.mjs`).
  Do NOT add a FIFTH provider JSON — earlier `providers.generated.json` / `providers-included.json`
  / assorted temp registries were all removed because they duplicated this data and drifted.
- `providers/temp/` — **gitignored, regenerable cache**. The two live pieces are
  `bio/bio-text/<npi>.txt` (Playwright-rendered bio text — the Step-1 output and resume key)
  and `bio/bio-extract.json` + `bio/bio-mismatch.json` (Step-2 extraction + quarantine).
  `nppes-cache/` holds the raw national NPPES pull. Everything else here (`cms/`, `orgs/`,
  `migs/`, `directory-index/`, `discovery-chunks/`) is leftover input to the retired discovery
  scripts and can be deleted. Nothing here is authoritative.
- `tests/` — Playwright E2E (`site-test.mjs`), `data-integrity.mjs`, and `serve.mjs`
  (no-store + SPA-fallback static server for driving the export).

## Current state

**6,119 providers total, split across the four runtime files** (2026-07-24):
`providers.final.json` **420** (the DISPLAYABLE set — working bio URL **and** MIGS-trained or
endo-confirmed; the app imports this) · `providers.urls.json` **3,006** (working bio URL but not
displayable — the re-extract pool) · `providers.error-urls.json` **117** (URL errored; never
displayed) · `providers.no-url.json` **2,576** (no URL, or URL confirmed dead; never displayed).
Of the **420 displayed**, **380 actively treat endometriosis** and **40 are MIGS-only** (MIGS
fellowship + working bio link, not yet endo-confirmed), spanning **43 states**. The finder surfaces
only two fellowships — **MIGS** (209) and **FPMRS** (41), the latter where it legitimately
co-occurs (17 MIGS+FPMRS duals). **Fellowships are read from each provider's CREDENTIALS SECTION by a
Sonnet pass** (board certifications + fellowship statements), not deterministic phrase-matching — the
trustworthy method (see fellowship detection below). A card shows at most two fellowship badges,
fellowship line first, then the endometriosis signals; providers rank MIGS-first.
A separate **`providers/runtime/centers.json`** holds **55 AAGL/SRC COEMIG-accredited facilities**
(a FACILITY registry, not providers — it does not affect the four-file rule); the finder pins them
as their own "Centers of Excellence" section and 92 providers carry a `center_id` affiliation.
The rest are hidden by the search filter. Each confirmed provider carries an endo
flag (`endometriosis_focus` / `performs_endometriosis_excision` /
`endometriosis_center_of_excellence`) set from their own institutional bio, plus `endo_source`
(the bio URL) and `endo_quote`.

**National sweep — URL discovery COMPLETE.** The full US NPPES pull is cached (gitignored) at
`providers/temp/nppes-cache/<state>.json` — 21,151 raw OB/GYN-taxonomy records, 56
states/territories, ZIP3-sharded so dense states aren't truncated. After the physician +
endo-taxonomy filter that's a **5,938-provider NPPES universe**, all of which now appear in
one of the four files (plus 179 curated/MIGS-seed records not in NPPES). Discovery ran at a
**~52% hit rate** — the ~48% with no URL are overwhelmingly small private practices that exist
only on aggregator directories, which are barred as sources. **The remaining work is Steps 1–3
(fetch text → Sonnet extract → confirm), not discovery.**

**The app is shipped and driven-verified** (build → `tests/serve.mjs` → Playwright, 21/21).

## The provider directory — how it's built

Three-tier signal model, **free / public-domain / no-ToS sources only**:
- **Tier A — verified** (`verified:true`): hand-curated from vetted directories, entered
  by a human from public facts. Never scraped.
- **Tier B — bio-confirmed**: endo flag set from the provider's own institutional bio.
- **Tier C — MIGS-trained**: holds a MIGS/FMIGS fellowship (deterministically detected from
  bio text), included as an endometriosis-relevant training signal even before bio confirmation.
- The app shows **A ∪ B ∪ C, gated on a working bio link** — precisely the contents of
  `providers.final.json` (built by `build-final.mjs`). The display decision is baked into the data,
  so `searchSurgeons` renders `final.json` as-is with no runtime endo filter.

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

**LEAN bio pipeline — the method (cheap, deterministic middle).** Three stages:
1. **discover** — **DONE (2026-07-23).** Every provider was searched for their own
   institutional bio URL; the result is baked into the runtime files (`bio_url` set, or
   `bio_url_not_found:true`). Rules used, and to reuse if you ever re-run it: institutional /
   first-party pages ONLY; never aggregators (Healthgrades/Vitals/Doximity/Zocdoc/WebMD/US
   News/Castle Connolly…), never ToS directories (iCareBetter/Nook), never LinkedIn/social;
   return nothing rather than a wrong-person page. **~52% hit rate** — the misses are
   overwhelmingly small private practices that exist only on aggregators, plus fellows whose
   program publishes a group roster instead of individual bios.
2. **fetch** — `fetch-bios.mjs`: a **deterministic Playwright** script renders each URL in
   `providers.urls.json` headless (handles JS-rendered bios), EXPANDS collapsed
   accordions/`<details>`/"show more" (skipping nav chrome), pulls schema.org `Physician`
   JSON-LD into a structured `# ` header (name/org/specialty/location/phone), cleans text →
   `providers/temp/bio/bio-text/<npi>.txt`. No model tokens; idempotent + resumable (only
   missing URLs re-fetch) and **self-healing** (re-validates the cache each run, purging pages
   that are actually Access-Denied/soft-404/bot-wall). Drives the **REAL Chrome app**
   (`channel:'chrome'` + webdriver mask) by default — this clears the Akamai/Cloudflare walls
   that 403 bundled Chromium (AdventHealth/Mayo/Cone…); falls back to bundled Chromium when real
   Chrome is absent. **Rejects non-physician pages** (PA/NP/CRNP…) — an MD/DO directory must
   never cache a PA's page under an MD's NPI (wrong-person match). Also writes
   `bio/bio-index.{json,csv}` (per-provider signals for discoverability; `--index-only` rebuilds
   it). Expect real failures (hospital sites bot-block): they are recorded, never fatal.
   Two deterministic cleanup passes ride alongside it (both re-verify with real Chrome, zero
   tokens): `credential-audit.mjs` (quarantines wrong-person/non-physician bios) and
   `prune-dead-urls.mjs` (moves confirmed-dead URLs → no-url; both PROTECT endo-confirmed/verified
   providers from being demoted).
3. **extract** — one Sonnet agent reads the saved text (no web) →
   `providers/temp/bio/bio-extract.json`.
   Merge: `apply-bio-extract.mjs` sets endo flags where confidence ≥0.6 AND the quote's
   significant words appear in the saved text (deterministic word-overlap — no re-fetch, no
   model check needed since the text is on disk).

There is no exclusion registry: a provider's status is readable from the four files
themselves — which file they are in (`final` vs `urls` vs `error-urls` vs `no-url`), the
`bio_status` / `bio_error` fields, whether their bio text has been fetched, and whether the endo
flags / MIGS fellowship are set.

**Removed 2026-07-23** (all recoverable via git history): the old Codex web-search crawl
(`migs-crawl`, `bio-confirm`, `apply-bio-confirm`, `verify-crawl`, `discover-codex`,
`stage-discovery`, `fold-fetched`) — it cost ~692k input tokens per crawl and shared the
ChatGPT rate limit. And, once URL discovery finished, the entire discovery half of the lean
pipeline too (`add-candidates`, `prep-batch`, `merge-batch`, `apply-bio-urls`,
`next-discovery-batch`, `match-providers`, `crawl-search-directory`,
`crawl-directory-playwright`, `build-directory-index`, `resolve-org-domains`,
`fetch-cms-*`, `fetch-facility-websites`, `build-registries`, `backfill-credentials`),
plus `providers.generated.json`, `providers-included.json` and every temp registry/report.
The MIGS-seed still seeded the nationwide backbone (53 CBGF programs → NPPES-matched fellows,
`fellowships:['MIGS']`, Tier B); those records remain.

**Fellowship detection** (`fellowship-lib.mjs`, deterministic, zero tokens) — the FMIGS
fellowship is published under several names, all detected: `MIGS`/`FMIGS`, "minimally invasive
gynecologic/gynecological **surgeries**" (plural — AAGL program pages use it), "minimally invasive
gynecology" without "surgery", "AAGL fellowship", and **"Complex Benign Gynecology"** — Mayo /
Baylor / UConn's name for the SAME program (proven: their fellow pages sit at
`.../minimally-invasive-gynecologic-surgery-fellowship-arizona/` while the title reads "Complex
Benign Gynecology Fellowship"). Older pre-FMIGS names ("advanced laparoscopy", "advanced
gynecologic surgery") fire ONLY behind a `notNear` guard, because gyn-onc and urogyn fellowships
describe themselves identically — a verified false positive was *"two fellowships in advanced
gynecologic surgery: the first in Pelvic Surgery through the division of Gynecologic Oncology…"*.
**Never add**: bare `AAGL` (membership, not a fellowship), bare `MIS` (fires inside MISHRA /
ADMISSIONS), "advanced pelvic surgery fellowship" or "fellowship in gynecologic surgery" (both
ambiguous across subspecialties). `detectFellowships` takes `{re, notNear}` specs for this.

**FELLOWSHIPS ARE READ BY SONNET FROM THE CREDENTIALS SECTION (owner directive 2026-07-24 — the trust
fix).** Deterministic phrase-matching couldn't tell a board certification ("ABOG Focused Practice in
MIGS") from a specialty listing, choked on misspellings ("Laproscopic"), and mistook nav labels
("Fellowship Programs") for fellowships — producing both false positives (a urogynecologist tagged
MIGS because the page said "minimally invasive gynecologic surgeon") and false negatives (Julie Drolet,
whose credentials literally state the ABOG MIGS Focused Practice, went untagged). The fix, a **Sonnet
pass over each displayed provider's credentials section**:
```
node providers/pipeline/fellowship-sonnet-prep.mjs   # → fsonnet/batch-<K>.json: {npi,name,excerpt}
                                                     # excerpt = cleaned page text (nav stripped)
#  → spawn ONE Sonnet agent PER BATCH (8 × ~55): read the credential/board-cert/fellowship statements,
#    output fsonnet/out-<K>.json [{npi, migs, fpmrs, evidence}]. MIGS=true only for a COMPLETED
#    fellowship or the ABOG Focused Practice designation — NOT a "minimally invasive surgeon" job title
#    or a current fellow-in-training. FPMRS=true only for the board cert / fellowship.
node providers/pipeline/apply-fellowship-sonnet.mjs  # merge verdicts; stamp fellowship_source:'sonnet-
                                                     # credentials'. Plus a DETERMINISTIC SAFETY NET that
                                                     # OR-s in UNAMBIGUOUS phrases the model can miss
                                                     # (ABOG Focused Practice, "fellowship in MIGS", the
                                                     # full FPMRS board name) — LLM extraction isn't
                                                     # perfectly consistent, so clear board certs are
                                                     # never lost. Never removes a Sonnet-true tag.
```
`sanitize-fellowships.mjs` then DEFERS to any `fellowship_source:'sonnet-credentials'` record (keeps
its verdict, never re-derives). The old deterministic `detectFellowships` (fellowship-lib.mjs, still
strict — fellowship-context-required, `# signals:` header stripped) remains the fallback for
non-Sonnet records. **Honest recall limit:** a real MIGS surgeon whose page only shows a job title
(e.g. Karli Goldstein — "Board-Certified OB/GYN & Minimally Invasive Gynecologic Surgeon", no
fellowship/board-cert line) is NOT tagged; they're still displayed via their endo signals. Fixing
those needs a richer bio re-fetch, not looser matching.

**Only {MIGS, FPMRS} are surfaced.** `sanitize-fellowships.mjs` **re-derives** fellowships from the
cached bio text (source of truth) and keeps only **MIGS** (the endometriosis fellowship) and **FPMRS**,
which legitimately co-occurs with it — some surgeons are dual-trained in minimally-invasive gyn AND
urogynecology, so a real dual shows BOTH badges (23 do).

**Minimally-invasive-surgery as a SERVICE sub-field.** A page that says minimally invasive surgery (or
the bare "MIGS" acronym) *without* fellowship language isn't a fellowship, but it IS a real surgical
capability. `performsMinimallyInvasive()` (fellowship-lib.mjs, deliberately loose) sets
`minimally_invasive_surgery:true` (same menu guard, `# signals:` stripped). `providerBadges` shows it
as a **"Minimally invasive surgery" badge on the endometriosis-signals row** (second line) — but only
when the provider is NOT a MIGS fellow (the fellowship badge already implies it). It's display-only and
never affects `final.json` membership (108 displayed providers carry it). Everything else (GYN-ONC / MFM / REI / PAG /
CFP) is not an endo signal and, paired with MIGS, is a scatter-detection artifact, so it's dropped.
Separately, if the bio page is a **hospital-wide A–Z specialty menu** that leaked into the cached text
(the tell: an OB/GYN bio naming ≥3 unrelated specialties like Neurosurgery/Cardiology/Dermatology —
`detectFellowships` scans the whole page, so those menus tagged one doctor with every fellowship the
institution offers), **every** harvested tag is dropped; a provider whose only signal was a
menu-harvested MIGS then correctly drops out of `final.json`. Run `sanitize-fellowships.mjs` before
`build-final.mjs`. (The deeper root fix — stripping the nav menu in the bio-text cleaner — awaits a
re-fetch; the sanitizer is the deterministic guard until then.) The `specialtyLabel` for the FPMRS
taxonomy (207VF0040X) is plain **"Urogynecology"** (the "(FPMRS)" jargon was dropped) — a MIGS/endo
surgeon can be NPPES-coded urogyn; specialty ≠ fellowship.

**Two trust tiers (be honest about this).** The endo flags + fellowships are **bio-verified** from the
provider's own institutional page (quote-checked) — high trust. Two fields are inherited from the
**NPPES registry** and only as fresh as the provider's last registration: the **specialty taxonomy**
and the **address**. Both can be stale/miscoded, so:
- `resolve-location-conflicts.mjs` — a provider who moved but never updated NPPES was carrying BOTH
  their current (roster) location and the stale NPPES one, so they surfaced in the wrong state (a
  Dallas endo surgeon showing in an Arizona search). This pass drops the stale NPPES location for
  every `location_conflict{resolved:false}` and marks it resolved. Run it in the pipeline.
- `displaySpecialty()` (surgeons.js) — many bio-confirmed endo/MIGS surgeons are still NPPES-coded
  "Urogynecology (FPMRS)" from an old registration; showing that next to verified endo signals is
  misleading, so for a urogyn-taxonomy provider WITH an endo/MIGS signal the card shows the accurate
  base **"OB/GYN"** instead. (The `specialtyLabel` "(FPMRS)" jargon was also dropped.)
- `relevanceScore()` (surgeons.js) — the finder ranks **MIGS-first**: a MIGS fellowship scores **100**,
  so any MIGS fellow outranks every non-MIGS provider; the rest (verified 6 · excision 5 · center 4 ·
  minimally-invasive-service 2 · endo-focus 1 · center-affiliation 1) order within a tier, location the
  final tie-break. The old per-ZIP "N mi" badge was removed — it measured distance from the *searched
  ZIP* (only ~30 metro centroids), not the user's location, and read as noise.

**Honest limits:** MIGS-trained ≠ treats-endo (that's why we bio-confirm). Recall is
precision-first/incomplete.
**Current fellows** often have no individual bio (only a program roster page), so a provider
in `no-url.json` is not necessarily unfindable forever — re-checking alumni later is worthwhile.
**Fellowship coverage is bounded by bio coverage:** only the 3,426 providers with a working bio URL
(`final.json` ∪ `urls.json`) have text to read, so the 2,693 in error-urls/no-url have UNKNOWN
fellowship status. FMIGS has produced
well over 1,000 US graduates since ~2001, so 472 tagged is likely a third to a half of the real
population — the lever is more bio text, not more patterns.

## The app

**Screening** — three exact, validated scores (do **not** "improve" the transcribed math):
`chapronScore.js` (adults, C-index 0.81), `safeScore.js` (teens/young adults, cut ≥2),
`fauconnierScore.js` (ENDOPAIN-4D). Everything is a **screening aid, never a diagnosis** —
keep the disclaimers + liability language (`app/terms.js`, `components/Disclaimer.js`). A
**printable result** (`app/results-print.js`, web `window.print` / native `expo-print`).

**Top menu** (`src/components/TopNav.js`) — a single persistent site nav rendered once above the
router `<Stack>` in `app/_layout.js` (per-screen Stack headers are off): brand **EndoScreen** (→ home)
plus **Home · Screening · Find care · About**, active section highlighted (`usePathname` → `sectionOf`).
Navigation is menu-driven (replaces the old back-button headers). **Screening** points to **`/checks`**
(`app/checks.js`) — a chooser that asks WHICH validated check to take (Chapron / SAFE / Fauconnier),
rather than dropping straight into one.

**Finder** (`app/find-care.js`) — **responsive**: single-column on mobile, a **two-column card grid**
and wider container (`maxWidth` 1040) once `useWindowDimensions().width ≥ 760`:
- **Live search** — results auto-populate as you type ZIP or pick a state; **no "Search" button**.
- **ZIP + state on one line**, and **mutually exclusive** — typing a ZIP clears the state and vice
  versa (`onZipChange`/`onStateChange`). State is a **write-in autocomplete** (`StateAutocomplete`) —
  type any part of a name, pick from live matches — not a long dropdown.
- **Doctors ⇄ Centers of Excellence toggle** — a segmented control (`view` state) switches the
  results between the doctor list (`Doctors (N)`) and the accredited-facility list
  (`Centers of Excellence (M)`); the fellowship filter + call-list button belong to the Doctors view.
  (A "Map" third tab is planned but deferred — the data has no per-provider coordinates yet.)
- **Centers of Excellence** — the AAGL/SRC **COEMIG-accredited** facilities in the searched area
  (`searchCenters()` in `surgeons.js`, data in `centers.json`), each with location · phone · website,
  distance-sorted, shown when the Centers toggle is active.
  A provider affiliated with one shows "Affiliated with [center]" on their card + detail page
  (`center_id`/`center_name`, set by `match-centers.mjs`). **A COEMIG affiliation does NOT make a
  provider app-visible** — COEMIG accredits minimally-invasive gyn, not endometriosis, so
  visibility stays governed by `final.json` membership (working link + MIGS-or-endo). (Centers do
  not list their affiliated providers — owner directive 2026-07-24.)
  A provider affiliated with one shows "Affiliated with [center]" on their card + detail page
  (`center_id`/`center_name`, set by `match-centers.mjs`). **A COEMIG affiliation does NOT make a
  provider app-visible** — COEMIG accredits minimally-invasive gyn, not endometriosis, so
  visibility stays governed by `final.json` membership (working link + MIGS-or-endo). (Centers do
  not list their affiliated providers — owner directive 2026-07-24.)
- **Fellowship filter** — chips use **full names** ("Minimally Invasive Gynecologic Surgery (MIGS)",
  "Female Pelvic Medicine & Reconstructive Surgery (FPMRS)"), each shown only when a result carries it,
  with an **italic descriptor** of what the fellowship means below the chips (`FELLOWSHIP_LABEL` /
  `FELLOWSHIP_DESC` in `find-care.js`).
- **Card badge order** — `providerBadges` emits **fellowship(s) first** (MIGS, then FPMRS), then the
  endometriosis signals; the card renders them as two rows (fellowship line, then endo line).
- Each provider card: name (serif), **fellowship(s) on the first line, endometriosis signals on the
  next**, then specialty · practice, then location — plus **phone**, **View bio** (links to
  `endo_source`), and Details.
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

**1 — National OB/GYN sweep — URL DISCOVERY IS COMPLETE (2026-07-23); STEP 1 FETCH ~96% DONE (2026-07-24).**
Every MD/DO OB/GYN in the national NPPES cache has been searched for an institutional
bio URL. All 6,119 providers sit in exactly one of the four runtime files:
**598 displayable** (`providers.final.json` — working URL + MIGS-or-endo), **2,828 with a working
URL but not yet displayable** (`providers.urls.json`), **117 with an errored URL**
(`providers.error-urls.json`), and **2,576 with no usable URL** (`providers.no-url.json`).
The whole discovery half of the pipeline (candidate folding, batch prep, URL matching, directory
crawling, CMS/org resolution, registry projection) was retired on completion — those scripts
are gone; recover from git history if ever needed. **Step 1 fetch: 3,430/3,559 URL-bearing
providers (96%) have clean bio text.** The ~121 error-urls are the hard bot-block tier
(uwmedicine/inova/AdventHealth-remainder — datacenter-IP Akamai, unbeatable client-side) plus
TLS/timeout/thin stragglers; recover them via a VPN with `open-error-batch.mjs` +
`ingest-manual-html.mjs`, or by re-running `fetch-bios.mjs` on a residential network.

**What remains — the recovery + extract steps:**
```
# STEP 1 — download + clean the HTML (deterministic Playwright, real Chrome, ZERO model tokens)
node providers/pipeline/fetch-bios.mjs        # urls.json ∪ error-urls.json → bio/bio-text/<npi>.txt
                                              # real Chrome (beats bot-walls) + hidden-panel expand +
                                              # JSON-LD header + block/non-physician rejection + self-heal
                                              # idempotent + resumable; failures recorded, never fatal
node providers/pipeline/credential-audit.mjs  # quarantine wrong-person / non-physician (PA/NP) bios
node providers/pipeline/prune-dead-urls.mjs   # re-verify dead URLs (404/DNS/410/401/PDF) → no-url
node providers/pipeline/apply-bio-status.mjs  # stamp bio_status + bio_link_dead
node providers/pipeline/split-provider-files.mjs   # partition the 3 POOLS (urls/error/no-url) by status
                                              # (all PROTECT endo-confirmed/verified providers)
node providers/pipeline/sanitize-fellowships.mjs   # keep ONLY MIGS; drop nav-menu-harvested MIGS
node providers/pipeline/build-final.mjs       # carve the DISPLAYABLE set (working link + MIGS-or-endo)
                                              # out of urls.json → providers.final.json (run LAST)

# STEP 1b — recover error-urls behind a VPN (manual, patient-facing links matter)
node providers/pipeline/open-error-batch.mjs        # opens 10 error URLs in your browser (uses your VPN)
#  → save each tab as providers/temp/bio/manual-html/<npi>.html
node providers/pipeline/ingest-manual-html.mjs      # render saved HTML → bio-text; promote error-urls → urls

# STEP 2 — Sonnet over the SAVED TEXT (no web access). DONE 2026-07-24; re-run as new bios land.
node providers/pipeline/pre-extract.mjs       # → bio/extract-todo.json + bio/extract-batch<N>.json
#   ONLY bios that MENTION endometriosis are queued: apply-bio-extract cannot confirm a provider
#   whose saved text lacks "endometrios", so extracting the rest is pure wasted tokens
#   (450 of 3,441 — an ~87% saving, no signal lost; fellowships are detected deterministically).
#  → spawn ONE sonnet agent PER BATCH (8 × ~48): reads bio/bio-text/<npi>.txt → bio-extract-batchN.json
#   The agent MUST copy a VERBATIM quote — apply-bio-extract word-overlap-checks it against the
#   saved file, so a paraphrased/hallucinated quote is rejected and the provider is not confirmed.
node providers/pipeline/apply-extract-batch.mjs N   # merge name-matched; wrong-person pages quarantined
                                              # (PROTECTS endo-confirmed providers — reports, never demotes)
node providers/pipeline/apply-bio-extract.mjs # set endo flags + fellowships, gated conf>=0.6 + quote-checked
node providers/pipeline/match-centers.mjs     # link providers → COEMIG centers (affiliation only)
node providers/pipeline/sanitize-fellowships.mjs   # keep ONLY MIGS; drop nav-menu-harvested MIGS
node providers/pipeline/build-final.mjs       # re-carve final.json after new endo/MIGS signal lands

# STEP 3 — verify, then commit
node tests/data-integrity.mjs                 # must pass (25 checks)
git add providers/runtime/providers.*.json && git commit
```
`bio/bio-text/<npi>.txt` is the resume key — a provider whose text is saved is done for Step 1.
Extract agents run **Sonnet** (`CLAUDE_CODE_SUBAGENT_MODEL` + explicit `model: sonnet`).
A Sonnet agent is also the tool for **re-discovering a fresh URL** for an endo-confirmed provider
whose link has rotted (patients must be able to reach the bio + book) — verify the found URL loads,
then set `bio_url`/`endo_source` and re-split.
- **`data-integrity.mjs`** must pass every batch (25 checks). It enforces: every NPI valid +
  unique, **no NPI in more than one of the four files**, `final.json` records each have a working
  http(s) `bio_url` **and** are MIGS-trained or endo-confirmed (a broken link is never displayed),
  `urls.json` records have a `bio_url` and are NOT displayable (no MIGS/endo stranded there — those
  belong in `final.json`), `error-urls.json` records have a `bio_url` + `bio_error`, `no-url.json`
  records have no `bio_url`, and every OB/GYN MD/DO in the NPPES cache appears in one of the four
  files (nobody lost — a broken-link endo provider is legitimately unshown in a pool, never dropped).

**2 — Finder UX rework.** Map view of providers; a **ZIP / state / map toggle**; **write-in
(autocomplete) state** field instead of the long dropdown. (Playwright E2E now guards regressions.)

**3 — Other.** Signal-tier sort (verified → endo → fellowship → location) ahead of the
location-only ordering; per-state NPPES cron (`.github/workflows/`) with per-state split so
national data isn't bundled; "The Science" page linking each study; full a11y suite
(color-blind-safe risk palette, text scaling, reduced motion, WCAG AA); i18n (Spanish +
Simplified Chinese first, professionally translated).

## Provider record schema

All four files share one schema: `{ generatedAt, providers[] }`.

`providers[]`: `id`(=NPI), `npi`, `name` (`"FIRST LAST, MD"`), `credential`, `practice`,
`taxonomyCode`, flat primary `address`/`city`/`state`/`zip`/`phone`, `locations[]` + `zips[]` +
`states[]` (all practice sites), `specialty` (`obgyn`|`gyn`|`urogyn`) + `specialtyLabel`,
`fellowships[]`, `website`, the three `*_endometriosis_*` booleans, `verified`, `status`,
`needsReview`, and bio provenance (`endo_source`, `endo_quote`, `endo_confidence`, `endo_method`,
`endo_confirmed_at`), plus `location_conflict` where a roster/bio overrode a stale NPPES address,
and `migs_source` (program provenance) on MIGS-seeded records. Two diagnostic fields are stamped
by `apply-bio-status.mjs`: `bio_status` (`ok`|`bot_blocked`|`tls_error`|`timeout`|`thin`|`dead`|
`uncached`|… — the Step-1 fetch outcome; does NOT affect app display) and `bio_link_dead: true`
on the rare confirmed provider whose public bio link is verified-404 (the app hides its "View bio"
link — `find-care.js`/`call-list.js`/`surgeon/[id].js` — while keeping the provider searchable).

**The fields that decide which of the four files a provider lives in** (the three pools are
routed by `split-provider-files.mjs`; `build-final.mjs` then promotes the displayable ones):
- `bio_url` + `bio_status:'ok'` (or confirmed with a valid link) ⟹ **`providers.urls.json`**
  (working link). `bio_url` is the ONLY place a discovered URL is stored.
  - …AND (MIGS-fellowship OR a `*_endometriosis_*`/`verified` flag) ⟹ promoted to
    **`providers.final.json`** — the DISPLAYABLE set the app imports. Working link is required, so a
    broken-link provider is never promoted here.
- `bio_url` + `bio_error{status,reason,http,at}` (a site/access failure) ⟹ **`providers.error-urls.json`**
  (never displayed; the recovery queue for `open-error-batch.mjs`).
- `bio_url_not_found: true` (no URL, or URL confirmed dead) ⟹ **`providers.no-url.json`** (never displayed).
  A confirmed provider parked here carries `bio_link_dead:true` — hidden until a fresh URL is found.

`credential` is normalized (`normalizeCredential` in `fetch-providers.mjs`): primary degree
(`MD`/`DO`) first, then other degrees comma-separated, periods stripped, deduped, business
suffixes (PC/PLLC/LTD) dropped — e.g. `"M.D., Ph.D."` → `"MD, PhD"`. The same normalized string
is used for the `name` suffix.

## Dev

- `npm run web` (dev) · `npx expo export --platform web` (static build → `dist/`).
- Drive the real app: `node tests/serve.mjs 8099 &` then `node tests/site-test.mjs`
  (Playwright, needs `dist/`). Data checks: `node tests/data-integrity.mjs`.
- Pipeline (all under `providers/pipeline/`, cache in `providers/temp/`):
  `fetch-providers.mjs --states=OH,NY` (live NPPES; needs outbound HTTPS to
  `npiregistry.cms.hhs.gov`; `--states=ALL --cache-only` stages the national raw cache;
  `--refresh` re-pulls a cached state). Remaining pipeline: `fetch-bios.mjs`
  (real Chrome by default; ignores TLS/cert errors; `--retries=N` retries transient failures;
  `--headed`/`--manual` opens a visible window so a human can click past an interactive challenge;
  `--no-chrome` forces bundled Chromium; `--index-only` rebuilds the discoverability index) →
  `credential-audit.mjs` + `prune-dead-urls.mjs` (deterministic cleanup, `--dry-run` supported) →
  `apply-bio-status.mjs` (stamp `bio_status` + `bio_link_dead`) → `split-provider-files.mjs`
  (partition the 3 pools) → `sanitize-fellowships.mjs` (MIGS-only) → `build-final.mjs` (carve the
  displayable `final.json`) → `pre-extract.mjs` → Sonnet extract agent → `apply-extract-batch.mjs N`
  → `apply-bio-extract.mjs` → `sanitize-fellowships.mjs` → `build-final.mjs` (re-carve) →
  `data-integrity.mjs` (see Roadmap 1).
  VPN recovery of error-urls: `open-error-batch.mjs` (opens 10 URLs in your browser) → save HTML →
  `ingest-manual-html.mjs` (render saved HTML → bio-text, promote error-urls → urls).
  `fetch-bios` needs the real Chrome app installed to beat hospital bot-walls.
- Enrichment/discovery subagents default to **Sonnet** via `.claude/settings.local.json`
  (git-ignored: `{"env":{"CLAUDE_CODE_SUBAGENT_MODEL":"claude-sonnet-5"}}`) — recreate after a fresh clone.
