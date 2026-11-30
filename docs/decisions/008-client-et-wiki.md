# 008 – Client du jeu et wiki

- **Pas de framework** : DOM et SVG écrits à la main (helpers `h` et `s`), un petit magasin d'état (`jeu/etat.ts`) alimenté par les messages du serveur. Les vues se redessinent à chaque message ; une saisie en cours (champ, liste) suspend le redessin pour ne rien effacer.
- **Politique de sécurité (CSP)** : `default-src 'self'` interdit l'attribut `style` : les largeurs dynamiques passent par le DOM (`element.style`), pas par des attributs.
- **Carte** : SVG, symboles de taille constante à l'écran quel que soit le zoom, déplacement et pincement par événements de pointeur, étiquettes des sites masquées en vue d'ensemble.
- **Wiki** : pages générées par du code partagé (`packages/shared/src/wiki`) à partir du registre, des fichiers de données et de la carte ; les textes de systèmes sont des gabarits JSON avec champs `{{variable}}` et liens `[[page|libellé]]`. Les valeurs sont relues à l'ouverture de chaque page (`GET /api/wiki`), donc toute modification faite dans l'admin s'affiche aussitôt. Aucun prix de marché dans le wiki.
- **Coût de transport affiché** : pour un joueur, le coût d'un trajet est la location du camion ; le comparateur la répartit sur la durée du trajet et sur ce que le camion peut porter. C'est une estimation, pas un débit.
