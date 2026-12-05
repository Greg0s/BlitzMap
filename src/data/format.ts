import type { City, Continent } from '../core/types';

/**
 * One row of public/data/cities.json: name, lat, lon, country, population, continent,
 * alternate names joined by "|", English display name ("" if same as name), French display name ("" if same as English).
 */
export type CityRow = [string, number, number, string, number, Continent | '', string, string?, string?];

export interface CitiesFile {
  version: 2;
  source: string;
  license: string;
  cities: CityRow[];
}

export function parseCities(file: CitiesFile): City[] {
  return file.cities.map(([name, lat, lon, country, population, continent, alts, en, fr], id) => ({
    id,
    name,
    lat,
    lon,
    country,
    population,
    continent: continent || null,
    altNames: alts ? alts.split('|') : [],
    labels: { en: en || name, fr: fr || en || name },
  }));
}
