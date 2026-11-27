## REMOVED Requirements

### Requirement: Projet Firebase dédié
**Reason**: le projet `roti-vleroy` accueille aussi la météo du sprint, jouée dans les mêmes rétros.
**Migration**: remplacé par « Projet Firebase partagé avec la météo du sprint ».

## ADDED Requirements

### Requirement: Projet Firebase partagé avec la météo du sprint
Le ROTI SHALL utiliser le projet Firebase `roti-vleroy`, partagé avec la météo du sprint (dépôt `meteo-sprint`). `database.rules.json` SHALL contenir exactement les branches `roti` et `meteo`, et tout le reste de la base SHALL être fermé en lecture comme en écriture. Aucune règle d'une branche MUST NOT faire référence à l'autre branche. Ce dépôt SHALL être le seul à publier les règles du projet.

#### Scenario: Branche inconnue
- **GIVEN** un `database.rules.json` qui contient une troisième branche
- **WHEN** les tests s'exécutent
- **THEN** un test échoue et ni les règles ni le site ne sont publiés

#### Scenario: Règle qui déborde
- **GIVEN** une règle de la branche `meteo` qui lit `roti/rooms`
- **WHEN** les tests s'exécutent
- **THEN** un test échoue et ni les règles ni le site ne sont publiés
