# Notes d'équilibrage (dernière mise à jour : prompt 7)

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

## Prompt 7 (une session de simulation, environ 9 minutes de temps réel sur 15 autorisées)

Rythme d'une minute, prix directs, stocks à l'échelle, entreprises simulées, négociants. Lot 1 : 3 graines × 90 jours avec négociants (`--var transport.negociants_actifs=1`, 221 s) et avec l'ancien répartiteur (15 s). Une correction ciblée de variables, puis lot de contrôle avec négociants (240 s). Critères du banc d'essai mis à jour pour ce rythme (volatilité 1 à 6 %, camion plein 1 à 3 %, faillites sous 20 %, flotte des négociants, refus d'expédition, oscillation des prix). Rapports dans `rapports/` (ignorés par Git).

**Décision : les critères ne sont pas atteints avec les négociants, l'ancien répartiteur reste le système par défaut** (`transport.negociants_actifs` = 0). Pour essayer les négociants : admin > variables > Transport > « Négociants-transporteurs » = 1, puis nouvelle partie (variable « redémarrage requis »).

### Ce qui marche (ancien répartiteur : 27 critères sur 33)

- Aucune famine durable, aucun prix hors bornes, aucun bien introuvable, importations du reste du monde quasi nulles, volatilité quotidienne moyenne d'environ 2,7 %, aucune oscillation excessive des prix (95e centile de l'oscillation horaire d'environ 0,1 %), faillites d'entreprises simulées sous la limite (environ 12 %, remplacées par des fondations), coût d'un tick d'environ 0,03 ms (0,5 ms avec les négociants).
- Avec les négociants : aucune famine, aucun prix hors bornes, volatilité de 1,3 à 1,5 %, oscillation faible (le plus fort : le carburant), très peu de refus d'expédition (quelques ordres bloqués pour plus de 100 000 voyages décidés : le carburant manquant sur place est vérifié avant le départ), rentabilité médiane des négociants positive sur 2 graines sur 3 (de 53 % à 116 % du capital, véhicules comptés à leur valeur de revente), invariants de conservation respectés.
- Un camion plein déplace le prix du marché médian de 1,7 % au départ de la graine 1 (test unitaire déterministe ; 1,66 % par défaut).

### Ce qui dérive

- **Négociants : faillites trop nombreuses** (de 11 à 45 sur 60 négociants sur 90 jours selon la graine) et flotte qui fond (270 à 580 camions sur 600) ; les fondations de remplacement (0 à 17) ne la rétablissent pas toujours. Les petits négociants à un seul véhicule semblent les plus exposés. Variables : `transport.negociants_fonds_vehicule`, `transport.negociants_faillite_jours`, `transport.marge_min`, `transport.negociants_creation_*`, `transport.camion_prix_achat` / `transport.camion_entretien_jour` ; piste de code : la politique achète au prix du moment sans anticiper l'arrivée des autres négociants.
- **Écarts d'arbitrage jamais bornés** (95e centile du plus grand écart entre deux lieux d'environ 600 % avec l'ancien répartiteur, jusqu'aux bornes de prix, soit environ 2 400 %, avec les négociants) : les marchés minces (près de 80 % des marchés n'ont que le flux plancher `economie.stock_cible_min`) montent au plafond ou descendent au plancher à la moindre variation du stock avec une sensibilité de 6. Le critère `arbitrageP95Max` (300 %) date du monde précédent. Variables : `economie.sensibilite_prix`, `economie.stock_cible_min`, `economie.prix_min` / `prix_max`.
- **Prix collés aux bornes** avec les négociants (de 3,8 à 4,0 % au plafond, de 4,1 à 5,5 % au plancher, critère à 5 % cumulés), toujours sur des marchés minces.
- **Importations du reste du monde** de 1,2 à 5,2 % de la consommation avec les négociants (0 % avec l'ancien répartiteur) : pétrole, lait et carburant jusqu'à 17 à 22 % (sites de ressources trop petits ou mal desservis quand des négociants font faillite).
- **Production : faillites de 17 à 27 % des entreprises simulées avec les négociants** (12 % avec l'ancien répartiteur), fondations de remplacement continues (de 46 à 65 en 90 jours). Variables : `entreprises.creation_probabilite` (corrigée de 5 à 2 %), `entreprises.creation_marge_min` (corrigée de 30 à 40 %), `entreprises.creation_plafond`, `entreprises.faillite_jours`, `production.salaire_niveau*`.
- **Impact d'un camion plein** variable selon la graine (1,7 % à 6,4 % au départ) : le marché médian actif change d'une carte à l'autre. Variables : `economie.jours_couverture`, `economie.sensibilite_prix`.
- La flotte aérienne et les cargos ne sont pas évalués à part ; avec les négociants, leur flotte suit celle des camions (même cause).

### Correction faite pendant la session (une seule)

`entreprises.creation_probabilite` 5 → 2 %, `entreprises.creation_marge_min` 30 → 40 % (trop de fondations, faillites jusqu'à 25 %) ; la baisse de seuil de fondation des négociants essayée (`transport.negociants_creation_seuil` 8 → 3 %) n'a pas amélioré les faillites et a été annulée. L'impact du camion du banc d'essai est désormais mesuré sur le monde de départ (l'état final mesure surtout des marchés en déficit).

### Pistes pour la suite (depuis l'admin, avec de l'argent illimité)

- Essayer les négociants avec `transport.negociants_fonds_vehicule` relevé (par exemple 15 000) et `transport.negociants_nombre` réduit, pour voir si la flotte tient ; puis relancer `npm run bench -- --var transport.negociants_actifs=1`.
- Relever `economie.stock_cible_min` (marchés minces moins nerveux) avant de toucher à la sensibilité.
- Une vraie politique d'anticipation (ne pas acheter ce qu'un autre négociant livre déjà) est du code, pas de l'équilibrage : à traiter dans un prompt dédié.
