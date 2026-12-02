# Fondations interactives — format du contenu

Fichier : `content/fondations.json` (validé par `node scripts/check-fondations.mjs`, moteur dans `fond.js`).

- `skills` : compétences stables `f-…` (`title`, `lesson` de rattachement, `prereq`). Elles rejoignent les états et révisions existants.
- `modules[]` : `id` (A1…C3), `title`, `group`, `lessons[]`.
- Leçon : `id` stable, `title`, `goal` (objectif observable), `minutes`, `prereq` (leçons), `skills`, `card` (intuition + règle, sert de carte de secours), `steps[]`, `transfer`, `reserve[]` (au moins 2).
- Étape : `id`, `role` (comprendre, predire, manipuler, relier, ecrire, pratiquer) et `type` :
  - non notées : `read` (texte + modèle), `predict` (options, `expect` ; jamais jugée), `explore` (modèle + `actions` {label, do: {champ: expression}, guard, refuse} + `goal` + `checks` + `say` avec `[[expression]]` + `reveal` + `recall` d'une prédiction) ;
  - notées : `choice`, `number` (`answer` exact en texte, `calc` recalculé indépendamment, `accept` : value | integer | irreducible | fraction), `rows` (tableau + Σ), `place` (droite graduée). Toutes ont `skill`, `hint`, `steps` (correction déroulable) et `traps` (retours ciblés par mauvaise réponse).
- Modèles : `fracbar` (parts, colored, ref), `balance` (lx, lu, rx, ru, x caché), `numline` (min, max, den, points, marker), `table` (name, start, values).
- Identifiants enregistrés : `f.<leçon>.<étape>` (étapes notées, marquées guidées), `f.<leçon>.t` (transfert), `f.<leçon>.r1…` (réserves, utilisées pour les variantes et révisions).

## Ajouter une 4e leçon
1. Ajouter ses compétences dans `skills`, puis la leçon dans le bon module (ou un nouveau module).
2. Suivre l'ordre objectif → prédire → manipuler → écrire → pratiquer, puis `transfer` et 2 `reserve` différents.
3. Donner un `calc` à chaque réponse numérique. Lancer `node scripts/check-fondations.mjs` : chaque erreur indique `module › leçon › étape`.
4. Rien à changer dans le code si les modèles existants suffisent. Un nouveau modèle se code dans `fond.js` (rendu + `fDerive`).
