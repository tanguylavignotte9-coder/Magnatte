package outils

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
)

// Version de Node portable utilisée par le lanceur du jeu (téléchargée depuis nodejs.org).
const VersionNode = "22.23.5"

// DossierNode est le dossier de Node portable.
func DossierNode(racine string) string { return filepath.Join(DossierOutils(racine), "node") }

// ExecutableNode est le chemin de node.exe portable.
func ExecutableNode(racine string) string {
	return filepath.Join(DossierNode(racine), NomExecutable("node"))
}

// ScriptNpm est le script npm fourni avec Node portable.
func ScriptNpm(racine string) string {
	return filepath.Join(DossierNode(racine), "node_modules", "npm", "bin", "npm-cli.js")
}

// AssurerNode télécharge Node portable (avec vérification d'empreinte) s'il est absent.
func AssurerNode(racine string) error {
	if _, err := os.Stat(ExecutableNode(racine)); err == nil {
		return nil
	}
	nomZip := fmt.Sprintf("node-v%s-win-x64.zip", VersionNode)
	base := fmt.Sprintf("https://nodejs.org/dist/v%s/", VersionNode)
	Info("Node.js portable absent : téléchargement (environ 30 Mo, une seule fois)...")
	sommes, err := TexteDistant(base + "SHASUMS256.txt")
	if err != nil {
		return fmt.Errorf("impossible de lire les empreintes de Node.js : %w", err)
	}
	attendue, err := EmpreinteAttendue(sommes, nomZip)
	if err != nil {
		return err
	}
	archive := filepath.Join(DossierOutils(racine), nomZip)
	if err := Telecharger(base+nomZip, archive); err != nil {
		return err
	}
	defer os.Remove(archive)
	if err := VerifierEmpreinte(archive, attendue); err != nil {
		return err
	}
	Info("Installation de Node.js...")
	temporaire := DossierNode(racine) + ".tmp"
	_ = os.RemoveAll(temporaire)
	if err := Dezipper(archive, temporaire, true); err != nil {
		return err
	}
	_ = os.RemoveAll(DossierNode(racine))
	return os.Rename(temporaire, DossierNode(racine))
}

// CommandeNode prépare une commande qui utilise Node portable, dans le dossier du projet.
func CommandeNode(racine string, args ...string) *exec.Cmd {
	cmd := exec.Command(ExecutableNode(racine), args...)
	cmd.Dir = racine
	cmd.Env = append(os.Environ(), "PATH="+DossierNode(racine)+string(os.PathListSeparator)+os.Getenv("PATH"))
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	return cmd
}
