# 020 – Navigation et application « Entreprises »

**Problème.** Société, entrepôts et production étaient cachés dans le menu « Plus » ; l'annuaire a besoin d'une vraie place.

**Choix.** Six onglets : Accueil, Carte, Analyses, Flotte, Entreprises, Plus (barre du bas sur mobile, barre latérale sur PC). L'application « Entreprises » a quatre vues : Mes sociétés, Entrepôts, Production, Annuaire (onglets en haut sur mobile, barre latérale interne sur PC, vues en colonnes). « Plus » regroupe manuel, classement, messages et alertes, visite guidée, paramètres et compte, déconnexion. Les anciens liens `#/societe` et `#/actifs` renvoient aux vues correspondantes.

**Liens.** La fiche d'une ville liste les entreprises présentes avec un lien vers leur fiche d'annuaire ; la fiche d'une entreprise renvoie vers ses sites sur la carte (sélection du lieu). L'annuaire se recharge lui-même : un message du serveur ne le redessine pas (le filtre en cours n'est pas perdu).

**Vérifié** en 1280 × 720 et en 390 px, sans erreur de console ni défilement horizontal.
