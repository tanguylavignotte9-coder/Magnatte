//go:build !windows

package outils

import (
	"os/exec"
	"strings"
)

// Versions de développement (Linux, macOS) : utiles pour les tests et la vérification locale.

func InitConsole(titre string) {}

func OuvrirNavigateur(url string) error { return exec.Command("xdg-open", url).Start() }

func CopierPressePapier(texte string) error {
	cmd := exec.Command("xclip", "-selection", "clipboard")
	cmd.Stdin = strings.NewReader(texte)
	return cmd.Run()
}

func NomExecutable(nom string) string { return nom }
