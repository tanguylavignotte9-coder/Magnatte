package outils

import "regexp"

var motifAdresseTunnel = regexp.MustCompile(`https://[a-z0-9-]+\.trycloudflare\.com`)

// AdresseTunnel extrait l'adresse aléatoire du tunnel d'une ligne de log de cloudflared.
func AdresseTunnel(ligne string) (string, bool) {
	adresse := motifAdresseTunnel.FindString(ligne)
	return adresse, adresse != ""
}
