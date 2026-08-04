# EndoScreen — developer documentation

Setup, architecture, data pipeline, and the research behind each score.
For the user-facing overview, see [README.md](README.md).

> **`CLAUDE.md` is the deep reference.** It carries the full pipeline detail, the owner directives,
> and — most usefully — the write-ups of bugs that were subtle enough to produce confidently wrong
> answers. This file is the orientation layer; where the two overlap, CLAUDE.md wins. It is
> deliberately not duplicated here, because a second copy of that detail would drift.

## Tech stack

- **[Expo](https://expo.dev/)** — one React codebase for iOS, Android and web
- **React Native** + **react-native-web**
- **Expo Router** — file-based navigation (`app/`)
- No backend. Screening runs entirely on-device; the provider directory is a bundled JSON file.

## Getting started

```bash
npm install
npm run web        # browser
npm run ios        # iOS simulator (macOS + Xcode)
npm run android    # Android emulator
npm start          # dev server, pick a target / scan the QR in Expo Go
```

Static web build:

```bash
npx expo export --platform web    # → dist/
```

## Testing

```bash
node tests/data-integrity.mjs                   # 36 checks over the provider data
node tests/serve.mjs 8099 & node tests/site-test.mjs   # 32 Playwright checks (needs dist/)
node tests/check-center-links.mjs               # every Center of Excellence link, in a real browser
```

`data-integrity.mjs` reports its own scope. On a full working copy it runs all 36 checks; on a fresh
clone or in CI the three gitignored pool files are absent, so it skips the checks that need them and
**says so in the summary line** — a partial run must never be mistaken for a full one because it
ends in "0 failed".

`check-center-links.mjs` drives a real browser rather than `fetch()`, because hospital sites sit
behind Akamai/Cloudflare and return 403 to plain HTTP clients. A fetch-based checker reports healthy
sites as dead.

## Deployment

Pushing to `main` (or `draft`) builds and publishes to GitHub Pages via
`.github/workflows/deploy-pages.yml`. `data-integrity.mjs` runs first: a build that fails it never
reaches the web.

Three things a plain static upload would get wrong, all handled in the workflow:

1. **`.nojekyll`** — Expo emits its bundle into `_expo/`, and Pages runs Jekyll by default, which
   drops every directory beginning with an underscore. Without this the site deploys "successfully"
   and renders blank.
2. **`404.html`** — a copy of the app shell, so client-side routes (`/find-care`, `/checks`) survive
   a refresh or a shared deep link. Pages has no rewrite rules.
3. **`EXPO_BASE_URL`** — a project site is served from `/<repo>/`, not `/`. `app.config.js` applies
   that prefix only when the variable is set, so local builds and the Playwright suite keep working
   from the root unchanged.

Expo rewrites the paths *it* emits, but not hand-written ones, so the workflow also prefixes the
`/fonts/` references in `public/index.html` and `mukta.css` — and fails the build if the rewrite
does not take. Left alone they 404 and the app silently falls back to the system typeface.

`public/index.html` is a **custom template and the only place web `<head>` tags can go**: `app.json`
sets `web.output:"single"`, and in that mode Expo Router ignores `app/+html.js`.

## Project structure

```
app/                         # Expo Router screens (routes)
  _layout.js                 # Root: persistent top nav above the router stack
  index.js                   # Home
  checks.js                  # Screening entry — one button, disclaimer beneath
  choose-check.js            # Which of the three instruments to take
  screening.js               # Chapron (adults)
  safe.js  fauconnier.js     # SAFE (teens) · Fauconnier ENDOPAIN-4D
  results.js                 # Score + risk band + guidance
  find-care.js               # Specialist finder (ZIP or state; Doctors ⇄ Centers toggle)
  call-list.js               # Printable call list
  surgeon/[id].js            # Specialist detail
  about.js  terms.js         # About · Terms / disclaimer
src/
  data/                      # The medical core — questions, weights, thresholds, scoring
    chapronScore.js  safeScore.js  fauconnierScore.js
  components/                # TopNav, buttons, cards, disclaimer, risk meter
  state/ScreeningContext.js  # Answers/results across screens
  theme.js                   # Design tokens ("Viridian")
public/                      # Served verbatim; committed
  index.html                 # Custom HTML template (see Deployment)
  fonts/                     # Self-hosted Mukta woff2 + CSS
providers/
  runtime/                   # Imported by the app
    surgeons.js              # Search, ZIP geo, ranking tiers, badges, searchCenters()
    providers.final.json     # THE DISPLAYABLE SET — the app imports only this
    centers.json             # SRC-accredited facilities
    zip-prefix-to-state.json
  pipeline/                  # Node data pipeline (never bundled)
tests/
```

## Provider data model — six files, every provider in exactly one

| File | What it holds | Committed? |
|---|---|---|
| `providers.final.json` | **The displayable set (545).** Working bio link AND (MIGS fellowship OR bio-confirmed endometriosis OR human ruling) | yes |
| `providers.to-review.json` | Display eligibility disputed between two independent bio reads (44) | yes |
| `providers.currently-fellows.json` | Fellowship not yet completed (15) — a badge would claim unfinished training | yes |
| `providers.urls.json` | Working bio link but not displayable (3,007) — the re-extract pool | no |
| `providers.error-urls.json` | Bio link errored: bot-block, TLS, timeout (117) | no |
| `providers.no-url.json` | No link, or link confirmed dead (2,566) | no |

**6,294 providers total.** `split-provider-files.mjs` partitions the three pools by URL status;
`build-final.mjs` then carves the displayable set out of `urls.json` — run it last.
`data-integrity.mjs` enforces that no NPI appears in two files.

Only the displayable set and the human-adjudicated queues are committed. The three pools are
gitignored, regenerable working data, so a fresh clone runs the app but has to rebuild the pools
from the pipeline.

**Of the 545 displayed:** 412 have a bio-confirmed endometriosis flag, 54 are MIGS-only, 79 are
displayed on a human ruling alone. Fellowship badges: MIGS 259 · FPMRS 108 · REI 13 · PAG 9.

### How the data is built

1. **NPPES** (`fetch-providers.mjs`) — public-domain registry base. OB/GYN taxonomies, MD/DO only.
   NPPES has no endometriosis taxonomy and no websites, so it is only the skeleton.
2. **Bio fetch** (`fetch-bios.mjs`) — Playwright drives real Chrome (which clears bot-walls that
   403 bundled Chromium), expands collapsed sections, and saves cleaned text to disk. No model
   tokens, idempotent, resumable.
3. **Extraction** — a model pass reads the *saved text*, never the live web. Every flag it sets must
   carry a quote whose significant words are then checked against that saved file, so a paraphrased
   or invented quote is rejected.

That last step is the load-bearing one: **a badge is only ever as good as a quote verified against
text on disk.** Research summaries, however plausible, are stored as hints and never set a flag.

Two fields are inherited from NPPES and only as fresh as the provider's last registration — the
**specialty taxonomy** and the **address**. Both can be stale, which is why a urogyn-coded provider
with confirmed endometriosis signals is displayed as "OB/GYN".

## The screening model

All three scores are exact transcriptions. **Do not "improve" the arithmetic** — the coefficients
are the published ones, and changing them invalidates the cited performance figures.

### Chapron Score 1 — adults · `src/data/chapronScore.js`

> Chapron C, et al. *A new validated screening method for endometriosis diagnosis based on patient
> questionnaires.* eClinicalMedicine. 2022;44:101263.

Each predictor is dichotomized, the logistic β coefficients rounded and multiplied by ten, summed:

```
Score 1 = family history of endometriosis   × 14
        + VAS GI symptoms ≥ 5               × 14
        + VAS urinary tract symptoms ≥ 1    × 12
        + VAS dysmenorrhea ≥ 6              × 11
        + BMI < 22                          ×  7
        + primary infertility               ×  6
        + VAS deep dyspareunia ≥ 3          ×  6
        + regular cycles < 28 days          ×  4      (max 74)
```

Thresholds: low `<11` (sensitivity 91%), high `≥18` (specificity 75%, sensitivity 73%), very high
`≥25` (specificity 91%). C-index 0.81, internally and externally validated. The file also documents
the 5-variable "Score 2" variant for reference.

### SAFE — teens and young adults · `src/data/safeScore.js`

> *Development of an early prediction model for endometriosis risk: the simplified adolescent
> factors for endometriosis (SAFE) score.* eClinicalMedicine 2026 (open access).

Six bootstrap-stable factors, 1 point each (0–6); **≥ 2** flags a referral conversation. Heavy
menstrual flow scores only when reported "yes" — "on contraception" scores 0. At ≥2: sensitivity
~60% / specificity ~83% (AUC ~0.79), so a low score does **not** rule endometriosis out.

### Fauconnier ENDOPAIN-4D — detailed second opinion · `src/data/fauconnierScore.js`

> *Early identification of women with endometriosis by means of a simple patient-completed
> questionnaire screening tool.* Fertility & Sterility 2021.

The 21-item short form feeds the paper's exact logistic model (intercept −7.11592, age coefficient
0.07954, and the 21 per-item coefficients from Supplemental Table 2), outputting a predicted
probability: **p < 0.11** rule-out (Se 98.1%), **p ≥ 0.83** rule-in (Sp 98.0%), intermediate
between. The scoring is exact; the patient-facing item wording is written from the published
abridged descriptors — **license the verbatim ENDOPAIN-4D wording for production.**

### Why these three

The 2022 Chapron score is the strongest patient-completed adult instrument; SAFE fills the
adolescent gap Chapron does not cover; Fauconnier's high-specificity rule-in and high-sensitivity
rule-out make it a good confirmatory second opinion.

No questionnaire is validated for routine primary-care screening, so each is a risk-stratification
aid, not a diagnostic test. Chapron Score 1 was derived in a specialist surgical population under
~42, and SAFE has modest sensitivity — real-world accuracy in broad self-screening is lower than
the headline figures.

## Known limits

- **Recall is precision-first and incomplete.** 117 providers' bios are bot-blocked and 2,566 have
  no findable institutional page, so their status is unknown. A real MIGS surgeon whose page states
  only a job title is displayed via endometriosis signals but not badged MIGS — fixing that needs a
  better page, not looser matching.
- **No per-provider coordinates**, so the planned map view is deferred and ZIP distance uses ~30
  metro centroids. Wire up real geocoding before shipping a map.
- **Clinician review** of the scoring weights and results wording is still outstanding, as is
  legal/regulatory review of the disclaimer and terms.
- **Native does not bundle Mukta** — there is no `expo-font` dependency, so iOS/Android fall through
  to the platform sans. Graceful, not broken.
- Add real app icons and a splash screen under `assets/`.
