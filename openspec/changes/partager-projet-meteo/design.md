## Context

`roti-vleroy` ne contient que la branche `roti`, et un test l'impose. La météo du sprint en a besoin d'une seconde. Précédent : `limit-wip-vleroy` est partagé par `wip-limit-game` (propriétaire des règles) et `context-switching-game` (branche `csRooms`, sans job `rules`).

## Goals / Non-Goals

**Goals:**
- Un seul fichier de règles publié dans `roti-vleroy`, par un seul dépôt : pas d'écrasement mutuel.
- Les deux branches restent étanches : aucune règle de l'une ne lit l'autre.

**Non-Goals:**
- Modifier la branche `roti` ou le comportement du ROTI.

## Decisions

- **Ce dépôt reste propriétaire des règles** : la branche `meteo` est écrite ici, testée ici et publiée par le job `rules` existant. Le dépôt `meteo-sprint` n'a pas de job `rules` et son README renvoie ici. Alternative écartée : chaque dépôt publie sa branche, impossible car `firebase deploy --only database` remplace tout le fichier.
- **Étanchéité vérifiée par test** : les seules clés de premier niveau sont `.read`, `.write`, `roti` et `meteo` ; tout `root.child(...)` de la branche `roti` commence par `roti/`, et celui de la branche `meteo` par `meteo/`.
- **Branche `meteo`** (modèle dans le design de `creer-meteo`) :
  - `teams/$teamId` : `$teamId` sur 12 caractères `[a-z0-9]` ; `meta` lisible par tous les connectés (lien public), écrivable par un animateur ; `secret` (20 caractères) sans règle de lecture, écrit seulement à la création, en même temps que `meta` et `owners/{auth.uid}` égal à `secret` ; `owners/$uid` écrivable par `$uid` seulement si la valeur égale `secret` (les règles lisent `secret`, personne d'autre) ; `history/$sid` lisible par tous les connectés, écrivable par un animateur, validé (`$sid` = `{13 chiffres}-{code}`, `counts` rangés par nom de météo (`soleil`, `eclaircies`, `nuageux`, `pluie`, `orage`, car des clés 1 à 5 seraient relues comme un tableau), entiers ≥ 0, `total` = somme, `label` ≤ 40 caractères) ; suppression de l'équipe par un animateur.
  - `expiry/$code` et `sessions/$code` : mêmes règles que `roti/expiry` et `roti/rooms` (alphabet, réservation, purge à 30 jours), avec `meta.teamId` dont l'auteur doit être animateur à la création ; `votes/$uid` lisible par l'animateur de la salle ou par tous après révélation, écrivable par `$uid` tant que `status` vaut `open`, valeurs 1 à 5 ; `participants/$uid/connections/$id` comme le ROTI, lisible par l'animateur.
- **Simulateur** : `tests/meteo-rules.test.mjs` rejoue avec `tests/rules-sim.mjs` les parcours de la météo (clé devinée, participant curieux, historique falsifié, vote après révélation, purge sans toucher à l'historique).

## Risks / Trade-offs

- [Erreur dans la branche `meteo` qui bloquerait la publication du ROTI] → les tests de la branche `meteo` bloquent le job `rules`, mais pas le ROTI déjà en ligne : ses règles publiées restent actives.
- [Quota de 100 connexions partagé] → même réunion, mêmes personnes, l'un après l'autre ; à surveiller dans l'onglet Utilisation.

## Migration Plan

1) Fusion : tests, publication des règles, site du ROTI inchangé ; 2) ROTI de test créé puis supprimé sur le site publié (non-régression) ; 3) mise en ligne de `meteo-sprint`.

## Open Questions

_Aucune._
