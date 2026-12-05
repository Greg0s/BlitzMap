import { JOKERS } from '../core/config';
import type { GameState } from '../core/game';
import { activeJoker, canUseJoker, firstLetter, jokersLeft } from '../core/jokers';
import type { City, JokerId } from '../core/types';
import type { Strings } from './i18n';

const ORDER: JokerId[] = ['radar', 'letter', 'jump'];

interface Props {
  game: GameState;
  cityName: (id: number) => City['name'];
  t: Strings;
  onUse: (id: JokerId) => void;
}

/** Anti-blocking jokers, paid in seconds added to the clock. */
export function JokerBar({ game, cityName, t, onUse }: Props) {
  const letterHint = activeJoker(game, 'letter');
  return (
    <div className="flex items-center gap-2 overflow-x-auto" role="group" aria-label={t.jokers.title}>
      {ORDER.map((id) => {
        const left = jokersLeft(game, id);
        const hint = id === 'letter' && letterHint?.cityId !== undefined ? `${firstLetter(cityName(letterHint.cityId))}…` : null;
        const active = id === 'radar' ? activeJoker(game, 'radar') !== null : hint !== null;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onUse(id)}
            disabled={!canUseJoker(game, id)}
            title={t.jokers.help[id]}
            aria-label={`${t.jokers.names[id]}, ${t.jokers.cost(JOKERS.costSeconds[id])}, ${t.jokers.left(left)}. ${t.jokers.help[id]}`}
            data-testid={`joker-${id}`}
            className={`font-display flex shrink-0 items-center gap-1.5 rounded-xl border-2 border-ink px-2.5 py-1 text-sm font-semibold text-ink shadow-hard-sm transition-transform active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:shadow-none ${
              active ? 'bg-lemon' : 'bg-white disabled:opacity-45'
            }`}
          >
            <span>{hint ?? t.jokers.names[id]}</span>
            <span className="rounded-md bg-rose px-1 text-xs font-bold tabular-nums">{t.jokers.cost(JOKERS.costSeconds[id])}</span>
            <span className="text-xs font-bold text-ink-soft tabular-nums" aria-hidden="true">
              ×{left}
            </span>
          </button>
        );
      })}
    </div>
  );
}
