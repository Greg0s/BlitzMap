import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { dailySeed, generateChallenge, playableCountries } from '../core/challenge';
import { generateCountryRace, type CountryRaceSetup } from '../core/countryRace';
import { countryGraph, flag } from './countries';
import { CountryRaceScreen } from './CountryRaceScreen';
import type { GameSetup, InputMode } from '../core/game';
import { pickPar } from '../core/pick';
import type { CityDb } from '../core/cityDb';
import { computeScore, golfLabel } from '../core/score';
import type { Continent, DifficultyId } from '../core/types';
import { GameScreen } from './GameScreen';
import { countryName, detectLang, formatTime, storage, STRINGS, type Lang, type Strings } from './i18n';
import { LogoMark, Wordmark } from './Logo';
import { useWorld, type World } from './useWorld';

const Globe = lazy(() => import('./three/Globe').then((m) => ({ default: m.Globe })));

type Mode = 'daily' | 'free';
type Scope = 'country' | 'continent' | 'countries';
const SCOPES: Scope[] = ['country', 'countries', 'continent'];

/** Last country played, else the browser's region, else France. */
function defaultCountry(playable: string[]): string {
  const saved = storage.get('blitzmap.country');
  if (saved && playable.includes(saved)) return saved;
  for (const tag of navigator.languages ?? [navigator.language]) {
    const region = tag.split('-')[1]?.toUpperCase();
    if (region && playable.includes(region)) return region;
  }
  return playable.includes('FR') ? 'FR' : (playable[0] ?? 'FR');
}
type Screen =
  | { kind: 'home' }
  | { kind: 'game'; mode: Mode; setup: GameSetup; key: number }
  | { kind: 'race'; setup: CountryRaceSetup; key: number }
  | { kind: 'result'; summary: RaceSummary };

/** What the result screen shows, for both city races and country races. */
interface RaceSummary {
  par: number;
  seconds: number;
  route: { kind: 'cities'; ids: number[] } | { kind: 'countries'; codes: string[] };
}

interface DailyRecord {
  score: number;
  jumps: number;
  par: number;
  seconds: number;
}

/** Daily records are kept per game mode: typing and picking have different pars. */
const todayKey = (input: InputMode) => `blitzmap.daily.${dailySeed(new Date())}${input === 'pick' ? '.pick' : ''}`;

const INPUT_MODES: InputMode[] = ['pick', 'type'];

/** Picking is the default; typing is the expert mode. */
function savedInputMode(): InputMode {
  return storage.get('blitzmap.input') === 'type' ? 'type' : 'pick';
}

/** Sets the pick-mode par, or null when picking the best city never reaches the target. */
function forInput(db: CityDb, setup: GameSetup, input: InputMode): GameSetup | null {
  if (input === 'type') return { ...setup, input };
  const par = pickPar(db, setup);
  return par === null ? null : { ...setup, input, par };
}

function readDaily(input: InputMode): DailyRecord | null {
  try {
    const raw = storage.get(todayKey(input));
    return raw ? (JSON.parse(raw) as DailyRecord) : null;
  } catch {
    return null;
  }
}

export function App() {
  const status = useWorld();
  const [lang, setLang] = useState<Lang>(detectLang);
  const [screen, setScreen] = useState<Screen>({ kind: 'home' });
  const t = STRINGS[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    storage.set('blitzmap.lang', lang);
  }, [lang]);

  return (
    <div className="mx-auto flex h-dvh max-w-xl flex-col overflow-hidden">
      {status.kind === 'loading' && <Centered>{t.loading}</Centered>}
      {status.kind === 'error' && <Centered>{t.loadError}</Centered>}
      {status.kind === 'ready' && screen.kind === 'home' && (
        <Home
          world={status.world}
          t={t}
          lang={lang}
          setLang={setLang}
          onStart={(mode, setup) => setScreen({ kind: 'game', mode, setup, key: Date.now() })}
          onStartRace={(setup) => setScreen({ kind: 'race', setup, key: Date.now() })}
        />
      )}
      {status.kind === 'ready' && screen.kind === 'game' && (
        <GameScreen
          key={screen.key}
          world={status.world}
          setup={screen.setup}
          lang={lang}
          t={t}
          onQuit={() => setScreen({ kind: 'home' })}
          onFinish={(outcome) => {
            const input = screen.setup.input ?? 'type';
            if (screen.mode === 'daily' && !readDaily(input)) {
              const jumps = outcome.route.length - 1;
              const record: DailyRecord = {
                score: computeScore(jumps, outcome.setup.par, outcome.seconds),
                jumps,
                par: outcome.setup.par,
                seconds: outcome.seconds,
              };
              storage.set(todayKey(input), JSON.stringify(record));
            }
            setScreen({
              kind: 'result',
              summary: { par: outcome.setup.par, seconds: outcome.seconds, route: { kind: 'cities', ids: outcome.route } },
            });
          }}
        />
      )}
      {status.kind === 'ready' && screen.kind === 'race' && (
        <CountryRaceScreen
          key={screen.key}
          setup={screen.setup}
          lang={lang}
          t={t}
          onQuit={() => setScreen({ kind: 'home' })}
          onFinish={(outcome) =>
            setScreen({
              kind: 'result',
              summary: { par: outcome.setup.par, seconds: outcome.seconds, route: { kind: 'countries', codes: outcome.route } },
            })
          }
        />
      )}
      {status.kind === 'ready' && screen.kind === 'result' && (
        <Result world={status.world} summary={screen.summary} t={t} lang={lang} onHome={() => setScreen({ kind: 'home' })} />
      )}
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-1 items-center justify-center p-6 font-display text-xl font-semibold">{children}</div>;
}

function Home({
  world,
  t,
  lang,
  setLang,
  onStart,
  onStartRace,
}: {
  world: World;
  t: Strings;
  lang: Lang;
  setLang: (l: Lang) => void;
  onStart: (mode: Mode, setup: GameSetup) => void;
  onStartRace: (setup: CountryRaceSetup) => void;
}) {
  const [scope, setScope] = useState<Scope>(() => {
    const saved = storage.get('blitzmap.scope');
    return SCOPES.find((s) => s === saved) ?? 'country';
  });
  const [continent, setContinent] = useState<Continent | 'any'>('any');
  const countries = useMemo(
    () =>
      playableCountries(world.db)
        .map(({ country: code }) => ({ code, name: countryName(code, lang) }))
        .sort((a, b) => a.name.localeCompare(b.name, lang)),
    [world, lang],
  );
  const [country, setCountry] = useState<string>(() => defaultCountry(countries.map((c) => c.code)));
  const [difficulty, setDifficulty] = useState<DifficultyId>('normal');
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState<InputMode>(savedInputMode);
  const chooseInput = (v: InputMode) => {
    setInput(v);
    storage.set('blitzmap.input', v);
  };
  const [sheet, setSheet] = useState<'free' | 'help' | null>(null);
  const daily = readDaily(input);
  const dailySetup = useMemo(
    () => generateChallenge(world.db, { seed: dailySeed(new Date()), difficulty: 'normal', continent: null }),
    [world],
  );

  function start(mode: Mode) {
    setBusy(true);
    // Let the "preparing" state paint before the (synchronous) generation.
    window.setTimeout(() => {
      const seed = `free-${Date.now()}-${Math.random()}`;
      if (mode === 'free' && scope === 'countries') {
        storage.set('blitzmap.scope', scope);
        onStartRace({ ...generateCountryRace(countryGraph, seed, difficulty), input });
        return;
      }
      const draw = (attempt: number): GameSetup => {
        const s = `${seed}-${attempt}`;
        if (scope === 'country') {
          return generateChallenge(world.db, { seed: s, difficulty, continent: null, country });
        }
        return generateChallenge(world.db, {
          seed: s,
          difficulty,
          continent: continent === 'any' ? null : continent,
          minPopulation: 200_000,
          minPar: 3,
          maxPar: 7,
        });
      };
      let setup: GameSetup | null = null;
      if (mode === 'daily') setup = forInput(world.db, dailySetup, input) ?? { ...dailySetup, input: 'type' };
      else {
        storage.set('blitzmap.scope', scope);
        if (scope === 'country') storage.set('blitzmap.country', country);
        for (let attempt = 0; setup === null && attempt < 10; attempt++) setup = forInput(world.db, draw(attempt), input);
        setup ??= { ...draw(0), input: 'type' };
      }
      onStart(mode, setup);
    }, 30);
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => setSheet('help')}
          aria-label={t.howToPlay}
          className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-ink bg-cream font-display font-bold"
        >
          ?
        </button>
        <div className="flex gap-1">
          {(['fr', 'en'] as const).map((l) => (
            <button
              key={l}
              onClick={() => setLang(l)}
              aria-pressed={lang === l}
              className={`rounded-lg border-2 border-ink px-2 py-0.5 text-xs font-extrabold uppercase ${lang === l ? 'bg-ink text-cream' : 'bg-cream'}`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-center gap-2 pt-[2vh] text-center">
        <div className="flex items-center gap-3">
          <LogoMark size={56} />
          <Wordmark size={42} />
        </div>
        <p className="max-w-xs font-bold text-ink-soft">{t.tagline}</p>
      </div>

      <div className="-mx-5 min-h-0 flex-1">
        <Suspense fallback={null}>
          <Globe world={world} from={world.db.get(dailySetup.startId)} to={world.db.get(dailySetup.targetId)} />
        </Suspense>
      </div>

      <div className="flex shrink-0 flex-col gap-3">
        <button className="btn bg-sun py-4 text-xl" disabled={busy} onClick={() => start('daily')} data-testid="daily">
          {busy ? t.generating : t.daily}
        </button>
        {daily && <p className="-mt-2 text-center text-sm font-bold text-ink-soft">{t.dailyDone(daily.score)}</p>}
        <button className="btn bg-primary" disabled={busy} onClick={() => setSheet('free')} data-testid="free-open">
          {t.freePlay}
        </button>
      </div>

      {sheet && (
        <div className="absolute inset-0 z-10 flex flex-col justify-end bg-ink/30" onClick={() => setSheet(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={sheet === 'free' ? t.freePlay : t.howToPlay}
            className="card m-3 flex flex-col gap-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold">{sheet === 'free' ? t.freePlay : t.howToPlay}</h2>
              <button
                type="button"
                onClick={() => setSheet(null)}
                aria-label={t.close}
                className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-ink bg-white font-bold"
              >
                ×
              </button>
            </div>
            {sheet === 'free' ? (
              <>
                <Segmented
                  label={t.inputMode}
                  value={input}
                  options={INPUT_MODES.map((v) => [v, t.inputModes[v]] as const)}
                  onChange={chooseInput}
                />
                <Segmented
                  label={t.scope}
                  value={scope}
                  options={SCOPES.map((v) => [v, t.scopes[v]] as const)}
                  onChange={setScope}
                />
                {scope === 'countries' ? (
                  <p className="text-sm font-semibold text-ink-soft">{t.race.rules}</p>
                ) : scope === 'country' ? (
                  <label className="flex flex-col gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wide text-ink-soft">{t.country}</span>
                    <select
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      data-testid="country"
                      className="rounded-xl border-2 border-ink bg-white px-3 py-2 font-bold"
                    >
                      {countries.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <Segmented
                    label={t.region}
                    value={continent}
                    options={(['any', 'EU', 'AM', 'AS', 'AF', 'OC'] as const).map((c) => [c, t.continents[c]])}
                    onChange={setContinent}
                  />
                )}
                <Segmented
                  label={t.difficulty}
                  value={difficulty}
                  options={(['easy', 'normal', 'hard'] as const).map((d) => [d, t.difficulties[d]])}
                  onChange={setDifficulty}
                />
                <button className="btn bg-primary" disabled={busy} onClick={() => start('free')} data-testid="free">
                  {busy ? t.generating : t.play}
                </button>
              </>
            ) : (
              <>
                <p className="font-semibold text-ink-soft">{t.pickRules}</p>
                <p className="font-semibold text-ink-soft">{t.rules}</p>
                <p className="text-xs text-ink-soft">{t.attribution}</p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-xs font-extrabold uppercase tracking-wide text-ink-soft">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            aria-pressed={value === v}
            onClick={() => onChange(v)}
            className={`rounded-xl border-2 border-ink px-3 py-1.5 text-sm font-bold ${value === v ? 'bg-lilac shadow-hard-sm' : 'bg-white'}`}
          >
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Result({
  world,
  summary,
  t,
  lang,
  onHome,
}: {
  world: World;
  summary: RaceSummary;
  t: Strings;
  lang: Lang;
  onHome: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const { par } = summary;
  const stops =
    summary.route.kind === 'cities'
      ? summary.route.ids.map((id) => ({ key: `${id}`, text: world.db.get(id).name }))
      : summary.route.codes.map((code) => ({ key: code, text: `${flag(code)} ${countryName(code, lang)}` }));
  const jumps = stops.length - 1;
  const score = computeScore(jumps, par, summary.seconds);
  const { label } = golfLabel(jumps, par);
  const time = formatTime(summary.seconds);

  async function share() {
    try {
      await navigator.clipboard.writeText(t.shareText(t.golf[label], jumps, par, time, score));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5" data-testid="result">
      <div className="flex flex-col items-center gap-2 pt-6 text-center">
        <LogoMark size={56} />
        <h1 className="font-display text-4xl font-bold">{t.result.title}</h1>
        <div className="rounded-full border-[3px] border-ink bg-sun px-4 py-1 font-display text-lg font-bold shadow-hard-sm">
          {t.golf[label]}
        </div>
      </div>
      <div className="card grid grid-cols-3 gap-2 p-4 text-center font-display">
        <Big label={t.jumps} value={`${jumps}`} />
        <Big label={t.par} value={`${par}`} />
        <Big label={t.time} value={time} />
        <div className="col-span-3 mt-2 border-t-2 border-dashed border-ink/30 pt-3">
          <Big label={t.result.score} value={`${score}`} />
        </div>
      </div>
      <div className="card p-4">
        <h2 className="mb-2 font-display text-lg font-bold">{t.result.route}</h2>
        <ol className="flex flex-wrap items-center gap-x-1 gap-y-1 text-sm font-bold">
          {stops.map((stop, i) => (
            <li key={`${i}-${stop.key}`} className="flex items-center gap-1">
              {i > 0 && <span className="text-jump">⚡</span>}
              <span>{stop.text}</span>
            </li>
          ))}
        </ol>
      </div>
      <button className="btn bg-lemon" onClick={share}>
        {copied ? t.result.copied : t.result.share}
      </button>
      <button className="btn bg-primary" onClick={onHome}>
        {t.result.home}
      </button>
    </div>
  );
}

function Big({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="font-sans text-xs font-bold uppercase tracking-wide text-ink-soft">{label}</div>
      <div className="text-3xl font-bold tabular-nums">{value}</div>
    </div>
  );
}
