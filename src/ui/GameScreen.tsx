import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DIFFICULTIES } from '../core/config';
import { currentCityId, currentRadiusKm, jumpCount, newGame, submit, type GameSetup, type GameState, type SubmitResult } from '../core/game';
import { distanceKm } from '../core/geo';
import { baseRadiusKm } from '../core/radius';
import { cityLabel, countryName, localizeCity, formatTime, storage, type Lang, type Strings } from './i18n';
import { MapView } from './MapView';
import type { World } from './useWorld';

const DioramaView = lazy(() => import('./three/DioramaView').then((m) => ({ default: m.DioramaView })));

type View = '3d' | '2d';

export interface GameOutcome {
  setup: GameSetup;
  route: number[];
  seconds: number;
  errors: number;
}

interface Props {
  world: World;
  setup: GameSetup;
  lang: Lang;
  t: Strings;
  onFinish: (outcome: GameOutcome) => void;
  onQuit: () => void;
}

type Feedback = { tone: 'ok' | 'error'; text: string } | null;

function feedbackFor(result: SubmitResult, input: string, lang: Lang, t: Strings): Feedback {
  switch (result.kind) {
    case 'empty':
      return null;
    case 'unknown':
      return { tone: 'error', text: t.fb.unknown(input.trim()) };
    case 'visited':
      return { tone: 'error', text: t.fb.visited(cityLabel(result.city, lang)) };
    case 'out_of_country':
      return { tone: 'error', text: t.fb.outOfCountry(cityLabel(result.city, lang), countryName(result.city.country, lang)) };
    case 'out_of_range':
      return { tone: 'error', text: t.fb.outOfRange(cityLabel(result.city, lang), Math.ceil(result.missingKm)) };
    case 'jump':
    case 'win':
      return { tone: 'ok', text: t.fb.jump(cityLabel(result.city, lang), countryName(result.city.country, lang)) };
  }
}

export function GameScreen({ world, setup, lang, t, onFinish, onQuit }: Props) {
  const { db } = world;
  const [game, setGame] = useState<GameState>(() => newGame(setup, Date.now()));
  const [now, setNow] = useState(() => Date.now());
  const [input, setInput] = useState('');
  const [feedback, setFeedback] = useState<Feedback>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [view, setView] = useState<View>(() => (storage.get('blitzmap.view') === '2d' ? '2d' : '3d'));
  const switchView = useCallback((v: View) => {
    setView(v);
    storage.set('blitzmap.view', v);
  }, []);
  const fallbackTo2d = useCallback(() => setView('2d'), []);
  const difficulty = DIFFICULTIES[setup.difficulty];

  useEffect(() => {
    if (game.finishedAtMs !== null) return;
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [game.finishedAtMs]);

  useEffect(() => inputRef.current?.focus(), []);

  const route = useMemo(() => game.route.map((id) => localizeCity(db.get(id), lang)), [game.route, db, lang]);
  const target = useMemo(() => localizeCity(db.get(setup.targetId), lang), [db, setup.targetId, lang]);
  const current = db.get(currentCityId(game));
  const radiusKm = currentRadiusKm(db, game, now);
  const frameRadiusKm = baseRadiusKm(db, current, difficulty, setup.country ?? null) * difficulty.growthMax;
  const seconds = ((game.finishedAtMs ?? now) - game.startedAtMs) / 1000;
  const growth = Math.min(1, (now - game.legStartedAtMs) / 1000 / difficulty.growthSeconds);

  // Development hook used by end-to-end tests: a valid city name that gets closer to the target.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as Record<string, unknown>).__blitzmap = {
      hint: () => {
        const r = currentRadiusKm(db, game, Date.now());
        const visited = new Set(game.route);
        const options = db.within(current.lat, current.lon, r).filter((c) => !visited.has(c.id) && (!setup.country || c.country === setup.country));
        const best = options.sort(
          (a, b) => distanceKm(a.lat, a.lon, target.lat, target.lon) - distanceKm(b.lat, b.lon, target.lat, target.lon),
        )[0];
        return best?.name ?? null;
      },
    };
  }, [db, game, current, target, setup.country]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const at = Date.now();
    const { state, result } = submit(db, game, input, at);
    setGame(state);
    setFeedback(feedbackFor(result, input, lang, t));
    if (result.kind === 'jump' || result.kind === 'win') setInput('');
    if (result.kind === 'win') {
      onFinish({ setup, route: state.route, seconds: (at - state.startedAtMs) / 1000, errors: state.errors });
    }
  }

  return (
    <div className="relative flex h-full flex-col">
      <div className="relative flex-1 overflow-hidden">
        {view === '3d' ? (
          <Suspense fallback={null}>
            <DioramaView
              world={world}
              route={route}
              target={target}
              radiusKm={radiusKm}
              frameRadiusKm={frameRadiusKm}
              onUnsupported={fallbackTo2d}
            />
          </Suspense>
        ) : (
          <MapView world={world} route={route} target={target} radiusKm={radiusKm} frameRadiusKm={frameRadiusKm} />
        )}
        <button
          type="button"
          onClick={() => switchView(view === '3d' ? '2d' : '3d')}
          className="btn absolute right-3 bottom-3 bg-cream px-3 py-1.5 text-sm"
          data-testid="view-toggle"
        >
          {view === '3d' ? t.view2d : t.view3d}
        </button>

        <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col gap-2 p-3">
          <div className="card pointer-events-auto flex items-center justify-between gap-3 px-4 py-2">
            <div className="min-w-0">
              <div className="text-xs font-bold uppercase tracking-wide text-ink-soft">{t.to}</div>
              <div className="truncate font-display text-xl font-bold" data-testid="target">
                {target.name}{' '}
                <span className="text-sm font-semibold text-ink-soft">{countryName(target.country, lang)}</span>
              </div>
            </div>
            <div className="flex shrink-0 gap-3 text-center font-display">
              <Stat label={t.jumps} value={`${jumpCount(game)}`} testId="jumps" />
              <Stat label={t.par} value={`${setup.par}`} />
              <Stat label={t.time} value={formatTime(seconds)} />
            </div>
          </div>
          <div className="h-2 overflow-hidden rounded-full border-2 border-ink bg-cream" aria-hidden="true">
            <div className="h-full bg-jump" style={{ width: `${growth * 100}%` }} />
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
        <div className="flex gap-2">
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t.inputPlaceholder}
            aria-label={t.inputPlaceholder}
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
