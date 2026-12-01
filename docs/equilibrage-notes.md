# Notes d'équilibrage (dernière mise à jour : prompt 10)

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

## Prompt 8, étape 1 : session n° 1 (environ 10,5 minutes de temps réel sur 15 autorisées)

Lot 1 : 3 graines × 90 jours avec négociants (`--var transport.negociants_actifs=1`), 32/48 critères. Lot de contrôle après deux corrections (`transport.marge_min` 20 → 10 %, `transport.negociants_fonds_vehicule` 6 000 → 15 000 €) : 31/48. Arrêt : un troisième lot (5 minutes) aurait dépassé le plafond. **Les critères ne sont pas atteints : l'ancien répartiteur central reste le système par défaut** (`transport.negociants_actifs` = 0), son code n'est pas supprimé.

**Ce qui marche (mesuré avec les négociants).**

- Aucune famine, aucun prix hors bornes, aucun bien durablement introuvable ; importations du reste du monde de 2,9 à 4,6 % de la consommation ; volatilité quotidienne de 0,9 à 1,2 % ; oscillation négligeable (95e centile 0,2 à 0,3 %).
- Camion plein : de 1,5 à 1,6 % sur les trois graines (médiane de l'impact, plus stable qu'avant).
- Les négociants gagnent de l'argent sur presque chaque voyage : 0 à 0,1 % des ventes sont à perte, gains 32 à 47 M€ contre 26 à 38 M€ de carburant et 4 à 5 M€ d'entretien sur 90 jours. Aucune cargaison perdue en faillite (la faillite vient de la trésorerie, pas d'un voyage).

**Ce qui dérive.**

- **Prix collés aux bornes** : de 6,8 à 9,1 % cumulés au premier lot (critère 5 %), de 6,8 à 9 % au contrôle (plafond 3,8 à 5,0 %, plancher 2,5 à 4,0 %). La nouvelle courbe n'a pas réglé ce point : les marchés concernés sont des marchés minces et des sites de ressources, où un surplus ou un déficit local dépasse 1,5 fois (ou passe sous 0,65 fois) la cible sans que personne ne le traite vite. Pistes : `economie.seuil_import` (0,1) et `economie.seuil_export` (5) trop éloignés des bornes de prix (le prix est au plafond dès une couverture de 0,65 mais l'importation n'agit qu'à 0,1) ; `economie.prix_min` / `prix_max`.
- **Écarts d'arbitrage** : le plus grand écart du monde est au maximum permis (95e centile d'environ 2 340 à 2 370 %) même en ne comptant que les paires de marchés épais (14 % des marchés), parce que le maximum sur toutes les paires trouve chaque jour un marché au plafond et un autre au plancher. La mesure par maximum est très sévère ; à revoir (médiane des meilleurs écarts, ou écart entre marchés reliés par une liaison directe).
- **Faillites de négociants** : de 9 à 46 sur 60 selon la graine (40 % au pire au contrôle), flotte de 359 à 572 camions sur 600 à la fin, rentabilité médiane positive sauf la graine 2 au contrôle (−28,7 %). Diagnostic : de 73 à 87 % des décisions de véhicules à vide ne trouvent aucune affaire (immobilisation : l'entretien et les repositionnements pèsent sur la trésorerie) ; le carburant représente 70 à 85 % des gains. Hypothèse principale : le **carburant est lui-même un bien rare** (importé à 11 à 26 % de sa consommation par le reste du monde, jusqu'au plafond de prix), donc le coût de transport grimpe quand la flotte brûle plus que la production. Variables suspectes : `transport.conso_carburant`, la capacité des sites de pétrole et de carburant, `transport.negociants_nombre` et `transport.flotte_*` (flotte nominale peut-être trop grande pour les affaires disponibles).
- **Faillites d'entreprises simulées de production** : 20 à 35 % avec les négociants (critère 20 %), refondées en continu.
- **Mesure de l'utilisation de la flotte** (camions, cargos, avions) toujours à 0 % avec les négociants : l'indicateur ne suit que l'ancien répartiteur.

**Pistes.**

- Essayer le preset « Négociants actifs » (négociants, marge minimale 10 %, fonds de roulement 15 000 €) depuis l'admin, puis `transport.flotte_route` (600) plus bas et `transport.conso_carburant` plus bas.
- Rapprocher `economie.seuil_import` de la couverture où le prix atteint le plafond.
- Revoir la mesure d'arbitrage (voir ci-dessus).

**Décision de passage à l'étape 2** : aucune famine, aucun prix hors bornes, aucune flotte effondrée sous le système par défaut (l'ancien répartiteur n'a pas de flotte) ; le point « prix collés aux bornes » reste au-dessus de 5 % avec les négociants. L'étape 2 s'appuie sur l'ancien répartiteur par défaut ; sa session mesurera aussi les critères de l'étape 1 sur ce système.

## Prompt 8, étape 2 : session n° 2 (environ 5 minutes de temps réel sur 15 autorisées)

Lot 1 : 3 graines × 90 jours avec les taux de croissance et de déclin multipliés par 4 (`--acceleration-croissance 4` : approximation de la seule dynamique de croissance, pas des autres systèmes ; 90 jours ≈ 1 an de croissance), transport par défaut (ancien répartiteur) : 39/45. Contrôle après une correction (`entreprises.demande_probabilite` 30 → 10 %) : 39/45. Arrêt : un troisième lot aurait dépassé la méthode (une à deux corrections puis un contrôle) ; la seconde correction envisagée (`entreprises.demande_duree_jours` 5 → 20) n'a donc pas été simulée et n'est pas appliquée.

**Ce qui marche.**

- La population suit la satisfaction : croissance annuelle équivalente moyenne de 30 à 34 % (de +20 % à +41 % selon la ville, aucun déclin), sous le plafond ; aucune ville au plafond, au plancher ou hors bornes ; aucune famine ; prix dans les bornes ; importations du reste du monde de 0,0 à 0,1 % ; faillites d'entreprises de 6 à 10 % ; volatilité et oscillation dans les critères.
- Les fondations par la demande fonctionnent (déclenchement sur déficit durable, plafonds, dimensionnement, offre des joueurs comptée, faillite en ville qui décline : tests unitaires).

**Ce qui dérive.**

- **Explosion du nombre d'entreprises** : de 120 à 142 entreprises à la fin pour 50 au départ (×2,3 à ×2,5 ; critère ×1,6), de 55 à 63 fondations par la demande en 90 jours accélérés, pour une population en hausse de 30 % seulement. La probabilité (30 → 10 %) n'a presque rien changé : la limite vient de la persistance des marchés signalés (une nouvelle entreprise ne couvre que 25 % du déficit local, le marché est resignalé après `demande_duree_jours`). Variables suspectes et pistes : `entreprises.demande_duree_jours` (5 jours : relever à 20 ou plus), `entreprises.demande_part_deficit` (25 % : plus grand pour moins d'entreprises plus grosses), `entreprises.demande_plafond_ville`, `entreprises.demande_plafond_couple`, `entreprises.demande_creation_max_jour`. La cause exacte (prix, importations ou déficit structurel du monde) n'a pas été isolée : une analyse supplémentaire dépassait la méthode.
- **Écart d'arbitrage des marchés épais** : 95e centile de 416 à 451 % avec l'ancien répartiteur (critère 300 %) : donnée de l'étape 1, non causée par la croissance (voir étape 1).

**Décision.** Coupe-circuit **désactivé par défaut** (`population.croissance_active` = 0) : le monde livré est celui d'avant la croissance. Pour essayer : admin, catégorie Population, mettre « Croissance des villes (coupe-circuit) » à 1, ou charger le preset « Croissance des villes » ; lire la page « Populations » des analyses et la fiche de chaque ville ; remettre 0 coupe tout aussitôt (population figée à sa valeur du moment, fondations par la demande suspendues). Pour essayer vite : `npm run bench -- --var population.croissance_active=1 --acceleration-croissance 4 --jours 90`.

## Prompt 9 : refonte des IA économiques (45 minutes de simulation autorisées, 43,3 consommées)

Le diagnostic complet, avec les chiffres du laboratoire, est dans `docs/analyse-ia-economique.md` ; les décisions de reconstruction dans `docs/decisions/026` à `030`. Consommation du budget de simulation (temps réel mesuré commande par commande) : laboratoire et micro-scénarios 15,6 minutes (diagnostics H1 à H9, réglages de la reconstruction), validation V1 7,6 minutes (3 graines × 90 jours, croissance ×4, avant les derniers réglages), V2 11,0 minutes (3 graines × 90 jours, croissance ×4, état final du code) et V3 9,2 minutes (contrôle sans croissance), soit **43,3 minutes**. Chaque commande est restée sous le plafond de 15 minutes. Les tests de CI ne comptent pas.

### Ce qui marche (V2 et V3, 3 graines × 90 jours)

- Aucune famine, aucun prix hors bornes, aucun bien introuvable, volatilité de 2,9 à 3,1 %, camion plein de 1,4 à 1,6 %, prix du carburant médian de 1,2 × avec moins de 1 % des jours près du plafond, carburant importé à 0,1 à 0,4 % de sa consommation sur 4 des 6 runs (5 % et 9 % sur la graine 1 : la raffinerie unique de sa masse terrestre y a fait faillite).
- **Prix collés aux bornes** : marchés ordinaires de 0,4 % à 5,4 % cumulés (5 % : une graine à 5,4 % en V2), marchés minces sous 1 %, sites de ressources sous 2 % : avant, 24 à 36 % des jours-marchés ordinaires.
- **Négociants** : aucune faillite sur 3 graines (de 0 à 6 petits négociants fermés par la règle de sortie), **aucun cycle faillites / fondations** (0,000 fondation par semaine et par véhicule de départ sur la seconde moitié, corrélation fondations-faillites entre −0,4 et 0,3), rentabilité médiane positive sur toutes les graines (6 à 18 % en V2 et V3, 43 à 62 % avant les seuils d'entrée relevés), kilomètres à vide de 32 à 40 % (66 % avant), écart d'arbitrage exploitable médian de 17 à 19 % (143 % avant). Bilan des runs : 17, 21 et 19 critères sur 23 en V2 (3 graines), 17, 18 et 16 sur 20 en V3.
- **Croissance des villes (V2, accélération ×4, 90 jours)** : croissance annuelle équivalente de 14 à 20 % en moyenne, aucune ville hors bornes ni aux bornes, aucune famine, 13 à 23 fondations pour 14 à 19 % de population en plus (contre 55 à 63 avant). **Le critère « pas d'explosion du nombre d'entreprises » passe, mais pour une mauvaise raison** : le nombre d'entreprises de production baisse (50 → 33 à 44, ×0,66 à ×0,90) parce que les faillites (22 à 31) dépassent les fondations.

### Ce qui ne passe pas

- **Faillites de producteurs : 22 à 31 en 90 jours (35 à 49 % des entreprises), avec ou sans croissance** (V3 = sans croissance : 25 à 31). Causes apparentes : « produit bradé » (15 à 22) puis « intrants chers » (7 à 10), jamais « intrants rares » (avant : 16 sur 19). Interprétation d'après le diagnostic : avec un transport qui fonctionne, la surcapacité initiale (`production.marge_capacite` 1,3, plus le carburant des véhicules) fait baisser les prix de vente au niveau d'exportation du reste du monde (0,35 ×) ; les producteurs perdent de l'argent et font faillite (14 jours de trésorerie négative) avant d'avoir réduit leur capacité (1 % par jour). La conséquence : certains biens (farine, pain, sable, coton, ciment) sont importés de 4 à 26 % (reste du monde au-dessus de 3 %, critère 3 %). Pistes, non essayées faute de budget : `production.marge_capacite` (1,3 → 1,1), `production.taux_desinvestissement` (1 → 3 %/jour), `entreprises.faillite_jours` (14 → 30), `economie.prix_export` (0,35 → 0,5).
- **Flotte des négociants non stabilisée sur une graine** : passe de 1 125 camions au départ à environ 1 700 au jour 55, puis redescend à 1 200–1 300 (variation de 29,9 % sur le dernier tiers en V2 et de 29,1 % en V3, graine 1) : une oscillation lente, sans faillites ni fondations en continu, mais pas encore un équilibre. Variables : `transport.negociants_rendement_entree` (1 %/jour), `_sortie` (0,5), `_croissance_jour` (2 %), `_lissage_jours` (14).
- **Camions à l'arrêt** : 62 à 81 % du temps (critère 75 %, 4 runs sur 6 au-dessus) ; la flotte est plus grande que ce que le marché occupe, l'entrée est bornée par le rendement et non par l'utilisation.
- **Écart d'arbitrage exploitable** : médiane de 17 à 19 %, 95e centile de moins de 100 à 149 % (critère 100 %, 5 runs sur 6 au-dessus) : bornes larges à discuter plutôt que cause grave.
- **Importations** : 0,7 à 6,3 % de la consommation (critère 3 %, 3 runs sur 6 au-dessus), conséquence des faillites de producteurs ci-dessus.

### État livré

- **Négociants : toujours actifs** (il n'y a plus d'ancien répartiteur : code, variables `transport.negociants_actifs`, `transport.periode_dispatch`, `transport.flotte_route`, preset « Négociants actifs » supprimés). Les critères de transport (cycle, faillites, rentabilité, kilomètres à vide, bornes de prix, carburant) sont atteints ; l'oscillation lente de la flotte et la surcapacité sont documentées ci-dessus.
- **Croissance des villes : toujours désactivée par défaut** (`population.croissance_active` = 0). Ses critères propres (villes aux bornes, famine, croissance lente) passent sur 3 graines, mais le critère du nombre d'entreprises ne passe que parce que les producteurs font faillite (indépendamment de la croissance, V3), donc il ne prouve rien : à activer depuis l'admin ou avec le preset « Croissance des villes » une fois les producteurs réglés.
- **Reste à nettoyer (hors périmètre)** : le résumé des flux « PNJ » du serveur et de l'historique compte désormais les expéditions chargées des négociants (véhicules réels) ; les noms de variables et de tables (`hist_flux`, `fluxPnj`) gardent l'ancien vocabulaire.

## Prompt 10 : fiabiliser l'économie simulée (90 minutes de simulation autorisées)

Budget accordé par l'utilisateur pour ce prompt seulement (dérogation à CLAUDE.md) : 90 minutes de temps réel de simulation au total, 20 minutes au plus par commande, `timeout` explicite à chaque lancement. Les trois graines d'un lot sont lancées en parallèle (4 cœurs) : le budget compte le temps réel écoulé, pas le temps de calcul ; chaque run se coupe de lui-même avec `--arret-si`. Détail des mesures et du diagnostic : `docs/analyse-producteurs-flotte.md`.

### Tableau des barrières

| Barrière                                        | Statut                                  | Valeurs mesurées                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Graines, durée                | Budget consommé |
| ----------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | --------------- |
| 0 : instruments, référence, arrêt anticipé      | **franchie**                            | Référence : faillites de producteurs 31 / 25 / 29 (49 / 42 / 42 %), importation du pire bien sur 30 jours 45 % (ciment) / 62 % (tissu) / 50 % (farine), variation de flotte du dernier tiers 29,1 / 2,2 / 5,1 %, camions inactifs 78,5 / 61,8 / 75,8 %, arbitrage exploitable p95 97,9 / 148,8 / 138,9 % (symptômes a, b, c sur 3 graines, d sur 2 sur 3). Arrêt anticipé testé en CI sur un run dégradé (« arrêté au jour X pour le critère famine »)                                                                                                                                                                                                                                            | 1, 2, 3 × 90 jours            | 9 min           |
| 1 : diagnostic                                  | **franchie**                            | P1 partiel, P2 vrai (cause principale), P3 faux, P4 faux, P5 vrai, P6 mixte, P7 vrai, P8 écarts dus aux sites en surplus et au pourcentage sur petites cargaisons, P9 indépendants ; liste M1 à M6 écrite (`docs/analyse-producteurs-flotte.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                  | graines 1 et 3, 30 à 70 jours | 16 min          |
| 2 : producteurs, chaîne de valeur, importations | **NON franchie**                        | Atteint sur les 3 graines : faillites de producteurs 0 (31 / 25 / 29 avant), prix collés aux bornes 0,0 % (marchés ordinaires), marge médiane des producteurs positive (6,5 à 8,2 %), négociants sans faillite, carburant médian 1,11 à 1,20 ×, flotte stable (0 % de variation), arbitrage p95 47 à 55 % (149 % avant). **Graine 2 : 20 critères sur 20 sur 90 jours.** Non atteint : graine 1, run arrêté au jour 74 (prix du carburant de la masse terrestre à puits unique à 2,1 × pendant 7 jours, 20 critères sur 20 à l'arrêt) ; graine 3, run arrêté au jour 48 (blé importé à 15 % à Sombrelac, qui n'a qu'une ferme sur sa masse terrestre ; rentabilité médiane des négociants −5,3 %) | 1, 2, 3 × 90 jours (v8)       | 53 min          |
| 3 : flotte, utilisation, arbitrage              | non commencée (dépend de la barrière 2) | Les mesures de flotte de la barrière 2 sont déjà bonnes (variation 0 %, rentabilité +19 à +40 % sur les graines 1 et 2) mais la barrière n'est pas évaluée                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |                               |                 |
| 4 : croissance des villes                       | non commencée                           | `population.croissance_active` reste à 0                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |                               |                 |
| 5 : validation finale et résilience             | non commencée                           |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |                               |                 |
| 6 : finition                                    | partielle                               | Documentation à jour ; renommage du vocabulaire « PNJ » (`fluxPnj`, `hist_flux`) non fait ; lanceurs non recompilés (le code qu'ils lancent n'a pas changé)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |                               |                 |

Consommation du budget de simulation (temps réel, trois graines lancées en parallèle) : étape 0 environ 9 min, étape 1 environ 16 min, étape 2 environ 43 min, essais de variables sur la graine 3 (hors barrière) environ 3 min, soit **environ 71 minutes sur 90**. Arrêt anticipé : 22 runs interrompus par `--arret-si` (3 + 3 + 3 + 2 + 2 + 2 + 2 + 2 + 3), après 2 à 4 minutes au lieu de 4 à 7 pour 90 jours ; environ 60 minutes de calcul économisées, soit environ 20 minutes de temps réel. Deux erreurs de conception ont ainsi été vues en moins de 3 minutes (décision 031).

### Ce qui marche (barrière 2, dernier lot v8, 3 graines)

- **Producteurs** : 0 faillite sur 3 graines et 90 jours (31, 25 et 29 avant), marge théorique médiane de 6,5 à 8,2 %, aucun prix collé aux bornes sur les marchés ordinaires, utilisation de la capacité de 20 à 70 % (le monde a des capacités en excès qui ne produisent pas).
- **Flotte** : départ à 440 à 570 camions au lieu de 1 100 à 1 400, aucune oscillation (variation 0,0 % sur le dernier tiers), rentabilité médiane des négociants de +18,8 et +40,4 % sur les graines 1 et 2, kilomètres à vide 33 à 38 %, camions inactifs 60 à 75 % (bande morte 35 à 75 %).
- **Arbitrage** : 95e centile de 47 à 55 % (149 % avant).
- Importations globales de 0,2 à 1,5 % de la consommation.

### Ce qui reste (pourquoi la barrière 2 ne passe pas)

1. **Blé de la graine 3 (importé à 15 à 16 % par la ville de Sombrelac, prix à 3,8 ×)** : la masse terrestre de Sombrelac n'a qu'une ferme (Dunaire, à 373 km par la route), son prix reste à 0,52 × (stock 1,24 × la cible) tandis que Sombrelac manque de blé (couverture 0,75). Une évaluation exacte avec un camion libre de la masse terrestre accepte l'affaire (gain net 265 € par cargaison, 208 camions libres sur 243), mais le flux ne démarre pas. Essais sans effet (v8, w) : liste d'offres examinées de 60 à 400, refus bon marché non comptés, `transport.part_comblee` 100, `transport.reserve_origine` 0,2, `transport.negociants_part_cargaison` 100 avec `transport.marge_min` 3. Cause non trouvée ; piste : suivre une cargaison de blé de Dunaire (ordre bloqué ? file de chargement ? réservation par un autre mode ?) avec un scénario du laboratoire.
2. **Carburant de la graine 1** : prix à 2,1 × pendant 7 jours vers le jour 66 à 74 sur la masse terrestre qui n'a qu'un puits de pétrole (Lisieux-la-Neuve) ; même symptôme (une offre acceptée, un flux qui ne démarre pas). Le prix médian reste à 1,2 × et le plafond n'est pas touché.
3. **Rentabilité médiane des négociants de la graine 3** : −5,3 % (valeur de revente des véhicules à 60 % du prix d'achat ; peu d'affaires rentables sur cette carte).
4. **Transitoire de début de partie** : le stock initial couvre 20 jours, tout le monde produit à pleine cadence puis la production tombe sous la consommation : le monde met 60 jours à retrouver un équilibre (voir l'analyse). Les 30 derniers jours d'un run de 90 jours en sont affectés.

### Pistes

- Suivre en détail un flux manquant (blé Dunaire → Sombrelac) dans le laboratoire, avant toute règle de plus.
- Si le défaut est le trajet par masse terrestre, ajouter un site de blé par masse terrestre à la création du monde (dimensionnement initial) plutôt que d'élargir le reste du monde.
- Démarrer le monde avec des stocks au-dessous de la cible (par exemple 0,8 ×) pour raccourcir le transitoire.
- Relancer ensuite la barrière 2 puis passer à la flotte (barrière 3 : kilomètres à vide et inactivité à fixer d'après les mesures ci-dessus), à la croissance (barrière 4) et à la validation finale (barrière 5).
