/**
 * Builds public/data/cities.json from the GeoNames cities1000 dump shipped in the
 * `cities-with-1000` npm package (GeoNames, CC BY 4.0).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { normalizeName } from '../src/core/normalize';
import type { Continent } from '../src/core/types';
import type { CitiesFile, CityRow } from '../src/data/format';

const MIN_POPULATION = 5000;
const OUT = 'public/data/cities.json';
const LATIN = /^[\p{Script=Latin}\p{M}\p{N} .'’\-()]+$/u;

const require = createRequire(import.meta.url);
const pkg = require('cities-with-1000') as { file: string };

function continentFromTimezone(tz: string): Continent | '' {
  const [zone = '', place = ''] = tz.split('/');
  switch (zone) {
    case 'Europe':
      return 'EU';
    case 'Africa':
      return 'AF';
    case 'Asia':
      return 'AS';
    case 'America':
      return 'AM';
    case 'Australia':
    case 'Pacific':
      return 'OC';
    case 'Indian':
      return ['Maldives', 'Chagos', 'Christmas', 'Cocos'].includes(place) ? 'AS' : 'AF';
    case 'Atlantic':
      if (['Canary', 'Madeira', 'Azores', 'Faroe', 'Faeroe', 'Reykjavik'].includes(place)) return 'EU';
      if (['Cape_Verde', 'St_Helena'].includes(place)) return 'AF';
      return 'AM';
    default:
      return '';
  }
}

const lines = readFileSync(pkg.file, 'utf8').split('\n');
const rows: CityRow[] = [];
for (const line of lines) {
  const f = line.split('\t');
  if (f.length < 19) continue;
  const [, name = '', ascii = '', alternates = '', lat = '', lon = '', , , country = ''] = f;
  const population = Number(f[14] ?? 0);
  if (!(population >= MIN_POPULATION)) continue;
  const mainKey = normalizeName(name);
  const seen = new Set([mainKey]);
  const alts: string[] = [];
  for (const alt of [ascii, ...alternates.split(',')]) {
    const a = alt.trim();
    if (!a || !LATIN.test(a)) continue;
    const key = normalizeName(a);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    alts.push(a);
  }
  rows.push([
    name,
    Math.round(Number(lat) * 1e4) / 1e4,
    Math.round(Number(lon) * 1e4) / 1e4,
    country,
    population,
    continentFromTimezone(f[17] ?? ''),
    alts.join('|'),
  ]);
}

const file: CitiesFile = {
  version: 1,
  source: 'GeoNames cities1000 (geonames.org), via the cities-with-1000 npm package',
  license: 'CC BY 4.0',
  cities: rows,
};
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(file));
console.log(`Wrote ${rows.length} cities to ${OUT}`);
