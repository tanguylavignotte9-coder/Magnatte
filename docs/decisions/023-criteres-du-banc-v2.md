# 023 – Révision des critères du banc d'essai (prompt 8)

> **Remplacée en partie par le prompt 9** (décisions 026 à 030) : voir `docs/analyse-ia-economique.md`.

Le monde a changé de nature (courbe de prix à deux pentes, flux plancher plus haut, négociants), les critères suivants sont révisés sans être affaiblis :

- **Écart d'arbitrage** (`arbitrageP95Max`, 300 %) : mesuré sur les paires dont les **deux marchés sont épais** (flux de référence au-dessus du flux plancher, seuil `SeuilsMesure.epaisseurMarche` × `economie.stock_cible_min`). Les paires dont au moins un marché est mince sont rapportées à part, avec leur propre borne large (`arbitrageMincesP95Max`, 1 000 %), qui exclut seulement les écarts permanents jusqu'aux bornes de prix (+2 400 %). Raison : environ 80 % des marchés sont minces par construction (aucune activité propre) et l'écart maximal du monde entier était dicté par eux.
- **Impact d'un camion plein** : médiane de l'impact parmi les marchés actifs, et non l'impact du marché médian selon le stock cible (décision 021).
- **Flotte des négociants** : la flotte totale reste à au moins 80 % de la flotte nominale (au lieu de ±30 % par mode : les fondations ne créent que des camions).
- **Nouveaux critères** : faillites de négociants sous 30 % des négociants ayant existé ; rentabilité médiane des négociants positive.
