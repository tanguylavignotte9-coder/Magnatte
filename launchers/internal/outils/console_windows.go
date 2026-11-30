//go:build windows

package outils

import (
	"os/exec"
	"strings"
	"syscall"
	"unsafe"
)

// InitConsole passe la console Windows en UTF-8 pour afficher correctement les accents.
func InitConsole(titre string) {
	kernel32 := syscall.NewLazyDLL("kernel32.dll")
	kernel32.NewProc("SetConsoleOutputCP").Call(65001)
	if p, err := syscall.UTF16PtrFromString(titre); err == nil {
		kernel32.NewProc("SetConsoleTitleW").Call(uintptr(unsafe.Pointer(p)))
	}
}

// OuvrirNavigateur ouvre l'adresse dans le navigateur par défaut.
func OuvrirNavigateur(url string) error {
	return exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
}

// CopierPressePapier copie un texte dans le presse-papier (clip.exe fait partie de Windows).
func CopierPressePapier(texte string) error {
	cmd := exec.Command("clip")
	cmd.Stdin = strings.NewReader(texte)
	return cmd.Run()
}

// NomExecutable ajoute l'extension .exe.
func NomExecutable(nom string) string { return nom + ".exe" }
