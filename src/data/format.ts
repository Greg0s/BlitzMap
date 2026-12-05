import type { City, Continent } from '../core/types';

/** One row of public/data/cities.json: name, lat, lon, country, population, continent, alternate names joined by "|". */
export type CityRow = [string, number, number, string, number, Continent | '', string];

export interface CitiesFile {
  version: 1;
  source: string;
  license: string;
  cities: CityRow[];
}

export function parseCities(file: CitiesFile): City[] {
  return file.cities.map(([name, lat, lon, country, population, continent, alts], id) => ({
    id,
    name,
    lat,
    lon,
    country,
    population,
    continent: continent || null,
    altNames: alts ? alts.split('|') : [],
  }));
}
