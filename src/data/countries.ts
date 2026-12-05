import type { Country } from '../core/countryRace';

/** One country of src/data/countries.json (built by scripts/build-countries.ts). */
export interface CountryRow {
  /** ISO 3166-1 alpha-2 code (XK for Kosovo). */
  code: string;
  /** Accepted names: English, French, then aliases. */
  names: string[];
  /** Centroid. */
  lat: number;
  lon: number;
  areaKm2: number;
  /** Countries sharing a land border. */
  land: string[];
  /** Other countries within reach by sea: code → shortest coast-to-coast distance in km. */
  sea: Record<string, number>;
}

export interface CountriesFile {
  version: 1;
  source: string;
  /** Natural Earth feature id (ISO numeric, or the name when it has none) → country code. */
  numericToCode: Record<string, string>;
  countries: CountryRow[];
}

export function parseCountries(file: CountriesFile): Country[] {
  return file.countries.map((r) => ({ ...r }));
}
