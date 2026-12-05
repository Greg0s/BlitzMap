import type { CityDb } from './cityDb';
import { DIFFICULTIES, PICK } from './config';
import type { CountryGraph, CountryRaceState } from './countryRace';
import { currentCityId, isCityAllowed, moveTo, newGame, type GameSetup, type GameState, type MoveResult } from './game';
import { distanceKm } from './geo';
import { baseRadiusKm } from './radius';
import { hashString, mulberry32 } from './random';
import type { City } from './types';

/**
 * Pick mode: instead of typing a name, the player picks one of PICK.options cities offered at
 * each jump. Exactly one is the best move; every pick is a jump, so the player is never stuck,
 * and a weaker pick only costs extra jumps.
 */
export interface PickOption {
  city: City;
  /** How much closer to the target this city is than the current one, in km (negative: farther). */
  gainKm: number;
  best: boolean;
}

/** Fixed circle of pick mode: the full-grown radius of the difficulty. */
export function pickRadiusKm(db: CityDb, setup: GameSetup, cityId: number): number {
  const difficulty = DIFFICULTIES[setup.difficulty];
  return baseRadiusKm(db, db.get(cityId), difficulty, setup.country ?? null) * difficulty.growthMax;
}

/** Same route, same options: the seed only depends on the race and the route so far. */
const legSeed = (parts: Array<string | number>) => hashString(parts.join(':'));

function shuffle<T>(items: T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Picks n items, each among the first `window` remaining ones (lists are sorted best-known first). */
function draw<T>(items: T[], n: number, rand: () => number, window = 8): T[] {
  const left = [...items];
  const out: T[] = [];
  while (out.length < n && left.length > 0) {
    const i = Math.floor(rand() * Math.min(window, left.length));
    out.push(left.splice(i, 1)[0]!);
  }
  return out;
}

/** Well-known cities of the circle: unvisited, allowed, not too close, spaced out, most populous first. */
function pickPool(db: CityDb, state: GameState, radiusKm: number): City[] {
  const here = db.get(currentCityId(state));
  const visited = new Set(state.route);
  const candidates = db
    .within(here.lat, here.lon, radiusKm)
    .filter((c) => !visited.has(c.id) && isCityAllowed(state.setup, c))
    .sort((a, b) => b.population - a.population || a.id - b.id);
  const far = candidates.filter((c) => distanceKm(here.lat, here.lon, c.lat, c.lon) >= PICK.minJumpShare * radiusKm);
  const pool: City[] = [];
  for (const c of far.length > 0 ? far : candidates) {
    if (pool.length >= PICK.poolSize) break;
    if (pool.some((p) => distanceKm(p.lat, p.lon, c.lat, c.lon) < PICK.spacingShare * radiusKm)) continue;
    pool.push(c);
  }
  return pool;
}

/** The cities offered on the current leg, in display order. Empty when the game is over. */
export function pickOptions(db: CityDb, state: GameState): PickOption[] {
  if (state.finishedAtMs !== null) return [];
  const here = db.get(currentCityId(state));
  const target = db.get(state.setup.targetId);
  const radius = pickRadiusKm(db, state.setup, here.id);
  const d0 = distanceKm(here.lat, here.lon, target.lat, target.lon);
  const gainOf = (c: City) => d0 - distanceKm(c.lat, c.lon, target.lat, target.lon);

  const pool = pickPool(db, state, radius).filter((c) => c.id !== target.id);
  // The best city is a well-known one: the most populous among those that get nearly as close as possible.
  const maxGain = Math.max(...pool.map(gainOf));
  const best =
    d0 <= radius
      ? target
      : (pool.find((c) => gainOf(c) >= PICK.bestGainShare * maxGain) ?? null);
  if (!best) return [];

  const rand = mulberry32(legSeed([state.setup.startId, state.setup.targetId, ...state.route]));
  const others = pool.filter((c) => c.id !== best.id);
  const decoys = others.filter((c) => gainOf(c) <= gainOf(best) - PICK.decoyGapShare * radius);
  const backward = decoys.filter((c) => gainOf(c) < -PICK.backwardShare * radius);
  const sideways = decoys.filter((c) => gainOf(c) >= -PICK.backwardShare * radius);
  const chosen = [...draw(sideways, PICK.sideways, rand), ...draw(backward, PICK.backward, rand)];
  const need = PICK.options - 1;
  // Not enough clear decoys (coasts, borders): fill with the weakest remaining cities.
  for (const list of [decoys, [...others].sort((a, b) => gainOf(a) - gainOf(b))]) {
    for (const c of draw(list.filter((x) => !chosen.includes(x)), need - chosen.length, rand)) chosen.push(c);
  }

  return shuffle([best, ...chosen.slice(0, need)], rand).map((city) => ({
    city,
    gainKm: gainOf(city),
    best: city.id === best.id,
  }));
}

export type PickResult = { kind: 'invalid' } | (MoveResult & { best: City; gainKm: number });

/** Jumps to an offered city. A pick that is not the best one counts as an error. Pure. */
export function pick(db: CityDb, state: GameState, cityId: number, nowMs: number): { state: GameState; result: PickResult } {
  const options = pickOptions(db, state);
  const chosen = options.find((o) => o.city.id === cityId);
  const best = options.find((o) => o.best);
  if (!chosen || !best) return { state, result: { kind: 'invalid' } };
  const base = chosen.best ? state : { ...state, errors: state.errors + 1 };
  const moved = moveTo(base, chosen.city, nowMs);
  return { state: moved.state, result: { ...moved.result, best: best.city, gainKm: chosen.gainKm } };
}

/** Par of pick mode: jumps needed by always picking the best city, or null past PICK.maxPar. */
export function pickPar(db: CityDb, setup: GameSetup): number | null {
  let state = newGame(setup, 0);
  for (let jumps = 1; jumps <= PICK.maxPar; jumps++) {
    const best = pickOptions(db, state).find((o) => o.best);
    if (!best) return null;
    state = moveTo(state, best.city, 0).state;
    if (state.finishedAtMs !== null) return jumps;
  }
  return null;
}

// ------------------------------------------------------------------ country to country

export interface CountryPickOption {
  code: string;
  best: boolean;
}

/**
 * Countries offered on the current leg of a country race: the unvisited neighbour closest to the
 * target (fewest jumps) and up to PICK.options − 1 other neighbours. Visited neighbours come back
 * only when no unvisited one is left.
 */
export function countryPickOptions(graph: CountryGraph, state: CountryRaceState): CountryPickOption[] {
  if (state.finishedAtMs !== null) return [];
  const here = state.route[state.route.length - 1] ?? state.setup.start;
  const visited = new Set(state.route);
  const all = graph.neighbours(here).sort();
  const fresh = all.filter((c) => !visited.has(c));
  const candidates = fresh.length > 0 ? fresh : all.filter((c) => c !== here);
  if (candidates.length === 0) return [];
  const dist = (c: string) => graph.distance(c, state.setup.target) ?? Number.POSITIVE_INFINITY;
  const best = candidates.reduce((a, b) => (dist(b) < dist(a) ? b : a));
  const rand = mulberry32(legSeed([state.setup.start, state.setup.target, ...state.route]));
  const others = draw(
    candidates.filter((c) => c !== best),
    PICK.options - 1,
    rand,
    Number.POSITIVE_INFINITY,
  );
  return shuffle([best, ...others], rand).map((code) => ({ code, best: code === best }));
}

export type CountryPickResult =
  | { kind: 'invalid' }
  | { kind: 'jump' | 'win'; code: string; by: 'land' | 'sea'; best: string };

/** Moves to an offered neighbour. A pick that is not the best one counts as an error. Pure. */
export function pickCountry(
  graph: CountryGraph,
  state: CountryRaceState,
  code: string,
  nowMs: number,
): { state: CountryRaceState; result: CountryPickResult } {
  const options = countryPickOptions(graph, state);
  const chosen = options.find((o) => o.code === code);
  const best = options.find((o) => o.best);
  const here = state.route[state.route.length - 1] ?? state.setup.start;
  const by = graph.link(here, code);
  if (!chosen || !best || !by) return { state, result: { kind: 'invalid' } };
  const errors = state.errors + (chosen.best ? 0 : 1);
  const route = [...state.route, code];
  if (code === state.setup.target) {
    return { state: { ...state, route, errors, finishedAtMs: nowMs }, result: { kind: 'win', code, by, best: best.code } };
  }
  return { state: { ...state, route, errors }, result: { kind: 'jump', code, by, best: best.code } };
}
