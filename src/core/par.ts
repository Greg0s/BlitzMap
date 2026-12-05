import type { CityDb } from './cityDb';
import { PAR, type Difficulty } from './config';
import { distanceKm } from './geo';
import { baseRadiusKm, radiusAtKm } from './radius';

/** Reference radius used to compute the par: the radius reached at PAR.growthFraction of growth. */
export function parRadiusKm(db: CityDb, cityId: number, difficulty: Difficulty, country: string | null = null): number {
  const base = baseRadiusKm(db, db.get(cityId), difficulty, country);
  return radiusAtKm(base, difficulty.growthSeconds * PAR.growthFraction, difficulty);
}

/**
 * Fewest jumps (target included) from start to target, assuming the reference radius at every step.
 * With a country, only that country's cities can be used.
 * Returns null when the target cannot be reached within maxJumps.
 */
export function computePar(
  db: CityDb,
  startId: number,
  targetId: number,
  difficulty: Difficulty,
  maxJumps = 25,
  country: string | null = null,
): number | null {
  if (startId === targetId) return 0;
  const target = db.get(targetId);
  const seen = new Set<number>([startId]);
  let frontier = [startId];
  for (let depth = 1; depth <= maxJumps && frontier.length > 0; depth++) {
    const next: number[] = [];
    for (const id of frontier) {
      const c = db.get(id);
      const r = parRadiusKm(db, id, difficulty, country);
      if (distanceKm(c.lat, c.lon, target.lat, target.lon) <= r) return depth;
      for (const n of db.within(c.lat, c.lon, r)) {
        if (!seen.has(n.id) && (country === null || n.country === country)) {
          seen.add(n.id);
          next.push(n.id);
        }
      }
    }
    frontier = next;
  }
  return null;
}
