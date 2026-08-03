import React from 'react';
import { Text, View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Card, PrimaryButton, SecondaryButton } from '../src/components/ui';
import { Disclaimer } from '../src/components/Disclaimer';
import { colors, spacing, radius, font, fonts } from '../src/theme';

export default function Home() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: spacing.xl, paddingBottom: insets.bottom + spacing.xxl },
      ]}
    >
      <View style={styles.hero}>
        <Text style={styles.kicker}>ENDOMETRIOSIS SCREENING</Text>
        <Text style={styles.title}>Understand your symptoms.{'\n'}Take the next step.</Text>
        <Text style={styles.subtitle}>
          A short, private questionnaire based on published endometriosis screening
          research — then help finding a specialist near you.
        </Text>
      </View>

      {/* ONE general button (owner directive 2026-08-01) — choosing between the three
          validated instruments happens on /choose-check, not here. The disclaimer and the
          on-device guarantee live with this button because it is the point of decision. */}
      <Card style={styles.ctaCard}>
        <Text style={styles.ctaTitle}>Symptom screening</Text>
        <Text style={styles.ctaBody}>
          A few quick questions. Get a risk estimate and guidance on what to do next, based on
          validated screening scores.
        </Text>
        <PrimaryButton
          title="Check whether your symptoms could be endometriosis"
          onPress={() => router.push('/choose-check')}
        />
        <Disclaimer variant="banner" privacy style={{ marginTop: spacing.xs }} />
      </Card>

      <Card style={styles.ctaCard}>
        <Text style={styles.ctaTitle}>Find a specialist</Text>
        <Text style={styles.ctaBody}>
          Search endometriosis surgeons and specialists by zip code and insurance.
        </Text>
        <SecondaryButton title="Find care near me" onPress={() => router.push('/find-care')} />
      </Card>

      {/* No page-foot disclaimer — it now sits with the screening button above, where it is
          read rather than skimmed past. */}
      <View style={styles.linksRow}>
        <Pressable onPress={() => router.push('/about')}>
          <Text style={styles.link}>How it works</Text>
        </Pressable>
        <Text style={styles.linkDivider}>·</Text>
        <Pressable onPress={() => router.push('/terms')}>
          <Text style={styles.link}>Terms & disclaimer</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingHorizontal: spacing.lg,
    gap: spacing.lg,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  hero: {
    marginBottom: spacing.sm,
  },
  kicker: {
    color: colors.primary,
    fontWeight: '800',
    fontSize: font.tiny,
    letterSpacing: 1.2,
    marginBottom: spacing.sm,
  },
  title: {
    color: colors.text,
    fontFamily: fonts.serif,
    fontSize: font.h1,
    fontWeight: '600',
    lineHeight: 37,
    letterSpacing: -0.3,
    marginBottom: spacing.md,
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: font.body,
    lineHeight: 23,
  },
  ctaCard: {
    gap: spacing.md,
  },
  ctaTitle: {
    color: colors.text,
    fontFamily: fonts.serif,
    fontSize: font.h2,
    fontWeight: '600',
  },
  ctaBody: {
    color: colors.textMuted,
    fontSize: font.small,
    lineHeight: 21,
  },
  linksRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  link: {
    color: colors.primary,
    fontSize: font.small,
    fontWeight: '700',
  },
  linkDivider: {
    color: colors.textFaint,
  },
});
