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
