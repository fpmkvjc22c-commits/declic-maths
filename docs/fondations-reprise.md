# Point de reprise — chantier « Fondations interactives »

**Lot 2 terminé (2026-12-02, Claude), branche `claude/fondations-interactives`.** Rien n'est publié (le lot 1 est le commit `6ee7eca`).

## Ce qui existe
- **14 micro-leçons jouables dans le socle** (Accueil › carte Fondations, ou Parcours › Fondations), plus les deux pilotes d'algèbre du lot 1 (`b1-balance`, `b3-sigma`) : 16 activités.
  - **A1 Nombres et opérations** (porte d'entrée, proposée en premier sur un appareil vierge) : `a1-signes` (thermomètre couché, comparer des négatifs, placer −1,5 et −0,4), `a1-soustraction` (sauts sur la droite, 3 − 7, écart 5 − (−2)), `a1-groupes` (24 jetons en paquets, défaire « × 4 puis + 5 »), `a1-priorites` (3 + 4 × 5 dans les deux ordres, estimer 49 × 21, repérer 3,9 × 52 = 2 028).
  - **A2 Fractions** : `a2-droite` (pas d'un quart jusqu'à 5/4, placer 7/4 et 5/3), `a2-equiv` (pilote, inchangé), `a2-somme` (recouper 1/2 et 1/3 en sixièmes), `a2-produit` (3/4 de 2/3 d'une tablette en quadrillage), `a2-division` (verres de 3/4 L dans 3 L).
  - **A3 Proportions et pourcentages** : `a3-ecritures` (3/4 d'un carré de 100 = 0,75 = 75 %), `a3-unitaire` (double droite kg/€, ÷ 3 puis × 5 ; « ajouter 2 et 2 » fait pencher le trait), `a3-proportion` (taxi A proportionnel, taxi B avec prise en charge), `a3-reference` (20 € = +25 % ou −20 % selon la référence), `a3-successives` (100 € → −20 % → 80 € → +20 % → 96 €, écarts −20 € puis +16 € affichés).
- Chaque leçon : objectif, prédiction, manipulation, explication courte, exercices guidés, transfert autonome, **2 exercices de révision au moins** (réserves ; chaque compétence du socle a ≥ 2 exercices non guidés), retours ciblés par erreur prévisible.
- **14 exercices Tilt réemployés** (champ `src`, réponse vérifiée contre `content/bases.json`) : fractions-01 à 04, q002, q003, q007 (calcul) ; initiale-01, initiale-02, reciproque-01, coefficient-02, successives-01 à 03 (pourcentages). Les indices Tilt de fractions-03/04 parlaient d'addition : réécrits ici, pas corrigés dans `bases.json`.
- **Moteur** (`fond.js`) : modèles `grid`, `fracadd`, `dline`, `bars`, `expr`, `ratio`, droite à point mobile et sauts ; `fmt()` dans les expressions ; `fAutoTrap` (piège saisi arrondi, bon nombre au signe près, virgule décalée) branché dans `app.js` ; « Activité suivante » = la suivante dans l'ordre après celle qu'on vient de finir. Format détaillé : `docs/fondations-contenu.md`.

## Tests lancés le 02/12 (tous verts)
- `node scripts/check-fondations.mjs` → 16 leçons, 51 exercices de transfert/réserve, 0 erreur ; auto-tests localisation, saisie (−0,06, 22/30 = 11/15, irréductible, signe) et retours automatiques. Le validateur rend aussi chaque modèle (une erreur de dessin est attrapée sans navigateur). Six fautes volontaires (réponse Tilt, but impossible, placement, révision manquante, point hors échelle, rendu cassé) toutes détectées.
- `node scripts/check-content.mjs` → 2 986 contrôles, 0 erreur ; `node scripts/e2e.mjs` → 33/33.
- `node scripts/e2e-fondations.mjs` → 61/61 (adapté : la porte d'entrée est A1, le pilote s'ouvre depuis la liste).
- `node scripts/e2e-lot2.mjs` → 86/86 : les 14 leçons jouées par vrais clics dans Chrome sans fenêtre ; gestes faux et refusés ; signe et décimal au pavé (−7,0 ; 0,06 ; 1,8) ; fraction égale acceptée (22/30) et irréductible exigée (22/24) ; pièges Tilt ; 4,76 arrondi reconnu ; aucun débordement à 390 px sur toutes les étapes ; 320 px (droite à sauts, 5 barres, tableau, pavé) ; rechargement au milieu d'une manipulation ; serveur coupé : 16 activités en cache, reprise, manipulation, réouverture, 4 variantes de révision saisies et enregistrées. Captures vues à l'œil (barres, droites, quadrillages, double droite).

## En suspens
- Safari / iPhone réel non testés. `APP_VERSION` et `CACHE` du service worker non changés (prévu au lot 6) : un appareil déjà installé ne verra pas le lot 2 tant que le cache n'est pas renouvelé.
- Le choix d'entrée (lot 4) reste à faire : A1 est proposé d'office.
- Sur les droites courtes, les flèches de sauts d'une graduation se chevauchent un peu (lisible).

## Reprise
Le contenu du lot 3 n'est pas décrit dans le dépôt : partir du brief. Pour toute nouvelle leçon, lire `docs/fondations-contenu.md`, écrire dans `content/fondations.json` avec les modèles existants, puis relancer les cinq commandes ci-dessus.
