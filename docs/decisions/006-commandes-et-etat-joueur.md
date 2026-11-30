# 006 – État joueur et commandes datées

**Contexte.** Les joueurs agissent sur le monde (louer, acheter, vendre, déplacer) alors que le moteur doit rester pur et déterministe, et que les ticks ne tombent qu'une fois par minute.

**Décision.**

- L'état joueur (sociétés, véhicules, historique) vit dans le snapshot du monde (schéma 2, migration 1 → 2) : tout est du JSON, rien de caché.
- Une action est une `Commande` datée (tick courant, compte, drapeau admin, action) que le moteur applique par `appliquerCommande`, fonction déterministe de (état, paramètres, commande) qui revalide tout et rend un résultat explicite.
- Le serveur applique la commande tout de suite, entre deux ticks, c'est-à-dire « au début du tick suivant » du point de vue du moteur, plutôt que de la mettre en file jusqu'au prochain tick : l'attente (jusqu'à une minute) rendrait l'achat et la vente inutilisables, et le résultat se rejouerait à l'identique. Une commande dont le tick n'est pas le tick courant est refusée.
- Une erreur imprévue en appliquant une commande annule la commande (copie de l'état avant) sans arrêter le serveur.
- Un véhicule de joueur voyage dans une expédition existante (même table d'itinéraires, même capacité des liaisons) marquée par son véhicule : la cargaison est déjà à bord, donc le marché d'origine n'est pas touché et l'arrivée met à jour le véhicule.
- Les marchandises achetées sont comptées dans les véhicules par l'invariant de conservation des quantités.

**Conséquences.** Les actions faites depuis le dernier snapshot sont perdues en cas de crash (le journal des actions du prompt 6 y remédiera) ; un arrêt normal écrit un snapshot. Le serveur recrée la société d'un compte qui n'en a pas.
