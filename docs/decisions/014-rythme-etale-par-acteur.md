# 014 – Rythme d'une minute et décisions étalées par acteur

**Problème.** Un calcul économique global toutes les 30 minutes et une affectation globale des transporteurs toutes les 120 minutes font bouger le monde par à-coups synchronisés.

**Choix.** Le monde est recalculé à **chaque tick** (1 minute de jeu) : consommation, production, reste du monde et prix. Les décisions discrètes (investissement d'un producteur, décision d'un négociant, ancien répartiteur par bien) sont étalées : un acteur décide quand `(tick + décalage(id)) mod période = 0`. Le décalage est une fonction de hachage entière de l'identifiant (`packages/simulation/src/phases.ts`) : déterministe, sans aléa consommé, donc sans effet sur le tirage des chocs ni sur la reprise après crash.

**Périodes.** Variables en minutes par type d'acteur (`production.periode_decision`, `transport.periode_decision`, `transport.periode_dispatch` pour l'ancien répartiteur, par bien).

**Coût.** Mesuré sur 20 jours simulés au prompt 7 : environ 0,03 ms par tick pour le moteur seul (l'ancien calcul toutes les 30 minutes coûtait un peu plus d'une milliseconde, mais 30 fois moins souvent) ; négligeable pour un tick d'une minute.
