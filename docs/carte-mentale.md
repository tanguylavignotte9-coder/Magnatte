# Carte mentale du projet (référence de conception, version validée, décembre 2026)

Cette carte est la **source de vérité** de la refonte du prompt 14. Elle a été écrite par l'utilisateur, puis mise à jour avec lui après audit du dépôt : les points qui ne tenaient plus ont été retirés ou réécrits, les décisions de cadrage sont intégrées. En cas de conflit entre ce document et un ancien texte de `docs/design.md`, ce document gagne et `design.md` est mis à jour.

Principe général : **plus d'outils pour l'utilisateur, moins d'équilibrage laissé à Claude Code**. L'utilisateur règle les données et les variables depuis l'admin, avec un simulateur intégré.

## Décisions de cadrage (validées par l'utilisateur)

1. **Ordres** : un ordre de vente ou d'achat est un engagement avec cycle de vie (création, réponse, 50 % du prix payés et placés en séquestre sur un compte système, transport, livraison, 50 % restants et transport payés à la livraison, libération au vendeur). Un ordre peut expirer ou être annulé ; le séquestre est alors rendu.
2. **Prix du transport** : proposé par défaut (distance × coût de transport), modifiable par le créateur de l'ordre, payé par l'acheteur.
3. **Pas de marché instantané** : tout passe par des ordres ouverts consultables par ville et par ressource ; répondre à un ordre l'exécute. Seule exception : le plein de carburant automatique.
4. **Salariés** : une population active par ville (part des habitants) ; les entreprises embauchent jusqu'au maximum du bâtiment ; production proportionnelle au personnel ; chômage possible. Pas d'habitants individuels.
5. **Détaillants** : ce ne sont pas des entreprises. Mécanique discrète par ville qui achète aux entreprises et vend aux habitants (pas de gameplay joueur pour l'instant).
6. **PNJ initiaux** : tableau admin « PNJ initiaux par type d'entreprise et par ville ». Un PNJ possède une seule entreprise.
7. **Type d'entreprise** : porte les autorisations (types de bâtiments et de véhicules, avec maximum) ; les intelligences d'un PNJ s'activent selon ce que son type d'entreprise l'autorise à faire.
8. **Commerce extérieur** : minimal, aux ports et aéroports, par des ordres permanents d'un compte système (prix de base plus ou moins des frais).
9. **Croissance des villes** : retirée. Population fixe, réglée par l'admin.
10. **Données** : catalogue éditable depuis l'admin, stocké en base, jeu d'usine dans le dépôt, import et export JSON, historique et presets ; suppression interdite pour une entrée utilisée.
11. **Fonctions retirées** : croissance des villes, négociants arbitragistes, fondations automatiques d'entreprises, reste du monde gratuit, marché de ville anonyme. Les trois modes de transport (terre, air, eau) sont conservés.
12. **Livraison** : un seul prompt (prompt 14), découpé en étapes à barrières.

## Choix par défaut du prompt 14 (non encore validés explicitement, à corriger si besoin)

- Un bâtiment exécute une seule production active à la fois, choisie par son propriétaire.
- Un entrepôt est un type de bâtiment sans production.
- On répond à un ordre en entier (pas de réponse partielle).
- Un ordre de transport utilise un seul mode (pas de chaîne multimodale).
- Un PNJ en faillite est « relancé » (dettes transférées, trésorerie remise à un capital) au lieu d'être remplacé.
- Les coûts de production, de construction et récurrents sont versés aux ménages de la ville de rattachement.
- Un véhicule a un prix d'achat et un coût récurrent par jour.

---

# Carte

## Catalogue de données (admin)

- Créer et gérer une **ressource**
  - Classe : brute, intermédiaire, finie
  - Nom
  - Poids (kg) par unité
  - Volume (litres) par unité
  - Prix de base d'une unité
  - Échangeable avec l'extérieur (oui ou non)
- Créer et gérer un **type de bâtiment**
  - Nom
  - Productions (plusieurs possibles, une seule active à la fois)
    - Ressources d'entrée et nombre d'unités (aucune : matière première extraite)
    - Ressources de sortie et nombre d'unités
    - Durée d'un cycle en ticks
    - Coût par cycle
  - Stockage : ressources stockables (plusieurs possibles) et capacité en volume
  - Ressources humaines : nombre maximum de salariés, paye par jour et par salarié
  - Coûts : construction, récurrent par jour
- Créer et gérer un **type de moyen de transport**
  - Nom
  - Mode : terre, air, eau
  - Vitesse par unité de distance
  - Capacité en volume et capacité en poids
  - Ressource consommée (carburant), autonomie, consommation par unité de distance
  - Prix d'achat et coût récurrent par jour
- Créer et gérer un **type d'entreprise**
  - Nom, jouable ou PNJ
  - Autorisations de moyens de transport : types autorisés (plusieurs) et maximum pour chacun
  - Autorisations de bâtiments : types autorisés (plusieurs) et maximum pour chacun
- Configurer la **population**
  - Ressources consommées par un habitant (plusieurs) et quantité par jour
  - Part active de la population
  - Nombre d'habitants par ville
- Configurer les **détaillants** : ressources achetées et vendues (plusieurs), marge de détail, couverture de stock voulue
- Configurer les **PNJ**
  - Tableau des PNJ initiaux par type d'entreprise et par ville
  - Variables de l'intelligence « acheter et vendre une ressource pour gagner de l'argent »
  - Variables de l'intelligence « acheter et vendre un véhicule selon les besoins »
  - Variables de l'intelligence « répondre à un ordre de transport »

## Acteurs

- **Joueur réel** : crée, possède et gère plusieurs entreprises
  - Construire, posséder, vendre un bâtiment ; choisir la production active ; régler les salariés voulus
  - Acheter et vendre un moyen de transport
  - Créer un ordre de vente ou d'achat (une ou plusieurs lignes : ressource, quantité, prix)
  - Répondre à un ordre de vente ou d'achat
  - Répondre à un ordre de transport avec ses véhicules
- **PNJ** : possède une seule entreprise (propriétaire fictif)
  - Intelligence : acheter et vendre un véhicule selon les besoins
  - Intelligence : acheter et vendre une ressource pour gagner de l'argent
  - Intelligence : répondre à un ordre de transport

## Système

- **Entreprise**
  - Finance : trésorerie, valeur nette (trésorerie + bâtiments et véhicules à la valeur de revente + ressources au prix de référence), historique des paiements (salaires, bâtiments, moyens de transport, ressources)
  - Salariés : affectation aux bâtiments
  - Propriété
    - Bâtiments possédés
    - Moyens de transport possédés, avec carburant et plein automatique au meilleur prix de la ville
    - Ressources possédées, avec traçabilité du coût : prix d'achat brut, transport, production ; prix de vente conseillé = somme + 20 % (variable)
  - Ordres
    - Ordre de vente ou d'achat : réponse, 50 % payés et placés en séquestre, ordre de transport créé, ressources en attente chez le vendeur, ordre de transport accepté par un véhicule, récupération chez le vendeur, livraison chez l'acheteur, 50 % restants et transport payés, séquestre libéré au vendeur
    - Ordre de transport accepté
  - Type d'entreprise
- **Temporalité** : temps réel sur l'heure de Paris, un tick par minute
- **Détaillants** (mécanique discrète par ville) : achètent aux entreprises, gardent un stock, vendent aux habitants
- **Habitants** (population par ville, sans individus) : le salaire versé par les entreprises alimente le compte ménages de la ville, qui sert à acheter chez les détaillants
- **Commerce extérieur** : ordres permanents aux ports et aéroports pour les ressources échangeables
- **Argent** : conservé, tout mouvement est un transfert entre deux comptes (entreprises, ménages des villes, comptes système)

## Interface

- Interface admin : éditeurs du catalogue, variables, presets, comptes, état du serveur, bilan théorique, simulateur intégré, réinitialisation du monde
- Interface de jeu : affichage « diégétique », impression d'une application d'entrepreneur et de CRM
  - Accueil – Tableau de bord
  - Carte : carte 2D du monde ; clic sur une ville : détail de la ville, habitants, chômage, entreprises, détaillants, ordres ouverts
  - Analyse : résumé, annuaire des prix et indices
  - Entreprise : finance, salariés, bâtiments, véhicules, ressources, ordres
  - Wiki du jeu
  - Debug (admin seul)
  - Plus : paramètres et compte (entrée dans le mode admin pour l'admin seul), déconnexion
