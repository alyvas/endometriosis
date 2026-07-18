import React from 'react';
import { Text, View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Card, PrimaryButton, SecondaryButton } from '../src/components/ui';
import { Disclaimer } from '../src/components/Disclaimer';
import { colors, spacing, radius, font, fonts } from '../src/theme';
import { QUESTIONS } from '../src/data/chapronScore';

export default function Home() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.xxl },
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

      <Card style={styles.ctaCard}>
        <Text style={styles.ctaTitle}>Symptom screening</Text>
        <Text style={styles.ctaBody}>
          {QUESTIONS.length} quick questions (about 3 minutes). Get a risk estimate and
          guidance on what to do next. Two versions, based on validated screening scores:
        </Text>
        <PrimaryButton title="Adult check (Chapron)" onPress={() => router.push('/screening')} />
        <SecondaryButton title="Teen & young adult check (SAFE)" onPress={() => router.push('/safe')} />
        <Pressable onPress={() => router.push('/fauconnier')} style={styles.tertiaryLink}>
          <Text style={styles.tertiaryLinkText}>Or take the detailed 21-question check (Fauconnier) →</Text>
        </Pressable>
        <Text style={styles.ctaHint}>
          Under about 20? The teen &amp; young adult version was built for your age group.
        </Text>
      </Card>

      <Card style={styles.ctaCard}>
        <Text style={styles.ctaTitle}>Find a specialist</Text>
        <Text style={styles.ctaBody}>
          Search endometriosis surgeons and specialists by ZIP code and insurance.
        </Text>
        <SecondaryButton title="Find care near me" onPress={() => router.push('/find-care')} />
      </Card>

      <Disclaimer variant="banner" style={{ marginTop: spacing.sm }} />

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
  ctaHint: {
    color: colors.textFaint,
    fontSize: font.tiny,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  tertiaryLink: {
    alignItems: 'center',
    paddingVertical: spacing.xs,
  },
  tertiaryLinkText: {
    color: colors.primary,
    fontSize: font.small,
    fontWeight: '700',
    textAlign: 'center',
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
