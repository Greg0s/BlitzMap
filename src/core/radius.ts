import type { CityDb } from './cityDb';
import { RADIUS, type Difficulty } from './config';
import type { City } from './types';

const cache = new WeakMap<CityDb, Map<number, number>>();

/** Density-based radius before the difficulty factor, in km. */
export function densityRadiusKm(db: CityDb, city: City): number {
  let perDb = cache.get(db);
  if (!perDb) {
    perDb = new Map();
    cache.set(db, perDb);
  }
  let r = perDb.get(city.id);
  if (r === undefined) {
    r = db.kthReferenceDistance(city, RADIUS.k);
    perDb.set(city.id, r);
  }
  return r;
}

/** Base radius r0 around a city for a difficulty, in km. */
export function baseRadiusKm(db: CityDb, city: City, difficulty: Difficulty): number {
  const r = densityRadiusKm(db, city) * difficulty.radiusFactor;
  return Math.min(RADIUS.maxKm, Math.max(RADIUS.minKm, r));
}

/** Radius after `seconds` of growth, in km. */
export function radiusAtKm(baseKm: number, seconds: number, difficulty: Difficulty): number {
  const t = Math.min(1, Math.max(0, seconds / difficulty.growthSeconds));
  return baseKm * (1 + (difficulty.growthMax - 1) * t);
}
