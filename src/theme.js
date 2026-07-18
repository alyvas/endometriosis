// Central design tokens so the app reads as one system across web, iOS, and Android.
//
// Theme: "Ink & Bloom" — warm ivory ground, near-black ink, a single restrained
// sage accent, a high-contrast serif for display and a refined sans for text.
// Generous whitespace, hairline rules, near-sharp corners, no drop shadows.
// (No botanical illustrations — the "bloom" is in the palette and typography.)
export const colors = {
  bg: '#FBF9F3',        // warm ivory
  surface: '#FFFFFF',
  surfaceAlt: '#F1EEE3', // ivory tint (chips, fills)
  border: '#E4DFD2',     // hairline
  primary: '#5C6B4A',    // sage — the single restrained accent
  primaryDark: '#46523A',
  primarySoft: '#E9EBDD', // sage tint
  text: '#1B1A15',        // warm near-black
  textMuted: '#5E5A50',
  textFaint: '#8E897C',
  white: '#FFFFFF',

  // Risk levels (semantic — deliberately separate from the sage accent).
  riskLow: '#3F7A57',
  riskLowBg: '#E7F0E7',
  riskModerate: '#9C7A22',
  riskModerateBg: '#F5EDD6',
  riskHigh: '#B15A2A',
  riskHighBg: '#F5E6D8',
  riskVeryHigh: '#A73B37',
  riskVeryHighBg: '#F3E1DF',

  warningBg: '#F6F0DC',
  warningBorder: '#E1D2A2',
  warningText: '#6E5A22',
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
