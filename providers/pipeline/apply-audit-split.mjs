#!/usr/bin/env node
/**
 * apply-audit-split.mjs — split providers.final.json into AGREED (displayed) and
 * DISPUTED (to-review) using the independent ChatGPT bio audit as a second opinion
 * (owner directive 2026-07-27).
 *
 * WHY. Our Sonnet credentials pass and an independent ChatGPT audit of the same 420
 * displayed providers disagree about ~30% of them, in BOTH directions — we tag MIGS
 * where the page only proves AAGL membership; the audit misses a fellowship stated in
 * plain prose. Neither source is reliably better, so the honest display rule is the
 * INTERSECTION: show only what two independent reads agree on, and queue the rest for
 * a human ruling instead of silently picking a winner.
 *
 * THE RULE.
 *   displayed  ⇔ the audit KEPT the provider AND both sources agree on the MIGS verdict.
 *   to-review  ⇔ anything else (audit dropped them, or the MIGS verdicts conflict).
 *   Badges on a displayed provider are the INTERSECTION of both sources' fellowships,
 *   so no contested badge is ever rendered. (Dropping FPMRS can never break final.json
 *   eligibility — only MIGS or an endo flag confers it.)
 *
 * THE FIFTH FILE. providers.to-review.json is a real partition, not a duplicate: its
 * records are MIGS/endo-flagged with working URLs, so parking them in urls.json would
 * trip data-integrity's "nobody displayable is stranded in urls" check, and build-final
 * would re-promote them on the next run. They carry review_status:'pending', which
 * build-final.mjs treats as a hard block on promotion. Adjudicate by setting
 * review_status to 'kept' or 'dropped' and re-running build-final.mjs.
 *
 * IDEMPOTENT: reads final ∪ to-review, recomputes the split from the audit files, and
 * rewrites both. Re-running never double-applies.
 *
 * USAGE  node providers/pipeline/apply-audit-split.mjs [--dry-run]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const F = {
  final: resolve(ROOT, 'providers/runtime/providers.final.json'),
  review: resolve(ROOT, 'providers/runtime/providers.to-review.json'),
  corrected: resolve(ROOT, 'providers/pipeline/data/audit/audit-2026-07-24.corrected.json'),
  excluded: resolve(ROOT, 'providers/pipeline/data/audit/audit-2026-07-24.excluded.json'),
};
const DRY = process.argv.includes('--dry-run');
const rd = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);
const wr = (p, providers, extra = {}) =>
  writeFileSync(p, JSON.stringify({ generatedAt: '2026-07-27', ...extra, providers }, null, 2) + '\n');

// The audit's fellowship enum → the fellowships this app surfaces.
const AUDIT_FELLOWSHIP = {
  MIGS_CBGF: 'MIGS',
  UROGYNECOLOGY_RECONSTRUCTIVE_PELVIC_SURGERY: 'FPMRS',
  REPRODUCTIVE_ENDOCRINOLOGY_INFERTILITY: 'REI',
  PEDIATRIC_ADOLESCENT_GYNECOLOGY: 'PAG',
};
const SURFACED = new Set(['MIGS', 'FPMRS', 'REI', 'PAG']);
// The audit only ever adjudicated MIGS and FPMRS. Intersecting REI/PAG against it would
// delete them on every run, since the audit has no opinion to agree with.
const ADJUDICATED = new Set(['MIGS', 'FPMRS']);
const auditFellowships = (p) =>
  new Set((p.fellowships || []).map((f) => AUDIT_FELLOWSHIP[f]).filter(Boolean));
const ourFellowships = (p) =>
  new Set((p.fellowships || []).filter((f) => SURFACED.has(String(f).toUpperCase())).map((f) => String(f).toUpperCase()));

function main() {
  const corrected = rd(F.corrected);
  const excluded = rd(F.excluded);
  if (!corrected || !excluded) {
    console.error('[audit-split] missing audit files under providers/pipeline/data/audit/ — aborting.');
    process.exit(1);
  }
  const keptByNpi = new Map(corrected.providers.map((p) => [String(p.npi), p]));
  const dropByNpi = new Map(excluded.providers.map((p) => [String(p.npi), p]));

  // Union of final ∪ to-review so re-running recomputes from scratch.
  const pool = [...(rd(F.final)?.providers || []), ...(rd(F.review)?.providers || [])];
  const byNpi = new Map();
  for (const p of pool) if (!byNpi.has(String(p.npi))) byNpi.set(String(p.npi), p);

  const out = { display: [], review: [] };
  const stats = { agreed: 0, badgeTrimmed: 0, fellowshipConflict: 0, auditExcluded: 0, notAudited: 0 };

  // Review conflicts THIS pass owns. Any other conflict (e.g. 'credential_unverified'
  // from backfill-credentials.mjs) was raised by a different pass and must survive —
  // stripping it would silently re-display a record another check pulled out.
  const OWNED = new Set(['audit_excluded', 'we_say_migs_audit_says_no', 'audit_says_migs_we_missed']);

  for (const [npi, raw] of byNpi) {
    // A HUMAN ruling outranks both machine reads and is never revisited. Without this,
    // re-running the audit gate would strip review_status and re-queue every provider the
    // reviewer just approved or rejected — silently undoing the whole review.
    if (raw.review_ruled_by === 'human') {
      stats.humanRuled = (stats.humanRuled || 0) + 1;
      (raw.review_status === 'kept' ? out.display : out.review).push(raw);
      continue;
    }
    if (raw.review_status === 'pending' && !OWNED.has(raw.review_conflict)) {
      stats.heldByOtherPass = (stats.heldByOtherPass || 0) + 1;
      out.review.push(raw);
      continue;
    }
    // Strip this pass's own prior stamping so the record round-trips cleanly.
    const { review_status, review_conflict, review_evidence, ...p } = raw;
    const audit = keptByNpi.get(npi);
    const dropped = dropByNpi.get(npi);

    if (!audit && !dropped) {
      // Outside the audit's scope (e.g. a provider added after 2026-07-24). Leave displayed;
      // this pass only adjudicates what the audit actually reviewed.
      stats.notAudited++;
      out.display.push(p);
      continue;
    }

    const ours = ourFellowships(p);
    if (dropped) {
      stats.auditExcluded++;
      out.review.push({
        ...p,
        review_status: 'pending',
        review_conflict: 'audit_excluded',
        review_evidence: {
          ours: { fellowships: [...ours], endo_quote: p.endo_quote || null, fellowship_evidence: p.fellowship_evidence || null },
          audit: {
            verdict: 'excluded',
            notes: dropped.verification?.notes || null,
            reasons: dropped.exclusion_reasons || [],
            performs_migs: dropped.performs_migs ?? null,
          },
        },
      });
      continue;
    }

    const theirs = auditFellowships(audit);
    if (ours.has('MIGS') !== theirs.has('MIGS')) {
      stats.fellowshipConflict++;
      out.review.push({
        ...p,
        review_status: 'pending',
        review_conflict: ours.has('MIGS') ? 'we_say_migs_audit_says_no' : 'audit_says_migs_we_missed',
        review_evidence: {
          ours: { fellowships: [...ours], fellowship_evidence: p.fellowship_evidence || null },
          audit: {
            fellowships: [...theirs],
            performs_migs: audit.performs_migs ?? null,
            quotes: (audit.fellowship_details || []).map((d) => d.evidence_quote).filter(Boolean),
          },
        },
      });
      continue;
    }

    // Agreed on inclusion + MIGS. Render only the badges BOTH sources support — except
    // REI/PAG, which the audit never adjudicated and so cannot corroborate.
    const agreedFellowships = [...ours].filter((f) => !ADJUDICATED.has(f) || theirs.has(f));
    if (agreedFellowships.length !== ours.size) stats.badgeTrimmed++;
    stats.agreed++;
    out.display.push({
      ...p,
      fellowships: agreedFellowships,
      fellowship_source: 'audit-agreed',
      audit_status: 'agreed',
    });
  }

  console.log(`[audit-split] displayed ${out.display.length} (agreed ${stats.agreed}, not-audited ${stats.notAudited}, contested badge trimmed ${stats.badgeTrimmed})`);
  console.log(`[audit-split] to-review ${out.review.length} (audit-excluded ${stats.auditExcluded}, MIGS conflict ${stats.fellowshipConflict}, held by another pass ${stats.heldByOtherPass || 0}, human-ruled ${stats.humanRuled || 0})`);
  const migs = out.display.filter((p) => (p.fellowships || []).includes('MIGS')).length;
  const fpmrs = out.display.filter((p) => (p.fellowships || []).includes('FPMRS')).length;
  const states = new Set(out.display.flatMap((p) => (p.states?.length ? p.states : [p.state]).filter(Boolean)));
  console.log(`[audit-split] displayed badges: MIGS ${migs} · FPMRS ${fpmrs} · ${states.size} states`);

  if (DRY) { console.log('[audit-split] DRY RUN — no files written.'); return; }
  wr(F.final, out.display);
  wr(F.review, out.review, {
    note: 'Providers whose display eligibility two independent bio reads disagree on. NEVER displayed. Adjudicate by setting review_status to "kept" or "dropped", then re-run build-final.mjs.',
    auditSource: 'providers/pipeline/data/audit/audit-2026-07-24.{corrected,excluded}.json',
  });
  console.log('[audit-split] wrote final.json + to-review.json. Run `node tests/data-integrity.mjs`.');
}
main();
