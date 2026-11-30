# 002 – Lanceurs Windows en Go

- **Choix** : deux petits programmes Go compilés en `.exe` (environ 5 Mo chacun), générés par `npm run build:launchers` (compilation croisée, `CGO_ENABLED=0`), sans dépendance externe.
- **Alternatives écartées** : Node SEA ou `pkg` (embarquent tout Node, plus de 80 Mo par exécutable, et le lanceur doit de toute façon fonctionner sans Node installé) ; scripts `.bat` ou PowerShell (pas d'exécutable, politique d'exécution, console peu fiable en UTF-8).
- **Node portable** : le zip officiel de nodejs.org est téléchargé dans `.outils/node/`, version épinglée, avec **vérification du SHA-256** lue dans `SHASUMS256.txt`. Le PC n'a donc besoin d'aucune installation.
- **Dépendances et build** : `npm ci` si `node_modules` manque ou si `package-lock.json` a changé (empreinte mémorisée) ; `npm run build` si les sorties manquent ou si une source est plus récente que le marqueur de dernière construction.
- **cloudflared** : binaire officiel `cloudflared-windows-amd64.exe` des releases GitHub de Cloudflare, mode « quick tunnel » (`--url`), sans compte. Cloudflare ne publie pas d'empreinte à côté du binaire : pas de vérification d'intégrité autre que HTTPS.
- **Fenêtre fermée = serveur arrêté** : le serveur est un processus enfant attaché à la même console ; Windows termine tous les processus d'une console fermée. Ctrl+C arrête aussi le serveur proprement.
- **Limite** : les exécutables s'appuient sur le code source du dépôt à côté d'eux (pas de paquet autonome).
- **Les `.exe` ne sont pas signés** : Windows SmartScreen peut afficher un avertissement au premier lancement.
