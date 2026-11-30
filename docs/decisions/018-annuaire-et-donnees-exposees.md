# 018 – Annuaire des entreprises et données exposées

**Choix.** Routes de lecture `GET /api/annuaire` et `GET /api/annuaire/entreprise?id=`, réservées aux sessions valides, avec limitation de débit (le même limiteur que les statistiques, clé propre), validation stricte des paramètres (secteur, ville, type, état, texte de 40 caractères au plus, 50 résultats au plus par page) et pagination.

**Exposé.** Nom, propriétaire (nom du joueur selon son réglage de confidentialité, ou personne fictive), siège, secteur, date de création, état, sites (lieu, type, bien produit), nombre de véhicules par mode, taille en quatre tranches (seuils `entreprises.taille_*`, en sites + véhicules), et un drapeau « c'est la vôtre ».

**Jamais exposé.** Trésorerie, capital, prélèvements, comptes, cargaison, ordres, prix d'achat. Un test d'autorisation inspecte la charge utile réelle (texte brut de la réponse) et refuse la présence de ces champs. Les détails complets d'une société de joueur restent dans les écrans « Mes sociétés ».

**Pourquoi la confidentialité du classement.** Un joueur qui reste anonyme au classement doit l'être aussi dans l'annuaire ; sinon l'annuaire contournerait son réglage.
