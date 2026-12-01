# 022 – Politique des négociants (stabilisation)

> **Remplacée en partie par le prompt 9** (décisions 026 à 030) : voir `docs/analyse-ia-economique.md`.

**Problème.** Avec les négociants du prompt 7, 11 à 45 faillites sur 60 en 90 jours, flotte fondante, importations du reste du monde jusqu'à 5 %. Les petits négociants d'un seul véhicule étaient les plus exposés : un mauvais voyage engageait toute leur trésorerie.

**Diagnostic.** Le banc d'essai rapporte désormais les causes de faillite (compteurs `nego*` de l'état, schéma 8) : ventes à perte (nombre, pertes et gains cumulés), carburant, entretien, cargaisons perdues en faillite, décisions de véhicules à vide sans affaire (immobilisation), réévaluations à l'arrivée. Ils sont lus avant de choisir les corrections.

**Politique.**

- _Anticipation_ : `enRouteVers` compte tout ce qui va vers un marché (cargaisons en trajet, cargaisons chargées qui vont partir, achats programmés « acheter puis aller », expéditions de l'ancien répartiteur), pour les négociants comme pour les joueurs. Le déficit visé est diminué d'autant, et la recette attendue de la vente est calculée avec ce stock futur.
- _Marge attendue_ : recette = devis de la courbe d'impact (même fonction que les transactions) ; coûts = achat (devis), carburant, entretien et amortissement (`transport.negociants_amortissement_jour` × prix d'achat) sur l'aller-retour, immobilisation (`transport.valeur_temps`). Il n'achète que si le net dépasse `transport.marge_min` × coût.
- _Engagement_ : jamais plus de `transport.negociants_part_cargaison` de la trésorerie dans une cargaison.
- _Vente à l'arrivée_ : la liste d'ordres s'arrête à l'arrivée (acheter, aller) ; le négociant décide de la vente à sa prochaine phase avec les prix du moment (délai moyen d'une demi-période de décision). Si la vente locale est à perte (recette sous le coût d'achat), il cherche parmi les marchés en liaison directe dans `transport.negociants_rayon_reevaluation` celui dont la recette attendue, trajet déduit, dépasse la vente locale de plus de `transport.marge_min` ; sinon il vend sur place. Une seule règle, sans mémoire : le gain exigé empêche les allers-retours.
- _Fondations_ : en plus de la règle sur les déficits non servis, sous `transport.negociants_flotte_seuil` × flotte nominale de nouveaux négociants se fondent sans condition de déficit (remplacement des faillites), toujours bornés par la probabilité, le plafond journalier et le plafond de flotte.

**Critères du banc révisés** : voir la décision 023.
