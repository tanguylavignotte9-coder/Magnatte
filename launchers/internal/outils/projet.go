package outils

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"time"
)

const PortParDefaut = 3000

// RacineProjet retourne le dossier du lanceur et vérifie qu'il contient le jeu.
func RacineProjet() (string, error) {
	exe, err := os.Executable()
	if err != nil {
		return "", err
	}
	racine := filepath.Dir(exe)
	if !EstRacineProjet(racine) {
		return "", fmt.Errorf("ce programme doit rester à la racine du dossier Magnatte (introuvable : %s)",
			filepath.Join(racine, "package.json"))
	}
	return racine, nil
}

// EstRacineProjet vérifie la présence du package.json de Magnatte.
func EstRacineProjet(dossier string) bool {
	contenu, err := os.ReadFile(filepath.Join(dossier, "package.json"))
	if err != nil {
		return false
	}
	var paquet struct {
		Nom string `json:"name"`
	}
	return json.Unmarshal(contenu, &paquet) == nil && paquet.Nom == "magnatte"
}

// DossierOutils est le dossier des fichiers téléchargés (ignoré par Git).
func DossierOutils(racine string) string { return filepath.Join(racine, ".outils") }

// Port lit MAGNATTE_PORT, sinon utilise le port par défaut du jeu.
func Port() (int, error) {
	brut := os.Getenv("MAGNATTE_PORT")
	if brut == "" {
		return PortParDefaut, nil
	}
	port, err := strconv.Atoi(brut)
	if err != nil || port < 1024 || port > 65535 {
		return 0, fmt.Errorf("MAGNATTE_PORT invalide : « %s » (attendu : 1024 à 65535)", brut)
	}
	return port, nil
}

// AdresseJeu est l'adresse locale du jeu.
func AdresseJeu(port int) string { return fmt.Sprintf("http://127.0.0.1:%d", port) }

// ServeurRepond indique si le serveur du jeu répond sur /sante.
func ServeurRepond(port int) bool {
	client := http.Client{Timeout: 2 * time.Second}
	reponse, err := client.Get(AdresseJeu(port) + "/sante")
	if err != nil {
		return false
	}
	defer reponse.Body.Close()
	return reponse.StatusCode == http.StatusOK
}

// AttendreServeur attend que le serveur réponde, dans la limite du délai.
func AttendreServeur(port int, delai time.Duration) bool {
	fin := time.Now().Add(delai)
	for time.Now().Before(fin) {
		if ServeurRepond(port) {
			return true
		}
		time.Sleep(300 * time.Millisecond)
	}
	return false
}

// EmpreinteFichier retourne le SHA-256 d'un fichier, en hexadécimal.
func EmpreinteFichier(chemin string) (string, error) {
	contenu, err := os.ReadFile(chemin)
	if err != nil {
		return "", err
	}
	somme := sha256.Sum256(contenu)
	return hex.EncodeToString(somme[:]), nil
}

// sourcesSuivies sont les fichiers dont une modification impose une reconstruction.
var sourcesSuivies = []string{"packages", "package.json", "package-lock.json", "tsconfig.base.json", "tsconfig.json"}

// ConstructionNecessaire indique s'il faut reconstruire : sorties absentes, ou sources plus
// récentes que le marqueur écrit après la dernière construction réussie.
func ConstructionNecessaire(racine string) bool {
	sorties := []string{
		filepath.Join(racine, "packages", "server", "dist", "index.js"),
		filepath.Join(racine, "packages", "client", "dist", "index.html"),
	}
	for _, s := range sorties {
		if _, err := os.Stat(s); err != nil {
			return true
		}
	}
	marqueur, err := os.Stat(MarqueurConstruction(racine))
	if err != nil {
		return true
	}
	plusRecent := false
	for _, source := range sourcesSuivies {
		_ = filepath.WalkDir(filepath.Join(racine, source), func(chemin string, d fs.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			if d.IsDir() {
				if nom := d.Name(); nom == "node_modules" || nom == "dist" {
					return fs.SkipDir
				}
				return nil
			}
			if info, e := d.Info(); e == nil && info.ModTime().After(marqueur.ModTime()) {
				plusRecent = true
			}
			return nil
		})
		if plusRecent {
			return true
		}
	}
	return false
}

// MarqueurConstruction est le fichier dont la date marque la dernière construction réussie.
func MarqueurConstruction(racine string) string {
	return filepath.Join(DossierOutils(racine), "construction.ok")
}

// Toucher crée ou met à jour la date d'un fichier.
func Toucher(chemin string) error {
	if err := os.MkdirAll(filepath.Dir(chemin), 0o755); err != nil {
		return err
	}
	f, err := os.OpenFile(chemin, os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	_ = f.Close()
	now := time.Now()
	return os.Chtimes(chemin, now, now)
}

// PremierLancement indique si la base de données du jeu n'existe pas encore : le serveur affiche alors
// un code d'initialisation à usage unique, nécessaire pour créer le compte administrateur.
func PremierLancement(racine string) bool {
	_, err := os.Stat(filepath.Join(racine, "data", "magnatte.db"))
	return err != nil
}
