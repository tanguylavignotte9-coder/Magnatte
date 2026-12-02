# 040 – (REMPLACÉE par la décision 041) Modèle d'échange : sociétés, sites, offres et demandes, circuit monétaire fermé

> **Statut : remplacée par `041-modele-d-ordres-et-d-entreprises.md`.** Ce modèle (offres et demandes calculées, détaillants-entreprises, négociants) ne correspond pas à la carte mentale de l'utilisateur ; il n'a jamais été implémenté.

Date : décembre 2026. Contexte : `docs/audit-modele-economique.md`.

## Décision

Le marché de ville anonyme est supprimé, sans conserver l'ancien mécanisme ni interrupteur. Une seule économie :

- **Stocks par site** : les producteurs simulés utilisent la structure `Batiment` (comme les joueurs), les détaillants la structure `Entrepot`. Aucun stock commun.
- **Offres et demandes** calculées depuis l'état des sites (index par tick, rien d'anonyme). Un échange nomme un acheteur et un vendeur.
- **Prix fixés par les vendeurs** (coût de revient, marge visée, pression du stock) ; aucune courbe ni borne imposée.
- **Transport par les véhicules** : l'acheteur d'un site ne s'approvisionne qu'aux offres de son lieu ; les négociants et les joueurs relient les lieux. Alternative rejetée : livraison par le fournisseur (cacherait le transport et supprimerait la raison d'être des négociants) ; véhicules propres des producteurs (multiplie les flottes et la logique de fret).
- **Détaillants** : seuls fournisseurs des ménages. Leur stock n'est offert en gros que pour le carburant.
- **Argent en partie double** : toute variation de solde est un transfert entre deux comptes ; la somme de tous les soldes est exactement nulle (le compte `creation` porte la monnaie créée). Précision : centimes (montants arrondis au centime avant débit et crédit, vérification en entiers).
- **Commerce extérieur** : compte système aux ports et aéroports, prix mondial et frais, quantités illimitées ; remplace les importations et exportations gratuites.
- **Snapshot version 12 sans migration** : exception à la règle des migrations, voulue par l'utilisateur (aucune partie active). Un ancien snapshot est refusé avec un message clair, le serveur démarre un monde neuf. Comptes de connexion conservés.

## Conséquences

- Le jeu est incomplet entre les barrières 1 et 3 (seule la CI doit rester verte).
- Les salaires, charges et prélèvements deviennent des flux réels vers les ménages ; l'équilibre dépend de leur boucle (voir les critères de `docs/design.md`).
- Les variables de l'ancien modèle disparaissent du registre ; les presets sont reconstruits.
