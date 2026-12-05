import type { CityDb } from './cityDb';
import { DAILY, DIFFICULTIES } from './config';
import type { GameSetup } from './game';
import { distanceKm } from './geo';
import { computePar, parRadiusKm } from './par';
import { hashString, mulberry32 } from './random';
import type { City, Continent, DifficultyId } from './types';

export interface ChallengeOptions {
  seed: string;
  difficulty: DifficultyId;
  /** Restrict to one continent; null picks one from the seed. */
  continent: Continent | null;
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
  const continent = opts.continent ?? pickContinent(rand());
  const minPop = opts.minPopulation ?? DAILY.minPopulation;
  const minPar = opts.minPar ?? DAILY.minPar;
  const maxPar = opts.maxPar ?? DAILY.maxPar;
  const difficulty = DIFFICULTIES[opts.difficulty];
  const pool: City[] = db.cities.filter((c) => c.continent === continent && c.population >= minPop);
  if (pool.length < 2) throw new Error(`Not enough cities for continent ${continent}`);

  let fallback: GameSetup | null = null;
  for (let i = 0; i < DAILY.maxAttempts; i++) {
    const start = pool[Math.floor(rand() * pool.length)];
    const target = pool[Math.floor(rand() * pool.length)];
    if (!start || !target || start.id === target.id) continue;
    // Cheap estimate first, so the BFS only runs on plausible pairs.
    const avgRadius = (parRadiusKm(db, start.id, difficulty) + parRadiusKm(db, target.id, difficulty)) / 2;
    const estimate = distanceKm(start.lat, start.lon, target.lat, target.lon) / avgRadius;
    if (estimate < minPar * 0.7 || estimate > maxPar * 1.1) continue;
    const par = computePar(db, start.id, target.id, difficulty, maxPar + 2);
    if (par === null) continue;
    const setup = { startId: start.id, targetId: target.id, par, difficulty: opts.difficulty };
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
