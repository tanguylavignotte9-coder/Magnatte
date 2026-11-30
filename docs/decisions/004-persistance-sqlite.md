# 004 – Persistance : `node:sqlite`, snapshots et journal

## Décision

- **Pilote SQLite : le module `node:sqlite` intégré à Node** (`DatabaseSync`), sans dépendance npm. Node 22.13 et plus l'activent sans option ; le Node portable des lanceurs est en 22.23.5.
- **Fichier** : `data/magnatte.db` (dossier `data/` ignoré par Git, surchargeable avec `MAGNATTE_DATA`). Mode WAL, `synchronous = FULL`, clés étrangères actives.
- **Migrations** : liste ordonnée de scripts SQL dans `db.ts`, version dans `PRAGMA user_version`, chaque migration dans sa transaction. On n'édite jamais une migration publiée.
- **Snapshots** : le monde complet (JSON versionné du moteur) est écrit toutes les `systeme.frequence_sauvegarde` minutes avec une empreinte SHA-256 ; on garde les `systeme.snapshots_conserves` derniers, la suppression des anciens étant dans la même transaction que l'écriture. Au démarrage, on prend le dernier snapshot dont l'empreinte et le schéma sont valides ; un snapshot corrompu est ignoré et signalé.
- **Journal** : table `journal` (variables modifiées, comptes, actions admin, reprises, erreurs de tick), bornée à 20 000 entrées. L'historique des variables a sa propre table (ancienne et nouvelle valeur, auteur, origine).
- **Copies de la base** : `VACUUM INTO` vers `data/sauvegardes/magnatte-AAAAMMJJ-HHMMSS.db` (nom temporaire puis renommage : une copie visible est toujours complète), toutes les `systeme.frequence_copie_base` heures, `systeme.copies_conservees` conservées.
- **Atomicité** : chaque écriture composée (variable + historique + journal, snapshot + rotation, création de compte + journal) est une transaction. Le tick se calcule entièrement en mémoire : un arrêt brutal laisse la base dans l'état du dernier snapshot, jamais dans un état partiel.

## Pourquoi pas les autres

- `better-sqlite3` : module natif, exige une compilation ou un binaire précompilé par version de Node, donc fragile sous Windows avec un Node portable. `sqlite3` : même problème. `sql.js` (WASM) : fonctionne partout mais garde toute la base en mémoire et exige des exports manuels, donc des écritures non atomiques.
- `node:sqlite` est annoncé « expérimental » par Node. Notre usage (requêtes simples, transactions) est minimal ; l'avertissement est masqué au démarrage du serveur (`index.ts`). Si l'API changeait, seul `db.ts` serait à adapter.

## Reprise après arrêt

L'état revient au dernier snapshot (au plus `systeme.frequence_sauvegarde` minutes de jeu perdues). L'horloge de jeu est recalée sur l'instant présent sans rattraper les ticks manqués (voir `reprendre` dans le moteur). Les comptes, sessions, variables et presets sont écrits à chaque changement et ne reviennent jamais en arrière.
