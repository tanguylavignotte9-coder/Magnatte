# 005 – Comptes, sessions et code d'initialisation

## Décision

- **Mots de passe** : `scrypt` du module `node:crypto` (N = 32 768, r = 8, p = 1, sel aléatoire de 16 octets), format `scrypt$N$r$p$sel$hash`, comparaison en temps constant. Pas d'argon2 : il exige un module natif ou une dépendance, alors que scrypt est intégré à Node.
- **Sessions** : jeton aléatoire de 256 bits, stocké **haché** (SHA-256) en base, cookie `magnatte_session` `HttpOnly`, `SameSite=Strict`, `Secure` quand la requête arrive en HTTPS (le tunnel Cloudflare envoie `X-Forwarded-Proto`). Durée : `systeme.duree_session`. Un compte désactivé ou un mot de passe réinitialisé ferme toutes les sessions ; un changement de mot de passe ferme les autres sessions du compte.
- **CSRF** : `SameSite=Strict` plus refus de toute requête `POST` dont l'en-tête `Origin` n'est pas celui du serveur ; le corps doit être du JSON.
- **WebSocket** : la poignée de main (`upgrade`) exige une session valide et une origine correcte ; les connexions d'un compte désactivé sont coupées.
- **Code d'initialisation** : au premier lancement (aucun compte), le serveur génère un code de 60 bits (`XXXX-XXXX-XXXX`), gardé **en mémoire seulement** et affiché dans la console (donc dans la fenêtre du lanceur). Il autorise la création du premier compte, qui est admin, et devient invalide à l'usage ; la création est refusée dès qu'un compte existe, et la vérification est synchrone avec l'insertion (deux requêtes simultanées ne créent qu'un compte). Les essais sont limités. Un redémarrage avant l'usage génère un nouveau code.
- **Limitation de débit** (en mémoire, fenêtre glissante, variables `systeme.connexion_*` et `systeme.creation_compte_max`) : échecs de connexion comptés par adresse et par nom (adresse lue dans `CF-Connecting-IP`, le serveur n'écoutant qu'en local), essais du code d'initialisation, créations de comptes. Le message d'échec est le même que le nom existe ou non, et un nom inconnu coûte autant de temps de calcul qu'un nom connu.
- **Garde-fous** : on ne peut pas désactiver son propre compte ni le dernier admin actif. Toute route `/api/admin/` exige un admin côté serveur avant même la recherche de la route.

## Conséquence

Le nom comme le mot de passe sont validés côté serveur (nom : 3 à 32 caractères, lettres, chiffres, `.`, `-`, `_` ; mot de passe : longueur minimale `systeme.mot_de_passe_min`, 200 au plus).
