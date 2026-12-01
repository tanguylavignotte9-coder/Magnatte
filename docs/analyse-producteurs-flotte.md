# Analyse des producteurs, des importations, de la flotte et de l'arbitrage (prompt 10, étape 1)

Livrable du diagnostic. Instruments : banc d'essai étendu à l'étape 0 (cycle de vie des producteurs, marge et utilisation par bien, importations par bien et par semaine, temps des véhicules séparant attente utile et inactivité) et scénarios du laboratoire (`npm run labo`, `npm run labo:p5`, `scripts/labo-p3.ts`, moins de 6 minutes chacun, lancés trois à la fois). Graine 1 sauf indication.

## Référence mesurée (étape 0)

Configuration par défaut du prompt 9, 3 graines × 90 jours, négociants actifs, croissance désactivée (`docs/equilibrage-notes.md`, tableau des barrières).

| Mesure                                                | Graine 1                    | Graine 2   | Graine 3                 | Critère        |
| ----------------------------------------------------- | --------------------------- | ---------- | ------------------------ | -------------- |
| (a) Faillites de producteurs (part des entreprises)   | 31 (49 %)                   | 25 (42 %)  | 29 (42 %)                | < 15 %         |
| (b) Importation moyenne, 30 derniers jours, pire bien | ciment 45 %, carburant 44 % | tissu 62 % | farine 50 %, ciment 12 % | ≤ 3 % par bien |
| (c) Flotte : variation du dernier tiers               | 29,1 %                      | 2,2 %      | 5,1 %                    | ≤ 15 %         |
| (c) Camions inactifs sans affaire                     | 78,5 %                      | 61,8 %     | 75,8 %                   | (à fixer)      |
| (d) Écart d'arbitrage exploitable, 95e centile        | 97,9 %                      | 148,8 %    | 138,9 %                  | ≤ 100 %        |

Les symptômes (a), (b), (c) sont reproduits sur 3 graines sur 3 ; (d) sur 2 graines sur 3 (la graine 1 est à 97,9 %, à la limite). Temps réel : 7,1 minutes pour les trois graines lancées en parallèle.

## Hypothèses

### P1 – Surcapacité initiale : **partiellement vrai, ce n'est pas la cause principale**

- Capacité installée contre demande structurelle (ménages + intrants, graines 1 à 3) : 1,30 × pour tous les biens (marge fixée par `production.marge_capacite`) ; 2,4 à 2,7 × pour le pétrole et le carburant (la consommation attendue des véhicules est ajoutée à leur dimensionnement).
- Conséquence mesurée : 22 à 34 % de la production part au reste du monde au prix d'exportation (0,35 ×).
- **Test** : `production.marge_capacite` = 1,0 (capacité égale à la demande), 45 jours : marge théorique médiane des biens −117 % (référence −65 à −110 %), importations de farine et de charbon inchangées (11 à 8 %). La capacité seule ne rétablit pas la marge.

### P2 – Aucun ajustement de la production à la marge : **vrai (cause principale)**

- Utilisation de la capacité de 65 à 99 % pendant que la marge théorique est de −45 à −300 % (3 graines, 90 jours) : un producteur produit quelle que soit sa marge.
- Mécanisme : la cadence ne dépend que de la couverture du stock local, `utilisation = (stock_max − couverture) / (stock_max − 1)` avec `stock_max` = 3. À l'équilibre, un site dont les ventes absorbent une fraction `u` de sa capacité s'installe à la couverture 3 − 2 u : pour u = 0,8, couverture 1,4, donc prix 0,3 à 0,4 × le prix de base (mesuré : prix aux sites 0,24 à 0,9 ×, couverture 1,2 à 1,5). Le prix au site est donc toujours déprimé tant que u < 1, par construction, et il passe sous le coût de production (0,8 × pour les matières premières) sans que la cadence réagisse.
- **Test** : `production.stock_max` = 1,2 (la production s'arrête plus tôt), 40 jours, graine 3 : marge théorique médiane −17 % (contre −110 à −140 %), zéro faillite (contre 2 au même jour en référence puis 29), volatilité 1,7 %, arbitrage 95e centile 31 %. La cause est établie ; le réglage par `stock_max` seul n'est pas retenu (utilisation moyenne tombée à 40 %, aucun lien avec le coût).

### P3 – Intrants trop chers par construction : **faux**

- Marge théorique à prix de base pour chacune des 29 recettes : de 19 à 21 % (`scripts/labo-p3.ts`). Aucune recette n'est déséquilibrée. Les marges négatives mesurées viennent des prix locaux (P2, P5), pas des données.

### P4 – Trésorerie initiale et règle de faillite trop brutales : **faux**

- Âge médian à la faillite 65 à 74 jours (53 à 75 jours selon la fenêtre), marge théorique médiane dans les 10 jours précédents −197 à −254 % : l'entreprise a brûlé son capital de départ (40 jours de coûts) pendant deux mois avant de tomber, ce n'est pas une faillite « après quelques jours ». Aucune règle de grâce ne la sauverait avec −200 % de marge. Le délai de 14 jours reste.

### P5 – Frais de transport mal répercutés (asymétrie amont/aval) : **vrai**

- État au jour 30 : prix aux sites de production 0,24 à 0,9 × (blé 0,36, lait 0,37, cuivre 0,24, poisson 0,29, ciment 0,29…) contre 1,0 à 3,4 × en ville (charbon 3,4 ×, bois 2,4 ×, farine 2,3 ×). Le producteur reçoit le prix du surplus local, le consommateur paie le prix de la pénurie ; l'écart est capté par le transport.
- Mécanisme : les négociants n'achètent que pour combler les déficits des villes (fraction `part_comblee`), c'est-à-dire la demande ; ce qui dépasse reste au site et fixe son prix (P2).

### P6 – Importations : **cause ET conséquence selon l'époque**

- Chronologie (graine 3, 70 jours) : importations de sable (2 → 55 % par semaine dès la semaine 2), de bois (dès la semaine 4), de farine (28 % semaine 2) **avant** toute faillite de producteur de ces biens (première faillite de farine : jour 39 ; aucune faillite de producteur de sable) : l'importation n'est pas la conséquence d'une faillite.
- Importations tardives (derniers 30 jours) : ciment 45 %, carburant 44 %, tissu 62 %, farine 50 % avec une utilisation de la capacité de 0 % : plus aucun producteur, importation conséquence de la faillite.
- **Test** (offres examinées par véhicule portées de 60 à 400, retenues de 4 à 8, 40 jours, graine 3) : importations de sable (39 %), bois (27 %), farine (23 %) inchangées. L'hypothèse « le classement tronqué des offres affame ces biens » est fausse. Le chemin des biens bon marché reste non élucidé en entier ; voir la liste (instrument de suivi des marchés importateurs à ajouter à l'étape 2 si les importations persistent une fois les producteurs réglés).

### P7 – Entrée trop généreuse des transporteurs : **vrai**

- Flotte fixée à 564 camions (`transport.utilisation_attendue` = 60, entrée et sortie neutralisées), 45 jours : marge brute des négociants 33,0 M€, rentabilité médiane 80,8 %, camions chargés 41 %, à vide 17 %, inactifs 41 %. Flotte de 1 145 (référence, 30 jours) : marge brute 18,7 M€ soit environ 28 M€ sur 45 jours, rentabilité 3 à 11 %, inactifs 62 à 79 %. La marge totale ne dépend presque pas de la flotte : un camion de plus ne gagne rien. La flotte nécessaire au travail observé est d'environ 560 camions ; la règle atteint 1 100 à 1 700.
- Cause de la règle : l'entrée se déclenche sur le rendement **moyen** par véhicule du négociant ; des camions inactifs dans une flotte rentable ne freinent pas l'entrée. La sortie n'a lieu que sous 0,5 %/jour. `transport.utilisation_attendue` = 30 % dimensionne la flotte de départ à 3,3 fois le besoin.

### P8 – Arbitrage au-dessus de 100 % : **vrai déficit lié aux producteurs, plus un défaut de mesure partiel**

- Jour 30, graine 1 : 45 paires à plus de 100 % de marge nette. Les plus grandes : farine 0,26 → 1,15 ×, carburant 0,35 → 1,13 ×, acier 0,23 → 1,36 ×, pain 0,27 → 1,09 ×, poisson 0,27 → 1,37 ×. Tous les marchés d'origine sont des sites en surplus à prix déprimé (P2/P5).
- Évaluation exacte par un camion libre (735 libres sur 1 145 au moment de la mesure) : 6 offres sur 8 sont acceptées avec un gain net de 66 à 613 € par cargaison (gros pourcentage, petite valeur absolue : une cargaison de farine vaut 100 à 500 €), 2 sont hors de portée par la route (trajet par mer ou par air seulement). Ce n'est donc pas un refus des négociants : la marge est grande en pourcentage mais minuscule en euros par voyage ; le 95e centile pondéré par le volume mesure des pourcentages.
- Variation avec l'état des producteurs : 95e centile à 31 % avec `stock_max` = 1,2 (E), 66 à 77 % à 30–45 jours, 139 à 149 % à 90 jours : l'écart grandit avec la dégradation des producteurs. À l'étape 3, on corrige d'abord la cause (P2) puis on regarde si la mesure doit être exprimée en valeur absolue par cargaison.

### P9 – Interaction producteurs et transport : **les deux défauts sont indépendants**

- Flotte figée à 564 camions (P7) : marge théorique médiane des biens −154 % (contre −117 % avec 1 053 camions, −110 % avec 1 635) : le défaut des producteurs ne dépend pas de la taille de la flotte (ni du transport efficace). Le défaut de la flotte (P7) ne dépend pas des producteurs. On peut donc reconstruire l'un puis l'autre.

## Liste écrite des mécanismes à reconstruire (avant tout code)

| N°  | Mécanisme (remplace)                                                                                                                                                                                                                                                                   | Hypothèses prouvées                       |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| M1  | **Cadence de production à la marge** : la cadence suit la marge unitaire attendue aux prix locaux (arrêt sous `production.marge_arret`, pleine à `production.marge_pleine`), plafonnée par la couverture du stock ; remplace la loi à `stock_max` seule                                | P2, P5, P9                                |
| M2  | **Charges fixes de capacité et désinvestissement sur la marge complète** : une capacité qui ne tourne pas coûte (`production.charges_fixes`), une marge nulle ou négative réduit la capacité plus vite (seuil de désinvestissement à 0 %, 3 %/jour) ; aucune règle de faillite changée | P2, P4 (faux : on ne touche pas la règle) |
| M3  | **Dimensionnement initial** : `production.marge_capacite` ramené de 1,3 à une valeur plus faible ; la capacité en excès coûte désormais (M2)                                                                                                                                           | P1 (partiel)                              |
| M4  | **Politique de flotte** : flotte de départ sur une utilisation attendue de 50 % ; entrée et sortie des négociants fondées sur l'inactivité mesurée du monde (lissée) avec une bande morte, à la place du rendement moyen ; rythme borné                                                | P7                                        |
| M5  | **Importations** : réévaluées après M1 à M4 ; ajout d'un suivi des marchés importateurs ; le reste du monde reste corrigé de choc                                                                                                                                                      | P6 (non élucidé en entier)                |
| M6  | **Mesure de l'arbitrage** : exprimée en valeur par cargaison si le 95e centile reste au-dessus de 100 % une fois M1 à M4 en place (décision à écrire avec la preuve)                                                                                                                   | P8                                        |

Rien n'est reconstruit pour P3 (faux) ni P4 (faux).

## Étape 2 : ce que les runs courts ont montré (3 graines, arrêt anticipé)

- **Première reconstruction (cadence à la marge, un site sans vente compte pour −100 %)** : arrêt en 143 à 179 secondes sur les 3 graines. Mécanisme : le prix local d'un site dépend de sa capacité (cible du stock = `economie.poids_offre` × capacité), donc réduire un site à l'arrêt abaisse sa cible, gonfle sa couverture, baisse son prix et l'enfonce ; les matières premières tombent à 0 % d'utilisation, le pétrole est produit à 2,7 %, le carburant monte à 2,2 ×. Corrigé : un site à l'arrêt ne change pas de capacité.
- **Réserve du propriétaire** : prélèvement de 25 % du surplus d'une réserve calculée sur les coûts réalisés, nulle pour un site à l'arrêt : 11 faillites au jour 57 (âge 56 jours). Corrigé : réserve sur la pleine capacité.
- **Loi de stock** : à l'équilibre un site s'installe à la couverture `stock_max − (stock_max − 1) × utilisation` ; à `stock_max` = 1,5, un site à 83 % d'utilisation vend à 0,79 × le prix de base. Gardé à 3 (garde-fou).
- **Chaîne de valeur** : `production.salaire_niveau1` 80 → 60 et `transport.marge_min` 20 → 10 (voir décision 031). Les flux physiques par bien (`npm run labo:flux`) montrent la chaîne : blé à 0 % de production pendant que la farine tire sur ses stocks, tant que le prix au site reste sous le coût.
- **Reste non élucidé** : un bien dont la masse terrestre n'a qu'un producteur reste importé (blé de la graine 3 à 15 % ; carburant localement cher sur la graine 1) : le laboratoire accepte l'affaire (gain net positif, camions libres de la bonne masse) mais le flux ne démarre pas. Aucune des variables essayées (offres examinées, `part_comblee`, `reserve_origine`, `part_cargaison`, `marge_min`) n'y change quoi que ce soit.

## Flux bloqué (prompt 11, étape A)

Outil : `npm run chaud -- --graine N` (état du jour 60, `rapports/chaud/`) puis `npm run labo:bloque -- --graine 3 --bien ble [--mode mer] [--ticks 1440]` : état du bien par masse terrestre, évaluation exacte des offres par un camion libre, rang de l'offre attendue dans le classement approché du camion, suivi tick par tick des véhicules qui portent ou visent le bien. Le monde chaud reproduit le défaut en moins de 5 secondes par jour de jeu : un monde minuscule construit à la main n'était pas nécessaire.

**Pistes du prompt (résultat).**

1. Achat refusé après affaire acceptée : **faux**. Sur 227 camions libres de la masse de Sombrelac, 227 acceptent l'offre Dunaire → Sombrelac (20 unités, gain net 599 €).
2. Négociant sur la mauvaise masse ou chemin impossible : **faux** (227 camions libres sur la masse, chemin par la route, 373 km).
3. Ordre créé mais jamais exécuté : **faux** (les ordres des autres cargaisons de blé s'exécutent ; 85 camions sur 331 et 16 sur 243 ont des ordres en cours sur les deux masses au moment de la mesure).
4. Réserve du propriétaire qui retient le stock : **faux** (Dunaire : stock 37 900 pour une cible de 32 000, prix 0,60 ×).
5. Prix de vente local sous le prix d'achat : **faux**.
6. **Filtre de sélection : vrai, c'est la cause.** Un camion classe les offres par un score approché sans impact des prix, puis évalue exactement les premières dans la limite de 60 évaluations coûteuses. Pour un camion à Sombrelac, 404 offres ont un score approché positif ; l'évaluation exacte en refuse 329 (marge insuffisante, niveau « aucun écart net positif ») et en accepte 75 ; **l'offre Dunaire → Sombrelac est au rang 259**, Dunaire → Hautebrume au rang 264. Les 60 premières évaluations échouent toutes : le camion conclut « pas d'affaire » (99,9 % des décisions sans affaire du banc : « aucun écart net positif »). Les petits marchés dont l'impact des prix est ignoré par le score approché (conserves, électronique, médicaments au départ des petites villes) occupent le haut du classement.

**Correctif** (décision 033) : refus mémorisés dans le tick quand ils ne dépendent pas du véhicule, limite d'évaluations portée de 60 à 400 (taille de la liste). Mesure au laboratoire (même état, un jour de jeu) : avant, aucun camion ne portait du blé depuis Dunaire ; après, 199 camions portent du blé, le prix de Dunaire passe de 0,60 × à 1,10 × et celui de Sombrelac de 4,2 × à 2,7 × en 3 jours. Banc, graine 3 (45 jours depuis le point chaud) : le blé reste importé à 12,8 % sur toute la période et 6,4 % sur les 30 derniers jours (16 % avant), avec un stock encore largement sous sa cible à l'arrivée du correctif : le flux démarre mais ne comble pas en 45 jours le déficit accumulé par le monde chaud (produit avec l'ancien code).

**Ce qui reste bloquant (autres causes, non corrigées).**

- **Biens absents d'une masse terrestre** (sable de la graine 3 : aucun site sur la masse 0 ; carburant de la graine 1 : aucune raffinerie sur la masse 0, des fondations tardives en créent) : ils passent par des cargos. L'évaluation exacte refuse l'offre portuaire (Port-Argent → Haut-Bosquet : 194 unités de déficit à Haut-Bosquet pour un cargo de capacité 666 ; achat 1 700 €, vente 2 515 €, moins les frais fixes d'un aller-retour de cargo) : un cargo ne paie pas sur un petit marché de destination. Sable importé à 63,6 % des 30 derniers jours sur la graine 3 (Roselande à 4,0 ×). Piste : compter pour un port le déficit de sa masse terrestre (que des camions redistribuent ensuite), ou garantir à la génération un site par masse habitée pour les matières premières (la carte garde aujourd'hui 40 % de ressources limitées à une masse, choix de conception).
- **Carburant** : production de 4 800 à 7 500 par jour contre une consommation de 5 700 à 9 700 (ménages et véhicules), prix médian de 1,7 à 2,3 × sur les deux graines testées, alors que les camions travaillent davantage depuis le correctif. La capacité des raffineries ne suit pas assez vite (`production.taux_investissement`) ; le dimensionnement initial compte le carburant d'une flotte de départ plus petite que la flotte en service.
- **Mesure** : le point chaud du jour 60 est produit avec l'ancien code (flux bloqué) ; il garde un déficit de stocks profond que 45 jours ne résorbent pas. Un point chaud régénéré avec le code corrigé (environ 3,3 minutes pour les 3 graines en parallèle) serait plus juste.

## Prompt 12 : causes trouvées avec le menu Debug et le décompte par masse

- **Biens absents d'une masse terrestre** (décision 035). Le décompte statique des capacités installées par masse (monde neuf, sans simulation) montre 21, 15 et 16 biens sans aucune capacité sur une masse pour les graines 1, 2 et 3 (carburant, sable, blé, farine…). C'était la cause du « flux bloqué » restant de l'étape précédente : ce n'était pas un défaut des cargos ni des raffineries, mais un monde qui ne produisait pas ces biens sur une masse habitée. Correction à la génération ; importations du reste du monde 0,0 % sur chaque masse (3 graines, 45 jours) et carburant à 1,0 à 1,1 ×.
- **Rentabilité des négociants** (décision 036) : le signe négatif était l'effet de la décote de revente sur une flotte qui grandit.
- **Flotte** (décision 037) : l'achat attendait la maturité (60 jours), d'où une vague d'entrées au jour 60 ; la flotte de départ est trop petite de 25 à 65 %.
- **Volatilité** (décision 037) : trop faible (0,7 %) parce que les négociants rétablissent les stocks en quelques heures ; ni le choc de demande ni la part du déficit comblée n'y changent rien, la pente du prix oui.
- **Instrument** : `npm run bench|labo -- --trace fichier.jsonl [--trace-niveau 2] [--suivre-societe n]` écrit la même trace que le menu Debug ; le banc mesure désormais importations et carburant par masse.
