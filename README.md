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
    surgeons.js              # Sample specialist directory + ZIP geo search
    insurers.js              # Insurance filter options
  components/                # Reusable UI (buttons, cards, disclaimer, risk meter)
  state/ScreeningContext.js  # Holds answers/results across screens
  theme.js                   # Design tokens
```

## The screening model

The questionnaire and scoring live in **`src/data/chapronScore.js`**. It is
adapted from:

> Chapron C, et al. *A new validated screening method for endometriosis
> diagnosis based on patient questionnaires.* eClinicalMedicine. 2022;44:101263.

That study validated three score thresholds for identifying risk populations
(low `< 11`, high `>= 18`, very high `>= 25`). The per-item point weights in this
repo are a **transparent, clinically-informed approximation** of the same
markers (severe primary dysmenorrhea, absenteeism, NSAID-resistant pain, oral
contraceptives prescribed for dysmenorrhea, deep dyspareunia, non-menstrual
pelvic pain, cyclic GI/urinary symptoms, family history, etc.), scaled so the
published thresholds remain meaningful — they are **not** the study's exact
proprietary regression coefficients. A clinical team can drop the exact
coefficients into that single file without touching any UI code.

## Before going to production

- Replace the sample surgeon directory (`src/data/surgeons.js`) with a verified,
  regularly-updated provider feed, and wire ZIP resolution to a real geocoding
  service.
- Have clinicians confirm the scoring weights (ideally the exact validated
  coefficients) and the wording of results.
- Have legal/regulatory counsel review the disclaimer, terms, and privacy
  language, and confirm regulatory status in each target market.
- Add real app icons and a splash screen under `assets/`.
