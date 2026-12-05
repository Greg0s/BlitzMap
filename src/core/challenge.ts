import type { CityDb } from './cityDb';
import { COUNTRY, DAILY, DIFFICULTIES } from './config';
import type { GameSetup } from './game';
import { distanceKm } from './geo';
import { computePar, parRadiusKm } from './par';
import { hashString, mulberry32 } from './random';
import type { City, Continent, DifficultyId } from './types';

export interface ChallengeOptions {
  seed: string;
  difficulty: DifficultyId;
  /** Restrict to one continent; null picks one from the seed. Ignored in country mode. */
  continent: Continent | null;
  /** Country mode (ISO alpha-2): start, target and every jump stay in this country. */
  country?: string | null;
  minPopulation?: number;
  minPar?: number;
  maxPar?: number;
}

/** Continent weights for seeded picks: small pools (Oceania) come up less often. */
const CONTINENT_WEIGHTS: [Continent, number][] = [
  ['EU', 0.3],
  ['AM', 0.25],
  ['AS', 0.25],
  ['AF', 0.12],
  ['OC', 0.08],
];

function pickContinent(r: number): Continent {
  let acc = 0;
  for (const [c, w] of CONTINENT_WEIGHTS) {
    acc += w;
    if (r < acc) return c;
  }
  return 'EU';
}

/** Deterministic start/target pair for a seed. Same seed and data → same challenge. */
export function generateChallenge(db: CityDb, opts: ChallengeOptions): GameSetup {
  const rand = mulberry32(hashString(opts.seed));
  const country = opts.country ?? null;
  const difficulty = DIFFICULTIES[opts.difficulty];
  let pool: City[];
  let minPar: number;
  let maxPar: number;
  if (country !== null) {
    pool = [];
    const playable = db.countryPopulations(country).length;
    const poolSize = Math.min(COUNTRY.poolMax, Math.max(COUNTRY.poolMin, Math.round(playable * COUNTRY.poolShare)));
    const byPopulation = db.cities
      .filter((c) => c.country === country && c.population >= (opts.minPopulation ?? 0))
      .sort((a, b) => b.population - a.population || a.id - b.id);
    for (const c of byPopulation) {
      if (pool.length >= poolSize) break;
      if (pool.some((p) => distanceKm(p.lat, p.lon, c.lat, c.lon) < COUNTRY.poolSpacingKm)) continue;
      pool.push(c);
    }
    minPar = opts.minPar ?? COUNTRY.minPar;
    maxPar = opts.maxPar ?? COUNTRY.maxPar;
    if (pool.length < 2) throw new Error(`Not enough cities for country ${country}`);
  } else {
    const continent = opts.continent ?? pickContinent(rand());
    const minPop = opts.minPopulation ?? DAILY.minPopulation;
    pool = db.cities.filter((c) => c.continent === continent && c.population >= minPop);
    minPar = opts.minPar ?? DAILY.minPar;
    maxPar = opts.maxPar ?? DAILY.maxPar;
    if (pool.length < 2) throw new Error(`Not enough cities for continent ${continent}`);
  }

  let fallback: GameSetup | null = null;
  for (let i = 0; i < DAILY.maxAttempts; i++) {
    const start = pool[Math.floor(rand() * pool.length)];
    const target = pool[Math.floor(rand() * pool.length)];
    if (!start || !target || start.id === target.id) continue;
    // World scope: cheap estimate first, so the BFS only runs on plausible pairs.
    // Country scope: the pool is small and radii vary a lot inside a country, so every pair gets a BFS.
    if (country === null) {
      const avgRadius = (parRadiusKm(db, start.id, difficulty) + parRadiusKm(db, target.id, difficulty)) / 2;
      const estimate = distanceKm(start.lat, start.lon, target.lat, target.lon) / avgRadius;
      if (estimate < minPar * 0.7 || estimate > maxPar * 1.1) continue;
    }
    const par = computePar(db, start.id, target.id, difficulty, maxPar + 2, country);
    if (par === null) continue;
    const setup: GameSetup = { startId: start.id, targetId: target.id, par, difficulty: opts.difficulty, country };
    if (par >= minPar && par <= maxPar) return setup;
    if (!fallback || Math.abs(par - (minPar + maxPar) / 2) < Math.abs(fallback.par - (minPar + maxPar) / 2)) {
      fallback = setup;
    }
  }
  if (fallback) return fallback;
  throw new Error('Could not generate a challenge');
}

/** Seed of the daily challenge: the UTC date. */
export const dailySeed = (date: Date) => `daily-${date.toISOString().slice(0, 10)}`;

/** Countries offered in country mode: enough playable cities, most cities first. */
export function playableCountries(db: CityDb): { country: string; cities: number }[] {
  const counts = new Map<string, number>();
  for (const c of db.cities) counts.set(c.country, (counts.get(c.country) ?? 0) + 1);
  return [...counts]
    .filter(([, n]) => n >= COUNTRY.minCities)
    .map(([country, cities]) => ({ country, cities }))
    .sort((a, b) => b.cities - a.cities || a.country.localeCompare(b.country));
}
