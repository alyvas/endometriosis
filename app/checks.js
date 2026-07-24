import React from 'react';
import { Text, View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Card, PrimaryButton, SecondaryButton } from '../src/components/ui';
import { Disclaimer } from '../src/components/Disclaimer';
import { colors, spacing, font, fonts } from '../src/theme';

// The Screening tab lands HERE — a chooser that asks which validated check to take,
// rather than dropping straight into one. Each option is a published, validated instrument.
export default function Checks() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
    >
      <Text style={styles.kicker}>SYMPTOM SCREENING</Text>
      <Text style={styles.title}>Which check is right for you?</Text>
      <Text style={styles.sub}>
        Each is a short, private questionnaire based on a validated endometriosis screening
        score. Nothing you enter leaves your device. Pick the one that fits.
      </Text>

      <Card style={styles.card}>
        <Text style={styles.cardTitle}>Adults</Text>
        <Text style={styles.cardBody}>
          The <Text style={styles.bold}>Chapron</Text> symptom check (about 3 minutes). Best if
          you’re roughly 20 or older.
        </Text>
        <PrimaryButton title="Adult check (Chapron)" onPress={() => router.push('/screening')} />
      </Card>

      <Card style={styles.card}>
        <Text style={styles.cardTitle}>Teens &amp; young adults</Text>
        <Text style={styles.cardBody}>
          The <Text style={styles.bold}>SAFE</Text> check, tuned for adolescent symptoms. Best if
          you’re under about 20.
        </Text>
        <SecondaryButton title="Teen & young adult check (SAFE)" onPress={() => router.push('/safe')} />
      </Card>

      <Card style={styles.card}>
        <Text style={styles.cardTitle}>Detailed pain profile</Text>
        <Text style={styles.cardBody}>
          The <Text style={styles.bold}>Fauconnier (ENDOPAIN-4D)</Text> — 21 questions
          characterizing pelvic pain and its impact.
        </Text>
        <Pressable onPress={() => router.push('/fauconnier')} style={styles.tertiaryLink}>
          <Text style={styles.tertiaryLinkText}>Take the detailed 21-question check →</Text>
        </Pressable>
      </Card>

      <Disclaimer variant="banner" style={{ marginTop: spacing.md }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, gap: spacing.md, maxWidth: 640, width: '100%', alignSelf: 'center', paddingTop: spacing.xl },
  kicker: { color: colors.primary, fontSize: font.tiny, fontWeight: '800', letterSpacing: 1.2 },
  title: { color: colors.text, fontFamily: fonts.serif, fontSize: font.h1, fontWeight: '700', marginTop: spacing.xs },
  sub: { color: colors.textMuted, fontSize: font.small, lineHeight: 21, marginBottom: spacing.sm },
  card: { gap: spacing.sm },
  cardTitle: { color: colors.text, fontFamily: fonts.serif, fontSize: font.h3, fontWeight: '700' },
  cardBody: { color: colors.textMuted, fontSize: font.small, lineHeight: 20 },
  bold: { fontWeight: '800', color: colors.text },
  tertiaryLink: { paddingVertical: spacing.sm, alignItems: 'center' },
  tertiaryLinkText: { color: colors.primaryDark, fontWeight: '700', fontSize: font.small },
});
