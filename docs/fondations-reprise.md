# Point de reprise — chantier « Fondations interactives »

## Lot 6 — recette finale et version 0.5.0 (2026-12-03, Claude)
Branche `claude/recette-finale`, partie du lot 5 (`faf94cf`). `APP_VERSION` 0.5.0, cache `declic-maths-v0.5.0`. Deux retouches reprises de la session du lot 5 : formule de `c1-ponderee#s3` coupée (débordait à 320 px), sélecteur du bandeau de `e2e-lot3.mjs`.

**Vérifié automatiquement**
- `check-fondations.mjs` : 39 leçons, 127 exercices de transfert/réserve, 0 erreur. `check-content.mjs` : 2 987 contrôles, 0 erreur.
- Recalcul indépendant en Python, avec des fractions exactes, hors du validateur JS : 121 réponses numériques recalculées depuis leur calcul, 12 statistiques recalculées depuis les données (moyenne, médiane, variance par $n$, effectif, fréquence, écart). Pour chaque leçon : un transfert, au moins 2 réserves distinctes, aucun piège égal à la réponse. 0 erreur.
- `scripts/recette-lot6.mjs` (Chrome sans fenêtre, vrais clics, toucher émulé, site servi sous `/declic-maths/`) : les 39 activités s'ouvrent par Parcours → Fondations interactives ; passage de la v0.4.0, avec des données, à la nouvelle version (migration v1 → v2, horodatages, jours locaux, examen et séance gardés, ancien cache supprimé) ; mise à jour arrivée pendant une activité : pas de rechargement, bandeau à la sortie, reprise à la même étape ; 20/20 fichiers précachés, manifeste et portée relatifs à `/declic-maths/` ; serveur coupé, onglet fermé puis rouvert : activité finie, erreur expliquée, correction déroulée, révision du lendemain jouée, données gardées au retour en ligne ; import d'un vrai fichier exporté par la v0.4.0, refus d'une sauvegarde abîmée ; jour local et compte à rebours justes à Paris, Los Angeles et Kiritimati autour de minuit ; 320, 360, 390 et 1 280 px sans débordement, texte ≥ 12 px, cibles tactiles ≥ 32 px, Tab + Entrée avec contour de focus, mouvement réduit, zoom permis.

**Vérifié à la main** : les 60 questions notées des 12 ponts (lot 5), énoncé, réponse, pièges et correction ; bornes de Σ dites incluses ; réponses non décimales demandées en valeur exacte ou fraction ; base des pourcentages nommée.

**Vérifié sur échantillon** : 16 exercices des lots 1 à 4 tirés au hasard, refaits à la main, tous justes. Le contenu Tilt réutilisé (523 réponses) n'est pas recalculé ici : il a été comparé à sa source par `convert_tilt.py` en v0.2.0.

**Non vérifié** : Safari/WebKit (pas de Xcode ni de pilote Safari sur le Mac) et iPhone réel. Test restant sur iPhone : Safari → adresse publique → Partager → Sur l'écran d'accueil → ouvrir l'app → faire 2 étapes de « Pourquoi deux fractions peuvent être égales » → mode avion → fermer l'app (balayer) → la rouvrir → reprendre → répondre → réactiver Internet → vérifier Plus › À propos : « v0.5.0 » et « Prêt hors ligne ».

**Tests de bout en bout** : lancés un par un sur le code final : `e2e.mjs` 33/33, `e2e-fondations.mjs` 61/61, `e2e-lot2.mjs` 87/87, `e2e-lot3.mjs` 61/61, `e2e-lot4.mjs` 88/88, `e2e-lot5.mjs` 101/101, `recette-lot6.mjs` 63/63. Lancés à six en parallèle, les tests lot 3 à 5 échouent sur des délais (accueil > 8 s) ou se bloquent : ce n'est pas un défaut de l'appli, mais lancez-les un par un. Les ports sont fixes : deux sessions qui testent en même temps se gênent.

**Publication** : ce commit est poussé sur `main` (GitHub Pages, source `main` /). L'adresse vérifiée et le commit publié sont notés dans la mémoire commune (`Projets en cours.md`).

**Lot 5 terminé (2026-12-03, Claude), branche `claude/fondations-interactives`, commit `faf94cf`.** Lot 1 = `6ee7eca`, lot 2 = `b599a8b`, lot 3 = `0e83571`, lot 4 = `9f6b436`.

## Lot 5 — 12 ponts vers les cours (39 activités en tout)
- **C1 Statistics** : `c1-tableau` (valeur, effectif, fréquence), `c1-ponderee` (moyenne pondérée, pivot d'équilibre), `c1-mediane` (une valeur extrême bouge), `c1-dispersion` (même moyenne, écarts, variance).
- **C2 Foundations** : `c2-ensembles` (∈ / ⊂), `c2-quantif` (∀ / ∃, négation), `c2-implication` (réciproque, contre-exemple 6), `c2-contrex` (exemple ≠ preuve, argument général).
- **C3 Linear Algebra I** : `c3-vecteur` (composantes = arrivée − départ), `c3-combinaison` (coefficients nul et négatif, colinéarité), `c3-matrice` (lignes × colonnes, $a_{ij}$, produit matrice × vecteur), `c3-systeme` (vérifier dans les deux équations, parallèles = aucune solution, confondues).
- Chaque pont : prérequis reliés (affichés « S'appuie sur » dans l'objectif), manipulation, transfert autonome, 2 variantes de révision, compétence `f-…` dédiée. 127 exercices de transfert/réserve au total (39 transferts + 88 réserves).
- **Conventions** : variance = division par $n$ (manuel MAT11-5), écrite dans chaque consigne et chaque correction qui parle de variance ; le validateur l'exige. Médiane : moyenne des deux valeurs centrales si $n$ pair.
- **Rattachement au programme** : champ `bridge` (chapitre de `content/programme.json`). 10 ponts « notion présente dans le manuel du cours, à confirmer avec le prof », 2 « à confirmer » (tableau d'effectifs et moyenne pondérée : absents du manuel MAT11-5). Références précises dans `prive/rattachements-lot5.md` (non versé). Sur l'onglet Parcours, chaque chapitre de la carte affiche ses ponts.
- **Moteur** : `plane` reçoit des flèches et des droites $ax + by = c$ dont les champs peuvent être des expressions ; `numline` des points calculés et des repères (moyenne, médiane) ; nouveau modèle `mat`. Symboles ⊂, ∉, ∅ et accolades. Format détaillé : section « Lot 5 » de `docs/fondations-contenu.md`.
- Validateur : statistiques recalculées depuis les données (champ `stat`), convention de variance, flèches dans le repère pour tous les états atteignables, ponts reliés à la carte ; 8 fautes injectées exprès, toutes détectées.

## Tests du lot 5 (03/12)
- `node scripts/check-fondations.mjs` → 39 leçons, 127 exercices, 0 erreur ; 8/8 fautes injectées détectées.
- `node scripts/check-content.mjs` → 2 987 contrôles, 0 erreur.
- Recalcul indépendant (Python) des réponses d'algèbre linéaire et de logique : 15/15. Statistiques : recalculées par le validateur depuis les données.
- `node scripts/e2e-lot5.mjs <dossier-neuf>` (premier lancement) → 95 réussis, 6 échoués, tous dus à une seule cause : une formule longue de `c3-combinaison` ne passait pas à la ligne et élargissait l'écran. Corrigé (formules coupées, 6 au total) ; **le relancement après correction n'est pas encore fait au moment du commit.** Ce qui passait déjà : trois trajets complets des bases jusqu'à Statistics et Foundations, contrôles ciblés (pivot d'équilibre, « divisé par le nombre de lignes » + détour, médiane, variance n − 1 refusée avec explication, ensembles, contre-exemple, flèches, matrice ligne 3 refusée, point sur une seule droite), carte du programme, hors ligne.
- Anciens tests après mise à jour des totaux (27 → 39) : `e2e.mjs` 33/33, `e2e-fondations.mjs` 61/61, `e2e-lot2.mjs` 87/87 ; `e2e-lot3.mjs` et `e2e-lot4.mjs` en cours au moment du commit.
- Non testé : Safari, iPhone réel.

## En suspens après le lot 5
- Relancer `e2e-lot5.mjs` (profil neuf) et finir `e2e-lot3/4`.
- Problèmes de synthèse reliant plusieurs ponts (prévus dans le kit) : non faits, hors du périmètre demandé.
- Questions aux profs : voir `prive/rattachements-lot5.md`.
- `APP_VERSION` / cache du service worker toujours inchangés (lot 6).

---

# Archive : lot 4 (2026-12-03, Claude + Codex, commit `9f6b436`)

## Ce qui existait avant le lot 4
- 27 activités : 14 du socle (A1–A3, lot 2) et 13 du lot 3 (B1 algèbre, B2 graphiques et fonctions, B3 langage des maths : indices, Σ, moyenne, énoncés). Format : `docs/fondations-contenu.md`.
- Moteur de leçons (`fond.js`), modèles de manipulation `area` et `plane`, lien avec le parcours « Indices → Σ → moyenne ».

## Ce que le lot 4 ajoute (suivi et choix du point de départ)
- **Accueil d'un appareil neuf** : « Par où commencer ? » → une activité concrète, le diagnostic, ou « choisir librement sur la carte » (`#start-map`). La carte reste toujours accessible (« Toute la carte » sur la carte « Ta prochaine marche »).
- **Diagnostic facultatif** : `content/diagnostic.json` (10 questions, des signes jusqu'à Σ, chacune liée à une compétence des fondations, pièges écrits). « Je bloque », « Passer » et « Arrêter » à tout moment. Le résultat propose **une leçon précise et explique pourquoi** (`diagResult` remonte les prérequis ratés ou non testés) ; moins de 4 réponses → résultat marqué provisoire. Ancien diagnostic gardé dans `S.diagVers1`.
- **Traces distinctes** (`outcome` dans `suivi.js`) : passée (`x:'pass'`), je bloque (`x:'block'`), erreur, réussite avec aide, réussite sans aide ; les réponses du diagnostic sont classées à part (`d:1`). Les **manipulations d'exploration** ne créent aucune tentative : elles sont seulement comptées (`S.fond.explore`). Progrès affiche ces preuves par compétence.
- **Maîtrise durable** (`evidence`, `skillInfo`) : deux exercices **différents** réussis **sans aide**, à deux dates locales différentes et au moins 12 h d'écart. Diagnostic, questions passées et étapes guidées ne comptent pas. Révisions espacées 1/3/7/14/30 jours ; lendemain après une erreur.
- **Détour après une erreur** : si le piège saisi est étiqueté (`trapSkill` dans le contenu, 5 pièges étiquetés dont indice ↔ valeur), l'appli propose le détour : carte de la leçon qui traite le blocage → **variante indépendante** (autre exercice, autre leçon si possible) → **retour au problème de départ** (compté « avec aide »). Le lendemain, la compétence ratée revient en tête.
- **Prochaine marche** (`recommend`) : obstacle récent, puis révision due, puis prochaine leçon dont les prérequis sont faits ou réussis au diagnostic.
- **Séances 5/15/30 min** (`buildDaily`) : révisions, puis bases, puis cours (Statistics). Si une date d'examen saisie tombe dans les 14 jours, la part de cours monte (un seul pas vers le cours pour 5 min). Réglage « Suggestion / Bases / Cours ».
- **Sauvegarde** : `DATA_VERSION` 2, migration répétable de la v1 qui garde horodatages, jours locaux, examens et séance en cours. Import refusé avec un message clair si le fichier est invalide (progression intacte) ; copie de sécurité `declic-maths-avant-import` avant tout import.
- **Garde anti double appui** : un appui dans les 200 ms qui suivent l'affichage d'un bouton ou un passage à la suite est ignoré. Relancer un entraînement dont la dernière question est déjà corrigée crée une nouvelle séance au lieu de rouvrir l'ancienne.
- Répartition : Codex a écrit la banque du diagnostic (`content/diagnostic.json`) ; Claude l'a relue (dg-10 corrigée : somme lue dans un tableau), a codé `suivi.js` et les changements d'`app.js`/`fond.js`, étiqueté les pièges, étendu le validateur et écrit les tests.

## Tests lancés le 03/12
- `node scripts/check-fondations.mjs` → 27 leçons, 91 exercices de transfert/réserve, **10 questions de diagnostic vérifiées** (réponses recalculées, somme Σ recalculée depuis le tableau, piège ≠ réponse, ordre des bases vers l'algèbre), 5 pièges étiquetés pour un détour ; 0 erreur. Une faute volontairement injectée est bien détectée.
- `node scripts/check-content.mjs` → 2 987 contrôles, 0 erreur.
- `node scripts/e2e-lot4.mjs` → **88/88** (deux lancements) dans Chrome sans fenêtre, vrais clics, écran 375×667, profil neuf :
  - parcours 1 « je débute » : diagnostic interrompu puis repris, résultat provisoire → A1 signes, manipulations comptées sans tentative, prochaine marche « Soustraire » ;
  - parcours 2 « je maîtrise les fractions » : diagnostic complet → B1 expressions, puis « Remplacer » ;
  - parcours 3 « indice ↔ valeur » : réponse 3 sur la somme Σ → détour (carte B3 indices → variante indépendante, reprise après rechargement → retour à la somme), le lendemain l'obstacle revient en tête puis une autre variante de Σ ;
  - maîtrise (pas de maîtrise le même jour ni avec aide ni avec le même exercice ; maîtrise avec deux exercices à deux jours) et frontières de date locale ;
  - séances 5/15/30 min sans examen (≈ 6 / 13,4 / 29,2 min) et avec examen à 5 jours (≈ 4,3 / 13,8 / 30,6 min, un seul pas de cours pour 5 min) ; J-14 déclenche le pont, J-15 non ; réglages Bases et Cours ;
  - séance du jour interrompue puis reprise ; double appui ignoré ;
  - import d'une sauvegarde v1 : fichiers invalides refusés sans perte, migration qui garde horodatages, jours et examens, migration répétable, copie de sécurité, ancienne séance reprise avec le choix en cours ;
  - serveur coupé : appli, diagnostic et suivi chargés depuis le cache.
  Captures vues à l'œil : accueil neuf, résultat du diagnostic, détour, séance avec pont de cours.
- Anciens tests, adaptés au nouvel accueil d'un appareil neuf et à la garde anti double appui (pauses de clic portées à 240 ms) : `e2e.mjs` 33/33, `e2e-fondations.mjs` 61/61, `e2e-lot2.mjs` 87/87 (une vérification ajoutée : un entraînement quitté est repris), `e2e-lot3.mjs` 61/61.
- Non testé : Safari, iPhone réel, vrai changement de jour sur un appareil (simulé en remplaçant l'horloge `clock`).

## En suspens
- Safari / iPhone réel non testés. `APP_VERSION` et `CACHE` du service worker non changés (prévu au lot 6) : un appareil qui a déjà l'ancienne version en cache ne verra le lot 4 qu'après ce changement.
- Compétences Tilt sans exercice non guidé dans les fondations (`b-ca-developper`, `b-su-arith-affine`, `b-sd-developper`, `b-de-variations`, `b-ex-exposant`) : le détour n'y propose que la carte de cours.
- Seuls 5 pièges sont étiquetés pour un détour ; ailleurs, l'erreur propose la leçon de la compétence travaillée.
- Branche non poussée : session locale.

## Reprise
Lot suivant : lot 6 (recette finale et publication). Logique de suivi dans `suivi.js` (chargé après `app.js`), état dans `app.js` (`freshState`, `migrate`). Pour toute nouvelle question de diagnostic ou étiquette de piège, voir la section « Lot 4 » de `docs/fondations-contenu.md`, puis relancer les commandes ci-dessus. Les tests e2e utilisent un profil Chrome neuf à chaque lancement (sinon le service worker sert l'ancien code).
