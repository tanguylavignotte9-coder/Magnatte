# 001 – Monorepo et outillage

- **npm workspaces** (pas pnpm ni yarn) : fourni avec Node, rien à installer sur le PC serveur.
- **TypeScript strict en ESM** (`NodeNext`), `tsc --build` avec références de projet pour `shared`, `simulation` et `server`. Le client est typé à part (`noEmit`) car Vite le compile.
- **Vitest** : même moteur que Vite, rapide ; un alias le fait lire `shared` depuis les sources, donc les tests n'exigent pas de build préalable.
- **ESLint (typescript-eslint, règles strictes avec types) + Prettier**. `docs/design.md` et `CLAUDE.md` sont exclus de Prettier : on ne reformate pas les documents de référence.
- **Serveur** : `http` natif et la bibliothèque `ws`. Pas de framework (Express, Fastify) : trois routes suffisent pour l'instant. `ws` plutôt que socket.io : protocole standard, pas de couche client en plus, passe sans souci par le tunnel Cloudflare.
- **Client** : Vite et TypeScript, sans framework d'interface pour ce prompt (une seule page). Le choix d'un framework sera à justifier quand l'interface grandira.
- **Écoute locale par défaut** (`127.0.0.1`) : le tunnel Cloudflare se connecte en local, aucun accès direct depuis le réseau. `HOST` permet de changer.
- **Port** : variable `systeme.port` du registre, surchargée par la variable d'environnement `PORT`. Les lanceurs passent `PORT` au serveur (valeur par défaut 3000, surchargeable par `MAGNATTE_PORT`) ; le 3000 des lanceurs duplique donc la valeur du registre, faute de moyen de la lire avant le démarrage de Node.
