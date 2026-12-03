# Point de reprise — chantier « Fondations interactives »

**Lot 4 terminé (2026-12-03, Claude + Codex), branche `claude/fondations-interactives`.** Rien n'est publié. Lot 1 = `6ee7eca`, lot 2 = `b599a8b`, lot 3 = `0e83571`.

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
Lot suivant : lot 5. Logique de suivi dans `suivi.js` (chargé après `app.js`), état dans `app.js` (`freshState`, `migrate`). Pour toute nouvelle question de diagnostic ou étiquette de piège, voir la section « Lot 4 » de `docs/fondations-contenu.md`, puis relancer les commandes ci-dessus. Les tests e2e utilisent un profil Chrome neuf à chaque lancement (sinon le service worker sert l'ancien code).
