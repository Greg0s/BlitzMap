import type { GolfLabel } from '../core/score';
import type { Continent, DifficultyId, JokerId } from '../core/types';

export type Lang = 'fr' | 'en';

const fr = {
  tagline: 'Une course géographique, mille chemins.',
  daily: 'Défi du jour',
  dailyDone: (score: number) => `Fait aujourd’hui · ${score} pts`,
  freePlay: 'Partie libre',
  howToPlay: 'Comment jouer',
  close: 'Fermer',
  play: 'Jouer',
  region: 'Région',
  scope: 'Terrain de jeu',
  scopes: { country: 'Un pays', continent: 'Un continent', countries: 'De pays en pays' },
  country: 'Pays',
  difficulty: 'Difficulté',
  difficulties: { easy: 'Facile', normal: 'Normal', hard: 'Difficile' } satisfies Record<DifficultyId, string>,
  continents: {
    any: 'Au hasard',
    EU: 'Europe',
    AM: 'Amériques',
    AS: 'Asie',
    AF: 'Afrique',
    OC: 'Océanie',
  } satisfies Record<Continent | 'any', string>,
  rules:
    'Rejoins la ville d’arrivée en tapant des villes, chacune dans le cercle autour de ta position. Le cercle grandit avec le temps et repart à zéro après chaque saut.',
  loading: 'Chargement des villes…',
  generating: 'Préparation du trajet…',
  loadError: 'Impossible de charger les données.',
  from: 'Départ',
  to: 'Arrivée',
  jumps: 'Sauts',
  par: 'Par',
  time: 'Temps',
  inputPlaceholder: 'Tape une ville dans le cercle',
  jump: 'Sauter',
  giveUp: 'Abandonner',
  view2d: 'Carte 2D',
  view3d: 'Vue 3D',
  fb: {
    unknown: (name: string) => `Je ne connais pas « ${name} ». Vérifie l’orthographe.`,
    visited: (city: string) => `Déjà visitée : ${city}.`,
    outOfCountry: (city: string, country: string) => `${city} (${country}) est hors du pays de la course.`,
    outOfRange: (city: string, km: number) => `${city} est hors de portée : il manque ${km} km.`,
    jump: (city: string, country: string) => `Saut vers ${city} (${country}) !`,
  },
  race: {
    rules: 'Rejoins le pays d’arrivée en passant de pays voisin en pays voisin. Les traversées en mer de moins de 300 km comptent aussi.',
    placeholder: 'Tape un pays voisin',
    here: 'Tu es ici :',
    unknown: (name: string) => `Je ne connais pas le pays « ${name} ».`,
    visited: (country: string) => `Déjà visité : ${country}.`,
    notNeighbour: (country: string, here: string) => `${country} et ${here} ne sont pas voisins.`,
    byLand: (country: string) => `Frontière franchie : ${country} !`,
    bySea: (country: string) => `Traversée en mer vers ${country} !`,
  },
  result: {
    title: 'Arrivé !',
    score: 'Score',
    route: 'Ton trajet',
    share: 'Copier le résultat',
    copied: 'Copié !',
    again: 'Nouvelle partie',
    home: 'Accueil',
  },
  golf: {
    albatross: 'Albatros',
    eagle: 'Aigle',
    birdie: 'Birdie',
    par: 'Par',
    bogey: 'Bogey',
    double_bogey: 'Double bogey',
    over: 'Au-dessus du par',
  } satisfies Record<GolfLabel, string>,
  attribution: 'Données : GeoNames (CC BY 4.0), Natural Earth, relief Terrain Tiles (Mapzen, SRTM, GMTED, ETOPO1).',
  shareText: (label: string, jumps: number, par: number, time: string, score: number) =>
    `BlitzMap ${label} : ${jumps} sauts (par ${par}) en ${time}, ${score} pts`,
  jokers: {
    title: 'Jokers',
    names: { radar: 'Radar', letter: 'Initiale', jump: 'Saut auto' } satisfies Record<JokerId, string>,
    help: {
      radar: 'Montre les villes du cercle, sans leur nom.',
      letter: 'Donne l’initiale d’une ville du cercle qui te rapproche.',
      jump: 'Saute tout seul vers une ville qui te rapproche.',
    } satisfies Record<JokerId, string>,
    cost: (seconds: number) => `+${seconds} s`,
    left: (n: number) => `reste ${n}`,
    radar: (n: number) => `Radar : ${n} ville${n > 1 ? 's' : ''} dans le cercle.`,
    letter: (letter: string) => `Indice : une ville du cercle commence par « ${letter} ».`,
    jump: (city: string, country: string) => `Saut auto vers ${city} (${country}).`,
    noCity: 'Aucune ville dans le cercle pour l’instant : attends qu’il grandisse.',
  },
  suggestions: 'Villes du cercle',
};

export type Strings = typeof fr;

const en: Strings = {
  tagline: 'One geography race, a thousand routes.',
  daily: 'Daily challenge',
  dailyDone: (score: number) => `Done today · ${score} pts`,
  freePlay: 'Free play',
  howToPlay: 'How to play',
  close: 'Close',
  play: 'Play',
  region: 'Region',
  scope: 'Playing field',
  scopes: { country: 'One country', continent: 'One continent', countries: 'Country to country' },
  country: 'Country',
  difficulty: 'Difficulty',
  difficulties: { easy: 'Easy', normal: 'Normal', hard: 'Hard' },
  continents: { any: 'Random', EU: 'Europe', AM: 'Americas', AS: 'Asia', AF: 'Africa', OC: 'Oceania' },
  rules:
    'Reach the target city by typing cities, each inside the circle around you. The circle grows over time and resets after every jump.',
  loading: 'Loading cities…',
  generating: 'Preparing your route…',
  loadError: 'Could not load the data.',
  from: 'Start',
  to: 'Target',
  jumps: 'Jumps',
  par: 'Par',
  time: 'Time',
  inputPlaceholder: 'Type a city inside the circle',
  jump: 'Jump',
  giveUp: 'Give up',
  view2d: '2D map',
  view3d: '3D view',
  fb: {
    unknown: (name) => `I don’t know “${name}”. Check the spelling.`,
    visited: (city) => `Already visited: ${city}.`,
    outOfCountry: (city, country) => `${city} (${country}) is outside this race’s country.`,
    outOfRange: (city, km) => `${city} is out of range: ${km} km short.`,
    jump: (city, country) => `Jumped to ${city} (${country})!`,
  },
  race: {
    rules: 'Reach the target country by moving from one neighbouring country to the next. Sea crossings under 300 km count too.',
    placeholder: 'Type a neighbouring country',
    here: 'You are here:',
    unknown: (name) => `I don’t know the country “${name}”.`,
    visited: (country) => `Already visited: ${country}.`,
    notNeighbour: (country, here) => `${country} and ${here} are not neighbours.`,
    byLand: (country) => `Border crossed: ${country}!`,
    bySea: (country) => `Sailed to ${country}!`,
  },
  result: {
    title: 'You made it!',
    score: 'Score',
    route: 'Your route',
    share: 'Copy result',
    copied: 'Copied!',
    again: 'New game',
    home: 'Home',
  },
  golf: {
    albatross: 'Albatross',
    eagle: 'Eagle',
    birdie: 'Birdie',
    par: 'Par',
    bogey: 'Bogey',
    double_bogey: 'Double bogey',
    over: 'Over par',
  },
  attribution: 'Data: GeoNames (CC BY 4.0), Natural Earth, elevation Terrain Tiles (Mapzen, SRTM, GMTED, ETOPO1).',
  shareText: (label, jumps, par, time, score) => `BlitzMap ${label}: ${jumps} jumps (par ${par}) in ${time}, ${score} pts`,
  jokers: {
    title: 'Jokers',
    names: { radar: 'Radar', letter: 'First letter', jump: 'Auto-jump' },
    help: {
      radar: 'Shows the cities inside the circle, without their names.',
      letter: 'Gives the first letter of a city in the circle that gets you closer.',
      jump: 'Jumps on its own to a city that gets you closer.',
    },
    cost: (seconds) => `+${seconds} s`,
    left: (n) => `${n} left`,
    radar: (n) => `Radar: ${n} ${n > 1 ? 'cities' : 'city'} inside the circle.`,
    letter: (letter) => `Hint: a city in the circle starts with “${letter}”.`,
    jump: (city, country) => `Auto-jump to ${city} (${country}).`,
    noCity: 'No city inside the circle yet: wait for it to grow.',
  },
  suggestions: 'Cities inside the circle',
};

export const STRINGS: Record<Lang, Strings> = { fr, en };

export function countryName(code: string, lang: Lang): string {
  try {
    return new Intl.DisplayNames([lang], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** localStorage can be missing or throw (private mode, sandboxed frames). */
export const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Not persisted: fine for conveniences.
    }
  },
};

export function detectLang(): Lang {
  const saved = storage.get('blitzmap.lang');
  if (saved === 'fr' || saved === 'en') return saved;
  return navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}
