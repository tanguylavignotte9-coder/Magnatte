# 007 – Impact d'une transaction sur le prix (mise à jour : prix directs)

**Problème.** Un joueur ne doit pas pouvoir acheter une quantité illimitée au même prix.

**Choix (prompt 7).** Le prix local est une fonction directe du stock : prix = prix de base × (stock / stock cible)^(−sensibilité), borné par le plancher et le plafond. Plus de lissage dans le temps. Une transaction ne modifie que le stock (et l'argent) ; le prix suit la même courbe aussitôt. Elle est payée au **prix moyen le long de la courbe** : (prix(stock avant) + prix(stock après)) / 2, méthode des trapèzes.

**Ce qui est simplifié par rapport à la première version.** Le prix n'est plus « ancré sur le prix courant » avec un rapport cible(après) / cible(avant) : il n'existe plus de prix courant distinct du prix de la courbe, donc plus d'ancrage ni de retour progressif vers une cible (`economie.vitesse_prix` disparaît).

**Pourquoi.**

- Symétrique : acheter puis vendre la même quantité au même endroit se fait au même prix moyen et ramène le prix au point de départ (aucune pompe à profit sur un seul marché).
- Simple et partagée : la formule vit dans `packages/shared/src/marche.ts` ; le client prévisualise, le moteur seul décide.
- Cohérente avec le reste du monde : arrivages, production, consommation et transactions déplacent tous le stock, et c'est le stock qui amortit.

**Limites.** Les gros volumes sur un petit marché font monter ou baisser le prix jusqu'aux bornes ; la méthode des trapèzes sous-estime légèrement le coût d'un très gros achat (courbe convexe). Voir `docs/decisions/015`.
