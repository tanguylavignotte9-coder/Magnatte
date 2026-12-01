# Analyse des IA économiques (prompt 9, étape 1)

Livrable du diagnostic : pourquoi les acteurs simulés (négociants-transporteurs, producteurs, fondations) échouaient au prompt 8, preuves chiffrées du laboratoire (`npm run labo`, scénarios de moins de 60 s, graine 1 sauf indication, monde complet de 12 villes) et conséquences sur la conception. Les instruments du banc ont d'abord été corrigés (section 1) ; les hypothèses sont testées ensuite (section 2). La reconstruction et la validation sont décrites dans `docs/decisions/026` à `030` et `docs/equilibrage-notes.md`.

## 1. Instruments corrigés (étape 1.A)

| Mesure d'avant                           | Défaut                                                                                        | Mesure d'après                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Arbitrage = maximum de toutes les paires | Trouve chaque jour un marché au plafond et un autre au plancher (95e centile jusqu'à 2 340 %) | Écart exploitable : marge nette du transport et de la valeur du temps entre deux marchés reliés par un trajet direct d'un seul mode, pondérée par le volume échangeable (stock d'origine au-dessus de la réserve, déficit de destination, au moins une cargaison) ; médiane et 95e centile par bien et par jour |
| Utilisation de la flotte                 | Ne suit que l'ancien répartiteur (0 % avec les négociants)                                    | Échantillon horaire des véhicules réels : chargé en route, à vide en route, à l'arrêt, par mode                                                                                                                                                                                                                 |
| « Prix collés aux bornes »               | Confond marché mince, site de ressources et marché ordinaire                                  | Trois classes rapportées à part ; liste des biens qui collent le plus                                                                                                                                                                                                                                           |
| Matière perdue ou manquante              | Invisible                                                                                     | Bilan physique par bien (production, ménages, intrants, **carburant des véhicules**, importations, exportations, variation de stock), série quotidienne du carburant                                                                                                                                            |
| Décisions à vide                         | Seul le taux « sans affaire »                                                                 | Entonnoir : aucun chemin, carburant, stock sous la réserve, aucun déficit, quantité trop faible, fonds, plafond d'engagement, aucun écart net positif ; kilomètres à vide et chargés ; marge attendue contre marge réalisée                                                                                     |
| Cycle de vie des négociants              | Compteurs cumulés seulement                                                                   | Registre : naissances et faillites par semaine, âge et taille à la faillite, cause apparente, corrélation fondations-faillites                                                                                                                                                                                  |
| Faillites de producteurs                 | Compteur seul                                                                                 | Cause apparente (intrants rares, intrants chers, produit bradé, autre) ; fondations par couple lieu-bien                                                                                                                                                                                                        |

Le premier entonnoir de la nouvelle politique mentait (il classait « aucun écart net positif » quand les offres examinées échouaient plus tôt) : corrigé avant toute conclusion.

## 2. Hypothèses

### H1 – Le carburant est structurellement sous-approvisionné : **vrai**

- Test : bilan du carburant sur 30 jours, avec et sans négociants, puis avec la production dimensionnée sur la demande attendue des véhicules.
- Ancien répartiteur (aucun véhicule ne brûle de carburant) : production 1 826 / jour, ménages 1 721, importations 0, prix médian 1,13 × le prix de base.
- 600 camions, 20 cargos, 12 avions : production 2 256, ménages 1 589, **véhicules 1 756**, importations 451 (13,5 % de la consommation de carburant), prix médian 2,74 ×. La production est dimensionnée sur les ménages (× 1,3) : les véhicules représentent 110 % de la consommation des ménages (les avions brûlent près de la moitié du carburant des véhicules).
- Contrôle : mêmes négociants mais sans consommation de carburant : importations 0, mais prix médian encore 2,12 × et 25 % des jours-marchés ordinaires collés aux bornes. Le carburant n'est donc qu'une des causes (H5 et le relais en sont d'autres).
- Après redimensionnement (carburant des véhicules ajouté à la demande structurelle, raffineries et pétrole inclus, et à la référence des marchés) et relais : production 3 600 à 4 700, véhicules 1 300 à 1 500, importations 0, prix médian 1,14 à 1,25 ×.
- Constat de conception : une seule raffinerie sert tout le monde dans une masse terrestre sur deux : le carburant doit traverser la mer (voir « relais »).

### H2 – La flotte cible fixe crée un cycle faillites / fondations : **vrai**

- Test : 45 jours, 150 / 300 / 600 camions (négociants proportionnels). La marge brute attendue est presque la même (26,4 / 24,4 / 26,5 M€) : le gain disponible ne dépend pas de la flotte ; la rentabilité médiane par camion passe de +340 % à +115 % puis −6,5 % (valeur de revente comprise). Kilomètres à vide : 29 / 44 / 66 %. Camions à vide en route : 23 / 37 / 58 %.
- Aucune faillite sur 45 jours : la trésorerie (15 000 € par véhicule) retarde la chute ; les faillites du prompt 8 (9 à 46 sur 60 en 90 jours) sont la conséquence lente d'une flotte supérieure au besoin.
- Le signal de fondation du prompt 8 (part des marchés en déficit) ne mesure pas la rentabilité : il restait vrai tant que le déficit venait du manque de marchandise, pas de camions, d'où des fondations en continu (4 à 8 en 45 jours alors que 85 % des véhicules sont sans affaire).
- Conséquence : flotte endogène, entrée et sortie par rendement (décision 027).

### H3 – Les achats à pleine charge dégradent la marge du négociant : **faux**

- Test : marge brute attendue à la décision contre marge brute réalisée aux ventes : 26 485 contre 27 748 k€ (+4,8 %) à 600 camions, 17 164 contre 18 108 k€ (+5,5 %). Le devis exact avec impact (et les marchandises en route côté vente) est déjà fidèle : la marge réalisée est un peu supérieure à l'attendue.
- Le choix de la quantité par maximisation du profit après impact a été gardé (fractions 100 à 15 %), faute de coût, mais son effet propre n'a pas été isolé par un essai A/B (limite du budget de simulation).

### H4 – Trajets à vide et absence de tournées : **partiellement vrai**

- 66 % des kilomètres décidés sont à vide à 600 camions, 57 % des camions roulent à vide : l'effet est dû à une flotte trop grande (29 % de kilomètres à vide avec 150 camions) et à un repositionnement local sans coordination (plusieurs camions envoyés au même endroit), plus qu'à l'absence de tournée.
- La nouvelle décision valorise le retour chargé (`transport.negociants_poids_retour`) et le coût du déplacement à vide dans un même score, sur un fret commun avec réservations. Après reconstruction : 31 à 35 % des kilomètres à vide à 750 à 880 camions. L'apport propre de la tournée n'est pas isolé.

### H5 – Les marchés minces collent aux bornes à cause de seuils incohérents : **faux pour les marchés minces, vrai pour le reste du monde ; la vraie cause est ailleurs**

- Marchés minces collés aux bornes : 3,8 % ; sites de ressources 3,4 % ; **marchés ordinaires 23,7 %** (24 à 36 % selon la flotte) contre 2,1 % avec l'ancien répartiteur. Le problème des bornes est donc surtout celui des marchés ordinaires.
- Cause 1, la **réserve d'origine** : avec `transport.reserve_origine` = 1 × la cible, seul le stock au-dessus de la cible est achetable ; un hub à sa cible (la mégalopole portuaire) ne sert jamais l'arrière-pays, qui se vide pendant que le prix y atteint le plafond (5 ×). Test sur 20 jours : 17,7 % des jours-marchés ordinaires aux bornes à 1,0, 0,5 % à 0,5 et 0,4 % à 0,2 ; le prix du carburant passe de 2,11 à 1,14 ×.
- Cause 2, les **seuils du reste du monde** (importation à 0,1 × la cible, exportation à 5 ×) sont à des couvertures où le prix a déjà atteint le plafond (couverture d'environ 0,65) ou le plancher (environ 3,3) : un producteur en surplus colle au plancher sans que personne n'achète. Après la reconstruction du fret (réserve 0,5), 5 à 11 % de marchés ordinaires restaient collés (surtout au plancher : pain, farine, acier…) ; avec des seuils exprimés en prix (3 × et 0,35 ×) : 0,1 à 0,2 %.

### H6 – Le déficit est signalé tant que l'entreprise fondée n'a pas atteint sa pleine capacité : **vrai, avec une cause plus profonde**

- Test (60 jours, population +22 %, transport par défaut) : sans aucune fondation, satisfaction 100 % et prix relatif moyen 0,98 ; avec les règles du prompt 8, 28 fondations (18 par la demande) pour un résultat identique. Les producteurs en place suffisent.
- Causes : le déficit « local » d'une ville qui ne produit pas un bien est toute sa demande (25 % de ce déficit n'a aucun rapport avec le besoin du monde) ; les nouvelles entreprises sont comptées en pleine capacité d'emblée mais les signaux de prix et d'importation persistent ; deux règles (remplacement et demande) sans comptabilité commune.
- Conséquence : règle unique fondée sur la tension du monde et la capacité décidée, montée en charge progressive (décision 029).

### H7 – Les faillites de producteurs sont un effet de chaîne : **vrai**

- Causes apparentes des faillites de producteurs en 45 jours (négociants sur l'ancienne politique) : flotte de 150 camions : 19 faillites (23,8 %) dont 16 pour intrants rares ; 300 camions : 9 (11,1 %) dont 8 intrants rares ; 600 camions : 9 (11,5 %) dont 5 intrants rares et 4 intrants chers. Les faillites suivent la qualité de la livraison des intrants, pas la rentabilité intrinsèque des usines.
- Avec le fret commun et le relais : 0 faillite de producteur en 40 jours sur 3 graines.

### H8 – Les marchandises bon marché sont affamées par un classement par valeur absolue : **vrai (défaut d'une première version de la reconstruction)**

- Une liste d'offres limitée à 600 offres triées par valeur du plein laissait 85 % des camions à l'arrêt : le sable à 5 × le prix de base n'était jamais servi alors que 437 camions étaient libres. Corrigé : liste complète, mémorisation par lieu et par mode.

### H9 – Les profits de début de partie provoquent un emballement de la flotte : **vrai**

- Le stock initial couvre 20 jours : les 20 premiers jours sont un transitoire (peu de livraisons nécessaires, puis forte demande). Une règle d'entrée rapide (10 % par jour, lissage de 7 jours) a fait passer la flotte de 563 à 1 966 camions en 43 jours (rentabilité médiane retombée à +2,8 %). Conséquence : croissance de 2 % par jour, lissage et maturité de 14 jours (décision 027).

## 3. Ce que le diagnostic ne tranche pas

- L'apport propre de la quantité optimale et de la tournée (pas d'essai A/B : budget).
- Les causes de l'importation de coton, de sable et de farine (de 11 à 25 % selon la graine) quand le reste du monde agit à 3 × : sites de ressources trop petits ou trop éloignés, à régler depuis l'admin (`production.marge_capacite`, sites).
- La dynamique de long terme de la flotte au-delà de 90 jours.
