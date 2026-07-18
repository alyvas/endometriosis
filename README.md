# EndoScreen — Endometriosis Screening & Specialist Finder

A cross-platform app (web, iOS, and Android from one React codebase) that lets
people:

1. **Screen their symptoms** using a questionnaire adapted from the validated
   Chapron questionnaire-based endometriosis screening score, and
2. **Find endometriosis specialists** near them by ZIP code and insurance.

Prominent, repeated language makes clear this is **a screening aid only — not a
diagnosis** — and that only a licensed medical provider can diagnose
endometriosis.

> ⚠️ **Not a diagnosis / not medical advice.** This project is an informational
> screening aid. It does not diagnose any condition. See the in-app
> **Terms & disclaimer** screen and `app/terms.js`. The disclaimer/liability
> language is a starting template and should be reviewed by qualified legal and
> regulatory counsel before any real-world launch.

## Tech stack

- **[Expo](https://expo.dev/)** (SDK 51) — one React codebase for iOS, Android, and web
- **React Native** + **react-native-web**
- **Expo Router** — file-based navigation (`app/`)
- No backend required; screening runs entirely on-device

## Getting started

```bash
npm install

# Web (opens in the browser)
npm run web

# iOS simulator (requires macOS + Xcode)
npm run ios

# Android emulator / device (requires Android Studio)
npm run android

# Or start the dev server and pick a target / scan the QR code in Expo Go
npm start
```

To produce a static web build:

```bash
npm run export:web   # outputs to dist/
```

## Project structure

```
app/                         # Expo Router screens (routes)
  _layout.js                 # Root stack + providers
  index.js                   # Home
  screening.js               # The questionnaire
  results.js                 # Score + risk band + guidance
  find-care.js               # Specialist search (ZIP + insurance)
  surgeon/[id].js            # Specialist detail
  about.js                   # How the screening works
  terms.js                   # Terms of use, disclaimer, liability language
src/
  data/
    chapronScore.js          # Questions, point weights, thresholds, scoring — the medical core
    safeScore.js             # SAFE screen (teens/young adults)
    fauconnierScore.js       # Fauconnier ENDOPAIN-4D
  components/                # Reusable UI (buttons, cards, disclaimer, risk meter)
  state/ScreeningContext.js  # Holds answers/results across screens
  theme.js                   # Design tokens
providers/                   # Specialist-finder subsystem (all provider code lives here)
  runtime/                   # App-facing: imported by app/find-care, surgeon/[id], call-list
    surgeons.js              # Specialist directory + ZIP geo search + badges
    insurers.js              # Insurance filter options
    providers.generated.json # Provider data (NPPES base ∪ curated ∪ MIGS seed)
    zip-prefix-to-state.json # ZIP→state lookup
  pipeline/                  # Node data pipeline (not bundled into the app)
    fetch-providers.mjs      # NPPES refresh + confidence-gated merge
    data/                    # curated overlay + CBGF program list
```

## The screening model

The questionnaire and scoring live in **`src/data/chapronScore.js`** and
implement the **exact published "Score 1"** from:

> Chapron C, et al. *A new validated screening method for endometriosis
> diagnosis based on patient questionnaires.* eClinicalMedicine. 2022;44:101263.

In that study each predictor is dichotomized (0/1), the logistic-regression β
coefficients are rounded and multiplied by ten, and the results are summed:

```
Score 1 = family history of endometriosis   × 14
        + VAS GI symptoms ≥ 5               × 14
        + VAS urinary tract symptoms ≥ 1    × 12
        + VAS dysmenorrhea ≥ 6              × 11
        + BMI < 22                          ×  7
        + primary infertility              ×  6
        + VAS deep dyspareunia ≥ 3          ×  6
        + regular cycles < 28 days         ×  4      (max 74)
```

Validated risk thresholds: low `< 11` (sensitivity 91%), high `>= 18`
(specificity 75%, sensitivity 73%), very high `>= 25` (specificity 91%);
C-index 0.81 with internal and external validation. The file also documents the
5-variable "Score 2" variant for reference.

### Two scores, routed by age

The app now implements **two** exactly-reproduced, validated scores and routes
users by age:

- **Chapron Score 1 — adults** (`src/data/chapronScore.js`), described above.
- **SAFE score — teens & young adults** (`src/data/safeScore.js`), from
  *"Development of an early prediction model for endometriosis risk: the
  simplified adolescent factors for endometriosis (SAFE) score,"*
  eClinicalMedicine 2026 (open access). Six bootstrap-stable factors, each worth
  1 point (range 0–6); a score **≥ 2** flags a referral conversation. Heavy
  menstrual flow scores only when reported "yes" — "on contraception" scores 0.
  Reported performance at ≥2: sensitivity ~60% / specificity ~83% (AUC ~0.79),
  so a low score does **not** rule endometriosis out.

- **Fauconnier check — detailed second opinion** (`src/data/fauconnierScore.js`),
  from *"Early identification of women with endometriosis by means of a simple
  patient-completed questionnaire screening tool,"* Fertility & Sterility 2021.
  The 21-item ENDOPAIN-4D short form feeds the paper's exact logistic model
  (intercept −7.11592, age coefficient 0.07954, and the 21 per-item coefficients
  from Supplemental Table 2). It outputs a predicted probability and applies the
  validated rules: **p < 0.11** rule-out (Se 98.1%), **p ≥ 0.83** rule-in
  (Sp 98.0%), intermediate between. Offered as a confidence check from the
  Chapron result. (Scoring math is exact; the patient-facing item wording is
  written from the published abridged descriptors — license the verbatim
  ENDOPAIN-4D wording for production.)

**Why these three?** A review of patient-completed endometriosis questionnaires
(the uploaded deep-research report) ranks the 2022 Chapron score as the best
overall adult choice; SAFE fills the adolescent gap Chapron doesn't cover; and
Fauconnier's high-specificity rule-in / high-sensitivity rule-out make it a
strong second opinion. No questionnaire is validated for routine primary-care
screening, so every score here is a **risk-stratification aid, not a diagnostic
test**.

> ⚠️ Chapron Score 1 was derived in a specialist surgical population under ~42;
> SAFE has modest sensitivity. Real-world accuracy in broad self-screening is
> lower than the headline figures.

## Before going to production

- Replace the sample surgeon directory (`providers/runtime/surgeons.js`) with a verified,
  regularly-updated provider feed, and wire ZIP resolution to a real geocoding
  service.
- Have clinicians confirm the scoring weights (ideally the exact validated
  coefficients) and the wording of results.
- Have legal/regulatory counsel review the disclaimer, terms, and privacy
  language, and confirm regulatory status in each target market.
- Add real app icons and a splash screen under `assets/`.
