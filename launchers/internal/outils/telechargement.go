package outils

import (
	"archive/zip"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

var clientHTTP = &http.Client{Timeout: 15 * time.Minute}

// Telecharger enregistre une URL dans un fichier, en écrivant d'abord un fichier temporaire.
func Telecharger(url, destination string) error {
	if err := os.MkdirAll(filepath.Dir(destination), 0o755); err != nil {
		return err
	}
	reponse, err := clientHTTP.Get(url)
	if err != nil {
		return fmt.Errorf("téléchargement impossible (%s) : %w", url, err)
	}
	defer reponse.Body.Close()
	if reponse.StatusCode != http.StatusOK {
		return fmt.Errorf("téléchargement refusé (%s) : code HTTP %d", url, reponse.StatusCode)
	}
	temporaire := destination + ".partiel"
	f, err := os.Create(temporaire)
	if err != nil {
		return err
	}
	if _, err := io.Copy(f, &compteur{r: reponse.Body, total: reponse.ContentLength}); err != nil {
		_ = f.Close()
		_ = os.Remove(temporaire)
		return fmt.Errorf("téléchargement interrompu : %w", err)
	}
	fmt.Println()
	if err := f.Close(); err != nil {
		return err
	}
	return os.Rename(temporaire, destination)
}

// compteur affiche l'avancement d'un téléchargement.
type compteur struct {
	r             io.Reader
	total, lu     int64
	dernierAffich time.Time
}

func (c *compteur) Read(p []byte) (int, error) {
	n, err := c.r.Read(p)
	c.lu += int64(n)
	if time.Since(c.dernierAffich) > 500*time.Millisecond {
		c.dernierAffich = time.Now()
		if c.total > 0 {
			fmt.Printf("\r  Téléchargement : %d %%  ", c.lu*100/c.total)
		} else {
			fmt.Printf("\r  Téléchargement : %d Mo  ", c.lu>>20)
		}
	}
	return n, err
}

// EmpreinteAttendue extrait l'empreinte SHA-256 d'un fichier dans un contenu « SHASUMS256.txt ».
func EmpreinteAttendue(sommes, nomFichier string) (string, error) {
	for _, ligne := range strings.Split(sommes, "\n") {
		champs := strings.Fields(ligne)
		if len(champs) == 2 && champs[1] == nomFichier {
			return strings.ToLower(champs[0]), nil
		}
	}
	return "", fmt.Errorf("empreinte de %s introuvable", nomFichier)
}

// VerifierEmpreinte compare le SHA-256 d'un fichier à la valeur attendue.
func VerifierEmpreinte(chemin, attendue string) error {
	f, err := os.Open(chemin)
	if err != nil {
		return err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return err
	}
	if obtenue := hex.EncodeToString(h.Sum(nil)); obtenue != attendue {
		return fmt.Errorf("le fichier téléchargé est corrompu (empreinte %s au lieu de %s)", obtenue, attendue)
	}
	return nil
}

// TexteDistant télécharge un petit fichier texte.
func TexteDistant(url string) (string, error) {
	reponse, err := clientHTTP.Get(url)
	if err != nil {
		return "", err
	}
	defer reponse.Body.Close()
	if reponse.StatusCode != http.StatusOK {
		return "", fmt.Errorf("code HTTP %d pour %s", reponse.StatusCode, url)
	}
	octets, err := io.ReadAll(io.LimitReader(reponse.Body, 1<<20))
	return string(octets), err
}

// Dezipper extrait une archive dans un dossier. Si sansRacine est vrai, le dossier racine unique
// de l'archive est retiré (node-v22…/node.exe devient node.exe). Les chemins sortant du
// dossier de destination sont refusés.
func Dezipper(archive, destination string, sansRacine bool) error {
	lecteur, err := zip.OpenReader(archive)
	if err != nil {
		return fmt.Errorf("archive illisible : %w", err)
	}
	defer lecteur.Close()
	base := filepath.Clean(destination)
	if err := os.MkdirAll(base, 0o755); err != nil {
		return err
	}
	for _, entree := range lecteur.File {
		nom := filepath.ToSlash(entree.Name)
		if sansRacine {
			_, reste, trouve := strings.Cut(nom, "/")
			if !trouve || reste == "" {
				continue
			}
			nom = reste
		}
		cible := filepath.Join(base, filepath.FromSlash(nom))
		if cible != base && !strings.HasPrefix(cible, base+string(filepath.Separator)) {
			return fmt.Errorf("archive refusée : chemin dangereux « %s »", entree.Name)
		}
		if entree.FileInfo().IsDir() {
			if err := os.MkdirAll(cible, 0o755); err != nil {
				return err
			}
			continue
		}
		if err := extraire(entree, cible); err != nil {
			return err
		}
	}
	return nil
}

func extraire(entree *zip.File, cible string) error {
	if err := os.MkdirAll(filepath.Dir(cible), 0o755); err != nil {
		return err
	}
	source, err := entree.Open()
	if err != nil {
		return err
	}
	defer source.Close()
	sortie, err := os.OpenFile(cible, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o755)
	if err != nil {
		return err
	}
	if _, err := io.Copy(sortie, source); err != nil {
		_ = sortie.Close()
		return err
	}
	return sortie.Close()
}
