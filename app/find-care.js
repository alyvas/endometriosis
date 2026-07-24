import React, { useMemo, useState } from 'react';
import {
  Text,
  View,
  ScrollView,
  StyleSheet,
  TextInput,
  Pressable,
  Linking,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Card, Chip, SectionLabel } from '../src/components/ui';
import { Disclaimer } from '../src/components/Disclaimer';
import { colors, spacing, radius, font, fonts, shadow } from '../src/theme';
import {
  searchSurgeons,
  searchCenters,
  US_STATES,
  stateName,
  providerBadges,
  displaySpecialty,
} from '../providers/runtime/surgeons';

// Fellowship display: short chip label (full name) + an italic descriptor of what it means.
const FELLOWSHIP_LABEL = {
  MIGS: 'Minimally Invasive Gynecologic Surgery (MIGS)',
  FPMRS: 'Female Pelvic Medicine & Reconstructive Surgery (FPMRS)',
};
const FELLOWSHIP_DESC = {
  MIGS: 'Advanced laparoscopic/robotic fellowship training, including endometriosis excision — the key endometriosis-surgery credential.',
  FPMRS: 'Urogynecology fellowship — pelvic-floor disorders. Not itself an endometriosis credential; some MIGS surgeons are also dual-trained in it.',
};

const openUrl = (url) => Linking.openURL(url).catch(() => {});
const telHref = (phone) => `tel:${(phone || '').replace(/[^0-9]/g, '')}`;
const badgeStyle = (kind) =>
  kind === 'fellow' ? styles.badgeFellow : kind === 'verified' ? styles.badgeVerified : styles.badgeEndo;
const badgeTextStyle = (kind) =>
  kind === 'fellow' ? styles.badgeFellowText : kind === 'verified' ? styles.badgeVerifiedText : styles.badgeEndoText;

// Write-in state field: type any part of a state name and pick from live matches.
// Selecting a state is what commits the value (onChange(code)); clearing the box clears it.
function StateAutocomplete({ value, onChange }) {
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const text = focused ? query : (value ? stateName(value) : '');
  const q = query.trim().toLowerCase();
  const matches = focused && q
    ? US_STATES.filter((s) => s.name.toLowerCase().includes(q)).slice(0, 6)
    : [];
  return (
    <View style={styles.autoWrap}>
      <TextInput
        value={text}
        onFocus={() => { setFocused(true); setQuery(value ? stateName(value) : ''); }}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        onChangeText={(t) => { setQuery(t); if (value) onChange(''); }}
        placeholder="Type a state"
        placeholderTextColor={colors.textFaint}
        style={styles.input}
        accessibilityLabel="State — type to search"
        autoCapitalize="words"
        autoCorrect={false}
      />
      {matches.length ? (
        <View style={styles.autoList}>
          {matches.map((s) => (
            <Pressable
              key={s.code}
              onPress={() => { onChange(s.code); setQuery(s.name); setFocused(false); }}
              style={styles.pickerRow}
              accessibilityRole="button"
            >
              <Text style={styles.pickerRowText}>{s.name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export default function FindCare() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 760; // two-column card grid + wider container on larger screens
  const [zip, setZip] = useState('');
  const [state, setState] = useState('');
  const [fellowship, setFellowship] = useState('');
  // Which list the finder is showing: individual doctors, or the accredited
  // Centers of Excellence in the same area.
  const [view, setView] = useState('providers');

  // ZIP and state are mutually exclusive — the one you touch last wins.
  const onZipChange = (t) => {
    const z = t.replace(/[^0-9]/g, '').slice(0, 5);
    setZip(z);
    if (z && state) setState('');
  };
  const onStateChange = (code) => {
    setState(code);
    if (code && zip) setZip('');
  };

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
  // Fellowships offered as filters — MIGS and FPMRS, each shown only when a result carries
  // it (MIGS first). Full names + an italic descriptor render alongside the chips.
  const fellowshipsAvailable = useMemo(
    () => ['MIGS', 'FPMRS'].filter((f) => search.results.some((s) => (s.fellowships || []).includes(f))),
    [search.results]
  );
  // Accredited Centers of Excellence in the searched area — shown as their own
  // pinned section above the individual specialists.
  const centers = useMemo(
    () => searchCenters({ zip: zipEntered ? zip : '', state }),
    [zip, zipEntered, state]
  );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { maxWidth: wide ? 1040 : 640, paddingBottom: insets.bottom + spacing.xxl }]}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.intro}>
        Find endometriosis specialists. Search by <Text style={styles.bold}>ZIP code</Text> or,
        if you’re in a rural area, by <Text style={styles.bold}>state</Text> — results appear as
        you type.
      </Text>

      <Card style={styles.searchCard}>
        {/* ZIP and state on one line — they take up less room and read as one control. */}
        <View style={styles.filterRow}>
          <View style={styles.filterZip}>
            <SectionLabel>ZIP code</SectionLabel>
            <TextInput
              value={zip}
              onChangeText={onZipChange}
              placeholder="e.g. 44106"
              placeholderTextColor={colors.textFaint}
              keyboardType="number-pad"
              inputMode="numeric"
              maxLength={5}
              style={styles.input}
              accessibilityLabel="ZIP code"
            />
          </View>
          <Text style={styles.orInline}>or</Text>
          <View style={styles.filterState}>
            <SectionLabel>State</SectionLabel>
            <StateAutocomplete value={state} onChange={onStateChange} />
          </View>
        </View>

        {canSearch && view === 'providers' && fellowshipsAvailable.length ? (
          <View style={{ marginTop: spacing.lg }}>
            <SectionLabel>Filter by fellowship</SectionLabel>
            <View style={styles.chips}>
              <Chip label="All" selected={fellowship === ''} onPress={() => setFellowship('')} />
              {fellowshipsAvailable.map((f) => (
                <Chip key={f} label={FELLOWSHIP_LABEL[f] || f} selected={fellowship === f} onPress={() => setFellowship(fellowship === f ? '' : f)} />
              ))}
            </View>
            {(fellowship ? [fellowship] : fellowshipsAvailable).map((f) => (
              <Text key={f} style={styles.fellowshipDesc}>
                <Text style={styles.fellowshipDescTerm}>{f}</Text> — {FELLOWSHIP_DESC[f]}
              </Text>
            ))}
          </View>
        ) : null}

        {!canSearch && (zip.length > 0 || state) ? (
          <Text style={styles.hint}>Enter a 5-digit ZIP code or choose a state.</Text>
        ) : null}
      </Card>

      {canSearch ? (
        <View style={styles.results}>
          {/* Toggle between the two lists for this area: specialists or accredited centers. */}
          <View style={styles.toggle}>
            {[
              { key: 'providers', label: 'Doctors', count: search.results.length },
              { key: 'centers', label: 'Centers of Excellence', count: centers.length },
            ].map((t) => {
              const on = view === t.key;
              return (
                <Pressable
                  key={t.key}
                  onPress={() => setView(t.key)}
                  style={[styles.toggleBtn, on && styles.toggleBtnOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`Show ${t.label} (${t.count})`}
                >
                  <Text style={[styles.toggleText, on && styles.toggleTextOn]}>
                    {t.label} ({t.count})
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {view === 'centers' ? (
            centers.length ? (
              <View style={styles.centersSection}>
                <Text style={styles.centersSub}>
                  AAGL/SRC-accredited{search.stateUsed ? ` in ${stateName(search.stateUsed)}` : ''} · {centers.length} center{centers.length === 1 ? '' : 's'}
                </Text>
                <View style={[styles.cardGrid, wide && styles.cardGridWide]}>
                {centers.map((c) => (
                <Card key={c.id} style={[styles.centerCard, wide && styles.cardHalf]}>
                  <Text style={styles.centerName}>{c.name}</Text>
                  <View style={styles.centerBadgeRow}>
                    <View style={styles.centerBadge}>
                      <Text style={styles.centerBadgeText}>Accredited Center of Excellence</Text>
                    </View>
                  </View>
                  <Text style={styles.location}>
                    {[c.city, c.state].filter(Boolean).join(', ')} {c.zip}
                    {typeof c.distance === 'number' ? `  ·  ${Math.round(c.distance)} mi` : ''}
                  </Text>
                  <View style={styles.actionRow}>
                    {c.phone ? (
                      <Pressable onPress={() => openUrl(telHref(c.phone))} style={styles.actionBtn} accessibilityRole="button" accessibilityLabel={`Call ${c.name} at ${c.phone}`}>
                        <Text style={styles.actionBtnText}>{c.phone}</Text>
                      </Pressable>
                    ) : null}
                    {c.website ? (
                      <Pressable onPress={() => openUrl(c.website)} style={styles.actionBtnAlt} accessibilityRole="button" accessibilityLabel={`Open the website for ${c.name}`}>
                        <Text style={styles.actionBtnAltText}>Visit center</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </Card>
              ))}
                </View>
              </View>
            ) : (
              <Card>
                <Text style={styles.noticeText}>
                  No accredited Centers of Excellence are listed{search.stateUsed ? ` in ${stateName(search.stateUsed)}` : ' in this area'} yet.
                </Text>
              </Card>
            )
          ) : (
          <>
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
            <View style={[styles.cardGrid, wide && styles.cardGridWide]}>
            {results.map((s) => {
              // Every displayed provider has a working bio_url (that's why they're in the
              // set); prefer the endo-confirmation source, else the plain bio_url.
              const bioUrl = s.bio_link_dead ? '' : (s.endo_source || s.bio_url || s.website);
              return (
                <Card key={s.id} style={[styles.surgeonCard, wide && styles.cardHalf]}>
                  <View style={styles.surgeonHeader}>
                    <Text style={styles.surgeonName}>{s.name}</Text>
                  </View>

                  {/* Fellowship(s) on the first line beneath the name; endometriosis
                      signals on the line below. */}
                  {(() => {
                    const badges = providerBadges(s);
                    const fellow = badges.filter((b) => b.kind === 'fellow');
                    const endo = badges.filter((b) => b.kind !== 'fellow');
                    return (
                      <>
                        {fellow.length ? (
                          <View style={styles.badgeRow}>
                            {fellow.map((b) => (
                              <View key={b.label} style={[styles.badge, badgeStyle(b.kind)]}>
                                <Text style={[styles.badgeText, badgeTextStyle(b.kind)]}>{b.label}</Text>
                              </View>
                            ))}
                          </View>
                        ) : null}
                        {endo.length ? (
                          <View style={styles.badgeRow}>
                            {endo.map((b) => (
                              <View key={b.label} style={[styles.badge, badgeStyle(b.kind)]}>
                                <Text style={[styles.badgeText, badgeTextStyle(b.kind)]}>{b.label}</Text>
                              </View>
                            ))}
                          </View>
                        ) : null}
                      </>
                    );
                  })()}

                  {s.practice ? <Text style={styles.practice}>{s.practice}</Text> : null}
                  <Text style={styles.specialty}>{displaySpecialty(s)}</Text>
                  <Text style={styles.location}>
                    {[s.city, s.state].filter(Boolean).join(', ')} {s.zip}
                    {s.locationCount > 1 ? `  ·  ${s.locationCount} locations` : ''}
                  </Text>
                  {s.center_name ? (
                    <Text style={styles.centerAffiliation}>Affiliated with {s.center_name} (accredited Center of Excellence)</Text>
                  ) : null}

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
            })}
            </View>
          )}

          </>
          )}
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
  searchCard: { gap: spacing.xs, zIndex: 10 },
  // ZIP + state on one line.
  filterRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  filterZip: { flexBasis: 130, flexGrow: 0, flexShrink: 1 },
  filterState: { flex: 1 },
  orInline: { color: colors.textFaint, fontSize: font.small, fontWeight: '700', paddingBottom: 12 },
  // Write-in state autocomplete: the match list overlays the row below it.
  autoWrap: { position: 'relative', zIndex: 30 },
  autoList: {
    position: 'absolute', top: '100%', left: 0, right: 0, marginTop: spacing.xs,
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    backgroundColor: colors.surface, overflow: 'hidden', zIndex: 30,
    ...(shadow.card || {}),
  },
  // Responsive card grid: single column on mobile, two columns on wide screens.
  cardGrid: { gap: spacing.md },
  cardGridWide: { flexDirection: 'row', flexWrap: 'wrap' },
  cardHalf: { flexBasis: '48%', flexGrow: 1, minWidth: 300 },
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
  toggle: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  toggleBtn: { flex: 1, paddingVertical: 10, paddingHorizontal: spacing.sm, alignItems: 'center' },
  toggleBtnOn: { backgroundColor: colors.primary },
  toggleText: { color: colors.textMuted, fontWeight: '700', fontSize: font.small, textAlign: 'center' },
  toggleTextOn: { color: colors.white },
  resultCount: { color: colors.text, fontWeight: '700', fontSize: font.small },
  centersSection: { gap: spacing.sm, borderLeftWidth: 3, borderLeftColor: colors.primary, paddingLeft: spacing.md, marginBottom: spacing.sm },
  centersHeading: { color: colors.text, fontFamily: fonts.serif, fontSize: font.h3, fontWeight: '700' },
  centersSub: { color: colors.textFaint, fontSize: font.tiny, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  centerCard: { gap: 4 },
  centerName: { color: colors.text, fontFamily: fonts.serif, fontSize: font.h3, fontWeight: '600' },
  centerBadgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: 4 },
  centerBadge: { borderRadius: radius.sm, paddingVertical: 3, paddingHorizontal: spacing.sm, backgroundColor: colors.primarySoft },
  centerBadgeText: { fontSize: font.tiny, fontWeight: '800', color: colors.primaryDark },
  callListBtn: {
    backgroundColor: colors.primarySoft,
    paddingVertical: 13,
    borderRadius: radius.pill,
    alignItems: 'center',
  },
  callListBtnText: { color: colors.primaryDark, fontWeight: '800', fontSize: font.body },
  callListBtnPressed: { opacity: 0.85 },
  fellowshipDefs: { color: colors.textFaint, fontSize: font.tiny, lineHeight: 18, marginTop: spacing.sm },
  fellowshipDesc: { color: colors.textMuted, fontSize: font.tiny, lineHeight: 17, fontStyle: 'italic', marginTop: spacing.sm },
  fellowshipDescTerm: { fontStyle: 'italic', fontWeight: '800', color: colors.text },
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
  centerAffiliation: { color: colors.primaryDark, fontSize: font.small, fontWeight: '600', marginTop: 4 },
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
