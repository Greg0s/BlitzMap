import { CityDb } from './cityDb';
import type { City } from './types';

/** Builds a test database. Cities on the equator: 1° of longitude ≈ 111.2 km. */
export function makeDb(cities: Array<Partial<City> & { name: string; lat: number; lon: number }>, referencePopulation = 15_000) {
  return new CityDb(
    cities.map((c, id) => ({
      id,
      country: 'XX',
      population: 20_000,
      continent: 'EU',
      altNames: [],
      ...c,
    })),
    referencePopulation,
  );
}

/**
 * Dense reference cities (pop 20 000) every 0.05° along lat 0.05, so that every base radius
 * nearby hits the 40 km minimum.
 */
export function refBand(lonFrom: number, lonTo: number) {
  const out = [];
  for (let lon = lonFrom; lon <= lonTo + 1e-9; lon += 0.05) {
    out.push({ name: `Ref${out.length}`, lat: 0.05, lon: Math.round(lon * 100) / 100, population: 20_000 });
  }
  return out;
}
