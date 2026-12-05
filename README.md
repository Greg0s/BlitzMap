# BlitzMap

A geography race: link a start city to a target city by typing cities, each inside the jump circle of the previous one.

Prototype v0.1: single-player browser game, 2D map, daily challenge and free play, in French and English.

## Getting started

```bash
npm install
npm run dev        # generates public/data/cities.json on first run
```

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm test` | Game core unit tests (Vitest) |
| `npm run typecheck` | TypeScript check |
| `npm run e2e` | End-to-end test (Playwright) |
| `npm run data` | Rebuilds the city data |
| `npm run data:elevation` | Rebuilds the elevation grid (needs network) |
| `npm run stats` | Prints radii, pars and daily challenges on real data, to tune `src/core/config.ts` |
| `npm run build:static` | Static build with relative paths, for hosting in a subfolder |

## Deployment

Every push to `main` runs `.github/workflows/deploy.yml`: unit tests, `npm run build:static`, then a deploy to GitHub Pages at https://greg0s.github.io/BlitzMap/. In the repository settings, Pages must use **GitHub Actions** as its source.

## Layout

- `src/core/`: game rules, no UI, fully tested. Specification: [docs/core-spec.md](docs/core-spec.md).
- `src/ui/`: React UI (home, game, result, d3-geo 2D map).
- `src/ui/three/`: three.js low-poly globe (home) and diorama (game).
- `src/data/`: city file format.
- `scripts/`: data generation and statistics.

## Data

- Cities: [GeoNames](https://www.geonames.org/) (CC BY 4.0), via the `cities-with-1000` npm package.
- Base map: [Natural Earth](https://www.naturalearthdata.com/) via `world-atlas`.
- Elevation: [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) (Mapzen; sources include SRTM, GMTED2010 and ETOPO1), downsampled to `public/data/elevation.png` by `npm run data:elevation`.
