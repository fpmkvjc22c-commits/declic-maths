# Point de reprise — chantier « Fondations interactives »

**Lot 3 terminé (2026-12-02, Claude + Codex), branche `claude/fondations-interactives`.** Rien n'est publié. Lot 1 = `6ee7eca`, lot 2 = `b599a8b`.

## Ce qui existe
- **27 activités** : 14 micro-leçons du socle (A1–A3, lot 2) + **13 micro-leçons du lot 3** (modules B, groupe « Algèbre »), pilotes `b1-balance` et `b3-sigma` compris.
  - **B1 Premiers pas en algèbre** : `b1-expr` (expression ou équation, trier, le mot « solution »), `b1-subst` (remplacer une lettre, x = −2 et s = −4, piège −3² / (−3)²), `b1-distrib` (modèle de surface `area` : découper puis afficher les aires ; écriture 3(x + 2), −3(x − 2)), `b1-balance` (pilote, complété : vérification par remplacement), `b1-deux` (équation à deux étapes sur la balance, solutions −3, 3/4, 6,5 ; étape « vérifier par remplacement », une fausse solution donne deux membres différents).
  - **B2 Tableaux, graphiques et fonctions** (modèle `plane`) : `b2-axes` (axe qui part de 90 ou de 0 : la même hausse de 4 € paraît énorme ou minuscule ; graduation sans étiquette ; unités min/h), `b2-point` (curseur à déplacer pour poser (3 ; 15) ; point sous l'axe −2 °C ; point sur l'axe vertical), `b2-taux` (taxi 4 € + 2 €/km construit point par point ; taux = écart des y ÷ écart des x ; départ = y à x = 0 ; taux négatif −3 L/min), `b2-fonction` (droite verticale à faire glisser : deux points en x = 3 ; une sortie répétée est permise ; y² = x n'est pas une fonction).
  - **B3 Lire le langage des maths** : `b3-indice` (x_i, départ à i = 0, x_n, x_{i+1} vs x_i + 1), `b3-sigma` (pilote complété : départs i = 0 et i = 3, valeurs répétées 4, 7, 4, 4, somme à un seul terme Σ de 3 à 3), `b3-moyenne` (b − a + 1 termes, liste avec répétitions, tableau d'effectifs ÷ effectif total), `b3-enonce` (demande / données / relation / unité, minutes ↔ heures ; 8 équivalents français de consignes anglaises — compute, find, show that, solve, express … in terms of, given that, state, estimate — et 5 questions avec consigne `en`/`fr`).
- Chaque leçon du lot 3 : prédiction, manipulation (`explore`) avec retours sur les gestes faux, corrections ciblées (`traps`), transfert autonome, **≥ 2 variantes de révision** ; chaque compétence des modules A et B a ≥ 2 exercices non guidés (contrôlé par le validateur, règle étendue aux modules B).
- **Lien avec le parcours « Indices → Σ → moyenne »** : `content/meta.json` › parcours p1 › `"fond": [b3-indice, b3-sigma, b3-moyenne, b3-enonce]` → bandeau des 4 activités sur la carte du parcours (coche quand faite) ; en fin de ces activités, bouton « Retour au parcours ».
- **Moteur** : nouveaux modèles `area` (surface) et `plane` (repère : graduations, noms d'axes avec unité, points, segments, curseur px/py, droite verticale vx avec `vhits`), contrôlés par le validateur (graduations entières, points et curseur dans le repère). Format : `docs/fondations-contenu.md`.
- Répartition : Codex a écrit B1 et B3 (dans `content/fondations.json` seulement) ; Claude a écrit B2, les modèles, le lien parcours, les tests, et relu/corrigé le contenu de Codex (ligne de calcul trop large à 320 px dans `b1-distrib`).

## Tests lancés le 02/12
- `node scripts/check-fondations.mjs` → 27 leçons, 91 exercices de transfert/réserve, 0 erreur (réponses recalculées par `calc`, sommes Σ recalculées depuis les tableaux, manipulations rejouées).
- Relecture manuelle des réponses B1/B3 : chaque solution d'équation remplacée dans l'équation de départ, chaque somme Σ et chaque moyenne d'effectifs recalculée.
- `node scripts/check-content.mjs` → 2 986 contrôles, 0 erreur ; `node scripts/e2e.mjs` → 33/33 ; `node scripts/e2e-fondations.mjs` → 61/61 (adapté aux étapes ajoutées aux pilotes) ; `node scripts/e2e-lot2.mjs` → 86/86 (compte d'activités passé à 27).
- `node scripts/e2e-lot3.mjs` → 61/61 dans Chrome sans fenêtre : 13 leçons du lot jouées de bout en bout par vrais clics (390 px puis 320 px, aucun débordement de page ni de dessin) ; gestes faux et retours (axe à partir de 90, mauvais point posé, +4 €/km, droite en x = 5) ; pièges saisis (160, 24, 23, 3 au lieu de −3) ; **clavier** : boutons de manipulation au Tab + Entrée, QCM au clavier, saisie de nombres au clavier + Entrée ; bandeau du parcours et « Retour au parcours » ; serveur coupé : 27 activités en cache, manipulation et 3 variantes de révision enregistrées. Captures des repères et de la surface vues à l'œil.
- `e2e-lot2.mjs` a été relancé avant les deux dernières retouches de texte du module B (sans effet sur A). Un lancement de `e2e-lot3.mjs` s'est figé une fois (pendant `b3-sigma`, aucune assertion échouée) ; non reproduit sur les deux lancements suivants.
- Branche non poussée : session locale (la consigne prévoyait de pousser seulement depuis le cloud).

## En suspens
- Safari / iPhone réel non testés. `APP_VERSION` et `CACHE` du service worker non changés (prévu au lot 6).
- Le choix d'entrée (lot 4) reste à faire : A1 est proposé d'office.
- Dans `b2-fonction`, la droite part de x = 6 ; le bouton « vers la droite » est affiché en premier (cosmétique).
- `b3-enonce` : deux réserves donnent leurs données seulement dans la consigne anglaise (voulu : entraîner la lecture ; l'aide en français est à un clic).

## Reprise
Lot suivant : lot 4. Pour toute nouvelle leçon, lire `docs/fondations-contenu.md`, écrire dans `content/fondations.json`, puis relancer les six commandes ci-dessus. Pour garder des diffs ciblés, ne pas réécrire tout le fichier JSON (les modules A sont mis en forme à la main) : insérer seulement les blocs modifiés.
