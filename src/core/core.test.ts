import { describe, expect, it } from 'vitest';
import { generateChallenge, playableCountries } from './challenge';
import { COUNTRY, COUNTRY_RACE, DIFFICULTIES, JOKERS, PICK, RADIUS } from './config';
import { CountryGraph, generateCountryRace, newCountryRace, submitCountry, type Country } from './countryRace';
import { makeDb, refBand } from './fixtures';
import { currentRadiusKm, elapsedSeconds, jumpCount, newGame, submit } from './game';
import { bestCity, canUseJoker, firstLetter, jokersLeft, playJoker, radarCities, reachableCities } from './jokers';
import { distanceKm } from './geo';
import { normalizeName } from './normalize';
import { suggestCities } from './suggest';
import { computePar } from './par';
import { countryPickOptions, pick, pickCountry, pickOptions, pickPar, pickRadiusKm } from './pick';
import { baseRadiusKm, radiusAtKm } from './radius';
import { hashString, mulberry32 } from './random';
import { computeScore, golfLabel } from './score';

const normal = DIFFICULTIES.normal;

describe('geo', () => {
  it('computes great-circle distances', () => {
    expect(distanceKm(48.8566, 2.3522, 51.5074, -0.1278)).toBeCloseTo(343.5, 0); // Paris–London
    expect(distanceKm(0, 0, 0, 1)).toBeCloseTo(111.2, 0);
    expect(distanceKm(10, 20, 10, 20)).toBe(0);
  });
});

describe('normalizeName', () => {
  it('ignores case, accents, punctuation and saint abbreviations', () => {
    const key = normalizeName('Saint-Étienne');
    expect(key).toBe('saintetienne');
    expect(normalizeName('st etienne')).toBe(key);
    expect(normalizeName('  SAINT ETIENNE ')).toBe(key);
    expect(normalizeName('Ste-Foy')).toBe('saintefoy');
    expect(normalizeName('Kraków')).toBe('krakow');
    expect(normalizeName('Łódź')).toBe('lodz');
    expect(normalizeName('Straße')).toBe('strasse');
    expect(normalizeName("L'Haÿ-les-Roses")).toBe('lhaylesroses');
  });
});

describe('random', () => {
  it('is deterministic for a seed', () => {
    const a = mulberry32(hashString('2026-12-05'));
    const b = mulberry32(hashString('2026-12-05'));
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });
});

// Reference cities every 0.5° (~55.6 km) along the equator, from lon 0 to 20.
const line = Array.from({ length: 41 }, (_, i) => ({ name: `C${i}`, lat: 0, lon: i * 0.5 }));

describe('radius', () => {
  it('uses the k-th nearest reference city, clamped', () => {
    const db = makeDb(line);
    const mid = db.findByName('C20')[0]!;
    // k = 12 neighbours on a line: the 12th nearest is 6 steps away (both sides).
    expect(baseRadiusKm(db, mid, normal)).toBeCloseTo(6 * 55.6, -1);
    const sparse = makeDb([
      { name: 'A', lat: 0, lon: 0 },
      { name: 'B', lat: 0, lon: 100 },
    ]);
    expect(baseRadiusKm(sparse, sparse.get(0), normal)).toBe(RADIUS.maxKm);
  });

  it('grows linearly then stops', () => {
    expect(radiusAtKm(100, 0, normal)).toBe(100);
    expect(radiusAtKm(100, normal.growthSeconds / 2, normal)).toBeCloseTo(175);
    expect(radiusAtKm(100, normal.growthSeconds, normal)).toBeCloseTo(250);
    expect(radiusAtKm(100, 999, normal)).toBeCloseTo(250);
  });
});

describe('submit', () => {
  // Small towns plus a dense band of reference cities: every base radius is the 40 km minimum.
  const cities = [
    { name: 'Start', lat: 0, lon: 0 },
    { name: 'Near', lat: 0, lon: 0.3, altNames: ['Pres'] }, // ~33 km
    { name: 'Mid', lat: 0, lon: 0.6 }, // ~67 km
    { name: 'Twin', lat: 0, lon: 0.25, population: 6_000 }, // ~28 km, small
    { name: 'Twin', lat: 0, lon: 0.35, population: 90_000 }, // ~39 km, big
    { name: 'Twin', lat: 10, lon: 10, population: 900_000 }, // far away
    { name: 'Goal', lat: 0, lon: 0.9 }, // ~100 km
  ].map((c) => ({ population: 6_000, ...c }));
  const db = makeDb([...cities, ...refBand(-1, 2)]);
  const setup = { startId: 0, targetId: 6, par: 3, difficulty: 'normal' as const };

  it('starts at the minimum radius where reference cities are dense', () => {
    const g = newGame(setup, 0);
    expect(currentRadiusKm(db, g, 0)).toBe(RADIUS.minKm);
  });

  it('rejects unknown and empty names', () => {
    const g = newGame(setup, 0);
    expect(submit(db, g, '   ', 0).result.kind).toBe('empty');
    const r = submit(db, g, 'Atlantis', 0);
    expect(r.result.kind).toBe('unknown');
    expect(r.state.errors).toBe(1);
  });

  it('rejects cities out of range with the missing distance', () => {
    const r = submit(db, newGame(setup, 0), 'Mid', 0);
    expect(r.result.kind).toBe('out_of_range');
    if (r.result.kind === 'out_of_range') expect(r.result.missingKm).toBeCloseTo(66.7 - 40, 0);
  });

  it('accepts out-of-range cities once the circle has grown', () => {
    const r = submit(db, newGame(setup, 0), 'Mid', 15_000); // 40 km × 1.75 = 70 km
    expect(r.result.kind).toBe('jump');
    expect(jumpCount(r.state)).toBe(1);
    expect(r.state.legStartedAtMs).toBe(15_000);
  });

  it('accepts alternate names and resets the circle after a jump', () => {
    const r = submit(db, newGame(setup, 0), 'pres', 10_000);
    expect(r.result.kind).toBe('jump');
    expect(currentRadiusKm(db, r.state, 10_000)).toBe(RADIUS.minKm);
  });

  it('resolves homonyms to the most populous city in range', () => {
    const r = submit(db, newGame(setup, 0), 'twin', 0);
    expect(r.result.kind).toBe('jump');
    if (r.result.kind === 'jump') expect(r.result.city.population).toBe(90_000);
  });

  it('refuses cities already visited', () => {
    const first = submit(db, newGame(setup, 0), 'Near', 0).state;
    expect(submit(db, first, 'Start', 0).result.kind).toBe('visited');
  });

  it('wins when the target is typed in range', () => {
    let g = newGame(setup, 0);
    g = submit(db, g, 'Near', 1000).state;
    g = submit(db, g, 'Mid', 2000).state;
    const r = submit(db, g, 'Goal', 3000);
    expect(r.result.kind).toBe('win');
    expect(r.state.finishedAtMs).toBe(3000);
    expect(jumpCount(r.state)).toBe(3);
    expect(submit(db, r.state, 'Start', 4000).result.kind).toBe('empty');
  });
});

describe('par', () => {
  it('counts the fewest jumps with the mid-growth radius', () => {
    // Base radius = minimum 40 km, par radius 70 km. C0 → C4 is 222 km: 4 jumps of at most 70 km.
    const db = makeDb([...line.map((c) => ({ ...c, population: 6_000 })), ...refBand(-1, 21)]);
    expect(computePar(db, 0, 4, normal)).toBe(4);
    expect(computePar(db, 0, 0, normal)).toBe(0);
    expect(computePar(db, 0, 40, normal, 10)).toBeNull();
  });
});

describe('score', () => {
  it('rewards fewer jumps and speed', () => {
    expect(computeScore(5, 5, 0)).toBe(1500);
    expect(computeScore(4, 5, 0)).toBe(1650);
    expect(computeScore(5, 5, 100)).toBe(1300);
    expect(computeScore(20, 5, 999)).toBe(0);
  });

  it('labels results like golf', () => {
    expect(golfLabel(4, 5).label).toBe('birdie');
    expect(golfLabel(5, 5).label).toBe('par');
    expect(golfLabel(9, 5)).toEqual({ label: 'over', delta: 4 });
  });
});

describe('generateChallenge', () => {
  const db = makeDb([...line.map((c) => ({ ...c, population: 600_000 })), ...refBand(-1, 21)]);
  const opts = { difficulty: 'normal' as const, continent: 'EU' as const, minPopulation: 500_000, minPar: 3, maxPar: 5 };

  it('is deterministic for a seed and respects par bounds', () => {
    const a = generateChallenge(db, { ...opts, seed: 'daily-2026-12-05' });
    const b = generateChallenge(db, { ...opts, seed: 'daily-2026-12-05' });
    expect(a).toEqual(b);
    expect(a.par).toBeGreaterThanOrEqual(3);
    expect(a.par).toBeLessThanOrEqual(5);
  });
});

describe('country mode', () => {
  // Country AA: small towns on the equator. Country BB: a dense band of reference cities, plus border towns.
  const aa = [
    { name: 'Start', lat: 0, lon: 0 },
    { name: 'Near', lat: 0, lon: 0.3 }, // ~33 km
    { name: 'Twin', lat: 0, lon: 0.25, population: 6_000 }, // ~28 km, small
    { name: 'Goal', lat: 0, lon: 0.6 },
  ].map((c) => ({ population: 6_000, country: 'AA', ...c }));
  const bb = [
    { name: 'Border', lat: 0, lon: 0.2 }, // ~22 km, but abroad
    { name: 'Twin', lat: 0, lon: 0.3, population: 90_000 }, // bigger homonym, abroad
  ].map((c) => ({ population: 6_000, country: 'BB', ...c }));
  const db = makeDb([...aa, ...bb, ...refBand(-1, 2).map((c) => ({ ...c, country: 'BB' }))]);
  const world = { startId: 0, targetId: 3, par: 2, difficulty: 'normal' as const };
  const inAA = { ...world, country: 'AA' };

  it('measures density with the country\'s own reference cities only', () => {
    expect(currentRadiusKm(db, newGame(world, 0), 0)).toBe(RADIUS.minKm);
    // AA has no reference city: the radius falls back to the maximum.
    expect(currentRadiusKm(db, newGame(inAA, 0), 0)).toBe(RADIUS.maxKm);
  });

  it('refuses cities of another country', () => {
    expect(submit(db, newGame(world, 0), 'Border', 0).result.kind).toBe('jump');
    const r = submit(db, newGame(inAA, 0), 'Border', 0);
    expect(r.result.kind).toBe('out_of_country');
    if (r.result.kind === 'out_of_country') expect(r.result.city.country).toBe('BB');
    expect(r.state.errors).toBe(1);
  });

  it('resolves homonyms among the country\'s cities only', () => {
    const r = submit(db, newGame(inAA, 0), 'Twin', 0);
    expect(r.result.kind).toBe('jump');
    if (r.result.kind === 'jump') expect(r.result.city.country).toBe('AA');
  });

  it('computes the par through the country\'s cities only', () => {
    // No reference city: every base radius is the maximum (700 km, par radius 1,225 km).
    // C0 → C2 is ~1,334 km: one stop is needed, and the only one in between is abroad.
    const cities = [
      { name: 'C0', lat: 0, lon: 0, country: 'AA' },
      { name: 'C1', lat: 0, lon: 6, country: 'BB' },
      { name: 'C2', lat: 0, lon: 12, country: 'AA' },
    ];
    const noRefs = Number.POSITIVE_INFINITY;
    expect(computePar(makeDb(cities, noRefs), 0, 2, normal)).toBe(2);
    expect(computePar(makeDb(cities, noRefs), 0, 2, normal, 25, 'AA')).toBeNull();
    const withDetour = makeDb([...cities, { name: 'C3', lat: 5, lon: 6, country: 'AA' }], noRefs);
    expect(computePar(withDetour, 0, 2, normal, 25, 'AA')).toBe(2);
  });

  it('draws start and target among the country\'s biggest cities', () => {
    const cities = Array.from({ length: 41 }, (_, i) => ({
      name: `C${i}`,
      lat: 0,
      lon: i * 0.5,
      population: 100_000 + i,
      country: i % 2 === 0 ? 'AA' : 'BB',
    }));
    const db4 = makeDb([...cities, ...refBand(-1, 21).map((c) => ({ ...c, country: 'AA' }))]);
    const opts = { difficulty: 'normal' as const, continent: null, country: 'AA', seed: 'free-1' };
    const a = generateChallenge(db4, opts);
    expect(generateChallenge(db4, opts)).toEqual(a);
    expect(a.country).toBe('AA');
    expect(db4.get(a.startId).country).toBe('AA');
    expect(db4.get(a.targetId).country).toBe('AA');
    expect(db4.get(a.startId).population).toBeGreaterThan(20_000);
  });

  it('offers only countries with enough cities', () => {
    const many = Array.from({ length: COUNTRY.minCities }, (_, i) => ({ name: `A${i}`, lat: 0, lon: i * 0.01, country: 'AA' }));
    const few = [{ name: 'B0', lat: 1, lon: 1, country: 'BB' }];
    expect(playableCountries(makeDb([...many, ...few]))).toEqual([{ country: 'AA', cities: COUNTRY.minCities }]);
  });
});

describe('country to country', () => {
  // A chain A – B – C – D by land, plus an island I 150 km off A and an island J 900 km off D.
  const country = (code: string, names: string[], land: string[], sea: Record<string, number> = {}, areaKm2 = 100_000): Country => ({
    code,
    names,
    lat: 0,
    lon: 0,
    areaKm2,
    land,
    sea,
  });
  const graph = new CountryGraph(
    [
      country('AA', ['Alpha', 'Alphaland'], ['BB'], { II: 150 }),
      country('BB', ['Bêta', 'Congo'], ['AA', 'CC']),
      country('CC', ['Gamma', 'Congo'], ['BB', 'DD']),
      country('DD', ['Delta'], ['CC'], { JJ: 900 }),
      country('II', ['Island'], [], { AA: 150 }, 5_000),
      country('JJ', ['Far Isle'], [], { DD: 900 }),
    ],
    300,
  );
  const setup = { start: 'AA', target: 'DD', par: 3, difficulty: 'normal' as const };

  it('links land borders and short sea crossings only', () => {
    expect(graph.link('AA', 'BB')).toBe('land');
    expect(graph.link('II', 'AA')).toBe('sea');
    expect(graph.link('DD', 'JJ')).toBeNull();
    expect(graph.distance('II', 'DD')).toBe(4);
    expect(graph.distance('AA', 'JJ')).toBeNull();
  });

  it('accepts names in any listed language, ignoring case and accents', () => {
    expect(graph.findByName('beta')).toEqual(['BB']);
    expect(graph.findByName('ALPHALAND')).toEqual(['AA']);
  });

  it('rejects unknown, visited and non-neighbouring countries', () => {
    const g = newCountryRace(setup, 0);
    expect(submitCountry(graph, g, 'Atlantis', 0).result.kind).toBe('unknown');
    expect(submitCountry(graph, g, 'Alpha', 0).result.kind).toBe('visited');
    const far = submitCountry(graph, g, 'Gamma', 0);
    expect(far.result).toEqual({ kind: 'not_neighbour', code: 'CC' });
    expect(far.state.errors).toBe(1);
  });

  it('jumps by land or sea and wins on the target', () => {
    let g = newCountryRace(setup, 0);
    const sea = submitCountry(graph, g, 'Island', 1000);
    expect(sea.result).toEqual({ kind: 'jump', code: 'II', by: 'sea' });
    g = submitCountry(graph, g, 'Beta', 1000).state;
    // "Congo" names BB (visited) and CC: the unvisited neighbour is chosen.
    g = submitCountry(graph, g, 'Congo', 2000).state;
    expect(g.route).toEqual(['AA', 'BB', 'CC']);
    const win = submitCountry(graph, g, 'Delta', 3000);
    expect(win.result).toEqual({ kind: 'win', code: 'DD', by: 'land' });
    expect(win.state.finishedAtMs).toBe(3000);
  });

  it('draws a reachable race between big countries, deterministic for a seed', () => {
    const a = generateCountryRace(graph, 'seed-1', 'normal');
    expect(generateCountryRace(graph, 'seed-1', 'normal')).toEqual(a);
    expect(['II', 'JJ']).not.toContain(a.start); // II is too small, JJ has no neighbour
    expect(a.par).toBe(graph.distance(a.start, a.target));
    expect(a.par).toBeLessThanOrEqual(COUNTRY_RACE.par.normal[1]);
  });
});

describe('jokers', () => {
  // On `line`, C0 has a 667 km base radius (12 steps of 55.6 km): C1 to C12 are reachable at the start.
  const db = makeDb(line);
  const id = (name: string) => db.findByName(name)[0]!.id;
  const start = (from = 'C0', to = 'C40') =>
    newGame({ startId: id(from), targetId: id(to), par: 3, difficulty: 'normal' }, 0);

  it('lists unvisited cities in the circle, most populous first', () => {
    const names = reachableCities(db, start(), 0).map((c) => c.name);
    expect(names).toHaveLength(12);
    expect(names).not.toContain('C0');
    expect(names).not.toContain('C13');
  });

  it('picks the target when it is in range, else a big city among those closest to the target', () => {
    expect(bestCity(db, start(), 0)?.name).toBe('C12');
    // Big is among the 5 reachable cities closest to C40 (C11, C10, Big, C9, C8) and the most populous.
    const withBig = makeDb([...line, { name: 'Big', lat: 0, lon: 4.9, population: 900_000 }]);
    const g = newGame({ startId: 0, targetId: 40, par: 3, difficulty: 'normal' }, 0);
    expect(bestCity(withBig, g, 0)?.name).toBe('Big');
    expect(bestCity(db, start('C35'), 0)?.name).toBe('C40');
  });

  it('shows radar dots for the current leg only, for a time cost', () => {
    let g = start();
    expect(radarCities(db, g, 0)).toEqual([]);
    const used = playJoker(db, g, 'radar', 1000);
    expect(used.result.kind).toBe('radar');
    g = used.state;
    expect(g.penaltySeconds).toBe(JOKERS.costSeconds.radar);
    expect(radarCities(db, g, 1000)).toHaveLength(12);
    expect(canUseJoker(g, 'radar')).toBe(false);
    expect(playJoker(db, g, 'radar', 1000).result.kind).toBe('unavailable');
    g = submit(db, g, 'C5', 2000).state;
    expect(radarCities(db, g, 2000)).toEqual([]);
    expect(canUseJoker(g, 'radar')).toBe(true);
    expect(jokersLeft(g, 'radar')).toBe(JOKERS.uses.radar - 1);
  });

  it('gives the first letter of the best city', () => {
    const { state, result } = playJoker(db, start(), 'letter', 0);
    expect(result).toMatchObject({ kind: 'letter', letter: 'C', city: { name: 'C12' } });
    expect(state.jokers).toEqual([{ id: 'letter', leg: 1, cityId: id('C12') }]);
    expect(state.penaltySeconds).toBe(JOKERS.costSeconds.letter);
    expect(firstLetter(' évreux')).toBe('É');
  });

  it('jumps to the best city, counting the jump and the time cost', () => {
    const { state, result } = playJoker(db, start(), 'jump', 0);
    expect(result).toMatchObject({ kind: 'jump', city: { name: 'C12' } });
    expect(jumpCount(state)).toBe(1);
    expect(state.legStartedAtMs).toBe(0);
    expect(elapsedSeconds(state, 5000)).toBe(5 + JOKERS.costSeconds.jump);
    expect(jokersLeft(state, 'jump')).toBe(JOKERS.uses.jump - 1);
    const win = playJoker(db, start('C35'), 'jump', 0);
    expect(win.result.kind).toBe('win');
    expect(win.state.finishedAtMs).toBe(0);
  });

  it('charges nothing when no city is in the circle or no use is left', () => {
    const sparse = makeDb([
      { name: 'A', lat: 0, lon: 0 },
      { name: 'B', lat: 0, lon: 100 },
    ]);
    const g = newGame({ startId: 0, targetId: 1, par: 9, difficulty: 'normal' }, 0);
    const { state, result } = playJoker(sparse, g, 'letter', 0);
    expect(result.kind).toBe('no_city');
    expect(state).toBe(g);
    const used = playJoker(db, start(), 'jump', 0).state;
    expect(playJoker(db, used, 'jump', 0)).toMatchObject({ state: used, result: { kind: 'unavailable' } });
  });

  it('only offers cities of the game\'s country', () => {
    const two = makeDb([
      { name: 'S', lat: 0, lon: 0 },
      ...refBand(-3, 3),
      { name: 'Foreign', lat: 0, lon: 0.2, country: 'YY', population: 5_000_000 },
      { name: 'T', lat: 0, lon: 2 },
    ]);
    const g = newGame({ startId: 0, targetId: two.findByName('T')[0]!.id, par: 3, difficulty: 'normal', country: 'XX' }, 0);
    expect(reachableCities(two, g, 0).some((c) => c.country === 'YY')).toBe(false);
  });
});

describe('autocomplete', () => {
  const db = makeDb([
    { name: 'Start', lat: 0, lon: 0 },
    ...refBand(-3, 3),
    { name: 'Warszawa', lat: 0, lon: 0.2, population: 1_700_000, altNames: ['Varsovie', 'Warsaw'] },
    { name: 'Warka', lat: 0, lon: 0.1, population: 12_000 },
    { name: 'Ris', lat: 0, lon: 0.15, population: 25_000, altNames: ['Warsus'] },
    { name: 'Wartburg', lat: 0, lon: 9, population: 50_000 },
    { name: 'Goal', lat: 0, lon: 5 },
  ]);
  const game = (difficulty: 'easy' | 'normal') =>
    newGame({ startId: 0, targetId: db.findByName('Goal')[0]!.id, par: 3, difficulty }, 0);

  it('suggests cities inside the circle only, main names first, most populous first, in easy only', () => {
    expect(suggestCities(db, game('easy'), 'war', 0).map((s) => s.label)).toEqual(['Warszawa', 'Warka', 'Warsus']);
    expect(suggestCities(db, game('normal'), 'war', 0)).toEqual([]);
  });

  it('matches alternate names and waits for enough letters', () => {
    expect(suggestCities(db, game('easy'), 'Vars', 0)).toMatchObject([{ label: 'Varsovie', viaAltName: true, city: { name: 'Warszawa' } }]);
    expect(suggestCities(db, game('easy'), 'w', 0)).toEqual([]);
  });

  it('skips visited cities', () => {
    const moved = submit(db, game('easy'), 'Warka', 0).state;
    expect(suggestCities(db, moved, 'war', 0).map((s) => s.label)).toEqual(['Warszawa', 'Warsus']);
  });
});

describe('pick mode', () => {
  // Dense band of reference cities: every base radius is 40 km, so the pick circle is 2.5 × 40 = 100 km.
  const cities = [
    { name: 'Start', lat: 0, lon: 0, population: 6_000 },
    { name: 'Goal', lat: 0, lon: 3, population: 50_000 }, // ~333 km east
    { name: 'East', lat: 0, lon: 0.8, population: 500_000 }, // ~89 km closer: the best known move
    { name: 'North', lat: 0.8, lon: 0, population: 400_000 }, // sideways
    { name: 'South', lat: -0.7, lon: 0.1, population: 300_000 }, // sideways
    { name: 'West', lat: 0, lon: -0.8, population: 200_000 }, // backwards
    { name: 'Abroad', lat: 0.5, lon: 0.5, population: 1_000_000, country: 'YY' },
    { name: 'Suburb', lat: 0, lon: 0.1, population: 900_000 }, // too close to be a real jump
  ];
  const db = makeDb([...cities, ...refBand(-2, 4)]);
  const setup = { startId: 0, targetId: 1, par: 4, difficulty: 'normal' as const, input: 'pick' as const };
  const id = (name: string) => db.findByName(name)[0]!.id;

  it('uses the full-grown circle', () => {
    expect(pickRadiusKm(db, setup, 0)).toBeCloseTo(RADIUS.minKm * normal.growthMax);
  });

  it('offers a well-known best city and clearly worse decoys, deterministic for a route', () => {
    const g = newGame(setup, 0);
    const options = pickOptions(db, g);
    expect(options).toHaveLength(PICK.options);
    expect(options.filter((o) => o.best).map((o) => o.city.name)).toEqual(['East']);
    expect(pickOptions(db, g)).toEqual(options);
    const radius = pickRadiusKm(db, setup, 0);
    const best = options.find((o) => o.best)!;
    for (const o of options) {
      const d = distanceKm(0, 0, o.city.lat, o.city.lon);
      expect(d).toBeLessThanOrEqual(radius);
      expect(d).toBeGreaterThanOrEqual(PICK.minJumpShare * radius);
      if (!o.best) expect(o.gainKm).toBeLessThanOrEqual(best.gainKm - PICK.decoyGapShare * radius);
    }
    expect(options.map((o) => o.city.name)).not.toContain('Suburb');
  });

  it('offers the target as the best city once it is in the circle', () => {
    const g = newGame({ ...setup, startId: id('Ref86') }, 0); // lon 2.3, ~78 km from Goal
    const best = pickOptions(db, g).find((o) => o.best);
    expect(best?.city.name).toBe('Goal');
  });

  it('only offers cities of the game\'s country', () => {
    const world = pickOptions(db, newGame(setup, 0)).map((o) => o.city.name);
    const country = pickOptions(db, newGame({ ...setup, country: 'XX' }, 0)).map((o) => o.city.name);
    expect(country).not.toContain('Abroad');
    expect(world.length).toBe(PICK.options);
  });

  it('jumps on every pick, counts a decoy as an error and refuses cities not offered', () => {
    const g = newGame(setup, 0);
    const options = pickOptions(db, g);
    const decoy = options.find((o) => !o.best)!;
    const bad = pick(db, g, decoy.city.id, 1000);
    expect(bad.result).toMatchObject({ kind: 'jump', city: decoy.city, best: db.get(id('East')) });
    expect(bad.state.errors).toBe(1);
    expect(jumpCount(bad.state)).toBe(1);
    const good = pick(db, g, id('East'), 1000);
    expect(good.state.errors).toBe(0);
    expect(good.state.route).toEqual([0, id('East')]);
    expect(pick(db, g, id('Suburb'), 1000).result.kind).toBe('invalid');
  });

  it('sets the par by always picking the best city', () => {
    const par = pickPar(db, setup);
    expect(par).not.toBeNull();
    let g = newGame(setup, 0);
    for (let i = 0; i < par!; i++) g = pick(db, g, pickOptions(db, g).find((o) => o.best)!.city.id, i).state;
    expect(g.finishedAtMs).not.toBeNull();
    expect(g.route.at(-1)).toBe(1);
  });

  describe('country to country', () => {
    const country = (code: string, land: string[]): Country => ({ code, names: [code], lat: 0, lon: 0, areaKm2: 100_000, land, sea: {} });
    // AA borders BB, EE, FF, GG and HH; only BB leads on to the target DD.
    const graph = new CountryGraph([
      country('AA', ['BB', 'EE', 'FF', 'GG', 'HH']),
      country('BB', ['AA', 'CC']),
      country('CC', ['BB', 'DD']),
      country('DD', ['CC']),
      country('EE', ['AA']),
      country('FF', ['AA']),
      country('GG', ['AA']),
      country('HH', ['AA']),
    ]);
    const race = { start: 'AA', target: 'DD', par: 3, difficulty: 'normal' as const, input: 'pick' as const };

    it('offers neighbours only, with the one on a shortest path as best', () => {
      const options = countryPickOptions(graph, newCountryRace(race, 0));
      expect(options).toHaveLength(PICK.options);
      expect(options.filter((o) => o.best).map((o) => o.code)).toEqual(['BB']);
      for (const o of options) expect(graph.link('AA', o.code)).not.toBeNull();
    });

    it('moves on every pick, counts detours as errors and wins on the target', () => {
      let g = newCountryRace(race, 0);
      const detour = pickCountry(graph, g, countryPickOptions(graph, g).find((o) => !o.best)!.code, 0);
      expect(detour.state.errors).toBe(1);
      expect(pickCountry(graph, g, 'CC', 0).result.kind).toBe('invalid');
      for (const code of ['BB', 'CC']) g = pickCountry(graph, g, code, 0).state;
      const win = pickCountry(graph, g, 'DD', 5000);
      expect(win.result).toMatchObject({ kind: 'win', code: 'DD', best: 'DD' });
      expect(win.state.finishedAtMs).toBe(5000);
      expect(win.state.errors).toBe(0);
    });
  });
});
