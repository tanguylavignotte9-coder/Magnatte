package outils

import (
	"fmt"
	"io"
	"os"
	"path/filepath"
	"time"
)

// Réglages du redémarrage automatique du serveur après un crash.
const (
	// AttenteInitiale est l'attente avant le premier redémarrage ; elle double à chaque échec rapproché.
	AttenteInitiale = 2 * time.Second
	// AttenteMax plafonne l'attente entre deux redémarrages.
	AttenteMax = 60 * time.Second
	// EssaisMax est le nombre de redémarrages rapprochés au-delà duquel on abandonne.
	EssaisMax = 8
	// DureeStable : un serveur qui a tourné au moins ce temps remet le compteur d'essais à zéro.
	DureeStable = 2 * time.Minute
)

// AttenteRedemarrage donne l'attente avant le redémarrage numéro `essai` (1 pour le premier) : 2 s, 4 s, 8 s…, plafonnée.
func AttenteRedemarrage(essai int) time.Duration {
	attente := AttenteInitiale
	for i := 1; i < essai && attente < AttenteMax; i++ {
		attente *= 2
	}
	if attente > AttenteMax {
		return AttenteMax
	}
	return attente
}

// EssaisApres calcule le nombre d'essais consécutifs après une exécution : remis à zéro si le serveur a été stable.
func EssaisApres(essais int, duree time.Duration) int {
	if duree >= DureeStable {
		return 1
	}
	return essais + 1
}

// JournalServeur ouvre (en ajout) le fichier journal du serveur, dans le dossier des outils du projet.
func JournalServeur(racine string) (*os.File, error) {
	dossier := DossierOutils(racine)
	if err := os.MkdirAll(dossier, 0o755); err != nil {
		return nil, err
	}
	return os.OpenFile(filepath.Join(dossier, "serveur.log"), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
}

// Journaliser écrit une ligne datée dans le journal et dans la console.
func Journaliser(journal io.Writer, format string, args ...any) {
	ligne := fmt.Sprintf("%s %s\n", time.Now().Format("2006-01-02 15:04:05"), fmt.Sprintf(format, args...))
	_, _ = journal.Write([]byte(ligne))
	_, _ = os.Stdout.WriteString(ligne)
}
