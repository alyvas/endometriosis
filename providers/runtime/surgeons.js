/**
 * Provider directory + geographic search.
 *
 * The app loads `providers.final.json` — the curated, DISPLAYABLE partition of the
 * directory, produced by `providers/pipeline/build-final.mjs`. A provider is in it
 * iff they actively treat endometriosis (verified / bio-confirmed endo flag) OR hold
 * a MIGS fellowship with a working bio URL. The other three runtime files
 * (`providers.urls.json` / `providers.error-urls.json` / `providers.no-url.json`)
 * are the non-displayable pipeline pools and are never imported here.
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
export function providerBadges(s) {
  const b = [];
  // Fellowship(s) FIRST — the training line sits directly under the provider's name.
  // Data carries only {MIGS, FPMRS} (sanitize-fellowships.mjs), so a genuinely dual-trained
  // surgeon shows both; the display order is MIGS then FPMRS.
  for (const f of ['MIGS', 'FPMRS'].filter((f) => (s.fellowships || []).includes(f))) {
    b.push({ label: `${f} fellowship`, kind: 'fellow' });
  }
  // Then the endometriosis signals.
  if (s.verified) b.push({ label: '✓ Verified specialist', kind: 'verified' });
  if (s.performs_endometriosis_excision) b.push({ label: 'Performs excision surgery', kind: 'endo' });
  if (s.endometriosis_center_of_excellence) b.push({ label: 'Endometriosis center', kind: 'endo' });
  if (s.endometriosis_focus) b.push({ label: 'Endometriosis focus', kind: 'endo' });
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

// Relevance score — ranks providers by how strong their endometriosis signal is, so the
// list leads with the most-relevant clinicians (e.g. MIGS + excision + center of excellence)
// rather than by location alone. Higher = more relevant. All signals are bio-verified.
export function relevanceScore(s) {
  let n = 0;
  // MIGS fellowship is the top priority — it alone outranks every combination of the other
  // signals, so any MIGS fellow sorts above any non-MIGS provider (owner directive 2026-07-24).
  if ((s.fellowships || []).includes('MIGS')) n += 100;
  if (s.verified) n += 6;                              // hand-curated specialist
  if (s.performs_endometriosis_excision) n += 5;       // excision surgery — the gold standard
  if (s.endometriosis_center_of_excellence) n += 4;    // works at an endo center
  if (s.minimally_invasive_surgery) n += 2;            // performs minimally invasive surgery (service)
  if (s.endometriosis_focus) n += 1;                   // states an endo focus (weakest signal)
  if (s.center_id) n += 1;                             // affiliated with an accredited center
  return n;
}

// Displayed specialty. NPPES self-reported taxonomy is the source, but it lags reality: many
// bio-confirmed endometriosis / MIGS surgeons are still coded "Urogynecology (FPMRS)" from an
// old registration. Showing that subspecialty next to verified endo signals is misleading, so
// for those providers we fall back to the accurate base — OB/GYN.
export function displaySpecialty(s) {
  if (s.specialty === 'urogyn' && (treatsEndometriosis(s) || (s.fellowships || []).includes('MIGS'))) {
    return 'OB/GYN';
  }
  return s.specialtyLabel || s.specialty;
}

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
