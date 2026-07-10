/**
 * Sample directory of endometriosis surgeons / specialists.
 *
 * THIS IS DEMONSTRATION DATA. The providers, addresses, phone numbers, and
 * insurance networks below are fictional examples for building and testing the
 * app. Before any real use, replace this with a verified, regularly-updated
 * provider directory (e.g. from a credentialed network or referral database)
 * and confirm insurance participation directly with each office.
 */

export const SURGEONS = [
  {
    id: 'ny-1',
    name: 'Dr. Elena Marsh, MD',
    practice: 'Manhattan Center for Endometriosis',
    specialty: 'Minimally invasive gyn surgery (excision)',
    address: '120 E 60th St, New York, NY 10022',
    city: 'New York',
    state: 'NY',
    zip: '10022',
    lat: 40.7626,
    lng: -73.9686,
    phone: '(212) 555-0142',
    website: 'https://example.com/marsh',
    insurance: ['Aetna', 'Cigna', 'UnitedHealthcare', 'Blue Cross Blue Shield', 'Self-pay / Cash'],
  },
  {
    id: 'ny-2',
    name: 'Dr. Priya Nadkarni, MD',
    practice: 'East River Women’s Health',
    specialty: 'Endometriosis excision & fertility-sparing surgery',
    address: '525 E 68th St, New York, NY 10065',
    city: 'New York',
    state: 'NY',
    zip: '10065',
    lat: 40.7659,
    lng: -73.9541,
    phone: '(212) 555-0188',
    website: 'https://example.com/nadkarni',
    insurance: ['Blue Cross Blue Shield', 'Oscar Health', 'Medicare', 'Self-pay / Cash'],
  },
  {
    id: 'bos-1',
    name: 'Dr. Hannah Feld, MD',
    practice: 'Charles River Endometriosis Institute',
    specialty: 'Deep infiltrating endometriosis surgery',
    address: '75 Francis St, Boston, MA 02115',
    city: 'Boston',
    state: 'MA',
    zip: '02115',
    lat: 42.3361,
    lng: -71.1057,
    phone: '(617) 555-0110',
    website: 'https://example.com/feld',
    insurance: ['Blue Cross Blue Shield', 'Aetna', 'Tufts', 'Medicare', 'Medicaid'],
  },
  {
    id: 'phl-1',
    name: 'Dr. Marcus Bell, DO',
    practice: 'Liberty Pelvic Health',
    specialty: 'Laparoscopic excision surgery',
    address: '800 Spruce St, Philadelphia, PA 19107',
    city: 'Philadelphia',
    state: 'PA',
    zip: '19107',
    lat: 39.9459,
    lng: -75.1566,
    phone: '(215) 555-0173',
    website: 'https://example.com/bell',
    insurance: ['Independence Blue Cross', 'Aetna', 'Cigna', 'UnitedHealthcare', 'Medicaid'],
  },
  {
    id: 'dc-1',
    name: 'Dr. Aisha Robb, MD',
    practice: 'Potomac Women’s Surgical Group',
    specialty: 'Robotic endometriosis excision',
    address: '2150 Pennsylvania Ave NW, Washington, DC 20037',
    city: 'Washington',
    state: 'DC',
    zip: '20037',
    lat: 38.9002,
    lng: -77.0501,
    phone: '(202) 555-0155',
    website: 'https://example.com/robb',
    insurance: ['CareFirst', 'Aetna', 'UnitedHealthcare', 'Tricare', 'Self-pay / Cash'],
  },
  {
    id: 'atl-1',
    name: 'Dr. Chloe Danforth, MD',
    practice: 'Peachtree Endometriosis Care',
    specialty: 'Excision surgery & chronic pelvic pain',
    address: '1968 Peachtree Rd NW, Atlanta, GA 30309',
    city: 'Atlanta',
    state: 'GA',
    zip: '30309',
    lat: 33.8034,
    lng: -84.3921,
    phone: '(404) 555-0197',
    website: 'https://example.com/danforth',
    insurance: ['Anthem', 'Aetna', 'Cigna', 'Humana', 'Medicaid'],
  },
  {
    id: 'mia-1',
    name: 'Dr. Sofia Reyes, MD',
    practice: 'Biscayne Women’s Surgical Center',
    specialty: 'Minimally invasive endometriosis surgery',
    address: '1400 NW 12th Ave, Miami, FL 33136',
    city: 'Miami',
    state: 'FL',
    zip: '33136',
    lat: 25.7877,
    lng: -80.2131,
    phone: '(305) 555-0121',
    website: 'https://example.com/reyes',
    insurance: ['Florida Blue', 'Aetna', 'Cigna', 'Humana', 'Self-pay / Cash'],
  },
  {
    id: 'chi-1',
    name: 'Dr. Grace Whitfield, MD',
    practice: 'Lakeshore Endometriosis Center',
    specialty: 'Fertility-sparing excision surgery',
    address: '251 E Huron St, Chicago, IL 60611',
    city: 'Chicago',
    state: 'IL',
    zip: '60611',
    lat: 41.8945,
    lng: -87.6212,
    phone: '(312) 555-0164',
    website: 'https://example.com/whitfield',
    insurance: ['Blue Cross Blue Shield', 'UnitedHealthcare', 'Aetna', 'Medicare', 'Medicaid'],
  },
  {
    id: 'hou-1',
    name: 'Dr. Naomi Carter, MD',
    practice: 'Bayou City Pelvic Surgery',
    specialty: 'Deep infiltrating endometriosis & bowel involvement',
    address: '6550 Fannin St, Houston, TX 77030',
    city: 'Houston',
    state: 'TX',
    zip: '77030',
    lat: 29.7096,
    lng: -95.3986,
    phone: '(713) 555-0139',
    website: 'https://example.com/carter',
    insurance: ['Blue Cross Blue Shield', 'Cigna', 'UnitedHealthcare', 'Tricare', 'Self-pay / Cash'],
  },
  {
    id: 'dal-1',
    name: 'Dr. Rebecca Lindqvist, MD',
    practice: 'Trinity Women’s Surgical Institute',
    specialty: 'Robotic-assisted excision surgery',
    address: '3900 Junius St, Dallas, TX 75246',
    city: 'Dallas',
    state: 'TX',
    zip: '75246',
    lat: 32.7936,
    lng: -96.7794,
    phone: '(214) 555-0186',
    website: 'https://example.com/lindqvist',
    insurance: ['Aetna', 'Cigna', 'UnitedHealthcare', 'Humana', 'Medicaid'],
  },
  {
    id: 'den-1',
    name: 'Dr. Julia Okafor, MD',
    practice: 'Front Range Endometriosis Specialists',
    specialty: 'Minimally invasive excision surgery',
    address: '1635 Aurora Ct, Aurora, CO 80045',
    city: 'Aurora',
    state: 'CO',
    zip: '80045',
    lat: 39.7436,
    lng: -104.8388,
    phone: '(720) 555-0148',
    website: 'https://example.com/okafor',
    insurance: ['Kaiser Permanente', 'Anthem', 'Cigna', 'UnitedHealthcare', 'Medicaid'],
  },
  {
    id: 'phx-1',
    name: 'Dr. Mara Sullivan, DO',
    practice: 'Desert Bloom Women’s Surgery',
    specialty: 'Endometriosis excision & pelvic pain',
    address: '1300 N 12th St, Phoenix, AZ 85006',
    city: 'Phoenix',
    state: 'AZ',
    zip: '85006',
    lat: 33.4636,
    lng: -112.0623,
    phone: '(602) 555-0159',
    website: 'https://example.com/sullivan',
    insurance: ['Blue Cross Blue Shield', 'Aetna', 'Humana', 'Medicare', 'Self-pay / Cash'],
  },
  {
    id: 'sea-1',
    name: 'Dr. Vanessa Cho, MD',
    practice: 'Puget Sound Endometriosis Center',
    specialty: 'Excision surgery & endometriosis fertility care',
    address: '1101 Madison St, Seattle, WA 98104',
    city: 'Seattle',
    state: 'WA',
    zip: '98104',
    lat: 47.6086,
    lng: -122.3243,
    phone: '(206) 555-0130',
    website: 'https://example.com/cho',
    insurance: ['Premera Blue Cross', 'Kaiser Permanente', 'Aetna', 'UnitedHealthcare', 'Medicaid'],
  },
  {
    id: 'sf-1',
    name: 'Dr. Isabel Moreno, MD',
    practice: 'Bay Area Advanced Gyn Surgery',
    specialty: 'Minimally invasive excision surgery',
    address: '2333 Buchanan St, San Francisco, CA 94115',
    city: 'San Francisco',
    state: 'CA',
    zip: '94115',
    lat: 37.7899,
    lng: -122.4324,
    phone: '(415) 555-0176',
    website: 'https://example.com/moreno',
    insurance: ['Kaiser Permanente', 'Blue Shield of California', 'Aetna', 'Cigna', 'Self-pay / Cash'],
  },
  {
    id: 'la-1',
    name: 'Dr. Tanya Brooks, MD',
    practice: 'Westside Endometriosis Institute',
    specialty: 'Deep infiltrating endometriosis surgery',
    address: '8635 W 3rd St, Los Angeles, CA 90048',
    city: 'Los Angeles',
    state: 'CA',
    zip: '90048',
    lat: 34.0722,
    lng: -118.3789,
    phone: '(310) 555-0102',
    website: 'https://example.com/brooks',
    insurance: ['Blue Shield of California', 'Anthem', 'Cigna', 'UnitedHealthcare', 'Medi-Cal'],
  },
];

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
 * Search the directory.
 * @param {Object} opts
 * @param {string} [opts.zip] - 5-digit ZIP code
 * @param {string} [opts.insurance] - insurer name to require, or '' for any
 * @param {number} [opts.radiusMiles] - optional max distance filter
 * @returns {{ results:Array, resolvedZip:object|null, zipRecognized:boolean }}
 */
export function searchSurgeons({ zip = '', insurance = '', radiusMiles = 0 } = {}) {
  const origin = resolveZip(zip);

  let results = SURGEONS.filter((s) => {
    if (insurance && !s.insurance.includes(insurance)) return false;
    return true;
  });

  if (origin) {
    results = results
      .map((s) => ({ ...s, distance: haversineMiles(origin, { lat: s.lat, lng: s.lng }) }))
      .filter((s) => (radiusMiles > 0 ? s.distance <= radiusMiles : true))
      .sort((a, b) => a.distance - b.distance);
  } else {
    results = results
      .map((s) => ({ ...s, distance: null }))
      .sort((a, b) => a.city.localeCompare(b.city));
  }

  return {
    results,
    resolvedZip: origin,
    zipRecognized: !!origin,
  };
}
