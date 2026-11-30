# 011 – Graphiques maison et génération de la carte

**Graphiques.** Courbes en SVG écrites à la main (`packages/client/src/analyse/graphique.ts`, environ 150 lignes) : pas de bibliothèque. Les besoins (courbes superposées, repères, curseur tactile) sont simples, et une bibliothèque alourdirait le client et sa politique de sécurité (pas de style en ligne).

**Carte.** La géographie est calculée de façon déterministe depuis la graine et les positions des lieux (`packages/shared/src/carte-geo.ts`, constantes graphiques dans `carte-constantes.ts`) : terre = union de disques autour des lieux, le long des routes et en remplissage ; chaque disque est borné pour laisser un détroit entre les deux masses ; chaque port est au bout d'un étroit estuaire creusé jusqu'à la mer ouverte (il est donc sur la côte, et aucun autre lieu n'est touché) ; forêts et collines sont placées sur la terre. Rendu : disques superposés, sans masque ni image, donc fluide en zoom. Tests : déterminisme, tous les lieux sur la terre, ports au bord de l'eau (jeu de test et vrais mondes générés).

**Nom de l'application** : « Magnatte Terminal » ; le wiki devient « le manuel du terminal ». Les textes d'ambiance sont dans `packages/client/src/contenu/ambiance.json`, sans chiffre.
