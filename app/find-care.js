import React, { useMemo, useState } from 'react';
import {
  Text,
  View,
  ScrollView,
  StyleSheet,
  TextInput,
  Pressable,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Card, Chip, SectionLabel } from '../src/components/ui';
import { Disclaimer } from '../src/components/Disclaimer';
import { colors, spacing, radius, font } from '../src/theme';
import { searchSurgeons } from '../src/data/surgeons';
import { INSURERS } from '../src/data/insurers';

export default function FindCare() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [zip, setZip] = useState('');
  const [insurance, setInsurance] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const search = useMemo(
    () => searchSurgeons({ zip, insurance }),
    [zip, insurance]
  );

  const zipEntered = /^\d{5}$/.test(zip);
  const showResults = submitted;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + spacing.xxl },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.intro}>
        Search for endometriosis surgeons and specialists. Enter your ZIP code and,
        optionally, filter by an insurance plan.
      </Text>

      <Card style={styles.searchCard}>
        <SectionLabel>ZIP code</SectionLabel>
        <TextInput
          value={zip}
          onChangeText={(t) => {
            setZip(t.replace(/[^0-9]/g, '').slice(0, 5));
            setSubmitted(false);
          }}
          placeholder="e.g. 10022"
          placeholderTextColor={colors.textFaint}
          keyboardType="number-pad"
          inputMode="numeric"
          maxLength={5}
          style={styles.input}
          accessibilityLabel="ZIP code"
        />

        <SectionLabel style={{ marginTop: spacing.md }}>Insurance (optional)</SectionLabel>
        <View style={styles.chips}>
          <Chip label="Any" selected={insurance === ''} onPress={() => setInsurance('')} />
          {INSURERS.map((ins) => (
            <Chip
              key={ins}
              label={ins}
              selected={insurance === ins}
              onPress={() => setInsurance(insurance === ins ? '' : ins)}
            />
          ))}
        </View>

        <Pressable
          onPress={() => setSubmitted(true)}
          disabled={!zipEntered}
          style={({ pressed }) => [
            styles.searchBtn,
            !zipEntered && styles.searchBtnDisabled,
            pressed && zipEntered && styles.searchBtnPressed,
          ]}
        >
          <Text style={styles.searchBtnText}>Search specialists</Text>
        </Pressable>
        {!zipEntered && zip.length > 0 ? (
          <Text style={styles.hint}>Enter a 5-digit ZIP code.</Text>
        ) : null}
      </Card>

      {showResults ? (
        <View style={styles.results}>
          {!search.zipRecognized ? (
            <Card style={styles.noticeCard}>
              <Text style={styles.noticeText}>
                We don’t have location data for ZIP {zip} in this demo directory, so
                results aren’t distance-sorted. In production this would use a full
                geolocation service.
              </Text>
            </Card>
          ) : search.resolvedZip.approximate ? (
            <Text style={styles.approxNote}>
              Showing specialists nearest to the {zip.slice(0, 3)}xx area (approximate).
            </Text>
          ) : null}

          <Text style={styles.resultCount}>
            {search.results.length} specialist{search.results.length === 1 ? '' : 's'}
            {insurance ? ` accepting ${insurance}` : ''}
          </Text>

          {search.results.length === 0 ? (
            <Card>
              <Text style={styles.noticeText}>
                No specialists matched your filters. Try removing the insurance filter or
                searching a nearby ZIP code.
              </Text>
            </Card>
          ) : (
            search.results.map((s) => (
              <Pressable key={s.id} onPress={() => router.push(`/surgeon/${s.id}`)}>
                <Card style={styles.surgeonCard}>
                  <View style={styles.surgeonHeader}>
                    <Text style={styles.surgeonName}>{s.name}</Text>
                    {typeof s.distance === 'number' ? (
                      <Text style={styles.distance}>{Math.round(s.distance)} mi</Text>
                    ) : null}
                  </View>
                  <Text style={styles.practice}>{s.practice}</Text>
                  <Text style={styles.specialty}>{s.specialty}</Text>
                  <Text style={styles.location}>
                    {s.city}, {s.state} {s.zip}
                  </Text>
                  {insurance ? (
                    <View style={styles.acceptsRow}>
                      <Text style={styles.acceptsText}>✓ Accepts {insurance}</Text>
                    </View>
                  ) : null}
                </Card>
              </Pressable>
            ))
          )}
        </View>
      ) : null}

      <Disclaimer variant="banner" style={{ marginTop: spacing.md }} />
      <Text style={styles.dataNote}>
        Provider listings in this demo are sample data. Always confirm a provider’s
        credentials and insurance participation directly with their office.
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
  intro: {
    color: colors.textMuted,
    fontSize: font.small,
    lineHeight: 21,
  },
  searchCard: {
    gap: spacing.xs,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    fontSize: font.body,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -spacing.xs,
    marginTop: spacing.xs,
  },
  searchBtn: {
    marginTop: spacing.lg,
    backgroundColor: colors.primary,
    paddingVertical: 14,
    borderRadius: radius.pill,
    alignItems: 'center',
  },
  searchBtnDisabled: { opacity: 0.45 },
  searchBtnPressed: { backgroundColor: colors.primaryDark },
  searchBtnText: { color: colors.white, fontWeight: '700', fontSize: font.body },
  hint: {
    color: colors.textFaint,
    fontSize: font.tiny,
    marginTop: spacing.sm,
    textAlign: 'center',
  },
  results: { gap: spacing.md },
  resultCount: {
    color: colors.text,
    fontWeight: '700',
    fontSize: font.small,
  },
  approxNote: {
    color: colors.textMuted,
    fontSize: font.small,
    fontStyle: 'italic',
  },
  noticeCard: { backgroundColor: colors.surfaceAlt },
  noticeText: {
    color: colors.textMuted,
    fontSize: font.small,
    lineHeight: 21,
  },
  surgeonCard: { gap: 3 },
  surgeonHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  surgeonName: {
    color: colors.text,
    fontSize: font.body,
    fontWeight: '800',
    flex: 1,
  },
  distance: {
    color: colors.primary,
    fontWeight: '800',
    fontSize: font.small,
    marginLeft: spacing.sm,
  },
  practice: {
    color: colors.text,
    fontSize: font.small,
    fontWeight: '600',
  },
  specialty: {
    color: colors.textMuted,
    fontSize: font.small,
    lineHeight: 19,
  },
  location: {
    color: colors.textFaint,
    fontSize: font.small,
    marginTop: 2,
  },
  acceptsRow: { marginTop: spacing.sm },
  acceptsText: {
    color: colors.riskLow,
    fontSize: font.small,
    fontWeight: '700',
  },
  dataNote: {
    color: colors.textFaint,
    fontSize: font.tiny,
    lineHeight: 17,
    textAlign: 'center',
  },
});
