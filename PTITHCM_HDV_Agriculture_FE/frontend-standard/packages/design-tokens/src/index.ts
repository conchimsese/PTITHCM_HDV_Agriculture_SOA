// Design tokens for Ruộng Lúa Việt — Web maps to CSS custom properties, React Native uses StyleSheet.
export const colors = {
  brand900: '#143B2C',
  brand800: '#164F31',
  brand700: '#1E6640',
  brandSoft: '#EAF4EC',
  brandBorder: '#C5DFCC',
  harvest: '#C8962A',
  harvestSoft: '#FAF2DD',
  harvestBorder: '#E9D6A2',
  harvestInk: '#6E4E0D',
  ink: '#17271E',
  inkSecondary: '#35483D',
  background: '#F6F7F2',
  surfaceSubtle: '#ECF1EA',
  card: '#FFFFFF',
  border: '#DCE4DA',
  hairline: '#E9EFE7',
  danger: '#B43434',
  dangerSoft: '#FDF1F0',
  dangerBorder: '#F2C9C6',
  muted: '#4E6155',
  surfaceSoft: '#EAF4EC',
  inputBorder: '#BDCBC0',
  info: '#225E8A',
  infoSoft: '#EEF5FA',
  infoBorder: '#C7DEEE',
  warning: '#8A5E10',
  warningSoft: '#FDF6E3',
  warningBorder: '#EAD8A3',
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = {
  sm: 8,
  control: 12,
  card: 16,
  sheet: 20,
  pill: 999,
} as const;

export const typography = {
  display: { fontSize: 28, lineHeight: 34, fontWeight: '700' as const, letterSpacing: -0.6 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700' as const, letterSpacing: -0.4 },
  heading: { fontSize: 17, lineHeight: 24, fontWeight: '700' as const, letterSpacing: -0.2 },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '600' as const },
  caption: { fontSize: 12, lineHeight: 17, fontWeight: '500' as const },
} as const;

export const shadows = {
  card: {
    shadowColor: '#143B2C',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  subtle: {
    shadowColor: '#143B2C',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
} as const;
