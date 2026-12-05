import { describe, expect, it } from 'vitest';
import { generateChallenge } from './challenge';
import { DIFFICULTIES, RADIUS } from './config';
import { makeDb, refBand } from './fixtures';
import { currentRadiusKm, jumpCount, newGame, submit } from './game';
import { distanceKm } from './geo';
import { normalizeName } from './normalize';
import { computePar } from './par';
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
