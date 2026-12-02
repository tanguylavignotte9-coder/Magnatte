# 041 – Modèle d'ordres et d'entreprises (remplace la 040)

Date : décembre 2026. Source de vérité : `docs/carte-mentale.md` (12 décisions de cadrage de l'utilisateur).

## Décision

Le jeu est reconstruit autour de la carte mentale, **sans double modèle ni interrupteur** :

- **Catalogue de données éditable** (ressources, types de bâtiment, de véhicule, d'entreprise, population, détaillants, PNJ initiaux) stocké en base SQLite, jeu d'usine en JSON dans le dépôt, validation stricte, import/export, historique, presets. La simulation le reçoit en **paramètre en lecture seule** (pure et déterministe). Alternative rejetée : garder les fichiers JSON de contenu en dur dans le code (l'utilisateur doit pouvoir tout régler depuis l'admin).
- **Entreprises** (joueur : plusieurs ; PNJ : une, propriétaire fictif) limitées par leur type ; **bâtiments** à productions multiples (une active), stocks en volume, cycles, salariés tirés de la population active des villes.
- **Ordres** de vente, d'achat et de transport : engagements à cycle de vie, 50 % du prix en séquestre à la réponse, solde et transport payés à la livraison. Réponse en entier. Aucun achat ni vente instantané (sauf le plein de carburant).
- **Détaillants** : mécanique discrète par ville (compte système), pas des entreprises. **Commerce extérieur** : ordres permanents d'un compte système aux ports et aéroports. **PNJ** : trois intelligences réglables (variables du registre).
- **Argent en partie double**, centimes entiers, invariant de conservation testé en CI et dans chaque rapport.
- **Outils pour l'utilisateur** : éditeurs de catalogue, presets, bilan théorique sans simulation, simulateur intégré (processus séparé, rapports comparables).

## Choix par défaut (à corriger si besoin)

Un bâtiment exécute une production active à la fois ; entrepôt = type de bâtiment sans production ; réponse à un ordre en entier ; un seul mode par ordre de transport ; PNJ en faillite « relancé » ; coûts versés aux ménages de la ville de rattachement ; véhicules avec prix d'achat et coût récurrent ; ressource extraite → `sitesExtraction` sur la ressource ; intelligences des PNJ en variables du registre (et non dans le catalogue) pour profiter des presets et de l'historique existants ; `part_active` en variable.

## Snapshot version 12, sans migration

Exception explicite de l'utilisateur à la règle des migrations (aucune partie active) : un ancien snapshot est refusé avec un message clair, un monde neuf est créé depuis la graine. Les comptes de connexion sont conservés.

## Conséquences

- Le jeu est non jouable entre les barrières 1 et 5 (la CI reste verte).
- Plus d'équilibrage par Claude Code : seules la viabilité et la mécanique sont vérifiées (budget de simulation de 15 minutes pour tout le prompt).
