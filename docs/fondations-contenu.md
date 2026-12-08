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

## Lot 5 — ponts vers les cours (modules C1, C2, C3)

### Leçon-pont
- `bridge` : `{ course, chapter, title, status }`. `chapter` est un identifiant de `content/programme.json` ; `course` et `title` doivent reprendre `matiere` et `titre_fr` de ce chapitre (contrôlé). `status` : `manuel` (notion trouvée dans le manuel du cours, à confirmer avec le prof) ou `a_confirmer` (pas trouvée dans les sources). Les références précises (fichier, section) restent dans `prive/rattachements-lot5.md`, jamais dans le dépôt public.
- Un pont a toujours au moins un prérequis (`prereq`). L’objectif de la leçon affiche le pont et « S’appuie sur : … » (✓ pour les prérequis faits) ; la carte du programme (onglet Parcours) affiche sous chaque chapitre un bouton par pont.
- Comme pour le socle et l’algèbre, chaque compétence d’un module C a au moins 2 exercices non guidés.

### Statistiques recalculées depuis les données : `stat`
- Sur une question notée : `"stat": { "op": …, "data": [...] }` ou, pour un tableau d’effectifs, `op` seul avec `freq`. `op` : `mean`, `median`, `range`, `var` (division par $n$), `var1` (division par $n − 1$), `total` (effectif total), `wsum` (Σ effectif × valeur), `pct` (fréquence en % de `value`), `dev` (écart `value` − moyenne).
- Le validateur recalcule en fractions exactes depuis les données, compare à `answer` (indépendamment de `calc`) et vérifie que chaque donnée figure dans l’énoncé.
- **Variance** : toute question notée qui parle de variance doit écrire sa convention (« on divise par $n$ », « division par $n − 1$ »…) dans la consigne **et** dans la correction (`steps`). Avec `op: var`, la consigne doit dire « par $n$ » ; avec `var1`, « $n − 1$ ». Convention par défaut de l’appli = manuel MAT11-5 : division par $n$.

### Modèles étendus
- `plane` : `arrows` [{x, y, dx, dy, label, cls}] (flèches, `cls` : `u`, `v`, `ghost`) et `lines` [{a, b, c, label, cls}] (droite $ax + by = c$ coupée au cadre). **Un champ texte est une expression** du modèle (ex. `"dx": "2 * a"`), recalculée après chaque geste ; le validateur vérifie que les flèches restent dans le repère dans tous les états atteignables.
- `numline` : un point peut avoir `e` (expression) au lieu de `v` ; `marks` [{label, v}] = repères sous l’axe (moyenne, médiane…), `v` pouvant être une expression.
- `mat` : `name`, `rows` (lignes), `hr`/`hc` (ligne/colonne mises en avant, à partir de 1), `x` (vecteur colonne affiché à droite pour un produit).
- Symboles ajoutés dans les formules : `@subset` ⊂, `@notin` ∉, `@empty` ∅, `@lb` / `@rb` pour les accolades d’un ensemble (`$@lb 1, 2 @rb$`).

### Vérifier
`node scripts/check-fondations.mjs` (dont 8 fautes injectées exprès pour le lot 5), puis `node scripts/e2e-lot5.mjs <dossier-neuf>` : trois trajets complets des bases jusqu’à chaque cours sur un profil neuf, contrôles ciblés, 320 px, hors ligne.

## 08/12/2026 — Statistiques à deux variables (module C1)
- Trois ponts vers le chapitre `stat-bivarie` : `c1-covariance` (signe du produit des écarts, covariance ÷ n), `c1-correlation` (r = Cov / (s_x s_y), −1 ≤ r ≤ 1, unités, point isolé, lien non linéaire), `c1-causalite` (cause, cause inverse, variable de confusion, hasard, erreur écologique). Notions du support de cours « Two variables » (Inside, 08/12) ; textes et exemples originaux.
- `stat.op = "cov"` avec `x` et `y` (séries appariées) : covariance recalculée en fractions exactes, division par $n$ annoncée dans la consigne (contrôlé). La règle « variance → convention écrite » ne se déclenche plus sur le mot « covariance ».
- Vérifier : `node scripts/check-fondations.mjs`, puis `node scripts/e2e-bivarie.mjs <dossier-neuf>` (ports réglables par `E2E_PORT` / `E2E_DBG`, comme `e2e-lot5.mjs`).
