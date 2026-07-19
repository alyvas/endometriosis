import React, { useMemo, useState } from 'react';
import {
  Text,
  View,
  ScrollView,
  StyleSheet,
  TextInput,
  Pressable,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Card, Chip, SectionLabel } from '../src/components/ui';
import { Disclaimer } from '../src/components/Disclaimer';
import { colors, spacing, radius, font, fonts } from '../src/theme';
import {
  searchSurgeons,
  US_STATES,
  stateName,
  providerBadges,
} from '../providers/runtime/surgeons';

const openUrl = (url) => Linking.openURL(url).catch(() => {});
const telHref = (phone) => `tel:${(phone || '').replace(/[^0-9]/g, '')}`;
const badgeStyle = (kind) =>
  kind === 'fellow' ? styles.badgeFellow : kind === 'verified' ? styles.badgeVerified : styles.badgeEndo;
const badgeTextStyle = (kind) =>
  kind === 'fellow' ? styles.badgeFellowText : kind === 'verified' ? styles.badgeVerifiedText : styles.badgeEndoText;

function StatePicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const selected = value ? stateName(value) : 'Choose a state';
  return (
    <View>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        style={styles.pickerBtn}
        accessibilityRole="button"
        accessibilityLabel={`State: ${selected}. Tap to change.`}
      >
        <Text style={[styles.pickerText, !value && styles.pickerPlaceholder]}>{selected}</Text>
        <Text style={styles.pickerCaret}>{open ? '▲' : '▼'}</Text>
      </Pressable>
      {open ? (
        <View style={styles.pickerList}>
          <ScrollView style={{ maxHeight: 220 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {value ? (
              <Pressable
                onPress={() => { onChange(''); setOpen(false); }}
                style={styles.pickerRow}
                accessibilityRole="button"
              >
                <Text style={styles.pickerClear}>Clear state</Text>
              </Pressable>
            ) : null}
            {US_STATES.map((s) => (
              <Pressable
                key={s.code}
                onPress={() => { onChange(s.code); setOpen(false); }}
                style={styles.pickerRow}
                accessibilityRole="button"
                accessibilityState={{ selected: value === s.code }}
              >
                <Text style={[styles.pickerRowText, value === s.code && styles.pickerRowSelected]}>
                  {s.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

export default function FindCare() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [zip, setZip] = useState('');
  const [state, setState] = useState('');
  const [fellowship, setFellowship] = useState('');

  const zipEntered = /^\d{5}$/.test(zip);
  const canSearch = zipEntered || !!state;

  const search = useMemo(
    () => searchSurgeons({ zip: zipEntered ? zip : '', state }),
    [zip, zipEntered, state]
  );

  // Live results — no "search" button; narrow by fellowship if one is picked.
  const results = useMemo(
    () => (fellowship ? search.results.filter((s) => (s.fellowships || []).includes(fellowship)) : search.results),
    [search.results, fellowship]
  );
  // Fellowships offered as filters — exclude FPMRS (urogyn credential, hidden as
  // a badge; not an endometriosis signal we surface or let people filter on).
  const fellowshipsAvailable = useMemo(
    () => [...new Set(search.results.flatMap((s) => (s.fellowships || []).filter((f) => f !== 'FPMRS')))].sort(),
    [search.results]
  );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.intro}>
        Find endometriosis specialists. Search by <Text style={styles.bold}>ZIP code</Text> or,
        if you’re in a rural area, by <Text style={styles.bold}>state</Text> — results appear as
        you type.
      </Text>

      <Card style={styles.searchCard}>
        <SectionLabel>ZIP code</SectionLabel>
        <TextInput
          value={zip}
          onChangeText={(t) => setZip(t.replace(/[^0-9]/g, '').slice(0, 5))}
          placeholder="e.g. 44106"
          placeholderTextColor={colors.textFaint}
          keyboardType="number-pad"
          inputMode="numeric"
          maxLength={5}
          style={styles.input}
          accessibilityLabel="ZIP code"
        />

        <Text style={styles.orRow}>or</Text>

        <View style={{ marginTop: spacing.md }}>
          <SectionLabel>State</SectionLabel>
          <StatePicker value={state} onChange={setState} />
        </View>

        {canSearch && fellowshipsAvailable.length ? (
          <View style={{ marginTop: spacing.lg }}>
            <SectionLabel>Filter by fellowship</SectionLabel>
            <View style={styles.chips}>
              <Chip label="All" selected={fellowship === ''} onPress={() => setFellowship('')} />
              {fellowshipsAvailable.map((f) => (
                <Chip key={f} label={f} selected={fellowship === f} onPress={() => setFellowship(fellowship === f ? '' : f)} />
              ))}
            </View>
          </View>
        ) : null}

        {!canSearch && (zip.length > 0 || state) ? (
          <Text style={styles.hint}>Enter a 5-digit ZIP code or choose a state.</Text>
        ) : null}
      </Card>

      {canSearch ? (
        <View style={styles.results}>
          <Text style={styles.resultCount}>
            {results.length} specialist{results.length === 1 ? '' : 's'}
            {search.stateUsed ? ` in ${stateName(search.stateUsed)}` : ''}
            {fellowship ? ` · ${fellowship}` : ''}
          </Text>

          {results.length > 0 ? (
            <Pressable
              onPress={() =>
                router.push({ pathname: '/call-list', params: { zip: zipEntered ? zip : '', state, fellowship } })
              }
              style={({ pressed }) => [styles.callListBtn, pressed && styles.callListBtnPressed]}
              accessibilityRole="button"
              accessibilityLabel="Make a printable call list of these providers"
            >
              <Text style={styles.callListBtnText}>Make a call list</Text>
            </Pressable>
          ) : null}

          {results.length === 0 ? (
            <Card>
              <Text style={styles.noticeText}>
                {search.stateUsed
                  ? `No confirmed endometriosis specialists are listed in ${stateName(search.stateUsed)} yet. This directory is still growing — try a neighboring state, ask your primary care provider for a referral, or ask any specialist about telehealth.`
                  : 'No specialists matched. Try a different ZIP or search by state.'}
              </Text>
            </Card>
          ) : (
            results.map((s) => {
              const bioUrl = s.endo_source || s.website;
              return (
                <Card key={s.id} style={styles.surgeonCard}>
                  <View style={styles.surgeonHeader}>
                    <Text style={styles.surgeonName}>{s.name}</Text>
                    {typeof s.distance === 'number' ? (
                      <Text style={styles.distance}>{Math.round(s.distance)} mi</Text>
                    ) : null}
                  </View>

                  {/* Fellowship / signal on its own line; other details below. */}
                  <View style={styles.badgeRow}>
                    {providerBadges(s).map((b) => (
                      <View key={b.label} style={[styles.badge, badgeStyle(b.kind)]}>
                        <Text style={[styles.badgeText, badgeTextStyle(b.kind)]}>{b.label}</Text>
                      </View>
                    ))}
                  </View>

                  {s.practice ? <Text style={styles.practice}>{s.practice}</Text> : null}
                  <Text style={styles.specialty}>{s.specialtyLabel || s.specialty}</Text>
                  <Text style={styles.location}>
                    {[s.city, s.state].filter(Boolean).join(', ')} {s.zip}
                    {s.locationCount > 1 ? `  ·  ${s.locationCount} locations` : ''}
                  </Text>

                  <View style={styles.actionRow}>
                    {s.phone ? (
                      <Pressable
                        onPress={() => openUrl(telHref(s.phone))}
                        style={styles.actionBtn}
                        accessibilityRole="button"
                        accessibilityLabel={`Call ${s.name} at ${s.phone}`}
                      >
                        <Text style={styles.actionBtnText}>{s.phone}</Text>
                      </Pressable>
                    ) : null}
                    {bioUrl ? (
                      <Pressable
                        onPress={() => openUrl(bioUrl)}
                        style={styles.actionBtnAlt}
                        accessibilityRole="button"
                        accessibilityLabel={`Open the bio page for ${s.name}`}
                      >
                        <Text style={styles.actionBtnAltText}>View bio</Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      onPress={() => router.push(`/surgeon/${s.id}`)}
                      style={styles.actionBtnAlt}
                      accessibilityRole="button"
                      accessibilityLabel={`See details for ${s.name}`}
                    >
                      <Text style={styles.actionBtnAltText}>Details</Text>
                    </Pressable>
                  </View>
                </Card>
              );
            })
          )}

          {results.length > 0 ? (
            <Text style={styles.fellowshipDefs}>
              <Text style={styles.bold}>MIGS</Text> — Minimally Invasive Gynecologic Surgery: advanced laparoscopic/robotic fellowship training, including endometriosis excision.{'\n'}
              <Text style={styles.bold}>FPMRS</Text> — Female Pelvic Medicine & Reconstructive Surgery (urogynecology): pelvic-floor disorders.
            </Text>
          ) : null}
        </View>
      ) : null}

      <Disclaimer variant="banner" style={{ marginTop: spacing.md }} />
      <Text style={styles.dataNote}>
        Provider listings in this demo are sample data. Always confirm a provider’s credentials
        and insurance participation directly with their office before booking.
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
  intro: { color: colors.textMuted, fontSize: font.small, lineHeight: 21 },
  bold: { fontWeight: '800', color: colors.text },
  searchCard: { gap: spacing.xs },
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
  orRow: {
    color: colors.textFaint,
    fontSize: font.small,
    fontWeight: '700',
    textAlign: 'center',
    marginVertical: spacing.sm,
  },
  pickerBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  pickerText: { color: colors.text, fontSize: font.body },
  pickerPlaceholder: { color: colors.textFaint },
  pickerCaret: { color: colors.textMuted, fontSize: font.tiny },
  pickerList: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    marginTop: spacing.xs,
    overflow: 'hidden',
  },
  pickerRow: { paddingVertical: 11, paddingHorizontal: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.surfaceAlt },
  pickerRowText: { color: colors.text, fontSize: font.small },
  pickerRowSelected: { color: colors.primary, fontWeight: '800' },
  pickerClear: { color: colors.textMuted, fontSize: font.small, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -spacing.xs, marginTop: spacing.xs },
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
  hint: { color: colors.textFaint, fontSize: font.tiny, marginTop: spacing.sm, textAlign: 'center' },
  results: { gap: spacing.md },
  resultCount: { color: colors.text, fontWeight: '700', fontSize: font.small },
  callListBtn: {
    backgroundColor: colors.primarySoft,
    paddingVertical: 13,
    borderRadius: radius.pill,
    alignItems: 'center',
  },
  callListBtnText: { color: colors.primaryDark, fontWeight: '800', fontSize: font.body },
  callListBtnPressed: { opacity: 0.85 },
  fellowshipDefs: { color: colors.textFaint, fontSize: font.tiny, lineHeight: 18, marginTop: spacing.sm },
  noticeText: { color: colors.textMuted, fontSize: font.small, lineHeight: 21 },
  surgeonCard: { gap: 4 },
  surgeonHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  surgeonName: { color: colors.text, fontFamily: fonts.serif, fontSize: font.h3, fontWeight: '600', flex: 1 },
  distance: { color: colors.primary, fontWeight: '800', fontSize: font.small, marginLeft: spacing.sm },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: 4 },
  badge: { borderRadius: radius.sm, paddingVertical: 3, paddingHorizontal: spacing.sm },
  badgeText: { fontSize: font.tiny, fontWeight: '800' },
  badgeEndo: { backgroundColor: colors.riskLowBg },
  badgeEndoText: { color: colors.riskLow },
  badgeFellow: { backgroundColor: colors.primarySoft },
  badgeFellowText: { color: colors.primaryDark },
  badgeVerified: { backgroundColor: colors.riskLowBg },
  badgeVerifiedText: { color: colors.riskLow },
  confirmNote: { color: colors.warningText, fontSize: font.tiny, marginTop: 4, fontStyle: 'italic' },
  practice: { color: colors.text, fontSize: font.small, fontWeight: '600', marginTop: 2 },
  specialty: { color: colors.textMuted, fontSize: font.small, lineHeight: 19 },
  location: { color: colors.textFaint, fontSize: font.small, marginTop: 2 },
  acceptsText: { color: colors.riskLow, fontSize: font.small, fontWeight: '700', marginTop: 2 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  actionBtn: {
    backgroundColor: colors.primary,
    paddingVertical: 9,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
  },
  actionBtnText: { color: colors.white, fontWeight: '800', fontSize: font.small },
  actionBtnAlt: {
    backgroundColor: colors.surfaceAlt,
    paddingVertical: 9,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
  },
  actionBtnAltText: { color: colors.primaryDark, fontWeight: '700', fontSize: font.small },
  dataNote: { color: colors.textFaint, fontSize: font.tiny, lineHeight: 17, textAlign: 'center' },
});
