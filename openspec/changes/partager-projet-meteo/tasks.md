## 1. Règles

- [x] 1.1 Ajouter la branche `meteo` à `database.rules.json`, sans toucher à la branche `roti`. Vérification : `git diff` ne montre aucune ligne modifiée sous `roti`.
- [x] 1.2 Adapter `tests/rules.test.mjs` : branches `roti` et `meteo` exactement, étanchéité des deux branches, contraintes de la branche `meteo` (identifiants, clé d'animation, historique, alphabet des codes, valeurs 1 à 5, purge à 30 jours, lectures réservées). Vérification : `npm test` au vert.
- [x] 1.3 Ajouter `tests/meteo-rules.test.mjs`, qui rejoue avec le simulateur `tests/rules-sim.mjs` les parcours de la météo : clé devinée, participant curieux avant révélation, vote après révélation, historique écrit par un non-animateur, total faux, purge d'une salle sans toucher à l'historique. Vérification : `npm test` au vert. Fait le 27 novembre 2026 : 44 tests au vert ; chacune de 6 failles introduites volontairement (clé non vérifiée ou lisible, total libre, votes lisibles, salle lancée sans être animateur, historique ouvert) fait échouer au moins un test.

## 2. Documentation

- [x] 2.1 Mettre à jour `openspec/config.yaml` et `README.md` : projet partagé avec la météo du sprint, ce dépôt publie les règles des deux outils. Vérification : plus de mention « aucun autre outil ne l'utilise ».

## 3. Publication

- [ ] 3.1 Pousser sur `main`. Vérification : jobs `test`, `rules` et `deploy` réussis, branche `meteo` visible dans l'onglet Règles de `roti-vleroy`.
- [ ] 3.2 Créer, voter, révéler puis supprimer un ROTI de test sur le site publié. Vérification : ROTI inchangé pour l'utilisateur.
