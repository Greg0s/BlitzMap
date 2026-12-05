import { distanceKm, kmToDegrees } from './geo';
import { normalizeName } from './normalize';
import type { City } from './types';

/** Uniform 1°×1° grid for "cities within X km" queries. */
class GeoGrid {
  private cells = new Map<number, City[]>();

  constructor(cities: readonly City[]) {
    for (const c of cities) {
      const key = GeoGrid.key(Math.floor(c.lat), Math.floor(c.lon));
      const cell = this.cells.get(key);
      if (cell) cell.push(c);
      else this.cells.set(key, [c]);
    }
  }

  private static key(latCell: number, lonCell: number): number {
    const lon = ((lonCell % 360) + 540) % 360 - 180; // wrap to [-180, 180)
    return (latCell + 90) * 360 + (lon + 180);
  }

  within(lat: number, lon: number, km: number): City[] {
    const dLat = kmToDegrees(km);
    const latMin = Math.max(-90, Math.floor(lat - dLat));
    const latMax = Math.min(89, Math.floor(lat + dLat));
    const out: City[] = [];
    for (let la = latMin; la <= latMax; la++) {
      const cosLat = Math.min(Math.cos(((la) * Math.PI) / 180), Math.cos(((la + 1) * Math.PI) / 180));
      const dLon = cosLat > 1e-6 ? dLat / cosLat : 360;
      const lonSpan = dLon >= 180 ? 360 : Math.ceil(dLon) * 2 + 1;
      const lonStart = lonSpan === 360 ? -180 : Math.floor(lon) - Math.ceil(dLon);
      for (let i = 0; i < lonSpan; i++) {
        const cell = this.cells.get(GeoGrid.key(la, lonStart + i));
        if (!cell) continue;
        for (const c of cell) if (distanceKm(lat, lon, c.lat, c.lon) <= km) out.push(c);
      }
    }
    return out;
  }
}

export class CityDb {
  readonly cities: readonly City[];
  private byKey = new Map<string, City[]>();
  private grid: GeoGrid;
  private refGrid: GeoGrid;
  private popsByCountry = new Map<string, number[]>();

  constructor(cities: readonly City[], referencePopulation: number) {
    this.cities = cities;
    for (const c of cities) {
      const keys = new Set([c.name, ...c.altNames].map(normalizeName).filter(Boolean));
      for (const k of keys) {
        const list = this.byKey.get(k);
        if (list) list.push(c);
        else this.byKey.set(k, [c]);
      }
    }
    this.grid = new GeoGrid(cities);
    this.refGrid = new GeoGrid(cities.filter((c) => c.population >= referencePopulation));
  }

  get(id: number): City {
    const c = this.cities[id];
    if (!c) throw new Error(`Unknown city id ${id}`);
    return c;
  }

  /** All cities whose name or alternate name matches the input. */
  findByName(input: string): City[] {
    return this.byKey.get(normalizeName(input)) ?? [];
  }

  within(lat: number, lon: number, km: number): City[] {
    return this.grid.within(lat, lon, km);
  }

  /**
   * Distance to the k-th nearest reference city (excluding the city itself).
   * World scope: cities at or above the database's reference population.
   * Country scope: that country's cities at or above the given population.
   */
  kthReferenceDistance(city: City, k: number, scope: { country: string; minPopulation: number } | null = null): number {
    for (let km = 50; km <= 20_000; km *= 2) {
      const found = scope
        ? this.grid
            .within(city.lat, city.lon, km)
            .filter((c) => c.id !== city.id && c.country === scope.country && c.population >= scope.minPopulation)
        : this.refGrid.within(city.lat, city.lon, km).filter((c) => c.id !== city.id);
      if (found.length >= k) {
        const d = found.map((c) => distanceKm(city.lat, city.lon, c.lat, c.lon)).sort((a, b) => a - b);
        return d[k - 1] ?? km;
      }
    }
    return 20_000;
  }

  /** Populations of a country's cities, largest first. */
  countryPopulations(country: string): number[] {
    let list = this.popsByCountry.get(country);
    if (!list) {
      list = this.cities.filter((c) => c.country === country).map((c) => c.population).sort((a, b) => b - a);
      this.popsByCountry.set(country, list);
    }
    return list;
  }
}
