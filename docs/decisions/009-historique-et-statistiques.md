# 009 – Historique, échantillonnage et rétention

**Choix.** L'historique vit dans des tables SQLite alimentées par le serveur à partir d'une lecture seule de l'état du monde (`packages/server/src/historique.ts`). Le moteur reste pur ; il ne gagne que des compteurs cumulés par marché (production, consommation, intrants, imports, exports ; schéma de snapshot 3, migration 2 → 3).

**Échantillonnage.** Toutes les `systeme.historique_periode` minutes de jeu (60), chaque couple (lieu, bien) enregistre prix, stock et les cumuls. Les débits se déduisent par différence à la lecture : l'agrégation journalière consiste à ne garder que le dernier point de chaque jour, au-delà de `systeme.historique_seuil_jours` (7). Au-delà de `systeme.historique_retention_jours` (400), tout est supprimé.

**Taille.** Environ 810 marchés (27 lieux × 30 biens) : 810 × 24 points par jour sur 7 jours = 136 000 lignes, puis 810 lignes par jour pendant la rétention (≈ 320 000 lignes pour 400 jours). À une centaine d'octets par ligne avec son index, la base reste sous 50 Mo sur un an de jeu. Les flux sont agrégés par jour, couple de villes et liaison : quelques centaines de lignes par jour au plus.

**Reprise et nouvelle partie.** Les points enregistrés après le tick du snapshot repris sont supprimés puis recalculés (clé primaire : aucun doublon, aucun trou). Les flux du jour courant peuvent, après un crash, compter deux fois quelques expéditions. « Nouvelle partie » vide l'historique. La base entière, historique compris, est dans les copies de sauvegarde.

**Flux.** Seuls les transporteurs simulés sont agrégés pour tous. Les flux d'un joueur sont gardés à part et ne sont servis qu'à lui.

**API** : lecture seule, session valide, paramètres validés (bien connu, au plus 8 lieux ou « tous », période 24h/7j/30j/tout), débit limité (`systeme.stats_max` par `systeme.stats_fenetre`), séries décimées à 300 points, indices à 90 points.
