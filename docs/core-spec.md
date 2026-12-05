# BlitzMap: game core specification (v0.1)

This document describes the rules implemented by `src/core`. Each rule has a test in `src/core/*.test.ts`.
Numeric values are starting settings, grouped in `src/core/config.ts`, to be tuned after the first playtests.

## 1. Data

- Source: GeoNames `cities1000` (CC BY 4.0 license), via the `cities-with-1000` npm package (March 2020 snapshot).
- `scripts/build-cities.ts` produces `public/data/cities.json`:
  - cities with **5,000 inhabitants or more** (about 49,000 cities);
  - for each city: name, latitude, longitude, country, population, continent, Latin-script alternate names.
- The continent is derived from the GeoNames time zone (`Europe/…`, `America/…`, etc.).

## 2. City name input

- Normalization: lowercase, accents removed, `st`/`ste` at the start of a word read as `saint`/`sainte`, then every non-alphanumeric character removed.
  Example: "St-Étienne", "saint etienne" and "Saint-Etienne" all give the key `saintetienne`.
- A name matches a city if its key equals the key of the city's main name or of one of its alternate names.
- Normal and hard: no autocomplete, the player must type a full name.
- Easy (typing mode, see section 13 for pick mode): once the typed key has 2 characters or more, up to 5 suggestions are shown: cities inside the current circle, not yet visited and allowed in the game, whose main or alternate name key starts with the typed key. Main-name matches come first, then alternate-name matches (GeoNames alternate names include historical names and transliterations), each most populous first. An alternate-name suggestion shows the matched name and the main name (e.g. "Varsovie · Warszawa"); two suggestions never share a name. Picking one submits that name. Cities outside the circle are never suggested.

## 3. Jump circle

- **Base radius** `r0(city)`: distance to the *k*-th nearest reference city (cities with 15,000 inhabitants or more, *k* = 12), multiplied by a difficulty factor, then clamped between a minimum and a maximum.
  The radius is therefore wider where cities are scarce (Siberia) and tighter where they are dense (Netherlands).
- **Growth**: the radius grows linearly from `r0` to `G × r0` over `T` seconds, then stays at `G × r0`.
- **Reset**: after each successful jump, the circle timer restarts around the new city.

## 4. Input validation

In order:

1. No city has this name → `unknown`.
2. Cities with this name that were already visited are discarded. If none remain → `visited`.
3. Among the remaining cities, keep those inside the current circle. If none remain → `out_of_range`, with the missing distance for the nearest one.
4. Homonyms: the target wins if it is in range, otherwise the most populous city in range.
5. If the chosen city is the target, the game is won. Otherwise the player jumps there.

A rejected input costs nothing but time. Errors are counted for statistics.

## 5. Par

- The par is the fewest jumps (target included) from start to target, assuming at every step a reference radius equal to the radius reached at `T/2`.
- It is computed with a breadth-first search over playable cities.

## 6. Score

- Score = `max(0, 1000 + 150 × (par − jumps))` + time bonus `max(0, 500 − 2 × seconds)`.
- `seconds` is the race clock: real time plus the seconds added by jokers (section 12).
- Golf-style label: "Albatross" (par − 3 or better), "Eagle" (−2), "Birdie" (−1), "Par", "Bogey" (+1), "Double bogey" (+2), then "Over par".

## 7. Daily challenge

- Seed = UTC date as `YYYY-MM-DD`.
- Continent picked from the seed (weighted: Europe 30%, Americas 25%, Asia 25%, Africa 12%, Oceania 8%).
- Start and target drawn among cities of 500,000 inhabitants or more on that continent, with a par between 4 and 8 on normal difficulty.
- Everyone gets the same route on the same day.

## 8. Country mode

- The player picks one country. Start, target and every jump must be cities of that country.
- Validation adds one step between steps 2 and 3 of section 4: among the remaining cities, keep those of the country. If none remain → `out_of_country` (the most populous match is reported). Homonyms are resolved among the country's cities only.
- **Radius**: density only counts the country's own cities. The reference population is 15,000, lowered for small countries to the population of their 60th biggest city, so that they still have enough reference cities. A border city therefore gets a wider circle than in world mode.
- **Par**: the breadth-first search only goes through the country's cities.
- **Offered countries**: those with at least 80 playable cities (74 countries on the current data), listed by name.
- **Draw**: start and target come from the country's best-known cities: its biggest cities (5% of its playable cities, between 15 and 40), skipping any city within 15 km of a bigger one already kept (districts, suburbs). The par aims for 3 to 6 jumps; small countries can fall back to 2.

## 9. Country to country

A separate race with no circle: the player goes from a start country to a target country by typing neighbouring countries (`src/core/countryRace.ts`).

- **Graph** (`src/data/countries.json`, built by `npm run data:countries` from Natural Earth 1:50m): two countries are neighbours when they share a land border, or when their coasts are at most 300 km apart (sea crossing, e.g. France–United Kingdom, Japan–South Korea).
- **Overseas parts**: a part of a country more than 1,000 km from the rest of its territory (by a chain of parts) is left out of the links. French Guiana or Réunion do not make France a neighbour of Brazil or Mauritius.
- **Names**: English and French names, plus common aliases (USA, Angleterre, Hollande, RDC…). Matching uses the same normalization as city names.
- **Validation**, in order: unknown name → `unknown`; every matching country already visited → `visited`; no matching country linked to the current one → `not_neighbour`; otherwise jump (by land or sea). A homonym ("Congo") resolves to the target if it is linked, else to the first linked match.
- **Par**: fewest jumps from start to target (breadth-first search).
- **Draw**: start and target among countries of at least 20,000 km² that have a neighbour, with a par of 2–3 (easy), 3–5 (normal) or 5–8 (hard). Countries out of reach (New Zealand) never come up.
- **Score**: same formula as city races (section 6).

## 10. Difficulty levels

| Setting | Easy | Normal | Hard |
| --- | --- | --- | --- |
| Base radius factor | 1.4 | 1.0 | 0.75 |
| Maximum growth G | 3.0 | 2.5 | 2.0 |
| Growth time T | 20 s | 30 s | 40 s |
| Autocomplete (section 2) | yes | no | no |

## 11. Open points (product owner to decide)

- Jumps over the sea: for now the straight-line distance counts normally.
- Minimum size of accepted cities: 5,000 inhabitants for now, the same for every difficulty.
- The par assumes the radius reached at mid-growth: to be confirmed by playing.

## 12. Jokers

Aids for when the player is stuck. Each one adds seconds to the race clock, which lowers the time bonus.

| Joker | Effect | Cost | Uses per game |
| --- | --- | --- | --- |
| Radar | Shows the cities inside the circle as unnamed dots, until the next jump | +10 s | 3 |
| First letter | Gives the first letter of the best city, until the next jump | +20 s | 3 |
| Auto-jump | Jumps to the best city; it counts as a jump | +45 s | 1 |

- **Reachable cities**: cities inside the current circle, not yet visited, and allowed in the game (the country's cities in country mode). The radar shows at most the 60 most populous ones; the dots follow the circle as it grows.
- **Best city**: the target if it is reachable; otherwise, among the 5 reachable cities closest to the target, the most populous one (a well-known city that gets closer).
- Radar and First letter cannot be used twice on the same leg. A joker that would do nothing (no use left, game over, hint already shown, no reachable city yet) costs nothing.
- Same settings for every difficulty, daily challenge included.

## 13. Pick mode

The default way to play (`src/core/pick.ts`). Instead of typing a name, the player picks one of the cities offered at each jump: recognising a city is much easier than recalling one, so the player is never stuck. Typing (sections 2 to 4, jokers in section 12) stays as the expert mode. The setup's `input` field says which mode a race uses (`'type'` when absent).

- **Circle**: fixed at the full-grown radius, `G × r0` (no growth, no time pressure on the circle).
- **Pool**: unvisited cities of the game inside the circle, at least 30% of the radius away (real jumps, no suburbs; this rule is dropped if it leaves nothing), most populous first, skipping any city closer than 12% of the radius to a bigger pool city, capped at 30 cities.
- **Best city**: the target when it is in the circle; otherwise the most populous pool city whose gain (how much closer to the target it is than the current city) is at least 75% of the largest gain in the pool.
- **Decoys**: 3 pool cities whose gain is at least 30% of the radius below the best one: 2 "sideways" (losing at most 30% of the radius) and 1 "backwards" (losing more), each drawn among the 8 best-known of its kind. Missing kinds are filled with other decoys, then with the weakest remaining pool cities.
- The 4 options are shuffled. The draw is seeded by start, target and the route so far: the same route always gets the same options (daily challenge included).
- **Picking**: every offered city is a jump (a win on the target). A pick that is not the best city counts as an error and the feedback names the best city and the gain or loss in km. A city that is not offered is refused.
- **Par**: the jumps made by always picking the best city (at most 30; a draw where this fails is redrawn, and the daily challenge falls back to typing).
- **Easy**: the offered cities are also shown on the map, without their names.
- **Score**: same formula as section 6, with the pick par.
- **Country to country**: options are the unvisited neighbours of the current country (all neighbours if none is left): the best is the one with the fewest jumps to the target, plus up to 3 others drawn from the seed. Par is unchanged (section 9).
- Settings: `PICK` in `src/core/config.ts`.
