# Magnatte

Jeu navigateur (PC et mobile) d'économie simulée en temps réel. Conception : [`docs/design.md`](docs/design.md). Règles du projet : [`CLAUDE.md`](CLAUDE.md).

## Lancer le jeu (Windows)

1. Double-cliquez sur **`Magnatte-Jeu.exe`** (à la racine du projet).
2. La première fois, il télécharge Node.js portable et les dépendances, puis construit le jeu : comptez quelques minutes et une connexion Internet.
3. Le navigateur s'ouvre sur le jeu. **Fermer la fenêtre arrête le serveur.**

Les fichiers téléchargés vont dans le dossier `.outils/` (ignoré par Git). Le port par défaut est 3000 ; pour en changer, définissez la variable d'environnement `MAGNATTE_PORT` avant de lancer les deux exécutables.

## Partager le jeu avec vos proches : le tunnel

1. Le jeu doit déjà tourner (voir ci-dessus).
2. Double-cliquez sur **`Magnatte-Tunnel.exe`**. Il télécharge `cloudflared` (Cloudflare) la première fois.
3. Il affiche une adresse `https://….trycloudflare.com`, déjà copiée dans le presse-papier : envoyez-la à vos proches.
4. L'adresse **change à chaque lancement**. Fermer la fenêtre coupe l'accès.

## Développement (toutes plateformes)

Prérequis : Node.js 22 ou plus.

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
