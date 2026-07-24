import React, { useEffect, useMemo, useState } from 'react';
import {
  Text,
  View,
  ScrollView,
  StyleSheet,
  Pressable,
  Linking,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Card } from '../src/components/ui';
import { colors, spacing, radius, font } from '../src/theme';
import { searchSurgeons, stateName, providerBadges, displaySpecialty, PROVIDERS_UPDATED_AT } from '../providers/runtime/surgeons';
const bioLink = (s) => (s.bio_link_dead ? '' : (s.endo_source || s.bio_url || s.website) || '');

const openUrl = (url) => Linking.openURL(url).catch(() => {});
const telHref = (phone) => `tel:${(phone || '').replace(/[^0-9]/g, '')}`;
// The provider's actual signal (fellowship + endometriosis flags) on one line.
const signalLabels = (s) => providerBadges(s).map((b) => b.label).join(' · ') || 'Endometriosis specialist';

// Build a clean printable HTML document for native PDF export (expo-print).
function buildHtml(providers, subtitle) {
  const rows = providers
    .map(
      (s, i) => `
      <div class="card">
        <div class="row"><span class="num">${i + 1}.</span>
          <span class="name">${s.name}</span>
          <span class="called">called ☐</span></div>
        <div class="badge">${signalLabels(s)}</div>
        <div class="line">${displaySpecialty(s)}${s.practice ? ' · ' + s.practice : ''}</div>
        <div class="line">${[s.city, s.state].filter(Boolean).join(', ')} ${s.zip}</div>
        ${s.phone ? `<div class="phone">${s.phone}</div>` : ''}
        ${bioLink(s) ? `<div class="line">${bioLink(s).replace(/^https?:\/\//, '')}</div>` : ''}
        <div class="notes">Notes: ________________________________________________</div>
      </div>`
    )
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"/>
    <style>
      body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#241B22;padding:24px;}
      h1{font-size:20px;margin:0 0 4px;}
      .sub{color:#6C5E68;font-size:12px;margin-bottom:12px;}
      .disc{background:#FFF8E6;border:1px solid #F0D48A;color:#7A5A10;padding:10px;border-radius:8px;font-size:11px;margin-bottom:16px;}
      .card{border:1px solid #E7DCE6;border-radius:10px;padding:12px;margin-bottom:10px;}
      .row{display:flex;align-items:baseline;gap:6px;}
      .num{font-weight:800;} .name{font-weight:800;font-size:15px;flex:1;}
      .called{color:#6C5E68;font-size:11px;}
      .badge{color:#2E7D5B;font-size:11px;font-weight:700;margin:2px 0;}
      .line{font-size:12px;color:#4a3f47;}
      .phone{font-size:16px;font-weight:800;margin:4px 0;}
      .notes{color:#9A8C96;font-size:11px;margin-top:6px;}
    </style></head><body>
    <h1>Endometriosis specialists to call</h1>
    <div class="sub">${subtitle} · list generated ${PROVIDERS_UPDATED_AT}</div>
    <div class="disc">This is not a diagnosis and not a referral or endorsement. Confirm each
      provider's credentials, that they treat endometriosis, and insurance participation before
      booking. Only a licensed medical provider can diagnose endometriosis.</div>
    ${rows}
  </body></html>`;
}

export default function CallList() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { zip = '', state = '', fellowship = '' } = useLocalSearchParams();
  const [busy, setBusy] = useState(false);

  const search = useMemo(
    () => searchSurgeons({ zip: String(zip), state: String(state) }),
    [zip, state]
  );
  const providers = useMemo(
    () => (fellowship ? search.results.filter((s) => (s.fellowships || []).includes(String(fellowship))) : search.results),
    [search.results, fellowship]
  );

  // Web: inject print CSS once so only the sheet prints (hide app chrome + controls).
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    if (document.getElementById('call-list-print-css')) return;
    const style = document.createElement('style');
    style.id = 'call-list-print-css';
    style.textContent =
      '@media print{[data-noprint]{display:none !important}header{display:none !important}body{background:#fff !important}}';
    document.head.appendChild(style);
  }, []);

  const subtitle =
    (search.stateUsed ? `${stateName(search.stateUsed)}` : 'Your area') +
    (fellowship ? ` · ${fellowship}` : '');

  const onPrint = async () => {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.print) window.print();
      return;
    }
    // Native: generate a PDF and open the share sheet.
    try {
      setBusy(true);
      const Print = await import('expo-print');
      const { uri } = await Print.printToFileAsync({ html: buildHtml(providers, subtitle) });
      try {
        const Sharing = await import('expo-sharing');
        if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri);
      } catch {
        /* sharing unavailable — file still created */
      }
    } catch {
      // expo-print not available in this build
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
    >
      {/* Controls (hidden when printing on web via print CSS below) */}
      <View dataSet={{ noprint: true }} style={styles.controls}>
        <Pressable
          onPress={onPrint}
          disabled={busy || providers.length === 0}
          style={({ pressed }) => [
            styles.printBtn,
            (busy || providers.length === 0) && styles.printBtnDisabled,
            pressed && styles.printBtnPressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={Platform.OS === 'web' ? 'Print or save this call list as PDF' : 'Save this call list as a PDF'}
        >
          <Text style={styles.printBtnText}>
            {Platform.OS === 'web' ? 'Print / Save as PDF' : 'Save as PDF'}
          </Text>
        </Pressable>
        <Pressable onPress={() => router.back()} style={styles.backBtn} accessibilityRole="button">
          <Text style={styles.backBtnText}>‹ Back to search</Text>
        </Pressable>
      </View>

      {/* The printable sheet */}
      <View style={styles.sheet}>
        <Text style={styles.h1} accessibilityRole="header">Endometriosis specialists to call</Text>
        <Text style={styles.sub}>
          {subtitle} · {providers.length} provider{providers.length === 1 ? '' : 's'} · list generated {PROVIDERS_UPDATED_AT}
        </Text>

        <View style={styles.disc}>
          <Text style={styles.discText}>
            This is not a diagnosis and not a referral or endorsement. Confirm each provider’s
            credentials, that they treat endometriosis, and insurance participation before booking.
            Only a licensed medical provider can diagnose endometriosis.
          </Text>
        </View>

        {providers.length === 0 ? (
          <Text style={styles.empty}>No providers to list. Go back and adjust your search.</Text>
        ) : (
          providers.map((s, i) => (
            <Card key={s.id} style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.num}>{i + 1}.</Text>
                <Text style={styles.name}>{s.name}</Text>
                <Text style={styles.called}>called ☐</Text>
              </View>
              <Text style={styles.badgeV}>{signalLabels(s)}</Text>
              <Text style={styles.line}>
                {displaySpecialty(s)}{s.practice ? ` · ${s.practice}` : ''}
              </Text>
              <Text style={styles.line}>
                {[s.city, s.state].filter(Boolean).join(', ')} {s.zip}
              </Text>
              {s.phone ? (
                <Pressable
                  onPress={() => openUrl(telHref(s.phone))}
                  accessibilityRole="button"
                  accessibilityLabel={`Call ${s.name} at ${s.phone}`}
                >
                  <Text style={styles.phone}>{s.phone}</Text>
                </Pressable>
              ) : (
                <Text style={styles.noPhone}>No phone on file — see bio</Text>
              )}
              {bioLink(s) ? (
                <Pressable onPress={() => openUrl(bioLink(s))} accessibilityRole="button" accessibilityLabel={`Bio page for ${s.name}`}>
                  <Text style={styles.web}>{bioLink(s).replace(/^https?:\/\//, '')}</Text>
                </Pressable>
              ) : null}
              <Text style={styles.notes}>Notes: ________________________________</Text>
            </Card>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, gap: spacing.lg, maxWidth: 700, width: '100%', alignSelf: 'center' },
  controls: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexWrap: 'wrap' },
  printBtn: { backgroundColor: colors.primary, paddingVertical: 13, paddingHorizontal: spacing.xl, borderRadius: radius.pill },
  printBtnDisabled: { opacity: 0.45 },
  printBtnPressed: { backgroundColor: colors.primaryDark },
  printBtnText: { color: colors.white, fontWeight: '800', fontSize: font.body },
  backBtn: { paddingVertical: 13, paddingHorizontal: spacing.md },
  backBtnText: { color: colors.primary, fontWeight: '700', fontSize: font.small },
  sheet: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: colors.border, gap: spacing.sm },
  h1: { color: colors.text, fontSize: font.h2, fontWeight: '800' },
  sub: { color: colors.textMuted, fontSize: font.small, marginBottom: spacing.sm },
  disc: { backgroundColor: colors.warningBg, borderColor: colors.warningBorder, borderWidth: 1, borderRadius: radius.md, padding: spacing.md },
  discText: { color: colors.warningText, fontSize: font.tiny, lineHeight: 17 },
  empty: { color: colors.textMuted, fontSize: font.small, marginTop: spacing.md },
  card: { gap: 3, marginTop: spacing.sm },
  cardHead: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs },
  num: { color: colors.text, fontWeight: '800', fontSize: font.body },
  name: { color: colors.text, fontWeight: '800', fontSize: font.body, flex: 1 },
  called: { color: colors.textMuted, fontSize: font.tiny },
  badgeV: { color: colors.riskLow, fontSize: font.tiny, fontWeight: '800', marginTop: 2 },
  badgeU: { color: colors.warningText, fontSize: font.tiny, fontWeight: '700', marginTop: 2 },
  line: { color: colors.textMuted, fontSize: font.small, lineHeight: 19 },
  phone: { color: colors.primaryDark, fontSize: font.h3, fontWeight: '800', marginVertical: 3 },
  noPhone: { color: colors.textFaint, fontSize: font.small, fontStyle: 'italic' },
  web: { color: colors.primary, fontSize: font.small, fontWeight: '700' },
  notes: { color: colors.textFaint, fontSize: font.tiny, marginTop: 4 },
});
