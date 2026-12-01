# Audit du modèle économique (décembre 2026)

Audit de bout en bout du moteur après les prompts 7 à 12, à la demande de l'utilisateur, qui a constaté que la production des entreprises simulées va directement au stock commun de la ville. Fait par lecture du code (`packages/simulation/src` : `economie.ts`, `stocks.ts`, `entreprises.ts`, `societes.ts`, `marche.ts`, `invariants.ts`) et de `docs/design.md`.

## Constat confirmé

Le moteur est organisé autour d'un **marché de ville anonyme** : un stock et un prix par couple (lieu, bien). Tout passe par lui.

- **Production** (`economie.ts`, `production`) : le site d'un producteur ajoute sa production directement au stock du marché de sa ville (`sortie.stock += produit`). Il n'a ni stock propre, ni entrepôt, ni prix de vente, ni client. Son « revenu » est calculé (`produit × prix du marché`) et crédité en fin de journée : personne ne le paie.
- **Intrants** : pris dans le même stock de ville (`m.stock -= pris`), coût débité sans vendeur. Il n'existe aucun fournisseur.
- **Ménages** (`consommation`) : consomment le stock de la ville sans payer et sans revenu. Les salaires sont « abstraits » : un coût sans bénéficiaire.
- **Transport et joueurs** (`stocks.ts`, `acheterVers`, `vendreDepuis`) : achètent et vendent contre le stock de la ville. L'argent de l'acheteur disparaît, celui du vendeur est créé.
- **Reste du monde** (`marches`) : importe et exporte sans contrepartie financière.
- **Prix** : fonction directe du stock local (`prixCible`), pas le résultat de décisions de vendeurs.
- **Argent** : non conservé (créé aux ventes et aux revenus de production, détruit aux achats, aux intrants et aux salaires). `invariants.ts` ne le vérifie pas.
- **Documentation en désaccord avec le code** : `design.md` dit que les producteurs simulés suivent « le modèle des bâtiments des joueurs », qui ont des stocks d'entrée et de sortie bornés. Le code des producteurs simulés les contourne.

## Ce qui est bon (à conserver)

- Moteur pur et déterministe, générateur seedé, snapshot JSON versionné avec migrations, registre de variables, presets, page admin.
- Instruments : banc d'essai, laboratoire, arrêt anticipé, menu Debug et trace sans effet sur la simulation.
- Véhicules individuels avec les mêmes commandes pour joueurs et négociants ; carte, masses terrestres, routes, carburant acheté au marché.
- Modèle d'entreprise unifié (`Societe` pour joueurs et simulées), personnes fictives, annuaire, comptabilité par société (`enregistrer`).
- Génération du monde garantissant les sources de chaque bien par masse terrestre (décisions 034 à 039).

## Ce qui ne va pas (cause racine des difficultés d'équilibrage)

1. **Contrepartie anonyme universelle** : pas d'échange entre entreprises, pas de chaîne d'approvisionnement réelle.
2. **Producteurs sans stock, sans prix, sans client** : aucune décision commerciale possible.
3. **Circuit monétaire ouvert** : ni conservation, ni revenu des ménages, ni salaires reversés.
4. **Prix administrés** : courbe à deux pentes, sensibilité, seuils du reste du monde, cadence à la marge : autant de rustines autour de la même cause (les prix ne sont pas formés par des acteurs).
5. **Reste du monde magique** : correcteur gratuit qui masque les défauts.

Les prompts 9 à 12 ont réglé des conséquences de ces défauts (faillites de producteurs, importations, flotte). Continuer l'équilibrage sur ce modèle est un mauvais investissement.
