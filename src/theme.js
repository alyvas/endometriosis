// Central design tokens so the app reads as one system across web, iOS, and Android.
export const colors = {
  bg: '#FBF7FA',
  surface: '#FFFFFF',
  surfaceAlt: '#F4ECF3',
  border: '#E7DCE6',
  primary: '#8E3B6B', // plum — endometriosis awareness palette
  primaryDark: '#6E2A52',
  primarySoft: '#F3E4EE',
  text: '#241B22',
  textMuted: '#6C5E68',
  textFaint: '#9A8C96',
  white: '#FFFFFF',

  // Risk levels
  riskLow: '#2E7D5B',
  riskLowBg: '#E4F3EC',
  riskModerate: '#B7791F',
  riskModerateBg: '#FBF0DA',
  riskHigh: '#C05621',
  riskHighBg: '#FBE7DA',
  riskVeryHigh: '#B23B3B',
  riskVeryHighBg: '#F8E1E1',

  warningBg: '#FFF8E6',
  warningBorder: '#F0D48A',
  warningText: '#7A5A10',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
};

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
};

export const font = {
  h1: 28,
  h2: 22,
  h3: 18,
  body: 16,
  small: 14,
  tiny: 12,
};

export const shadow = {
  card: {
    shadowColor: '#3A1E30',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
};
