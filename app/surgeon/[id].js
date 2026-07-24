import React from 'react';
import { Text, View, ScrollView, StyleSheet, Pressable, Linking, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Card } from '../../src/components/ui';
import { Disclaimer } from '../../src/components/Disclaimer';
import { colors, spacing, radius, font } from '../../src/theme';
import { SURGEONS, providerBadges, displaySpecialty } from '../../providers/runtime/surgeons';
const bioLink = (s) => (s.bio_link_dead ? '' : (s.endo_source || s.bio_url || s.website) || '');

function openUrl(url) {
  Linking.openURL(url).catch(() => {});
}

export default function SurgeonDetail() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const surgeon = SURGEONS.find((s) => s.id === id);

  if (!surgeon) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>Specialist not found.</Text>
        <Pressable
          onPress={() => router.replace('/find-care')}
          accessibilityRole="button"
          accessibilityLabel="Back to search"
        >
          <Text style={styles.link}>Back to search</Text>
        </Pressable>
      </View>
    );
  }

  const mapsUrl = Platform.select({
    ios: `http://maps.apple.com/?q=${encodeURIComponent(surgeon.address)}`,
    default: `https://maps.google.com/?q=${encodeURIComponent(surgeon.address)}`,
  });

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
    >
      <Card style={styles.headerCard}>
        <Text style={styles.name}>{surgeon.name}</Text>
        {surgeon.practice ? <Text style={styles.practice}>{surgeon.practice}</Text> : null}
        <View style={styles.specialtyPill}>
          <Text style={styles.specialtyPillText}>{displaySpecialty(surgeon)}</Text>
        </View>
        <View style={styles.badgeRow}>
          {providerBadges(surgeon).map((b) => (
            <View key={b.label} style={styles.badge}>
              <Text style={styles.badgeText}>{b.label}</Text>
            </View>
          ))}
        </View>
      </Card>

      <Card style={styles.infoCard}>
        <Text style={styles.infoLabel}>Location</Text>
        <Text style={styles.infoValue}>{surgeon.address}</Text>
        <Pressable
          onPress={() => openUrl(mapsUrl)}
          style={styles.actionRow}
          accessibilityRole="button"
          accessibilityLabel={`Open ${surgeon.name}'s location in maps`}
        >
          <Text style={styles.actionText}>Open in maps</Text>
        </Pressable>

        {surgeon.center_name ? (
          <>
            <View style={styles.divider} />
            <Text style={styles.infoLabel}>Center of Excellence</Text>
            <Text style={styles.infoValue}>{surgeon.center_name}</Text>
            <Text style={styles.infoHint}>AAGL/SRC-accredited Center of Excellence in Minimally Invasive Gynecology</Text>
          </>
        ) : null}

        {surgeon.phone ? (
          <>
            <View style={styles.divider} />
            <Text style={styles.infoLabel}>Phone</Text>
            <Pressable
              onPress={() => openUrl(`tel:${surgeon.phone.replace(/[^0-9]/g, '')}`)}
              accessibilityRole="button"
              accessibilityLabel={`Call ${surgeon.name} at ${surgeon.phone}`}
            >
              <Text style={styles.infoLink}>{surgeon.phone}</Text>
            </Pressable>
          </>
        ) : null}

        {bioLink(surgeon) ? (
          <>
            <View style={styles.divider} />
            <Text style={styles.infoLabel}>Bio page</Text>
            <Pressable
              onPress={() => openUrl(bioLink(surgeon))}
              accessibilityRole="button"
              accessibilityLabel={`Open the bio page for ${surgeon.name}`}
            >
              <Text style={styles.infoLink}>{bioLink(surgeon).replace(/^https?:\/\//, '')}</Text>
            </Pressable>
            {surgeon.endo_quote ? <Text style={styles.quoteText}>“{surgeon.endo_quote}”</Text> : null}
          </>
        ) : null}
      </Card>

      {(surgeon.fellowships || []).length ? (
        <Card style={styles.infoCard}>
          <Text style={styles.infoLabel}>About the training</Text>
          {(surgeon.fellowships || []).includes('MIGS') ? (
            <Text style={styles.defText}>
              <Text style={styles.defTerm}>MIGS</Text> — Minimally Invasive Gynecologic Surgery: advanced fellowship
              training in laparoscopic and robotic surgery, including endometriosis excision.
            </Text>
          ) : null}
          {(surgeon.fellowships || []).includes('FPMRS') ? (
            <Text style={styles.defText}>
              <Text style={styles.defTerm}>FPMRS</Text> — Female Pelvic Medicine &amp; Reconstructive Surgery
              (urogynecology): pelvic-floor disorders; some MIGS surgeons are also dual-trained in it.
            </Text>
          ) : null}
        </Card>
      ) : null}

      {Array.isArray(surgeon.locations) && surgeon.locations.length > 1 ? (
        <Card style={styles.infoCard}>
          <Text style={styles.infoLabel}>Other practice locations ({surgeon.locations.length})</Text>
          {surgeon.locations.map((l, i) => (
            <Text key={`${l.zip}-${i}`} style={styles.locLine}>
              {l.address}
            </Text>
          ))}
        </Card>
      ) : null}

      {surgeon.insurance && surgeon.insurance.length ? (
        <Card style={styles.infoCard}>
          <Text style={styles.infoLabel}>Insurance accepted</Text>
          <Text style={styles.insuranceCaption}>
            Confirm current participation directly with the office before booking.
          </Text>
          <View style={styles.insWrap}>
            {surgeon.insurance.map((ins) => (
              <View key={ins} style={styles.insPill}>
                <Text style={styles.insText}>{ins}</Text>
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      <Disclaimer variant="banner" />
      <Text style={styles.sampleNote}>
        Provider facts are from the public NPPES registry; any website, fellowship, or
        endometriosis flags come from the provider’s own public bio. Verify all details —
        credentials, that they treat endometriosis, and insurance — directly before booking.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    backgroundColor: colors.bg,
  },
  emptyText: { color: colors.textMuted, fontSize: font.body },
  link: { color: colors.primary, fontWeight: '700', fontSize: font.body },
  headerCard: { gap: spacing.sm },
  name: { color: colors.text, fontSize: font.h2, fontWeight: '800' },
  practice: { color: colors.textMuted, fontSize: font.body, fontWeight: '600' },
  specialtyPill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.primarySoft,
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    marginTop: spacing.xs,
  },
  specialtyPillText: { color: colors.primaryDark, fontWeight: '700', fontSize: font.small },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  badge: {
    backgroundColor: colors.riskLowBg,
    borderRadius: radius.sm,
    paddingVertical: 3,
    paddingHorizontal: spacing.sm,
  },
  badgeText: { color: colors.riskLow, fontSize: font.tiny, fontWeight: '800' },
  confirmNote: { color: colors.warningText, fontSize: font.tiny, fontStyle: 'italic', marginTop: spacing.sm, lineHeight: 16 },
  locLine: { color: colors.textMuted, fontSize: font.small, lineHeight: 20, marginTop: 2 },
  infoCard: { gap: spacing.xs },
  infoLabel: {
    color: colors.primary,
    fontSize: font.tiny,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  infoValue: { color: colors.text, fontSize: font.body, lineHeight: 22 },
  infoHint: { color: colors.textFaint, fontSize: font.tiny, marginTop: 2 },
  infoLink: { color: colors.primary, fontSize: font.body, fontWeight: '700' },
  quoteText: { color: colors.textMuted, fontSize: font.small, fontStyle: 'italic', lineHeight: 20, marginTop: spacing.sm },
  defText: { color: colors.textMuted, fontSize: font.small, lineHeight: 20, marginTop: 2 },
  defTerm: { color: colors.text, fontWeight: '800' },
  actionRow: { marginTop: spacing.xs },
  actionText: { color: colors.primary, fontWeight: '700', fontSize: font.small },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.md,
  },
  insuranceCaption: {
    color: colors.textFaint,
    fontSize: font.tiny,
    marginBottom: spacing.sm,
    lineHeight: 16,
  },
  insWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  insPill: {
    backgroundColor: colors.surfaceAlt,
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
  },
  insText: { color: colors.text, fontSize: font.small, fontWeight: '600' },
  sampleNote: {
    color: colors.textFaint,
    fontSize: font.tiny,
    textAlign: 'center',
    lineHeight: 16,
  },
});
