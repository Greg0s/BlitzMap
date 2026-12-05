import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DIFFICULTIES } from '../core/config';
import { currentCityId, currentRadiusKm, elapsedSeconds, jumpCount, newGame, submit, type GameSetup, type GameState, type SubmitResult } from '../core/game';
import { bestCity, playJoker, radarCities, type JokerResult } from '../core/jokers';
import { pick, pickOptions, pickRadiusKm, type PickResult } from '../core/pick';
import { baseRadiusKm } from '../core/radius';
import { flag } from './countries';
import { countryName, formatTime, storage, type Lang, type Strings } from './i18n';
import { suggestCities } from '../core/suggest';
import { JokerBar } from './JokerBar';
import { MapView } from './MapView';
import type { JokerId } from '../core/types';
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
      return { tone: 'error', text: t.fb.visited(result.city.name) };
    case 'out_of_country':
      return { tone: 'error', text: t.fb.outOfCountry(result.city.name, countryName(result.city.country, lang)) };
    case 'out_of_range':
      return { tone: 'error', text: t.fb.outOfRange(result.city.name, Math.ceil(result.missingKm)) };
    case 'jump':
    case 'win':
      return { tone: 'ok', text: t.fb.jump(result.city.name, countryName(result.city.country, lang)) };
  }
}

function pickFeedback(result: PickResult, t: Strings): Feedback {
  if (result.kind === 'invalid') return null;
  const km = Math.round(Math.abs(result.gainKm));
  if (result.best.id === result.city.id) return { tone: 'ok', text: t.pick.best(result.city.name, km) };
  return result.gainKm > 0
    ? { tone: 'error', text: t.pick.closer(result.city.name, km, result.best.name) }
    : { tone: 'error', text: t.pick.away(result.city.name, km, result.best.name) };
}

function jokerFeedback(result: JokerResult, radarCount: number, lang: Lang, t: Strings): Feedback {
  switch (result.kind) {
    case 'unavailable':
      return null;
    case 'no_city':
      return { tone: 'error', text: t.jokers.noCity };
    case 'radar':
      return { tone: 'ok', text: t.jokers.radar(radarCount) };
    case 'letter':
      return { tone: 'ok', text: t.jokers.letter(result.letter) };
    case 'jump':
    case 'win':
      return { tone: 'ok', text: t.jokers.jump(result.city.name, countryName(result.city.country, lang)) };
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
  const picking = setup.input === 'pick';

  useEffect(() => {
    if (game.finishedAtMs !== null) return;
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [game.finishedAtMs]);

  useEffect(() => inputRef.current?.focus(), []);

  const route = useMemo(() => game.route.map((id) => db.get(id)), [game.route, db]);
  const target = db.get(setup.targetId);
  const current = db.get(currentCityId(game));
  // Pick mode: a fixed, full-grown circle and a few cities to choose from.
  const options = useMemo(() => (picking ? pickOptions(db, game) : []), [picking, db, game]);
  const frameRadiusKm = picking
    ? pickRadiusKm(db, setup, current.id)
    : baseRadiusKm(db, current, difficulty, setup.country ?? null) * difficulty.growthMax;
  const radiusKm = picking ? frameRadiusKm : currentRadiusKm(db, game, now);
  const seconds = elapsedSeconds(game, now);
  // Easy pick mode places the offered cities on the map, without their names.
  const radar = useMemo(() => radarCities(db, game, now), [db, game, now]);
  const optionCities = useMemo(() => options.map((o) => o.city), [options]);
  const hints = picking ? (setup.difficulty === 'easy' ? optionCities : []) : radar;
  // Easy only: refreshed when the input changes and every second while the circle grows.
  const tick = Math.floor(now / 1000);
  const suggestions = useMemo(() => suggestCities(db, game, input, tick * 1000), [db, game, input, tick]);
  const growth = Math.min(1, (now - game.legStartedAtMs) / 1000 / difficulty.growthSeconds);

  // Development hook used by end-to-end tests: a valid city name that gets closer to the target.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as Record<string, unknown>).__blitzmap = {
      hint: () => bestCity(db, game, Date.now())?.name ?? null,
      best: () => pickOptions(db, game).find((o) => o.best)?.city.name ?? null,
    };
  }, [db, game]);

  function finish(state: GameState, at: number) {
    onFinish({ setup, route: state.route, seconds: elapsedSeconds(state, at), errors: state.errors });
  }

  function onJoker(id: JokerId) {
    const at = Date.now();
    const { state, result } = playJoker(db, game, id, at);
    setGame(state);
    setFeedback(jokerFeedback(result, radarCities(db, state, at).length, lang, t));
    inputRef.current?.focus();
    if (result.kind === 'win') finish(state, at);
  }

  function onPick(cityId: number) {
    const at = Date.now();
    const { state, result } = pick(db, game, cityId, at);
    setGame(state);
    setFeedback(pickFeedback(result, t));
    if (result.kind === 'win') finish(state, at);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    submitName(input);
  }

  function submitName(name: string) {
    const at = Date.now();
    const { state, result } = submit(db, game, name, at);
    setGame(state);
    setFeedback(feedbackFor(result, name, lang, t));
    if (result.kind === 'jump' || result.kind === 'win') setInput('');
    if (result.kind === 'win') finish(state, at);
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
              hints={hints}
              onUnsupported={fallbackTo2d}
            />
          </Suspense>
        ) : (
          <MapView
            world={world}
            route={route}
            target={target}
            radiusKm={radiusKm}
            frameRadiusKm={frameRadiusKm}
            hints={hints}
          />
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
          {!picking && (
            <div className="h-2 overflow-hidden rounded-full border-2 border-ink bg-cream" aria-hidden="true">
              <div className="h-full bg-jump" style={{ width: `${growth * 100}%` }} />
            </div>
          )}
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
            <p className="font-display text-base font-bold">{t.pick.prompt(target.name)}</p>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label={t.pick.prompt(target.name)}>
              {options.map((o) => (
                <button
                  key={o.city.id}
                  type="button"
                  onClick={() => onPick(o.city.id)}
                  data-testid="pick-option"
                  className="btn flex min-h-14 flex-col items-center justify-center bg-white px-2 py-2 text-base leading-tight"
                >
                  <span className="max-w-full truncate">{o.city.name}</span>
                  {setup.country == null && (
                    <span className="font-sans text-xs font-bold text-ink-soft">
                      {flag(o.city.country)} {countryName(o.city.country, lang)}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <JokerBar game={game} cityName={(id) => db.get(id).name} t={t} onUse={onJoker} />
            {suggestions.length > 0 && (
              <div className="flex gap-2 overflow-x-auto" role="group" aria-label={t.suggestions}>
                {suggestions.map((s) => (
                  <button
                    key={s.city.id}
                    type="button"
                    onClick={() => {
                      submitName(s.label);
                      inputRef.current?.focus();
                    }}
                    data-testid="suggestion"
                    className="font-display shrink-0 rounded-xl border-2 border-ink bg-mint px-3 py-1 text-sm font-semibold text-ink shadow-hard-sm active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
                  >
                    {s.label}
                    {s.viaAltName && <span className="font-sans text-xs font-bold text-ink-soft"> · {s.city.name}</span>}
                  </button>
                ))}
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
          </>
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
