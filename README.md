# BlitzMap

Course géographique : relie une ville de départ à une ville d'arrivée en tapant des villes, chacune dans le cercle de saut de la précédente.

Prototype v0.1 : jeu solo dans le navigateur, carte 2D, défi du jour et parties libres, en français et en anglais.

## Démarrer

```bash
npm install
npm run dev        # génère public/data/cities.json au premier lancement
```

## Commandes

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Serveur de développement |
| `npm test` | Tests unitaires du cœur de jeu (Vitest) |
| `npm run typecheck` | Vérification TypeScript |
| `npm run e2e` | Test de bout en bout (Playwright) |
| `npm run data` | Régénère les données de villes |
| `npm run stats` | Affiche rayons, pars et défis du jour sur les vraies données, pour régler `src/core/config.ts` |

## Organisation

- `src/core/` : règles du jeu, sans interface, entièrement testées. Spécification : [docs/spec-coeur-de-jeu.md](docs/spec-coeur-de-jeu.md).
- `src/ui/` : interface React (accueil, partie, résultat, carte d3-geo).
- `src/data/` : format du fichier de villes.
- `scripts/` : génération des données et statistiques.

## Données

- Villes : [GeoNames](https://www.geonames.org/) (CC BY 4.0), via le paquet npm `cities-with-1000`.
- Fonds de carte : [Natural Earth](https://www.naturalearthdata.com/) via `world-atlas`.
