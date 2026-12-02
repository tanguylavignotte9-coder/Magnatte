# Avancement du prompt 14 (refonte autour de la carte mentale)

Règle des barrières : résultat écrit ici, `npm run ci` vert (code de sortie vérifié), commit « Barrière N franchie », push sur `main`, run de CI de `main` vert.

## Tableau des barrières

| Barrière                                              | Statut   | Chiffres / preuve                                                                           | Date       |
| ----------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------- | ---------- |
| 0 – Conception écrite                                 | en cours | documents écrits : `design.md` (Modèle d'ordres et d'entreprises), décision 041, ce fichier | 2026-12-02 |
| 1 – Catalogue et éditeurs admin                       | à faire  |                                                                                             |            |
| 2 – Entreprises, bâtiments, salariés, argent          | à faire  |                                                                                             |            |
| 3 – Ordres, transport, commerce extérieur, carburant  | à faire  |                                                                                             |            |
| 4 – Détaillants, habitants, PNJ (viabilité 2 graines) | à faire  |                                                                                             |            |
| 5 – Interface joueur et protocole                     | à faire  |                                                                                             |            |
| 6 – Outils d'équilibrage                              | à faire  |                                                                                             |            |
| 7 – Nettoyage, wiki, documentation                    | à faire  |                                                                                             |            |

Budget de simulation consommé : 0 minute sur 15 (aucune simulation menée dans cette session).

## Plan de remplacement module par module

| Ancien fichier                                                | Devenir                                                                                                         |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `shared/src/data/*.json` (biens, bâtiments) + `data/index.ts` | `shared/src/catalogue/` (types, validation, jeu d'usine `usine/*.json`) ; `monde.json` et `noms.json` conservés |
| `shared/src/marche.ts` (courbe de prix)                       | supprimé                                                                                                        |
| `shared/src/variables/definitions/*`                          | purgés (liste dans `design.md`), nouvelles catégories « Ordres », « PNJ »                                       |
| `shared/src/api.ts`, `protocol.ts`                            | nouveaux types d'API du catalogue (étape 1), commandes d'entreprise et d'ordres (étape 5)                       |
| `shared/src/wiki/*`                                           | pages générées depuis le catalogue (étape 1), revue complète (étape 7)                                          |
| `simulation/src/marche.ts`, `economie.ts`, `stocks.ts`        | supprimés ; `comptes.ts` (partie double), `production.ts` (cycles), `emploi.ts` (salariés)                      |
| `simulation/src/entreprises.ts`, `societes.ts`, `actifs.ts`   | `entreprise.ts` (types, autorisations, faillite, relance)                                                       |
| `simulation/src/ordres.ts` (ordres de véhicules)              | `ordres.ts` (machine à états, séquestre) ; `transport-ordres.ts`                                                |
| `simulation/src/negociants.ts`, `flotte.ts`                   | supprimés ; `pnj.ts` (trois intelligences)                                                                      |
| `simulation/src/population.ts`                                | `habitants.ts` (consommation, satisfaction, sans croissance) ; `detaillants.ts`                                 |
| `simulation/src/transport.ts`, `routes.ts`, `modes.ts`        | conservés et adaptés (véhicules du catalogue, carburant) ; `exterieur.ts`                                       |
| `simulation/src/worldgen.ts`, `init.ts`, `snapshot.ts`        | génération conservée ; état v12 ; migrations supprimées (refus de l'ancien)                                     |
| `simulation/src/bench/*`                                      | rapport reconstruit (étape 6) : banc, laboratoire, arrêt anticipé conservés                                     |
| `simulation/src/trace.ts`, `shared/src/trace.ts`              | événements étendus (étape 2 à 4)                                                                                |
| `server/src/db.ts`                                            | nouvelle migration : tables `catalogue*`, presets de jeux de données ; comptes conservés                        |
| `server/src/api.ts`, `jeu.ts`, `moteur.ts`                    | routes du catalogue (étape 1), du jeu (étape 5), du simulateur (étape 6)                                        |
| `client/src/admin/*`                                          | éditeurs du catalogue (étape 1), bilan et simulateur (étape 6)                                                  |
| `client/src/jeu/*`                                            | adaptés (étape 5) : accueil, carte, analyse, entreprise, wiki, debug, plus                                      |

Coût de calcul attendu : voir `design.md`.

## Journal des choix par défaut et décisions

- **Barrière 1** : le catalogue est stocké en base par entrées JSON (table `catalogue_donnees`), historique et presets de données en tables séparées. Éditeurs admin générés depuis un schéma unique (`shared/src/catalogue/schemas.ts`) qui sert aussi à la validation (types, bornes, références). Les anciens fichiers `data/biens.json` et `data/batiments.json` restent utilisés par l'ancien moteur jusqu'à l'étape 2 (suppression) ; les pages de wiki du catalogue (`res-*`, `bat-*`, `veh-*`, `ent-*`) coexistent donc temporairement avec les anciennes pages `bien-*`. La simulation reçoit le catalogue en paramètre à l'étape 2 (le moteur actuel n'en a pas encore l'usage) ; le magasin expose déjà `courant()`, `version` et `surChangement`. Choix par défaut : unité de volume du jeu d'usine = 100 L par « unité de charge » de l'ancien modèle ; cycles de 120 ticks pour 10 unités ; PNJ initiaux avec ville `*` = répartis sur les villes éligibles.

## Reste à faire / ordre recommandé (état à la fin de la session du 2026-12-02)

**Dernière barrière franchie : 1.** Le moteur de simulation, le serveur de jeu et le client de jeu sont **encore l'ancien modèle** (marché de ville, négociants, croissance, etc.) ; seuls le catalogue (shared, serveur, admin, wiki) est nouveau. Le jeu reste donc jouable tel quel, ce qui est mieux que le minimum accepté. Les étapes 2 à 7 n'ont pas été commencées : elles forment une réécriture du moteur (mesures de couplage : 43 fichiers TypeScript référencent `BIENS` / `INDEX_BIENS`, 31 référencent les marchés ; `VERSION_SCHEMA` = 11 dans `simulation/src/init.ts`).

Ordre recommandé pour la suite (une session par étape ou deux) :

1. **Étape 2** (la plus lourde : c'est la rupture). Ordre de travail conseillé : (a) `simulation/src/comptes.ts` : registre de comptes en centimes entiers, `transferer(de, vers, montant)`, invariant de somme, avec tests unitaires ; (b) nouveaux types d'état v12 (`types.ts`, `init.ts`, `snapshot.ts` : refus des versions ≠ 12, suppression des migrations) et `Params` construit depuis `Catalogue` + registre (remplacer `params.ts`, `BIENS`) ; (c) `production.ts` (cycles), `emploi.ts` (population active, embauche déterministe), `entreprise.ts` (types, autorisations, finance, faillite, relance) ; (d) supprimer d'un seul coup `marche.ts`, `economie.ts`, `stocks.ts`, `negociants.ts`, `flotte.ts`, `entreprises.ts`, `societes.ts`, `actifs.ts`, `population.ts` (croissance), les presets, les variables listées dans `design.md` et leurs tests ; (e) adapter `server/src/moteur.ts` (reçoit `CatalogueStore.courant()` et se met à jour via `surChangement`, applique au tick suivant), `jeu.ts`, `api.ts` ; (f) micro-mondes (a) à (d) dans `simulation/src/labo-*.test.ts` ou `scripts/labo.ts` (moins de 60 s) ; (g) test d'invariant d'argent, test « ancien snapshot refusé / monde neuf », test de hash de la trace. Le client de jeu peut rester cassé fonctionnellement entre les barrières 2 et 5 mais doit compiler (`npm run typecheck`).
2. **Étape 3** : `ordres.ts` (machine à états + table de transitions testée), séquestre, validation du chemin (`routes.ts` : un seul mode), `transport-ordres.ts`, plein de carburant, `exterieur.ts`, traçabilité des coûts ; six micro-mondes.
3. **Étape 4** : `detaillants.ts`, `habitants.ts`, `pnj.ts` (trois intelligences, variables « PNJ » à ajouter au registre), génération des PNJ initiaux depuis `catalogue.pnj`, relance ; monde complet 2 graines × 30 jours (budget de simulation intact : 15 minutes).
4. **Étape 5** : protocole et interface joueur (voir le prompt), scénario Playwright.
5. **Étape 6** : bilan théorique (calcul pur sur le catalogue), simulateur intégré (processus séparé), rapports, comparaison.
6. **Étape 7** : nettoyage, garde-fous CI, revue du wiki, documents.

Rappels : `npm run ci` sans masquer le code de sortie ; un run de CI de `main` peut mettre plusieurs minutes à démarrer (interroger l'API GitHub jusqu'à ce que le `head_sha` soit celui du commit) ; Playwright est préinstallé (`createRequire(import.meta.url)('playwright')` depuis un script `.mts` lancé avec `tsx`).
