import type { DifficultyId } from './types';

export interface Difficulty {
  id: DifficultyId;
  /** Multiplies the density-based base radius. */
  radiusFactor: number;
  /** The circle grows from r0 to growthMax * r0. */
  growthMax: number;
  /** Seconds for the circle to reach its maximum size. */
  growthSeconds: number;
}

export const DIFFICULTIES: Record<DifficultyId, Difficulty> = {
  easy: { id: 'easy', radiusFactor: 1.4, growthMax: 3, growthSeconds: 20 },
  normal: { id: 'normal', radiusFactor: 1, growthMax: 2.5, growthSeconds: 30 },
  hard: { id: 'hard', radiusFactor: 0.75, growthMax: 2, growthSeconds: 40 },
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
