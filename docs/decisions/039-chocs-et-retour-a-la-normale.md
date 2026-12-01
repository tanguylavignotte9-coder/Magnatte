# 039 – Chocs de validation et délai de retour à la normale (prompt 12, étape E)

**Outil.** `npm run chocs -- --graine 1 --choc production|argent [--bien …] [--jours 20]` : depuis un point chaud, applique un choc puis mesure chaque jour de jeu : marchés de ville en famine (satisfaction de la veille sous 50 %), part des marchés collés aux bornes de prix (jour anormal à 5 % et plus), importations du reste du monde (jour anormal à 3 % et plus de la consommation du jour). Un jour est « normal » quand les trois mesures sont dans leurs limites ; le retour à la normale est le dernier jour anormal.

**Chocs (graine 1, 20 jours de jeu depuis le point chaud du jour 60).**

| Choc                                                                                                                    | Mesure                                                                                                                                       | Retour à la normale             |
| ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Arrêt de la production de carburant sur les deux masses pendant 10 jours                                                | 0 famine, 0,0 % des marchés aux bornes, importations au plus 0,08 % ; les stocks (20 jours de couverture) absorbent un arrêt de 10 jours     | **0 jour** (aucun jour anormal) |
| 50 M€ au compte admin, jusqu'à 10 entrepôts par ville, achat de tout le pain disponible dans les villes (39 500 unités) | jour 1 : importations 9,5 % (le reste du monde rachète la pénurie) et 0,2 % des marchés aux bornes ; jour 2 : 2,1 % ; ensuite moins de 0,3 % | **1 jour**                      |

**N fixé : 3 jours de jeu** (trois fois le retour mesuré le plus long, arrondi au jour). Ce n'est pas un seuil affaibli pour passer : les deux chocs sont sous 2 jours, et N sert de borne au prochain contrôle. **Limite assumée** : un arrêt de 10 jours ne perturbe presque pas des marchés qui ont 20 jours de couverture ; un choc plus long (25 jours) ou plus profond (ruine de plusieurs producteurs) n'a pas été testé faute de budget.
