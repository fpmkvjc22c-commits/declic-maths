# Déclic Maths

Petite appli web de révision (iPhone, installable depuis Safari, hors connexion) : séances de 5, 15 ou 30 min avec intuitions, parcours guidé, révision des erreurs et exercice sur papier, plus une vidéo du jour.

## Lancer en local
```
cd ~/Documents/revisions-maths
python3 -m http.server 8765
```
Puis ouvrir http://localhost:8765 (le mode hors ligne demande http(s), pas `file://`).

## Vérifier
```
node scripts/check-content.mjs   # recalcule toutes les réponses du contenu
node scripts/e2e.mjs             # parcours complet dans Chrome sans fenêtre (390 px, hors ligne, mise à jour, export/import)
node scripts/check-fondations.mjs  # fondations interactives : structure, réponses recalculées, manipulations rejouées
node scripts/e2e-fondations.mjs    # pilote des fondations dans Chrome sans fenêtre (voir docs/fondations-reprise.md)
```

## Organisation
- `app.js` moteur · `styles.css` · `sw.js` cache hors ligne (changer `CACHE` à chaque publication) · `manifest.webmanifest`
- `content/*.json` contenu séparé du code (questions, parcours, cartes de secours, intuitions, vidéos, programme)
- Formules dans le contenu : `$...$` avec `@sum{i=1}{3}`, `@frac{a}{b}`, `@bar{x}`, `@mat{1,2;3,4}`, `@forall`, `@exists`, `x_i`, `x^2`.
- `prive/` (jamais publié, ignoré par git) : carte du programme avec références aux supports de cours.
