package outils

import (
	"archive/zip"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"testing"
	"time"
)

func TestAdresseTunnel(t *testing.T) {
	ligne := "2026-11-30T17:00:00Z INF |  https://calme-poire-test-12.trycloudflare.com                |"
	adresse, ok := AdresseTunnel(ligne)
	if !ok || adresse != "https://calme-poire-test-12.trycloudflare.com" {
		t.Fatalf("adresse non extraite : %q %v", adresse, ok)
	}
	for _, l := range []string{"", "https://api.trycloudflare.com/tunnel", "https://exemple.com"} {
		if a, ok := AdresseTunnel(l); ok && l != "https://api.trycloudflare.com/tunnel" {
			t.Fatalf("faux positif sur %q : %q", l, a)
		}
	}
}

func TestEmpreinteAttendue(t *testing.T) {
	sommes := "AAA111  node-v22-linux-x64.tar.gz\nbbb222  node-v22-win-x64.zip\n"
	got, err := EmpreinteAttendue(sommes, "node-v22-win-x64.zip")
	if err != nil || got != "bbb222" {
		t.Fatalf("attendu bbb222, obtenu %q (%v)", got, err)
	}
	if _, err := EmpreinteAttendue(sommes, "absent.zip"); err == nil {
		t.Fatal("une empreinte absente doit être une erreur")
	}
}

func TestVerifierEmpreinte(t *testing.T) {
	f := filepath.Join(t.TempDir(), "x")
	_ = os.WriteFile(f, []byte("bonjour"), 0o644)
	somme := sha256.Sum256([]byte("bonjour"))
	if err := VerifierEmpreinte(f, hex.EncodeToString(somme[:])); err != nil {
		t.Fatal(err)
	}
	if err := VerifierEmpreinte(f, "00"); err == nil {
		t.Fatal("une empreinte fausse doit être refusée")
	}
}

func creerZip(t *testing.T, entrees map[string]string) string {
	t.Helper()
	chemin := filepath.Join(t.TempDir(), "a.zip")
	f, _ := os.Create(chemin)
	w := zip.NewWriter(f)
	for nom, contenu := range entrees {
		e, _ := w.Create(nom)
		_, _ = e.Write([]byte(contenu))
	}
	_ = w.Close()
	_ = f.Close()
	return chemin
}

func TestDezipperSansRacine(t *testing.T) {
	archive := creerZip(t, map[string]string{"node-v22/node.exe": "N", "node-v22/node_modules/npm/x.js": "X"})
	dest := t.TempDir()
	if err := Dezipper(archive, dest, true); err != nil {
		t.Fatal(err)
	}
	for _, f := range []string{"node.exe", filepath.Join("node_modules", "npm", "x.js")} {
		if _, err := os.Stat(filepath.Join(dest, f)); err != nil {
			t.Fatalf("fichier attendu : %s", f)
		}
	}
}

func TestDezipperRefuseLaTraversee(t *testing.T) {
	archive := creerZip(t, map[string]string{"racine/../../evil.txt": "mal"})
	dest := filepath.Join(t.TempDir(), "d")
	if err := Dezipper(archive, dest, true); err == nil {
		t.Fatal("un chemin sortant doit être refusé")
	}
	if _, err := os.Stat(filepath.Join(filepath.Dir(dest), "evil.txt")); err == nil {
		t.Fatal("le fichier ne doit pas être écrit hors du dossier")
	}
}

func TestPort(t *testing.T) {
	t.Setenv("MAGNATTE_PORT", "")
	if p, err := Port(); err != nil || p != PortParDefaut {
		t.Fatalf("port par défaut attendu, obtenu %d (%v)", p, err)
	}
	t.Setenv("MAGNATTE_PORT", "4242")
	if p, _ := Port(); p != 4242 {
		t.Fatalf("attendu 4242, obtenu %d", p)
	}
	for _, mauvais := range []string{"abc", "80", "70000"} {
		t.Setenv("MAGNATTE_PORT", mauvais)
		if _, err := Port(); err == nil {
			t.Fatalf("port %q devrait être refusé", mauvais)
		}
	}
}

func TestServeurRepond(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/sante" {
			_, _ = w.Write([]byte(`{"statut":"ok"}`))
			return
		}
		http.NotFound(w, r)
	}))
	u, _ := url.Parse(srv.URL)
	port, _ := strconv.Atoi(u.Port())
	if !ServeurRepond(port) {
		t.Fatal("le serveur de test répond")
	}
	srv.Close()
	if ServeurRepond(port) {
		t.Fatal("le serveur est arrêté")
	}
	if AttendreServeur(port, 400*time.Millisecond) {
		t.Fatal("l'attente doit échouer")
	}
}

func TestConstructionNecessaire(t *testing.T) {
	racine := t.TempDir()
	ecrire := func(chemin string) {
		p := filepath.Join(racine, chemin)
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		_ = os.WriteFile(p, []byte("x"), 0o644)
	}
	if !ConstructionNecessaire(racine) {
		t.Fatal("sans sorties, il faut construire")
	}
	ecrire("packages/server/dist/index.js")
	ecrire("packages/client/dist/index.html")
	ecrire("packages/shared/src/a.ts")
	if !ConstructionNecessaire(racine) {
		t.Fatal("sans marqueur, il faut construire")
	}
	if err := Toucher(MarqueurConstruction(racine)); err != nil {
		t.Fatal(err)
	}
	passe := time.Now().Add(-time.Hour)
	_ = os.Chtimes(filepath.Join(racine, "packages/shared/src/a.ts"), passe, passe)
	if ConstructionNecessaire(racine) {
		t.Fatal("tout est à jour")
	}
	futur := time.Now().Add(time.Hour)
	_ = os.Chtimes(filepath.Join(racine, "packages/shared/src/a.ts"), futur, futur)
	if !ConstructionNecessaire(racine) {
		t.Fatal("une source plus récente impose de construire")
	}
}

func TestEstRacineProjet(t *testing.T) {
	d := t.TempDir()
	if EstRacineProjet(d) {
		t.Fatal("dossier vide")
	}
	_ = os.WriteFile(filepath.Join(d, "package.json"), []byte(`{ "name": "magnatte" }`), 0o644)
	_ = os.WriteFile(filepath.Join(d, "package.json"), []byte(`{ "name": "autre" }`), 0o644)
	if EstRacineProjet(d) {
		t.Fatal("autre projet")
	}
	_ = os.WriteFile(filepath.Join(d, "package.json"), []byte(`{ "name": "magnatte" }`), 0o644)
	if !EstRacineProjet(d) {
		t.Fatal("racine valide")
	}
}

func TestPremierLancement(t *testing.T) {
	racine := t.TempDir()
	if !PremierLancement(racine) {
		t.Fatal("sans base de données, c'est un premier lancement")
	}
	if err := os.MkdirAll(filepath.Join(racine, "data"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(racine, "data", "magnatte.db"), nil, 0o644); err != nil {
		t.Fatal(err)
	}
	if PremierLancement(racine) {
		t.Fatal("avec une base de données, ce n'est plus un premier lancement")
	}
}

func TestAttenteRedemarrage(t *testing.T) {
	attendu := []time.Duration{2 * time.Second, 4 * time.Second, 8 * time.Second, 16 * time.Second, 32 * time.Second, 60 * time.Second, 60 * time.Second}
	for i, a := range attendu {
		if got := AttenteRedemarrage(i + 1); got != a {
			t.Fatalf("essai %d : attendu %s, obtenu %s", i+1, a, got)
		}
	}
}

func TestEssaisApres(t *testing.T) {
	if got := EssaisApres(3, 5*time.Second); got != 4 {
		t.Fatalf("un crash rapide doit compter : %d", got)
	}
	if got := EssaisApres(7, 10*time.Minute); got != 1 {
		t.Fatalf("un serveur stable remet le compteur à zéro : %d", got)
	}
}
