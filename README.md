# Magnatte

Jeu navigateur (PC et mobile) d'économie simulée en temps réel. Conception : [`docs/design.md`](docs/design.md). Règles du projet : [`CLAUDE.md`](CLAUDE.md).

## Jouer

Une fois connecté, le jeu propose cinq onglets (barre du bas sur mobile) : **Carte**, **Marchés** (comparateur de prix), **Camions**, **Société** et **Wiki**. Parcours type : louer un camion dans une ville, y acheter un bien (fiche de la ville), envoyer le camion vers une autre ville, y vendre. L'administrateur peut se donner de l'argent depuis l'onglet Société, et voit la liste des sociétés dans l'administration.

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
```

Banc d’essai de simulation (1 an de jeu sur plusieurs graines, rapport dans `rapports/`) :

```bash
npm run bench -- --graines 1,2,3 --jours 365 --budget 15
```

Tests des lanceurs (nécessite Go) : `cd launchers && go test ./...`

## Régénérer les lanceurs Windows

Nécessite Go. Les `.exe` sont compilés pour Windows depuis n'importe quel système, puis committés :

```bash
npm run build:launchers
```

## Fin de la V1 (prompt 6)

Carte à côtes lissées, observatoire dense sur PC, fiche de ville dense, sociétés multiples, entrepôts, bâtiments de production, ordres de véhicules, cargos et avions-cargos avec files de chargement, carburant, chocs d'offre, notifications et alertes, classement, visite guidée, journal des actions (reprise exacte après un crash), sauvegarde téléchargeable depuis l'admin, redémarrage automatique du serveur par le lanceur. `npm run charge` lance un petit test de charge (20 clients).
