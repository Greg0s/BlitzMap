export type Continent = 'EU' | 'AF' | 'AS' | 'AM' | 'OC';

export interface City {
  /** Index in the database, stable for one data file. */
  id: number;
  name: string;
  lat: number;
  lon: number;
  /** ISO 3166-1 alpha-2 country code. */
  country: string;
  population: number;
  continent: Continent | null;
  /** Alternate names (Latin script) accepted as input. */
  altNames: string[];
  /** Display names by UI language; absent in test fixtures, where the name is shown. */
  labels?: { en: string; fr: string };
}

export type DifficultyId = 'easy' | 'normal' | 'hard';
