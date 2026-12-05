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
}

export type DifficultyId = 'easy' | 'normal' | 'hard';

/** Anti-blocking aids: show the cities in the circle, give a first letter, or jump automatically. */
export type JokerId = 'radar' | 'letter' | 'jump';
