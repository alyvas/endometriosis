import React, { useEffect, useMemo, useState } from 'react';
import { Text, View, ScrollView, StyleSheet, Pressable, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Card } from '../src/components/ui';
import { colors, spacing, radius, font, fonts } from '../src/theme';
import { CITATION, getContributions, applicabilityNote } from '../src/data/chapronScore';
import { useScreening } from '../src/state/ScreeningContext';

const today = () =>
  new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

// Clean printable HTML for native PDF export (expo-print). Mirrors the on-screen
// sheet; Ink & Bloom palette so print + app read as one system.
function buildHtml({ result, factors, note, date }) {
  const rows = factors
    .map((c) => `<div class="row"><span>${c.label}</span><span class="pts">+${c.points}</span></div>`)
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"/>
    <style>
      body{font-family:"Hoefler Text",Georgia,serif;color:#1B1A15;padding:28px;max-width:640px;}
      .kick{font-family:-apple-system,"Avenir Next",sans-serif;letter-spacing:.16em;text-transform:uppercase;font-size:11px;color:#5C6B4A;font-weight:700;}
      h1{font-size:24px;margin:6px 0 2px;font-weight:600;}
      .date{font-family:-apple-system,sans-serif;color:#5E5A50;font-size:12px;margin-bottom:18px;}
      .band{border:1px solid #E4DFD2;border-radius:4px;padding:16px;margin-bottom:16px;}
      .level{display:inline-block;font-family:-apple-system,sans-serif;font-weight:700;font-size:13px;padding:3px 10px;border-radius:3px;background:#E7F0E7;color:#3F7A57;}
      .score{font-size:30px;font-weight:600;margin:10px 0 4px;}
      .head{font-size:16px;font-weight:600;margin:6px 0 4px;}
      .body{font-family:-apple-system,"Avenir Next",sans-serif;color:#5E5A50;font-size:13px;line-height:1.5;}
      h2{font-family:-apple-system,sans-serif;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#5E5A50;margin:18px 0 8px;}
      .row{display:flex;justify-content:space-between;font-family:-apple-system,sans-serif;font-size:13px;padding:5px 0;border-bottom:1px solid #F1EEE3;}
      .pts{font-weight:700;color:#3F7A57;}
      .total{display:flex;justify-content:space-between;font-family:-apple-system,sans-serif;font-weight:700;font-size:14px;padding:8px 0;border-top:2px solid #E4DFD2;margin-top:4px;}
      .note{font-family:-apple-system,sans-serif;background:#F6F0DC;border:1px solid #E1D2A2;color:#6E5A22;padding:10px 12px;border-radius:4px;font-size:12px;margin:14px 0;}
      .disc{font-family:-apple-system,sans-serif;color:#8E897C;font-size:11px;line-height:1.5;margin-top:18px;border-top:1px solid #E4DFD2;padding-top:12px;}
    </style></head><body>
    <div class="kick">Endometriosis screening result</div>
    <h1>My screening result</h1>
    <div class="date">Chapron screen · ${date}</div>
    <div class="band">
      <span class="level">${result.level.label}</span>
      <div class="score">${result.score} / ${result.maxScore}</div>
      <div class="head">${result.level.headline}</div>
      <div class="body">${result.level.body}</div>
    </div>
    <h2>What contributed to your score</h2>
    ${rows || '<div class="body">None of the scored factors were present in your answers.</div>'}
    <div class="total"><span>Total</span><span>${result.score} / ${result.maxScore}</span></div>
    ${note ? `<div class="note">${note.text}</div>` : ''}
    <div class="disc">This is a screening aid, not a diagnosis, and not a referral or endorsement.
      Only a licensed medical provider can diagnose endometriosis. Bring this to your appointment to
      help start the conversation.<br/><br/>Screening model: ${CITATION}</div>
  </body></html>`;
}

export default function ResultsPrint() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { result, answers, age } = useScreening();
  const [busy, setBusy] = useState(false);
  const date = today();

  const factors = useMemo(() => (answers ? getContributions(answers).filter((c) => c.active) : []), [answers]);
  const note = applicabilityNote(age);

  // Web: print only the sheet (hide app chrome + controls).
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    if (document.getElementById('results-print-css')) return;
    const style = document.createElement('style');
    style.id = 'results-print-css';
    style.textContent =
      '@media print{[data-noprint]{display:none !important}header{display:none !important}body{background:#fff !important}}';
    document.head.appendChild(style);
  }, []);

  if (!result) {
    return (
      <View style={styles.emptyWrap}>
        <Text style={styles.empty}>No result to print yet. Take the screening first.</Text>
        <Pressable onPress={() => router.replace('/screening')} style={styles.printBtn}>
          <Text style={styles.printBtnText}>Start the screening</Text>
        </Pressable>
      </View>
    );
  }

  const onPrint = async () => {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.print) window.print();
      return;
    }
    try {
      setBusy(true);
      const Print = await import('expo-print');
      const { uri } = await Print.printToFileAsync({ html: buildHtml({ result, factors, note, date }) });
      try {
        const Sharing = await import('expo-sharing');
        if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri);
      } catch { /* sharing unavailable — file still created */ }
    } catch { /* expo-print not in this build */ } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
    >
      <View dataSet={{ noprint: true }} style={styles.controls}>
        <Pressable
          onPress={onPrint}
          disabled={busy}
          style={({ pressed }) => [styles.printBtn, busy && styles.printBtnDisabled, pressed && styles.printBtnPressed]}
          accessibilityRole="button"
          accessibilityLabel={Platform.OS === 'web' ? 'Print or save your result as PDF' : 'Save your result as a PDF'}
        >
          <Text style={styles.printBtnText}>
            {Platform.OS === 'web' ? '🖨  Print / Save as PDF' : '📄  Save as PDF'}
          </Text>
        </Pressable>
        <Pressable onPress={() => router.back()} style={styles.backBtn} accessibilityRole="button">
          <Text style={styles.backBtnText}>‹ Back to results</Text>
        </Pressable>
      </View>

      {/* Printable sheet */}
      <View style={styles.sheet}>
        <Text style={styles.kick}>ENDOMETRIOSIS SCREENING RESULT</Text>
        <Text style={styles.h1} accessibilityRole="header">My screening result</Text>
        <Text style={styles.date}>Chapron screen · {date}</Text>

        <Card style={styles.band}>
          <View style={styles.levelPill}>
            <Text style={styles.levelPillText}>{result.level.label}</Text>
          </View>
          <Text style={styles.score}>{result.score} / {result.maxScore}</Text>
          <Text style={styles.head}>{result.level.headline}</Text>
          <Text style={styles.body}>{result.level.body}</Text>
        </Card>

        <Text style={styles.h2}>What contributed to your score</Text>
        {factors.length === 0 ? (
          <Text style={styles.body}>None of the scored factors were present in your answers.</Text>
        ) : (
          factors.map((c) => (
            <View key={c.id} style={styles.row}>
              <Text style={styles.rowLabel}>{c.label}</Text>
              <Text style={styles.pts}>+{c.points}</Text>
            </View>
          ))
        )}
        <View style={styles.total}>
          <Text style={styles.totalLabel}>Total</Text>
          <Text style={styles.totalVal}>{result.score} / {result.maxScore}</Text>
        </View>

        {note ? (
          <View style={styles.note}><Text style={styles.noteText}>{note.text}</Text></View>
        ) : null}

        <Text style={styles.disc}>
          This is a screening aid, not a diagnosis, and not a referral or endorsement. Only a licensed
          medical provider can diagnose endometriosis. Bring this to your appointment to help start the
          conversation.{'\n\n'}Screening model: {CITATION}
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, gap: spacing.lg, maxWidth: 640, width: '100%', alignSelf: 'center' },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg, padding: spacing.xl, backgroundColor: colors.bg },
  empty: { color: colors.textMuted, fontSize: font.body, textAlign: 'center' },
  controls: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexWrap: 'wrap' },
  printBtn: { backgroundColor: colors.primary, paddingVertical: 13, paddingHorizontal: spacing.xl, borderRadius: radius.pill },
  printBtnDisabled: { opacity: 0.45 },
  printBtnPressed: { backgroundColor: colors.primaryDark },
  printBtnText: { color: colors.white, fontFamily: fonts.sans, fontWeight: '800', fontSize: font.body },
  backBtn: { paddingVertical: 13, paddingHorizontal: spacing.md },
  backBtnText: { color: colors.primary, fontFamily: fonts.sans, fontWeight: '700', fontSize: font.small },
  sheet: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.xl, borderWidth: 1, borderColor: colors.border, gap: spacing.xs },
  kick: { color: colors.primary, fontFamily: fonts.sans, fontWeight: '700', fontSize: font.tiny, letterSpacing: 1.6 },
  h1: { color: colors.text, fontFamily: fonts.serif, fontSize: font.h1, fontWeight: '600', marginTop: 4, letterSpacing: -0.3 },
  date: { color: colors.textMuted, fontFamily: fonts.sans, fontSize: font.small, marginBottom: spacing.md },
  band: { gap: spacing.xs, marginTop: spacing.xs },
  levelPill: { alignSelf: 'flex-start', backgroundColor: colors.riskLowBg, paddingVertical: 5, paddingHorizontal: spacing.md, borderRadius: radius.pill },
  levelPillText: { color: colors.riskLow, fontFamily: fonts.sans, fontWeight: '800', fontSize: font.small },
  score: { color: colors.text, fontFamily: fonts.serif, fontSize: font.h1, fontWeight: '600', marginTop: spacing.sm },
  head: { color: colors.text, fontFamily: fonts.serif, fontSize: font.h3, fontWeight: '600', marginTop: 2 },
  body: { color: colors.textMuted, fontFamily: fonts.sans, fontSize: font.small, lineHeight: 21 },
  h2: { color: colors.textMuted, fontFamily: fonts.sans, fontSize: font.tiny, letterSpacing: 1, textTransform: 'uppercase', fontWeight: '700', marginTop: spacing.lg, marginBottom: spacing.xs },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: colors.surfaceAlt },
  rowLabel: { color: colors.text, fontFamily: fonts.sans, fontSize: font.small, flex: 1, paddingRight: spacing.md },
  pts: { color: colors.riskLow, fontFamily: fonts.sans, fontSize: font.small, fontWeight: '800' },
  total: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.sm, borderTopWidth: 2, borderTopColor: colors.border, marginTop: 2 },
  totalLabel: { color: colors.text, fontFamily: fonts.sans, fontSize: font.body, fontWeight: '800' },
  totalVal: { color: colors.text, fontFamily: fonts.serif, fontSize: font.body, fontWeight: '700' },
  note: { backgroundColor: colors.warningBg, borderColor: colors.warningBorder, borderWidth: 1, borderRadius: radius.md, padding: spacing.md, marginTop: spacing.md },
  noteText: { color: colors.warningText, fontFamily: fonts.sans, fontSize: font.small, lineHeight: 20 },
  disc: { color: colors.textFaint, fontFamily: fonts.sans, fontSize: font.tiny, lineHeight: 18, marginTop: spacing.lg, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
});
