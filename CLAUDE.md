# BlitzMap

Geography racing game: type cities inside a growing jump circle to travel from a start city to a target city. Web first, Android later (Capacitor). The product owner writes in French; UI strings are FR + EN.

## Layout

- `src/core/` — pure game rules (no DOM, no React). Every rule has a test in `src/core/core.test.ts`. Spec: `docs/spec-coeur-de-jeu.md` (French). Tunable numbers live only in `src/core/config.ts`.
- `src/ui/` — React screens and the d3-geo map. All user-facing text goes through `src/ui/i18n.ts`.
- `src/data/format.ts` — compact row format of `public/data/cities.json` (generated, git-ignored).
- `scripts/build-cities.ts` — builds the city file from GeoNames (`cities-with-1000` package).

## Commands

- `npm test` — unit tests; `npm run typecheck`; `npm run build`.
- `npm run e2e` — Playwright. In sandboxes without downloaded browsers, set `PW_CHROMIUM_PATH` to a Chromium binary.
- `npm run stats` — prints radii, pars and daily challenges on real data; run it after changing `config.ts`.

## Rules for changes

- Keep `src/core` pure and deterministic: pass time (`nowMs`) and seeds in, never read clocks or `Math.random` inside core.
- When a rule changes, update the spec and its test in the same change.
- Design tokens (pastel contrasté palette, Fredoka/Nunito, 3px ink borders, 4px hard shadow) are in `src/index.css`.
