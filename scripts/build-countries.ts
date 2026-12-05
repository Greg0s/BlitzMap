/**
 * Builds src/data/countries.json, the country graph of the "country to country" mode, from the
 * Natural Earth 1:50m countries shipped in the world-atlas package.
 * - land neighbours: countries that share a border (shared topology arcs);
 * - sea links: shortest coast-to-coast distance between two countries without a land border, when under MAX_SEA_KM
 *   (the playable threshold is COUNTRY_RACE.maxSeaKm in src/core/config.ts);
 * - names: English and French names from Intl, plus a few common aliases.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { geoArea, geoCentroid } from 'd3-geo';
import type { Feature, LineString, MultiPolygon } from 'geojson';
import { feature, merge } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { distanceKm } from '../src/core/geo';
import type { CountriesFile, CountryRow } from '../src/data/countries';

const OUT = 'src/data/countries.json';
const MAX_SEA_KM = 600;
const EARTH_AREA_KM2 = 4 * Math.PI * 6371 ** 2;

/** Natural Earth features whose name does not match the Intl English name. Null: left out. */
const BY_NAME: Record<string, string | null> = {
  Vatican: 'VA',
  'Marshall Is.': 'MH',
  'N. Mariana Is.': 'MP',
  'U.S. Virgin Is.': 'VI',
  'United States of America': 'US',
  'S. Geo. and the Is.': 'GS',
  'Br. Indian Ocean Ter.': 'IO',
  'Saint Helena': 'SH',
  'Pitcairn Is.': 'PN',
  'Falkland Is.': 'FK',
  'Cayman Is.': 'KY',
  'British Virgin Is.': 'VG',
  'Turks and Caicos Is.': 'TC',
  Turkey: 'TR',
  'Trinidad and Tobago': 'TT',
  'S. Sudan': 'SS',
  Somaliland: 'SO',
  'Solomon Is.': 'SB',
  'São Tomé and Principe': 'ST',
  'St. Vin. and Gren.': 'VC',
  'Saint Lucia': 'LC',
  'St. Kitts and Nevis': 'KN',
  'Cook Is.': 'CK',
  'W. Sahara': 'EH',
  Macedonia: 'MK',
  Palestine: 'PS',
  'St. Pierre and Miquelon': 'PM',
  'Wallis and Futuna Is.': 'WF',
  'Fr. Polynesia': 'PF',
  'Fr. S. Antarctic Lands': 'TF',
  Åland: 'AX',
  'Eq. Guinea': 'GQ',
  'Dominican Rep.': 'DO',
  'Faeroe Is.': 'FO',
  'N. Cyprus': 'CY',
  'Dem. Rep. Congo': 'CD',
  Congo: 'CG',
  Macao: 'MO',
  'Hong Kong': 'HK',
  'Central African Rep.': 'CF',
  'Cabo Verde': 'CV',
  Myanmar: 'MM',
  'Bosnia and Herz.': 'BA',
  'Heard I. and McDonald Is.': 'HM',
  'Ashmore and Cartier Is.': 'AU',
  'Antigua and Barb.': 'AG',
  Kosovo: 'XK',
  'Indian Ocean Ter.': 'AU',
  'Siachen Glacier': null,
};

/** Accepted input besides the Intl English and French names (normalized later). */
const ALIASES: Record<string, string[]> = {
  US: ['USA', 'US', 'Etats-Unis', 'Etats-Unis d’Amérique', 'Amérique', 'America', 'United States of America'],
  GB: ['UK', 'Angleterre', 'England', 'Grande-Bretagne', 'Great Britain', 'Britain', 'Royaume Uni'],
  NL: ['Hollande', 'Holland', 'Pays Bas'],
  CD: ['RDC', 'DRC', 'Congo-Kinshasa', 'République démocratique du Congo', 'Democratic Republic of the Congo', 'Zaïre'],
  CG: ['Congo', 'Congo-Brazzaville', 'République du Congo', 'Republic of the Congo'],
  CZ: ['Tchéquie', 'République tchèque', 'Czech Republic'],
  KR: ['Corée du Sud', 'South Korea', 'Corée'],
  KP: ['Corée du Nord', 'North Korea'],
  CI: ['Côte d’Ivoire', 'Côte d\'Ivoire', 'Ivory Coast'],
  MM: ['Birmanie', 'Burma'],
  MK: ['Macédoine', 'Macedonia', 'Macédoine du Nord'],
  SZ: ['Swaziland', 'Eswatini'],
  TR: ['Turquie', 'Turkey', 'Türkiye'],
  RU: ['Russie', 'Russia', 'Fédération de Russie'],
  VA: ['Vatican', 'Saint-Siège'],
  BA: ['Bosnie', 'Bosnia'],
  AE: ['Emirats', 'UAE', 'EAU'],
  CF: ['Centrafrique', 'RCA'],
  TL: ['Timor oriental', 'East Timor'],
  PS: ['Palestine'],
  CV: ['Cap-Vert', 'Cape Verde'],
};

const require = createRequire(import.meta.url);
const topo = JSON.parse(readFileSync(require.resolve('world-atlas/countries-50m.json'), 'utf8')) as Topology<{
  countries: GeometryCollection<{ name: string }>;
}>;
const geoms = topo.objects.countries.geometries;

const intlEn = new Intl.DisplayNames(['en'], { type: 'region' });
const intlFr = new Intl.DisplayNames(['fr'], { type: 'region' });
const simple = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
/** Codes Intl still names but that are not current countries (Metropolitan France, USSR, Yugoslavia…). */
const NOT_CURRENT = new Set(['FX', 'SU', 'UK', 'YU', 'TP', 'ZR', 'DD', 'CS', 'BU', 'NT', 'AN', 'QO', 'EU', 'EZ', 'UN', 'DY', 'HV', 'NH', 'RH', 'VD', 'YD']);
const byEnglish = new Map<string, string>();
for (let a = 65; a < 91; a++) {
  for (let b = 65; b < 91; b++) {
    const code = String.fromCharCode(a, b);
    const name = intlEn.of(code);
    if (!name || name === code || NOT_CURRENT.has(code) || code.startsWith('X') && code !== 'XK') continue;
    if (!byEnglish.has(simple(name))) byEnglish.set(simple(name), code);
  }
}

// Country code of every Natural Earth geometry.
const codeOf: (string | null)[] = geoms.map((g) => {
  const name = (g.properties as { name?: string } | undefined)?.name ?? '';
  if (name in BY_NAME) return BY_NAME[name] ?? null;
  const code = byEnglish.get(simple(name));
  if (!code) throw new Error(`No country code for "${name}"`);
  return code;
});
const codes = [...new Set(codeOf.filter((c): c is string => c !== null))].sort();

// Polygons of every country, as lists of arc indexes (a negative index ~i is arc i reversed).
type Arcs = number[][];
const arcIndex = (i: number) => (i < 0 ? ~i : i);
const polygons: { code: string; rings: Arcs }[] = [];
geoms.forEach((g, i) => {
  const code = codeOf[i];
  if (!code) return;
  const geo = g as unknown as { type: string; arcs: Arcs | Arcs[] };
  if (geo.type === 'Polygon') polygons.push({ code, rings: geo.arcs as Arcs });
  else if (geo.type === 'MultiPolygon') for (const rings of geo.arcs as Arcs[]) polygons.push({ code, rings });
});
const arcUse = new Map<number, number>();
for (const p of polygons) for (const ring of p.rings) for (const a of ring) arcUse.set(arcIndex(a), (arcUse.get(arcIndex(a)) ?? 0) + 1);
const arcCoords = new Map<number, [number, number][]>();
const coordsOf = (a: number) => {
  let c = arcCoords.get(a);
  if (!c) {
    const line = feature(topo, { type: 'LineString', arcs: [a] } as never) as unknown as Feature<LineString>;
    c = line.geometry.coordinates as [number, number][];
    arcCoords.set(a, c);
  }
  return c;
};
const polygonPoints = (p: { rings: Arcs }) => p.rings.flatMap((ring) => ring.flatMap((a) => coordsOf(arcIndex(a))));

/**
 * Overseas parts far from the main territory (French Guiana, Réunion, Hawaii, the Caribbean
 * Netherlands…) are left out of the links: otherwise a jump to France would also reach South
 * America and the Indian Ocean. A part is kept when a chain of parts, each within
 * OVERSEAS_HOP_KM of the next, links it to the country's biggest part.
 */
const OVERSEAS_HOP_KM = 1000;
const kept = new Set<number>();
for (const code of codes) {
  const own = polygons.flatMap((p, i) => (p.code === code ? [i] : []));
  const samples = new Map(own.map((i) => [i, polygonPoints(polygons[i]!).filter((_, k) => k % 5 === 0)]));
  const biggest = own.reduce((best, i) => (samples.get(i)!.length > samples.get(best)!.length ? i : best), own[0]!);
  const near = (i: number, j: number) =>
    samples.get(i)!.some(([lon1, lat1]) => samples.get(j)!.some(([lon2, lat2]) => distanceKm(lat1, lon1, lat2, lon2) <= OVERSEAS_HOP_KM));
  const queue = [biggest];
  kept.add(biggest);
  while (queue.length > 0) {
    const i = queue.pop()!;
    for (const j of own) if (!kept.has(j) && near(i, j)) (kept.add(j), queue.push(j));
  }
}

// Land neighbours: kept parts of two countries sharing an arc.
const land = new Map<string, Set<string>>(codes.map((c) => [c, new Set()]));
{
  const arcOwners = new Map<number, Set<string>>();
  for (const i of kept) {
    for (const ring of polygons[i]!.rings) {
      for (const a of ring) {
        const set = arcOwners.get(arcIndex(a)) ?? new Set();
        set.add(polygons[i]!.code);
        arcOwners.set(arcIndex(a), set);
      }
    }
  }
  for (const owners of arcOwners.values()) for (const x of owners) for (const y of owners) if (x !== y) land.get(x)!.add(y);
}

// Coast points of kept parts (arcs used once), thinned to a 0.1° grid, then the shortest
// distance between the coasts of any two countries.
const points: { code: string; lat: number; lon: number }[] = [];
{
  const seen = new Set<string>();
  for (const i of kept) {
    const { code, rings } = polygons[i]!;
    for (const ring of rings) {
      for (const a of ring) {
        if (arcUse.get(arcIndex(a)) !== 1) continue;
        for (const [lon, lat] of coordsOf(arcIndex(a))) {
          const key = `${code}:${Math.round(lat * 10)}:${Math.round(lon * 10)}`;
          if (seen.has(key)) continue;
          seen.add(key);
          points.push({ code, lat, lon });
        }
      }
    }
  }
}
const cells = new Map<string, typeof points>();
const cellKey = (lat: number, lon: number) => `${Math.floor(lat)}:${Math.floor(((lon % 360) + 540) % 360) - 180}`;
for (const p of points) {
  const k = cellKey(p.lat, p.lon);
  const cell = cells.get(k);
  if (cell) cell.push(p);
  else cells.set(k, [p]);
}
const sea = new Map<string, Map<string, number>>(codes.map((c) => [c, new Map()]));
const latSpan = Math.ceil(MAX_SEA_KM / 111);
for (const p of points) {
  const lonSpan = Math.min(180, Math.ceil(latSpan / Math.max(0.05, Math.cos((p.lat * Math.PI) / 180))));
  for (let dLat = -latSpan; dLat <= latSpan; dLat++) {
    for (let dLon = -lonSpan; dLon <= lonSpan; dLon++) {
      const cell = cells.get(cellKey(p.lat + dLat, p.lon + dLon));
      if (!cell) continue;
      for (const q of cell) {
        if (q.code <= p.code) continue;
        const d = distanceKm(p.lat, p.lon, q.lat, q.lon);
        if (d > MAX_SEA_KM) continue;
        const prev = sea.get(p.code)!.get(q.code);
        if (prev === undefined || d < prev) {
          sea.get(p.code)!.set(q.code, d);
          sea.get(q.code)!.set(p.code, d);
        }
      }
    }
  }
}

const rows: CountryRow[] = codes.map((code) => {
  const idx = codeOf.flatMap((c, i) => (c === code ? [i] : []));
  const shape = merge(topo, idx.map((i) => geoms[i]!) as never) as MultiPolygon;
  const f: Feature<MultiPolygon> = { type: 'Feature', properties: {}, geometry: shape };
  // Centroid of the main territory only (kept parts), so that France is centred on Europe.
  const main = merge(
    topo,
    [...kept].filter((i) => polygons[i]!.code === code).map((i) => ({ type: 'Polygon', arcs: polygons[i]!.rings })) as never,
  ) as MultiPolygon;
  const [lon, lat] = geoCentroid({ type: 'Feature', properties: {}, geometry: main });
  const en = intlEn.of(code) ?? code;
  const fr = intlFr.of(code) ?? en;
  const names = [...new Set([en, fr, ...(ALIASES[code] ?? [])])];
  const seaLinks: Record<string, number> = {};
  for (const [other, km] of [...sea.get(code)!].sort(([a], [b]) => a.localeCompare(b))) {
    if (!land.get(code)!.has(other)) seaLinks[other] = Math.round(km);
  }
  return {
    code,
    names,
    lat: Math.round(lat * 100) / 100,
    lon: Math.round(lon * 100) / 100,
    areaKm2: Math.round(Math.min(geoArea(f), 4 * Math.PI - geoArea(f)) * (EARTH_AREA_KM2 / (4 * Math.PI))),
    land: [...land.get(code)!].sort(),
    sea: seaLinks,
  };
});

const file: CountriesFile = {
  version: 1,
  source: 'Natural Earth 1:50m countries (public domain), via the world-atlas npm package',
  numericToCode: Object.fromEntries(
    geoms.flatMap((g, i) => {
      const code = codeOf[i];
      return code ? [[String(g.id ?? (g.properties as { name?: string } | undefined)?.name), code]] : [];
    }),
  ),
  countries: rows,
};
writeFileSync(OUT, `${JSON.stringify(file)}\n`);
console.log(`Wrote ${rows.length} countries to ${OUT}`);
