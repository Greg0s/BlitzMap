import type { CityDb } from './cityDb';
import { AUTOCOMPLETE, DIFFICULTIES } from './config';
import type { GameState } from './game';
import { reachableCities } from './jokers';
import { normalizeName } from './normalize';
import type { City } from './types';

export interface Suggestion {
  city: City;
  /** The name that matched the input: the main name, or an alternate name (e.g. "Varsovie" for Warszawa). */
  label: string;
  /** True when only an alternate name matched: the UI then also shows the main name. */
  viaAltName: boolean;
}

/**
 * Autocomplete (difficulties with `autocomplete` only): cities inside the circle whose main or alternate
 * name starts with the input. Main-name matches come first, then alternate-name matches (GeoNames
 * alternate names are noisy), each most populous first. Never suggests a city outside the circle.
 */
export function suggestCities(db: CityDb, state: GameState, input: string, nowMs: number): Suggestion[] {
  if (!DIFFICULTIES[state.setup.difficulty].autocomplete || state.finishedAtMs !== null) return [];
  const prefix = normalizeName(input);
  if (prefix.length < AUTOCOMPLETE.minChars) return [];
  const main: Suggestion[] = [];
  const alt: Suggestion[] = [];
  for (const city of reachableCities(db, state, nowMs)) {
    if (normalizeName(city.name).startsWith(prefix)) main.push({ city, label: city.name, viaAltName: false });
    else {
      const label = city.altNames.find((n) => normalizeName(n).startsWith(prefix));
      if (label !== undefined) alt.push({ city, label, viaAltName: true });
    }
  }
  // Same label twice would submit the same name: keep the first one only.
  const seen = new Set<string>();
  const out = [...main, ...alt].filter((s) => {
    const key = normalizeName(s.label);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return out.slice(0, AUTOCOMPLETE.maxSuggestions);
}
