import type { CityDb } from './cityDb';
import { JOKERS } from './config';
import { currentCityId, currentRadiusKm, isCityAllowed, moveTo, type GameState, type MoveResult } from './game';
import { distanceKm } from './geo';
import type { City, JokerId } from './types';

export type JokerResult =
  /** No use left, game over, or hint already shown on this leg. Nothing is charged. */
  | { kind: 'unavailable' }
  /** No unvisited city in the circle yet. Nothing is charged. */
  | { kind: 'no_city' }
  | { kind: 'radar' }
  | { kind: 'letter'; city: City; letter: string }
  | MoveResult;

/** Unvisited cities of the game inside the current circle, most populous first. */
export function reachableCities(db: CityDb, state: GameState, nowMs: number): City[] {
  const here = db.get(currentCityId(state));
  const visited = new Set(state.route);
  return db
    .within(here.lat, here.lon, currentRadiusKm(db, state, nowMs))
    .filter((c) => !visited.has(c.id) && isCityAllowed(state.setup, c))
    .sort((a, b) => b.population - a.population || a.id - b.id);
}

/**
 * Best city to jump to: the target when it is in the circle, otherwise the most populous of the
 * JOKERS.bestCandidates reachable cities closest to the target (a known name that gets closer).
 */
export function bestCity(db: CityDb, state: GameState, nowMs: number): City | null {
  const reachable = reachableCities(db, state, nowMs);
  const target = db.get(state.setup.targetId);
  if (reachable.some((c) => c.id === target.id)) return target;
  const toTarget = (c: City) => distanceKm(c.lat, c.lon, target.lat, target.lon);
  const closest = [...reachable].sort((a, b) => toTarget(a) - toTarget(b) || a.id - b.id).slice(0, JOKERS.bestCandidates);
  return closest.reduce<City | null>((a, b) => (a === null || b.population > a.population ? b : a), null);
}

export function jokersLeft(state: GameState, id: JokerId): number {
  return JOKERS.uses[id] - state.jokers.filter((j) => j.id === id).length;
}

/** The joker of this kind used on the current leg, if any (radar and letter hints last one leg). */
export function activeJoker(state: GameState, id: 'radar' | 'letter') {
  return state.jokers.find((j) => j.id === id && j.leg === state.route.length) ?? null;
}

/** Cities shown by an active radar: reachable cities, capped at JOKERS.radarMaxDots. */
export function radarCities(db: CityDb, state: GameState, nowMs: number): City[] {
  if (!activeJoker(state, 'radar') || state.finishedAtMs !== null) return [];
  return reachableCities(db, state, nowMs).slice(0, JOKERS.radarMaxDots);
}

/** First letter of a name, as the player would type it (accents kept, uppercase). */
export function firstLetter(name: string): string {
  return [...name.trim()][0]?.toLocaleUpperCase() ?? '';
}

/** Whether the joker can be used now (uses left, game running, hint not already shown on this leg). */
export function canUseJoker(state: GameState, id: JokerId): boolean {
  if (state.finishedAtMs !== null || jokersLeft(state, id) <= 0) return false;
  return id === 'jump' || activeJoker(state, id) === null;
}

/** Uses a joker. Pure: returns a new state. Charges JOKERS.costSeconds only when the joker does something. */
export function playJoker(
  db: CityDb,
  state: GameState,
  id: JokerId,
  nowMs: number,
): { state: GameState; result: JokerResult } {
  if (!canUseJoker(state, id)) return { state, result: { kind: 'unavailable' } };
  const leg = state.route.length;
  const charge = (cityId?: number): GameState => ({
    ...state,
    jokers: [...state.jokers, cityId === undefined ? { id, leg } : { id, leg, cityId }],
    penaltySeconds: state.penaltySeconds + JOKERS.costSeconds[id],
  });

  if (id === 'radar') {
    if (reachableCities(db, state, nowMs).length === 0) return { state, result: { kind: 'no_city' } };
    return { state: charge(), result: { kind: 'radar' } };
  }
  const city = bestCity(db, state, nowMs);
  if (!city) return { state, result: { kind: 'no_city' } };
  if (id === 'letter') return { state: charge(city.id), result: { kind: 'letter', city, letter: firstLetter(city.name) } };
  return moveTo(charge(city.id), city, nowMs);
}
