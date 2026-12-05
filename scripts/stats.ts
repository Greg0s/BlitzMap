/** Prints radius and par figures on the real data, to tune src/core/config.ts. */
import { readFileSync } from 'node:fs';
import { CityDb } from '../src/core/cityDb';
import { DIFFICULTIES, RADIUS } from '../src/core/config';
import { computePar } from '../src/core/par';
import { baseRadiusKm } from '../src/core/radius';
import { dailySeed, generateChallenge, playableCountries } from '../src/core/challenge';
import { newGame } from '../src/core/game';
import { pickOptions, pickPar } from '../src/core/pick';
import { parseCities, type CitiesFile } from '../src/data/format';

const t0 = performance.now();
const db = new CityDb(parseCities(JSON.parse(readFileSync('public/data/cities.json', 'utf8')) as CitiesFile), RADIUS.referencePopulation);
console.log(`DB: ${db.cities.length} cities in ${Math.round(performance.now() - t0)} ms`);

const pick = (name: string, cc: string) => {
  const c = db.findByName(name).filter((x) => x.country === cc).sort((a, b) => b.population - a.population)[0];
  if (!c) throw new Error(name);
  return c;
};
const normal = DIFFICULTIES.normal;
for (const [n, cc] of [['Paris', 'FR'], ['Lyon', 'FR'], ['Amsterdam', 'NL'], ['Novosibirsk', 'RU'], ['New York City', 'US'], ['Lagos', 'NG'], ['Alice Springs', 'AU'], ['Manaus', 'BR'], ['Reykjavik', 'IS']] as const) {
  console.log(`r0 ${n}: ${Math.round(baseRadiusKm(db, pick(n, cc), normal))} km`);
}
for (const [a, ac, b, bc] of [['Paris', 'FR', 'Marseille', 'FR'], ['Paris', 'FR', 'Berlin', 'DE'], ['Madrid', 'ES', 'Rome', 'IT'], ['Brest', 'FR', 'Strasbourg', 'FR'], ['Chicago', 'US', 'Houston', 'US']] as const) {
  const t = performance.now();
  const par = computePar(db, pick(a, ac).id, pick(b, bc).id, normal);
  console.log(`par ${a} → ${b}: ${par} (${Math.round(performance.now() - t)} ms)`);
}
for (let d = 0; d < 7; d++) {
  const date = new Date(Date.UTC(2026, 11, 5 + d));
  const t = performance.now();
  const s = generateChallenge(db, { seed: dailySeed(date), difficulty: 'normal', continent: null });
  console.log(`${dailySeed(date)}: ${db.get(s.startId).name} (${db.get(s.startId).country}) → ${db.get(s.targetId).name} (${db.get(s.targetId).country}), par ${s.par}, ${Math.round(performance.now() - t)} ms`);
}

console.log(`Country mode: ${playableCountries(db).length} playable countries`);
for (const cc of ['FR', 'DE', 'US', 'JP', 'BE', 'CH', 'IE', 'MA']) {
  const t = performance.now();
  const s = generateChallenge(db, { seed: `country-${cc}`, difficulty: 'normal', continent: null, country: cc });
  console.log(`${cc}: ${db.get(s.startId).name} → ${db.get(s.targetId).name}, par ${s.par}, ${Math.round(performance.now() - t)} ms`);
}

console.log('Pick mode: par and first-leg options');
for (const [label, opts] of [
  ['FR', { country: 'FR' }],
  ['DE', { country: 'DE' }],
  ['US', { country: 'US' }],
  ['BE', { country: 'BE' }],
  ['EU', { continent: 'EU' as const, minPopulation: 200_000, minPar: 3, maxPar: 7 }],
  ['AS', { continent: 'AS' as const, minPopulation: 200_000, minPar: 3, maxPar: 7 }],
] as const) {
  for (const difficulty of ['easy', 'normal', 'hard'] as const) {
    const s = generateChallenge(db, { seed: `pick-${label}`, difficulty, continent: null, ...opts });
    const t = performance.now();
    const par = pickPar(db, s);
    const ms = Math.round(performance.now() - t);
    const options = pickOptions(db, newGame(s, 0))
      .map((o) => `${o.best ? '*' : ''}${o.city.name} ${o.gainKm > 0 ? '+' : ''}${Math.round(o.gainKm)}`)
      .join(', ');
    console.log(`${label} ${difficulty}: ${db.get(s.startId).name} → ${db.get(s.targetId).name}, type par ${s.par}, pick par ${par} (${ms} ms) | ${options}`);
  }
}
