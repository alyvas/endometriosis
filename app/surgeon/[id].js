import React from 'react';
import { Text, View, ScrollView, StyleSheet, Pressable, Linking, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Card } from '../../src/components/ui';
import { Disclaimer } from '../../src/components/Disclaimer';
import { colors, spacing, radius, font } from '../../src/theme';
import { SURGEONS } from '../../src/data/surgeons';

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
        <Text style={styles.practice}>{surgeon.practice}</Text>
        <View style={styles.specialtyPill}>
          <Text style={styles.specialtyPillText}>{surgeon.specialtyLabel || surgeon.specialty}</Text>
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

        {surgeon.website ? (
          <>
            <View style={styles.divider} />
            <Text style={styles.infoLabel}>Website</Text>
            <Pressable
              onPress={() => openUrl(surgeon.website)}
              accessibilityRole="button"
              accessibilityLabel={`Open website for ${surgeon.name}`}
            >
              <Text style={styles.infoLink}>{surgeon.website.replace(/^https?:\/\//, '')}</Text>
            </Pressable>
          </>
        ) : null}
      </Card>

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

      <Disclaimer variant="banner" />
      <Text style={styles.sampleNote}>
        This listing is sample data for demonstration. Verify all provider details
        independently.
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
  infoCard: { gap: spacing.xs },
  infoLabel: {
    color: colors.primary,
    fontSize: font.tiny,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  infoValue: { color: colors.text, fontSize: font.body, lineHeight: 22 },
  infoLink: { color: colors.primary, fontSize: font.body, fontWeight: '700' },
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
