#!/usr/bin/env node
/**
 * apply-verify-results.mjs — merge the tiered fellowship verification (owner directive
 * 2026-07-30) back into the runtime files.
 *
 * THE PASS IT MERGES. Sonnet agents re-checked every provider whose bio mentions a
 * fellowship's subject matter but who carried no such tag, walking sources in order and
 * stopping at the first definitive answer:
 *   1 their own bio page, re-fetched live   2 ABOG Verify Certification (the issuing body)
 *   3 the FMIGS/CBGF program roster         4 other first-party institutional pages
 *   5 Doximity (physician-maintained; last resort)
 *
 * TRUST LADDER — this pass sits BELOW a human and ABOVE the automated detectors:
 *   human-review  >  tiered-verification  >  audit-agreed / sonnet-credentials  >  regex
 * A record already ruled by a human is never touched. Verdicts from tiers 1-3 (first-party
 * or the issuing board) are applied directly; tiers 4-5 are queued for human review instead,
 * because a third-party page is weaker evidence than the badge implies.
 *
 * THE DISTINCTION THIS PRESERVES. `focused_practice_migs` is recorded but NEVER becomes a
 * MIGS fellowship tag: ABOG's Focused Practice Designation is earned by case volume, not by
 * completing a fellowship. Conflating the two is the error the whole verification exists to
 * undo, so it is stored in its own field and left undisplayed.
 *
 * EVIDENCE GATE: a `true` verdict without both a source_url and a non-trivial verbatim quote
 * is discarded and reported, never applied.
 *
 * USAGE  node providers/pipeline/apply-verify-results.mjs [--dir=verify2] [--dry-run] [--auto-tier=3]
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
// --dir selects the verification round (verify = the 2026-07-30 fellowship pass,
// verify2 = the 2026-07-31 pass over everyone NOT in final.json).
const DIR_ARG = (process.argv.find((a) => a.startsWith('--dir=')) || '--dir=verify').split('=')[1];
const DIR = resolve(ROOT, 'providers/temp', DIR_ARG);
const FILES = ['final', 'to-review', 'urls', 'error-urls', 'no-url', 'currently-fellows']
  .map((n) => ({ name: n, path: resolve(ROOT, `providers/runtime/providers.${n}.json`) }));
const DRY = process.argv.includes('--dry-run');
const AUTO_TIER = Number((process.argv.find((a) => a.startsWith('--auto-tier=')) || '--auto-tier=3').split('=')[1]);
const SURFACED = new Set(['MIGS', 'FPMRS', 'REI', 'PAG']);

function loadVerdicts() {
  if (!existsSync(DIR)) return [];
  const out = [];
  for (const f of readdirSync(DIR).filter((x) => /^out-\d+\.json$/.test(x)).sort()) {
    const arr = JSON.parse(readFileSync(resolve(DIR, f), 'utf8'));
    for (const v of Array.isArray(arr) ? arr : []) out.push({ ...v, _batch: f });
  }
  return out;
}

/** A verdict is usable only with a real source and a real quote. */
const bestQuote = (v) => [v.quote, v.endo_quote].map((q) => String(q || '').trim())
  .sort((a, b) => b.length - a.length)[0] || '';
const grounded = (v) => !!(v.source_url && /^https?:\/\//.test(v.source_url)
  && bestQuote(v).length >= 25);

/**
 * The quote must actually say "fellowship" (or name a board certification) for a narrative
 * page to badge someone. A training-history line like "Saint Elizabeth Medical Center —
 * Gynecologic Surgery (Minimally Invasive)" is suggestive but does not state a completed
 * fellowship, and that is exactly the inference that produced the bad tags we are undoing.
 * Tiers 2 and 3 are exempt: ABOG and a program's own fellow roster are structurally
 * authoritative — appearing on them IS the credential, whatever words the page uses.
 */
const STRUCTURAL_TIER = new Set([2, 3]);
const saysFellowship = (q) => /fellow(ship)?\b|board[- ]certif|diplomate|subspecialt|american board|\bABOG\b|\bABU\b/i
  .test(String(q || ''));
const quoteSupportsClaim = (v, tier) => STRUCTURAL_TIER.has(tier) || saysFellowship(v.quote);

function main() {
  const verdicts = loadVerdicts();
  if (!verdicts.length) { console.error('[apply-verify] no out-*.json under providers/temp/verify — nothing to merge.'); process.exit(1); }
  const byNpi = new Map();
  for (const v of verdicts) if (!byNpi.has(String(v.npi))) byNpi.set(String(v.npi), v);
  console.log(`[apply-verify] ${verdicts.length} verdicts across batches · ${byNpi.size} unique NPIs · auto-apply tiers <= ${AUTO_TIER}`);

  const docs = FILES.map((f) => ({ ...f, doc: existsSync(f.path) ? JSON.parse(readFileSync(f.path, 'utf8')) : null }))
    .filter((f) => f.doc);

  const st = { applied: 0, queued: 0, weakQuote: 0, contradicted: 0, humanSkipped: 0, ungrounded: 0, endoAdded: 0,
               noChange: 0, notFound: 0, added: {}, fpdRecorded: 0 };
  const seen = new Set();
  const bump = (k) => { st.added[k] = (st.added[k] || 0) + 1; };

  for (const { doc } of docs) {
    for (const p of doc.providers || []) {
      const v = byNpi.get(String(p.npi));
      if (!v) continue;
      seen.add(String(p.npi));

      // A human ruling outranks this pass entirely.
      if (p.review_ruled_by === 'human') { st.humanSkipped++; continue; }

      const wanted = new Set(p.fellowships || []);
      const before = JSON.stringify([...wanted].sort());
      const claims = [];
      if (v.migs_fellowship === true) claims.push('MIGS');
      if (v.fpmrs === true) claims.push('FPMRS');
      for (const f of v.other_fellowships || []) if (SURFACED.has(String(f).toUpperCase())) claims.push(String(f).toUpperCase());

      // ABOG Focused Practice in MIGS is a real credential but NOT a fellowship — record
      // it on its own field so it can never be mistaken for one.
      if (v.focused_practice_migs === true) { p.abog_focused_practice_migs = true; st.fpdRecorded++; }

      // ENDOMETRIOSIS. Only ever ADDS a confirmation — never clears an existing flag, which
      // carries its own provenance. This is what makes a non-MIGS provider displayable, so
      // it must come from a FIRST-PARTY source: Doximity and US News (tiers 5-6) publish
      // training, not conditions treated, and an endo claim sourced from them would be an
      // aggregator asserting clinical scope. Tier must be within the auto-apply band.
      const endoTier = Number(v.resolved_at_tier) || 99;
      if (v.treats_endometriosis === true && endoTier <= AUTO_TIER
          && v.endo_quote && String(v.endo_quote).trim().length >= 12
          && v.source_url && !p.endometriosis_focus && !p.performs_endometriosis_excision
          && !p.endometriosis_center_of_excellence && !p.verified) {
        p.endometriosis_focus = true;
        p.endo_quote = String(v.endo_quote).trim();
        p.endo_source = v.source_url;
        p.endo_method = 'tiered-verification';
        p.endo_confirmed_at = '2026-07-31';
        st.endoAdded++;
      }

      // CONTRADICTION: the provider carries a tag this pass affirmatively disproved (e.g.
      // tagged MIGS, but their own bio shows the fellowship was FPMRS). Never strip a badge
      // automatically — removing one is as consequential as adding one — so queue it.
      const tier = Number(v.resolved_at_tier) || 99;
      const contradicted = [];
      if (wanted.has('MIGS') && v.migs_fellowship === false) contradicted.push('MIGS');
      if (wanted.has('FPMRS') && v.fpmrs === false) contradicted.push('FPMRS');
      if (contradicted.length && grounded(v)) {
        p.review_status = 'pending';
        p.review_conflict = 'verification_contradicts_tag';
        p.review_evidence = {
          ours: { fellowships: [...wanted], note: `currently tagged ${contradicted.join(' + ')}` },
          audit: { verdict: 'not supported', claims, tier, source_url: v.source_url, quote: v.quote, reasoning: v.reasoning || '' },
        };
        st.contradicted++;
        continue;
      }

      if (!claims.length) { st.noChange++; continue; }
      if (!grounded(v)) { st.ungrounded++; continue; }

      // Hold for a human when the SOURCE is weak (tier 4-5) or when the QUOTE, on a
      // narrative page, never actually states a fellowship or board certification.
      const weakSource = tier > AUTO_TIER;
      const weakQuote = !quoteSupportsClaim(v, tier);
      if (weakSource || weakQuote) {
        p.review_status = 'pending';
        p.review_conflict = weakSource ? 'verification_needs_review' : 'verification_quote_implies_only';
        p.review_evidence = {
          ours: { fellowships: [...wanted] },
          audit: {
            claims, tier, source_url: v.source_url, quote: v.quote, reasoning: v.reasoning || '',
            held_because: weakSource ? `resolved at tier ${tier} (beyond auto-apply ${AUTO_TIER})`
                                     : 'quote does not state a completed fellowship or board certification',
          },
        };
        weakSource ? st.queued++ : st.weakQuote++;
        continue;
      }

      for (const c of claims) if (!wanted.has(c)) bump(c);
      for (const c of claims) wanted.add(c);
      const after = [...wanted].filter((f) => SURFACED.has(f)).sort();
      if (JSON.stringify(after) === before) { st.noChange++; continue; }
      p.fellowships = after;
      p.fellowship_source = 'tiered-verification';
      p.fellowship_evidence = v.quote;
      p.fellowship_source_url = v.source_url;
      p.fellowship_verified_tier = tier;
      st.applied++;
    }
  }
  st.notFound = [...byNpi.keys()].filter((n) => !seen.has(n)).length;

  console.log(`[apply-verify] applied ${st.applied} · queued: weak source ${st.queued}, quote-implies-only ${st.weakQuote}, contradicts existing tag ${st.contradicted} · skipped (human-ruled) ${st.humanSkipped}`);
  console.log(`[apply-verify] no new tag ${st.noChange} · dropped for missing quote/URL ${st.ungrounded} · NPI not found ${st.notFound}`);
  console.log(`[apply-verify] badges added: ${Object.entries(st.added).map(([k, n]) => `${k} +${n}`).join(' · ') || 'none'}`);
  console.log(`[apply-verify] endometriosis confirmations added: ${st.endoAdded}`);
  console.log(`[apply-verify] ABOG Focused-Practice-MIGS recorded (not a fellowship, not displayed): ${st.fpdRecorded}`);

  const byTier = {};
  for (const v of byNpi.values()) { const t = v.resolved_at_tier == null ? 'unresolved' : `tier ${v.resolved_at_tier}`; byTier[t] = (byTier[t] || 0) + 1; }
  console.log(`[apply-verify] resolution by tier: ${Object.entries(byTier).sort().map(([k, n]) => `${k}=${n}`).join(' · ')}`);

  if (DRY) { console.log('[apply-verify] DRY RUN — no files written.'); return; }
  for (const { path, doc } of docs) writeFileSync(path, JSON.stringify(doc, null, 2) + '\n');
  console.log('[apply-verify] wrote runtime files. Now run build-final.mjs, then data-integrity.mjs.');
}
main();
