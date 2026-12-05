import type { CityDb } from './cityDb';
import { COUNTRY, RADIUS, type Difficulty } from './config';
import type { City } from './types';

/** Cache per database, then per scope ("*" for the world, else a country code), then per city id. */
const cache = new WeakMap<CityDb, Map<string, Map<number, number>>>();

/**
 * Reference population in country mode: the usual one, lowered for small countries so that
 * their COUNTRY.referenceCities biggest cities still count.
 */
export function countryReferencePopulation(db: CityDb, country: string): number {
  const pops = db.countryPopulations(country);
  const nth = pops[Math.min(COUNTRY.referenceCities, pops.length) - 1] ?? 0;
  return Math.min(RADIUS.referencePopulation, nth);
}

/**
 * Density-based radius before the difficulty factor, in km.
 * With a country, density only counts that country's cities, from countryReferencePopulation up.
 */
export function densityRadiusKm(db: CityDb, city: City, country: string | null = null): number {
  let perDb = cache.get(db);
  if (!perDb) {
    perDb = new Map();
    cache.set(db, perDb);
  }
  const scope = country ?? '*';
  let perScope = perDb.get(scope);
  if (!perScope) {
    perScope = new Map();
    perDb.set(scope, perScope);
  }
  let r = perScope.get(city.id);
  if (r === undefined) {
    r = db.kthReferenceDistance(
      city,
      RADIUS.k,
      country === null ? null : { country, minPopulation: countryReferencePopulation(db, country) },
    );
    perScope.set(city.id, r);
  }
  return r;
}

/** Base radius r0 around a city for a difficulty (and optional country scope), in km. */
export function baseRadiusKm(db: CityDb, city: City, difficulty: Difficulty, country: string | null = null): number {
  const r = densityRadiusKm(db, city, country) * difficulty.radiusFactor;
  return Math.min(RADIUS.maxKm, Math.max(RADIUS.minKm, r));
}

/** Radius after `seconds` of growth, in km. */
export function radiusAtKm(baseKm: number, seconds: number, difficulty: Difficulty): number {
  const t = Math.min(1, Math.max(0, seconds / difficulty.growthSeconds));
  return baseKm * (1 + (difficulty.growthMax - 1) * t);
}
