# 015 – Prix directs, référence structurelle et échelle des stocks

**Prix directs.** Voir `007`. Le stock joue le rôle de tampon ; le banc d'essai mesure l'oscillation horaire des prix (taux d'inversions de sens × amplitude moyenne, par marché ; critère large sur le 95e centile) et un lissage très court ne reviendra, en variable et en minutes, que si cette métrique l'exige.

**Référence structurelle.** Le flux de référence d'un marché n'est plus une moyenne mobile de la demande observée : c'est habitants × panier, plus la demande d'intrants des sites présents (capacité installée × recette) ; côté offre, la capacité installée des sites présents. `recalculerReferences` le recalcule à chaque tick : il réagit immédiatement à l'installation, au changement de capacité ou à la disparition d'un site (y compris un bâtiment de joueur).

**Échelle des stocks.** Seule la couverture cible en jours (`economie.jours_couverture`) change : 6 → 40 jours (maximum autorisé relevé à 600). Flux, flottes et capacités des véhicules sont inchangés. Le facteur n'est pas ×10 mais ×6,7 : il est déduit du critère « un camion plein déplace le prix d'un marché moyen de 1 à 3 % », vérifié par un test unitaire déterministe (`rythme.test.ts`) sur le marché médian (selon le stock cible) parmi les marchés actifs (flux au-dessus du plancher `economie.stock_cible_min`). Les marchés sans flux propre restent à leur plancher : ils sont volontairement minces et un camion y déplace davantage le prix.

**Compensation.** La sensibilité du prix au stock passe de 0,5 à 6 (maximum relevé à 10), pour que la volatilité quotidienne reste dans la fourchette large de 1 à 6 %. Le débit d'importation du reste du monde (en part du stock cible par jour) passe de 1 à 0,15 pour garder le même débit absolu.

**Conséquence assumée.** Les marchés encaissent mieux les à-coups mais rattrapent plus lentement les déséquilibres de flux. Migration 4 → 5 : les stocks sont multipliés par 40/6 (la quantité ajoutée est portée au bilan initial pour conserver l'invariant de conservation).
