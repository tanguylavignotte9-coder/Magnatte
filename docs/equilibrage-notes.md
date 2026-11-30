# Notes d'équilibrage (état après le prompt 2)

Une session de simulation (moins de 15 minutes de temps réel, banc d'essai de quelques secondes) : 5 graines × 365 jours, critères larges tous respectés (40/40). L'équilibrage est volontairement grossier.

## Ce qui marche

- Aucune famine, aucun prix hors bornes, aucun bien durablement introuvable.
- Importations du reste du monde marginales (0,1 à 0,4 % de la consommation) : l'approvisionnement vient bien des transporteurs.
- Écarts d'arbitrage permanents (médiane d'environ 35 %, 95e centile d'environ 200 %) : de la marge pour les joueurs.
- Volatilité quotidienne moyenne d'environ 2 %.

## Correction faite pendant la session

- Transporteurs plus réactifs : `transport.periode_dispatch` 240 → 120 min, `transport.part_comblee` 50 → 70 % (écarts d'arbitrage trop larges avant).
- Avant la session, pendant la mise au point : véhicules mutualisés, marges de production relevées (`production.salaire_niveau*`, prix de base recalculés) et seuil de désinvestissement négatif.

## Ce qui dérive ou reste à surveiller

- **Avions-cargos jamais utilisés** (0 % de la flotte) : à ces coûts, cargo et camion les battent toujours. Variables : `transport.cout_km_air`, `transport.valeur_temps`, `transport.vitesse_air`. À régler au prompt 5 quand l'avion devra gagner dans un cas précis.
- **Biens les plus volatils** : ciment, électronique, médicaments (les petits marchés). Variables : `economie.sensibilite_prix`, `economie.vitesse_prix`.
- **Biens importés** : médicaments et verre (jusqu'à 20 à 25 % de leur consommation). Signe d'un producteur trop petit ou mal placé pour ce bien ; voir `production.marge_capacite` et les recettes.
- Quelques producteurs (4 à 7 sur 55) atteignent leur plafond ou plancher de capacité : normal, mais à surveiller si la proportion augmente.
- Les coûts de transport ne consomment pas de carburant (le carburant est consommé seulement par les ménages) : à relier aux véhicules au prompt 6.

## Pistes

- Régler depuis l'admin avec de l'argent illimité : `transport.marge_min`, `transport.flotte_*`, `economie.volatilite_demande`.
- Ajouter des chocs d'offre régionaux (design : « chocs de demande et d'offre régionaux ») si le monde paraît trop calme.

## Joueurs (prompt 4)

Aucune session de simulation n'a été menée au prompt 4. Les variables ajoutées (capital de départ 20 000, location d'un camion 250 par jour, achat 15 000, entretien 40 par jour, revente 60 %) sont posées à l'œil : un camion chargé de biens de valeur (vêtements, électroménager) rapporte quelques centaines à quelques milliers d'euros par trajet, un camion chargé de matières premières (blé) peu. À régler depuis l'admin avec de l'argent illimité : `transport.camion_*`, `societes.capital_depart`, et, pour la pression des joueurs sur les prix, `economie.sensibilite_prix` (l'impact d'une transaction suit la même courbe).

## Prompt 6 (une session de simulation, environ 1 minute de temps réel sur 15 autorisées)

Lot 1 : 3 graines × 365 jours, 24/24 critères. Lot de contrôle après correction : 4 graines × 365 jours, 32/32 critères. Rapports dans `rapports/` (ignorés par Git).

- **Corrigé (une seule fois)** : avions-cargos PNJ jamais utilisés → `transport.cout_km_air` 0,06 → 0,03 et `transport.valeur_temps` 3 → 6 % par jour. Résultat : flotte aérienne utilisée à 0 à 24 % selon la graine (peu mais présente).
- **Marche** : aucune famine, aucun prix hors bornes, importations du reste du monde 0,1 à 0,4 % de la consommation, arbitrage médian environ 35 % (95e centile environ 210 %).
- **Dérive restante** : les médicaments sont importés à 20 % et plus (producteur trop petit ou mal placé : voir `production.marge_capacite` et la recette) ; sur une graine, verre, planches et meubles dépassent aussi 15 % ; « refus faute de véhicule » élevé sur cette graine (flotte PNJ `transport.flotte_*` à relever).
- **Valeurs des joueurs posées à l'œil** (non simulées, vérifiées seulement par tests unitaires) : capital 20 000, camion 250 par jour (achat 15 000), cargo 2 500 par jour (achat 400 000), avion 4 000 par jour (achat 900 000), société 5 000 puis 50 par jour, entrepôt 60 par jour pour 2 000 de volume, bâtiments 6 000 / 15 000 / 40 000, salaires abstraits par facteur de ville de 0,3 à 0,6, carburant 0,002 (camion), 0,035 (cargo), 0,015 (avion) unité par km. Une chaîne minerai + charbon → acier avec deux camions dégage un résultat d'exploitation positif en 14 jours (test d'intégration) ; le coût rendu par mode donne le camion (petit chargement, courte distance), le cargo (gros volumes bon marché) et l'avion (valeur forte, volume faible, longue distance) gagnants (test unitaire).
- **Non fait, faute de coût raisonnable** : bot d'arbitrage dans le banc d'essai ; lien entre le coût des transporteurs PNJ et le carburant (le carburant n'est consommé que par les véhicules des joueurs et les ménages) ; ajustement fin du poids des camions de joueurs face aux volumes des bâtiments (capacité d'un camion : 20 de volume).
- **Pistes depuis l'admin** : `production.batiment_*` (coûts et volumes), `transport.conso_carburant_*`, `economie.choc_*` (désactivés avec une fréquence de zéro), `societes.faillite_jours`.
