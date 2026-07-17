/**
 * Provider directory + geographic search.
 *
 * Providers are loaded from `providers.generated.json`, which is produced by
 * `scripts/fetch-providers.mjs` (NPPES base ∪ hand-curated overlay). Until that
 * script is run against NPPES, the generated file contains the curated overlay
 * only (a small set of hand-verified specialists).
 *
 * THIS SAMPLE DATA IS FOR DEMONSTRATION. Confirm every provider's credentials
 * and insurance participation directly with their office before relying on it.
 */
import generated from './providers.generated.json';
import zipPrefixTable from './zip-prefix-to-state.json';

// The app-facing provider list. Each record carries `verified` (confirmed
// endometriosis/excision specialist) and `status` ('active' | 'moved' | ...).
export const SURGEONS = generated.providers;

export const PROVIDERS_UPDATED_AT = generated.generatedAt;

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
export function searchSurgeons({ zip = '', state = '', insurance = '', radiusMiles = 0 } = {}) {
  const origin = resolveZip(zip);
  const zipState = zipToState(zip);
  const stateSource = state ? 'explicit' : zipState ? 'zip' : null;
  const effectiveState = (state || zipState || '').toUpperCase();

  // Insurance filter first.
  let pool = SURGEONS.filter((s) => !insurance || (s.insurance || []).includes(insurance));

  // Strict state filter when we have a state. No silent fallback to other
  // states — an empty result is honest ("none listed in <state> yet") and the
  // UI surfaces it. (With real NPPES data every state has providers.)
  let results = effectiveState
    ? pool.filter((s) => (s.state || '').toUpperCase() === effectiveState)
    : pool;

  // Annotate with distance where we can, and an exact-ZIP flag.
  results = results.map((s) => {
    const hasCoords = origin && typeof s.lat === 'number' && typeof s.lng === 'number';
    const distance = hasCoords ? haversineMiles(origin, { lat: s.lat, lng: s.lng }) : null;
    return { ...s, distance, exactZip: !!zip && s.zip === zip };
  });

  if (radiusMiles > 0 && origin) {
    results = results.filter((s) => s.distance == null || s.distance <= radiusMiles);
  }

  // Ordering: verified → exact ZIP → nearer distance → city.
  results.sort((a, b) => {
    if (!!b.verified !== !!a.verified) return a.verified ? -1 : 1;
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
