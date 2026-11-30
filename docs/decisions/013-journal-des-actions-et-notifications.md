# 013 – Journal des actions, notifications, limite par adresse

- **Journal rejoué** plutôt que snapshots plus fréquents : le moteur est déterministe, rejouer ticks et commandes depuis le dernier snapshot redonne l'état exact. Le journal est écrit avant l'accusé de réception.
- **Première société via une commande** (`offrir_societe`) pour qu'elle soit rejouée comme le reste ; le client ne peut pas l'envoyer.
- **Événements dans l'état**, lus par le serveur par identifiant : le moteur reste pur, les notifications vivent en base.
- **Adresse client** : `CF-Connecting-IP` n'est crue que depuis la boucle locale (le tunnel se connecte en local).
- **Push navigateur reporté** : pas de dépendance lourde.
