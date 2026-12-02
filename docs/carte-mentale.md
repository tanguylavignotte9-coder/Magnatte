# Carte mentale du projet (référence de conception, décembre 2026)

Cette carte est la **source de vérité** de la refonte du prompt 14. Elle a été écrite par l'utilisateur ; les décisions de cadrage prises ensuite avec lui figurent ci-dessous. En cas de conflit entre ce document et un ancien texte de `docs/design.md`, ce document gagne et `design.md` est mis à jour.

## Décisions de cadrage (validées par l'utilisateur)

1. **Ordres** : un ordre de vente ou d'achat est un engagement avec cycle de vie (création, validation, 50 % payés à la validation et placés en séquestre sur un compte système, transport, livraison, 50 % restants à la livraison puis libération au vendeur). Un ordre peut expirer ou être annulé ; le séquestre est alors rendu.
2. **Prix du transport** : proposé par défaut (distance × coût de transport), modifiable par le créateur de l'ordre, payé par l'acheteur.
3. **Pas de marché instantané** : tout se fait par ordres ouverts consultables par ville et par ressource ; répondre à un ordre l'exécute. Plus de marché de ville anonyme.
4. **Salariés** : une population active par ville (part des habitants), embauche par les entreprises jusqu'au maximum du bâtiment, production proportionnelle au personnel, chômage possible. Pas d'habitants individuels.
5. **Détaillants** : ce ne sont pas des entreprises. C'est une mécanique discrète par ville qui achète aux entreprises et vend aux habitants (pas de gameplay joueur pour l'instant).
6. **PNJ initiaux** : tableau admin « PNJ initiaux par type d'entreprise et par ville ».
7. **Type d'entreprise** : porte les autorisations (types de bâtiments et de véhicules, avec maximum) ; les intelligences des PNJ s'activent selon ce que l'entreprise a le droit de faire.
8. **Commerce extérieur** : minimal, aux ports et aéroports, par des ordres permanents d'un compte système (prix mondial plus ou moins des frais).
9. **Croissance des villes** : retirée. Population fixe, réglée par l'admin.
10. **Données** : catalogue éditable depuis l'admin, stocké en base, jeu d'usine dans le dépôt, import et export JSON, historique et presets ; suppression interdite pour une entrée utilisée.
11. **Features revues à la baisse** : croissance des villes, négociants arbitragistes, fondations automatiques d'entreprises, reste du monde gratuit. Les trois modes de transport (terre, air, eau) sont conservés.
12. **Livraison** : un seul prompt (prompt 14), découpé en étapes à barrières.

Principe général : **plus d'outils pour l'utilisateur, moins d'équilibrage laissé à Claude Code**. L'utilisateur règle les données et les variables depuis l'admin.

---

# MD$EB

- Crée et gerer une ressource
	- Attribuer une classe de ressource
		- Brute
		- Intermédiaire
		- Fini
	- Définir un nom de ressource
	- Définir un Poids (kg) par unité
	- Définir un prix de base d'une unité
	- Définir un volume (litre) d'une unité
- Admin : Crée et gerer un type batiment
	- Définir un nom pour ce type de batiment
	- Définir une production pour ce type de batiment
		- Définir une production pour une unité (plusieurs possible)
			- Définir une Ressource d'entrée necessaire (plusieurs possibles)
				- Aucune : matiere première extraite
				- Définir nombre d'unités de ressource necessaire
			- Définir une Ressource de sortie produite (plusieur possibles)
				- Définir nombre d'unité de ressource produite
			- Définir une vitesse de production par unité en tick
			- Définir un coût par unité
	- Définir une capacité de stockage pour ce type de batiment
		- Définir une ressource stockable (plusieur possible)
		- Définir une capacité de volume
	- Définir un besoin de ressource humaine pour ce type de batiment
		- Définir le nombre de salarié maximum
			- Définir la paye par jour pour un salarié
	- Couts de batiment
		- Définir un cout de construction
		- Définir un cout récurent par jour
- Admin : Crée et gerer un moyen de transport
	- Définir un nom de moyen de transport
	- Attribuer un mode de transport
		- Terre
		- Air
		- Eau
	- Définir une vitesse par unité de distance
	- Définir une capactité de volume
	- Définir une capacité de poids
	- Définir un type de ressource consommé (carburant)
	- Définir une autonomie de carburant (quantité)
	- Définir une consommation de carburant par unité de distance
- Acteur du jeu
	- Type
		- Joueur réel
			- Capactité
				- Créer et posseder et gérer une entreprise (plusieurs possible)
					- Construire, acheter et possédé et vendre un batiment
					- Acheter et vendre un moyen de transport
					- Acheter et vendre une ressources
						- Répondre à un ordre de vente
						- Répondre à un ordre d'achat
						- Crée un Ordre de vente
							- Définir une ressource (plusieur possible)
								- Définir une quantité
									- Définir un prix
						- Crée un Ordre d'achat
							- Définir une ressource (plusieur possible)
								- Définir une quantité
									- Définir un prix
					- Répondre à un ordre de transport
		- PNJ
			- Capactité
				- Posseder une entreprise (une seul)
					- Posséder un batiment
					- Intelligence : Acheter et vendre un véhicule selon les besoins
					- Intelligence : Acheter et vendre une ressource pour gagner des l'argent
					- Intelligence : répondre à un ordre de transport
- Système
	- Entreprise
		- Finance
			- Valeur de trésorerie de l'entreprise
			- Valeur nette de trésorerie incluan les propriété, biens et ressources aux prix actuels
			- Paiments
				- Paiment des salaires
				- Paiment des batiements
				- Paiments des moyen de transport
				- Paiments des ressources
		- Salarié
			- Affectation des salariés aux bâtiments
		- Propriété
			- Batiment possédé
			- Moyen de transport possédé
				- Carburant
					- Plein de carburant automatique selon le meilleur prix de la ville
			- Ressource possédé
				- Traçabilité de prix
					- Prix d'achat
						- Prix brute
						- Transport
					- Le cat échéant, prix de production
					- Prix de vente
						- Prix de vente conseillé ((prix d'achat + prix de production le cas échéant + prix de transport) + 20%)
		- Busyness
			- Ordre de vente
				- Ordre validé et payé à 50% par l'acheteur
					- Ordre de transport et ressources en attente chez le vendeur
						- Ordre de transport validé, récupération chez le vendeur par un moyen de transport.
							- Transport et livraison chez l'acheteur
								- Paiement de 50% par l'acheteur
			- Ordre d'achat
				- Ordre validé par le vendeur et payé à 50% par l'acheteur
					- Ordre de transport et ressource en attente chez le vendeur
						- Ordre de transport validé, récupération chez le vendeur par un moyen de transport.
							- Transport et livraison chez l'acheteur
								- Paiement de 50% par l'acheteur
			- Ordre de transport accepté
		- Type d'entreprise
	- Temporalité
		- Temps réel sur l'heure de Paris
		- Tick de simulation
			- Un tick par minute
	- Détaillants
		- Achat de ressources auprès des entreprises
		- Stock
		- Vendre des ressources aux habitants
	- Habitant
		- Boucle d'économie
			- Habitant travail pour une entreprise
				- L'entreprise verse un salaire
					- L'habitant achète des ressources avec son argent.
- Interface
	- Interface admin
	- Interface de jeu
		- Général
			- Affichage "diegetique", impression d'une application d'entrepeuneur et de CRM
		- Comptenu
			- Accueil – Tableau de bord
			- Carte
				- Carte 2D du monde
					- Clic sur ville
						- Détail de la ville et entreprises
			- Analyse
				- Résumé
					- Annuaire des prix et indices
			- Entreprise
			- Wiki du jeu
			- Debug (admin seul)
			- Plus
				- Paramètres et compte
					- Entrée dans le mode admin (admin seul)
				- Déconnection
- Admin : Configurer la population
	- Définir une ressource consommée par un habitant (plusieurs possibles)
		- Définir une quantité de ressources consommées par jour
- Admin : configurer les PNJ
	- Intelligence
		- Définir les variable de l'intelligence : Acheter et vendre une ressource pour gagner des l'argent
		- Définir les variables de l'intelligence : Acheter et vendre un véhicule selon les besoins
		- Définir les variables de l'intelligence : Répondre à un ordre de transport
- Admin : Configurer les détaillants
	- Définir une ressource achetée et vendue par les détaillants (plusieurs possibles)
- Admin : créer et gerer un types d'entreprise
	- Définir le nom pour ce type d'entreprise
	- Définir les autorisations de moyen de transport
		- Définir un type de moyen de transport autorisé à la possession (plusieurs possibles)
			- Définir une nombre maximum de possessions pour ce type de moyen de transport.
	- Définir les autorisations de bâtiments
		- Définir un type de bâtiment autorisé à la possession (plusieurs possibles)
			- Définir un nombre maximum de possessions pour ce type de batiment

