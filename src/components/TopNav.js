import React from 'react';
import { Text, View, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, usePathname } from 'expo-router';
import { colors, spacing, font, fonts, radius } from '../theme';

// The site's top menu — a single persistent bar rendered above the router Stack.
// Brand returns home; the links map each route to one of four sections and the
// active section is highlighted. Kept deliberately simple (no dropdowns).
const LINKS = [
  { key: 'home', label: 'Home', path: '/' },
  { key: 'screening', label: 'Screening', path: '/checks' },
  { key: 'find', label: 'Find care', path: '/find-care' },
  { key: 'about', label: 'About', path: '/about' },
];

// Which menu section a given route belongs to.
function sectionOf(pathname) {
  const p = pathname || '/';
  if (p.startsWith('/find-care') || p.startsWith('/call-list') || p.startsWith('/surgeon')) return 'find';
  if (p.startsWith('/about') || p.startsWith('/terms')) return 'about';
  if (p === '/' || p === '') return 'home';
  return 'screening'; // checks / screening / safe / fauconnier / results
}

export function TopNav() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const active = sectionOf(usePathname());

  return (
    <View style={[styles.bar, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.inner}>
        <Pressable
          onPress={() => router.push('/')}
          accessibilityRole="link"
          accessibilityLabel="EndoScreen home"
          hitSlop={8}
        >
          <Text style={styles.brand}>EndoScreen</Text>
        </Pressable>

        <View style={styles.links}>
          {LINKS.map((l) => {
            const on = active === l.key;
            return (
              <Pressable
                key={l.key}
                onPress={() => router.push(l.path)}
                accessibilityRole="link"
                accessibilityState={{ selected: on }}
                hitSlop={6}
                style={styles.linkBtn}
              >
                <Text style={[styles.link, on && styles.linkActive]}>{l.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  inner: {
    width: '100%',
    maxWidth: 1040,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  brand: {
    fontFamily: fonts.serif,
    fontSize: font.h3,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.2,
  },
  links: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexShrink: 1, flexWrap: 'wrap', justifyContent: 'flex-end' },
  linkBtn: { paddingVertical: 2 },
  link: { fontFamily: fonts.sans, fontSize: font.small, fontWeight: '600', color: colors.textMuted },
  linkActive: { color: colors.primaryDark, fontWeight: '800' },
});
