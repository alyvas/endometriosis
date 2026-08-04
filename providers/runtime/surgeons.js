/**
 * Provider directory + geographic search.
 *
 * The app loads `providers.final.json` — the curated, DISPLAYABLE partition of the
 * directory, produced by `providers/pipeline/build-final.mjs`. A provider is in it
 * iff they actively treat endometriosis (verified / bio-confirmed endo flag) OR hold
 * a MIGS fellowship with a working bio URL, AND two independent bio reads agree on
 * that eligibility. The other four runtime files — the adjudication queue
 * (`providers.to-review.json`, where the two reads DISAGREED) and the three
 * non-displayable pools (`providers.urls.json` / `providers.error-urls.json` /
 * `providers.no-url.json`) — are never imported here.
 *
 * THIS SAMPLE DATA IS FOR DEMONSTRATION. Confirm every provider's credentials
 * and insurance participation directly with their office before relying on it.
 */
import generated from './providers.final.json';
import centersData from './centers.json';
import zipPrefixTable from './zip-prefix-to-state.json';

// The app-facing provider list — already curated to the displayable set by
// build-final.mjs, so the search shows it as-is (no runtime endo filter needed).
export const SURGEONS = generated.providers;

export const PROVIDERS_UPDATED_AT = generated.generatedAt;

// Accredited endometriosis / MIGS Centers of Excellence (AAGL/SRC COEMIG). These
// are FACILITIES, surfaced as their own entries in search — not providers.
export const CENTERS = centersData.centers || [];
export const CENTERS_ACCREDITATION = centersData.accreditation || '';
// Where the centre registry came from — surfaced in the finder so a patient can see who
// accredits these facilities and go check the list themselves.
export const CENTERS_SOURCE = centersData.source || '';

/**
 * States with NO displayable provider, computed from the data rather than hardcoded so the
 * list cannot go stale as coverage grows. The finder names these outright: a patient in
 * Wyoming searching and finding nothing deserves to know it is a gap in our verification,
 * not a verdict that no endometriosis surgeon practises in their state.
 */
export function statesWithoutProviders() {
  const covered = new Set();
  for (const s of SURGEONS) {
    for (const st of (s.states && s.states.length ? s.states : [s.state])) {
      if (st) covered.add(String(st).toUpperCase());
    }
  }
  return US_STATES.filter((s) => !covered.has(s.code));
}

// US states + DC for the state picker.
export const US_STATES = [
  { code: 'AL', name: 'Alabama' }, { code: 'AK', name: 'Alaska' },
  { code: 'AZ', name: 'Arizona' }, { code: 'AR', name: 'Arkansas' },
  { code: 'CA', name: 'California' }, { code: 'CO', name: 'Colorado' },
  { code: 'CT', name: 'Connecticut' }, { code: 'DE', name: 'Delaware' },
  { code: 'DC', name: 'District of Columbia' }, { code: 'FL', name: 'Florida' },
  { code: 'GA', name: 'Georgia' }, { code: 'HI', name: 'Hawaii' },
  { code: 'ID', name: 'Idaho' }, { code: 'IL', name: 'Illinois' },
  { code: 'IN', name: 'Indiana' }, { code: 'IA', name: 'Iowa' },
  { code: 'KS', name: 'Kansas' }, { code: 'KY', name: 'Kentucky' },
  { code: 'LA', name: 'Louisiana' }, { code: 'ME', name: 'Maine' },
  { code: 'MD', name: 'Maryland' }, { code: 'MA', name: 'Massachusetts' },
  { code: 'MI', name: 'Michigan' }, { code: 'MN', name: 'Minnesota' },
  { code: 'MS', name: 'Mississippi' }, { code: 'MO', name: 'Missouri' },
  { code: 'MT', name: 'Montana' }, { code: 'NE', name: 'Nebraska' },
  { code: 'NV', name: 'Nevada' }, { code: 'NH', name: 'New Hampshire' },
  { code: 'NJ', name: 'New Jersey' }, { code: 'NM', name: 'New Mexico' },
  { code: 'NY', name: 'New York' }, { code: 'NC', name: 'North Carolina' },
  { code: 'ND', name: 'North Dakota' }, { code: 'OH', name: 'Ohio' },
  { code: 'OK', name: 'Oklahoma' }, { code: 'OR', name: 'Oregon' },
  { code: 'PA', name: 'Pennsylvania' }, { code: 'RI', name: 'Rhode Island' },
  { code: 'SC', name: 'South Carolina' }, { code: 'SD', name: 'South Dakota' },
  { code: 'TN', name: 'Tennessee' }, { code: 'TX', name: 'Texas' },
  { code: 'UT', name: 'Utah' }, { code: 'VT', name: 'Vermont' },
  { code: 'VA', name: 'Virginia' }, { code: 'WA', name: 'Washington' },
  { code: 'WV', name: 'West Virginia' }, { code: 'WI', name: 'Wisconsin' },
  { code: 'WY', name: 'Wyoming' },
];

const STATE_NAME = Object.fromEntries(US_STATES.map((s) => [s.code, s.name]));
export function stateName(code) {
  return STATE_NAME[code] || code;
}

/**
 * Map a 5-digit ZIP to its US state code using the leading-3-digit prefix
 * table. Returns a 2-letter code, or null if the prefix isn't assigned.
 * (Provider filtering still uses each provider's own `state`; this only
 * interprets a user-typed ZIP.)
 */
export function zipToState(zip) {
  if (!zip || !/^\d{5}$/.test(zip)) return null;
  const p = parseInt(zip.slice(0, 3), 10);
  for (const [lo, hi, st] of zipPrefixTable.ranges) {
    if (p >= lo && p <= hi) return st;
  }
  return null;
}


/**
 * Centroid coordinates for a curated set of ZIP codes across the metros above.
 * Used to turn a user-entered ZIP into a lat/lng so we can distance-sort.
 * For ZIPs not listed, resolveZip() falls back to the closest shared prefix,
 * which lands the search in the correct region (ZIP prefixes are geographic).
 */
export const ZIP_CENTROIDS = {
  '10001': { lat: 40.7506, lng: -73.9971 },
  '10022': { lat: 40.7587, lng: -73.9676 },
  '10065': { lat: 40.7649, lng: -73.9614 },
  '11201': { lat: 40.6955, lng: -73.9895 },
  '07030': { lat: 40.7448, lng: -74.0324 },
  '02115': { lat: 42.3388, lng: -71.0996 },
  '02139': { lat: 42.3646, lng: -71.1028 },
  '19107': { lat: 39.9489, lng: -75.1613 },
  '19104': { lat: 39.9611, lng: -75.1997 },
  '20037': { lat: 38.9002, lng: -77.0501 },
  '20001': { lat: 38.9101, lng: -77.0176 },
  '30309': { lat: 33.7981, lng: -84.3876 },
  '30303': { lat: 33.7527, lng: -84.3915 },
  '33136': { lat: 25.7877, lng: -80.2131 },
  '33101': { lat: 25.7791, lng: -80.1978 },
  '60611': { lat: 41.8945, lng: -87.6212 },
  '60601': { lat: 41.8858, lng: -87.6229 },
  '77030': { lat: 29.7096, lng: -95.3986 },
  '77002': { lat: 29.7563, lng: -95.3663 },
  '75246': { lat: 32.7936, lng: -96.7794 },
  '75201': { lat: 32.7876, lng: -96.7994 },
  '80045': { lat: 39.7436, lng: -104.8388 },
  '80202': { lat: 39.7501, lng: -104.9962 },
  '85006': { lat: 33.4636, lng: -112.0623 },
  '85004': { lat: 33.4515, lng: -112.0703 },
  '98104': { lat: 47.6086, lng: -122.3243 },
  '98101': { lat: 47.6116, lng: -122.3369 },
  '94115': { lat: 37.7899, lng: -122.4324 },
  '94103': { lat: 37.7726, lng: -122.4099 },
  '90048': { lat: 34.0722, lng: -118.3789 },
  '90012': { lat: 34.0614, lng: -118.2385 },
};

/**
 * Search accredited Centers of Excellence by ZIP/state, mirroring the provider
 * search: filter to the effective state, and where a searched ZIP resolves to
 * coordinates, distance-sort by the center's own ZIP centroid. Returns center
 * records each optionally carrying `distance` (miles). Centers are shown as their
 * own pinned section in the finder — a searcher in a center's state/metro sees it.
 */
export function searchCenters({ zip = '', state = '' } = {}) {
  const effectiveState = (state || zipToState(zip) || '').toUpperCase();
  if (!effectiveState) return [];
  const origin = resolveZip(zip);
  const list = CENTERS
    .filter((c) => (c.state || '').toUpperCase() === effectiveState)
    .map((c) => {
      let distance;
      if (origin) { const cc = resolveZip(c.zip); if (cc) distance = haversineMiles(origin, cc); }
      return { ...c, distance };
    });
  list.sort((a, b) => {
    const ad = typeof a.distance === 'number', bd = typeof b.distance === 'number';
    if (ad && bd) return a.distance - b.distance;
    if (ad !== bd) return ad ? -1 : 1;
    return (a.city || '').localeCompare(b.city || '');
  });
  return list;
}

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

// Great-circle distance in miles between two coordinates.
export function haversineMiles(a, b) {
  const R = 3958.8; // Earth radius in miles
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Resolve a 5-digit ZIP to approximate coordinates.
 * Exact match wins; otherwise fall back to the centroid that shares the
 * longest leading-digit prefix (minimum 3 digits) with the input.
 * Returns { lat, lng, approximate } or null if nothing is close enough.
 */
export function resolveZip(zip) {
  if (!zip || !/^\d{5}$/.test(zip)) return null;
  if (ZIP_CENTROIDS[zip]) return { ...ZIP_CENTROIDS[zip], approximate: false };

  let best = null;
  let bestPrefix = 0;
  for (const [key, coords] of Object.entries(ZIP_CENTROIDS)) {
    let prefix = 0;
    while (prefix < 5 && key[prefix] === zip[prefix]) prefix += 1;
    if (prefix > bestPrefix) {
      bestPrefix = prefix;
      best = coords;
    }
  }
  if (best && bestPrefix >= 3) return { ...best, approximate: true };
  return null;
}

/**
 * Search the directory by ZIP and/or state, optionally filtered by insurance.
 *
 * - `state` (2-letter) filters to that state on the provider's authoritative
 *   `state` field. If omitted, a 5-digit `zip` is mapped to its state via the
 *   prefix table and used as the region (unless it yields no matches, in which
 *   case results aren't state-filtered).
 * - Ordering: verified specialists first, then exact-ZIP matches, then real
 *   distance where both the searched ZIP and the provider have coordinates,
 *   then city. Distance ("N mi") is a bonus shown only for metro ZIPs we have
 *   coordinates for; it is never required.
 *
 * @param {Object} opts
 * @param {string} [opts.zip] - 5-digit ZIP code
 * @param {string} [opts.state] - 2-letter state code
 * @param {string} [opts.insurance] - insurer name to require, or '' for any
 * @param {number} [opts.radiusMiles] - optional max distance filter (metro ZIPs only)
 * @returns {{ results:Array, resolvedZip:object|null, zipRecognized:boolean,
 *             stateUsed:string|null, stateSource:'explicit'|'zip'|null }}
 */
/**
 * Factual badges for a provider — no quality ranking, just what's known.
 * `kind` groups them for styling: 'endo' (endometriosis signals), 'fellow'
 * (fellowship training), 'verified' (curated).
 * @returns {Array<{label:string, kind:'endo'|'fellow'|'verified'}>}
 */
// The fellowships the finder surfaces, in display order. MIGS is the endometriosis
// fellowship; the other three legitimately co-occur with endometriosis care — FPMRS
// (urogynecology), REI (fertility surgery for endo), PAG (adolescent endometriosis).
export const SURFACED_FELLOWSHIPS = ['MIGS', 'FPMRS', 'REI', 'PAG'];
// Badge text. MIGS/FPMRS/REI are widely-used acronyms; PAG is not, so it is spelled out.
export const FELLOWSHIP_SHORT = {
  MIGS: 'MIGS',
  FPMRS: 'FPMRS',
  REI: 'REI',
  PAG: 'Pediatric & adolescent gynecology',
};

export function providerBadges(s) {
  const b = [];
  // Fellowship(s) FIRST — the training line sits directly under the provider's name.
  // Data carries {MIGS, FPMRS, REI, PAG} (sanitize-fellowships.mjs), so a genuinely
  // dual-trained surgeon shows both; MIGS leads, then the co-occurring subspecialties.
  for (const f of SURFACED_FELLOWSHIPS.filter((f) => (s.fellowships || []).includes(f))) {
    b.push({ label: `${FELLOWSHIP_SHORT[f]} fellowship`, kind: 'fellow' });
  }
  // Then the endometriosis signals.
  if (s.verified) b.push({ label: '✓ Verified specialist', kind: 'verified' });
  if (s.performs_endometriosis_excision) b.push({ label: 'Performs excision surgery', kind: 'endo' });
  if (s.endometriosis_center_of_excellence) b.push({ label: 'Endometriosis center', kind: 'endo' });
  if (s.endometriosis_focus) b.push({ label: 'Treats endometriosis', kind: 'endo' });
  // Minimally-invasive surgery as a service sub-field — shown alongside the endo signals
  // when the provider is NOT a MIGS fellow (a MIGS fellow's fellowship badge already implies it).
  if (s.minimally_invasive_surgery && !(s.fellowships || []).includes('MIGS')) {
    b.push({ label: 'Minimally invasive surgery', kind: 'endo' });
  }
  return b;
}

// A provider "treats endometriosis" for directory purposes when we have a
// confirmed signal: a curated verification, or a bio-confirmed endometriosis
// flag. (MIGS fellowship alone is training, not a treatment confirmation.)
export function treatsEndometriosis(s) {
  return !!(
    s.verified ||
    s.performs_endometriosis_excision ||
    s.endometriosis_center_of_excellence ||
    s.endometriosis_focus
  );
}

// The surfaced fellowships that are NOT MIGS. They legitimately co-occur with endometriosis
// care but, unlike MIGS, are not themselves endometriosis training — so they only lift a
// provider's tier when the bio ALSO confirms endometriosis care.
const OTHER_FELLOWSHIPS = SURFACED_FELLOWSHIPS.filter((f) => f !== 'MIGS');

/**
 * The five ranking tiers (owner directive 2026-07-31). Lower number = higher in results.
 *
 * A patient searching this app wants an endometriosis surgeon, and the two things that
 * predict one are MIGS training (the endometriosis fellowship) and the provider's own page
 * saying they treat it. The tiers are those two facts crossed:
 *
 *   1  MIGS fellowship AND treats endometriosis      — both signals; the strongest match
 *   2  MIGS fellowship                               — the endo fellowship, endo not stated
 *   3  Other fellowship (FPMRS/REI/PAG) AND treats endometriosis
 *   4  Treats endometriosis, no fellowship
 *   5  Everything else                               — silently last
 *
 * Tier 5 is deliberately a CATCH-ALL rather than "mentions minimally invasive surgery": it
 * is the only tier that can absorb an unforeseen combination, so no provider can ever fall
 * through the ranking and land in an undefined position. In practice it holds providers a
 * human reviewer admitted (review_status:'kept') whose pages evidence surgical capability
 * but never mention endometriosis — shown, because a reviewer vouched for them, but ranked
 * beneath everyone with an actual endometriosis signal.
 */
export function providerTier(s) {
  const fellowships = s.fellowships || [];
  const migs = fellowships.includes('MIGS');
  const endo = treatsEndometriosis(s);
  if (migs) return endo ? 1 : 2;
  if (endo) return fellowships.some((f) => OTHER_FELLOWSHIPS.includes(f)) ? 3 : 4;
  return 5;
}

// Relevance score — the tier decides the band, the finer signals order providers WITHIN it,
// and location breaks the remaining ties (see searchSurgeons). Higher = more relevant.
//
// The 1000-per-tier step is what makes the tiers real: the within-tier points can total at
// most 19, so no accumulation of weaker signals can ever promote a provider across a tier
// boundary. That is the property a plain additive score kept losing.
export function relevanceScore(s) {
  let n = (6 - providerTier(s)) * 1000;
  if (s.verified) n += 6;                              // hand-curated specialist
  if (s.performs_endometriosis_excision) n += 5;       // excision surgery — the gold standard
  if (s.endometriosis_center_of_excellence) n += 4;    // works at an endo center
  if (s.minimally_invasive_surgery) n += 2;            // performs minimally invasive surgery (service)
  if (s.endometriosis_focus) n += 1;                   // states an endo focus (weakest signal)
  if (s.center_id) n += 1;                             // affiliated with an accredited center
  return n;
}

// NOTE: `practice` is NOT displayed anywhere either (owner directive 2026-08-01) — same
// reasoning as the specialty line below, one tier worse. It is NPPES `organization_name`
// falling back to a page-title heuristic, and only 88 of 545 displayed providers have any
// value at all. Of those that do, the strings are a grab-bag of things that are not a
// practice name: portal branding ("My Doctor Online"), a specialty ("Obstetrics &
// Gynecology"), a job title ("Obstetrician-Gynecologist"), a bare city ("Deer Park, NY"),
// and truncated scraped page titles ("NewYork-Presbyterian Doctor in New York, NY",
// "Endometriosis and Fertility Treatment Los Angeles and Newpor"). Rendering it bolded above
// the address made a minority of cards look authoritative while saying nothing true. The
// field stays in the data — the pipeline reads it — it is simply never shown.

// NOTE: the specialty line is NOT displayed anywhere (owner directive 2026-07-27). The
// `specialty`/`specialtyLabel` fields come from the NPPES self-reported NUCC taxonomy — a
// dropdown the provider picked once, possibly years ago, with no endometriosis or MIGS
// option in it. The result was incoherent: of the displayed MIGS fellows, 92 were coded
// "Gynecology", 69 "OB/GYN" and 10 "Urogynecology" — same training, three labels. The old
// `displaySpecialty()` patched only the urogyn case, and it fired for 21 of 21 urogyn-coded
// providers, i.e. we were overriding that label 100% of the time. Since every provider here
// is an OB/GYN by construction, the line carried no information and was removed rather than
// patched further. The fields remain in the data (the pipeline routes on them); they are
// simply never rendered.

// A provider's practice sites. New records carry `locations`; fall back to the
// flat primary fields for older/curated records that don't.
function providerLocations(s) {
  if (Array.isArray(s.locations) && s.locations.length) return s.locations;
  return [{ address: s.address, city: s.city, state: s.state, zip: s.zip, phone: s.phone }];
}

// Choose the location to display for a given search: exact-ZIP match wins, then a
// location in the searched state, then the nearest with coordinates, then primary.
function pickLocation(locs, { zip, state, origin }) {
  const byZip = zip && locs.find((l) => l.zip === zip);
  if (byZip) return byZip;
  const inState = state ? locs.filter((l) => (l.state || '').toUpperCase() === state) : locs;
  const pool = inState.length ? inState : locs;
  if (origin) {
    let best = null;
    let bestD = Infinity;
    for (const l of pool) {
      const c = ZIP_CENTROIDS[l.zip];
      if (!c) continue;
      const d = haversineMiles(origin, c);
      if (d < bestD) { bestD = d; best = l; }
    }
    if (best) return best;
  }
  return pool[0] || locs[0];
}

export function searchSurgeons({ zip = '', state = '', insurance = '', radiusMiles = 0 } = {}) {
  const origin = resolveZip(zip);
  const zipState = zipToState(zip);
  const stateSource = state ? 'explicit' : zipState ? 'zip' : null;
  const effectiveState = (state || zipState || '').toUpperCase();

  // SURGEONS is already the curated display set (providers.final.json): everyone in
  // it has a working bio link AND is MIGS-trained or bio-confirmed to treat endo. No
  // runtime endo gate — that decision is baked into the data by build-final.mjs.
  let pool = SURGEONS;

  // Insurance filter.
  pool = pool.filter((s) => !insurance || (s.insurance || []).includes(insurance));

  // Strict state filter — matches ANY of the provider's practice states, so a
  // provider whose primary address is out of state still appears in a state they
  // practice in. Empty result stays honest ("none listed in <state> yet").
  if (effectiveState) {
    pool = pool.filter((s) => {
      const states = s.states && s.states.length ? s.states : [s.state];
      return states.map((x) => (x || '').toUpperCase()).includes(effectiveState);
    });
  }

  // Resolve each provider to the location relevant to this search, and annotate
  // distance + exact-ZIP against that location (so a provider is placed at the
  // correct site, not just their primary one).
  let results = pool.map((s) => {
    const locs = providerLocations(s);
    const loc = pickLocation(locs, { zip, state: effectiveState, origin }) || {};
    const c = origin ? ZIP_CENTROIDS[loc.zip] : null;
    const distance = c ? haversineMiles(origin, c) : null;
    const zipsAll = s.zips && s.zips.length ? s.zips : [s.zip];
    return {
      ...s,
      // present the matching site's location for display:
      address: loc.address || s.address,
      city: loc.city || s.city,
      state: loc.state || s.state,
      zip: loc.zip || s.zip,
      phone: loc.phone || s.phone,
      locationCount: locs.length,
      distance,
      exactZip: !!zip && zipsAll.includes(zip),
    };
  });

  if (radiusMiles > 0 && origin) {
    results = results.filter((s) => s.distance == null || s.distance <= radiusMiles);
  }

  // Ordering: strongest endometriosis signal FIRST (relevance), then location relevance
  // (exact ZIP → nearer → city) as the tie-breaker within an equal signal tier.
  results.sort((a, b) => {
    const ra = relevanceScore(a), rb = relevanceScore(b);
    if (ra !== rb) return rb - ra;
    if (b.exactZip !== a.exactZip) return a.exactZip ? -1 : 1;
    const ad = a.distance == null ? Infinity : a.distance;
    const bd = b.distance == null ? Infinity : b.distance;
    if (ad !== bd) return ad - bd;
    return (a.city || '').localeCompare(b.city || '');
  });

  return {
    results,
    resolvedZip: origin,
    zipRecognized: !!origin,
    stateUsed: effectiveState || null,
    stateSource,
  };
}
