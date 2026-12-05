import { COUNTRY_RACE } from './config';
import { normalizeName } from './normalize';
import { hashString, mulberry32 } from './random';
import type { InputMode } from './game';
import type { DifficultyId } from './types';

/** A country of the "country to country" mode. */
export interface Country {
  /** ISO 3166-1 alpha-2 code. */
  code: string;
  /** Accepted names (any language); the first ones are the display names. */
  names: string[];
  lat: number;
  lon: number;
  areaKm2: number;
  /** Countries sharing a land border. */
  land: string[];
  /** Countries without a land border: code → shortest coast-to-coast distance in km. */
  sea: Record<string, number>;
}

/** Neighbour graph: land borders, plus sea crossings up to a maximum distance. */
export class CountryGraph {
  readonly countries: ReadonlyMap<string, Country>;
  private links = new Map<string, Map<string, 'land' | 'sea'>>();
  private byKey = new Map<string, string[]>();

  constructor(countries: readonly Country[], maxSeaKm: number = COUNTRY_RACE.maxSeaKm) {
    this.countries = new Map(countries.map((c) => [c.code, c]));
    const link = (a: string, b: string, kind: 'land' | 'sea') => {
      if (!this.countries.has(a) || !this.countries.has(b) || a === b) return;
      for (const [x, y] of [[a, b], [b, a]] as const) {
        let m = this.links.get(x);
        if (!m) this.links.set(x, (m = new Map()));
        if (m.get(y) !== 'land') m.set(y, kind);
      }
    };
    for (const c of countries) {
      for (const n of c.land) link(c.code, n, 'land');
      for (const [n, km] of Object.entries(c.sea)) if (km <= maxSeaKm) link(c.code, n, 'sea');
      for (const key of new Set(c.names.map(normalizeName).filter(Boolean))) {
        const list = this.byKey.get(key);
        if (list) list.push(c.code);
        else this.byKey.set(key, [c.code]);
      }
    }
  }

  get(code: string): Country {
    const c = this.countries.get(code);
    if (!c) throw new Error(`Unknown country ${code}`);
    return c;
  }

  /** Codes of the countries whose name matches the input. */
  findByName(input: string): string[] {
    return this.byKey.get(normalizeName(input)) ?? [];
  }

  /** How two countries are linked, or null. */
  link(a: string, b: string): 'land' | 'sea' | null {
    return this.links.get(a)?.get(b) ?? null;
  }

  neighbours(code: string): string[] {
    return [...(this.links.get(code)?.keys() ?? [])];
  }

  /** Fewest jumps from one country to another (target included), or null if unreachable. */
  distance(from: string, to: string, maxJumps = 40): number | null {
    if (from === to) return 0;
    const seen = new Set([from]);
    let frontier = [from];
    for (let depth = 1; depth <= maxJumps && frontier.length > 0; depth++) {
      const next: string[] = [];
      for (const code of frontier) {
        for (const n of this.neighbours(code)) {
          if (n === to) return depth;
          if (!seen.has(n)) {
            seen.add(n);
            next.push(n);
          }
        }
      }
      frontier = next;
    }
    return null;
  }
}

export interface CountryRaceSetup {
  start: string;
  target: string;
  par: number;
  difficulty: DifficultyId;
  /** Typing names (default) or picking one of the offered neighbours. */
  input?: InputMode;
}

export interface CountryRaceState {
  setup: CountryRaceSetup;
  /** Visited country codes, starting with the start country. */
  route: string[];
  startedAtMs: number;
  finishedAtMs: number | null;
  errors: number;
}

export type CountryRaceResult =
  | { kind: 'empty' }
  | { kind: 'unknown' }
  | { kind: 'visited'; code: string }
  | { kind: 'not_neighbour'; code: string }
  | { kind: 'jump'; code: string; by: 'land' | 'sea' }
  | { kind: 'win'; code: string; by: 'land' | 'sea' };

export function newCountryRace(setup: CountryRaceSetup, nowMs: number): CountryRaceState {
  return { setup, route: [setup.start], startedAtMs: nowMs, finishedAtMs: null, errors: 0 };
}

export const currentCountry = (state: CountryRaceState) => state.route[state.route.length - 1] ?? state.setup.start;

/** Applies one typed country name. Pure: returns a new state. */
export function submitCountry(
  graph: CountryGraph,
  state: CountryRaceState,
  input: string,
  nowMs: number,
): { state: CountryRaceState; result: CountryRaceResult } {
  if (state.finishedAtMs !== null || !input.trim()) return { state, result: { kind: 'empty' } };
  const fail = (result: CountryRaceResult) => ({ state: { ...state, errors: state.errors + 1 }, result });

  const matches = graph.findByName(input);
  if (matches.length === 0) return fail({ kind: 'unknown' });
  const visited = new Set(state.route);
  const fresh = matches.filter((c) => !visited.has(c));
  if (fresh.length === 0) return fail({ kind: 'visited', code: matches[0]! });

  const here = currentCountry(state);
  const reachable = fresh.filter((c) => graph.link(here, c) !== null);
  if (reachable.length === 0) return fail({ kind: 'not_neighbour', code: fresh[0]! });

  // Homonyms (e.g. "Congo"): the target wins, otherwise the first reachable match.
  const code = reachable.includes(state.setup.target) ? state.setup.target : reachable[0]!;
  const by = graph.link(here, code)!;
  const route = [...state.route, code];
  if (code === state.setup.target) {
    return { state: { ...state, route, finishedAtMs: nowMs }, result: { kind: 'win', code, by } };
  }
  return { state: { ...state, route }, result: { kind: 'jump', code, by } };
}

/** Deterministic start/target pair for a seed, with a par in the difficulty's range when possible. */
export function generateCountryRace(graph: CountryGraph, seed: string, difficulty: DifficultyId): CountryRaceSetup {
  const rand = mulberry32(hashString(seed));
  const [minPar, maxPar] = COUNTRY_RACE.par[difficulty];
  const pool = [...graph.countries.values()]
    .filter((c) => c.areaKm2 >= COUNTRY_RACE.minAreaKm2 && graph.neighbours(c.code).length > 0)
    .map((c) => c.code)
    .sort();
  if (pool.length < 2) throw new Error('Not enough countries');
  let fallback: CountryRaceSetup | null = null;
  for (let i = 0; i < COUNTRY_RACE.maxAttempts; i++) {
    const start = pool[Math.floor(rand() * pool.length)]!;
    const target = pool[Math.floor(rand() * pool.length)]!;
    if (start === target) continue;
    const par = graph.distance(start, target, maxPar + 2);
    if (par === null) continue;
    const setup = { start, target, par, difficulty };
    if (par >= minPar && par <= maxPar) return setup;
    const mid = (minPar + maxPar) / 2;
    if (!fallback || Math.abs(par - mid) < Math.abs(fallback.par - mid)) fallback = setup;
  }
  if (fallback) return fallback;
  throw new Error('Could not generate a country race');
}
