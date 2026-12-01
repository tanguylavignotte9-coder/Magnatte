# 024 – Population dynamique des villes

**Problème.** Le monde est figé (pas de nouvelle ville, aucune ville qui disparaît) mais sa population l'était aussi : demande, prix et production ne bougeaient jamais avec le temps.

**Choix.**

- La population (en milliers) devient un état du snapshot : `Etat.populations`, indexé par lieu (habitants, initiale, satisfaction lissée, dernier taux). Schéma 9 ; la migration 8 → 9 calcule les populations initiales avec les valeurs par défaut du registre au moment de la migration (la migration est une fonction pure du JSON, sans accès aux variables ; un monde déjà en cours part donc des populations par défaut). Toute lecture de la population (consommation des ménages, flux de référence des marchés, dimensionnement des fondations, API, wiki, admin) lit l'état ; seule la génération du monde lit la valeur de départ (`populationInitiale`).
- Règle quotidienne par ville, à sa phase (décalage par identifiant) : satisfaction = couverture de la veille de chaque bien du panier (obtenu rapporté à la demande de référence **au prix de base**, donc sensible aux prix élevés autant qu'aux ruptures), pondérée par prix de base × panier, lissée en moyenne glissante sur `population.lissage_jours`. Taux journalier = fonction bornée, en tangente hyperbolique, de l'écart au seuil neutre `population.seuil_satisfaction` : au plus `taux_croissance_max` au-dessus, au plus `taux_declin_max` en dessous (déclin plus faible que la croissance). Amortissement logistique quadratique près du plafond (croissance) et du plancher (déclin), bornes dures en multiples de la population initiale par type de ville.
- Défauts lents : 0,1 %/jour au mieux (environ +44 % sur un an), déclin 0,03 %/jour au pire.
- Frein naturel : aucune règle supplémentaire. Si l'offre ne suit pas (capacités plafonnées, sites de ressources en nombre fixe), les prix montent, la couverture baisse, la satisfaction passe sous le seuil et la croissance s'arrête d'elle-même ; un test déterministe le démontre (capacités maximales bloquées).
- Coupe-circuit : `population.croissance_active`. À 0, populations figées et aucune fondation par la demande (monde identique au monde d'avant, test à l'appui).
- Historique : un échantillon par jour et par ville (`hist_population`), purgé comme le reste ; API `/api/stats/populations` et population dans `/api/stats/ville`.
