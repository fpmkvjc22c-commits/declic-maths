# Fondations interactives — format du contenu

Fichier : `content/fondations.json` (validé par `node scripts/check-fondations.mjs`, moteur dans `fond.js`).

- `skills` : compétences stables `f-…` (`title`, `lesson` de rattachement, `prereq`). Elles rejoignent les états et révisions existants.
- `modules[]` : `id` (A1…C3), `title`, `group`, `lessons[]`.
- Leçon : `id` stable, `title`, `goal` (objectif observable), `minutes`, `prereq` (leçons), `skills`, `card` (intuition + règle, sert de carte de secours), `steps[]`, `transfer`, `reserve[]` (au moins 2).
- Étape : `id`, `role` (comprendre, predire, manipuler, relier, ecrire, pratiquer) et `type` :
  - non notées : `read` (texte + modèle), `predict` (options, `expect` ; jamais jugée), `explore` (modèle + `actions` {label, do: {champ: expression}, guard, refuse} + `goal` + `checks` + `say` avec `[[expression]]` + `reveal` + `recall` d'une prédiction) ;
  - notées : `choice`, `number` (`answer` exact en texte, `calc` recalculé indépendamment, `accept` : value | integer | irreducible | fraction), `rows` (tableau + Σ), `place` (droite graduée). Toutes ont `skill`, `hint`, `steps` (correction déroulable) et `traps` (retours ciblés par mauvaise réponse).
- Modèles : `fracbar` (parts, colored, ref), `balance` (lx, lu, rx, ru, x caché), `numline` (min, max, den, points, marker ; `at` = point mobile, `hops` = sauts `[de, à, étiquette]`), `table` (name, start, values), et depuis le lot 2 :
  - `grid` : fraction d'une fraction (rows, cols, sc colonnes et sr bandes gardées), carré de 100 (`fill`, colonne par colonne) ou jetons en paquets (`dots`, rows paquets de cols) ;
  - `fracadd` : deux fractions an/ad et bn/bd (la, lb = étiquettes) ; une barre « ensemble » apparaît quand ad = bd ;
  - `dline` : double droite (top, bot, tmax, bmax, pairs) ; trait vertical = même rapport, trait penché = rapport différent ;
  - `bars` : barres horizontales (items {label, v, part}, max, unit, ref = pointillé, hi = barre de référence, deltas = écart avec la précédente) ;
  - `expr` (lines : calcul affiché ligne à ligne) et `ratio` (rows : tableau de proportion à 2 lignes), rendus en HTML.
- Depuis le lot 3 :
  - `area` : modèle de surface pour la distributivité — `h` {label, v} (hauteur), `parts` [{label, v, area}] (largeurs ; `v` sert au dessin), `split` (découpe visible), `show` (aire écrite dans chaque morceau, `area` sinon « h × label ») ;
  - `plane` : repère — `xmin`, `xmax`, `xstep`, `ymin`, `ymax`, `ystep` (le validateur exige un nombre entier de graduations), `xname`/`yname` (nom et unité), `points` [{x, y, label}], `seg` (points reliés dans l’ordre des x), curseur `px`/`py`, droite verticale de test `vx` (champ calculé `vhits` = points touchés), `hl` = étiquette mise en avant. Plus de 10 graduations : une étiquette sur deux.
- Expressions (`do`, `goal`, `say`…) : champs du modèle + `fmt(v, signe)` pour écrire un nombre à la française (virgule, vrai −).
- Exercice réemployé de Tilt : ajouter `"src": "<id dans content/bases.json>"` ; le validateur vérifie que la réponse est la même.
- Retours : `traps` d'abord (valeur exacte, puis valeur saisie arrondie à 0,5 % près) ; sinon retour automatique « bon nombre au signe près » ou « virgule décalée » (`fAutoTrap`).
- Socle et algèbre (modules A… et B…) : chaque compétence doit avoir au moins 2 exercices non guidés (transfert + réserves), contrôlé par le validateur.
- Identifiants enregistrés : `f.<leçon>.<étape>` (étapes notées, marquées guidées), `f.<leçon>.t` (transfert), `f.<leçon>.r1…` (réserves, utilisées pour les variantes et révisions).

## Ajouter une leçon
1. Ajouter ses compétences dans `skills`, puis la leçon dans le bon module (ou un nouveau module).
2. Suivre l'ordre objectif → prédire → manipuler → écrire → pratiquer, puis `transfer` et 2 `reserve` différents.
3. Donner un `calc` à chaque réponse numérique. Lancer `node scripts/check-fondations.mjs` : chaque erreur indique `module › leçon › étape`. Puis `node scripts/e2e-lot2.mjs` (toutes les leçons du socle jouées par vrais clics, 390 et 320 px, hors ligne).
4. Rien à changer dans le code si les modèles existants suffisent. Un nouveau modèle se code dans `fond.js` (rendu + `fDerive`).

## Relier un parcours aux activités
Dans `content/meta.json`, un parcours peut lister des activités en appui : `"fond": ["b3-indice", …]`. Elles apparaissent en bandeau sur la carte du parcours, et la fin de chacune propose « Retour au parcours ».

## Lot 4 — point de départ, révisions, détours

### Diagnostic : `content/diagnostic.json`
- `items[]` (6 à 10, rangés des bases vers l'algèbre) : `id` (`dg-NN-mot`, stable), `skill` (compétence des fondations), `type` `choice` ou `number`, `prompt`, `options` (QCM), `answer` (index ou valeur exacte en texte), `calc` et `accept` (nombre), `table` (facultatif, tableau `name/start/values`), `traps`, `hint`, `steps`, `why` (ce que la question vérifie).
- Écrite par Codex, relue par Claude ; le validateur recalcule chaque `calc` et chaque somme Σ du tableau, refuse un piège égal à la réponse et une compétence inconnue.
- Le diagnostic **ne valide rien** : ses réponses sont stockées (`d: 1`) et consultables, mais ignorées par la maîtrise et les révisions. Il sert seulement à choisir la première activité (`S.diag.rec`) et l'ordre des découvertes.

### Détour après une erreur : `trapSkill`
- Sur une question notée, `"trapSkill": { "<mauvaise réponse>": "<compétence>" }` relie un piège écrit à la compétence qui le traite (ex. somme Σ répondue avec la somme des numéros → `f-idx-value`). C'est le seul signal utilisé pour nommer une confusion.
- Sans étiquette, le détour reprend la compétence de la question elle-même. Détour = carte de la leçon (modèle) → variante indépendante (d'une autre leçon si possible) → retour au problème de départ (réussite comptée « avec aide », révision sans aide le lendemain).

### Correspondance avec l'ancien fil (`LEGACY_SKILL` dans `suivi.js`)
- `idx-read` → `f-idx-value`, `sigma-bounds` → `f-sigma-select`, `sigma-expand` → `f-sigma-sum` : même savoir-faire, les preuves anciennes comptent. Les autres (`mean`, `sigma-count`, `fractions`…) ne sont pas reprises : leurs exercices mélangent plusieurs savoir-faire.
