import { SCORE } from './config';

export function computeScore(jumps: number, par: number, seconds: number): number {
  const jumpScore = Math.max(0, SCORE.base + SCORE.perJumpUnderPar * (par - jumps));
  const timeBonus = Math.max(0, SCORE.timeBonusMax - SCORE.timePenaltyPerSecond * Math.floor(seconds));
  return jumpScore + timeBonus;
}

export type GolfLabel = 'albatross' | 'eagle' | 'birdie' | 'par' | 'bogey' | 'double_bogey' | 'over';

export function golfLabel(jumps: number, par: number): { label: GolfLabel; delta: number } {
  const delta = jumps - par;
  if (delta <= -3) return { label: 'albatross', delta };
  if (delta === -2) return { label: 'eagle', delta };
  if (delta === -1) return { label: 'birdie', delta };
  if (delta === 0) return { label: 'par', delta };
  if (delta === 1) return { label: 'bogey', delta };
  if (delta === 2) return { label: 'double_bogey', delta };
  return { label: 'over', delta };
}
