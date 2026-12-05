import type { CityDb } from './cityDb';
import { DIFFICULTIES } from './config';
import { distanceKm } from './geo';
import { baseRadiusKm, radiusAtKm } from './radius';
import type { City, DifficultyId } from './types';

export interface GameSetup {
  startId: number;
  targetId: number;
  par: number;
  difficulty: DifficultyId;
  /** Country mode: only this country's cities are accepted (ISO alpha-2). Absent or null: whole world. */
  country?: string | null;
}

export interface GameState {
  setup: GameSetup;
  /** Visited city ids, starting with the start city. */
  route: number[];
  startedAtMs: number;
  /** When the current circle started growing. */
  legStartedAtMs: number;
  finishedAtMs: number | null;
  errors: number;
}

export type SubmitResult =
  | { kind: 'empty' }
  | { kind: 'unknown' }
  | { kind: 'visited'; city: City }
  | { kind: 'out_of_country'; city: City }
  | { kind: 'out_of_range'; city: City; missingKm: number }
  | { kind: 'jump'; city: City }
  | { kind: 'win'; city: City };

export function newGame(setup: GameSetup, nowMs: number): GameState {
  return { setup, route: [setup.startId], startedAtMs: nowMs, legStartedAtMs: nowMs, finishedAtMs: null, errors: 0 };
}

export function currentCityId(state: GameState): number {
  return state.route[state.route.length - 1] ?? state.setup.startId;
}

/** Number of jumps made so far (the start city is not a jump). */
export const jumpCount = (state: GameState) => state.route.length - 1;

export function currentRadiusKm(db: CityDb, state: GameState, nowMs: number): number {
  const difficulty = DIFFICULTIES[state.setup.difficulty];
  const base = baseRadiusKm(db, db.get(currentCityId(state)), difficulty, state.setup.country ?? null);
  return radiusAtKm(base, (nowMs - state.legStartedAtMs) / 1000, difficulty);
}

/** Applies one typed city name. Pure: returns a new state. */
export function submit(
  db: CityDb,
  state: GameState,
  input: string,
  nowMs: number,
): { state: GameState; result: SubmitResult } {
  if (state.finishedAtMs !== null) return { state, result: { kind: 'empty' } };
  if (!input.trim()) return { state, result: { kind: 'empty' } };

  const fail = (result: SubmitResult) => ({ state: { ...state, errors: state.errors + 1 }, result });

  const matches = db.findByName(input);
  if (matches.length === 0) return fail({ kind: 'unknown' });

  const visited = new Set(state.route);
  const fresh = matches.filter((c) => !visited.has(c.id));
  if (fresh.length === 0) {
    const city = matches[0];
    return city ? fail({ kind: 'visited', city }) : fail({ kind: 'unknown' });
  }

  const country = state.setup.country ?? null;
  const allowed = country === null ? fresh : fresh.filter((c) => c.country === country);
  if (allowed.length === 0) {
    const city = fresh.reduce((a, b) => (b.population > a.population ? b : a));
    return fail({ kind: 'out_of_country', city });
  }

  const here = db.get(currentCityId(state));
  const radius = currentRadiusKm(db, state, nowMs);
  const withDistance = allowed.map((city) => ({ city, d: distanceKm(here.lat, here.lon, city.lat, city.lon) }));
  const inRange = withDistance.filter((x) => x.d <= radius);

  if (inRange.length === 0) {
    const nearest = withDistance.reduce((a, b) => (b.d < a.d ? b : a));
    return fail({ kind: 'out_of_range', city: nearest.city, missingKm: nearest.d - radius });
  }

  // Homonyms: the target wins if it is in range, otherwise the most populous city in range.
  const target = inRange.find((x) => x.city.id === state.setup.targetId);
  const chosen = target ?? inRange.reduce((a, b) => (b.city.population > a.city.population ? b : a));

  const route = [...state.route, chosen.city.id];
  if (chosen.city.id === state.setup.targetId) {
    return { state: { ...state, route, finishedAtMs: nowMs }, result: { kind: 'win', city: chosen.city } };
  }
  return { state: { ...state, route, legStartedAtMs: nowMs }, result: { kind: 'jump', city: chosen.city } };
}
