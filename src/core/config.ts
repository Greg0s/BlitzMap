import type { DifficultyId, JokerId } from './types';

export interface Difficulty {
  id: DifficultyId;
  /** Multiplies the density-based base radius. */
  radiusFactor: number;
  /** The circle grows from r0 to growthMax * r0. */
  growthMax: number;
  /** Seconds for the circle to reach its maximum size. */
  growthSeconds: number;
  /** Suggests names of cities inside the circle while typing. */
  autocomplete: boolean;
}

export const DIFFICULTIES: Record<DifficultyId, Difficulty> = {
  easy: { id: 'easy', radiusFactor: 1.4, growthMax: 3, growthSeconds: 20, autocomplete: true },
  normal: { id: 'normal', radiusFactor: 1, growthMax: 2.5, growthSeconds: 30, autocomplete: false },
  hard: { id: 'hard', radiusFactor: 0.75, growthMax: 2, growthSeconds: 40, autocomplete: false },
};

export const RADIUS = {
  /** Cities at or above this population define local density. */
  referencePopulation: 15_000,
  /** Base radius = distance to the k-th nearest reference city. */
  k: 12,
  minKm: 40,
  maxKm: 700,
};

export const PAR = {
  /** Par assumes the radius reached after this fraction of the growth time. */
  growthFraction: 0.5,
};

export const SCORE = {
  base: 1000,
  perJumpUnderPar: 150,
  timeBonusMax: 500,
  timePenaltyPerSecond: 2,
};

export const DAILY = {
  minPopulation: 500_000,
  minPar: 4,
  maxPar: 8,
  maxAttempts: 400,
};

export const COUNTRY = {
  /** A country is offered in country mode when it has at least this many playable cities. */
  minCities: 80,
  /** Small countries measure density with at least this many of their biggest cities. */
  referenceCities: 60,
  /**
   * Start and target are drawn among the country's most populous cities, so players know them:
   * poolShare of its playable cities, between poolMin and poolMax.
   */
  poolShare: 0.05,
  poolMin: 15,
  poolMax: 40,
  /** A pool city closer than this to a bigger pool city is skipped (districts, suburbs). */
  poolSpacingKm: 15,
  minPar: 3,
  maxPar: 6,
};

export const COUNTRY_RACE = {
  /** Two countries without a land border are neighbours when their coasts are this close. */
  maxSeaKm: 300,
  /** Start and target countries are at least this big, so they are well known. */
  minAreaKm2: 20_000,
  /** Par range of the drawn race, by difficulty. */
  par: { easy: [2, 3], normal: [3, 5], hard: [5, 8] } as Record<DifficultyId, [number, number]>,
  maxAttempts: 500,
};

export const JOKERS = {
  /** Uses of each joker per game. */
  uses: { radar: 3, letter: 3, jump: 1 } satisfies Record<JokerId, number>,
  /** Seconds added to the clock for each use. */
  costSeconds: { radar: 10, letter: 20, jump: 45 } satisfies Record<JokerId, number>,
  /** The radar shows at most this many cities, the most populous first. */
  radarMaxDots: 60,
  /** The best city is the most populous of the reachable cities closest to the target. */
  bestCandidates: 5,
};

export const AUTOCOMPLETE = {
  /** Suggestions appear once the typed name has this many letters (after normalization). */
  minChars: 2,
  maxSuggestions: 5,
};

export const PICK = {
  /** Cities offered at each jump in pick mode (one best, the others are decoys). */
  options: 4,
  /** Options are drawn among this many of the best-known cities in the circle. */
  poolSize: 30,
  /** An offered city is at least this share of the circle radius away, so every pick is a real jump. */
  minJumpShare: 0.3,
  /** A pool city closer than this share of the radius to a bigger pool city is skipped (suburbs). */
  spacingShare: 0.12,
  /** The best city is the most populous one getting at least this share of the largest possible gain. */
  bestGainShare: 0.75,
  /** A decoy gets at least this share of the radius less closer to the target than the best city. */
  decoyGapShare: 0.3,
  /** Decoys that lose more than this share of the radius are "backwards"; the others are "sideways". */
  backwardShare: 0.3,
  /** Decoys per kind; missing ones are filled with any decoy. */
  sideways: 2,
  backward: 1,
  /** The pick par gives up past this many jumps. */
  maxPar: 30,
};
