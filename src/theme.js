// Central design tokens so the app reads as one system across web, iOS, and Android.
//
// Theme: "Viridian" — cool near-white ground, near-black ink, a single restrained
// viridian (blue-green) accent, a high-contrast serif for display and a refined
// sans for text. Generous whitespace, hairline rules, near-sharp corners, no drop
// shadows, no illustrations.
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
// Comma stacks resolve on web + macOS to the intended faces (licensed
// equivalents — e.g. Fraunces / Inter — get bundled via expo-font for native).
export const fonts = {
  serif: 'Hoefler Text, "Iowan Old Style", "Palatino Linotype", Georgia, serif',
  sans: '"Avenir Next", "Helvetica Neue", -apple-system, system-ui, sans-serif',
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
