# 010 – Ce que les autres joueurs voient des véhicules

**Envoyé à tous** (message `vehicules`, seulement quand la liste change ; le client interpole avec les ticks) : identifiant du véhicule, société, propriétaire, **tronçon en cours** (lieu de départ et d'arrivée du tronçon, ticks de début et de fin).

**Jamais envoyé aux autres** : cargaison, ordres, destination finale, trajet complet, trésorerie, coût d'achat. Le tronçon suffit à dessiner la position et le sens. Un test vérifie la charge utile réellement reçue par un second joueur.

**Flux des transporteurs simulés** : résumé par liaison (nombre d'expéditions dans chaque sens), jamais le détail des expéditions. Le client en tire quelques points discrets, au plus trois par sens et par liaison. Un joueur ne peut agir que sur ses propres véhicules (contrôle serveur puis moteur).
