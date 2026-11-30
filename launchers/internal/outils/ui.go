// Package outils regroupe ce que partagent les deux lanceurs Magnatte.
package outils

import (
	"bufio"
	"fmt"
	"os"
	"strings"
)

// Info affiche un message d'étape.
func Info(format string, args ...any) { fmt.Printf("  "+format+"\n", args...) }

// Titre affiche l'en-tête du lanceur.
func Titre(texte string) {
	ligne := strings.Repeat("=", 60)
	fmt.Printf("\n%s\n  %s\n%s\n\n", ligne, texte, ligne)
}

// Grand affiche un texte bien visible, encadré.
func Grand(lignes ...string) {
	largeur := 0
	for _, l := range lignes {
		if n := len([]rune(l)); n > largeur {
			largeur = n
		}
	}
	bord := strings.Repeat("#", largeur+8)
	fmt.Printf("\n%s\n##%s##\n", bord, strings.Repeat(" ", largeur+4))
	for _, l := range lignes {
		fmt.Printf("##  %s%s  ##\n", l, strings.Repeat(" ", largeur-len([]rune(l))))
	}
	fmt.Printf("##%s##\n%s\n\n", strings.Repeat(" ", largeur+4), bord)
}

// Attendre garde la fenêtre ouverte jusqu'à ce que l'utilisateur appuie sur Entrée.
func Attendre() {
	fmt.Print("\n  Appuyez sur Entrée pour fermer cette fenêtre...")
	_, _ = bufio.NewReader(os.Stdin).ReadString('\n')
}

// Echec affiche une erreur en français, garde la fenêtre ouverte, puis quitte.
func Echec(message string) {
	fmt.Printf("\n  ERREUR : %s\n", message)
	Attendre()
	os.Exit(1)
}
