// Magnatte-Jeu : prépare l'environnement, démarre le serveur du jeu et ouvre le navigateur.
package main

import (
	"fmt"
	"io"
	"os"
	"os/signal"
	"path/filepath"
	"time"

	"magnatte/launchers/internal/outils"
)

func main() {
	outils.InitConsole("Magnatte - Jeu")
	outils.Titre("MAGNATTE - Lanceur du jeu")

	racine, err := outils.RacineProjet()
	if err != nil {
		outils.Echec(err.Error())
	}
	port, err := outils.Port()
	if err != nil {
		outils.Echec(err.Error())
	}
	adresse := outils.AdresseJeu(port)

	if outils.ServeurRepond(port) {
		outils.Info("Le jeu tourne déjà sur %s : ouverture du navigateur.", adresse)
		_ = outils.OuvrirNavigateur(adresse)
		outils.Attendre()
		return
	}

	outils.Info("[1/4] Vérification de Node.js...")
	if err := outils.AssurerNode(racine); err != nil {
		outils.Echec(err.Error())
	}

	outils.Info("[2/4] Vérification des dépendances...")
	if err := assurerDependances(racine); err != nil {
		outils.Echec(err.Error())
	}

	outils.Info("[3/4] Vérification de la construction...")
	if outils.ConstructionNecessaire(racine) {
		outils.Info("Construction du jeu (quelques secondes)...")
		cmd := outils.CommandeNode(racine, outils.ScriptNpm(racine), "run", "build")
		if err := cmd.Run(); err != nil {
			outils.Echec(fmt.Sprintf("la construction a échoué : %v", err))
		}
		if err := outils.Toucher(outils.MarqueurConstruction(racine)); err != nil {
			outils.Echec(err.Error())
		}
	} else {
		outils.Info("Déjà à jour.")
	}

	premierLancement := outils.PremierLancement(racine)
	outils.Info("[4/4] Démarrage du serveur...")
	journal, err := outils.JournalServeur(racine)
	if err != nil {
		outils.Echec(fmt.Sprintf("impossible d'ouvrir le journal du serveur : %v", err))
	}
	defer journal.Close()

	signaux := make(chan os.Signal, 1)
	signal.Notify(signaux, os.Interrupt)

	// Le serveur redémarre tout seul après un crash : attente croissante, plafond d'essais, tout est journalisé
	// dans .outils/serveur.log. Le monde reprend sans rattraper le temps perdu, sans perdre aucune action.
	essais := 1
	premier := true
	for {
		serveur := outils.CommandeNode(racine, filepath.Join("packages", "server", "dist", "index.js"))
		serveur.Env = append(serveur.Env, fmt.Sprintf("PORT=%d", port))
		serveur.Stdout = io.MultiWriter(os.Stdout, journal)
		serveur.Stderr = io.MultiWriter(os.Stderr, journal)
		debut := time.Now()
		if err := serveur.Start(); err != nil {
			outils.Echec(fmt.Sprintf("impossible de démarrer le serveur : %v", err))
		}
		termine := make(chan error, 1)
		go func() { termine <- serveur.Wait() }()
		var pret chan bool
		if premier {
			pret = make(chan bool, 1)
			go func() { pret <- outils.AttendreServeur(port, 30*time.Second) }()
		}

		arret := false
		for !arret {
			select {
			case ok := <-pret:
				pret = nil
				if !ok {
					_ = serveur.Process.Kill()
					outils.Echec("le serveur ne répond pas après 30 secondes.")
				}
				if premierLancement {
					outils.Grand("Le jeu est prêt !", adresse, "",
						"PREMIER LANCEMENT : le code d'initialisation (XXXX-XXXX-XXXX) est affiché plus haut",
						"dans cette fenêtre. Saisissez-le sur la page d'accueil pour créer le compte admin.",
						"", "Fermez cette fenêtre pour arrêter le jeu.")
				} else {
					outils.Grand("Le jeu est prêt !", adresse, "", "Fermez cette fenêtre pour arrêter le jeu.")
				}
				if err := outils.OuvrirNavigateur(adresse); err != nil {
					outils.Info("Ouvrez %s dans votre navigateur.", adresse)
				}
				premier = false
			case err := <-termine:
				essais = outils.EssaisApres(essais, time.Since(debut))
				outils.Journaliser(journal, "Le serveur s'est arrêté (%v) après %s.", err, time.Since(debut).Round(time.Second))
				if essais > outils.EssaisMax {
					outils.Echec(fmt.Sprintf("le serveur a planté %d fois de suite : abandon. Consultez %s.", outils.EssaisMax, filepath.Join(outils.DossierOutils(racine), "serveur.log")))
				}
				attente := outils.AttenteRedemarrage(essais)
				outils.Journaliser(journal, "Redémarrage automatique dans %s (essai %d sur %d).", attente, essais, outils.EssaisMax)
				select {
				case <-time.After(attente):
				case <-signaux:
					outils.Info("Arrêt du jeu...")
					return
				}
				arret = true
			case <-signaux:
				outils.Info("Arrêt du jeu...")
				_ = serveur.Process.Kill()
				<-termine
				return
			}
		}
	}
}

// assurerDependances lance « npm ci » si node_modules manque ou si package-lock.json a changé.
func assurerDependances(racine string) error {
	verrou := filepath.Join(racine, "package-lock.json")
	empreinte, err := outils.EmpreinteFichier(verrou)
	if err != nil {
		return fmt.Errorf("package-lock.json introuvable : %w", err)
	}
	marqueur := filepath.Join(outils.DossierOutils(racine), "dependances.sha256")
	ancienne, _ := os.ReadFile(marqueur)
	if _, err := os.Stat(filepath.Join(racine, "node_modules")); err == nil && string(ancienne) == empreinte {
		outils.Info("Déjà à jour.")
		return nil
	}
	outils.Info("Installation des dépendances (une seule fois, quelques minutes)...")
	cmd := outils.CommandeNode(racine, outils.ScriptNpm(racine), "ci")
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("l'installation des dépendances a échoué : %w", err)
	}
	if err := os.WriteFile(marqueur, []byte(empreinte), 0o644); err != nil {
		return err
	}
	// Les dépendances ont changé : il faut reconstruire.
	_ = os.Remove(outils.MarqueurConstruction(racine))
	return nil
}
