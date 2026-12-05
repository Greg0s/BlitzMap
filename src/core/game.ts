import type { CityDb } from './cityDb';
import { DIFFICULTIES } from './config';
import { distanceKm } from './geo';
import { baseRadiusKm, radiusAtKm } from './radius';
import type { City, DifficultyId, JokerId } from './types';

export interface GameSetup {
  startId: number;
  targetId: number;
  par: number;
  difficulty: DifficultyId;
  /** Country mode: only this country's cities are accepted (ISO alpha-2). Absent or null: whole world. */
  country?: string | null;
  /** How the player moves: typing names (default) or picking one of the offered cities (src/core/pick.ts). */
  input?: InputMode;
}

export type InputMode = 'type' | 'pick';

export interface GameState {
  setup: GameSetup;
  /** Visited city ids, starting with the start city. */
  route: number[];
  startedAtMs: number;
  /** When the current circle started growing. */
  legStartedAtMs: number;
  finishedAtMs: number | null;
  errors: number;
  /** Jokers used so far, in order. */
  jokers: JokerUse[];
  /** Seconds added to the clock by jokers. */
  penaltySeconds: number;
}

export interface JokerUse {
  id: JokerId;
  /** Route length when the joker was used: radar and letter hints last while it does not change. */
  leg: number;
  /** City the hint or the jump points to (letter and jump jokers). */
  cityId?: number;
}

export type SubmitResult =
  | { kind: 'empty' }
  | { kind: 'unknown' }
  | { kind: 'visited'; city: City }
  | { kind: 'out_of_country'; city: City }
  | { kind: 'out_of_range'; city: City; missingKm: number }
  | { kind: 'jump'; city: City }
  | { kind: 'win'; city: City };

export type MoveResult = Extract<SubmitResult, { kind: 'jump' | 'win' }>;

export function newGame(setup: GameSetup, nowMs: number): GameState {
  return {
    setup,
    route: [setup.startId],
    startedAtMs: nowMs,
    legStartedAtMs: nowMs,
    finishedAtMs: null,
    errors: 0,
    jokers: [],
    penaltySeconds: 0,
  };
}

/** Whether a city can be part of this game's route (country mode keeps the country's cities only). */
export function isCityAllowed(setup: GameSetup, city: City): boolean {
  const country = setup.country ?? null;
  return country === null || city.country === country;
}

/** Clock shown to the player and used for the score: real time plus joker penalties. */
export function elapsedSeconds(state: GameState, nowMs: number): number {
  return ((state.finishedAtMs ?? nowMs) - state.startedAtMs) / 1000 + state.penaltySeconds;
}

/** Moves the player to a city: a jump, or the win when it is the target. Does not check the circle. */
export function moveTo(state: GameState, city: City, nowMs: number): { state: GameState; result: MoveResult } {
  const route = [...state.route, city.id];
  if (city.id === state.setup.targetId) {
    return { state: { ...state, route, finishedAtMs: nowMs }, result: { kind: 'win', city } };
  }
  return { state: { ...state, route, legStartedAtMs: nowMs }, result: { kind: 'jump', city } };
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

  const allowed = fresh.filter((c) => isCityAllowed(state.setup, c));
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

  return moveTo(state, chosen.city, nowMs);
}
