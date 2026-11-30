// Magnatte-Tunnel : crée un tunnel Cloudflare gratuit vers le serveur local et affiche l'adresse.
package main

import (
	"bufio"
	"fmt"
	"io"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"strings"

	"magnatte/launchers/internal/outils"
)

const urlCloudflared = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"

func main() {
	outils.InitConsole("Magnatte - Tunnel")
	outils.Titre("MAGNATTE - Lanceur du tunnel")

	racine, err := outils.RacineProjet()
	if err != nil {
		outils.Echec(err.Error())
	}
	port, err := outils.Port()
	if err != nil {
		outils.Echec(err.Error())
	}

	if !outils.ServeurRepond(port) {
		outils.Echec(fmt.Sprintf("le serveur du jeu ne répond pas sur le port %d.\n"+
			"  Lancez d'abord Magnatte-Jeu.exe, attendez qu'il affiche « Le jeu est prêt », puis relancez ce programme.", port))
	}

	cloudflared := filepath.Join(outils.DossierOutils(racine), outils.NomExecutable("cloudflared"))
	if _, err := os.Stat(cloudflared); err != nil {
		outils.Info("cloudflared absent : téléchargement depuis Cloudflare (une seule fois)...")
		if err := outils.Telecharger(urlCloudflared, cloudflared); err != nil {
			outils.Echec(err.Error())
		}
	}

	outils.Info("Création du tunnel gratuit (sans compte)...")
	cmd := exec.Command(cloudflared, "tunnel", "--no-autoupdate", "--url", outils.AdresseJeu(port))
	sortie, err := cmd.StderrPipe()
	if err != nil {
		outils.Echec(err.Error())
	}
	if err := cmd.Start(); err != nil {
		outils.Echec(fmt.Sprintf("impossible de lancer cloudflared : %v", err))
	}

	signaux := make(chan os.Signal, 1)
	signal.Notify(signaux, os.Interrupt)
	go func() {
		<-signaux
		_ = cmd.Process.Kill()
	}()

	lireJournal(sortie)
	_ = cmd.Wait()
	outils.Echec("le tunnel s'est arrêté. Relancez ce programme pour obtenir une nouvelle adresse.")
}

// lireJournal affiche l'adresse du tunnel dès qu'elle apparaît et ne montre que les erreurs.
func lireJournal(r io.Reader) {
	lecteur := bufio.NewScanner(r)
	adresseTrouvee := false
	for lecteur.Scan() {
		ligne := lecteur.Text()
		if adresse, ok := outils.AdresseTunnel(ligne); ok && !adresseTrouvee {
			adresseTrouvee = true
			annoncer(adresse)
			continue
		}
		if strings.Contains(ligne, " ERR ") {
			fmt.Println("  cloudflared : " + ligne)
		}
	}
}

func annoncer(adresse string) {
	outils.Grand("Adresse à partager avec vos proches :", "", adresse)
	if err := outils.CopierPressePapier(adresse); err != nil {
		outils.Info("(Copie dans le presse-papier impossible : copiez l'adresse à la main.)")
	} else {
		outils.Info("L'adresse a été copiée dans le presse-papier.")
	}
	outils.Info("Elle change à chaque lancement. Fermez cette fenêtre pour couper l'accès.")
}
