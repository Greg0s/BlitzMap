import { CountryGraph } from '../core/countryRace';
import { COUNTRY_RACE } from '../core/config';
import data from '../data/countries.json';
import { parseCountries, type CountriesFile } from '../data/countries';

const file = data as CountriesFile;

/** Country graph of the "country to country" mode, built once. */
export const countryGraph = new CountryGraph(parseCountries(file), COUNTRY_RACE.maxSeaKm);

/** Country code of a Natural Earth feature (world-atlas), or null. */
export function featureCountry(id: string | number | undefined, name: string | undefined): string | null {
  return file.numericToCode[String(id ?? name)] ?? null;
}

/** Flag emoji of an ISO alpha-2 code. */
export function flag(code: string): string {
  if (!/^[A-Z]{2}$/.test(code) || code === 'XK') return '';
  return String.fromCodePoint(...[...code].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}
