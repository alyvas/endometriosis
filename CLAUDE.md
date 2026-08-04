# EndoScreen — project guide & roadmap

Cross-platform endometriosis **screening + specialist-finder** app. One Expo (React
Native + react-native-web) codebase targets **web, iOS, and Android**; routing is
file-based via **Expo Router** (`app/`). Screening runs entirely on-device. The
specialist finder shows providers who are **MIGS-fellowship-trained, bio-confirmed to treat
endometriosis, or admitted by a human reviewer** — the three admission reasons, ranked into
five tiers so the endometriosis-confirmed surgeons lead and the rest sort last.

_Working branch: `draft` (all commits land here)._

## Repo layout

- `app/` + `src/` — the Expo app (screens + shared UI / screening scores / theme).
  Stays at repo root: Expo Router resolves `app/` from the project root (fully
  isolating it would need an npm-workspace/monorepo — deferred).
- `providers/runtime/` — app-facing: `surgeons.js` (search + badges + zip geo),
  `insurers.js`, `providers.final.json` (**the displayable set — the app imports this**) +
  `providers.to-review.json` + `providers.currently-fellows.json` + `providers.urls.json` +
  `providers.error-urls.json` + `providers.no-url.json` (the directory data),
  `centers.json` (the COEMIG facility registry — see below), `zip-prefix-to-state.json`.
  **`providers.final.json`, `providers.to-review.json` and `providers.currently-fellows.json` are
  committed to git** (the latter two because
  once a human sets `review_status` to `kept`/`dropped`, that judgement cannot be regenerated); the three pool
  files (`urls`/`error-urls`/`no-url`) are **gitignored, local-only working data** — regenerable
  via the pipeline (`fetch-providers.mjs` → … → `split-provider-files.mjs` → `build-final.mjs`). A
  fresh clone has `final.json` (the app runs) but not the pools (re-run the pipeline to rebuild them).
- `providers/pipeline/` — the data pipeline (`*.mjs`) + `data/` (**committed reference
  only**: curated overlay, `cbgf-programs.json`, `data/audit/` — the 2026-07-24 independent
  ChatGPT bio audit that the two-read agreement gate is computed against — and the SRC set:
  `src-providers.txt` (the pdftotext export), `src-surgeon-audit.json`, `src-surgeon-npi.json`
  (NPPES resolution) and **`src-bio-urls.json`**, which is committed for the same reason the review
  workbooks are: it holds research judgement — "this page is the right Ghadir Salame" — that cannot
  be deterministically regenerated, plus the `needsRuling` set that was deliberately NOT merged).
  **SIX FILES, AND ONLY SIX. Every provider lives in exactly one of them** (owner
  directive 2026-07-24 — `final.json` added as the displayable partition; 2026-07-27 —
  `to-review.json` added as the adjudication queue; 2026-07-31 — `currently-fellows.json`
  added for fellows still in training; the other three are pools):
  - `providers.final.json` — **the DISPLAYABLE set. The app imports THIS file ONLY.** A provider
    is in it iff they have a **working `bio_url`** (promoted out of `urls.json`) **AND** are
    **MIGS-fellowship-trained, OR actively treat endometriosis** (verified / `*_endometriosis_*`
    flag), **OR were kept by a human reviewer** (`review_status:'kept'` + `review_ruled_by:'human'`
    — see "Human ruling as an admission ticket" below) **AND** are not awaiting adjudication
    (`review_status:'pending'`). A broken link is
    NEVER displayed, so a working URL is a hard precondition — even an endo-confirmed provider
    with a dead link stays unshown in the pools below.
  - `providers.to-review.json` — **display eligibility DISPUTED** by two independent bio reads
    (our Sonnet credentials pass vs. the 2026-07-24 ChatGPT audit). **Never displayed** until a
    human rules. See "Two-read agreement gate" below.
  - `providers.urls.json` — has a valid/working `bio_url` but is **NOT displayable** (neither MIGS
    nor endo-confirmed). The pool to re-extract from as new signal is found. **Never displayed.**
  - `providers.error-urls.json` — has a `bio_url` that ERRORED (bot-block / timeout / TLS /
    thin / 5xx). Carries `bio_error` (what went wrong). **Never displayed** — the recovery queue.
  - `providers.no-url.json` — no `bio_url`, or the URL was confirmed dead/wrong (404/DNS/410).
    **Never displayed.**
  - `providers.currently-fellows.json` — in a fellowship they have **NOT yet completed**
    (`current_fellow:true`, set from a programme's CURRENT-fellow roster). **Never displayed** —
    a fellowship badge would claim training that isn't finished. Held rather than dropped
    because these are FUTURE specialists: **re-check them after graduation.**
  No NPI may appear in more than one; `data-integrity.mjs` enforces it. `split-provider-files.mjs`
  partitions the three pools by URL status; `build-final.mjs` then carves the displayable
  providers out of `urls.json` into `final.json` (run it LAST, before `data-integrity.mjs`).
  Do NOT add a SEVENTH provider JSON — earlier `providers.generated.json` / `providers-included.json`
  / assorted temp registries were all removed because they duplicated this data and drifted.
  (`to-review.json` earned its slot because it is a genuine partition, not a duplicate: its
  records are MIGS/endo with working links, so parking them in `urls.json` would trip the
  "nobody displayable is stranded in urls" check and `build-final.mjs` would re-promote them.
  `currently-fellows.json` earned its slot for the opposite reason: those records are ruled
  `'dropped'`, so without their own file they would be indistinguishable from providers a
  human REJECTED — and "not qualified yet" must stay separable from "not qualified".)
- `providers/temp/` — **gitignored, regenerable cache**. The two live pieces are
  `bio/bio-text/<npi>.txt` (Playwright-rendered bio text — the Step-1 output and resume key)
  and `bio/bio-extract.json` + `bio/bio-mismatch.json` (Step-2 extraction + quarantine).
  `nppes-cache/` holds the raw national NPPES pull. Everything else here (`cms/`, `orgs/`,
  `migs/`, `directory-index/`, `discovery-chunks/`) is leftover input to the retired discovery
  scripts and can be deleted. Nothing here is authoritative.
- `tests/` — Playwright E2E (`site-test.mjs`), `data-integrity.mjs`, and `serve.mjs`
  (no-store + SPA-fallback static server for driving the export).

## Current state

_As of 2026-08-01 — the 2026-07-31 human review round and the SRC surgeon sweep are both merged;
`data-integrity.mjs` 36/36 and Playwright 32/32 both pass against this data. Nothing is committed yet._

**6,294 providers total, split across the six runtime files** (2026-08-01):
`providers.final.json` **545** (the DISPLAYABLE set — working bio URL, and MIGS-trained,
endo-confirmed, **or kept by a human reviewer**; the app imports this) ·
`providers.to-review.json` **44** (42 human-rejected + 2 pending; never displayed) ·
`providers.currently-fellows.json` **15** (fellowship not yet completed; never displayed) ·
`providers.urls.json` **3,007** (working bio URL but not
displayable — the re-extract pool) · `providers.error-urls.json` **117** (URL errored; never
displayed) · `providers.no-url.json` **2,566** (no URL, or URL confirmed dead; never displayed).
**163 of those came in on 2026-08-01 from the SRC surgeon sweep** and are stamped
`SRC_MIGS_surgeon:true` (196 records carry the flag in total, including the ones we already held).
None is displayed: SRC accreditation is NOT an admission ticket — display still requires a working
link plus MIGS, a bio-confirmed endo flag, or a human ruling. See "THE SRC SURGEON SWEEP" below.
Of the **545 displayed**, **412 actively treat endometriosis**, **54 are MIGS-only** (MIGS
fellowship + working bio link, not yet endo-confirmed) and **79 are displayed on a human ruling
alone**, spanning **43 states**. The finder surfaces
**four** fellowships (2026-07-30) — **MIGS** (259), **FPMRS** (108), **REI** (13) and
**PAG** (9, pediatric & adolescent gynecology). MIGS is the endometriosis fellowship; the other
three legitimately co-occur with endometriosis care. **Fellowships are read from each provider's CREDENTIALS SECTION by a
Sonnet pass** (board certifications + fellowship statements), not deterministic phrase-matching, and
then **cross-checked against an independent audit** (see the agreement gate below). A card shows at most two fellowship badges,
fellowship line first, then the endometriosis signals; results are ordered by the **five ranking
tiers** (see `providerTier` below).
A separate **`providers/runtime/centers.json`** holds **58 SRC-accredited facilities** (55 COEMIG +
3 added 2026-08-01 for an endometriosis-specific accreditation)
(a FACILITY registry, not providers — it does not affect the six-file rule); the finder pins them
as their own "Centers of Excellence" section and 92 providers carry a `center_id` affiliation.
**All 55 have a verified-working https link** (audited 2026-08-01 — see "Center links" below).
The rest are hidden by the search filter. Each confirmed provider carries an endo
flag (`endometriosis_focus` / `performs_endometriosis_excision` /
`endometriosis_center_of_excellence`) set from their own institutional bio, plus `endo_source`
(the bio URL) and `endo_quote`.

**WHAT IS STILL QUEUED — START HERE (2026-08-01, after the SRC sweep).** In priority order:
1. **Fetch bio text for the 165 newly-added SRC surgeons and run the confirmation gate.** They are
   in `urls.json` with verified bio links but ZERO cached text, so nothing about them can be
   confirmed yet. `fetch-bios.mjs` → `sanitize-fellowships.mjs` → `pre-extract.mjs` → Sonnet →
   `apply-bio-extract.mjs` → `build-final.mjs`. **This is the step that actually displays them**,
   and it is where the West Virginia gap finally closes: all 15 WV surgeons now have links.
   22 carry a `src_bio_hint.migs` and 17 a `src_bio_hint.endometriosis` from the research pass —
   those are HINTS, not flags, and exist only to prioritise extraction (see the sweep section).
2. **The 11 SRC surgeons with no confirmed NPI** (`needsRuling` in `data/src-bio-urls.json`).
   They cannot become records at all — NPI is the record key. Each carries the candidates checked
   and why each was refused. Notable: **Anjali Patel** and **Rafael J. Perez** are genuine ties,
   and **Gary Scott Kasten**'s NPI is deactivated.
3. Everything previously queued: **117 error-urls** behind a VPN (Step 1b), the **15
   currently-fellows** to re-check after graduation, the **3,007 in `urls.json`**, and sheet
   **`2-recall`** of the 2026-07-30 workbook (62 providers, still unreviewed).

The 2026-07-31 adjudication backlog itself is essentially cleared:
`to-review.json`'s 44 records are **42 human-DROPPED** (a permanent record of the decision, not
work) and only **2 machine-pending** (`verification_contradicts_tag`). The real remaining work
is elsewhere: **117 error-urls** to recover behind a VPN (Step 1b), the **15 currently-fellows**
to re-check after graduation, the **2,844 in `urls.json`** to re-extract from as new signal
appears, and sheet **`2-recall`** of the 2026-07-30 workbook (62 providers whose bio mentions
endometriosis but was never confirmed) which is **still unreviewed**. Optional new lead sources
are catalogued under Roadmap 1b.

**National sweep — URL discovery COMPLETE.** The full US NPPES pull is cached (gitignored) at
`providers/temp/nppes-cache/<state>.json` — 21,151 raw OB/GYN-taxonomy records, 56
states/territories, ZIP3-sharded so dense states aren't truncated. After the physician +
endo-taxonomy filter that's a **5,938-provider NPPES universe**, all of which now appear in
one of the six files (plus 179 curated/MIGS-seed records not in NPPES). Discovery ran at a
**~52% hit rate** — the ~48% with no URL are overwhelmingly small private practices that exist
only on aggregator directories, which are barred as sources. **The remaining work is Steps 1–3
(fetch text → Sonnet extract → confirm), not discovery.**

**The app is shipped and driven-verified** (build → `tests/serve.mjs` → Playwright, 22/22).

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

There is no exclusion registry: a provider's status is readable from the six files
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

**HUMAN REVIEW OUTRANKS EVERYTHING (owner directive 2026-07-30).** The 128 disputed providers were
adjudicated by hand in an Excel workbook (`endoscreen-provider-review.xlsx`, sheet `1-disputed`) and
merged by `apply-review-xlsx.mjs`: **123 kept, 5 dropped**. Those records carry
`review_ruled_by:'human'` + `review_status:'kept'|'dropped'`, and **every automated pass must leave
them alone** — `apply-audit-split.mjs` skips them, `sanitize-fellowships.mjs` skips them, and
`build-final.mjs` treats `'dropped'` as a hard block on promotion exactly like `'pending'`.
A machine verdict can always be re-derived; a human ruling cannot.
**The trap this cost us once:** `apply-audit-split` stamps `fellowship_source:'audit-agreed'`, but
`sanitize-fellowships` only recognised `'sonnet-credentials'` as authoritative — so it re-derived
263 adjudicated verdicts with the OLD deterministic detector (the very one the Sonnet pass and the
two-read gate exist to replace), inventing 29 fresh "conflicts" that then yanked those providers out
of the app on the next audit-split. **Any new `fellowship_source` value MUST be added to the skip
list in `sanitize-fellowships.mjs`.**
**And it cost us a SECOND time (2026-07-31):** `apply-verify-results` stamps
`fellowship_source:'tiered-verification'`, which was likewise missing from that skip list — so the
next `sanitize-fellowships` run re-derived those verdicts with the old detector and **28 MIGS
badges vanished**, dropping their providers out of the app. Fixed by hoisting the list into a
single named constant, **`ADJUDICATED_SOURCES`** (`{human-review, audit-agreed,
tiered-verification}`) at the top of `sanitize-fellowships.mjs`. The list is keyed on an
open-ended string, so this WILL recur: **add every new `fellowship_source` value to
`ADJUDICATED_SOURCES` in the same commit that introduces it.** Recovery, if it happens again, is
to re-run `apply-verify-results.mjs --dir=verify` and `--dir=verify2` (idempotent; the verdicts
are preserved in `providers/temp/verify*/out-*.json`), then re-run sanitize + build-final.
The reviewer's `note` column also named ~64 more likely-MIGS/endo providers and 11 roster URLs;
those are extracted to `providers/pipeline/data/review-leads-2026-07-30.md` as a worklist (leads,
not data — each still needs an NPI match, a bio fetch and the normal confirmation gate).
Sheet `2-recall` (62 providers whose bio mentions endometriosis but was never confirmed) is
**not yet reviewed**.

**HUMAN RULING IS AN ADMISSION TICKET (owner directive 2026-07-31)** — the second review round,
`endoscreen-review.xlsx` sheet `review`, merged by `apply-review-2026-07-31.mjs`. 131 rows: **78
kept · 48 dropped · 5 roster additions**. The rule this round forced into existence: until now the
only ways into `final.json` were a MIGS fellowship or a bio-confirmed endo flag, and **72 of the 78
kept providers have NEITHER** — urogynecologists whose pages evidence minimally invasive surgery but
never mention endometriosis. Under the old rule the reviewer's "yes" was a **no-op**: those
providers stayed invisible, indistinguishable from a "no". So `review_status:'kept'` +
`review_ruled_by:'human'` is now a **third, independent reason to display**, asserted by
`build-final.mjs` and `data-integrity.mjs`. It deliberately does **NOT** tick any endometriosis
flag — those providers land in ranking **tier 5** and sort last, which is the honest presentation:
shown because a human vouched for them, not because their page proves endometriosis care.
(Re-running the rule also surfaced **4 providers ruled `kept` in the 2026-07-30 round** whose
rulings the old promotion logic had silently discarded for the same reason.)
Two other things the sheet's columns drive: `treats_endo:'yes'` ticks `endometriosis_focus` with
`endo_method:'human-review'` **only where the record has no endo flag at all** (add-only — a
bio-quoted flag carries its own provenance and is never cleared), and a note of `current fellow`
sets `current_fellow:true`, routing the record to `providers.currently-fellows.json`.
**The `fellowship` column in that sheet is a PREFILL, not a ruling** — it shows the badge each
provider carried BEFORE the verify2 pass, and for five providers still reads `MIGS` where
verification stripped it. `apply-review-2026-07-31.mjs` therefore reads only `npi`, `decision`,
`treats_endo` and `notes`, and never writes `fellowships`. Do not "fix" this by reusing
`apply-review-xlsx.mjs` (which DOES write that column) on this workbook.
Roster additions are handled separately by `apply-review-additions.mjs` — see "Reviewer
additions" below.

**Reviewer additions (2026-07-31) — a name on a roster is not a record.** Five workbook rows carried
no NPI: roster URLs naming **25 providers** to add. A provider record is built from NPPES (address,
phone, taxonomy, practice states), so each name needs three things, and the ruling supplies only the
first: **1** a human saying include them · **2** a real NPI · **3** a bio that CONFIRMS the claim.
Owner directive: *"only include them if they have an actual NPI and confirmed bios."* Outcome:
- **10 were already displayed** (Cara King, Megan Billow, Youssef Youssef, Sadikah Behbehani,
  Melissa Gutierrez, Bruce Kahn, Michelle Park, Edward Tangchitnob, Alexander Wang, Kelly Wright).
- **2 added** by `apply-review-additions.mjs`, both MIGS + endo quoted from their own Cleveland
  Clinic page: **Lindsey Valentine** (1598100059, Cleveland OH) and **Paulette Griffin**
  (1770044091 — listed by the reviewer under Cleveland Clinic *Ohio*, but she practices at
  Cleveland Clinic Martin Health in **FLORIDA**, which is what NPPES agrees with).
- **1 ruled kept in place**: Megan Abrams (1932561032) — cached bio confirms FPMRS + minimally
  invasive surgery, no endometriosis, so she is admitted on the human ruling and ranks tier 5.
- **9 INCONCLUSIVE and NOT added** — real NPIs, but no first-party page proves anything. This is
  a **source-quality** problem, not a reasoning one, and the same one that holds out Kelly Wright's
  peers: Katie Garrelts / Elizabeth Shy / Geoffrey Bowers (Virtua profiles are stubs with a
  boilerplate "professional statement", no fellowship, no endometriosis), Shannon Green / Nichole
  Pardo (foxhallobgyn.com lists names only; the sole per-doctor links are LinkedIn, which is a
  barred source), David Kmak (cached bio has no fellowship / endo / MIS text at all), Mireille
  Truong (her Cedars-Sinai provider page carries no biography text; `bio.cedars-sinai.org` fails
  TLS), Joy Brotherton (first-party practice bio not reachable; evidence is aggregator-only), and
  Lindsay Robinson (the RWJ link is a MyChart scheduling page — the reviewer noted this themselves).
- **3 initially pending**: Joseph Maurice, Randa Hassan, Nicole Massad — resolved by the
  aggregator cross-check below, and they turned out to be three DIFFERENT cases.

**THE AGGREGATOR CROSS-CHECK (owner directive 2026-07-31)** — every unresolved provider was
re-checked against three sources: their institutional bio, **Doximity**, and **US News**. Both
aggregators are barred as bio SOURCES, but `apply-verify-results.mjs` already ranks them tiers
4–5: usable to inform a human ruling, never to auto-apply one. What the sweep showed:

**Aggregators are weak evidence FOR a credential and strong evidence AGAINST one.** Doximity
almost never created a credential; it confirmed absences. **20 of the 21 MIGS badges that
`sanitize-fellowships.mjs` stripped were correctly stripped** — Doximity's education section
listed medical school + residency and no fellowship for 15 of them, and named a DIFFERENT
fellowship for two more (Anna Strohl = Gyn-Onc; Christopher de Haydu = Gyn-Onc, plus an ABOG
*Focused Practice* designation in MIGS, which by our own rule is not a fellowship). The reason
this works: a physician who completed a fellowship lists it on the profile they maintain
themselves. **Use Doximity to refute a badge, not to grant one.**

**The one error was ours, not the detector's.** Noor Dasouki Abu-Alnadi (1477992402) genuinely
holds a UNC MIGS fellowship and treats endometriosis — both stated in a structured education
section on `unchealth.org`. We had cached the THIN `med.unc.edu` department stub instead, so
sanitize found no fellowship in the text and correctly stripped a badge the page never
supported. **The failure mode to remember: a stripped badge can mean the wrong page is
cached, not that the credential is absent.**

**Five first-party pages the discovery pass never found**, two because the provider had
CHANGED INSTITUTION — which no amount of re-reading the old page would ever have revealed:
- **Mireille Truong** (1558536763) — left Cedars-Sinai (whose provider page is a bio-less stub)
  for **MedStar in DC/Maryland**, where her page states the Columbia MIGS fellowship AND
  endometriosis. Tier 1. NPPES still says West Hollywood CA, so her location is overridden.
- **Jennifer Doorey** — left UVA for **Johns Hopkins, Lutherville MD** (not displayable either way).
- **Shannon Green** / **Nichole Pardo** — Foxhall's own site lists names only, but both have
  real **Johns Hopkins** profiles evidencing minimally invasive surgery. Tier 5.
- **David Kmak** — the cached `dmc.org` page is contentless; the reviewer's `hutzelwomens.com`
  link states minimally invasive and robotic surgery. Tier 5.

**A division page is not an individual bio — and the three UIC faculty prove why.** Each has a
personal profile, and they disagree: **Joseph Maurice** completed a MIGS fellowship at St.
Joseph's (tier 1) · **Nicole Massad** states endometriosis interests but NO fellowship (tier 4)
· **Randa Hassan**'s fellowship is **Family Planning**, not MIGS — she works in the MIGS
division without MIGS training, and is EXCLUDED. Any rule that infers training from where a
doctor works gets Hassan wrong, and gets her wrong confidently.

**One aggregator-sourced badge, by explicit owner ruling:** Joy Brotherton (1194731604) —
Doximity lists a completed MIGS fellowship (AdventHealth Orlando, 2006–07), corroborated by an
independent account, but no reachable first-party page states it. Stamped
`fellowship_source:'doximity-verified'` so the provenance is never mistaken for an
institutional confirmation — **and that value is registered in `ADJUDICATED_SOURCES`.**

**The last four, ruled in by the owner 2026-07-31** after comparing bio / Doximity / US News
side by side: Katie Garrelts, Geoffrey Bowers, Elizabeth Shy (Virtua) and Lindsay Robinson
(RWJBarnabas) all practise minimally invasive gynecologic surgery and none states
endometriosis, so all four are admitted on the human ruling with the MIS service flag and NO
endometriosis flag — tier 5, sorting last. Doximity confirmed no fellowship for three of them;
Robinson's **FPMRS** is an owner ruling (her Doximity lists the subspecialty but no fellowship),
stamped `fellowship_source:'human-review'` so sanitize cannot re-derive it away. Her NPPES
record carries no credential string, so `MD` is supplied explicitly — otherwise the card
renders a bare name. Only **Randa Hassan** remains excluded (Family Planning fellowship).

**A 301 to `mychart.rwjbh.org` is NOT a dead bio link** (checked 2026-07-31). RWJBarnabas
provider URLs (`rwjbh.org/doctors/<slug>/`) redirect to a MyChart-hosted page, and **that page
is a full first-party bio** — Philosophy of Care, Clinical Interests, credentials table,
locations, phone. WebFetch alone is misleading here: it reports the redirect and, followed
naively, lands on the generic `/MyChart/-/providers/` index, which looks exactly like a
contentless scheduling stub. **Verify a suspected dead link in a real browser before demoting
it** — Preston, Abrams and Robinson were all briefly mis-flagged this way.

**endofound.org is NOT a provider directory** (checked 2026-07-31). Pages like
`endofound.org/-/rosanne-kho` are **conference-speaker bios** from the Endometriosis Foundation's
annual symposium: their "Seeking a Doctor" page is advice on how to choose a specialist, not a
list, and the `/-/` pages are absent from the site's own sitemap (1,980 URLs, zero matches), so
they are orphaned legacy pages. The Kho page also carries her STALE Cleveland Clinic
affiliation in Healthgrades-style boilerplate — aggregator-derived text that would fail the
confirmation gate anyway. **Possible future use: discovery only.** The set of physicians who
present at an endometriosis symposium is a real lead signal, the same shape as the CBGF
programme seed — NPI-match them, then confirm from first-party bios. Never a confirmation source.

**HALF-APPLIED LOCATION CONFLICTS — a live, patient-facing bug class.** The card renders
`p.state`, but `searchSurgeons` filters on `p.states`. Some records had a `location_conflict`
"resolved" by updating ONLY the flat `city`/`state`, leaving `locations[]`/`zips[]`/`states[]`
holding the stale registry address. The provider then displays one state and is findable only
in another — Abu-Alnadi's card read "Chapel Hill, NC" while she was reachable solely from
MICHIGAN searches. **`resolve-location-conflicts.mjs` cannot repair these**: it acts on
`{resolved:false}`, and these are already stamped `resolved:true`, so it skips them forever.
Fixing one needs a real current address, so `data-integrity.mjs` REPORTS them (⚠ line) rather
than failing — **the report is the mechanism; keep it.** All five known cases were repaired
2026-07-31 from each provider's own employer page (Abu-Alnadi → UNC Hillsborough NC · **Rosanne
Kho** → U. Arizona Phoenix AZ · **Michael Heit** → Emory Atlanta GA · **Mark Preston** →
RWJBarnabas Newark NJ · **Megan Abrams** → RWJBarnabas Eatontown NJ), and the ⚠ line is now
silent. It will fire again the next time a roster overrides a stale NPPES address without
rebuilding `locations[]`.

**Two-read agreement gate (owner directive 2026-07-27) — the display rule.** A single LLM pass over
bio text is not trustworthy enough to decide who a patient sees. An independent ChatGPT audit of all
420 then-displayed providers (`providers/pipeline/data/audit/audit-2026-07-24.{corrected,excluded}.json`,
committed as provenance) disagreed with our Sonnet pass on **125 of 420 — in both directions**, so
neither source is reliably better:
- we tag MIGS where the page only proves AAGL *membership* or a job title (our false positives);
- the audit missed fellowships stated in plain prose — e.g. Miguel Luna Russo's bio literally reads
  *"pursued advanced fellowship training in minimally invasive gynecologic surgery at the Cleveland
  Clinic"*, yet it returned no fellowship (its false negatives);
- and it applied its own **self-authored policy** — "board certification is not proof of a completed
  fellowship" cut FPMRS 41→8 (wrong: ABOG FPMRS certification *requires* an accredited fellowship),
  while "a condition listing is not a treatment claim" excluded 23, including the director of a
  Comprehensive Endometriosis Center.

So the display rule is the **INTERSECTION**, applied by `apply-audit-split.mjs`:
`displayed ⇔ the audit kept them AND both sources agree on the MIGS verdict`. Badges on a displayed
provider are likewise the intersection of both fellowship sets, so **no contested badge is ever
rendered** (this trimmed 16 FPMRS badges; dropping FPMRS can never break `final.json` eligibility,
which only MIGS or an endo flag confers). Everything else lands in `to-review.json` stamped
`review_status:'pending'` + `review_conflict` + `review_evidence` (both sides' quotes, for
adjudication). **`build-final.mjs` treats `'pending'` as a hard block on promotion** — without that
gate the next pipeline run would silently re-promote all 125, since they all have working URLs and
MIGS/endo flags. To adjudicate: set `review_status` to `'kept'` or `'dropped'` and re-run
`build-final.mjs`. **Known limitation:** the gate trades recall for precision — real endo surgeons
(e.g. Cedars-Sinai's Kelly Wright) are held out because their institutional page is a stub that
proves nothing either way. That is a source-quality problem, not a reasoning one; it needs a richer
bio, not a looser rule.

**Only {MIGS, FPMRS, REI, PAG} are surfaced** (REI and PAG added 2026-07-30).
`sanitize-fellowships.mjs` **re-derives** fellowships from the cached bio text (source of truth) for
records that have NOT been adjudicated, and keeps only those four. MIGS is the endometriosis
fellowship; FPMRS (urogynecology), REI (fertility surgery for endo) and PAG (adolescent
endometriosis) legitimately co-occur with it, so a real dual shows BOTH badges. Everything else
(GYN-ONC / MFM / CFP) is dropped. `SURFACED_FELLOWSHIPS` in `surgeons.js` is the single source of
truth for the display order and drives the finder's filter chips.

**Minimally-invasive-surgery as a SERVICE sub-field.** A page that says minimally invasive surgery (or
the bare "MIGS" acronym) *without* fellowship language isn't a fellowship, but it IS a real surgical
capability. `performsMinimallyInvasive()` (fellowship-lib.mjs, deliberately loose) sets
`minimally_invasive_surgery:true` (same menu guard, `# signals:` stripped). `providerBadges` shows it
as a **"Minimally invasive surgery" badge on the endometriosis-signals row** (second line) — but only
when the provider is NOT a MIGS fellow (the fellowship badge already implies it). It's display-only and
never affects `final.json` membership (375 displayed providers carry it). Everything else (GYN-ONC / MFM / REI / PAG /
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
- `providerTier()` + `relevanceScore()` (surgeons.js) — **FIVE RANKING TIERS** (owner directive
  2026-07-31). A patient wants an endometriosis surgeon, and the two facts that predict one are
  MIGS training (the endometriosis fellowship) and the provider's own page saying they treat it,
  so the tiers are those two facts crossed:

  | tier | rule | count (2026-07-31) |
  |---|---|---|
  | 1 | MIGS fellowship **AND** treats endometriosis | 205 |
  | 2 | MIGS fellowship (endo not stated) | 54 |
  | 3 | Other fellowship (FPMRS/REI/PAG) **AND** treats endometriosis | 47 |
  | 4 | Treats endometriosis, no fellowship | 160 |
  | 5 | **Everything else** — silently last | 79 |

  Tier 5 is deliberately a **CATCH-ALL**, not "mentions minimally invasive surgery": it is the only
  tier that can absorb an unforeseen combination, so no provider can ever fall through the ranking
  into an undefined position. (A real case this caught: Emanuel Trabuco — FPMRS, page mentions
  neither endometriosis nor minimally invasive surgery — matched no rule until tier 5 became a
  catch-all.) In practice tier 5 holds providers a human admitted whose pages evidence surgical
  capability but never mention endometriosis.
  `relevanceScore` = `(6 - tier) * 1000` + the within-tier points (verified 6 · excision 5 ·
  center 4 · minimally-invasive-service 2 · endo-focus 1 · center-affiliation 1), location the
  final tie-break. **The 1000-per-tier step is load-bearing:** the within-tier points total at
  most 19, so no accumulation of weaker signals can promote a provider across a tier boundary —
  the property a plain additive score kept losing.
  The old per-ZIP "N mi" badge was removed — it measured distance from the *searched
  ZIP* (only ~30 metro centroids), not the user's location, and read as noise.

**Honest limits:** MIGS-trained ≠ treats-endo (that's why we bio-confirm). Recall is
precision-first/incomplete.
**Current fellows** often have no individual bio (only a program roster page), so a provider
in `no-url.json` is not necessarily unfindable forever — re-checking alumni later is worthwhile.
**Fellowship coverage is bounded by bio coverage:** only the 3,389 providers with a working bio URL
(`final.json` ∪ `urls.json`) have text to read, so the 2,683 in error-urls/no-url have UNKNOWN
fellowship status. FMIGS has produced
well over 1,000 US graduates since ~2001, so 285 tagged is likely a quarter to a third of the real
population — the lever is more bio text, not more patterns.

## The app

**Screening flow** (owner directive 2026-08-01) — TWO steps, deliberately:
1. **Entry** — the home page's screening card and the **Screening** tab (`app/checks.js`) each
   show ONE general button, *"Check whether your symptoms could be endometriosis"*, with the
   disclaimer and the on-device guarantee sitting directly under it.
2. **Choose** (`app/choose-check.js`) — that button leads here, where the three validated
   instruments are listed with their **question count in italics** under each title (Chapron 8 ·
   Fauconnier 21 · SAFE 6). Counts are derived from the question banks at render time, never
   hardcoded, so they cannot drift when an instrument is edited.

Splitting the two keeps the first screen a single decision ("do I want to do this?") and the
second a separate one ("which one?"). Three near-identical questionnaire buttons up front made
the first decision look like a menu problem.

**The disclaimer banner appears at the SCREENING ENTRY POINT ONLY** — not on Find care, not on
provider detail, not at the foot of every screen. A warning repeated on every page is wallpaper
and stops being read exactly where it matters. Its copy is fixed: *"EndoScreen is a screening aid
only — it does not provide a diagnosis of endometriosis. Only a licensed medical provider can
diagnose endometriosis."* The `privacy` prop adds *"No information you enter is saved or recorded
anywhere — everything stays on your own device."* The separate `block` variant is a different
thing and STAYS on results / About / Terms: that is the substantive "what this result does and
does not mean" explanation, and removing it would be a safety regression.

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
- **Search button** (restored 2026-07-30) — typing no longer searches. The committed query lives in
  its own `query` state, so results only change when you press **Search** or hit **Enter** in either
  field; a new search resets the fellowship filter. `filterRow` carries a `zIndex` so the state
  autocomplete paints OVER the button below it.
- **ZIP + state on one line**, and **mutually exclusive** — typing a ZIP clears the state and vice
  versa (`onZipChange`/`onStateChange`). State is a **write-in autocomplete** (`StateAutocomplete`) —
  type any part of a name, pick from live matches — not a long dropdown.
- **Doctors ⇄ Centers of Excellence toggle** — a segmented control (`view` state) switches the
  results between the doctor list (`Doctors (N)`) and the accredited-facility list
  (`Centers of Excellence (M)`); the fellowship filter + call-list button belong to the Doctors view.
  (A "Map" third tab is planned but deferred — the data has no per-provider coordinates yet.)
- **Centers of Excellence** — the AAGL/SRC **COEMIG-accredited** facilities in the searched area
  (`searchCenters()` in `surgeons.js`, data in `centers.json`), each with location · phone · website,
  distance-sorted, shown when the Centers toggle is active. The section states its **provenance**
  — accredited by AAGL + the Surgical Review Corporation, with a link to `centers.json`'s own
  `source` field (surgicalreview.org) so a patient can check the accrediting body's list rather
  than take ours on faith.
  **Every "Visit center" link points at that organization's ENDOMETRIOSIS page, not its hospital
  homepage** (owner directive 2026-08-01; `apply-center-endo-links.mjs`). Chosen by a ladder and
  recorded per centre in `website_tier` (re-swept 2026-08-01): **1** an endometriosis page (21) ·
  **2** a minimally invasive gyn surgery page (24) · **3** a women's health / gynecology page
  naming endometriosis (8) · **4** nothing on the domain covers it, so no link is shown
  (5). **One link per ORGANISATION** — where an org has several accredited locations they share
  its main endometriosis page, but each location keeps its own card, city and phone; collapsing
  them would hide the Bakersfield hospital from someone searching Bakersfield.
  Deliberately excluded even when they mention endometriosis: dated blog/news articles (they rot
  and read as marketing), PDFs, individual physician profiles, third-party directories. And **a
  page for the wrong city is worse than a generic one** — `fmolhs.org`'s only endometriosis page
  serves a clinic ~200 miles from the accredited Monroe centre, and `sentara.com`'s is a North
  Carolina practice, so both kept their generic link.
  **The "Visit center" button is HIDDEN for tier 4** (5 centres). Sending a patient who clicked
  an endometriosis link to a hospital homepage is worse than offering no button — they still have
  the phone number. Keeping the generic link "so the button still works" was the original mistake.
  **Tier 2 does not require the word "endometriosis"** (owner directive 2026-08-01: the rule is
  "endometriosis OR MIGS"). Four tier-2 pages never use it — Mary Lanning's COEMIG page, Piedmont's
  robotic gyn surgery page, Cabell Huntington's single-site laparoscopic gyn page and Mon Health's
  gynecologic surgery page — and each REPLACED a broader page that did mention it. Each records the
  trade in `website_note` rather than hiding it. Cabell Huntington is the clearest win: its previous
  link was a FERTILITY clinic (Center for Advanced Reproductive Medicine), the wrong service
  entirely. Its parent "Institute for Minimally Invasive Surgery" page is a multi-specialty A–Z menu
  (cardiac, pulmonary, orthopaedic), so the gyn CHILD page is used — the same A–Z-menu hazard that
  `sanitize-fellowships.mjs` guards against in bio text.
  **`apply-center-endo-links.mjs` keys on the host it REWRITES, so it must map both the before and
  after host.** Re-running it once orphaned 7 centres as "UNMAPPED" (uconnhealth.org replacing
  health.uconn.edu, three Northwell campuses collapsing onto northwell.edu, and two centres added
  later by `apply-src-endo-accreditation.mjs` that never had an entry). Lookup is now exact-host
  first, then nearest parent domain, so `siuh.northwell.edu` keeps its own page while
  `southwellobgyn.mysouthwell.com` still finds `mysouthwell.com`. **Duplicate keys in `BY_HOST` are
  silent** — a JS object literal lets the LAST one win, which nearly reverted four upgrades.

**COEMIG IS NOT AN ENDOMETRIOSIS ACCREDITATION — say so, don't imply otherwise.** All 55 centres
in `centers.json` hold **COEMIG** (Center of Excellence in *Minimally Invasive Gynecology*). SRC
runs a SEPARATE and much rarer set of endometriosis-specific accreditations — *Center of
Excellence in Complex Endometriosis Care*, *… in Multidisciplinary Endometriosis Care*, and
*Master Surgeon in Complex Endometriosis Care* — which only a handful of providers hold
(Hudson Regional NJ and Tampa General FL are in our list and hold it; UF Health Shands is
reported to). Labelling all 55 "Accredited Center of Excellence" in an endometriosis finder
invites patients to read an endometriosis credential that most of them do not have. The finder
now links SRC's own directory (`surgicalreview.org/find-a-provider/`) at the top of Find care so
the designation can be checked at source. **Open question worth resolving: badge the two or
three centres that actually hold the endometriosis accreditation distinctly.**

**SRC's finder filters are NOT URL-addressable** (tested 2026-08-01). It is an Ajax Search Lite
store-locator widget: the dropdowns are `asl-brand` (13 = Center of Excellence, 14 = Master
Surgeon) and `asl-categories` (**194 = Complex Endometriosis Care**), but navigating to
`?asl-categories=194&asl-brand=13` leaves both selects empty — the plugin never reads
`location.search`, and results load by AJAX POST without writing state back to the URL. So we
cannot deep-link a pre-filtered "endometriosis centres" view; only the finder's front door.
- **Uncovered states are named outright.** The finder's intro says which states have NO verified
  provider, computed at render time by `statesWithoutProviders()` — never hardcoded, so it cannot
  drift as coverage grows. Currently 8: Alaska, Maine, Montana, North Dakota, South Dakota,
  Vermont, West Virginia, Wyoming. An empty result in Wyoming is a gap in OUR verification, not
  evidence that no endometriosis surgeon practises there, and the copy says so.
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
- **Fellowship filter** — chips use **full names** for all four surfaced fellowships (MIGS, FPMRS,
  REI, Pediatric & Adolescent Gynecology), each shown only when a result carries it,
  with an **italic descriptor** of what the fellowship means below the chips (`FELLOWSHIP_LABEL` /
  `FELLOWSHIP_DESC` in `find-care.js`).
- **Card badge order** — `providerBadges` emits **fellowship(s) first** (MIGS, then FPMRS), then the
  endometriosis signals; the card renders them as two rows (fellowship line, then endo line).
- Each provider card: name (serif), **fellowship(s) on the first line, endometriosis signals on the
  next**, then location — plus **phone**, **View bio** (links to `endo_source`), and Details.
  **Neither `specialty` nor `practice` is rendered** (2026-07-27 and 2026-08-01 respectively).
  `practice` was dropped because only 88 of 545 displayed providers have a value and those
  values are not practice names — portal branding ("My Doctor Online"), a specialty
  ("Obstetrics & Gynecology"), a job title, a bare city ("Deer Park, NY"), or a truncated
  scraped page title ("NewYork-Presbyterian Doctor in New York, NY"). Bolded above the address
  it made a minority of cards look authoritative while asserting nothing true. Both fields
  remain in the data; they are simply never shown — see the note above `providerTier` in
  `surgeons.js`.
- **No insurance filter** — NPPES has no plan-participation data, so it filtered on empty and
  always broke. Searching MIGS specialists *by insurer* isn't possible from any free/public
  source (would need paid network data or manual curation).
- **No gratuitous emojis** anywhere.
- **Printable call list** (`app/call-list.js`) — shows each provider's real signal (NOT a blanket
  "General OB/GYN"), fellowship on one line, details below; web `window.print` / native `expo-print`.

**Theme: "Viridian"** (`src/theme.js`) — cool near-white ground, near-black ink, a single
restrained **viridian (blue-green) accent `#14776B`**, near-sharp corners, flat hairline
shadows. No illustrations. Tokens propagate app-wide; `radius`/`fonts`/`shadow` are also tokens.

**Typeface: Mukta** (owner directive 2026-08-01) — a humanist sans, weights 400–800, replacing
the old serif-display + sans-body pairing. Display and body are now separated by WEIGHT and
size (headings 700–800, body 400–600), so `fonts.serif` and `fonts.sans` both resolve to the
same Mukta stack; the two token names are kept so call sites do not change and the split stays
available if a serif display is ever restored.
- **Self-hosted, deliberately.** The woff2 files live in `public/fonts/` (~108 KB, latin +
  latin-ext, weights 400/500/600/700/800) and are served from our own origin. A
  `fonts.googleapis.com` <link> would send every visitor's IP + User-Agent to Google on every
  page load, which is the wrong trade for an app whose core promise is that screening never
  leaves the device. Mukta is SIL OFL 1.1, so redistribution is permitted. Regeneration steps
  are in the comment at the top of `public/index.html`.
- **`public/index.html` is a CUSTOM HTML TEMPLATE, and it is the only place web `<head>` tags
  can go.** `app.json` sets `web.output:"single"` (a SPA), and in that mode Expo Router
  **IGNORES `app/+html.js`** — that file only applies to static rendering. This cost a build
  cycle to discover; do not "fix" the font loading by adding `app/+html.js`.
- **A blanket `#root *` CSS rule sets the typeface, not the theme tokens alone.** react-native-web
  writes its own default font stack onto every `<Text>`, and only 32 of the app's ~169 text
  styles set `fontFamily` — so setting the tokens alone restyled about a fifth of the type and
  left the rest on the system stack. The `#root *` selector has id specificity, so it beats
  RNW's generated single-class default without `!important`. **If a serif display face is ever
  restored, narrow or delete that rule**, or the token will be set correctly and silently do
  nothing on web. Safe globally because the app renders no icon or monospace type.
- **Native does NOT bundle Mukta yet.** There is no `expo-font` dependency, so iOS/Android fall
  through the stack to the platform sans. Graceful, not broken — to make native match, add
  `expo-font` + the Mukta `.ttf`s and load them in `app/_layout.js`.

**SRC ACCREDITATION — WHAT IT IS, AND THE TRAP IN IT (2026-08-01).** The centre registry comes
from the **Surgical Review Corporation** (`surgicalreview.org/find-a-provider/`), a nonprofit
accreditor founded 2003 that reaccredits every three years. Be precise about what that is: a
**private accreditor that facilities apply and pay to be reviewed by** — not a government or
board credential like ABOG certification. Meaningful third-party evidence a facility invested in
a standard; NOT proof of an individual surgeon's skill, and absence from it means little.

SRC runs FOUR relevant programmes, and conflating them is the trap:
| SRC category | id | What it accredits |
|---|---|---|
| Minimally Invasive Gynecology (**COEMIG**) | 151 | a FACILITY, for minimally invasive gyn — **not endometriosis** |
| Complex Endometriosis Care | 194 | a FACILITY, specifically for endometriosis |
| Endometriosis Care (incl. "Multidisciplinary") | 162 | a FACILITY, specifically for endometriosis |
| Master Surgeon in Complex Endometriosis Care | — | an **INDIVIDUAL**, never a facility |

All 55 original centres are **COEMIG only**. Badging them "Accredited Center of Excellence" on a
page titled *Find endometriosis specialists* invited patients to read an endometriosis credential
most of them do not have. Fixed: the badge now names the actual designation, the **8 centres that
hold an endometriosis accreditation lead with it**, and the rest read "Accredited in minimally
invasive gynecology (COEMIG)". `apply-src-endo-accreditation.mjs` stamps `endo_accreditation` and
adds the three endo-accredited facilities that were missing (CHI Saint Joseph East KY, HMH Pascack
Valley NJ, Hoag Newport Beach CA — Hoag is *Multidisciplinary*, the first in California).
**Master Surgeons are deliberately NOT centres** — a person is not a facility; they belong in the
provider directory.

**SRC's finder filters are NOT URL-addressable** (tested). It is an Ajax Search Lite store-locator:
dropdowns are `asl-brand` (13 = Center of Excellence, 14 = Master Surgeon) and `asl-categories`
(151/162/194 above), but `?asl-categories=194&asl-brand=13` leaves both selects empty — the plugin
never reads `location.search` and results load by AJAX POST. So we cannot deep-link a pre-filtered
view; the finder's front door is linked at the top of Find care instead. **The whole dataset (5,674
rows) IS loaded client-side into `#asl-list`**, which is how the audit below was extracted;
`robots.txt` explicitly allows `/wp-admin/admin-ajax.php`.

**THE SRC SURGEON SWEEP — MERGED 2026-08-01.** `check-src-surgeons.mjs` matches every
SRC-accredited US minimally-invasive-gyn surgeon against the directory. SRC names surgeons two ways
and BOTH count: as an entry in their own right, and under a facility's "Surgeon of Excellence:"
block. Of **207 surgeons**, 13 were already displayed, 18 were held undisplayed, and **176 were in
no runtime file at all**. The sweep resolved and merged them:

```
pdftotext -layout "<SRC export>.pdf" providers/pipeline/data/src-providers.txt
node providers/pipeline/check-src-surgeons.mjs    # → data/src-surgeon-audit.json (three-way split)
node providers/pipeline/resolve-src-surgeons.mjs  # live NPPES → data/src-surgeon-npi.json
node providers/pipeline/src-bio-prep.mjs          # → providers/temp/src-bio/batch-<K>.json
#  → one web-research agent PER BATCH: find each surgeon's institutional bio, else Doximity
node providers/pipeline/consolidate-src-bio.mjs --dir=<agent output folder>   # → data/src-bio-urls.json
node providers/pipeline/verify-src-npi.mjs        # re-check researcher-supplied NPIs against NPPES
node providers/pipeline/apply-src-surgeons.mjs    # → urls.json / no-url.json, never final.json
node providers/pipeline/split-provider-files.mjs && node providers/pipeline/sanitize-fellowships.mjs
node providers/pipeline/build-final.mjs && node tests/data-integrity.mjs
```
Outcome: **166 merged** (165 with a verified bio link → `urls.json`, 1 without → `no-url.json`),
**196 records stamped `SRC_MIGS_surgeon:true`**, and **11 still unresolvable** (no confirmed NPI —
parked in `needsRuling` inside `data/src-bio-urls.json`, never in a runtime file). Bio links are
**149 institutional + 17 Doximity** (Doximity permitted for this pass by owner directive). All 15
West Virginia surgeons now have links. **Sonia Adams, MD** — previously flagged as having no bio
page — was found on Doximity and updated in place.

**The merged records themselves are NOT committed** — they live in `urls.json` / `no-url.json`,
which are gitignored pool files. That is fine because they are fully reproducible: the
unregenerable part (which page belongs to which surgeon) is committed in `data/src-bio-urls.json`,
and `apply-src-surgeons.mjs` rebuilds the records from it plus a live NPPES lookup. On a fresh
clone, run it as part of the pool rebuild, before `build-final.mjs`.

**SRC ACCREDITATION IS NOT AN ADMISSION TICKET.** Every merged record lands in a POOL, never in
`final.json`: display still needs a working link PLUS MIGS, a bio-confirmed endo flag, or a human
ruling. That is why `final.json` stayed at 545 across a +163 merge.

**RESEARCH HINTS ARE NOT FLAGS.** The research pass reports what a page appeared to say; the
project's endo/fellowship flags mean something stricter — a quote whose significant words were
checked against page text cached on disk by `fetch-bios.mjs`. Setting a flag from a research
summary bypasses the one mechanism that makes the badge trustworthy. Hints are therefore stored as
`src_bio_hint` (with `migs_quote` / `endo_quote`) and used ONLY to prioritise extraction.

**THREE PARSER / MATCHING BUGS THIS SWEEP EXPOSED. All are the same shape: a rule that looked right
and silently produced a confidently wrong answer.**
- **A page break packs several entries into one block** — the PDF has no bullets, only indentation,
  and pdftotext drops the blank line at a page break. The old parser took the FIRST
  "Surgeon of Excellence:" in a block and bound every later name to it, so surgeons were attributed
  to the wrong facility and inherited its address (Douglas Dedelow read as Lufkin TX when he is
  St. Mary Medical Center, Hobart IN). `src-provider-lib.mjs` now walks a block as a SEQUENCE of
  entries, deriving each entry from its ADDRESS and binding names to whichever entry was open.
  This alone moved West Virginia from 11 missing surgeons to 15.
- **A surname plus an address is not an identity.** The resolver scored the given name but never
  REQUIRED it, so SRC's "Gholam Kiani, MD" matched NPPES "KAYVON KIANI" — a UROLOGIST at the same
  practice address — on city+state+zip+credential, scoring 13. Two people sharing a surname and a
  clinic is ordinary. There are now two HARD GATES before scoring: given-name agreement, and an
  OB/GYN-family taxonomy. The real surgeon was registered under a compound surname,
  GHOLAM A KIANI KHOZANI, which an exact surname query never returns — hence a `last_name*`
  wildcard try as well. **Compound surnames break BOTH ways** and both are handled: a leading
  particle (`Dos Santos` → `DOS SANTOS`) and a double-barrel where SRC printed only the first half
  (`Piquion` → `PIQUION-JOSEPH`, `Schiavone` → `SCHIAVONE-FORLENZA`).
- **Stopping at the first non-empty NPPES response is wrong.** "M. Susan Scanlon" queries as
  first=Susan; an unrelated Susan Scanlon elsewhere in the US ended the search before the in-state
  query ran, so the real MARY SUSAN SCANLON was never seen. `lookup` now stops only when a
  candidate SURVIVES THE GATES, accumulating everything seen for the ambiguous report.
- **Taxonomy gating must distinguish contradictory from uninformative.** `174400000X` ("Specialist")
  and `390200000X` ("Student in an Organized Health Care Education/Training Program") say nothing
  about identity — usually a residency-era registration never updated — so they pass the gate.
  `2088F0040X` is the UROLOGY-side FPMRS twin of `207VF0040X` and real urogynecologists register
  under it, so it is in the accepted family; omitting it gated out exactly the dual-boarded
  surgeons SRC accredits.

**A GROUP ROSTER IS A USABLE PATIENT LINK BUT AN EXTRACTION HAZARD.** Four merged records point at
a page covering several doctors (one Flushing Hospital roster serves three of their surgeons), so
an endometriosis sentence there may belong to a partner. Those carry `bio_url_roster:true`. The
detector is duplicate-URL-across-providers plus a path heuristic — the duplicate check is the
stronger signal because it is evidence from the data rather than a guess about URL shape.

**`resolve-src-surgeons.mjs` SKIPS anyone already in a runtime file**, so re-running it after a
merge resolves only the remainder and REWRITES `data/src-surgeon-npi.json` to just that remainder.
That is fine — `data/src-bio-urls.json` is the durable committed record — but do NOT re-run
`consolidate-src-bio.mjs` afterwards expecting the full set; it would shrink the file.

**The "cheapest slice" in the old roadmap was a mirage.** It claimed the 17 held surgeons "only need
a MIGS/endo confirmation pass". All 17 have cached bio text at a healthy ~4.9 KB median and **not
one mentions endometriosis**. The URLs say why: `lovelace.com/find-a-provider/provider/<npi>/`,
`novanthealth.org/pf/providers/…`, `thehospitalsofprovidence.com/provider/<npi>` are provider-search
CARD pages — structured specialty/location/insurance widgets, not narrative bios — and two are not
individual pages at all (`bornagainobgyn.com/doctors/` is a group roster, `mozaiccare.net/cv` a CV).
Re-reading them yields nothing; they need a BETTER PAGE. Same failure mode as Abu-Alnadi, where a
stripped badge meant the wrong page was cached rather than an absent credential.

**SRC Master Surgeons in Complex Endometriosis Care — NPIs resolved, NOT merged.** Six US
individuals hold it. Only **Yitzhack Asulin** (1073752556, Englewood NJ) is already displayed. The
other five were NPPES-matched to exactly one OB/GYN NPI each and still need a confirmed bio page
before admission: **Caleb Huff** 1538505359 (Barboursville WV) · **David Patton** 1730289513
(Charleston WV) · **Emad Mikhail** 1508020207 (Tampa FL) · **José Eugenio-Colón** 1740560812
(Atlanta GA — the Center for Endometriosis Care surgeon) · **Magdalene Karon** 1730194978
(Lexington KY).

**Center links are patient-facing, and they rot** (audited 2026-08-01). The finder renders a
"Website" button per accredited centre, so a dead link sends someone hunting for an endometriosis
centre to an error page. The stored set had decayed badly: **2 links dead** (a host that no longer
resolved, and a 404), **2 centres with no link at all**, **46 stored as plain `http://`**, and
**50 of 51 redirecting** — several to a completely different path after hospital-system rebrands
(`WWW.UCHC.EDU` → `health.uconn.edu`, Dignity Health → `commonspirit.org`, AMITA → Ascension).
Two scripts keep this honest:
- `node tests/check-center-links.mjs` — audits every centre's link and **exits 1 if any is
  broken**. Run it periodically; these decay silently.
- `node providers/pipeline/fix-center-links.mjs` — repairs them: rewrites each `website` to the
  URL the browser actually ENDED ON (so http→https and stale paths are fixed in one verified
  pass), then explicitly tries the https twin of anything still on http, since a site that
  serves http *without redirecting* looks canonical to the first pass. Four had to be
  hand-resolved in `MANUAL_FIXES` — a dead host and a 404 need a human to find the replacement,
  and a missing link cannot be derived from nothing.
**Both use a REAL BROWSER, not `fetch()`** — hospital sites sit behind Akamai/Cloudflare and 403
plain HTTP clients, so a fetch-based checker reports healthy sites as dead. Same reason
`fetch-bios.mjs` drives real Chrome, and the same trap as the RWJBarnabas MyChart redirects.
**Watch for specificity loss:** adopting a redirect target can trade a deep link for a homepage
when the deep page is retired — the fixer reports every such case rather than hiding it (that is
how the AMITA→Ascension collapse to a bare homepage was caught and re-pointed by hand).
Current state: **58/58 working, all https, no redirects, none missing** (re-verified 2026-08-01
after the tier sweep).

**ROBOTS.TXT BLOCKS ENCOUNTERED, AND NOT ROUTED AROUND** (2026-08-01). Several health systems
disallow our user-agent outright. We treat these exactly like `aagl.org/cbgf-grad-2026`: leave them
alone unless the owner rules otherwise.
- **`sinaichicago.org`** — explicit `User-agent: ClaudeBot / Disallow: /`, and the site 403s. It
  therefore stays **tier 4 UNVERIFIED**: search-index evidence suggested no endometriosis content,
  but nobody has actually read the pages. Worth a manual check by a human in a browser.
- **`ufhealth.org` / `obgyn.ufl.edu`, `lahey.org`, Beth Israel and Mass General Brigham physician
  directories** — all disallow, which is why 17 bio links in the SRC sweep are Doximity rather than
  institutional. Not a research failure; the first-party page exists and is simply off-limits.
- **`baptisthealth.net`** blocks ClaudeBot and anthropic-ai but PERMITS Claude-Web. Flagged rather
  than exploited — worth an explicit owner ruling before any automated run relies on that gap.

## Roadmap / next up

**1 — National OB/GYN sweep — URL DISCOVERY COMPLETE (2026-07-23); STEP 1 FETCH 98% DONE; the
2026-07-31 HUMAN REVIEW ROUND IS MERGED (2026-08-01).** What is actually left here is the
error-url recovery (Step 1b) and re-extraction as new bio text lands — not discovery, and no
longer the review backlog either.
Every MD/DO OB/GYN in the national NPPES cache has been searched for an institutional
bio URL. All 6,131 providers sit in exactly one of the six runtime files:
**545 displayable** (`providers.final.json` — working URL + MIGS-or-endo-or-human-kept),
**44 pending/rejected** (`providers.to-review.json`), **15 still in fellowship**
(`providers.currently-fellows.json`), **2,844 with a working
URL but not displayable** (`providers.urls.json`), **117 with an errored URL**
(`providers.error-urls.json`), and **2,566 with no usable URL** (`providers.no-url.json`).
The whole discovery half of the pipeline (candidate folding, batch prep, URL matching, directory
crawling, CMS/org resolution, registry projection) was retired on completion — those scripts
are gone; recover from git history if ever needed. **Step 1 fetch: 3,424/3,506 URL-bearing
providers (98%) have clean bio text.** The 117 error-urls are the hard bot-block tier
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
                                              # out of urls.json → providers.final.json (run LAST).
                                              # HOLDS review_status:'pending' records in to-review.json
node providers/pipeline/apply-audit-split.mjs # re-apply the two-read agreement gate: agreed →
                                              # final.json, disputed → to-review.json (idempotent)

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

# STEP 2b — merge a HUMAN review workbook (top of the trust ladder; re-runnable/idempotent)
node providers/pipeline/apply-review-2026-07-31.mjs   # sheet `review`: decision/treats_endo/notes
                                              # → review_status kept|dropped + current_fellow +
                                              # minimally_invasive_surgery. NEVER writes fellowships.
node providers/pipeline/apply-review-additions.mjs    # insert the reviewer's roster additions that
                                              # have BOTH an NPI and a confirmed, quoted bio
node providers/pipeline/build-final.mjs       # promote the human-kept; route fellows to their file

# STEP 3 — verify, then commit
node tests/data-integrity.mjs                 # must pass (36 checks)
git add providers/runtime/providers.*.json && git commit
```
`bio/bio-text/<npi>.txt` is the resume key — a provider whose text is saved is done for Step 1.
Extract agents run **Sonnet** (`CLAUDE_CODE_SUBAGENT_MODEL` + explicit `model: sonnet`).
A Sonnet agent is also the tool for **re-discovering a fresh URL** for an endo-confirmed provider
whose link has rotted (patients must be able to reach the bio + book) — verify the found URL loads,
then set `bio_url`/`endo_source` and re-split.
- **`data-integrity.mjs`** must pass every batch (36 checks). It enforces: every NPI valid +
  unique, **no NPI in more than one of the six files**, `to-review.json` records each carry
  `review_status:'pending'` + `review_conflict` + `review_evidence` (and no displayed provider is
  `'pending'`), `final.json` records each have a working
  http(s) `bio_url` **and** are MIGS-trained, endo-confirmed, or human-kept (a broken link is never displayed),
  `urls.json` records have a `bio_url` and are NOT displayable (no MIGS/endo stranded there — those
  belong in `final.json`), `error-urls.json` records have a `bio_url` + `bio_error`, `no-url.json`
  records have no `bio_url`, `currently-fellows.json` records are all `current_fellow:true` (and none
  is displayed), and every OB/GYN MD/DO in the NPPES cache appears in one of the six
  files (nobody lost — a broken-link endo provider is legitimately unshown in a pool, never dropped).

**1b — OPTIONAL: new LEAD sources (surveyed 2026-08-01, none acted on).** Recall is bounded by
bio coverage, so the lever is more *names* to NPI-match and confirm. A survey of endometriosis
advocacy orgs and professional societies found the following. **All are LEADS ONLY** — a name
here still needs an NPPES match and a first-party bio before it can be displayed, exactly like
the CBGF programme seed. Ranked by value:

| # | Source | What it gives | Access notes |
|---|---|---|---|
| 1 | **AAGL FMIGS graduates** — `2023.congress.aagl.org/congrats-fmigs-23-graduates/` | **53 people named as COMPLETED FMIGS fellows**, with training institution + city + state | Static HTML, public, no login. **The single highest-value signal found** — it asserts the fellowship itself, not membership |
| 2 | **AUGS / Voices for PFD** — `voicesforpfd.org/find-a-health-care-professional/` | Richest records anywhere: **named Fellowship Training Program per clinician**, URPS board cert, full address, areas of focus (incl. "Minimally Invasive Gynecology", "Pelvic Pain") | Public, GET-addressable, server-rendered, robots.txt disallows nothing. Skews FPMRS; opt-in, so a subset. ⚠ ToU forbids use "for any commercial purposes" |
| 3 | **Endo Excision for All** — `endoexcisionforall.org/surgeons/us-directory` | ~69 US excision surgeons, **name + city/state + practice** — clears the NPI-match bar as-is | Server-rendered. No robots.txt, no terms page found. Cleanest access terms of any list surveyed |
| 4 | **AAGL CBGF programme list** — `aagl.org/cbgf/program-listing/` | 59 programmes, **no individual names** | Useful only as a target list for crawling each programme's own fellow/alumni roster. Largely duplicates `cbgf-programs.json` |
| 5 | **SLS fellowship programmes** — `sls.org/sls-fellowship-programs/` | A handful of named directors/faculty, incl. an **"SLS Fellowship in Advanced Endometriosis"** | Tiny volume, high topical precision |

**Surveyed and NOT worth pursuing:** ASRM/ReproductiveFacts (membership + self-declared practice
area, capped at 50 results/query, POST-only) · SLS member directory (membership-only, 38
physician members in all of California, JS/iframe) · ACOG (has no directory — it redirects
patients to other societies) · Endometriosis Association, Worldwide EndoMarch, Endometriosis
Research Center, endofound.org (no clinician list of any kind) · Center for Endometriosis Care
(a two-doctor practice — just fetch Sinervo + Eugenio-Colón's bios directly) · The Endometriosis
Summit (conference faculty, JS flip-book, no city/state, mixes in PTs).

**ABOG is a VERIFIER, not a lead source** (`abog.org/verify-certification`). Its API refuses to
run without a name — state alone returns nothing — and a common surname within one state returns
literally `"Too many records"`. It also exposes only general ABOG certification, no subspecialty.
Useful later to confirm a name already held; useless for discovery.

**THREE ACCESS RESTRICTIONS — owner decisions, not engineering ones. Do not route around these:**
- **`aagl.org/robots.txt` disallows `/cbgf-grad-2026/`** — the successor to source #1 above, and
  the most valuable path found. It was NOT fetched during the survey. Leave it alone unless AAGL
  grants access.
- **American End of Endo Project** (`endofendoproject.org`, 105 curated + actively maintained
  excision specialists — otherwise the best list found) carries a blanket ToU clause: *"You may
  not use any robot, spider, other automatic device or manual process to monitor or copy any
  Site."* This is the same class of restriction that put **iCareBetter and Nancy's Nook** out of
  scope, so it is out of scope on the same reasoning unless the owner rules otherwise.
- **IPPS** (`pelvicpain.org` finder) states outright that the directory *"may not be downloaded,
  republished, resold, or duplicated… for compiling mailing lists or any other physician list."*
  That prohibits precisely this use. Excluded.

**Recommended start if this is ever picked up:** sources #1 and #3 only — together ~120 names,
both clean on access terms, both NPI-matchable as published.

**2 — Finder UX rework.** Map view of providers; a **ZIP / state / map toggle**; **write-in
(autocomplete) state** field instead of the long dropdown. (Playwright E2E now guards regressions.)

**3 — Other.** Signal-tier sort (verified → endo → fellowship → location) ahead of the
location-only ordering; per-state NPPES cron (`.github/workflows/`) with per-state split so
national data isn't bundled; "The Science" page linking each study; full a11y suite
(color-blind-safe risk palette, text scaling, reduced motion, WCAG AA); i18n (Spanish +
Simplified Chinese first, professionally translated).

## Provider record schema

All six files share one schema: `{ generatedAt, providers[] }`.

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

**The fields that decide which of the six files a provider lives in** (the three pools are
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
  SRC surgeon sweep (see "THE SRC SURGEON SWEEP"): `check-src-surgeons.mjs` (audit vs the
  directory) → `resolve-src-surgeons.mjs` (live NPPES → NPIs; `--limit=N` `--delay=MS`) →
  `src-bio-prep.mjs` (`--size=N`, research batches grouped by employer) → web-research agents →
  `consolidate-src-bio.mjs --dir=<folder>` → `verify-src-npi.mjs` (re-check researcher NPIs) →
  `apply-src-surgeons.mjs` (`--dry-run` supported). `src-provider-lib.mjs` is the ONE parser for
  SRC's export — shared by the audit and the resolver so the two cannot drift.
  VPN recovery of error-urls: `open-error-batch.mjs` (opens 10 URLs in your browser) → save HTML →
  `ingest-manual-html.mjs` (render saved HTML → bio-text, promote error-urls → urls).
  `fetch-bios` needs the real Chrome app installed to beat hospital bot-walls.
- Enrichment/discovery subagents default to **Sonnet** via `.claude/settings.local.json`
  (git-ignored: `{"env":{"CLAUDE_CODE_SUBAGENT_MODEL":"claude-sonnet-5"}}`) — recreate after a fresh clone.
