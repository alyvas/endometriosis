# EndoScreen — project guide & roadmap

Cross-platform endometriosis screening + specialist-finder app. One Expo (React
Native + react-native-web) codebase targets **web, iOS, and Android**. Routing is
file-based via **Expo Router** (`app/`). Screening runs entirely on-device.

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
- Coverage today = 15 curated sample specialists in 12 states; other states show an honest
  empty state until the NPPES fetch is run.
- Licensing: NPPES is US-Gov public domain (OK to cache/redistribute); curated specialist
  directories are ToS-protected (manual/partnership only); Google Places caching is restricted.
- Provider info in a health context → keep "last updated" date, "verify before booking",
  and keep the printable call-list generation on-device (no upload).

## Dev

- `npm run web` (dev) · `npx expo export --platform web` (static build → `dist/`).
- Verify changes by driving the real app (build → serve `dist/` with SPA fallback →
  Playwright with `/opt/pw-browsers/chromium-1194/chrome-linux/chrome`). Screenshot and look.
- Branch: `claude/endometriosis-screening-app-4lxjra`.
