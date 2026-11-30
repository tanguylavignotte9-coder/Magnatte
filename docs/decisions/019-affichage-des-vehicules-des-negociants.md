# 019 – Affichage des véhicules des négociants sur la carte

**Problème.** Les négociants possèdent environ 630 vrais véhicules. Envoyer individuellement chacun d'eux à chaque client à chaque changement de tronçon coûterait environ 4 Ko par client et par tick, en plus du reste.

**Mesure** (`npm run charge -- --negociants`, 20 clients, 600 ticks, négociants actifs) : messages `vehicules` environ 0,5 Ko par client et par tick avec l'échantillon retenu (plus gros message 6 Ko) ; marchés environ 2,7 Ko avec une diffusion toutes les 5 minutes ; états joueurs environ 0,6 Ko ; total environ 4 Ko par client et par tick, de l'ordre de quelques Ko. Sans échantillon, le message `vehicules` aurait été environ 8 fois plus lourd.

**Choix.** Le serveur n'envoie que **un échantillon stable** des véhicules des négociants en mouvement : ceux dont l'identifiant est multiple de `ceil(véhicules de négociants / systeme.negociants_affiches)` (80 par défaut). Il est stable (les mêmes véhicules d'un tick à l'autre), spread uniformément sur toute la flotte, indépendant de la vue du client (le serveur ne la connaît pas) et sans état supplémentaire. Les véhicules des joueurs, eux, sont toujours tous envoyés. Le client dessine ceux des négociants en petits points discrets sur la couche « flux des transporteurs » ; le nom de la société et du propriétaire fictif s'affichent au toucher.

**Diffusion des marchés.** Les prix sont recalculés à chaque minute, mais la liste de tous les marchés (environ 14 Ko) n'est envoyée que toutes les `systeme.diffusion_marches` minutes (5 par défaut) ; une transaction envoie aussitôt le marché de sa ville à tous. Envoyer toutes les minutes aurait coûté environ 14 Ko par client et par tick.

**Limites.** La carte montre un échantillon du trafic des négociants, pas son exhaustivité ; l'admin peut relever la variable (jusqu'à 2 000) pour tout afficher au prix de la charge réseau.
