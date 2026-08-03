#!/usr/bin/env node
/**
 * site-test.mjs — end-to-end smoke + functional test of the exported web app.
 * Drives the served dist/ in headless Chromium (Playwright), navigating each
 * page as a user would (the app is a client-routed SPA, so we click through
 * rather than deep-linking) and asserting the RIGHT content actually loaded —
 * especially the filters and navigation.
 *
 * Assumes the site is served at http://localhost:8099 (npx expo export → serve dist).
 * USAGE  node e2e/site-test.mjs
 */
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://localhost:8099/';
let pass = 0; const fails = [];
const check = (cond, msg) => { if (cond) { pass++; } else { fails.push(msg); console.log('  ✗ FAIL:', msg); } };

const settle = async (page, ms = 700) => { try { await page.waitForLoadState('networkidle', { timeout: 3000 }); } catch {} await page.waitForTimeout(ms); };
const bodyText = async (page) => (await page.locator('body').innerText()).toLowerCase();
const clickText = async (page, t, opts = {}) => { await page.getByText(t, opts).first().click(); };
// Results are committed by the Search button (restored 2026-07-30) — typing alone no
// longer searches, so every criteria change must be followed by pressSearch().
const pressSearch = async (page) => {
  await page.getByRole('button', { name: 'Search for specialists' }).first().click();
};
// The state field is a write-in autocomplete: type, then pick the match.
const selectState = async (page, name) => {
  const input = page.getByPlaceholder('Type a state');
  await input.click();
  await input.fill(name.slice(0, 5));
  await page.waitForTimeout(300);
  await page.getByText(name, { exact: true }).first().click();
};

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 960 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

try {
  // ---- 1. HOME ----
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await settle(page, 1000);
  let t = await bodyText(page);
  check(t.includes('understand your symptoms'), 'HOME: hero headline renders');
  check(t.includes('check whether your symptoms could be endometriosis'), 'HOME: general screening button renders');
  check(!t.includes('adult check'), 'HOME: does NOT list the individual instruments (that is /choose-check)');
  check(t.includes('screening aid only') && t.includes('not provide a diagnosis'),
    'HOME: disclaimer sits with the screening button');
  check(t.includes('stays on your own device'), 'HOME: on-device guarantee is stated');
  check(t.includes('find care near me'), 'HOME: Find care button renders');

  // ---- 2. NAV → FIND CARE ----
  await clickText(page, 'Find care near me');
  await settle(page);
  t = await bodyText(page);
  check(t.includes('zip code') && t.includes('state'), 'NAV: reached find-care (zip/state fields)');
  check(!/\d+\s+specialist/.test(t), 'FIND-CARE: no results shown before a filter is set');
  check(t.includes('search'), 'FIND-CARE: Search button is present');
  check(!t.includes('not provide a diagnosis'), 'FIND-CARE: carries NO disclaimer (it belongs at the screening entry)');

  // ---- 3. STATE FILTER ----
  await selectState(page, 'California');
  await pressSearch(page);
  await settle(page);
  t = await bodyText(page);
  const caCount = +((t.match(/(\d+)\s+specialist/) || [])[1] || 0);
  check(/\d+\s+specialists?\s+in\s+california/.test(t), 'STATE FILTER: shows "N specialists in California"');
  check(caCount > 0, `STATE FILTER: California returns providers (got ${caCount})`);
  check(t.includes('migs fellowship') || t.includes('endometriosis'), 'STATE FILTER: result cards show endo/fellowship signal');

  // ---- 4. FELLOWSHIP FILTER (role-based so we hit the chip, not the badge/definition) ----
  // Fellowship chips now use full names, e.g. "Minimally Invasive Gynecologic Surgery (MIGS)".
  const migsChip = page.getByRole('button', { name: /Minimally Invasive Gynecologic Surgery \(MIGS\)/ });
  const hasMigsChip = await migsChip.count();
  check(hasMigsChip > 0, 'FELLOWSHIP FILTER: MIGS chip appears (full name)');
  if (hasMigsChip > 0) {
    await migsChip.first().click();
    await settle(page);
    t = await bodyText(page);
    const migsCount = +((t.match(/(\d+)\s+specialist/) || [])[1] || 0);
    check(migsCount > 0 && migsCount <= caCount, `FELLOWSHIP FILTER: MIGS actually filters (${migsCount} of ${caCount})`);
    check(t.includes('· migs'), 'FELLOWSHIP FILTER: count line reflects the active MIGS filter');
    await page.getByRole('button', { name: 'All', exact: true }).first().click();
    await settle(page, 400);
  }

  // ---- 5. ZIP FILTER (fresh page) ----
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await settle(page, 900);
  await clickText(page, 'Find care near me');
  await settle(page);
  const zipInput = page.getByPlaceholder('e.g. 44106');
  await zipInput.fill('85006'); // Phoenix, AZ
  await settle(page, 300);
  t = await bodyText(page);
  check(!/\d+\s+specialist/.test(t), 'SEARCH BUTTON: typing a ZIP alone does NOT search');
  await zipInput.press('Enter');   // Enter in a field submits, same as the button
  await settle(page);
  t = await bodyText(page);
  const azCount = +((t.match(/(\d+)\s+specialist/) || [])[1] || 0);
  check(/in\s+arizona/.test(t), 'ZIP FILTER: 85006 resolves to Arizona');
  check(azCount > 0, `ZIP FILTER: 85006 returns providers (got ${azCount})`);

  // ---- 6. PROVIDER DETAIL NAV ----
  await clickText(page, 'Details');
  await settle(page);
  t = await bodyText(page);
  check(t.includes('location') && (t.includes('bio page') || t.includes('phone')), 'DETAIL: provider detail page loads');
  check(!t.includes('specialist not found'), 'DETAIL: found the provider (not the not-found state)');

  // ---- 7. CALL LIST NAV ----
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await settle(page, 900);
  await clickText(page, 'Find care near me');
  await settle(page);
  await selectState(page, 'California');
  await pressSearch(page);
  await settle(page);
  await clickText(page, 'Make a call list');
  await settle(page);
  t = await bodyText(page);
  check(t.includes('endometriosis specialists to call'), 'CALL LIST: page loads');
  check(!t.includes('general ob/gyn'), 'CALL LIST: does NOT mislabel providers as "General OB/GYN"');

  // ---- 8. SCREENING → RESULTS → PRINT ----
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await settle(page, 900);
  await clickText(page, 'Check whether your symptoms could be endometriosis');
  await settle(page);
  t = await bodyText(page);
  check(t.includes('which check is right for you'), 'CHOOSE: general button reaches the chooser');
  for (const label of ['adult check (chapron)', 'adult check (fauconnier)', 'teen & young adult check (safe)']) {
    check(t.includes(label), `CHOOSE: lists "${label}"`);
  }
  // Counts are derived from the question banks, so assert the real numbers show up.
  check(/8 questions/.test(t) && /21 questions/.test(t) && /6 questions/.test(t),
    'CHOOSE: each option shows its question count');
  await clickText(page, 'Adult check (Chapron)');
  await settle(page);
  t = await bodyText(page);
  check(t.includes('answered') || t.includes('menstrual'), 'SCREENING: questionnaire loads');
  check(!t.includes('not provide a diagnosis'), 'SCREENING: no repeated disclaimer inside the questionnaire');

  // ---- 9. STATIC PAGES ----
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await settle(page, 800);
  await clickText(page, 'How it works');
  await settle(page);
  check((await bodyText(page)).length > 200, 'ABOUT: how-it-works page loads');

  check(errors.length === 0, `NO PAGE ERRORS (found ${errors.length}${errors.length ? ': ' + errors[0].slice(0, 80) : ''})`);
} catch (e) {
  fails.push('EXCEPTION: ' + e.message.split('\n')[0]);
  console.log('  ✗ EXCEPTION:', e.message.split('\n')[0]);
} finally {
  await browser.close();
}

console.log(`\n[site-test] ${pass} passed, ${fails.length} failed`);
if (fails.length) { console.log('FAILURES:'); fails.forEach((f) => console.log('  - ' + f)); process.exit(1); }
