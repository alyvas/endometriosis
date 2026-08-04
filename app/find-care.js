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
import { colors, spacing, radius, font, fonts, shadow } from '../src/theme';
import {
  searchSurgeons,
  searchCenters,
  US_STATES,
  stateName,
  providerBadges,
  SURFACED_FELLOWSHIPS,
  CENTERS_ACCREDITATION,
  CENTERS_SOURCE,
  statesWithoutProviders,
} from '../providers/runtime/surgeons';

// Fellowship display: short chip label (full name) + an italic descriptor of what it means.
const FELLOWSHIP_LABEL = {
  MIGS: 'Minimally Invasive Gynecologic Surgery (MIGS)',
  FPMRS: 'Female Pelvic Medicine & Reconstructive Surgery (FPMRS)',
  REI: 'Reproductive Endocrinology & Infertility (REI)',
  PAG: 'Pediatric & Adolescent Gynecology',
};
const FELLOWSHIP_DESC = {
  MIGS: 'Advanced laparoscopic/robotic fellowship training, including endometriosis excision. This is the key endometriosis-surgery credential.',
  FPMRS: 'Urogynecology fellowship for pelvic-floor disorders. Not itself an endometriosis credential; some MIGS surgeons are also dual-trained in it.',
  REI: 'Fertility fellowship. Not itself an endometriosis credential, but REI surgeons often treat endometriosis where it affects fertility.',
  PAG: 'Fellowship in gynecologic care for children and teenagers. Relevant if symptoms began in adolescence.',
};

// States where no provider cleared verification. Computed from the data, never hardcoded,
// so the sentence in the intro cannot drift as coverage grows. Naming them is the honest
// move: an empty result in Wyoming is a gap in OUR verification, not evidence that no
// endometriosis surgeon practises there.
const UNVERIFIED_STATES = statesWithoutProviders();

// SRC's own listing of providers accredited in ENDOMETRIOSIS care. Note this is a DIFFERENT,
// narrower accreditation than the COEMIG (minimally invasive gynecology) one that the 55
// centres in centers.json hold — see the note in CLAUDE.md.
const SRC_ENDO_URL = 'https://www.surgicalreview.org/find-a-provider/';

const openUrl = (url) => Linking.openURL(url).catch(() => {});
const telHref = (phone) => `tel:${(phone || '').replace(/[^0-9]/g, '')}`;
const badgeStyle = (kind) =>
  kind === 'fellow' ? styles.badgeFellow : kind === 'verified' ? styles.badgeVerified : styles.badgeEndo;
const badgeTextStyle = (kind) =>
  kind === 'fellow' ? styles.badgeFellowText : kind === 'verified' ? styles.badgeVerifiedText : styles.badgeEndoText;

// Write-in state field: type any part of a state name and pick from live matches.
// Selecting a state is what commits the value (onChange(code)); clearing the box clears it.
function StateAutocomplete({ value, onChange, onSubmit }) {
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
        placeholder="e.g. Texas"
        placeholderTextColor={colors.textFaint}
        style={styles.input}
        accessibilityLabel="State. Type to search"
        autoCapitalize="words"
        autoCorrect={false}
        returnKeyType="search"
        onSubmitEditing={() => {
          // Enter with exactly one match picks it, then searches — otherwise the user has
          // to reach for the mouse mid-keyboard-flow.
          if (!value && matches.length === 1) {
            const pick = matches[0];
            onChange(pick.code); setQuery(pick.name); setFocused(false);
            onSubmit && onSubmit({ state: pick.code, zip: '' });
            return;
          }
          onSubmit && onSubmit();
        }}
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
  // The COMMITTED search (owner directive 2026-07-30 — the Search button is back).
  // Typing no longer searches; results only change when you press Search or hit Enter.
  // Keeping this separate from the raw inputs is what makes the button meaningful —
  // otherwise it would be decoration over a list that had already updated.
  const [query, setQuery] = useState({ zip: '', state: '' });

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
  const searched = !!(query.zip || query.state);

  // `override` lets a caller commit a value it just set in the same tick — React state
  // updates are async, so a plain runSearch() right after setState would read the OLD
  // state and search for nothing.
  const runSearch = (override = {}) => {
    const s = override.state !== undefined ? override.state : state;
    const z = override.zip !== undefined ? override.zip : (zipEntered ? zip : '');
    if (!z && !s) return;
    setFellowship('');           // a new search starts from an unfiltered list
    setQuery({ zip: z, state: s });
  };

  const search = useMemo(
    () => searchSurgeons({ zip: query.zip, state: query.state }),
    [query]
  );

  // Results for the COMMITTED query; narrow by fellowship if one is picked.
  const results = useMemo(
    () => (fellowship ? search.results.filter((s) => (s.fellowships || []).includes(fellowship)) : search.results),
    [search.results, fellowship]
  );
  // Fellowships offered as filters — MIGS, FPMRS, REI and PAG, each shown only when a
  // result carries it. Full names + an italic descriptor render alongside the chips.
  const fellowshipsAvailable = useMemo(
    () => SURFACED_FELLOWSHIPS.filter((f) => search.results.some((s) => (s.fellowships || []).includes(f))),
    [search.results]
  );
  // Accredited Centers of Excellence in the searched area — shown as their own
  // pinned section above the individual specialists.
  const centers = useMemo(
    () => searchCenters({ zip: query.zip, state: query.state }),
    [query]
  );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { maxWidth: wide ? 1040 : 640, paddingBottom: insets.bottom + spacing.xxl }]}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.kicker}>FIND CARE</Text>
      <Text style={styles.title}>Search for a provider near you</Text>

      {/* Where the "Center of Excellence" designation comes from, stated up front so a patient
          can check the accrediting body rather than take the badge on faith. */}
      <Pressable onPress={() => openUrl(SRC_ENDO_URL)} accessibilityRole="link">
        <Text style={styles.srcNote}>
          Centers of Excellence on this page are accredited by the{' '}
          <Text style={styles.srcNoteLink}>Surgical Review Corporation (SRC)</Text>.
        </Text>
      </Pressable>

      <Text style={styles.intro}>
        Find endometriosis specialists. Search by <Text style={styles.bold}>zip code</Text> or by{' '}
        <Text style={styles.bold}>state</Text>, then press <Text style={styles.bold}>Search</Text>.
        {UNVERIFIED_STATES.length ? (
          <Text>
            {' '}Unfortunately, we were not able to verify endometriosis providers in these
            states: <Text style={styles.bold}>{UNVERIFIED_STATES.map((x) => x.name).join(', ')}</Text>.
          </Text>
        ) : null}
      </Text>

      <Card style={styles.searchCard}>
        {/* ZIP and state on one line — they take up less room and read as one control. */}
        <View style={styles.filterRow}>
          <View style={styles.filterZip}>
            <SectionLabel>ZIP code</SectionLabel>
            <TextInput
              value={zip}
              onChangeText={onZipChange}
              placeholder="e.g. 78540"
              placeholderTextColor={colors.textFaint}
              keyboardType="number-pad"
              inputMode="numeric"
              maxLength={5}
              style={styles.input}
              accessibilityLabel="ZIP code"
              returnKeyType="search"
              onSubmitEditing={() => runSearch()}
            />
          </View>
          <Text style={styles.orInline}>or</Text>
          <View style={styles.filterState}>
            <SectionLabel>State</SectionLabel>
            <StateAutocomplete value={state} onChange={onStateChange} onSubmit={runSearch} />
          </View>
        </View>

        <Pressable
          onPress={() => runSearch()}
          disabled={!canSearch}
          style={[styles.searchBtn, !canSearch && styles.searchBtnDisabled]}
          accessibilityRole="button"
          accessibilityLabel="Search for specialists"
        >
          <Text style={[styles.searchBtnText, !canSearch && styles.searchBtnTextDisabled]}>Search</Text>
        </Pressable>

        {searched && view === 'providers' && fellowshipsAvailable.length ? (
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
                <Text style={styles.fellowshipDescTerm}>{f}</Text>{'  '}{FELLOWSHIP_DESC[f]}
              </Text>
            ))}
          </View>
        ) : null}

        {!canSearch && (zip.length > 0 || state) ? (
          <Text style={styles.hint}>Enter a 5-digit zip code or choose a state.</Text>
        ) : null}
      </Card>

      {searched ? (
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
                  {CENTERS_ACCREDITATION}-accredited{search.stateUsed ? ` in ${stateName(search.stateUsed)}` : ''} · {centers.length} center{centers.length === 1 ? '' : 's'}
                </Text>
                {/* Where this registry comes from. Patients (and we) should be able to check
                    the accrediting body's own list rather than take ours on faith. */}
                <Text style={styles.centersSource}>
                  Accredited by AAGL and the Surgical Review Corporation as Centers of
                  Excellence in Minimally Invasive Gynecology (COEMIG).{' '}
                  {CENTERS_SOURCE ? (
                    <Text style={styles.centersSourceLink} onPress={() => openUrl(CENTERS_SOURCE)}>
                      See the official directory
                    </Text>
                  ) : null}
                </Text>
                <View style={[styles.cardGrid, wide && styles.cardGridWide]}>
                {centers.map((c) => (
                <Card key={c.id} style={[styles.centerCard, wide && styles.cardHalf]}>
                  <Text style={styles.centerName}>{c.name}</Text>
                  <View style={styles.centerBadgeRow}>
                    {/* Name the ACTUAL designation. Most of these hold COEMIG — minimally
                        invasive gynecology, NOT endometriosis — and a bare "Accredited Center
                        of Excellence" on an endometriosis page reads as an endometriosis
                        credential they do not have. The 8 that DO hold one are badged with it
                        explicitly, and it leads. */}
                    {c.endo_accreditation ? (
                      <View style={[styles.centerBadge, styles.centerBadgeEndo]}>
                        <Text style={[styles.centerBadgeText, styles.centerBadgeEndoText]}>
                          SRC {c.endo_accreditation.replace(/^Center of Excellence in /, '')}
                        </Text>
                      </View>
                    ) : null}
                    <View style={styles.centerBadge}>
                      <Text style={styles.centerBadgeText}>
                        {c.endo_accreditation ? 'Also minimally invasive gynecology (COEMIG)' : 'Accredited in minimally invasive gynecology (COEMIG)'}
                      </Text>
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
                    {/* "Visit center" is shown ONLY when the link actually reaches
                        endometriosis-relevant content (website_tier 1-3). For tier 4 the
                        organisation has nothing about endometriosis anywhere on its domain,
                        and dropping a patient on a hospital homepage is worse than offering
                        no button at all — they still have the phone number. */}
                    {c.website && c.website_tier !== 4 ? (
                      <Pressable onPress={() => openUrl(c.website)} style={styles.actionBtnAlt} accessibilityRole="button" accessibilityLabel={`Open the endometriosis page for ${c.name}`}>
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
                  ? `No confirmed endometriosis specialists are listed in ${stateName(search.stateUsed)} yet. This directory is still growing. Try a neighboring state, ask your primary care provider for a referral, or ask any specialist about telehealth.`
                  : 'No specialists matched. Try a different zip code or search by state.'}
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

                  {/* `practice` is NOT rendered — see the note in surgeons.js. It is NPPES
                      organization_name or a page-title heuristic, and the values are unusable
                      on a patient-facing card ("My Doctor Online", "Obstetrics & Gynecology",
                      "Deer Park, NY", truncated page titles). Owner directive 2026-08-01. */}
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

      {/* No disclaimer here (owner directive 2026-08-01) — it belongs at the screening
          entry point, not on every screen. */}
      <Text style={styles.dataNote}>
        Always confirm a provider’s credentials and insurance participation directly with their
        office before booking.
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
  kicker: { color: colors.primary, fontSize: font.tiny, fontWeight: '800', letterSpacing: 1.2 },
  title: {
    color: colors.text,
    fontFamily: fonts.serif,
    fontSize: font.h1,
    fontWeight: '700',
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
  },
  srcNote: {
    color: colors.textMuted,
    fontSize: font.small,
    lineHeight: 20,
    marginBottom: spacing.sm,
  },
  srcNoteLink: { color: colors.primary, fontWeight: '700' },
  intro: { color: colors.textMuted, fontSize: font.small, lineHeight: 21 },
  bold: { fontWeight: '800', color: colors.text },
  searchCard: { gap: spacing.xs, zIndex: 10 },
  // ZIP + state on one line.
  // zIndex here (not just on autoWrap) so the state dropdown paints OVER the Search
  // button below it — the button is a later sibling, so without a stacking context on
  // this row it wins on paint order and swallows the match list.
  filterRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, zIndex: 30 },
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
  // maxWidth caps the growth: without it, `flexGrow: 1` lets a lone trailing card (odd
  // result count) stretch across the full row, so the last provider rendered twice as
  // wide as everyone else.
  cardHalf: { flexBasis: '48%', flexGrow: 1, maxWidth: '48%', minWidth: 300 },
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
  hint: { color: colors.textFaint, fontSize: font.tiny, marginTop: spacing.sm, textAlign: 'center' },
  searchBtn: {
    zIndex: 1,                 // must paint BELOW filterRow's state dropdown
    marginTop: spacing.lg,
    backgroundColor: colors.primary,
    paddingVertical: 14,
    borderRadius: radius.sm,
    alignItems: 'center',
  },
  searchBtnDisabled: { backgroundColor: colors.primarySoft },
  searchBtnText: { color: '#FFFFFF', fontSize: font.body, fontWeight: '800', letterSpacing: 0.2 },
  searchBtnTextDisabled: { color: colors.textFaint },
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
  centersSource: {
    color: colors.textMuted,
    fontSize: font.tiny,
    lineHeight: 17,
    marginTop: 2,
    marginBottom: spacing.xs,
  },
  centersSourceLink: { color: colors.primary, fontWeight: '700' },
  centersSub: { color: colors.textFaint, fontSize: font.tiny, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  centerCard: { gap: 4 },
  centerName: { color: colors.text, fontFamily: fonts.serif, fontSize: font.h3, fontWeight: '600' },
  centerBadgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: 4 },
  centerBadgeEndo: { backgroundColor: colors.primary },
  centerBadgeEndoText: { color: '#FFFFFF' },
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
