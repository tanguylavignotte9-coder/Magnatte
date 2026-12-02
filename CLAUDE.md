# CLAUDE.md – Règles du projet Magnatte

Magnatte est un jeu navigateur (PC et mobile) d'économie simulée en temps réel et en permanence : le joueur est un entrepreneur (achat-revente, transport, production) dans un monde fictif où tout est émergent. Une vingtaine de joueurs (famille, amis). Serveur sur un PC personnel, exposé par un tunnel Cloudflare gratuit.

**Référence de conception : `docs/design.md`.** Lis la section concernée avant chaque tâche. Toute règle de jeu nouvelle ou modifiée met à jour ce document.

## Règles absolues

1. **Budget de simulation : 15 minutes maximum par session de simulation.** Voir la section dédiée plus bas. Cette règle prime sur le désir d'un équilibrage parfait.
2. **Reste dans le périmètre du prompt en cours.** Ne construis pas à l'avance des fonctions des prompts suivants. Si tu vois un besoin hors périmètre, note-le dans ta réponse finale.
3. **Aucune étape d'approbation.** Ne demande pas de validation de plan, n'utilise pas le mode plan, ne pose pas de question avant de coder. Si un point est ambigu, choisis l'option la plus raisonnable, applique-la et note ce choix dans le compte rendu final. Tu ne t'arrêtes que si quelque chose est réellement bloquant.
4. **Tout le texte visible par le joueur est en français**, sans exception (interface, wiki, messages d'erreur, admin).

## Budget de simulation et d'équilibrage

L'utilisateur paie chaque prompt cher. Les longues sessions de simulation sont interdites.

- Une **session de simulation** est tout travail dont le but est d'observer, tester ou régler le comportement économique (banc d'essai, équilibrage, calibration, chasse aux spirales de prix). Le codage d'une fonctionnalité n'en fait pas partie.
- **Plafond dur : 15 minutes de temps réel par session**, lancements de simulation et analyse compris. Le banc d'essai prend un paramètre de budget (15 minutes par défaut) et s'arrête de lui-même quand il est atteint. Les commandes de simulation sont lancées avec un `timeout` explicite.
- **L'équilibrage est grossier.** L'objectif est que le monde soit stable et jouable, pas optimal : aucune famine, aucun prix hors des bornes, des écarts d'arbitrage qui existent sans exploser. Dès que ces critères larges sont atteints, arrête.
- **Méthode** : un lot de simulations (quelques graines, durée de jeu raisonnable, accélérée), lecture du rapport, une à deux corrections ciblées de variables, un lot de contrôle. Pas de boucle de réglage fin. Pas de grille de recherche systématique.
- **Si les critères ne sont pas atteints dans le plafond**, arrête-toi, écris l'état dans `docs/equilibrage-notes.md` (ce qui marche, ce qui dérive, variables suspectes, pistes) et rends la main. L'utilisateur réglera lui-même les variables depuis la page admin avec son argent illimité.
- **Ne dépasse jamais le plafond sans demande explicite de l'utilisateur.**
- **L'équilibrage appartient à l'utilisateur** (depuis le prompt 14) : il règle données et variables depuis l'admin avec le simulateur intégré. Claude Code livre la mécanique et les outils ; il vérifie seulement la viabilité (pas de plantage, argent conservé, chaînes actives) et ne règle pas finement.
- **Arrêt anticipé obligatoire.** Une simulation qui a déjà montré un échec avéré ne doit pas continuer pour « voir la suite » : surveille les indicateurs pendant le run (le banc d'essai écrit un état intermédiaire et accepte des conditions d'arrêt) et **interromps-le dès qu'un critère éliminatoire est franchi de façon nette et durable**. Exemples : famine installée, prix hors bornes, faillites en cascade, flotte ou nombre d'entreprises qui explosent, indicateur qui diverge sans retour sur plusieurs jours de jeu consécutifs. Après l'arrêt : note le critère franchi, le jour de jeu et la cause apparente, corrige la cause, puis relance. Ne laisse jamais tourner les graines suivantes d'un lot dont la première graine a déjà échoué de façon nette : lance les graines l'une après l'autre, pas en parallèle aveugle, et stoppe le lot au premier échec éliminatoire. Un run arrêté tôt ne compte que pour le temps réellement écoulé.
- Les tests automatiques de la CI restent courts (quelques secondes à quelques dizaines de secondes) : ils vérifient des invariants et des bornes, pas un équilibrage.

## Architecture

- Monorepo **TypeScript** strict : `packages/simulation` (moteur), `packages/server` (API, WebSocket, comptes, persistance), `packages/client` (navigateur, responsive, PWA), `packages/shared` (types, registre de variables, protocole).
- **Simulation pure et déterministe** : aucun accès réseau, disque, horloge système ni aléatoire non seedé dans `packages/simulation`. Le temps et le hasard sont injectés (horloge de jeu, générateur seedé).
- **Serveur autoritaire** : le client n'envoie que des intentions, le serveur valide tout.
- **Persistance** : SQLite, snapshots périodiques plus journal. Au redémarrage ou après un crash, la simulation reprend normalement **sans rattraper le temps perdu** (les ticks manqués sont sautés).
- **Temps de jeu** : 1 heure de jeu = 1 heure réelle, calé sur l'heure de Paris, 1 tick par minute. Seuls les tests accélèrent le temps.
- **Monde** : graphe de lieux (villes, ports, aéroports, sites de ressources) et de liaisons, fictif, une seule carte par partie, généré depuis une graine puis figé.

## Variables et état sérialisé

- **Aucun nombre magique d'équilibrage dans le code.** Toute valeur de jeu (prix de base, élasticités, capacités, vitesses, coûts, durées, bornes) est une variable déclarée **une seule fois** dans le registre de variables : identifiant, libellé français, catégorie, type, unité, minimum, maximum, valeur par défaut, description, drapeau « redémarrage requis ».
- Les variables sont **sérialisées en JSON**, validées au chargement et à chaque modification (types, bornes).
- Une modification s'applique **au tick suivant**, sauf les variables marquées « redémarrage requis » (celles dont le changement à chaud casserait la simulation).
- **L'état du monde est entièrement sérialisable** (snapshot JSON) : pas d'objet caché, pas d'état implicite, pas de fonctions ou d'instances de classe dans l'état. Le schéma est versionné, les changements de schéma ont une migration.
- Les données de contenu (ressources, types de bâtiments, types de véhicules, types d'entreprise, population, détaillants, intelligences des PNJ) sont des **données éditables depuis l'admin** (catalogue en base, jeu d'usine dans le dépôt, import et export JSON), jamais du code.
- **L'argent est conservé** (à partir du prompt 13) : tout mouvement est un transfert entre deux comptes (sociétés, ménages des villes, comptes système), jamais une création ou une destruction silencieuse ; un invariant vérifié en CI contrôle que la somme de tous les soldes reste constante hors opérations système tracées (dotations, dons de l'administrateur).

## Page admin

- Réglage de **chaque variable** du registre, tri et filtre par catégorie, recherche, valeur courante contre défaut et bornes, historique des modifications, **presets** (enregistrer, charger, dupliquer, comparer).
- Gestion des comptes (création, désactivation) et état du serveur (tick courant, dernier snapshot).
- Le compte admin peut jouer et se donner de l'argent à volonté pour l'équilibrage.

## Wiki en jeu

- Disponible dès la V1, lisible sur PC et mobile, index par thème, recherche, liens croisés.
- **Pages générées depuis le registre de variables et les données**, jamais de valeur numérique écrite en dur dans un texte : les chiffres sont des champs liés aux variables, affichés en direct.
- Les textes d'explication vivent dans des fichiers de contenu versionnés, séparés du code.

## Qualité de code

- Typage strict, petits modules, fonctions pures quand c'est possible, nommage explicite, pas de code mort.
- Lint et formatage automatiques. Tests unitaires pour chaque règle de jeu ; un test de simulation court en CI vérifie les invariants.
- **Dépendances** : peu, mainstream, justifiées. Pas de dépendance lourde pour un besoin simple.
- **Sécurité** : mots de passe hachés, limitation de débit, validation serveur de toute entrée, aucun secret dans le dépôt.
- Les décisions d'architecture non évidentes sont notées en quelques lignes dans `docs/decisions/`.

## Plateforme et lanceurs

- Jeu par navigateur, graphismes basiques, interface 100 % française, responsive.
- **Sur PC, mises en page denses** (colonnes, panneaux côte à côte, tableaux compacts) pour limiter le défilement vertical ; sur mobile, une colonne. Vérifier en 1280 × 720 et en 390 px.
- **Deux exécutables Windows** à la racine du projet : un **lanceur du jeu** (télécharge les dépendances manquantes, démarre le serveur, ouvre le navigateur sur le jeu) et un **lanceur du tunnel** (crée le tunnel Cloudflare gratuit et affiche l'adresse aléatoire à partager). Un clic chacun, aucune étape manuelle.
- Les lanceurs sont écrits en **Go** (dossier `launchers/`), générés par `npm run build:launchers`, et s'appuient sur le code source du dépôt à côté d'eux. Le reste du projet est en TypeScript.
- Le port par défaut est 3000 (variable d'environnement `MAGNATTE_PORT`) ; le serveur écoute sur `127.0.0.1`.
- Le tunnel est gratuit, sans compte ni nom de domaine : l'adresse change à chaque lancement. Les WebSockets y passent (vérifié).

## Flux de travail Git

- **Tout est poussé directement sur `main`, sans branche ni pull request.** Si l'environnement de session t'a créé ou imposé une branche, ne t'y arrête pas : à la fin, pousse sur `main` (`git push origin HEAD:main`) et vérifie que `main` contient bien ton travail avant de répondre. La CI ne tourne que sur `main` : après chaque push, attends la fin du run et vérifie son résultat (`gh run watch` ou `gh run list`, sinon l'API GitHub), et corrige-la tout de suite si elle échoue : ne passe pas à l'étape suivante sur une CI rouge. Avant chaque push, lance en local les mêmes commandes que la CI (`npm run ci` les enchaîne). Ne masque jamais le code de sortie (pas de `| tail` ni de `|| true` sur cette commande : regarde `$?` ou utilise `set -o pipefail`). Avant de répondre, vérifie que le dernier run de `main` est vert et dis-le explicitement ; si tu n'as pas pu le vérifier, dis-le aussi. Un test de CI reste court (quelques dizaines de secondes au plus).
- Commits petits et fréquents, messages clairs en français. Ne pousse que si les tests passent.
- Ne jamais committer `node_modules`, fichiers de base de données, sauvegardes ni secrets.

## En fin de prompt

Réponds de façon courte : ce qui est fait, comment le vérifier (critère de vérification du prompt dans `docs/design.md`), ce qui reste hors périmètre, et si une session de simulation a été menée, son résultat en deux lignes.
