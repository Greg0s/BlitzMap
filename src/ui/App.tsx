import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { dailySeed, generateChallenge } from '../core/challenge';
import type { GameSetup } from '../core/game';
import { computeScore, golfLabel } from '../core/score';
import type { Continent, DifficultyId } from '../core/types';
import { GameScreen, type GameOutcome } from './GameScreen';
import { detectLang, formatTime, storage, STRINGS, type Lang, type Strings } from './i18n';
import { LogoMark, Wordmark } from './Logo';
import { useWorld, type World } from './useWorld';

const Globe = lazy(() => import('./three/Globe').then((m) => ({ default: m.Globe })));

type Mode = 'daily' | 'free';
type Screen =
  | { kind: 'home' }
  | { kind: 'game'; mode: Mode; setup: GameSetup; key: number }
  | { kind: 'result'; mode: Mode; outcome: GameOutcome };

interface DailyRecord {
  score: number;
  jumps: number;
  par: number;
  seconds: number;
}

const todayKey = () => `blitzmap.daily.${dailySeed(new Date())}`;

function readDaily(): DailyRecord | null {
  try {
    const raw = storage.get(todayKey());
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
    <div className="mx-auto flex h-full max-w-xl flex-col">
      {status.kind === 'loading' && <Centered>{t.loading}</Centered>}
      {status.kind === 'error' && <Centered>{t.loadError}</Centered>}
      {status.kind === 'ready' && screen.kind === 'home' && (
        <Home
          world={status.world}
          t={t}
          lang={lang}
          setLang={setLang}
          onStart={(mode, setup) => setScreen({ kind: 'game', mode, setup, key: Date.now() })}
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
            if (screen.mode === 'daily' && !readDaily()) {
              const jumps = outcome.route.length - 1;
              const record: DailyRecord = {
                score: computeScore(jumps, outcome.setup.par, outcome.seconds),
                jumps,
                par: outcome.setup.par,
                seconds: outcome.seconds,
              };
              storage.set(todayKey(), JSON.stringify(record));
            }
            setScreen({ kind: 'result', mode: screen.mode, outcome });
          }}
        />
      )}
      {status.kind === 'ready' && screen.kind === 'result' && (
        <Result world={status.world} outcome={screen.outcome} t={t} onHome={() => setScreen({ kind: 'home' })} />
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
}: {
  world: World;
  t: Strings;
  lang: Lang;
  setLang: (l: Lang) => void;
  onStart: (mode: Mode, setup: GameSetup) => void;
}) {
  const [continent, setContinent] = useState<Continent | 'any'>('any');
  const [difficulty, setDifficulty] = useState<DifficultyId>('normal');
  const [busy, setBusy] = useState(false);
  const daily = readDaily();
  const dailySetup = useMemo(
    () => generateChallenge(world.db, { seed: dailySeed(new Date()), difficulty: 'normal', continent: null }),
    [world],
  );

  function start(mode: Mode) {
    setBusy(true);
    // Let the "preparing" state paint before the (synchronous) generation.
    window.setTimeout(() => {
      const setup =
        mode === 'daily'
          ? dailySetup
          : generateChallenge(world.db, {
              seed: `free-${Date.now()}-${Math.random()}`,
              difficulty,
              continent: continent === 'any' ? null : continent,
              minPopulation: 200_000,
              minPar: 3,
              maxPar: 7,
            });
      onStart(mode, setup);
    }, 30);
  }

  return (
    <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-5">
      <div className="flex justify-end gap-1">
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

      <div className="flex flex-col items-center gap-3 pt-4 text-center">
        <div className="flex items-center gap-3">
          <LogoMark size={72} />
          <Wordmark size={48} />
        </div>
        <p className="max-w-xs font-bold text-ink-soft">{t.tagline}</p>
      </div>

      <div className="-mx-5 -my-2 h-72 shrink-0">
        <Suspense fallback={null}>
          <Globe world={world} from={world.db.get(dailySetup.startId)} to={world.db.get(dailySetup.targetId)} />
        </Suspense>
      </div>

      <button className="btn bg-sun py-4 text-xl" disabled={busy} onClick={() => start('daily')} data-testid="daily">
        {busy ? t.generating : t.daily}
      </button>
      {daily && <p className="-mt-4 text-center text-sm font-bold text-ink-soft">{t.dailyDone(daily.score)}</p>}

      <div className="card flex flex-col gap-4 p-4">
        <h2 className="font-display text-xl font-bold">{t.freePlay}</h2>
        <Segmented
          label={t.region}
          value={continent}
          options={(['any', 'EU', 'AM', 'AS', 'AF', 'OC'] as const).map((c) => [c, t.continents[c]])}
          onChange={setContinent}
        />
        <Segmented
          label={t.difficulty}
          value={difficulty}
          options={(['easy', 'normal', 'hard'] as const).map((d) => [d, t.difficulties[d]])}
          onChange={setDifficulty}
        />
        <button className="btn bg-primary" disabled={busy} onClick={() => start('free')} data-testid="free">
          {t.play}
        </button>
      </div>

      <p className="text-sm font-semibold text-ink-soft">{t.rules}</p>
      <p className="mt-auto text-xs text-ink-soft">{t.attribution}</p>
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

function Result({ world, outcome, t, onHome }: { world: World; outcome: GameOutcome; t: Strings; onHome: () => void }) {
  const [copied, setCopied] = useState(false);
  const jumps = outcome.route.length - 1;
  const score = computeScore(jumps, outcome.setup.par, outcome.seconds);
  const { label } = golfLabel(jumps, outcome.setup.par);
  const time = formatTime(outcome.seconds);

  async function share() {
    try {
      await navigator.clipboard.writeText(t.shareText(t.golf[label], jumps, outcome.setup.par, time, score));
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
        <Big label={t.par} value={`${outcome.setup.par}`} />
        <Big label={t.time} value={time} />
        <div className="col-span-3 mt-2 border-t-2 border-dashed border-ink/30 pt-3">
          <Big label={t.result.score} value={`${score}`} />
        </div>
      </div>
      <div className="card p-4">
        <h2 className="mb-2 font-display text-lg font-bold">{t.result.route}</h2>
        <ol className="flex flex-wrap items-center gap-x-1 gap-y-1 text-sm font-bold">
          {outcome.route.map((id, i) => (
            <li key={id} className="flex items-center gap-1">
              {i > 0 && <span className="text-jump">⚡</span>}
              <span>{world.db.get(id).name}</span>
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
