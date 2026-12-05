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
- No autocomplete: the player must type a full name.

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
- Golf-style label: "Albatross" (par − 3 or better), "Eagle" (−2), "Birdie" (−1), "Par", "Bogey" (+1), "Double bogey" (+2), then "Over par".

## 7. Daily challenge

- Seed = UTC date as `YYYY-MM-DD`.
- Continent picked from the seed (weighted: Europe 30%, Americas 25%, Asia 25%, Africa 12%, Oceania 8%).
- Start and target drawn among cities of 500,000 inhabitants or more on that continent, with a par between 4 and 8 on normal difficulty.
- Everyone gets the same route on the same day.

## 8. Difficulty levels

| Setting | Easy | Normal | Hard |
| --- | --- | --- | --- |
| Base radius factor | 1.4 | 1.0 | 0.75 |
| Maximum growth G | 3.0 | 2.5 | 2.0 |
| Growth time T | 20 s | 30 s | 40 s |

## 9. Open points (product owner to decide)

- Jumps over the sea: for now the straight-line distance counts normally.
- Minimum size of accepted cities: 5,000 inhabitants for now, the same for every difficulty.
- The par assumes the radius reached at mid-growth: to be confirmed by playing.
