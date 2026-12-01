# 017 – Négociants-transporteurs

> **Remplacée en partie par le prompt 9** (décisions 026 à 030) : voir `docs/analyse-ia-economique.md`.

**Problème.** L'ancien répartiteur central créait des expéditions sans véhicule : il ne subissait ni carburant, ni files de chargement, ni trésorerie, et ne laissait pas de trace visible.

**Choix.** Des entreprises simulées de secteur « transport » possèdent de vrais véhicules (achetés par la commande `acheter_vehicule`, donc au même prix et avec le même entretien) et agissent par les **mêmes commandes** que les joueurs (`definir_ordres`, `lancer_ordres`, `deplacer`), via `appliquerCommande` avec le compte 0. Les ordres (acheter, aller, vendre) passent par le moteur commun : carburant acheté au marché de départ, files de chargement des ports et aéroports, capacités des liaisons.

**Flotte.** La flotte nominale (`transport.flotte_*`) est répartie entre `transport.negociants_nombre` négociants selon une loi de rang exponentielle (`transport.negociants_asymetrie`) : de un seul véhicule à plusieurs dizaines ; les cargos et les avions vont aux plus gros. Pas de convoi.

**Décision.** À sa phase (`transport.periode_decision`), un négociant évalue pour chaque véhicule libre toutes les affaires depuis le lieu du véhicule (sinon le lieu voisin le plus prometteur) : devis exact de la courbe d'impact à l'achat et à la vente, coût du carburant, entretien, valeur du temps, marge minimale `transport.marge_min` ; marchés en déficit uniquement, en comptant toutes les marchandises déjà en route vers eux ; stock d'origine au-dessus de la réserve ; quantité limitée par la trésorerie et par le carburant disponible sur place.

**Vie et mort.** Prélèvement du propriétaire au-delà d'une réserve par véhicule ; faillite si la trésorerie reste négative `transport.negociants_faillite_jours` (véhicules retirés, cargaison perdue, comptée comme export vers le reste du monde) ; fondation de petits négociants quand des marchés sont en déficit et que la flotte est sous son plafond.

**Bascule.** L'ancien répartiteur reste dans le code, désactivé quand `transport.negociants_actifs` vaut 1 (redémarrage requis : effet à la nouvelle partie). Le défaut est celui retenu par la session d'équilibrage du prompt 7 (voir `docs/equilibrage-notes.md`) ; tant que les négociants ne respectent pas tous les critères, l'ancien système reste le défaut. Le code de l'ancien répartiteur ne sera supprimé que quand les négociants seront validés.
