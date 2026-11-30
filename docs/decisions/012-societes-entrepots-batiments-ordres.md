# 012 – Sociétés, entrepôts, bâtiments, ordres (prompt 6)

- **Stocks génériques** : véhicule, entrepôt, entrée et sortie d'un bâtiment partagent une même abstraction (`Contenant`) ; achat, vente et transfert sont écrits une seule fois.
- **Coût suivi avec la marchandise** : sert aux messages de profit, sans effet sur les règles.
- **Dettes** : loyers, salaires et frais sont toujours prélevés, la trésorerie peut être négative ; la faillite (durée en variable) est le seul mécanisme de sanction, pour qu'un joueur ne soit jamais exclu.
- **Pas de trajet multimodal pour les joueurs** : un cargo ou un avion ne circule que sur les liaisons directes de son mode ; le transbordement passe par un entrepôt, ce qui rend les entrepôts utiles.
- **Événements** : l'état garde une courte liste d'événements (notifications) que le serveur lit ; l'état reste du JSON pur.
- **Magasin reporté** : aucune règle distincte de la vente directe au marché.
