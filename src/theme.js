// Central design tokens so the app reads as one system across web, iOS, and Android.
//
// Theme: "Viridian" — cool near-white ground, near-black ink, a single restrained
// viridian (blue-green) accent, and Mukta (humanist sans) throughout, with display
// and body separated by weight rather than by a serif/sans pairing. Generous
// whitespace, hairline rules, near-sharp corners, no drop shadows, no illustrations.
export const colors = {
  bg: '#F5F7F6',        // cool near-white
  surface: '#FFFFFF',
  surfaceAlt: '#E9F0EE', // viridian-tinted fill (chips)
  border: '#DFE7E5',     // hairline
  primary: '#14776B',    // viridian — the single restrained accent
  primaryDark: '#0F5C53',
  primarySoft: '#D6EDE7', // viridian tint
  text: '#12181A',        // near-black
  textMuted: '#566060',
  textFaint: '#8A9391',
  white: '#FFFFFF',

  // Risk levels (semantic). Low is a viridian-family green so endo badges + the
  // low-risk band harmonize with the accent; the rest stay warm for contrast.
  riskLow: '#0F7A63',
  riskLowBg: '#D8F0E7',
  riskModerate: '#9C7A22',
  riskModerateBg: '#F5EDD6',
  riskHigh: '#B15A2A',
  riskHighBg: '#F5E6D8',
  riskVeryHigh: '#A73B37',
  riskVeryHighBg: '#F3E1DF',

  warningBg: '#F3F0E2',
  warningBorder: '#DFD7B8',
  warningText: '#6B5A28',

  // Neutral gray notice — used by the disclaimer (owner directive 2026-08-01). Deliberately
  // NOT the amber `warning*` palette above: the disclaimer is a standing statement of what the
  // app is, shown once at the screening entry point, not an alert about something going wrong.
  // Amber made it read as an error state on a screen where nothing has gone wrong. The text
  // colour still clears WCAG AA against noticeBg.
  noticeBg: '#F1F3F2',
  noticeBorder: '#DCE1E0',
  noticeText: '#4A5251',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
};

// Near-sharp corners — elegant and modern, not rounded.
export const radius = {
  sm: 2,
  md: 3,
  lg: 4,
  xl: 6,
  pill: 3,
};

// Type roles. `serif` carries display/headings; `sans` carries body + UI.
//
// TYPEFACE: Mukta (owner directive 2026-08-01) — a humanist sans, weights 200–800.
// It carries BOTH roles: the display/body distinction is now made by WEIGHT and size
// (headings run 700–800, body 400–600) rather than by a serif/sans contrast. The two token
// names are kept so every call site does not have to change, and so the split stays
// available if the serif display is ever restored — swap `serif` back to a serif stack and
// nothing else needs touching.
//
// Loaded on web by app/+html.js from self-hosted woff2 in public/fonts (see that file for
// why it is not a Google CDN link). On native, Mukta is NOT bundled — there is no expo-font
// dependency yet — so the stack falls through to the platform sans below. That is a graceful
// degradation, not a bug: to make native match, add expo-font + the Mukta .ttf files and
// load them in app/_layout.js.
const MUKTA_STACK = 'Mukta, "Avenir Next", "Helvetica Neue", -apple-system, system-ui, sans-serif';
export const fonts = {
  serif: MUKTA_STACK,
  sans: MUKTA_STACK,
};

export const font = {
  h1: 30,
  h2: 23,
  h3: 18,
  body: 16,
  small: 14,
  tiny: 12,
};

// Flat by design — cards read via hairline borders, not shadow. Kept minimal
// so native still has a whisper of depth without breaking the flat aesthetic.
export const shadow = {
  card: {
    shadowColor: '#1B1A15',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
  },
};
