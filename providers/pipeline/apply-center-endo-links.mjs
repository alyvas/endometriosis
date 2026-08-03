#!/usr/bin/env node
/**
 * apply-center-endo-links.mjs — point every Center of Excellence "Visit center" link at the
 * organization's ENDOMETRIOSIS page rather than its hospital homepage (owner directive
 * 2026-08-01).
 *
 * WHY: the finder lists these as accredited endometriosis/MIGS centres, so a patient clicking
 * through expects endometriosis care — not a hospital front page they then have to navigate.
 *
 * THE LADDER each link was chosen by (researched per organization, every URL verified to load
 * with a verbatim quote proving it covers endometriosis):
 *   tier 1  a page specifically about ENDOMETRIOSIS (centre / programme / condition page)
 *   tier 2  a minimally invasive gynecologic surgery page — normally one that also names
 *           endometriosis; see marylanning.org for the single exception and why it qualifies
 *   tier 3  a women's health / gynecology service page that names endometriosis
 *   tier 4  nothing on the domain qualifies. The stored hospital URL is left in place for
 *           provenance but the finder does NOT render a "Visit center" button for tier 4 —
 *           sending someone who clicked an endometriosis link to a hospital homepage is worse
 *           than offering no button, and they still have the phone number.
 *
 * ONE LINK PER ORGANIZATION (owner directive): where an org has several accredited locations,
 * they all share the org's single main endometriosis page. Each location KEEPS ITS OWN CARD,
 * city and phone — collapsing them would hide, say, the Bakersfield hospital from someone
 * searching Bakersfield.
 *
 * DELIBERATELY EXCLUDED page types, even where they mention endometriosis: dated blog/news
 * articles (they rot and read as marketing), PDFs, individual physician profiles, and
 * third-party directories. And a page for a DIFFERENT CITY is worse than a generic one — see
 * fmolhs and sentara below, where the only endometriosis page on the domain belonged to a
 * clinic hundreds of miles from the accredited centre, so the generic link was kept instead.
 *
 * USAGE  node providers/pipeline/apply-center-endo-links.mjs [--dry-run]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CENTERS = resolve(ROOT, 'providers/runtime/centers.json');
const DRY = process.argv.includes('--dry-run');

/**
 * host → { tier, url, why }. `url: null` means keep whatever is already stored.
 *
 * KEYS MUST COVER BOTH THE BEFORE AND AFTER HOST. This script rewrites `website`, so on a second
 * run it looks the centre up by the host it just wrote. Where the chosen page lives on a
 * different host from the registry link — uconnhealth.org replacing health.uconn.edu, three
 * Northwell campuses collapsing onto northwell.edu — BOTH hosts need an entry, or the re-run
 * silently reports the centre as UNMAPPED and stops accounting for it.
 */
const BY_HOST = {
  // ---- tier 1: a real endometriosis page ----
  'commonspirit.org': { tier: 1, url: 'https://www.commonspirit.org/conditions-treatments/endometriosis' },
  'health.uconn.edu': { tier: 1, url: 'https://www.uconnhealth.org/obstetrics-gynecology/services-specialties/endometriosis',
    why: 'health.uconn.edu now 301s to uconnhealth.org — still UConn Health’s own site, not a third party' },
  'adventhealth.com': { tier: 1, url: 'https://www.adventhealth.com/locations/practices/adventhealth-medical-group/endometriosis' },
  'tgh.org': { tier: 1, url: 'https://www.tgh.org/institutes-and-services/conditions/endometriosis' },
  'ufhealth.org': { tier: 1, url: 'https://ufhealth.org/endometriosis' },
  'baptisthealth.com': { tier: 1, url: 'https://www.baptisthealth.com/care-services/conditions-treatments/endometriosis' },
  'lahey.org': { tier: 1, url: 'https://www.lahey.org/services/gynecology/specialty-programs/endometriosis' },
  'salem.massgeneralbrigham.org': { tier: 1, url: 'https://salem.massgeneralbrigham.org/minimally_invasive_gynecologic_surgery/endometriosis' },
  'umms.org': { tier: 1, url: 'https://www.umms.org/ummc/health-services/womens-health/obstetrics-gynecology/gynecologist/gynecologic-surgery/endometriosis' },
  'holyname.org': { tier: 1, url: 'https://www.holyname.org/Endometriosis/' },
  'maimo.org': { tier: 1, url: 'https://maimo.org/treatments-care/womens-health/endometriosis-center-of-excellence/' },
  'texaschildrens.org': { tier: 1, url: 'https://www.texaschildrens.org/departments/endometriosis-center' },
  // Three Northwell campuses have nothing about endometriosis on their own subdomain, so they
  // fall back to Northwell's system endometriosis programme page.
  'huntington.northwell.edu': { tier: 1, url: 'https://www.northwell.edu/obstetrics-and-gynecology/conditions/endometriosis' },
  'plainview.northwell.edu': { tier: 1, url: 'https://www.northwell.edu/obstetrics-and-gynecology/conditions/endometriosis' },
  'ssuh.northwell.edu': { tier: 1, url: 'https://www.northwell.edu/obstetrics-and-gynecology/conditions/endometriosis' },
  // The post-rewrite host for those three. Campus-specific keys above still win on exact match,
  // so lenoxhill/lij/nsuh/siuh keep their own campus pages.
  'northwell.edu': { tier: 1, url: 'https://www.northwell.edu/obstetrics-and-gynecology/conditions/endometriosis' },
  // The post-rewrite host for health.uconn.edu.
  'uconnhealth.org': { tier: 1, url: 'https://www.uconnhealth.org/obstetrics-gynecology/services-specialties/endometriosis' },
  // Added 2026-08-01 by apply-src-endo-accreditation.mjs, so they never had a BY_HOST entry.
  // 301s from /specialties-services/womens-health/conditions/endometriosis — same endometriosis
  // condition page, no loss of specificity, so the redirect target is adopted.
  'hoag.org': { tier: 1, url: 'https://www.hoag.org/conditions/endometriosis' },
  'hackensackmeridianhealth.org': { tier: 2, url: 'https://www.hackensackmeridianhealth.org/en/services/womens-health/gynecology/gynecologic-surgery' },

  // ---- tier 2: minimally invasive gyn surgery page naming endometriosis ----
  'sutterhealth.org': { tier: 2, url: 'https://www.sutterhealth.org/services/minimally-invasive-gynecologic-surgery' },
  'gwhospital.com': { tier: 2, url: 'https://gwhospital.com/services/surgery/robotic-surgery/gynecologic-surgery/' },
  'nghs.com': { tier: 2, url: 'https://www.nghs.com/women/gynecologic-surgery' },
  'mysouthwell.com': { tier: 2, url: 'https://southwellobgyn.mysouthwell.com/gyn-surgery/' },
  'healthcare.ascension.org': { tier: 2, url: 'https://healthcare.ascension.org/specialty-care/surgery/gynecologic' },
  'tuftsmedicine.org': { tier: 2, url: 'https://www.tuftsmedicine.org/services-treatments/obstetrics-gynecology-obgyn/minimally-invasive-gynecologic-surgery' },
  'novanthealth.org': { tier: 2, url: 'https://www.novanthealth.org/locations/clinics/minimally-invasive-gyn-surgery-southpark/services/' },
  'catholichealthli.org': { tier: 2, url: 'https://www.catholichealthli.org/gynecologic-surgery' },
  'lenoxhill.northwell.edu': { tier: 2, url: 'https://lenoxhill.northwell.edu/obgyn/gynecology/minimally-invasive-gynecologic-surgery' },
  'lij.northwell.edu': { tier: 2, url: 'https://lij.northwell.edu/obgyn/programs-services/minimally-invasive-gynecologic-surgery' },
  'nsuh.northwell.edu': { tier: 2, url: 'https://nsuh.northwell.edu/katz-womens-hospital/gynecology/minimally-invasive-gynecologic-surgery' },
  'rochesterregional.org': { tier: 2, url: 'https://www.rochesterregional.org/services/womens-health/womens-surgery' },
  'albanymed.org': { tier: 2, url: 'https://www.albanymed.org/specialty/general-gynecology/' },
  'med.uth.edu': { tier: 2, url: 'https://med.uth.edu/obgyn/divisions/the-division-of-advanced-minimally-invasive-gynecology-amig/' },
  'marywashingtonhealthcare.com': { tier: 2, url: 'https://www.marywashingtonhealthcare.com/our-services/women-children/gynecology/' },
  // The one tier-2 page that does NOT use the word "endometriosis": it is Mary Lanning's page
  // about their own COEMIG accreditation in minimally invasive gynecology, which is exactly the
  // credential the finder lists them for. Admitted because the rule is "endometriosis OR MIGS",
  // and a page about the accreditation beats a hospital homepage by a wide margin. Their nearest
  // true endometriosis page (obgynnebraska.com/services/endometriosis) belongs to a SEPARATE
  // private practice, so linking it from the hospital's card would misattribute it.
  'marylanning.org': { tier: 2, url: 'https://www.marylanning.org/our-services/obgyn-womens-health/coemig',
    why: 'COEMIG accreditation page — covers minimally invasive gynecologic surgery but never uses the word "endometriosis"' },

  // Upgraded from tier 3 on 2026-08-01. Each is a real gynecologic-surgery service page on the
  // org's own domain, which the "endometriosis OR MIGS" rule accepts — but three of them never
  // use the word "endometriosis", and each replaced a broader page that did, so the trade is
  // recorded per centre rather than hidden.
  'piedmont.org': { tier: 2, url: 'https://www.piedmont.org/services/surgical-services/robotic-surgery/robotic-gynecological-surgery',
    why: 'robotic gynecologic surgery page; does NOT name endometriosis (no endometriosis page exists on the domain) — replaces a broader women\'s-reproductive-health page that did' },
  'utmb.edu': { tier: 2, url: 'https://www.utmb.edu/utmbhealth/services/ob-gyn/services/robotic-surgery',
    why: 'robotic + minimally invasive gynecologic surgery page that names endometriosis explicitly' },
  'cabellhuntington.org': { tier: 2, url: 'https://cabellhuntington.org/services/institute-for-minimally-invasive-surgery/single-site-laparoscopic-gynecologic-surgery',
    why: 'single-site laparoscopic gyn surgery; does NOT name endometriosis, but replaces a FERTILITY-clinic page (Center for Advanced Reproductive Medicine) that was the wrong service entirely. The parent institute page is a multi-specialty A–Z menu, so the gyn child is used' },
  'monhealth.com': { tier: 2, url: 'https://www.monhealth.com/main/gynecologic-surgery',
    why: 'dedicated Gynecologic Surgery page; does NOT name endometriosis, but replaces an "are you looking for a gynecologist" lead-capture page' },
  // SIUH has no campus-specific MIGS or endometriosis page (every /obgyn child was crawled), so
  // it joins the three other Northwell campuses on the system endometriosis page.
  'siuh.northwell.edu': { tier: 1, url: 'https://www.northwell.edu/obstetrics-and-gynecology/conditions/endometriosis' },

  // ---- tier 3: women's health / gynecology page naming endometriosis ----
  'adventisthealth.org': { tier: 3, url: 'https://www.adventisthealth.org/lodi-memorial/services/womens-health/' },
  'baptisthealth.net': { tier: 3, url: 'https://baptisthealth.net/services/gynecology' },
  'saintfrancisevanston.org': { tier: 3, url: 'https://saintfrancisevanston.org/medicalgroup/services/obstetrics-gynecology/' },
  'capitalhealth.org': { tier: 3, url: 'https://www.capitalhealth.org/our-locations/ob-gyn-lawrenceville/faqs',
    why: 'the better gynecological-surgery page returns 403 to every client tried; this FAQ is the nearest verified page' },
  // Secaucus holds an SRC ENDOMETRIOSIS accreditation, yet hudsonregionalhospital.com never
  // mentions it anywhere on the site — so the generic gynecology page is still the best link.
  'hudsonregionalhospital.com': { tier: 3, url: 'https://www.hudsonregionalhospital.com/services/gynecology/' },
  'lovelace.com': { tier: 3, url: 'https://lovelace.com/campaigns/womens-health/' },
  'flushinghospital.org': { tier: 3, url: 'https://flushinghospital.org/obstetrics-gynecology/gynecological-services/' },
  'dhrhealth.com': { tier: 3, url: 'https://www.dhrhealth.com/services/womens-health/',
    why: 'thin — endometriosis appears only in a patient-testimonial caption, but still better than the homepage' },

  // ---- tier 4: nothing qualifies, so NO link is shown (the card keeps phone + address) ----
  // Each of these was re-tested 2026-08-01 against the domain's own sitemap rather than by
  // spot-checking pages, which is why the reasons below cite URL counts.
  'powershealth.org': { tier: 4, url: null, why: 'sitemap of 8,458 URLs — only 6 contain "endometrio" and all 6 are dated syndicated health-library articles' },
  'laspalmasdelsolhealthcare.com': { tier: 4, url: null, why: 'sitemap of 252 content URLs, zero contain "endometrio"; /specialties/womens-care lists only breast, cervical and obstetric services' },
  // GEOGRAPHIC MISMATCH — the only endometriosis page on each domain serves a clinic far from
  // the accredited centre. A page for the wrong city is worse than no page at all.
  'fmolhs.org': { tier: 4, url: null, why: 'sitemap of 1,588 URLs contains ZERO "endometrio"; the Lafayette clinic page is off-sitemap and ~200 miles from the accredited Monroe centre' },
  'sentara.com': { tier: 4, url: null, why: 'hospital women\'s-health, gynecology-specialists and system-wide gynecologic-surgery pages all name no endometriosis; the only endo page is the Albemarle NC practice, not Woodbridge VA' },
  // ACCESS RESTRICTION, not a dead end. sinaichicago.org/robots.txt carries an explicit
  // "User-agent: ClaudeBot / Disallow: /" and the site 403s. We do NOT spoof a user-agent to
  // read it, on the same reasoning that keeps aagl.org/cbgf-grad-2026 out of scope. The two
  // candidate pages visible from search indexes showed no endometriosis content anyway, so this
  // is very likely a true tier 4 — but it is UNVERIFIED, and should be re-checked by hand.
  'sinaichicago.org': { tier: 4, url: null, why: 'robots.txt disallows ClaudeBot — not fetched; search-index evidence showed no endometriosis content, but this is unverified' },
};

const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

/**
 * Exact host first, then the nearest parent domain. The order matters: `siuh.northwell.edu` must
 * keep its own campus page rather than falling through to the `northwell.edu` system page, and
 * `southwellobgyn.mysouthwell.com` must still find the `mysouthwell.com` entry.
 */
function mapping(h) {
  if (BY_HOST[h]) return BY_HOST[h];
  const parent = Object.keys(BY_HOST).filter((k) => h.endsWith(`.${k}`)).sort((a, b) => b.length - a.length)[0];
  return parent ? BY_HOST[parent] : null;
}

function main() {
  const doc = JSON.parse(readFileSync(CENTERS, 'utf8'));
  const centers = doc.centers || [];
  const stats = { 1: 0, 2: 0, 3: 0, 4: 0 }, unmapped = [];

  for (const c of centers) {
    const h = host(c.website);
    const hit = mapping(h);
    if (!hit) { unmapped.push(`${c.name} (${h})`); continue; }
    stats[hit.tier]++;
    if (hit.url) {
      c.website = hit.url;
      c.website_tier = hit.tier;   // 1 endo · 2 MIGS · 3 women's health
    } else {
      c.website_tier = 4;          // generic hospital page, no endo content on the domain
    }
    if (hit.why) c.website_note = hit.why;
  }

  console.log('[center-endo-links] by tier —');
  console.log(`   tier 1  endometriosis page            ${stats[1]}`);
  console.log(`   tier 2  minimally invasive gyn page   ${stats[2]}`);
  console.log(`   tier 3  women's health / gyn page     ${stats[3]}`);
  console.log(`   tier 4  kept generic hospital link    ${stats[4]}`);
  console.log(`   total ${centers.length}${unmapped.length ? ` · UNMAPPED ${unmapped.length}: ${unmapped.join(', ')}` : ''}`);

  if (DRY) { console.log('[center-endo-links] DRY RUN — centers.json not written.'); return; }
  writeFileSync(CENTERS, JSON.stringify(doc, null, 2) + '\n');
  console.log('[center-endo-links] wrote centers.json. Run tests/check-center-links.mjs to verify every URL loads.');
}
main();
