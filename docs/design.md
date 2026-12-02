# Magnatte – Design Doc V1 & Roadmap

Version du 1er décembre 2026 (V2 en cours : prompts 7 à 10 faits, le 10 avec réserves). Ce document est la référence de conception du jeu. `CLAUDE.md` en reprend les règles de développement.

## Vision et piliers

Magnatte est un monde économique moderne qui tourne en permanence, joueurs connectés ou non, où chaque joueur est un entrepreneur parmi une vingtaine (famille et amis) noyés dans des milliers d'acteurs simulés. On y gagne en repérant les déséquilibres d'offre et de demande avant les autres. Dominer un marché reste possible, mais c'est très difficile.

1. **Un monde indifférent.** La simulation avance 24 h/24, hors ligne compris, sans événement scripté pour aider le joueur.
2. **Tout est émergent.** Aucun prix n'est écrit dans une table : il sort de la production, de la consommation et des stocks locaux.
3. **La géographie fait la valeur.** Un bien ne vaut quelque chose qu'à l'endroit où il manque. Le transport physique est le cœur du jeu.
4. **Le joueur est une goutte d'eau.** Au départ, ses actions ne pèsent presque rien. Dominer un marché est possible, mais très difficile.
5. **Décisions lentes, pas de réflexes.** Des ordres longs, des sessions de 5 minutes sur téléphone, des notifications quand quelque chose se passe.

Hors périmètre par principe : combat, PvP direct, action en temps réel, scénario imposé.

## Périmètre V1

La V1 est un monde fictif de 12 villes où l'on peut acheter, transporter, produire et vendre une trentaine de biens, à 20 joueurs, sur navigateur PC et mobile. Tout le reste attend la V2.

| Domaine | Dans la V1 | Reporté |
| --- | --- | --- |
| Monde | 1 carte fixe, 12 villes (1 mégalopole, 3 grandes villes, 8 villes), 4 ports, 3 aéroports, sites de ressources | Générateur de carte avant le début d'une partie (une partie se joue toujours sur une seule carte), événements climatiques |
| Biens | ~30 biens sur 3 niveaux : matières premières, intermédiaires, finis | Biens périssables complexes, contrefaçon, luxe |
| Transport | Camion, cargo maritime, avion-cargo, entrepôts | Train, congestion, accidents, douanes |
| Entreprise | Sociétés en nombre illimité par joueur (coût de création et coût récurrent), bâtiments de production et de vente | Filiales, actions |
| Finance | Trésorerie, capital de départ | Prêts, banque, bourse, assurance |
| Marché | Prix locaux issus de l'offre et de la demande simulées | Carnet d'ordres entre joueurs, enchères |
| Joueurs | Comptes gérés par le jeu depuis la page admin, 20 joueurs, classement par valeur nette | Alliances, messagerie, échanges directs |
| Plateforme | Web responsive (PWA), notifications | Application native |

Critère de réussite de la V1 : 20 personnes jouent pendant 2 semaines sans reset du monde, et l'économie ne s'effondre ni ne s'emballe.

Trois éléments sont dans la V1 dès le départ : une **page admin** pour régler chaque variable du jeu et gérer les comptes, un **wiki en jeu** alimenté en direct par les données, et une interface **entièrement en français** avec des graphismes basiques. Une partie dure sans fin (bac à sable), sans saison ni reset prévu.

## Boucle de gameplay

Aucun palier n'est codé en dur sur la fortune. Le jeu offre des opportunités (louer un camion, ouvrir un entrepôt, monter une usine, créer une société), chacune avec un coût : le joueur peut se les offrir ou non, et choisit son chemin.

1. **Observer.** Le joueur compare les prix d'un bien entre villes et repère un écart qui couvre le coût du transport.
2. **Acheter et transporter.** Il achète sur place, charge un véhicule (loué puis possédé) et lui donne un itinéraire. Le trajet prend du temps réel.
3. **Vendre.** À l'arrivée, la vente déplace le prix local. L'écart se referme, et il faut en trouver un autre.
4. **Investir.** Le profit finance une flotte, un entrepôt, puis une usine qui produit ce que le joueur achetait.
5. **S'ajuster.** Le monde change pendant ce temps : un concurrent, une pénurie, une ville qui grossit. L'arbitrage d'hier ne marche plus.

| Opportunité | Coût | Ce qu'elle permet |
| --- | --- | --- |
| Louer un camion | Location récurrente | Acheter, transporter, revendre |
| Acheter un véhicule | Achat ponctuel et entretien récurrent | Transporter à moindre coût sur la durée |
| Louer un entrepôt | Loyer récurrent | Stocker pour attendre le bon prix |
| Construire un bâtiment de production | Construction ponctuelle et salaires récurrents | Produire ce qu'on achetait |
| Créer une société | Création ponctuelle et frais récurrents | Séparer des activités et des trésoreries |
| Utiliser un port ou un aéroport | Frais à chaque chargement | Cargo maritime et avion-cargo |

Rythme : le temps du jeu suit le temps réel, calé sur l'heure de Paris (1 heure de jeu = 1 heure réelle), ce qui permettra plus tard un cycle jour/nuit. Distances et vitesses sont réglées pour le gameplay, pas pour le réalisme : aucun trajet de 3 mois, mais des trajets d'1 heure en camion. Un joueur qui revient le soir retrouve son camion arrivé et un marché transformé.

## Le monde

La carte est un graphe de lieux reliés par des liaisons, pas une carte en tuiles : c'est ce qui rend le jeu faisable en amateur et lisible sur mobile. Chaque liaison a une distance, un mode (route, mer, air) et une capacité.

| Type de lieu | Nombre V1 | Rôle dans l'économie |
| --- | --- | --- |
| Mégalopole | 1 | Plus gros consommateur, tous les biens finis, hub aérien et maritime |
| Grande ville | 3 | Industrie intermédiaire, forte demande, un port ou un aéroport |
| Ville | 8 | Demande modérée, spécialisation locale (agriculture, pêche, textile) |
| Site de ressources | ~15 | Mines, puits, fermes, forêts, hors des villes |
| Port | 4 | Seul accès au cargo maritime, capacité de chargement limitée |
| Aéroport | 3 | Seul accès à l'avion-cargo, volumes faibles, vitesse élevée |

- **Deux masses terrestres séparées par la mer** : le transport maritime relie les deux masses (arbitrage, chocs régionaux, spécialisation) mais n'est plus indispensable à l'approvisionnement (décision 035).
- **Chaque masse terrestre habitée a ses propres sources** : au moins un site de chaque matière première et un producteur de chaque bien, dimensionnés sur la demande de la masse ; les flux de commerce viennent des écarts de prix, pas d'une pénurie structurelle.
- **Une seule carte par partie, générée à partir d'une graine (seed) puis figée**, pour reproduire les tests de simulation à l'identique. Un générateur de carte avant le début d'une partie viendra après la V1.
- **Affichage 2D simple** : nœuds, liaisons, véhicules en mouvement. Pas de 3D, pas de géographie réelle.

## Simulation économique

Le moteur est un module pur et déterministe (même graine, même monde), sans réseau ni interface, qui avance par pas de temps. Il est testé seul, bien avant d'avoir un client.

**Les acteurs**

- **Consommateurs** : chaque ville a une population qui consomme chaque jour un panier de biens. La demande baisse quand le prix monte (élasticité par bien).
- **Producteurs PNJ** : des entreprises simulées qui suivent des recettes (intrants → produit), achètent leurs intrants, vendent leur production et investissent si c'est rentable.
- **Transporteurs PNJ** : ils comblent une partie des écarts de prix entre villes, mais avec retard et coût. Ils laissent donc des occasions aux joueurs sans que le monde soit figé.
- **Joueurs** : ils agissent par les mêmes règles que les PNJ, sans bonus caché.

**Les biens** : environ 30, en 3 niveaux (par exemple blé → farine → pain). Chaque bien a un poids ou un volume, qui détermine ce qu'un véhicule peut transporter. Le carburant est un bien comme les autres, ce qui relie le transport à l'économie.

**Formation des prix.** Chaque couple (ville, bien) a un stock, une production et une consommation. Le prix local dérive du rapport entre stock et besoin : pénurie = prix à la hausse, excédent = prix à la baisse. Les ventes et achats des joueurs modifient le stock, donc le prix.

**Pas de temps.** 1 tick par minute, avec 1 heure de jeu = 1 heure réelle, calée sur l'heure de Paris. Seuls les tests accélèrent le temps. Le coût de calcul est négligeable : 12 villes × 30 biens = 360 marchés.

**Garde-fous contre l'effondrement.** Des bornes de prix douces (un « reste du monde » qui importe cher en cas de pénurie extrême et brade en cas d'excédent) empêchent les spirales mortelles sans supprimer la volatilité.

**Contrôle qualité** : un test simule 1 an de jeu en quelques secondes et vérifie des métriques (aucun bien introuvable plus de N jours, prix entre 0,2× et 5× la base, pas de ville en famine).

### Règles du moteur (prompt 2)

Toutes les valeurs ci-dessous sont des variables du registre (page admin) ; le moteur ne contient aucun nombre d'équilibrage. Les noms de variables sont donnés entre parenthèses.

**Structure du monde.** La carte est générée depuis une graine : 1 mégalopole, 3 grandes villes, 8 villes, 15 sites de ressources (mines, puits, fermes, forêts, ports de pêche), 4 ports et 3 aéroports (variables `monde.*`, redémarrage requis). Deux masses terrestres (x < 500 et x > 500) sont reliées par des routes à l'intérieur de chaque masse, par des liaisons maritimes entre ports et par des liaisons aériennes entre aéroports. Ports et aéroports sont des équipements d'une ville, pas des lieux séparés. La mégalopole est toujours port et aéroport. La carte garantit la connexité (réseau routier connexe par masse, au moins une liaison maritime entre masses, au moins un port par masse). Chaque matière première est produite par 1 à 3 sites au moins, et chaque masse terrestre en a au moins un (garantie de génération, décision 035). Chaque liaison porte une distance (km), un mode et un facteur de capacité ; sa capacité réelle (charge simultanée en transit) vaut la variable de capacité du mode × ce facteur.

**Biens.** 30 biens en 3 niveaux (10 matières premières, 9 intermédiaires, 11 finis), décrits dans `packages/shared/src/data/biens.json` : volume, prix de base, élasticité, panier des ménages, recette. Chaque valeur devient une variable (`economie.prix_base.<bien>`, `economie.elasticite.<bien>`, `population.panier.<bien>`, `transport.volume.<bien>`, `production.rendement.<bien>`, `production.intrant.<bien>.<intrant>`). Le carburant est un bien comme les autres, consommé par les ménages.

**Cadence** *(remplacée au prompt 7 : voir « V2 : fondations »)*. 1 tick = 1 minute de jeu. Le moteur recalcule l'économie tous les `economie.periode_calcul` ticks (30 par défaut), cherche de nouvelles expéditions toutes les `transport.periode_dispatch` minutes (120) et livre les expéditions à leur tick exact. Le jour change tous les 1 440 ticks (bilan de la veille, chocs de demande, décisions d'investissement).

**Consommateurs.** Chaque ville a une population (variable par type de ville × facteur propre à la ville). Elle consomme par jour `habitants × panier × choc du jour × (prix / prix de base)^(−élasticité)`. Le choc de demande est tiré chaque jour (écart-type `economie.volatilite_demande`). La demande satisfaite est limitée par le stock local.

**Formation des prix** *(remplacée au prompt 7 : prix direct du stock, référence structurelle, stocks à l'échelle ; voir « V2 : fondations »)*. Pour chaque couple (lieu, bien) :
- stock cible = `economie.jours_couverture` × flux de référence, où le flux de référence = max(demande lissée, `economie.poids_offre` × offre lissée, `economie.stock_cible_min`) ;
- prix cible = prix de base × (stock / stock cible)^(−`economie.sensibilite_prix`), borné entre `economie.prix_min` et `economie.prix_max` fois le prix de base ;
- le prix rejoint son prix cible à la vitesse `economie.vitesse_prix` (par jour).

**Reste du monde (bornes douces).** Au-dessus de `economie.prix_import` fois le prix de base, il importe jusqu'à `economie.debit_import` × stock cible par jour ; sous `economie.prix_export` fois le prix de base, il rachète l'excédent à la vitesse `economie.debit_export` (prompt 9). Les bornes de prix sont donc franchies rarement et la volatilité reste entière entre ces extrêmes. Le banc d'essai mesure sa part dans l'approvisionnement : elle doit rester marginale.

**Producteurs PNJ** *(devenus des entreprises au prompt 7)*. Une entreprise simulée par couple (lieu producteur, bien) : sites de ressources pour les matières premières, villes éligibles (fichier de données) pour les autres. À la création du monde, la capacité installée vaut la demande structurelle (ménages et intrants remontés le long des recettes) × `production.marge_capacite`. Chaque pas, un producteur achète ses intrants sur le marché local, produit `capacité × rendement × temps`, limité par le stock d'intrants disponible, et sa cadence suit sa marge unitaire attendue aux prix locaux (prompt 10, décision 031) : pleine à `production.marge_pleine`, nulle à `production.marge_arret`, linéaire entre les deux, avec `production.stock_max` fois le stock cible comme simple garde-fou ; la capacité coûte `production.charges_fixes` par jour qu'elle tourne ou non. Chaque jour, il compare ses recettes à ses coûts (intrants au prix local, main-d'œuvre abstraite en part du prix de base par niveau) : si sa marge lissée dépasse `production.seuil_investissement`, sa capacité augmente de `production.taux_investissement` par jour (plafond `production.capacite_max` × initiale) ; sous `production.seuil_desinvestissement`, elle diminue de `production.taux_desinvestissement` par jour (plancher `production.capacite_min`).

**Transporteurs PNJ** *(ancien répartiteur central, supprimé au prompt 9 : les négociants assurent tout le transport simulé, voir « V2 : refonte des IA économiques »)*. À chaque période d'affectation, pour chaque bien, les marchés en déficit (stock + marchandises en route < stock cible), des plus dégarnis aux moins dégarnis, cherchent l'origine au meilleur prix rendu : prix d'origine + coût de transport (volume × distance × coût du mode, par le mode le moins cher) + `transport.valeur_temps` × prix × durée. Un transporteur ne part que si le prix de destination dépasse ce prix rendu de `transport.marge_min`, et il ne prélève que le stock d'origine au-delà de `transport.reserve_origine` × stock cible. Il comble `transport.part_comblee` du déficit. Résultat : des écarts de prix qui restent exploitables par un joueur plus rapide, sans monde figé. Les véhicules des PNJ sont mutualisés (une expédition occupe la fraction de véhicule correspondant à sa charge) dans la limite de la flotte (`transport.flotte_*`) et de la capacité des liaisons.

**Expéditions.** Une expédition est un objet d'état (propriétaire, bien, quantité, mode, chemin sur le graphe, tick d'arrivée à chaque lieu, charge, coût). Les transporteurs PNJ et, plus tard, les véhicules des joueurs la créent par la même fonction. Les trajets multimodaux (route, puis mer ou air, puis route) comptent un délai de transbordement (`transport.delai_transbordement`) par chargement.

**Horloge, snapshot et reprise.** L'état du monde (carte, marchés, producteurs, expéditions, bilans, générateur aléatoire) est un JSON versionné (schéma 1, avec table de migrations). L'état compte des ticks de simulation ; l'horloge de jeu est `origineMs + tick × 60 s`, cale sur l'heure de Paris. Après un arrêt, la reprise recale `origineMs` sur l'instant présent sans toucher au tick : les ticks manqués sont sautés et les expéditions en cours conservent leur progression.

**Banc d'essai** (`npm run bench`). Il simule plusieurs graines en accéléré et vérifie : aucune famine durable (satisfaction des ménages sous 50 % pendant 7 jours de suite), aucun prix hors bornes, aucun bien introuvable plus de 3 jours, écarts d'arbitrage présents mais bornés (95e centile du plus grand écart net inférieur à 300 %), importations du reste du monde sous 10 % de la consommation, volatilité quotidienne moyenne sous 15 %, peu de prix collés aux bornes. Il s'arrête de lui-même à son budget de temps réel et écrit un rapport Markdown dans `rapports/` (ignoré par Git).

### Joueurs, véhicules et transactions (prompt 4)

Tous les nombres sont des variables du registre (catégories Transport, Sociétés et Système).

**État joueur.** L'état du monde (schéma 2, migration 1 → 2) contient les sociétés (propriétaire = identifiant du compte, nom, trésorerie, dernières transactions en nombre `societes.historique_max`) et les véhicules (société, location ou achat, lieu, cargaison, liste d'ordres, expédition en cours, tick de la prochaine facturation). Un compte reçoit sa première société, avec `societes.capital_depart`, à sa création ; le serveur la recrée si elle manque (après un crash ou une nouvelle partie). Le modèle admet plusieurs sociétés par compte, mais aucune commande n'en crée de supplémentaire (prompt 5).

**Commandes.** Une action de joueur entre dans le moteur sous forme de commande datée (`tick`, compte, drapeau admin, action). Le serveur valide la forme, le droit sur la société ou le véhicule et le débit, puis la passe au moteur, qui la revalide entièrement (propriété, argent, stock, capacité, position, route) et répond par un résultat explicite : succès avec message, ou refus avec un message en français. La commande est appliquée entre deux ticks, donc avant le tick suivant : aucun temps de jeu ne s'écoule, et la réponse au joueur est immédiate (voir `docs/decisions/006`). Une commande datée d'un autre tick que le tick courant est refusée (« commande périmée »). Commandes : louer ou acheter un camion, le rendre ou le revendre, acheter, vendre, déplacer, et (admin) se donner de l'argent (montant libre, plafond technique, inscrit au journal admin).

**Impact d'une transaction sur le prix** *(simplifié au prompt 7, voir `docs/decisions/007`)*. Le prix local ne peut pas attendre le recalcul économique : chaque transaction déplace le prix tout de suite, le long de la courbe stock → prix de la formation des prix, ancrée sur le prix courant : prix après = prix × cible(stock après) / cible(stock avant), où cible(stock) est le prix cible de la formation des prix (borné). La transaction est payée, ou encaissée, au prix moyen entre le prix avant et le prix après. Conséquences : acheter ou vendre beaucoup coûte de plus en plus cher à chaque unité ; acheter puis revendre la même quantité au même endroit ne rapporte rien (symétrie exacte) ; le prix reste dans ses bornes. Un achat ne peut pas dépasser le stock local. Une vente ajoute la quantité au stock du marché, comme n'importe quel arrivage (elle comble le stock cible) ; achats et ventes de joueurs ne passent pas dans les moyennes lissées de demande et d'offre. La formule est partagée (`packages/shared/src/marche.ts`) : le client l'utilise pour prévisualiser le coût, le moteur reste seul juge.

**Camions.** Seul le camion existe. Capacité et vitesse reprennent `transport.capacite_route` et `transport.vitesse_route` ; s'y ajoutent `transport.camion_location_jour`, `transport.camion_prix_achat`, `transport.camion_entretien_jour` et `transport.camion_revente`. Un camion se loue ou s'achète dans une ville de son choix, où il apparaît. La location est payée d'avance pour le premier jour de jeu, puis chaque jour ; un camion acheté coûte son entretien chaque jour. Si la trésorerie ne couvre pas la facture du jour, le véhicule est repris (trajet annulé, cargaison rachetée par le reste du monde, ligne dans l'historique) : pas de faillite plus complexe. Un camion se rend (loué) ou se revend (acheté, à `transport.camion_revente` du prix d'achat) seulement à l'arrêt et vide. Un camion porte un seul bien à la fois, dans la limite de sa capacité en volume ; on n'achète que dans la ville où il se trouve, à l'arrêt, sans stockage sans véhicule.

**Ordres et trajets.** Seul l'ordre « aller à un lieu » existe : le chemin est le plus court chemin routier (la table d'itinéraires du moteur) et le trajet est créé par la fonction partagée de création d'expédition, avec un véhicule de joueur comme porteur : la cargaison est déjà à bord, le marché d'origine n'est pas touché, et l'arrivée met à jour la position du véhicule au lieu d'alimenter un marché. Le véhicule avance au tick près comme les expéditions des PNJ, ne peut être redirigé qu'à l'arrivée et compte, par la charge de sa cargaison, dans la capacité des liaisons (un camion vide n'occupe aucune capacité). Refus clairs : aucune route (autre masse terrestre), liaison saturée, déjà en route.

**Valeur nette.** Trésorerie, plus les camions achetés à leur valeur de revente (un camion loué ne vaut rien), plus les cargaisons au prix local du lieu où se trouve le camion (le lieu de départ s'il est en route).

**Protocole** (`packages/shared/src/protocol.ts`). Le client envoie par WebSocket des intentions numérotées (louer_camion, acheter_camion, rendre_camion, revendre_camion, acheter, vendre, deplacer, donner_argent), le serveur répond par un accusé (`accuse`) portant le même numéro : succès avec message, ou erreur en français. Il envoie : à la connexion, l'heure, le monde figé (lieux, liaisons, producteurs, distances routières), les règles utiles au client, tous les marchés et l'état du joueur ; ensuite les marchés (prix, stock, stock cible, prix de la veille de chaque bien dans chaque lieu) à chaque calcul économique, le marché d'un lieu à tous après une transaction, et à chaque joueur son propre état (sociétés, trésorerie, valeur nette, historique, véhicules et trajets) à chaque tick et après chacune de ses actions. Les joueurs voient les prix de toutes les villes (et, depuis le prompt 5, la position des véhicules de tous les joueurs, sans leur cargaison ni leurs ordres). La session est revérifiée à chaque intention ; un joueur n'agit que sur ses sociétés et véhicules ; le nombre d'intentions par joueur est limité (`systeme.intentions_max` par `systeme.intentions_fenetre`). Après une reconnexion, ou un redémarrage du serveur, le client reçoit de nouveau tout son état (le serveur écrit un snapshot à l'arrêt ; après un crash, les actions depuis le dernier snapshot sont perdues, le journal des actions viendra au prompt 6).

**Client** (TypeScript, DOM et SVG, sans framework, mobile d'abord). Barre de navigation en bas sur mobile, à gauche sur PC : Carte, Marchés, Camions, Société, Wiki. Carte 2D (lieux avec icône selon le type, routes pleines, liaisons maritimes en tirets bleus, aériennes en pointillés violets, camions animés entre deux ticks, zoom et déplacement au doigt, à la souris et aux boutons), fiche de ville (population, équipements, marché local avec prix, écart au prix de base, tendance par rapport à la veille, stock ; achat et vente dans une boîte de dialogue avec estimation exacte du coût et du profit), comparateur de prix par bien avec distance, durée et coût de transport estimé (location d'un camion répartie sur la durée du trajet et sur ce qu'il peut porter), panneau Camions (position, cargaison, ordre en cours, barre de progression, heure d'arrivée estimée à l'heure de Paris, ordre de départ, rendre ou revendre), panneau Société (trésorerie, valeur nette, dernières transactions, compte, don admin). Montants en euros, nombres au format français, bandeau explicite quand la connexion est perdue ou rétablie.

### Observatoire, carte et interface diégétique (prompt 5)

Aucune règle de jeu ne change : ce sont des outils de lecture du monde. Valeurs en variables (Système) ; décisions dans `docs/decisions/009` à `011`.

**Historique et statistiques.** Le moteur cumule par marché production, consommation (ménages et intrants), imports et exports (schéma 3). Le serveur échantillonne prix, stock et cumuls dans SQLite toutes les `systeme.historique_periode` minutes, agrège à un point par jour au-delà de `systeme.historique_seuil_jours`, supprime au-delà de `systeme.historique_retention_jours`, et agrège par jour les flux des transporteurs simulés (par couple de villes et par liaison) ; les flux d'un joueur sont à part et ne sont servis qu'à lui. Fonctions pures partagées (`packages/shared/src/stats.ts`) : indice de prix (base 100), indice de panier pondéré par le panier des ménages, indices par catégorie (poids égaux si les ménages ne consomment pas le groupe) et par ville, volatilité, écart entre villes, tendance. API de lecture (`/api/stats/series`, `indices`, `bilans`, `flux`) : session valide, paramètres bornés, débit limité, réponses décimées.

**Observatoire (client).** Onglet Analyses : Prix (un bien, jusqu'à 8 villes superposées, 24 h, 7 j, 30 j ou tout, curseur tactile, prix de base en repère, indice base 100, écart du moment avec gain net après transport), Indices (panier, catégories, villes, hausses et baisses), Offre et demande (production, consommation, imports et exports du reste du monde, stock, par ville et au total), Flux (courants entre villes, part des imports, vos courants, surimpression sur la carte), Classements (écarts entre villes avec coût de transport estimé, villes chères, biens volatils), Comparateur (inchangé). Tableaux triables, export CSV, favoris (biens et villes, gardés dans le navigateur).

**Carte.** Deux masses terrestres séparées par un détroit, côtes irrégulières, plateau continental, forêts et collines ; ports au bout d'un estuaire ; routes, liaisons maritimes (tirets bleus) et aériennes (arcs fins) avec légende. Vos camions : marqués, avec sens et destination. Camions des autres joueurs : points colorés par société (position, sens, société et propriétaire au toucher, rien d'autre). Flux des transporteurs : points discrets. Trois interrupteurs indépendants (gardés dans le navigateur).

**Visibilité.** Les autres joueurs reçoivent, pour chaque véhicule en mouvement, son tronçon en cours et son propriétaire ; jamais cargaison, ordres, destination finale, trésorerie ni prix d'achat.

**Interface diégétique.** L'application s'appelle « Magnatte Terminal » : en-tête avec état du réseau et heure de Paris, bandeau de cotations défilant (favoris, sinon plus fortes variations du jour), tableau de bord d'accueil, notifications d'application, états vides et chargements dans le ton du terminal, wiki présenté comme « le manuel du terminal ». Navigation : Accueil, Carte, Analyses, Flotte, Plus (société, manuel).

### Profondeur : sociétés, entrepôts, production, modes, carburant (prompt 6, étape B)

Toutes les valeurs sont des variables du registre (catégories Transport, Sociétés, Production) ; schéma de l'état passé à 4 (migration 3 → 4). Décisions de détail dans `docs/decisions/012`.

**Sociétés.** Un compte peut créer d'autres sociétés : `societes.creation_cout` payé une fois par l'une de ses sociétés, puis `societes.frais_jour` par jour ; la première est offerte (`offerte`). Chaque société a sa trésorerie, ses véhicules, ses entrepôts et ses bâtiments ; virement entre sociétés du même compte ; la société active se choisit dans l'interface. Faillite : trésorerie négative pendant plus de `societes.faillite_jours` → véhicules, entrepôts et bâtiments sont vendus de force (les marchandises rachetées par le reste du monde), la société repart avec `societes.capital_faillite`, jamais exclue. Les loyers, salaires et frais de société sont toujours prélevés (la trésorerie peut devenir négative) ; seuls les achats exigent les fonds.

**Stocks et transferts.** Un stock est un véhicule, un entrepôt, l'entrée d'un bâtiment (intrants) ou sa sortie (produits). Les commandes `acheter`, `vendre` et `transferer` s'appliquent à tous, dans la même ville, pour la même société, avec le coût d'achat qui suit la marchandise (message de profit à la vente).

**Entrepôts.** Un par société et par ville (villes seulement), loyer `societes.entrepot_loyer_jour` d'avance puis chaque jour, capacité en volume `societes.entrepot_capacite`. On y achète, on en vend, on charge et décharge un véhicule présent. Règle de reprise : un entrepôt vide dont le loyer n'a pas pu être payé `societes.entrepot_jours_impayes` jours de suite est repris ; un entrepôt non vide n'est jamais repris (la faillite règle les dettes) ; on ne rend qu'un entrepôt vide.

**Bâtiments.** Données dans `packages/shared/src/data/batiments.json` : niveau 1 extraction (site de ressources qui fournit le bien), niveau 2 usine intermédiaire (ville, grande ville), niveau 3 assemblage (grande ville, mégalopole). Construction `production.batiment_cout_niveau*`, production `production.batiment_volume_niveau*` par jour, recette et intrants des biens, intrants livrés dans le stock d'entrée (plafond `production.batiment_stock_entree_jours`), sortie bornée (`production.batiment_stock_sortie_jours`). Sans intrants ou sortie pleine, la production s'arrête (notification si intrants manquants). Salaire abstrait quotidien = part de main-d'œuvre du bien × prix de base × volume par jour × facteur de la ville (`production.batiment_salaire_*`). Démolition (stocks vides) : `production.batiment_revente` du prix. Le **magasin** est reporté : il n'apporte pas de règle distincte de la vente directe au marché.

**Ordres des véhicules.** Liste d'au plus `transport.ordres_max` ordres (aller à, acheter, vendre, charger depuis un entrepôt, décharger vers un entrepôt), exécutée dans l'ordre à chaque tick, avec boucle facultative. Un ordre impossible arrête la liste (statut « bloqué », message, notification). La liste ne se modifie qu'à l'arrêt (pas en route ni en file) ; « aller à » reste un raccourci qui remplace la liste.

**Modes.** Camion (route), cargo (ports, liaisons maritimes directes) et avion-cargo (aéroports, liaisons aériennes directes) se louent ou s'achètent comme les camions (`transport.cargo_*`, `transport.avion_*`) ; capacités et vitesses = celles des modes (`transport.capacite_*`, `transport.vitesse_*`). Pas de trajet multimodal automatique : le joueur change de mode par les entrepôts des villes portuaires. Files de chargement : un port (`transport.chargement_jour_mer`) ou un aéroport (`transport.chargement_jour_air`) charge un volume limité par jour ; au-delà, les véhicules chargés attendent dans une file (ordre d'arrivée), position visible dans la flotte.

**Carburant.** Avant chaque départ le véhicule achète au marché de la ville de départ `transport.conso_carburant_*` × km de carburant, au prix local, avec impact sur le prix et le stock ; refus clair si le stock ou la trésorerie ne suffit pas. Le carburant acheté est compté comme consommation d'intrants (conservation des quantités). Les transporteurs PNJ ne consomment pas de carburant : leur coût reste `transport.cout_km_*` (reporté, voir `docs/equilibrage-notes.md`).

**Coût rendu par mode** (`packages/simulation/src/modes.ts`) : carburant + location le temps du trajet + valeur du temps (`transport.valeur_temps` par jour de la valeur de la marchandise), pour un joueur qui loue les véhicules nécessaires. Un test unitaire déterministe vérifie, avec les valeurs par défaut, que le camion gagne pour un petit chargement sur courte distance, le cargo pour un gros volume de biens bon marché, l'avion pour un bien de forte valeur et de faible volume sur longue distance.

**Wiki.** Pages générées : sociétés, entrepôts, production, cargos, avions-cargos, carburant, files de chargement, ordres (aucun nombre en dur, champs liés aux variables).

### Mise en jeu (prompt 6, étape C)

**Journal des actions.** Toute commande appliquée avec succès (joueur ou admin, ouverture de la première société comprise) est écrite dans la table SQLite `actions` avec son tick, avant la réponse au joueur. Le serveur note chaque tick (`meta.tick_courant`). Après un crash, il recharge le dernier snapshot puis rejoue les ticks et les commandes jusqu'au dernier tick vu : le moteur étant déterministe, l'état est exactement celui d'avant le crash, sans aucune action perdue ; le temps passé éteint n'est pas rattrapé. Le journal est nettoyé à chaque snapshot (commandes de tick inférieur ou égal). Effet de bord : l'historique des flux ne compte plus deux fois les expéditions créées entre le snapshot et le crash. Test : arrêt brutal simulé en milieu de séquence.

**Chocs d'offre régionaux** (`economie.choc_*`). Chaque jour, une chance `economie.choc_frequence` qu'un choc commence (0 le désactive) : récolte (bonne ou mauvaise, une matière première), panne (un bien transformé) ou grève (tous les biens), sur l'une des deux masses terrestres, pour `economie.choc_duree` jours, d'amplitude `economie.choc_intensite`. Il multiplie la production des producteurs simulés et des bâtiments des joueurs de la région. Tirage seedé, annoncé à tous par notification.

**Notifications et alertes.** Le moteur garde une courte liste d'événements (véhicule arrivé, liste d'ordres terminée ou bloquée, véhicule repris, trésorerie négative, production arrêtée, faillite, événement régional) que le serveur range par compte dans SQLite (historique borné par `systeme.notifications_conservees`, compteur de non lues poussé par WebSocket, cloche dans l'en-tête, page Messages et alertes). Alertes de prix (bien, ville, seuil haut ou bas) : déclenchées une fois, réarmables, au plus `systeme.alertes_max` par compte. Notifications push du navigateur : reportées (nécessitent un service worker et des clés, hors du périmètre léger).

**Classement.** Par valeur nette de société (trésorerie + véhicules à leur valeur de revente + bâtiments à leur valeur comptable + marchandises au prix local), visible de tous ; chaque compte choisit d'afficher son nom de joueur, le nom de sa société ou « Anonyme ».

**Accueil des nouveaux joueurs.** Visite guidée à la première connexion (étapes dans `packages/client/src/contenu/visite.json`, relançable depuis le tableau de bord) et checklist d'objectifs de départ déduite de l'historique de la société.

**Robustesse.** Limite de requêtes par adresse (`systeme.requetes_adresse_*`) en plus des limites par compte ; l'adresse réelle est lue dans `CF-Connecting-IP` seulement si la connexion vient de la boucle locale (le tunnel). Sauvegardes datées quotidiennes (`systeme.frequence_copie_base`) et téléchargement d'une sauvegarde depuis la page admin ; un test restaure une sauvegarde et vérifie comptes et monde. Le lanceur du jeu redémarre le serveur après un crash (attente 2 s doublée jusqu'à 60 s, 8 essais rapprochés, journal `.outils/serveur.log`). Script de charge `npm run charge` : 20 clients WebSocket, 30 ticks : le serveur tient, environ 1,9 Ko par client et par tick (les règles ne sont plus renvoyées à chaque tick ; le plus gros message est la liste des marchés, environ 12 Ko).

### V2 : fondations (prompt 7)

Toutes les valeurs sont des variables du registre ; décisions de détail dans `docs/decisions/007` et `014` à `020` ; état de l'équilibrage dans `docs/equilibrage-notes.md`. Schéma de l'état passé à 7 (migrations 4 → 5, 5 → 6, 6 → 7).

**Rythme d'une minute.** Le monde est recalculé à chaque tick : consommation, production, reste du monde, prix. Plus de période globale. Les décisions discrètes sont étalées : un acteur décide quand `(tick + décalage(id)) mod période = 0`, le décalage étant une fonction de hachage déterministe de son identifiant (aucun aléa consommé). Périodes en minutes : `production.periode_decision` (investissement des sites), `transport.periode_decision` (négociants), `transport.periode_dispatch` (ancien répartiteur, par bien). Coût mesuré : environ 0,03 ms par tick du moteur seul, environ 0,5 ms avec les négociants.

**Prix directs.** Prix = prix de base × (stock / stock cible)^(−sensibilité), la sensibilité valant `economie.sensibilite_prix` près de la cible et `economie.sensibilite_loin` au-delà de la zone douce `economie.zone_douce` (courbe à deux pentes en échelle logarithmique, monotone, continue ; décision 021), bornée par `economie.prix_min` et `economie.prix_max`, recalculée à chaque tick. `economie.vitesse_prix` n'existe plus. Une transaction ne modifie que le stock ; le prix d'exécution d'une quantité est le prix moyen entre le prix avant et après (trapèzes). Le banc d'essai mesure l'oscillation horaire des prix (taux d'inversions de sens × amplitude, par marché) : aucun lissage n'a été réintroduit, la métrique reste très basse.

**Référence structurelle.** Le flux de référence d'un marché = habitants × panier, plus la demande d'intrants des sites présents (capacité × recette) ; du côté de l'offre, la capacité installée des sites présents (`economie.poids_offre`, `economie.stock_cible_min`). Recalculé à chaque tick : il réagit immédiatement à l'installation, au changement ou à la disparition d'un site (y compris un bâtiment de joueur). `economie.lissage_demande` n'existe plus. Stock cible = `economie.jours_couverture` × flux de référence (au moins `economie.stock_cible_min`).

**Échelle des stocks.** (valeurs d’origine du prompt 7, révisées au prompt 8 : couverture 20 jours, sensibilité 3 ; voir décision 021) La couverture cible passe de 6 à 40 jours (maximum 600), flux, flottes et capacités des véhicules inchangés. Critère : un camion plein déplace le prix du marché médian (selon le stock cible, parmi les marchés actifs) de 1 à 3 % ; test unitaire déterministe (`rythme.test.ts`, 1,7 % au départ). Compensation : sensibilité 0,5 → 6 (maximum 10) ; débit d'importation 1 → 0,15. Volatilité quotidienne mesurée de 1,3 à 2,7 %.

**Entreprises et personnes simulées.** Une entreprise est une `Societe` (joueur ou simulée) : nom, propriétaire (compte ou personne fictive tirée de la graine, données `noms.json`), siège, secteur, trésorerie, sites, véhicules, état (active ou faillite). Chaque producteur est une entreprise possédant un site du modèle des bâtiments des joueurs (mêmes niveau, recette, salaire abstrait, coût d'extension) ; quelques grandes entreprises ont plusieurs sites du même secteur. À sa phase quotidienne : recettes et coûts encaissés, investissement ou désinvestissement par la trésorerie (plafond selon ses moyens), prélèvement du propriétaire au-delà d'une réserve. Faillite après `entreprises.faillite_jours` de trésorerie négative ; fondation quotidienne de remplaçantes aux emplacements éligibles (marge, plafonds par emplacement et par jour, probabilité), jamais dans une ville non éligible (l'extension est le prompt 8).

**Négociants-transporteurs.** Entreprises de transport simulées de taille variable (de un véhicule à plusieurs dizaines), avec de vrais véhicules et les mêmes commandes que les joueurs (carburant, entretien, files de chargement compris), leur propre trésorerie, faillite et fondation ; politique de décision par négociant (devis exact, déficits comptés avec les marchandises en route, réserve d'origine, trésorerie, carburant). Cargos et avions passent par les marchés des villes portuaires. **Toujours actifs depuis le prompt 9 (l'ancien répartiteur central est supprimé ; voir « V2 : refonte des IA économiques »).** **Prompt 8 (stabilisation)** : politique révisée (décisions 022 et 023) : anticipation de tout ce qui est en route (y compris les achats programmés), marge nette après carburant, entretien, amortissement et immobilisation, part maximale de trésorerie par cargaison, réévaluation de la destination à l'arrivée si la vente locale est à perte, fondations de remplacement sous un seuil de flotte ; diagnostic des causes de faillite dans le banc d'essai. Session n° 1 : critères non atteints (31 à 32 critères sur 48), l'ancien répartiteur reste le défaut ; preset « Négociants actifs » fourni pour essayer.

**Annuaire.** `GET /api/annuaire` (liste filtrable par secteur, ville, type, état, texte ; paginée) et `GET /api/annuaire/entreprise` (fiche), pour les sessions valides, avec limitation de débit : nom, propriétaire (selon la confidentialité du joueur), siège, secteur, création, sites, véhicules par mode, taille en quatre tranches (`entreprises.taille_*`). Jamais : trésorerie, comptes, cargaison, ordres, prix d'achat.

**Navigation.** Accueil, Carte, Analyses, Flotte, Entreprises, Plus. L'application « Entreprises » a quatre vues : Mes sociétés, Entrepôts, Production, Annuaire. « Plus » : manuel, classement, messages, visite guidée, paramètres, déconnexion.

**Carte et réseau.** Les véhicules des négociants s'affichent en échantillon discret (`systeme.negociants_affiches`, décision 019) ; les marchés sont envoyés toutes les `systeme.diffusion_marches` minutes (5 par défaut) ; environ 4 Ko par client et par tick avec les négociants (`npm run charge -- --negociants`).

**Wiki.** Pages « Un monde vivant » : rythme, entreprises simulées, négociants, annuaire ; formation des prix mise à jour. Aucun nombre écrit en dur.

### V2 : stabilisation et croissance des villes (prompt 8)

**Étape 1 – stabilisation.** Courbe de prix à deux pentes et flux plancher des marchés minces relevé (décision 021) ; impact d'un camion plein mesuré par la médiane de l'impact (1,5 à 1,6 % sur trois graines). Politique des négociants révisée (décision 022) et critères du banc d'essai révisés (décision 023) : arbitrage mesuré sur les marchés épais et, à part, sur les marchés minces ; flotte d'au moins 80 % de la cible ; faillites de négociants sous 30 % ; rentabilité médiane positive. Diagnostic des faillites dans le rapport. Session n° 1 : critères non atteints, **ancien répartiteur par défaut**, état précis dans `docs/equilibrage-notes.md`. Script `npm run ci` (mêmes commandes que le workflow).

**Étape 2 – croissance des villes** (décisions 024 et 025).
- *Population* : état du snapshot (schéma 9), mis à jour chaque jour par ville : satisfaction des besoins lissée (couverture de la veille des biens du panier, pondérée par leur valeur) → taux journalier borné (croissance plus rapide que le déclin), amortissement logistique, plafond et plancher par type de ville en multiples de la population initiale. Variables de la catégorie Population ; coupe-circuit `population.croissance_active`. Défauts lents (environ +44 % par an au mieux).
- *Frein naturel* : plus de population, plus de demande ; si l'offre ne suit pas, les prix montent, la satisfaction baisse et la croissance s'arrête.
- *Fondation par la demande* : une entreprise se fonde dans toute ville où le bâtiment est autorisé quand la demande reste non couverte (prix, importations ou déficit structurel) plusieurs jours de suite ; dimensionnée sur une fraction du déficit local ; plafonds par couple ville-bien, par ville (proportionnel à la population) et par jour.
- *Interface* : fiche de ville (population, tendance, courbe, entreprises présentes avec leur date de création), panneau « Populations » dans Analyses, population courante dans l'aperçu du monde de l'admin, page de wiki « Croissance des villes ».
- *Banc d'essai* : trajectoires, croissance annuelle équivalente, villes aux bornes, entreprises fondées ; `--acceleration-croissance N` multiplie les taux de croissance et de déclin (approximation de la seule dynamique de croissance).
- *État livré* : coupe-circuit **désactivé par défaut** (critères de la session n° 2 non tous atteints : explosion du nombre d'entreprises fondées) ; preset « Croissance des villes » pour essayer.

### V2 : refonte des IA économiques (prompt 9)

Diagnostic complet dans `docs/analyse-ia-economique.md`, décisions 026 à 030. Les règles ci-dessous remplacent celles du prompt 8 pour le transport simulé, le carburant, le reste du monde et l'entrée des producteurs.

**Transport simulé : fret commun.** Il n'y a plus d'ancien répartiteur central : tout le transport simulé est assuré par les négociants (`transport.negociants_*`). À chaque tick où un négociant décide, le fret commun est calculé depuis l'état : marchandises en route et à charger, puis les offres de chaque mode (origine avec stock au-dessus de `transport.reserve_origine` fois la cible, destination en déficit, écart de prix positif). Un véhicule libre évalue les meilleures offres par minute (valeur du plein, plus `transport.negociants_poids_retour` de la meilleure affaire au départ de la destination, moins le déplacement à vide), choisit la quantité qui maximise le profit après impact des prix à l'achat et à la vente, dans la limite de sa trésorerie, puis réserve marchandise et déficit pour les décisions suivantes. Un marché à sa cible peut servir de relais (réserve 0,5).

**Flotte et entrée/sortie des négociants.** Flotte initiale de camions dimensionnée sur le travail de transport du monde (chargements-kilomètres des besoins structurels, aller chargé et retour à vide) à `transport.utilisation_attendue` ; cargos et avions : `transport.flotte_mer` et `transport.flotte_air`. *Règle remplacée au prompt 10 (décision 032) :* un signal unique, la part lissée des camions sans affaire. Sous `transport.negociants_inactivite_entree` les négociants rentables achètent des véhicules (au plus `transport.negociants_croissance_jour` de leur flotte par jour) et de nouveaux négociants peuvent se fonder ; au-dessus de `transport.negociants_inactivite_sortie` ils revendent leurs véhicules inutilisés et ferment sans faillite quand ils n'en ont plus ; entre les deux, la flotte ne change pas (bande morte). Rien avant `transport.negociants_maturite_jours` (le début de partie est un transitoire). La faillite par trésorerie négative prolongée subsiste.

**Carburant.** La consommation attendue des véhicules (consommation par km × vitesse × 24 h × utilisation attendue) s'ajoute à la demande structurelle du carburant, donc à la capacité des raffineries et des puits de pétrole à la création du monde ; la référence de chaque ville inclut la part de la consommation des véhicules actuels. Le bilan physique du banc d'essai suit le carburant des véhicules à part.

**Reste du monde et marchés minces.** `economie.prix_import` (3 ×) et `economie.prix_export` (0,35 ×) remplacent les seuils de couverture : il agit avant que le prix atteigne ses bornes (5 × et 0,2 ×), proportionnellement à l'écart.

**Entrée des producteurs.** Une règle unique remplace les fondations de remplacement et les fondations par la demande : tension du monde (demande structurelle sur capacité décidée, montée en charge comprise) et prix moyen élevé pendant plusieurs jours, fondation à l'emplacement éligible le plus rentable, dimensionnée sur le déficit restant, montée en charge linéaire (`entreprises.entree_*`, `entreprises.montee_jours`). Schéma 10 : capacité cible des producteurs, tensions, rendement des négociants.

**Banc d'essai.** Écart d'arbitrage exploitable, classes de marchés (ordinaire, mince, site), bilan physique par bien, état réel des véhicules, entonnoir des décisions à vide, registre du cycle de vie des négociants, causes de faillite des producteurs ; `npm run labo` pour les micro-scénarios (hors CI).

### V2 : fiabilisation de l'économie simulée (prompt 12)

- **Sources et production par masse terrestre** (décision 035). À la génération, chaque masse a au moins un site de chaque matière première et, à la création du monde, au moins un producteur de chaque bien, dimensionné sur la demande de la masse (ménages, intrants, carburant des véhicules au prorata des habitants) × `production.marge_capacite`. Le **déficit des ports** n'est pas compté sur l'arrière-pays : le transport maritime n'est plus indispensable, il sert l'arbitrage entre masses. Le **carburant** d'une masse vient des raffineries de cette masse, la capacité suit la consommation par les règles d'entrée habituelles.
- **Importations du reste du monde** : seul `bilan.importe` (reste du monde) compte pour le critère de 3 % ; ce qu'une autre masse livre par cargo n'y entre pas. Le banc mesure l'importation par bien et par masse (30 derniers jours).
- **Flotte des négociants** (décision 037) : l'achat d'un véhicule répond à un manque de camions (inactivité lissée sous `transport.negociants_inactivite_entree`) dès la création ; la revente (au-dessus du seuil de sortie) attend la maturité. Flotte stable, aucun changement de sens hebdomadaire.
- **Prix** : la pente de la courbe près de la cible passe de 3 à 4,5 (`economie.sensibilite_prix`) pour une volatilité quotidienne moyenne de 1 à 1,8 % ; un camion plein déplace le prix de 2 à 3 %.
- **Rentabilité des négociants** : mesurée en continuité d'exploitation (décision 036).
- **Croissance des villes** : activée par défaut (décision 038).
- **Menu « Debug »** (décision 034, admin seulement) : trace des événements du serveur et des décisions des IA, tampon circulaire en mémoire, niveaux (variables `debug.*`), suivi ciblé, exports.

## Modèle d'ordres et d'entreprises (prompt 14)

Source de vérité : `docs/carte-mentale.md`. Décision : `docs/decisions/041-modele-d-ordres-et-d-entreprises.md` (remplace la 040). Plan d'exécution et état : `docs/avancement-prompt-14.md`.

Le marché de ville anonyme n'existe plus. Des **entreprises** (joueurs et PNJ) possèdent des **bâtiments** (avec stocks, production par cycles, salariés) et des **véhicules**. Elles s'échangent des ressources par des **ordres** (vente, achat, transport) à cycle de vie, payés en deux temps avec séquestre. Les **habitants** (compte ménages par ville) consomment chez des **détaillants** (mécanique discrète par ville). Le **commerce extérieur** est un compte système qui publie des ordres permanents aux ports et aéroports. Tout mouvement d'argent est un transfert entre deux comptes.

Principe : **tout nombre de jeu est soit une donnée du catalogue (éditable dans l'admin, stockée en base), soit une variable du registre**. Le moteur reçoit le catalogue en lecture seule.

### Catalogue de données (schémas)

Sept entités, stockées dans la table `catalogue` (entité, identifiant, JSON), jeu d'usine dans `packages/shared/src/catalogue/usine/*.json`, validées par `validerCatalogue` (types, bornes, références existantes). Les identifiants sont stables (minuscules, chiffres, `_`) ; le nom affiché se renomme librement.

| Entité | Champs |
| --- | --- |
| **Ressource** | `id`, `nom`, `classe` (`brute`, `intermediaire`, `finie`), `poidsKg`, `volumeL` (par unité), `prixBase`, `echangeable` (commerce extérieur), `sitesExtraction` (types de sites qui la fournissent, vide pour une ressource non extraite ; ajout nécessaire à la génération du monde), `description` |
| **Type de bâtiment** | `id`, `nom`, `lieux` (types de lieu autorisés : `megalopole`, `grande_ville`, `ville`, `mine`, `ferme`, `foret`, `puits`, `peche`), `productions[]` (`id`, `nom`, `entrees[]` {ressource, quantité}, `sorties[]` {ressource, quantité}, `dureeTicks`, `coutCycle`), `stockage` (`ressources[]`, `capaciteL`), `salariesMax`, `payeJour`, `coutConstruction`, `coutJour`, `description`. Une production sans entrée est une extraction : le lieu doit fournir la sortie (`sitesExtraction`). Un entrepôt est un type sans production. |
| **Type de moyen de transport** | `id`, `nom`, `mode` (`terre`, `air`, `eau`), `vitesse` (km/h), `capaciteL`, `capaciteKg`, `carburant` (ressource), `autonomieKm`, `consommationParKm`, `prixAchat`, `coutJour`, `description` |
| **Type d'entreprise** | `id`, `nom`, `joueur` (jouable ou PNJ), `commerce` (peut acheter pour revendre), `batiments[]` {type, max}, `vehicules[]` {type, max}, `description` |
| **Population** (singleton) | `consommation[]` {ressource, quantité par habitant et par jour}, `habitantsVilles` (surcharges par ville, vides par défaut : la génération du monde donne la valeur) ; la part active est la variable `population.part_active` |
| **Détaillants** (singleton) | `ressources[]` (achetées et vendues), `margeDetail`, `couvertureJours`, `partReversee` (part de la marge reversée aux ménages) |
| **PNJ initiaux** (singleton) | `lignes[]` {typeEntreprise, ville (identifiant de ville ou `*` : toutes), nombre} |

Les trois intelligences des PNJ sont des **variables du registre** (catégorie « PNJ »), donc dans les presets de variables.

**Règles d'édition** : une entrée référencée (ressource dans une production, une consommation, un détaillant ; type de bâtiment ou de véhicule dans un type d'entreprise ; type d'entreprise dans les PNJ initiaux ; ressource carburant d'un véhicule) ne peut pas être supprimée ; le renommage est libre ; une modification de valeur s'applique au tick suivant (le serveur republie le catalogue à la simulation) ; **exigent un redémarrage ou une réinitialisation du monde** : le changement d'identifiant (interdit : l'identifiant est stable), la suppression d'un type utilisé par une entité du monde existant (refusée), les PNJ initiaux (appliqués seulement à la création d'un monde). Import et export JSON complets ou par entité ; historique (qui, quand, avant, après) ; presets de jeux de données (enregistrer, charger, dupliquer, comparer).

### Structure d'état (version 12, JSON pur)

- **Entreprise** : `id`, `nom`, `type`, `proprietaire` (joueur, ou personne fictive pour un PNJ), `tresorerie` (centimes entiers), `ville` (siège), `batiments[]`, `vehicules[]`, jours de trésorerie négative, historique des paiements, coûts par ressource.
- **Bâtiment** : `id`, `type`, `lieu`, `ville` de rattachement (ville la plus proche de la même masse terrestre), `productionActive`, `cycle` (début, état), `stock` (quantités par ressource, coût décomposé : achat brut, transport, production), `salariesVoulus`, `salaries` (effectif embauché).
- **Véhicule** : structure existante (lieu ou route, cargaison, carburant, ordres de mouvement) plus `type`, `entreprise`, `ordreTransport` accepté.
- **Ville** : habitants (fixes), population active, salariés employés (chômage = active − employés), compte ménages, satisfaction par ressource.
- **Détaillants** (par ville) : stock et coût moyen par ressource, prix de détail, compte système.
- **Ordres** : `OrdreVenteAchat` (`id`, `sens`, `entreprise`, `lieu`, `contenant` (bâtiment de destination pour un achat), `lignes[]` {ressource, quantité, prix unitaire}, `creeTick`, `expireTick`, `etat`, `repondant`, `sequestre`, `ordreTransport`) ; `OrdreTransport` (`id`, `ordreMarchandise`, origine, destination, cargaison, prix, `etat`, `vehicule`) ; ordres permanents du commerce extérieur (flag `permanent`, jamais épuisés).
- **Comptes** : entreprises, ménages par ville, comptes système (`creation`, `sequestre`, `exterieur`, `detaillants`, `faillites`, `services`). Tous les soldes en **centimes entiers**.
- **Trace** : inchangée dans son principe (sans effet sur la simulation, test de hash).

### Machine à états des ordres

Ordre de vente ou d'achat : `ouvert` → (`repondu`) → `en_transport` → `livre` ; sorties : `ouvert` → `expire` ou `annule` ; `repondu` → `expire` (aucun véhicule n'accepte le transport avant `expireTransport`) ou `annule` (par l'acheteur ou le répondant avant l'acceptation du transport). Ordre de transport : `ouvert` → `accepte` → `charge` → `livre` ; `ouvert` → `expire`. Toute autre transition est illégale et refusée (test unitaire exhaustif de la table de transitions).

- **Création d'un ordre de vente** : les quantités sont réservées dans le stock du vendeur. **Ordre d'achat** : lieu et contenant de destination, rien n'est réservé (aucun paiement avant la réponse).
- **Réponse** : on prend l'ordre **en entier** ; le répondant doit avoir les fonds pour le total (prix et transport estimé) ; 50 % du prix sont payés et placés sur le compte `sequestre` ; un ordre de transport est créé ; les ressources restent chez le vendeur (réservées).
- **Livraison** : l'acheteur paie les 50 % restants et le transport (au transporteur) ; le séquestre est libéré au vendeur ; les ressources entrent dans le contenant de l'acheteur (le coût décomposé suit les ressources).
- **Expiration, annulation** : séquestre rendu au payeur, réservation levée, messages en français.
- **Validation du chemin** : refus si aucun type de véhicule du catalogue ne relie origine et destination avec un seul mode ; refus si le volume ou le poids d'une cargaison dépasse tout véhicule possible ; refus si les fonds manquent.
- **Prix du transport** : distance × `transport.cout_distance` par défaut, modifiable par le créateur ; payé par l'acheteur.
- **Visibilité** : ordres ouverts publics par ville et par ressource (vendeur, quantité, prix, lieu) ; trésoreries et stocks des autres cachés.

### Production, salariés, finance

- **Cycle** : au début, consomme les entrées du stock ; à la fin, ajoute les sorties au stock ; durée réelle = `dureeTicks` / taux de personnel (salariés / maximum, plancher `production.taux_personnel_min`) ; le coût du cycle est payé à la fin du cycle aux ménages de la ville de rattachement ; le cycle attend si les entrées manquent ou si les sorties ne tiennent pas dans la capacité de stockage (volume).
- **Salariés** : population active de la ville = habitants × `population.part_active` ; chaque jour, par ordre d'identifiant de bâtiment, un bâtiment embauche jusqu'à ses salariés voulus tant que la population active disponible de sa ville de rattachement n'est pas épuisée ; licenciement si le voulu baisse ; paye quotidienne aux ménages.
- **Valeur nette** = trésorerie + bâtiments et véhicules à la valeur de revente (`entreprises.revente_part` du prix de construction ou d'achat) + ressources au prix de référence.
- **Faillite** : trésorerie négative depuis plus de `entreprises.faillite_jours`. Joueur : actifs vendus (au compte `services`), repart avec `societes.capital_faillite`. PNJ : **relance** : dettes transférées au compte `faillites`, trésorerie remise à `entreprises.capital_relance`, actifs conservés.

### Ordre des opérations d'un tick

1. Changement de jour (paye des salariés, coûts récurrents, embauches et licenciements, consommation des habitants, bilans). 2. Mouvement des véhicules et livraisons (paiement du solde, libération du séquestre). 3. Cycles de production (fin de cycle, début de cycle). 4. Détaillants (achats aux ordres livrés, vente aux habitants). 5. Expiration des ordres. 6. Ordres permanents du commerce extérieur (ouverture, mise à jour de prix). 7. Intelligences des PNJ, chacune à sa **phase** (décalage fixe tiré de l'identifiant, déterministe) : ressources, véhicules, transport. 8. Faillites et relances. 9. Invariants (en test).

### Matrice des flux monétaires

| Flux | Débité | Crédité |
| --- | --- | --- |
| 50 % du prix à la réponse à un ordre | acheteur | `sequestre` |
| 50 % restants à la livraison | acheteur | vendeur |
| Libération du séquestre | `sequestre` | vendeur |
| Transport d'un ordre | acheteur | entreprise du véhicule |
| Remboursement (expiration, annulation) | `sequestre` | payeur |
| Salaires, coûts par cycle, coûts récurrents des bâtiments, construction | entreprise | ménages de la ville de rattachement |
| Achat d'un véhicule, coût récurrent d'un véhicule | entreprise | `services` |
| Revente d'un véhicule ou d'un bâtiment, vente d'actifs en faillite | `services` | entreprise |
| Achat au commerce extérieur | acheteur | `exterieur` |
| Vente au commerce extérieur | `exterieur` | vendeur |
| Plein de carburant (ordre de vente de la ville) | entreprise | vendeur |
| Plein de carburant (stock des détaillants) | entreprise | `detaillants` de la ville |
| Achat d'un détaillant à un ordre livré | `detaillants` de la ville | vendeur (via ordre) |
| Vente aux habitants | ménages | `detaillants` de la ville |
| Marge reversée | `detaillants` de la ville | ménages |
| Capital de départ (joueur, PNJ), don de l'admin | `creation` | bénéficiaire |
| Faillite PNJ : dettes | `faillites` | entreprise |
| Virement entre entreprises d'un joueur | entreprise | entreprise |
| Frais de création d'entreprise | entreprise | ménages de la ville du siège |

**Invariant** : la somme de tous les soldes (entreprises, ménages, comptes système, dont `creation` négatif de tout ce qui a été créé) est **exactement nulle**, en centimes entiers, à tout instant ; vérifiée par un test de CI et dans chaque rapport de simulation.

### Intelligences des PNJ (variables « PNJ »)

1. **Ressources** : un PNJ à bâtiments publie des ordres de vente de sa production (prix = coût de revient × (1 + marge visée), ajusté par son stock et l'âge de l'ordre, plancher à la marge minimale) et achète ses entrées en répondant aux ordres les moins chers de son rayon, ou en créant des ordres d'achat ; un PNJ de type `commerce` achète pour revendre. 2. **Véhicules** : achète si l'utilisation lissée dépasse un seuil, revend si l'inactivité dépasse un seuil après un délai minimal de détention, avec une trésorerie minimale, dans les limites du type. 3. **Transport** : répond aux ordres de transport ouverts du rayon, en choisissant le meilleur profit par heure (coût estimé : carburant, retour à vide), avec marge minimale, parcours à vide maximal et nombre d'ordres évalués par décision.

### Prix et traçabilité

Chaque quantité de ressource d'un stock conserve son coût unitaire décomposé (achat brut, transport, production) ; prix conseillé = somme × (1 + `economie.marge_conseillee`). Prix de référence par ressource et par ville : médiane des derniers échanges (fenêtre `economie.fenetre_reference`) ou des ordres ouverts, repli sur le prix de base.

### Mécanismes supprimés (liste exhaustive)

**Code** (fichier → remplacement, voir le tableau du plan dans `docs/avancement-prompt-14.md`) : marché de ville anonyme (`marche.ts`, `Marche`, `Etat.marches`, bilans par marché), `stockCible`, `prixCible`, `stockPourPrix`, `fixerPrix`, courbe de prix à deux pentes (`shared/marche.ts`, `CourbePrix`), impact des transactions sur le prix (`devisTransaction`, `impactCamionMedian`), reste du monde gratuit (importation et exportation sans contrepartie), producteurs à la marge (`Producteur`, `Etat.producteurs`, capacité, investissement, désinvestissement), négociants arbitragistes et leur flotte endogène (`negociants.ts`, flotte cible, répartiteur central, faillite de négociant), croissance des villes (`population.ts` dynamique), fondations automatiques d'entreprises, références structurelles de flux (`flux`, demande structurelle), entrepôt spécifique (`Entrepot`, loyer d'entrepôt : remplacé par un type de bâtiment), `ordres.ts` d'ordres de véhicules fondés sur les marchés, achats et ventes instantanés des joueurs (`acheterVers`, `vendreDepuis`), diagnostic et métriques du banc fondés sur les marchés, anciens critères de banc v1 à v3, scripts `labo-flux`, `labo-flux-bloque`, `labo-p3`, `labo-p5`, `chocs`, `chaud`, `charge` si fondés sur l'ancien modèle.

**Variables** : catégorie économie : `economie.jours_couverture`, `sensibilite_prix`, `sensibilite_loin`, `zone_douce`, `prix_min`, `prix_max`, `prix_import`, `debit_import`, `prix_export`, `debit_export`, `stock_cible_min`, `poids_offre`, `volatilite_demande`, `choc_frequence`, `choc_intensite`, `choc_duree` ; production : toute la catégorie sauf ce que le catalogue remplace (`production.*` : `batiment_stock_*`, `batiment_revente`, `periode_decision`, `marge_capacite`, `salaire_niveau1` à `3`, `seuil_*`, `taux_*`, `capacite_max`, `capacite_min`, `stock_max`, `marge_arret`, `marge_pleine`, `charges_fixes`, `lissage_marge`) ; population : `croissance_active`, `taux_croissance_max`, `taux_declin_max`, `seuil_satisfaction`, `sensibilite_croissance`, `lissage_jours`, `plafond_*`, `plancher_*` ; entreprises : `capital_jours`, `reserve_jours`, `part_prelevement`, `memoire_faillite_jours`, `grandes_part`, `sites_max`, `proprietaire_existant`, `entree_*`, `montee_jours`, `creation_*`, `taille_*` ; transport : `vitesse_*`, `capacite_*`, `cout_km_*` (remplacés par le catalogue et `transport.cout_distance`), `frais_fixes`, `delai_transbordement`, `valeur_temps`, `flotte_*`, `marge_min`, `part_comblee`, `reserve_origine`, `lot_min`, `capacite_liaison_*` (conservées si l'infrastructure de routes les utilise), `camion_*` (remplacés par le catalogue), `negociants_*`, `periode_decision`, `utilisation_attendue`, `ordres_max` ; sociétés : `entrepot_*` ; système : `diffusion_marches`, `negociants_affiches`. **Presets** : `Croissance des villes`, `Économie calme`, `Économie tendue` (reconstruits sur les nouvelles variables). **Tests** : `negociants.test.ts`, `profondeur.test.ts` (parties marché), `population.test.ts` (croissance), `production.test.ts`, `entreprises.test.ts`, `chocs.test.ts`, `rythme.test.ts` (si fondés sur l'ancien modèle), `marche.test.ts` partagé, parties de `joueurs.test.ts`, `bench.test.ts` et `api.test.ts` liées au marché. **Pages de wiki** : courbe de prix, stock cible et jours de couverture, reste du monde, seuils d'importation et d'exportation, négociants, croissance des villes, fondation d'entreprises, entrepôts, achat et vente au marché.

**Notions bannies** du code, des textes, libellés, documents : stock de marché, courbe de prix, jours de couverture, seuil d'importation ou d'exportation, reste du monde gratuit, négociant arbitragiste, flotte cible, répartiteur central, croissance des villes, fondation automatique. (Contrôlé par un test de CI à l'étape 7.)

### Nouvelles variables (registre)

`production.taux_personnel_min`, `population.part_active`, `population.epargne`, `population.satisfaction_lissage`, `economie.marge_conseillee`, `economie.fenetre_reference`, `economie.sequestre_part` (50 %), `economie.ordre_duree`, `economie.ordre_transport_duree`, `transport.cout_distance`, `exterieur.frais_vente`, `exterieur.frais_achat`, `entreprises.faillite_jours`, `entreprises.capital_relance`, `entreprises.revente_part`, `entreprises.capital_depart_pnj`, `societes.*` conservées (`creation_cout`, `frais_jour`, `capital_depart`, `faillite_jours`, `capital_faillite`, `historique_max`), `pnj.ressources.*` (marge visée, marge minimale, vitesse de prix, durée de vie d'un ordre, couverture, part de trésorerie engageable, taille d'ordre, rayon, fréquence), `pnj.vehicules.*` (seuil d'achat, seuil de revente, délai de détention, trésorerie minimale), `pnj.transport.*` (marge minimale, rayon, parcours à vide maximal, ordres évalués, coût du retour à vide). Les valeurs par défaut sont plausibles, non équilibrées.

### Version du snapshot

Schéma **12 sans migration** (exception explicite de l'utilisateur à la règle des migrations : aucune partie active). Un snapshot d'une autre version est **refusé** avec le message « Sauvegarde d'une ancienne version du jeu (version N) : elle ne peut pas être chargée par ce modèle économique. » ; le serveur démarre alors un **monde neuf** depuis la graine configurée. La table des comptes de connexion est conservée.

### Coût de calcul attendu

Par tick : un passage sur les bâtiments actifs (O(bâtiments)) pour les cycles, un passage sur les véhicules en mouvement, puis seulement les acteurs dont c'est la phase ; les ordres ouverts sont indexés par (ville, ressource) ; une réponse ou un parcours de PNJ examine au plus `pnj.*.ordres_evalues` ordres. Aucun rapprochement global quadratique. Cible : ≤ 1,5 s de calcul par jour de jeu sur le monde par défaut.

### Critères de viabilité de la barrière 4 (fixés AVANT toute mesure, non fins)

Ces critères vérifient la **mécanique**, pas l'équilibrage ; chacun est mesuré sur chaque graine (2 graines, 30 jours de jeu depuis le jour 0) :

| N° | Critère | Seuil |
| --- | --- | --- |
| 1 | Argent conservé : somme de tous les soldes en centimes, à chaque rapport | exactement égale à la valeur attendue (nulle) |
| 2 | Aucun plantage, aucune exception, aucun solde non entier | 0 |
| 3 | Au moins une chaîne complète observée dans la trace : production → ordre de vente → réponse → transport → livraison → détaillant → habitants | ≥ 1 |
| 4 | Chaque classe de ressource (brute, intermédiaire, finie) produite et consommée au moins une fois | oui |
| 5 | Les habitants reçoivent des ressources (quantité consommée > 0 pour au moins une ressource dans au moins 3 villes) | oui |
| 6 | Pas de stagnation totale : nombre d'ordres exécutés > 0 sur les 10 derniers jours et au moins un cycle de production terminé par jour en moyenne | oui |
| 7 | Aucun ordre bloqué : aucun ordre en état intermédiaire plus de `economie.ordre_transport_duree` + 1 jour | 0 |
| 8 | Aucun prix de référence non fini, négatif ou nul ; aucun stock négatif | 0 |
| 9 | Déterminisme : deux exécutions de la même graine donnent le même empreinte d'état | identique |

Les écarts de **réglage** (prix, marges, chômage, satisfaction partielle) ne bloquent pas la barrière : ils sont consignés dans `docs/equilibrage-notes.md`.

## Transport et logistique

Un véhicule est un objet physique qui se trouve en un point du graphe, porte une cargaison limitée et suit une liste d'ordres (aller à A, charger, aller à B, décharger). Le joueur décide, le véhicule met le temps qu'il faut.

| Mode | Capacité (camion = 1) | Vitesse (camion = 1) | Coût au km (camion = 1) | Contrainte |
| --- | --- | --- | --- | --- |
| Camion | 1 | 1 | 1 | Réseau routier d'une masse terrestre |
| Cargo maritime | 50 | 0,6 | 0,15 par unité transportée | Ports uniquement, file de chargement |
| Avion-cargo | 4 | 8 | 12 | Aéroports uniquement, volumes faibles |

Les valeurs sont des ordres de grandeur à calibrer par simulation : l'important est que chaque mode gagne dans un cas précis (le cargo pour le volume, l'avion pour l'urgence, le camion pour la souplesse).

- **Coûts réels** : carburant (un bien acheté sur le marché), salaire du conducteur, amortissement du véhicule.
- **Goulots physiques** : un port ou un aéroport charge un volume limité par jour, donc des files, et une raison de choisir un autre port.
- **Entrepôts** : stockage par ville avec un loyer, pour attendre le bon prix.
- **Visibilité** : le joueur voit tous les véhicules en mouvement sur la carte : les siens de façon marquée, ceux des autres joueurs (position, direction, propriétaire) de façon moins marquée, et les flux des transporteurs PNJ de façon discrète. La cargaison, les ordres et la destination des véhicules des autres joueurs restent privés ; le joueur voit seulement ce qui se voit d'un camion qui roule (position, direction, propriétaire, société).
- **Pas d'aléas en V1** : ni panne, ni vol, ni douane.

## Entreprises et production

Un joueur peut créer autant de sociétés qu'il le souhaite. La première société est offerte ; les suivantes ont un coût de création ponctuel et un coût récurrent, à équilibrer. Chaque société possède sa trésorerie, ses véhicules, ses entrepôts et ses bâtiments de production. Monter une société de production, c'est acheter un bâtiment dans une ville, l'approvisionner et vendre ce qu'il fabrique.

| Bâtiment | Transforme | Où le construire |
| --- | --- | --- |
| Mine, ferme, puits, scierie | Rien → matière première | Sites de ressources |
| Usine intermédiaire | Matières premières → intermédiaires | Villes et grandes villes |
| Usine d'assemblage | Intermédiaires → biens finis | Grandes villes, mégalopole |
| Magasin | Biens finis → vente aux consommateurs | Toute ville |
| Entrepôt | Stockage | Toute ville |

- **Production** : une recette, un volume par jour, des intrants à livrer. Sans intrants, le bâtiment s'arrête.
- **Main-d'œuvre abstraite** : un coût salarial journalier lié à la ville, sans gestion d'employés individuels en V1.
- **Finances** : une trésorerie, un compte de résultat simple, une valeur nette. Si la trésorerie reste négative trop longtemps, les actifs sont vendus de force.
- **Pas d'abandon du joueur en faillite** : il repart avec un petit capital pour éviter l'exclusion d'un ami du jeu.

## Code, variables et page admin

Le jeu est piloté par des données, pas par des constantes dans le code : c'est ce qui permet de l'équilibrer sans toucher au code.

- **Registre unique de variables** : chaque variable de jeu est déclarée une seule fois (identifiant, libellé français, catégorie, type, unité, minimum, maximum, valeur par défaut, description) et sérialisée en JSON. Aucun nombre magique dans la simulation.
- **État entièrement sérialisable** : l'état du monde se réduit à des données (un snapshot JSON), sans objet caché ni état implicite. Le schéma est versionné, avec des migrations.
- **Rigueur de code** : typage strict, petits modules testés, simulation sans effet de bord.
- **Variables validées** : types et bornes sont vérifiés au chargement et à chaque modification.

La page admin règle chaque variable, rangée par catégorie :

| Catégorie | Exemples |
| --- | --- |
| Économie | Élasticité de la demande, bornes de prix, vitesse de réaction des prix |
| Population | Taille des villes, panier de consommation |
| Production | Rendements, durées, salaires abstraits |
| Transport | Vitesse, capacité, coût au kilomètre, frais de port |
| Sociétés | Coût de création, coûts récurrents |
| Système | Durée d'un tick, fréquence des sauvegardes |

- **Tri et recherche** : filtre par catégorie, recherche par nom, valeur courante affichée à côté de la valeur par défaut et des bornes.
- **Historique** : chaque modification est tracée (quand, ancienne et nouvelle valeur). Toute modification s'applique au tick suivant, sauf pour une variable dont le changement à chaud casserait la simulation : elle est marquée et ne prend effet qu'au redémarrage.
- **Presets** : enregistrer l'état actuel, charger, dupliquer et comparer des jeux de valeurs (par exemple « économie calme » et « économie tendue »).
- **Comptes et serveur** : création et désactivation des comptes joueurs, état du serveur (tick courant, dernier snapshot). Le compte admin peut aussi jouer et se donner de l'argent à volonté, pour tester l'équilibrage.

### Comptes, persistance et administration (prompt 3)

Les noms de variables, de routes et de tables sont les identifiants du code ; les valeurs chiffrées ci-dessous sont des variables de la catégorie Système.

**Boucle du serveur.** Le serveur appelle le moteur une fois par `systeme.duree_tick` secondes (60), alignées sur l'horloge réelle (minute pleine). À chaque tick il relit le registre : une modification de variable s'applique donc au tick suivant. Les variables « redémarrage requis » (`monde.*`, `systeme.duree_tick`, `systeme.port`) gardent la valeur de la partie en cours ; l'admin les signale « prise en compte au redémarrage » tant qu'elles diffèrent, et elles s'appliquent au prochain démarrage du serveur ou à la prochaine nouvelle partie. Une erreur dans un tick est journalisée, le monde revient à son état d'avant le tick, le tick est sauté et le serveur continue. Si le serveur a été bloqué ou le PC mis en veille (plus de 3 périodes sans tick), l'horloge de jeu est recalée sur l'instant présent sans rattraper les ticks manqués.

**Démarrage.** Le serveur charge le dernier snapshot valide et recale l'horloge ; sans snapshot, il crée le monde depuis `monde.graine` et l'enregistre. Il charge aussi les valeurs de variables enregistrées (une valeur devenue invalide est ignorée et signalée, le serveur démarre quand même).

**Persistance** (SQLite, fichier `data/magnatte.db`, voir `docs/decisions/004`). Snapshots du monde toutes les `systeme.frequence_sauvegarde` minutes (`systeme.snapshots_conserves` gardés), journal des événements (variables, comptes, actions admin, erreurs), historique des variables, comptes, sessions, presets enregistrés ; copie datée de la base toutes les `systeme.frequence_copie_base` heures (`systeme.copies_conservees` gardées, dans `data/sauvegardes/`). Toutes les écritures composées sont transactionnelles : après un arrêt brutal, la base est dans l'état du dernier snapshot, et les comptes, variables et presets sont intacts. La copie hors du PC reste manuelle.

**Comptes** (voir `docs/decisions/005`). Nom d'utilisateur (3 à 32 caractères, unique sans tenir compte de la casse), mot de passe haché (scrypt), rôle joueur ou admin, actif ou désactivé. Pas d'inscription libre : l'admin crée les comptes, les désactive et réinitialise les mots de passe ; chacun change le sien. Au premier lancement, aucun compte n'existe : le serveur affiche dans sa console (et dans la fenêtre du lanceur) un code d'initialisation à usage unique, à saisir sur la page d'accueil pour créer l'admin ; le code devient invalide dès l'usage. Connexion par cookie de session (`HttpOnly`, `SameSite=Strict`, durée `systeme.duree_session`), le WebSocket exige une session valide, les échecs de connexion et les créations sont limités en débit (messages en français, identiques que le nom existe ou non).

**Page admin** (`/#/admin`, réservée aux admins, refus aussi côté serveur) :
- *Variables* : toutes les variables (plus de 250), groupées par catégorie puis par famille (« Prix de base »…) puis par bien, groupes repliables, recherche, filtres « modifiées » et « redémarrage requis », valeur courante, défaut, bornes, unité, indicateurs, remise au défaut, validation serveur avec messages clairs.
- *Historique* : qui, quand, ancienne et nouvelle valeur, origine (modification, défaut, preset), filtrable par variable et par auteur.
- *Presets* : un preset est un jeu complet de valeurs (une variable absente d'un preset reprend son défaut au chargement). Les presets d'usine sont les fichiers du dossier `presets/` (lecture seule) ; les autres sont enregistrés en base (enregistrer l'état courant, charger, dupliquer, supprimer). Comparaison de deux presets, ou d'un preset et de l'état courant, avec la liste des différences.
- *Comptes* : création, désactivation et réactivation, réinitialisation de mot de passe (le dernier admin actif ne peut pas être désactivé).
- *Serveur* : tick courant, heure de jeu, dernier snapshot, taille de la base, durée moyenne d'un tick, ticks en erreur, joueurs connectés ; actions « forcer un snapshot », « créer une sauvegarde » et « nouvelle partie » (nouvelle graine facultative ; exige la saisie de la phrase `NOUVELLE PARTIE` ; une copie de la base est faite avant, et la nouvelle partie prend en compte toutes les variables, « redémarrage requis » comprises).
- *Monde* : liste des lieux avec stocks, prix, prix de base et écart par bien, pour vérifier l'effet des variables (aperçu en lecture seule ; la carte graphique est dans le jeu depuis le prompt 4).
- *Sociétés* (prompt 4) : liste des sociétés avec propriétaire, trésorerie, valeur nette et nombre de camions. Le compte admin joue comme les autres et se donne de l'argent depuis l'onglet Société du jeu (montant libre, journalisé).

## Wiki en jeu

Le wiki est présent dès la V1, accessible depuis le client sur PC et mobile, et explique chaque système du jeu à tous les joueurs. Ses pages sont générées, pas écrites en dur : elles lisent les valeurs en direct.

- **Pages de données** : biens, recettes, véhicules, bâtiments, villes, modes de transport. Chaque valeur vient du registre de variables : si l'admin change un coût, le wiki l'affiche aussitôt.
- **Pages de systèmes** : formation des prix, transport, sociétés, coûts. Le texte est un gabarit dont les chiffres sont des champs liés aux variables.
- **Ergonomie** : index par thème, recherche, liens entre pages (un bien renvoie à ses recettes et à ses lieux de production), mise en page lisible sur téléphone.
- **Contenu séparé du code** : les textes d'explication vivent dans des fichiers versionnés dans le dépôt.

**Réalisation (prompt 4).** Les textes de systèmes (bien démarrer, formation des prix, acheter et vendre, transport, camions, sociétés) sont des gabarits dans `packages/shared/src/wiki/contenu.json` : `{{identifiant.de.variable}}` est un champ lié, affiché avec sa valeur courante et son unité, `[[page|libellé]]` un lien. Un test vérifie qu'aucun chiffre n'est écrit dans ces textes et que chaque champ et chaque lien existe. Les pages de données (biens, recettes, modes de transport, villes et sites) sont générées par `genererWiki` depuis le registre, les fichiers de données et la carte : un bien renvoie à ses recettes, aux recettes qui l'utilisent et à ses lieux de production ; une ville renvoie à ce qu'elle produit. Le client relit les valeurs (`GET /api/wiki`, tous les joueurs connectés, sans la catégorie Système) à chaque ouverture d'une page : une modification faite dans l'admin s'y voit aussitôt. Index par thème, recherche plein texte, mise en page de téléphone ; aucun prix de marché en direct.

## Architecture technique

```
Navigateur (PC, mobile, PWA)
   │  HTTPS, WebSocket
Cloudflare (tunnel sortant)
   │
┌──┴─ PC personnel (s'il s'éteint, le monde s'arrête) ─────────────┐
│ cloudflared                                                       │
│    │ trafic du jeu                                                │
│ Serveur de jeu (API, WebSocket, comptes, validation des ordres)   │
│    │ ordres et état du monde                                      │
│ Moteur de simulation (module pur, déterministe, 1 tick/minute)    │
│    │ écriture périodique                                          │
│ Base de données et sauvegardes (SQLite, snapshot + journal)       │
└───────────────────────────────────────────────────────────────────┘
GitHub (CI : lint, tests, test de simulation) ──► script de déploiement sur le PC
```

Le navigateur n'envoie que des ordres ; le serveur les valide, la simulation les applique et tout est écrit en base. La simulation ne connaît ni le réseau ni l'interface, ce qui permet de la tester seule et d'écrire le moteur avant le client.

| Couche | Choix proposé | Raison |
| --- | --- | --- |
| Langage | TypeScript partout, sauf les lanceurs Windows en Go | Un seul langage à relire pour le jeu ; Go produit de petits `.exe` autonomes |
| Simulation | Paquet pur partagé dans un monorepo | Testable sans serveur, rejouable avec une graine |
| Serveur | Node.js, WebSocket pour le temps réel | Suffisant pour 20 joueurs et 360 marchés |
| Base de données | SQLite en mode journal | Un fichier, sauvegarde simple, aucun service à installer |
| Client | Interface web responsive, carte en SVG ou Canvas, installable (PWA) | Un code pour PC et mobile, notifications push |
| Qualité | Tests unitaires + test de simulation en CI | Protège l'équilibre de l'économie à chaque changement |

## Hébergement, accès et sécurité

Le serveur tourne sur un PC personnel, exposé à Internet uniquement par un tunnel Cloudflare sortant : aucun port ouvert sur la box, aucune IP publique à gérer.

- **Tunnel** : `cloudflared` relie le serveur local à Internet par le tunnel gratuit de Cloudflare, sans compte ni nom de domaine. L'adresse est aléatoire et change à chaque lancement : il faut donc repartager le lien aux joueurs. Les WebSockets passent par le tunnel (vérifié au prompt 1).
- **Accès sur invitation** : seuls les proches invités se connectent. Les comptes sont gérés par le jeu et créés depuis la page admin, sans dépendre de Cloudflare Access. Comme le tunnel expose le serveur dès le premier lancement, le compte admin ne peut être créé qu'avec le code d'initialisation affiché dans la console du serveur.
- **Serveur autoritaire** : le client n'envoie que des intentions (acheter, partir, construire). Le serveur valide tout, donc aucune triche possible côté navigateur.
- **Protection de base** : limitation de débit (connexions, code d'initialisation, créations de comptes), mots de passe hachés, sessions en cookie `HttpOnly`/`SameSite=Strict`, contrôle de l'origine des requêtes, validation de toute entrée côté serveur, aucune donnée personnelle hors pseudo.
- **Sauvegardes** : instantané de la base chaque heure et copie quotidienne hors du PC (disque externe ou stockage cloud privé), avec test de restauration.
- **PC éteint ou en veille** : après un arrêt ou un crash, la simulation reprend normalement au rallumage, sans rattraper le temps perdu : les ticks manqués sont sautés. Le monde est donc continu pour les joueurs, mais pas garanti à 100 %. Parades : PC dédié, veille désactivée, redémarrage automatique du service, onduleur si possible.

**Deux lanceurs Windows** sont livrés dans le dossier du projet, générés par Claude Code dès le premier prompt :

- **Lanceur du jeu** : un clic télécharge les dépendances manquantes, démarre le serveur et ouvre le navigateur sur le jeu.
- **Lanceur du tunnel** : un second exécutable crée le tunnel Cloudflare gratuit et affiche l'adresse à partager.

Les lanceurs sont écrits en Go, s'appuient sur le code source du dépôt à côté d'eux, utilisent le port 3000 par défaut (`MAGNATTE_PORT` pour le changer), et ne sont pas signés : Windows peut afficher un avertissement au premier lancement.

## Workflow de développement avec l'IA

Le dépôt GitHub est la source de vérité : le code, ce design doc exporté en Markdown, et un fichier `CLAUDE.md` qui donne à Claude Code les règles du projet. Chaque prompt de la roadmap suit la même boucle courte.

1. Un prompt décrit une tranche cohérente (simulation, serveur et interface d'une fonction, jouable de bout en bout quand c'est possible).
2. Claude Code lit `CLAUDE.md` et le design doc, écrit le code et les tests, puis pousse directement sur `main`.
3. La CI GitHub Actions lance lint, tests unitaires et le test de simulation (métriques de stabilité).
4. Tu relis le résultat et tu joues.
5. Pour mettre à jour le PC serveur, tu récupères `main` (`git pull`) et tu relances le lanceur du jeu, qui reconstruit ce qui a changé.

**Règles du projet pour `CLAUDE.md`**

- La simulation est un module pur et déterministe, sans accès réseau, horloge ni aléatoire non seedé.
- Aucune valeur d'équilibrage en dur : toute variable est déclarée dans le registre de variables sérialisées (voir la section dédiée).
- Toute règle de jeu nouvelle ajoute un test et une ligne dans ce design doc.
- Les décisions d'architecture sont notées en quelques lignes dans `docs/decisions/`.

Le point clé est le test de simulation : avec une économie émergente, une modification anodine peut dérégler le monde, et seul un test automatique le détecte avant les joueurs.

## Roadmap des prompts

La roadmap tient en 6 prompts pour la V1, puis 8 prompts pour la V2 à envoyer à Claude Code, dans l'ordre des dépendances : on construit d'abord ce qui se teste sans interface, puis ce qui se voit. Aucune date : un prompt est terminé quand sa vérification passe.

Chaque prompt est gros, donc il suit la même boucle : contexte (`CLAUDE.md` et la section concernée de ce doc), code et tests par étapes, push direct sur `main`, CI verte, relecture. Aucune étape d'approbation : Claude Code décide, note ses choix et te les rend dans son compte rendu. Entre deux prompts, tu joues et tu notes ce qui cloche : ces notes démarrent le prompt suivant.

### Prompt 1 – Fondations et lanceurs (fait, vérifié sous Windows)

- **Contenu** : monorepo TypeScript (simulation, serveur, client, partagé), lint, tests, CI GitHub Actions, `CLAUDE.md` ; registre de variables sérialisées (champs, validation, presets) ; serveur et client minimaux avec WebSocket ; deux exécutables Windows, le lanceur du jeu (dépendances, serveur, navigateur) et le lanceur du tunnel Cloudflare gratuit.
- **Vérification** : un double-clic ouvre le jeu dans ton navigateur ; le lanceur du tunnel donne une adresse que deux proches ouvrent sur mobile ; la CI est verte.

### Prompt 2 – Noyau de simulation (fait, vérifié par tests et banc d'essai)

- **Contenu** : carte fictive générée à partir d'une graine (graphe, villes, ports, aéroports, sites de ressources), environ 30 biens et leurs recettes lus depuis le registre, horloge à l'heure de Paris, marchés locaux à prix dérivé du stock, acteurs PNJ (consommateurs, producteurs, transporteurs), snapshot sérialisable et reprise sans rattrapage ; banc d'essai accéléré avec métriques et rapport en CI.
- **Vérification** : 1 an de jeu simulé stable sur plusieurs graines (pas de famine, prix dans les bornes) ; un arrêt puis une reprise donnent un état cohérent.

### Prompt 3 – Comptes, admin et persistance (fait, vérifié par tests et par un arrêt brutal réel)

- **Contenu** : branchement du moteur au serveur (1 tick par minute de jeu, reprise sans rattrapage) ; comptes gérés par le jeu (joueur et admin), persistance SQLite (snapshots, journal, sauvegardes, reprise après crash) ; page admin des variables (environ 250 variables : tri par catégorie, recherche, historique, presets, application au tick suivant sauf variables marquées « redémarrage ») ; gestion des comptes et état du serveur.
- **Vérification** : modifier une variable change la simulation au tick suivant ; couper le serveur en plein tick, il reprend normalement.

### Prompt 4 – Premier jeu jouable (fait, vérifié par tests et en navigateur mobile)

- **Contenu** : protocole client-serveur (le client envoie des intentions, le serveur valide) ; les actions des joueurs entrent dans le moteur comme des commandes traitées au début d'un tick (état joueur dans le snapshot) ; client PC et mobile avec carte 2D, fiche de ville et marché local ; achat et vente avec impact immédiat sur le prix (pas de quantité illimitée au même prix) ; camions loués ou achetés, ordres de transport, la marchandise voyage dans le véhicule (pas de stockage sans véhicule avant les entrepôts du prompt 5) ; trésorerie ; première société offerte avec capital de départ (variable) ; commande admin pour se donner de l'argent ; wiki en jeu généré depuis le registre de variables et les données.
- **Vérification** : un joueur réalise un profit réel de A vers B sur mobile ; changer une variable dans l'admin change la valeur affichée dans le wiki.
- **Réalisé** : voir « Joueurs, véhicules et transactions (prompt 4) ». Valeurs par défaut des nouvelles variables (capital 20 000, location d'un camion 250 par jour, achat 15 000, entretien 40 par jour) posées à l'œil, sans session de simulation : à régler depuis l'admin avec de l'argent illimité.

### Prompt 5 – Observatoire, carte et interface diégétique (fait, vérifié par tests et en navigateur)

- **Contenu** : interface diégétique renforcée (le joueur utilise une application de négoce : terminal de marché, tableau de bord, vocabulaire et habillage de l'application) ; outils d'analyse manuels : historique des prix par ville et par bien en graphiques, indices de prix (panier, par catégorie, par ville), bilans d'import et d'export du reste du monde, flux de marchandises entre villes, offre, demande, production et stock par bien, classements de villes ; carte plus crédible (continents, côtes, océan, relief léger, routes, mers et lignes aériennes lisibles) ; affichage des flux PNJ discrets en plus des camions du joueur.
- **Vérification** : sur mobile, le joueur ouvre un bien, voit son prix sur 30 jours dans plusieurs villes, l'indice du panier, les flux d'import et d'export, et repère une opportunité sans passer par le comparateur ; la carte montre deux masses terrestres, l'océan et les flux.
- **Réalisé** : voir « Observatoire, carte et interface diégétique (prompt 5) » et `docs/decisions/009` à `011`.

### Prompt 6 – Fin de la V1 : ergonomie PC, profondeur et mise en jeu (fait)

Dernier prompt de la V1, qui regroupe les retours après le prompt 5 et les deux prompts restants. Il avance par étapes poussées une à une (si le temps manque, on coupe par la fin et on le note).

- **Contenu** :
  - *Ergonomie* : carte à continents lissés et plus jolie ; page Analyses condensée sur PC (plusieurs graphiques visibles à la fois, peu de défilement vertical) ; fiche de ville dense sur PC (tous les biens visibles d'un coup, mini-tendances, informations d'analyse de base, opportunités depuis cette ville).
  - *Profondeur* : sociétés supplémentaires (coût de création et coût récurrent), entrepôts, bâtiments de production, recettes et salaires abstraits ; file d'ordres des véhicules ; ports et cargo avec files de chargement ; aéroports et avion-cargo ; carburant comme bien consommé par les véhicules ; réglage des coûts pour que chaque mode gagne dans un cas ; pages de wiki correspondantes.
  - *Mise en jeu* : chocs d'offre régionaux ; notifications et alertes de prix ; classement par valeur nette ; accueil des nouveaux joueurs ; limite globale de débit par adresse ; journal des actions pour ne perdre aucune action après un crash ; sauvegarde téléchargeable et test de restauration ; redémarrage automatique du serveur par le lanceur ; équilibrage grossier (une seule session de simulation de 15 minutes maximum, résultats dans `docs/equilibrage-notes.md`).
- **Vérification** : sur PC (1280 × 720), la fiche de ville et chaque écran d'Analyses tiennent sans défilement vertical long ; une chaîne complète du minerai au produit fini est rentable ; chaque mode de transport gagne dans au moins un cas ; un arrêt brutal ne fait perdre aucune action de joueur ; la CI est verte.
- **Réalisé** : voir « Profondeur… (étape B) » et « Mise en jeu… (étape C) ». Ergonomie : carte à côtes lissées (champ de bruit fractal contouré, `carte-geo.ts`), tableau de bord d'Analyses en panneaux repliables sur PC (≥ 1024 px, onglets sur mobile), fiche de ville en tableau dense avec mini-courbes et analyse de base (`/api/stats/ville`), flotte et société en colonnes. Équilibrage : voir `docs/equilibrage-notes.md`.
- **Reporté** : magasin (pas de règle distincte de la vente directe), notifications push du navigateur, lien entre le coût des transporteurs PNJ et le carburant, bot d'arbitrage du banc d'essai, redimensionnement libre des panneaux (repli seulement).

### Prompt 7 – V2 : fondations (rythme, prix directs, entreprises simulées, annuaire) (fait, avec réserve : négociants désactivés par défaut) (fait, négociants non activés par défaut)

- **Contenu** : pas d'une minute avec décisions étalées par acteur ; prix fonction directe du stock, sans lissage ; référence de demande structurelle ; stocks multipliés (environ ×10, critère « un camion plein = 1 à 3 % du prix d'un marché moyen ») ; producteurs simulés devenus entreprises avec propriétaires fictifs, trésorerie, faillite et remplacement ; transporteurs simulés devenus négociants-transporteurs avec véhicules individuels et mêmes commandes que les joueurs ; annuaire des entreprises ; application « Entreprises » dédiée (sociétés, entrepôts, production, annuaire) ; une session d'équilibrage de 15 minutes.
- **Vérification** : le monde reste stable (pas de famine, pas de vague de faillites) ; un camion plein ne déplace le prix que de quelques pour cent ; l'annuaire liste les entreprises simulées et celles des joueurs sans révéler leur trésorerie ; la CI est verte.
- **Réalisé** : voir « V2 : fondations ». **Repris au prompt 8** : politique des négociants, courbe de prix, fondation dans de nouvelles villes, croissance de la population.

### Prompt 8 – V2 : stabilisation puis croissance des villes (livré, avec réserves : négociants et croissance désactivés par défaut) (fait, avec réserves : négociants et croissance désactivés par défaut)

- **Étape 1 – stabilisation** : courbe de prix moins explosive sur les marchés minces ; politique des négociants qui anticipe les livraisons des autres, évalue sa marge attendue et ne ruine pas les petites sociétés ; diagnostic des faillites ; activation des négociants par défaut et suppression de l'ancien répartiteur si les critères sont atteints ; script `npm run ci` ; une session d'équilibrage de 15 minutes.
- **Étape 2 – croissance** (seulement si l'économie de l'étape 1 est stable) : population des villes devenue un état qui évolue lentement selon la satisfaction des besoins, avec plafonds, vitesse limitée et coupe-circuit ; installation de nouvelles entreprises simulées là où la demande n'est pas couverte ; critères de stabilité dans le banc d'essai ; une session d'équilibrage dédiée de 15 minutes.
- **Vérification** : avec les négociants, pas de famine, faillites bornées, flotte stable, prix non collés aux bornes ; sur un an simulé, aucune ville n'explose ni ne s'effondre et la production locale suit la croissance par des entreprises réelles ; la CI est verte à chaque push.

### Prompt 9 – V2 : refonte des IA économiques (diagnostic puis reconstruction) (livré avec réserves : voir « V2 : refonte des IA économiques » et le prompt 10)

- **Contenu** : comprendre pourquoi les acteurs simulés échouent par un laboratoire de diagnostic et des mesures fiables (`docs/analyse-ia-economique.md`), puis reconstruire ce qui devait l'être (décisions 026 à 030) : fret commun des négociants, flotte et fondations endogènes, carburant dimensionné sur la demande des véhicules, reste du monde ancré sur des prix, règle unique d'entrée des producteurs.
- **Vérification** : avec les négociants, faillites sans cycle de fondations, carburant sans importation durable ni prix collé au plafond, prix non collés aux bornes sur les marchés ordinaires ; état de la croissance des villes dans `docs/equilibrage-notes.md` ; la CI est verte.

### Prompt 10 – V2 : fiabiliser l'économie simulée (livré avec réserves : barrières 0 et 1 franchies, barrière 2 non franchie)

- **Réalisé** : instruments (cycle de vie des producteurs, marge et utilisation par bien, temps des véhicules, marchés importateurs), arrêt anticipé du banc (`--arret-si`), diagnostic complet (`docs/analyse-producteurs-flotte.md`), production à la marge avec charges fixes (décision 031), flotte réglée sur l'inactivité mesurée avec bande morte (décision 032). Faillites de producteurs : 0 sur 3 graines (31, 25, 29 avant). Flotte stable (variation 0 % sur le dernier tiers).
- **Reste** : importations d'un bien sur une masse terrestre à producteur unique (blé de la graine 3 à 15 %), carburant localement cher sur la graine 1, rentabilité des négociants de la graine 3 ; barrières 3 à 6 non commencées (voir `docs/equilibrage-notes.md`). La croissance des villes reste désactivée par défaut.


### Prompt 11 – V2 : terminer la fiabilisation (flux bloqué, flotte, croissance) avec barrières et budget réduit (livré avec réserves : barrière 2 non franchie, voir le prompt 12)

- **Contenu** : trouver pourquoi le flux d'un bien à producteur unique ne démarre pas malgré une affaire acceptée au laboratoire (blé de la graine 3, carburant de la graine 1), le corriger ou reconstruire le mécanisme ; franchir la barrière 2, puis les barrières 3 (flotte, arbitrage), 4 (croissance des villes), 5 (validation finale et chocs) et 6 (finition, renommage fluxPnj / hist_flux). Budget de simulation réduit à 30 minutes au total grâce à un point de départ chaud, des durées intermédiaires courtes et l'arrêt anticipé.
- **Vérification** : pas d'importation durable sur les masses terrestres à producteur unique, flotte stable, croissance des villes sans explosion du nombre d'entreprises, retour à la normale après chocs, CI verte.
- **Livré (partiellement, 30 minutes de simulation autorisées, environ 11 consommées)** : correctif d'affichage de l'onglet Analyse et du tableau de bord (règles CSS `.vue:has(.chiffres)` qui s'appliquaient aussi à l'observatoire) ; **cause du flux bloqué trouvée et corrigée** (budget d'évaluations d'un camion épuisé par des offres que le classement approché surestime, mémoire des refus du tick : décision 033, section « Flux bloqué » de `docs/analyse-producteurs-flotte.md`) ; points de départ chauds du banc (`npm run chaud`, `--depuis`), laboratoire `npm run labo:bloque` ; renommage du vocabulaire « PNJ » (code et protocole) ; test serveur instable rendu déterministe. **Barrière 2 non franchie** (carburant localement cher sur la masse sans raffinerie, biens absents d'une masse terrestre servis par des cargos non rentables sur les petits marchés portuaires) : les barrières 3 à 5 ne sont pas commencées, la croissance des villes reste désactivée. État précis et pistes : `docs/equilibrage-notes.md`.

### Prompt 12 – V2 : menu « Debug », fin de la fiabilisation (barrières 2 à 6) (livré : barrières 0 à 4 franchies, barrière 5 presque : une graine sur trois, 0,5 point)

- **Contenu** : menu « Debug » (bandeau gauche, réservé à l'admin) qui trace en direct tous les événements serveur et les décisions des acteurs simulés ; régénération des points chauds ; barrière 2 (carburant, sable, blé : cause trouvée), barrière 3 (flotte, volatilité), barrière 4 (croissance des villes), barrière 5 (validation finale et chocs), finition. Budget de simulation de 30 minutes, carnet d'essais pour ne pas tourner en rond, reconstruction autorisée.
- **Vérification** : le menu Debug montre les événements et décisions en direct, filtrables, avec suivi ciblé et exports ; carburant et biens essentiels sans importation durable sur chaque masse terrestre ; flotte stable ; croissance sans explosion du nombre d'entreprises ; retour à la normale après chocs ; CI verte.
- **Livré** : (1) **menu « Debug »** (décision 034) : trace en mémoire (tampon circulaire, niveaux désactivé, résumé, détaillé, suivi ciblé), flux WebSocket réservé à l'admin, filtres, exports, `--trace <fichier>` au banc et au laboratoire, trace sans effet sur la simulation (test d'empreinte), surcoût dans le bruit de mesure. (2) **Cause de la barrière 2** : des biens entiers (carburant, sable, blé, farine…) n'existaient sur aucune des deux masses terrestres, et les cargos ne sont pas rentables sur les petits marchés portuaires : sources et production garanties par masse à la génération (décision 035) ; importations du reste du monde 0,0 % pour chaque bien sur chaque masse, carburant à 1,0 à 1,1 × son prix de base sur chaque masse, 0 faillite de producteur. (3) **Barrière 3** : l'achat de véhicules ne dépend plus de la maturité (flotte stable : variation 0,0 % sur 30 jours), volatilité par la pente du prix `economie.sensibilite_prix` 3 → 4,5, seuils documentés (décision 037) ; rentabilité des négociants mesurée en continuité d'exploitation (décision 036). (4) **Barrière 4** : croissance des villes **activée par défaut** (décision 038). (5) **Barrière 5** : trois graines × 90 jours depuis le jour 0, deux graines sur trois à 28 critères sur 28, la troisième à 27 sur 28 (flotte encore en montée, +10,5 % sur les 30 derniers jours pour un seuil de 10 %) ; chocs : retour à la normale en 0 et 1 jour (décision 039).
- **Reste** : flotte de départ trop petite de 25 à 65 % selon la graine (le travail de transport structurel est sous-estimé ; la flotte rattrape en 60 à 90 jours) ; les chocs de 10 jours ne perturbent presque pas des marchés qui ont 20 jours de couverture ; dérive longue (150 jours) non testée ; la graine 1 de la barrière D (croissance) n'a pas été testée à part.

### Prompt 13 – V2 : refonte du modèle d'échange (arrêté après la barrière 0, remplacé par le prompt 14)

- **Contenu** : suppression du marché de ville anonyme. Chaque entreprise a ses stocks et ses prix ; les échanges se font entre sociétés par offres de vente et demandes d'achat (carnet par lieu et par bien) ; détaillants simulés entre producteurs et ménages ; salaires et prélèvements reversés aux ménages qui consomment avec leur revenu ; comptabilité en partie double avec invariant de conservation de l'argent ; reste du monde remplacé par un acteur « commerce extérieur » à prix mondial et frais, aux ports ; menu Debug étendu aux échanges. Étapes à barrières, budget de simulation de 45 minutes.
- **Vérification** : l'argent est conservé à l'identique en CI ; une chaîne blé → farine → pain → ménages fonctionne par échanges nommés entre sociétés ; aucun stock commun de ville ; pas de famine durable, importations marginales, producteurs et détaillants viables sur 3 graines ; joueurs et entreprises simulées échangent par les mêmes règles ; CI verte.

### Prompt 14 – Refonte autour de la carte mentale : catalogue admin, entreprises, ordres, PNJ, outils d'équilibrage

- **Contenu** : suit `docs/carte-mentale.md` (source de vérité). Catalogue de données éditable depuis l'admin (ressources, types de bâtiment, types de véhicule, types d'entreprise, population, détaillants, intelligences des PNJ) ; entreprises avec types et autorisations, salariés par ville, bâtiments à productions multiples ; ordres de vente, d'achat et de transport avec séquestre 50/50 ; détaillants discrets ; commerce extérieur par ordres permanents aux ports ; trois intelligences de PNJ réglables ; simulateur intégré et bilan théorique dans l'admin ; suppression de l'ancien marché, des négociants arbitragistes, de la croissance des villes et des fondations automatiques. Étapes à barrières, sans équilibrage fin par Claude Code.
- **Vérification** : l'utilisateur peut créer et régler ressources, bâtiments, véhicules, types d'entreprise et PNJ initiaux depuis l'admin, lancer une simulation accélérée et lire un rapport ; un joueur crée une entreprise, construit, produit, publie et répond à des ordres, fait transporter ; les PNJ commercent entre eux ; l'argent est conservé (invariant en CI) ; aucun reste de l'ancien modèle ; CI verte.

**Après la V1**, par ordre d'intérêt probable :

- générateur de carte avant le début d'une partie ;
- carnet d'ordres entre joueurs et enchères ;
- prêts, banque et bourse simple ;
- train, congestion et aléas de transport ;
- événements climatiques et politiques.

## V2 – chantiers (validés)

La V1 est terminée. La V2 rend le monde plus vivant et plus réaliste. Ces chantiers sont validés et répartis en huit prompts (7 à 14).

1. **Rythme d'une minute.** Tout le monde décide à la minute (prix, transporteurs et producteurs simulés), mais sans synchronisation : chaque acteur a sa propre phase dans la période (déduite de son identifiant), donc à chaque minute quelque chose bouge quelque part. Les périodes globales (calcul de l'économie toutes les 30 minutes, affectation des transporteurs toutes les 120 minutes) disparaissent au profit de décisions par acteur. Un profil de demande horaire (jour/nuit) peut s'y ajouter plus tard.
2. **Échelle des stocks et prix sans lissage.** Les stocks sont trop petits : un camion déplace le prix d'une ville entière. On augmente uniquement les stocks (environ ×10 au départ, par la couverture cible en jours), sans toucher aux flux (populations, paniers, production), aux flottes ni aux capacités des véhicules. Le facteur est choisi d'après un critère : un camion plein déplace le prix d'un marché moyen de 1 à 3 %. Conséquence assumée : les marchés encaissent mieux les à-coups mais rattrapent plus lentement les déséquilibres de flux ; le monde est compensé par une sensibilité du prix au stock plus forte, réglable dans l'admin. Le prix cesse d'être lissé dans le temps : il devient une fonction directe du stock local (prix de base × (stock / stock cible)^(−sensibilité), bornes conservées), le stock jouant lui-même le rôle de tampon. Le lissage actuel (`economie.vitesse_prix`, 3 par jour, soit environ 8 heures de retard) disparaît ; le banc d'essai surveille les oscillations et, si besoin, un lissage très court (quelques minutes) pourra revenir comme variable. Le lissage de la demande (moyenne sur environ 2 jours) est remplacé par une référence structurelle (habitants, capacités installées).
3. **Entreprises et personnes simulées.** Chaque producteur et transporteur simulé devient une entreprise fictive avec un nom, un propriétaire (une personne fictive tirée de la graine), une trésorerie, des sites et une flotte, et apparaît dans un **annuaire des entreprises** (joueurs compris : nom, propriétaire, secteur, ville, sites, taille approximative ; la trésorerie et les comptes restent cachés). Une entreprise simulée en faillite disparaît ; ses sites libérés peuvent être repris par une nouvelle entreprise simulée ou par un joueur. Les transporteurs simulés sont des **négociants-transporteurs** : des entreprises de taille variable (de un seul camion à plusieurs dizaines de véhicules) qui possèdent de vrais véhicules, du même modèle que ceux des joueurs, et agissent par les mêmes commandes (acheter, se déplacer, vendre) avec leur propre trésorerie. Chaque société décide pour ses véhicules libres à sa propre phase, en tenant compte des marchandises déjà en route vers un marché (comme aujourd'hui) pour éviter la ruée. Les flottes gardent leur échelle actuelle (environ 600 camions, 20 cargos, 12 avions, répartis entre les sociétés). Les convois ne sont pas retenus.
4. **Interface.** Sociétés, entrepôts et production quittent le menu « Plus » pour une application dédiée (« Entreprises ») avec l'annuaire.
5. **Croissance des villes.** La production d'une ville existe parce que des entreprises y sont réellement installées. La population devient un état qui évolue lentement selon la satisfaction des besoins ; des entreprises s'installent quand la demande n'est pas couverte. Départ simple, avec freins (plafonds, vitesses limitées, coupe-circuit en variable) contre l'emballement et l'effondrement.

## Risques et décisions

Le risque principal n'est pas technique : c'est une économie émergente qui part en vrille ou s'ennuie, et un projet amateur qui s'essouffle avant d'être jouable.

| Risque | Conséquence | Parade |
| --- | --- | --- |
| Économie instable (spirale de prix, pénurie générale) | Le monde devient injouable | Simulation sans interface dès le prompt 2, bornes de prix douces, tests de métriques en CI |
| Économie trop stable | Plus d'occasions, le jeu s'ennuie | Transporteurs PNJ lents, chocs de demande et d'offre régionaux |
| 20 joueurs qui distordent des marchés locaux | Un joueur domine un marché au détriment des autres (permis, mais très difficile) | Coût d'impact sur le prix croissant, marchés de taille suffisante |
| PC serveur éteint | Le monde s'arrête | Horloge persistée, redémarrage automatique, PC dédié |
| Dette de code générée par IA | Le projet devient impossible à modifier | Simulation pure testée, petits commits, `CLAUDE.md` strict |
| Périmètre qui gonfle | La V1 n'arrive jamais | Liste « hors V1 » figée, un prompt = un livrable vérifiable |
| Sessions de simulation qui s'éternisent | Coût de prompts élevé | Plafond de 15 minutes par session, équilibrage grossier (voir `CLAUDE.md`) |

**Décisions prises**

- **Temps** : 1 heure de jeu = 1 heure réelle, calée sur l'heure de Paris ; distances et vitesses réglées pour le gameplay, pas le réalisme.
- **Prix** : dérivés du stock local en V1.
- **Monde** : fictif, pensé pour le gameplay, une seule carte par partie.
- **PC éteint ou crash** : reprise normale au rallumage, sans rattrapage du temps.
- **Comptes** : gérés par le jeu, avec une page admin.
- **Variables** : toutes s'appliquent au tick suivant, sauf celles dont le changement à chaud casserait la simulation.
- **Wiki** : règles et valeurs de variables en direct, sans prix de marché en direct.
- **Sociétés** : la première est offerte, les suivantes sont à équilibrer ; l'admin joue avec de l'argent illimité pour équilibrer.
- **Accès Internet** : tunnel Cloudflare gratuit, adresse aléatoire, sans nom de domaine.
- **Lanceurs** : deux exécutables Windows, un pour le jeu et un pour le tunnel.
- **Langage** : TypeScript retenu (un seul langage pour la simulation, le serveur et le client), le plus adapté au développement avec Claude Code.
- **Fin de partie** : bac à sable sans fin.
- **Langue** : français exclusivement.
- **Roadmap** : 6 prompts, sans planning (le prompt 5 « Observatoire » a été ajouté après le premier jeu jouable, le prompt 6 regroupe tout le reste de la V1).
- **Simulation et équilibrage** : 15 minutes maximum par session de simulation, équilibrage grossier.
