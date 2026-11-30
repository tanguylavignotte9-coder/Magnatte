# 007 – Impact d'une transaction sur le prix

**Problème.** Si le prix ne bouge qu'au recalcul économique (toutes les 30 minutes), un joueur pourrait acheter une quantité illimitée au même prix.

**Choix.** Le prix suit la courbe de la formation des prix, ancrée sur le prix courant : prix après = prix × cible(stock après) / cible(stock avant), avec cible(stock) = prix de base × (stock / stock cible)^(−sensibilité), borné. La transaction est payée au prix moyen entre le prix avant et le prix après (méthode des trapèzes).

**Pourquoi.**

- Cohérent avec la formation des prix existante : même courbe, mêmes bornes, mêmes variables, aucune variable nouvelle.
- Symétrique : acheter puis vendre la même quantité au même endroit se fait au même prix moyen et ramène le prix au point de départ (aucune pompe à profit sur un seul marché).
- Simple et partagée : la formule vit dans `packages/shared/src/marche.ts` ; le client l'utilise pour prévisualiser, le moteur seul décide.
- Une transaction ne touche pas aux moyennes lissées de demande et d'offre : le monde réagit par le stock et le prix, comme pour tout apport de marchandise.

**Limites.** Le prix est ancré sur le prix courant, pas sur le prix cible : après une transaction, le prix retourne vers la cible à la vitesse habituelle (`economie.vitesse_prix`). Les gros volumes sur un petit marché font monter ou baisser le prix jusqu'aux bornes.
