import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  currentCountry,
  newCountryRace,
  submitCountry,
  type CountryRaceResult,
  type CountryRaceSetup,
  type CountryRaceState,
} from '../core/countryRace';
import { countryPickOptions, pickCountry } from '../core/pick';
import { countryGraph, flag } from './countries';
import { CountryMap } from './CountryMap';
import { countryName, formatTime, type Lang, type Strings } from './i18n';

export interface CountryRaceOutcome {
  setup: CountryRaceSetup;
  route: string[];
  seconds: number;
  errors: number;
}

interface Props {
  setup: CountryRaceSetup;
  lang: Lang;
  t: Strings;
  onFinish: (outcome: CountryRaceOutcome) => void;
  onQuit: () => void;
}

type Feedback = { tone: 'ok' | 'error'; text: string } | null;

export function CountryRaceScreen({ setup, lang, t, onFinish, onQuit }: Props) {
  const graph = countryGraph;
  const [game, setGame] = useState<CountryRaceState>(() => newCountryRace(setup, Date.now()));
  const [now, setNow] = useState(() => Date.now());
  const [input, setInput] = useState('');
  const [feedback, setFeedback] = useState<Feedback>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const name = useCallback((code: string) => countryName(code, lang), [lang]);

  useEffect(() => {
    if (game.finishedAtMs !== null) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [game.finishedAtMs]);
  useEffect(() => inputRef.current?.focus(), []);

  const route = useMemo(() => game.route.map((c) => graph.get(c)), [game.route, graph]);
  const target = graph.get(setup.target);
  const here = currentCountry(game);
  const seconds = ((game.finishedAtMs ?? now) - game.startedAtMs) / 1000;
  const picking = setup.input === 'pick';
  const options = useMemo(() => (picking ? countryPickOptions(graph, game) : []), [picking, graph, game]);

  function onPick(code: string) {
    const at = Date.now();
    const { state, result } = pickCountry(graph, game, code, at);
    if (result.kind === 'invalid') return;
    setGame(state);
    setFeedback(
      result.best === result.code
        ? { tone: 'ok', text: t.pick.raceBest(name(result.code)) }
        : { tone: 'error', text: t.pick.raceDetour(name(result.code), name(result.best)) },
    );
    if (result.kind === 'win') {
      onFinish({ setup, route: state.route, seconds: (at - state.startedAtMs) / 1000, errors: state.errors });
    }
  }

  // Development hook used by end-to-end tests: a neighbour on a shortest path to the target.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as Record<string, unknown>).__blitzmapCountries = {
      hint: () => {
        const visited = new Set(game.route);
        const options = graph.neighbours(here).filter((c) => !visited.has(c));
        const best = options.sort((a, b) => (graph.distance(a, setup.target) ?? 99) - (graph.distance(b, setup.target) ?? 99))[0];
        return best ? countryName(best, lang) : null;
      },
      best: () => {
        const best = countryPickOptions(graph, game).find((o) => o.best)?.code;
        return best ? countryName(best, lang) : null;
      },
    };
  }, [graph, game, here, setup.target, lang]);

  function feedbackFor(result: CountryRaceResult): Feedback {
    switch (result.kind) {
      case 'empty':
        return null;
      case 'unknown':
        return { tone: 'error', text: t.race.unknown(input.trim()) };
      case 'visited':
        return { tone: 'error', text: t.race.visited(name(result.code)) };
      case 'not_neighbour':
        return { tone: 'error', text: t.race.notNeighbour(name(result.code), name(here)) };
      case 'jump':
      case 'win':
        return { tone: 'ok', text: result.by === 'sea' ? t.race.bySea(name(result.code)) : t.race.byLand(name(result.code)) };
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const at = Date.now();
    const { state, result } = submitCountry(graph, game, input, at);
    setGame(state);
    setFeedback(feedbackFor(result));
    if (result.kind === 'jump' || result.kind === 'win') setInput('');
    if (result.kind === 'win') {
      onFinish({ setup, route: state.route, seconds: (at - state.startedAtMs) / 1000, errors: state.errors });
    }
  }

  return (
    <div className="relative flex h-full flex-col">
      <div className="relative flex-1 overflow-hidden">
        <CountryMap route={route} target={target} label={name} />

        <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col gap-2 p-3">
          <div className="card pointer-events-auto flex items-center justify-between gap-3 px-4 py-2">
            <div className="min-w-0">
              <div className="text-xs font-bold uppercase tracking-wide text-ink-soft">{t.to}</div>
              <div className="truncate font-display text-xl font-bold" data-testid="target">
                {flag(target.code)} {name(target.code)}
              </div>
            </div>
            <div className="flex shrink-0 gap-3 text-center font-display">
              <Stat label={t.jumps} value={`${game.route.length - 1}`} testId="jumps" />
              <Stat label={t.par} value={`${setup.par}`} />
              <Stat label={t.time} value={formatTime(seconds)} />
            </div>
          </div>
          <div className="card pointer-events-auto self-start px-3 py-1 text-sm font-bold" data-testid="here">
            {t.race.here} {flag(here)} {name(here)}
          </div>
        </div>
      </div>

      <form onSubmit={onSubmit} className="flex flex-col gap-2 border-t-[3px] border-ink bg-cream p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {feedback && (
          <div
            role="status"
            data-testid="feedback"
            className={`rounded-xl px-3 py-2 text-sm font-bold ${feedback.tone === 'error' ? 'bg-error-bg text-error' : 'bg-mint text-ink'}`}
          >
            {feedback.text}
          </div>
        )}
        {picking ? (
          <>
            <p className="font-display text-base font-bold">{t.pick.racePrompt(name(target.code))}</p>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label={t.pick.racePrompt(name(target.code))}>
              {options.map((o) => (
                <button
                  key={o.code}
                  type="button"
                  onClick={() => onPick(o.code)}
                  data-testid="pick-option"
                  className="btn flex min-h-14 items-center justify-center gap-1.5 bg-white px-2 py-2 text-base leading-tight"
                >
                  <span>{flag(o.code)}</span>
                  <span className="truncate">{name(o.code)}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="flex gap-2">
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t.race.placeholder}
              aria-label={t.race.placeholder}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="words"
              spellCheck={false}
              enterKeyHint="go"
              className="min-w-0 flex-1 rounded-2xl border-[3px] border-ink bg-white px-4 py-3 text-lg font-bold outline-none focus:ring-4 focus:ring-lilac"
            />
            <button type="submit" className="btn bg-primary">
              {t.jump}
            </button>
          </div>
        )}
        <button type="button" onClick={onQuit} className="self-start text-sm font-bold text-ink-soft underline">
          {t.giveUp}
        </button>
      </form>
    </div>
  );
}

function Stat({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div>
      <div className="font-sans text-[10px] font-bold uppercase tracking-wide text-ink-soft">{label}</div>
      <div className="text-xl font-bold tabular-nums" data-testid={testId}>
        {value}
      </div>
    </div>
  );
}
