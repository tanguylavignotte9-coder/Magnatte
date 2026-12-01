# Magnatte

Jeu navigateur (PC et mobile) d'économie simulée en temps réel. Conception : [`docs/design.md`](docs/design.md). Règles du projet : [`CLAUDE.md`](CLAUDE.md).

## Jouer

Une fois connecté, le jeu propose six onglets (barre du bas sur mobile, barre latérale sur PC) : **Accueil**, **Carte**, **Analyses**, **Flotte**, **Entreprises** (Mes sociétés, Entrepôts, Production, Annuaire de toutes les entreprises) et **Plus** (manuel, classement, messages, visite guidée, paramètres, déconnexion). Le compte administrateur voit en plus un onglet **Debug** (bandeau gauche) : flux en direct des événements du serveur et des décisions des entreprises simulées, filtres, suivi ciblé d'une entreprise, d'un véhicule ou d'un bien, export en JSON lignes ou CSV (niveau réglable : variables « Debug » de l'admin). Parcours type : louer un camion dans une ville, y acheter un bien (fiche de la ville), envoyer le camion vers une autre ville, y vendre. L'administrateur peut se donner de l'argent depuis Entreprises > Mes sociétés, et voit la liste des sociétés dans l'administration.

## Lancer le jeu (Windows)

1. Double-cliquez sur **`Magnatte-Jeu.exe`** (à la racine du projet).
2. La première fois, il télécharge Node.js portable et les dépendances, puis construit le jeu : comptez quelques minutes et une connexion Internet.
3. Le navigateur s'ouvre sur le jeu. **Fermer la fenêtre arrête le serveur.**

**Premier lancement : le serveur affiche un code d'initialisation à usage unique** (`XXXX-XXXX-XXXX`) dans la fenêtre. Saisissez-le sur la page d'accueil pour créer le compte administrateur ; il devient invalide aussitôt. Ensuite, la page `/#/admin` (bouton « Administration » de l'accueil) permet de créer les comptes des joueurs et de régler les variables.

Les données (base SQLite, copies datées) vivent dans `data/` (ignoré par Git) : sauvegardez ce dossier. Les fichiers téléchargés vont dans le dossier `.outils/` (ignoré par Git). Le port par défaut est 3000 ; pour en changer, définissez la variable d'environnement `MAGNATTE_PORT` avant de lancer les deux exécutables.

## Partager le jeu avec vos proches : le tunnel

1. Le jeu doit déjà tourner (voir ci-dessus).
2. Double-cliquez sur **`Magnatte-Tunnel.exe`**. Il télécharge `cloudflared` (Cloudflare) la première fois.
3. Il affiche une adresse `https://….trycloudflare.com`, déjà copiée dans le presse-papier : envoyez-la à vos proches.
4. L'adresse **change à chaque lancement**. Fermer la fenêtre coupe l'accès.

## Développement (toutes plateformes)

Prérequis : Node.js 22.13 ou plus (le serveur utilise le SQLite intégré à Node).

```bash
npm ci
npm run build   # compile tout (le serveur sert le client construit)
npm start       # lance le serveur : http://127.0.0.1:3000
```

## Lancer les tests

```bash
npm test               # tests unitaires et d'intégration (Vitest)
npm run lint           # ESLint
npm run typecheck      # TypeScript strict
npm run format:check   # Prettier
npm run ci             # enchaîne exactement les commandes du workflow GitHub (à lancer avant chaque push)
```

Banc d’essai de simulation (le monde avance à la minute : 60 à 120 jours sur 3 graines suffisent ; rapport dans `rapports/`, budget de temps réel en minutes) :

```bash
npm run bench -- --graines 1,2,3 --jours 90 --budget 15
npm run bench -- --var economie.prix_import=2.5   # une variable modifiée pour cette exécution seulement
npm run labo -- --nom essai --jours 30 --graine 1 --var transport.reserve_origine=1   # micro-scénario de diagnostic (hors CI, moins de 60 s)
npm run bench -- --graines 1 --jours 90 --arret-si famine,faillites-producteurs=0.15,import-bien=0.1 --etat-tous 5   # arrêt anticipé : le run s'arrête dès qu'un critère éliminatoire est franchi ; état intermédiaire dans rapports/etat-intermediaire.json
npm run bench -- --var population.croissance_active=1 --acceleration-croissance 4 --jours 90   # croissance des villes accélérée ×4 (approximation de la seule dynamique de croissance)
```

Tests des lanceurs (nécessite Go) : `cd launchers && go test ./...`

## Régénérer les lanceurs Windows

Nécessite Go. Les `.exe` sont compilés pour Windows depuis n'importe quel système, puis committés :

```bash
npm run build:launchers
```

## Fin de la V1 (prompt 6)

Carte à côtes lissées, observatoire dense sur PC, fiche de ville dense, sociétés multiples, entrepôts, bâtiments de production, ordres de véhicules, cargos et avions-cargos avec files de chargement, carburant, chocs d'offre, notifications et alertes, classement, visite guidée, journal des actions (reprise exacte après un crash), sauvegarde téléchargeable depuis l'admin, redémarrage automatique du serveur par le lanceur. `npm run charge` lance un petit test de charge (20 clients).

## V2 : fondations (prompt 7)

Le monde est recalculé **à chaque minute de jeu** ; les prix sont une fonction directe du stock local (stocks multipliés, sensibilité relevée) ; les producteurs sont des **entreprises simulées** avec propriétaire fictif, trésorerie, faillite et remplaçantes ; le transport simulé peut être assuré par des **négociants-transporteurs** (vrais véhicules, mêmes commandes que les joueurs) ; l'**annuaire** liste toutes les entreprises sans révéler leur trésorerie. Voir `docs/design.md` (« V2 : fondations »), `docs/decisions/014` à `020` et `docs/equilibrage-notes.md`.

- `npm run charge` mesure le trafic réseau avec les négociants (20 clients).

## V2 : stabilisation et croissance des villes (prompt 8)

Courbe de prix à deux pentes, politique des négociants révisée (décisions 021 à 023), population des villes qui évolue avec la satisfaction des besoins et entreprises qui s'installent là où la demande n'est pas couverte (décisions 024 et 025). Voir `docs/design.md` (« V2 : stabilisation et croissance des villes ») et `docs/equilibrage-notes.md`.

- **Croissance des villes** : coupe-circuit `population.croissance_active` (page admin, catégorie Population), **activé par défaut** ; le remettre à 0 la suspend aussitôt. Population actuelle et tendance dans la fiche de ville, panneau « Populations » dans Analyses, population courante dans l'aperçu du monde de l'admin.

## V2 : refonte des IA économiques (prompt 9)

Diagnostic des acteurs simulés (`docs/analyse-ia-economique.md`) puis reconstruction : fret commun des négociants avec quantité optimale et retour chargé, flotte qui s'ajuste seule (entrée et sortie par rendement), carburant dimensionné sur la consommation des véhicules, reste du monde ancré sur des prix, règle unique d'entrée des producteurs avec capacité décidée et montée en charge (décisions 026 à 030). **L'ancien répartiteur central n'existe plus** : les négociants assurent tout le transport simulé. État de la croissance des villes et de l'équilibrage : `docs/equilibrage-notes.md`.

- `npm run labo -- --nom essai --jours 30 --graine 1 --var id=valeur` : micro-scénario de diagnostic (hors CI, moins de 60 s) qui affiche le bilan du carburant, l'entonnoir des décisions, le cycle de vie des négociants et les prix collés aux bornes par classe de marché.
