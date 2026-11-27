## Why

La météo du sprint (nouveau dépôt `meteo-sprint`) a besoin d'une Realtime Database, et le quota de projets Firebase gratuits de l'auteur est atteint. La météo se joue en début de rétro et le ROTI à la fin, dans la même réunion et avec les mêmes personnes : partager `roti-vleroy` ne recrée pas la concurrence sur les 100 connexions simultanées qui avait fait quitter `poker-planning-vleroy`.

## What Changes

- **Projet partagé** : `roti-vleroy` accueille la branche `meteo` en plus de la branche `roti`. Ce dépôt reste le seul à publier les règles du projet, comme `wip-limit-game` le fait pour `context-switching-game`.
- **Règles** : `database.rules.json` reçoit la branche `meteo` (équipes, clé d'animation illisible, historique de totaux, salles, votes cachés, présence, purge à 30 jours), décrite dans les specs du changement `creer-meteo` du dépôt `meteo-sprint`.
- **Tests** : le test « projet dédié » devient « projet partagé avec la météo » (exactement les branches `roti` et `meteo`) ; chaque branche ne fait référence qu'à elle-même ; nouveaux tests et parcours simulés pour la branche `meteo`.
- **Contexte** : `openspec/config.yaml` et `README.md` ne disent plus qu'aucun autre outil n'utilise le projet.

Aucun changement de comportement du ROTI, ni de sa branche de règles. Aucune migration de données.

## Capabilities

### New Capabilities

_Aucune._

### Modified Capabilities

- `site-publication` : le projet Firebase est partagé avec la météo du sprint ; ce dépôt publie les règles des deux outils.

## Impact

- Ce dépôt : `database.rules.json`, `tests/rules.test.mjs`, `tests/rules-sim.mjs`, `README.md`, `openspec/config.yaml`.
- Dépôt `meteo-sprint` : dépend de la publication de ces règles avant sa mise en ligne.
