# 028 – Reste du monde ancré sur des prix

**Contexte.** Les seuils du reste du monde étaient des couvertures de stock (`economie.seuil_import` 0,1 × cible, `economie.seuil_export` 5 × cible), alors que la courbe de prix atteint son plafond dès une couverture d'environ 0,65 et son plancher vers 3,3 : un marché mince (ou un producteur en surplus) partait au plafond ou au plancher par construction, sans que le reste du monde intervienne. Mesure du laboratoire : avec les seuils d'origine, 24 % des jours-marchés ordinaires étaient au plafond ou au plancher (plancher des producteurs en surplus : farine, pain, acier…).

**Règle.** Deux variables de prix remplacent les deux seuils : `economie.prix_import` (3 × le prix de base) et `economie.prix_export` (0,35 ×). Elles sont converties en couvertures par l'inverse de la courbe (`couverturePourPrix`) : le reste du monde agit avant que le prix n'atteigne ses bornes (5 × et 0,2 ×), proportionnellement à l'écart au seuil. Il reste marginal : le banc mesure sa part (critère inférieur à 3 % de la consommation, carburant compris).

**Mesure.** Marchés ordinaires collés aux bornes : 5 à 11 % → 0,1 à 0,2 % ; marchés minces 0,1 à 0,4 % ; sites de ressources 0,3 à 1 %.
