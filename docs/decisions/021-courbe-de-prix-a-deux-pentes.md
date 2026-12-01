# 021 – Courbe de prix à deux pentes et stock plancher des marchés minces

**Problème.** Avec prix = base × (stock/cible)^(−6), environ 80 % des marchés (ceux qui n'ont que le flux plancher) allaient au plafond ou au plancher à la moindre variation du stock : un camion plein déplaçait un marché mince de 15 à 75 %, les écarts d'arbitrage n'étaient jamais bornés et 4 à 5 % des prix collaient aux bornes. L'exposant de 6 compensait maladroitement l'échelle des stocks (décision 015).

**Choix.**

1. Courbe monotone, continue, définie par trois variables : `economie.sensibilite_prix` (pente près de la cible, 3), `economie.sensibilite_loin` (pente au-delà de la zone douce, 5) et `economie.zone_douce` (1,3 : zone entre 1/1,3 et 1,3 fois la cible). Dans l'espace logarithmique, c'est une ligne brisée à deux pentes ; elle reste bornée par `economie.prix_min` / `prix_max`. L'inverse est exact (`couverturePourPrix`). Le client prévisualise avec la même fonction (le serveur envoie `courbePrix`).
2. Flux plancher des marchés minces `economie.stock_cible_min` : 20 → 50 unités par jour (un camion plein pèse 2,5 fois moins dans un marché mince).
3. Couverture cible 40 → 20 jours : avec une pente moitié moindre, il faut la moitié de la cible pour garder l'impact d'un camion plein entre 1 et 3 %. Le débit d'importation `economie.debit_import` passe de 0,15 à 0,3 (même débit absolu).

**Impact d'un camion plein.** Il est désormais mesuré comme la médiane de l'impact parmi les marchés actifs (flux de référence au-dessus du plancher) et non plus l'impact du marché médian selon le stock cible : cette médiane varie peu d'une graine à l'autre (test sur trois graines, de 1,3 à 1,6 %).

**Conséquence assumée.** La pente de 3 laisse les écarts de prix plus modestes autour de la cible : les marchés minces ne servent plus de loterie, mais le surplus ou la pénurie doivent être plus profonds pour que le prix atteigne les bornes. Les presets « Économie calme » et « Économie tendue » passent à 2 et 5.
