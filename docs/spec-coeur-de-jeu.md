# BlitzMap : spécification du cœur de jeu (v0.1)

Ce document décrit les règles que le module `src/core` implémente. Chaque règle a un test dans `src/core/*.test.ts`.
Les valeurs numériques sont des réglages de départ, regroupés dans `src/core/config.ts`, à ajuster après les premiers tests de jeu.

## 1. Données

- Source : GeoNames `cities1000` (licence CC BY 4.0), via le paquet npm `cities-with-1000` (instantané de mars 2020).
- Le script `scripts/build-cities.ts` produit `public/data/cities.json` :
  - villes de **5 000 habitants et plus** (environ 49 000 villes) ;
  - pour chaque ville : nom, latitude, longitude, pays, population, continent, noms alternatifs en alphabet latin.
- Le continent est déduit du fuseau horaire GeoNames (`Europe/…`, `America/…`, etc.).

## 2. Saisie d'un nom de ville

- Normalisation : minuscules, accents retirés, `st`/`ste` en tête de mot lus comme `saint`/`sainte`, puis tout caractère non alphanumérique retiré.
  Exemple : « St-Étienne », « saint etienne » et « Saint-Etienne » donnent la même clé `saintetienne`.
- Un nom correspond à une ville si la clé égale celle de son nom principal ou d'un de ses noms alternatifs.
- Pas d'autocomplétion : le joueur doit taper un nom complet.

## 3. Cercle de saut

- **Rayon de base** `r0(ville)` : distance à la *k*-ième ville de référence la plus proche (villes de 15 000 habitants et plus, *k* = 12), multipliée par un facteur de difficulté, puis bornée entre un minimum et un maximum.
  Le rayon est donc plus large là où les villes sont rares (Sibérie) et plus serré là où elles sont denses (Pays-Bas).
- **Croissance** : le rayon passe linéairement de `r0` à `G × r0` en `T` secondes, puis reste à `G × r0`.
- **Réinitialisation** : après chaque saut réussi, le chronomètre du cercle repart de zéro autour de la nouvelle ville.

## 4. Validation d'une saisie

Dans l'ordre :

1. Aucune ville ne porte ce nom → `inconnue`.
2. Les villes de ce nom déjà visitées sont écartées. S'il n'en reste aucune → `déjà visitée`.
3. Parmi les villes restantes, on garde celles dans le cercle actuel. S'il n'en reste aucune → `hors de portée`, avec la distance manquante pour la plus proche.
4. Homonymes : on garde la ville à portée la plus peuplée.
5. Si la ville retenue est l'arrivée, la partie est gagnée. Sinon, le joueur y saute.

Une saisie refusée ne coûte rien d'autre que du temps. Les erreurs sont comptées pour les statistiques.

## 5. Par

- Le par est le nombre minimal de sauts (arrivée comprise) pour relier le départ à l'arrivée, en supposant à chaque étape un rayon de référence égal au rayon atteint à `T/2`.
- Il est calculé par un parcours en largeur sur les villes jouables.

## 6. Score

- Score = `max(0, 1000 + 150 × (par − sauts))` + bonus de temps `max(0, 500 − 2 × secondes)`.
- Libellé façon golf : « Albatros » (par − 3 ou mieux), « Aigle » (−2), « Birdie » (−1), « Par », « Bogey » (+1), « Double bogey » (+2), puis « +N ».

## 7. Défi du jour

- Graine = date UTC au format `AAAA-MM-JJ`.
- Départ et arrivée tirés parmi les villes de 500 000 habitants et plus (des villes connues), du même continent, avec un par entre 4 et 8 en difficulté normale.
- Tout le monde reçoit le même trajet le même jour.

## 8. Difficultés

| Réglage | Facile | Normal | Difficile |
| --- | --- | --- | --- |
| Facteur du rayon de base | 1,4 | 1,0 | 0,75 |
| Croissance maximale G | 3,0 | 2,5 | 2,0 |
| Durée de croissance T | 20 s | 30 s | 40 s |

## 9. Points ouverts (à trancher par Greg)

- Sauts au-dessus de la mer : pour l'instant la distance à vol d'oiseau compte normalement.
- Taille minimale des villes acceptées : 5 000 habitants pour l'instant, identique pour toutes les difficultés.
- Le par suppose un rayon atteint à mi-croissance : à confirmer en jouant.
