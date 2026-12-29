# LightDeck Console en HTTPS

LightDeck Console parle HTTP sur le port 9999 et – une fois activé – aussi **HTTPS** (port par défaut 9443). Dans votre propre Wi-Fi, HTTP suffit en général.
HTTPS vaut la peine dans ces cas :

- **Commandes vocales par microphone** (🎤) et **« Copier le lien »**. Les navigateurs n’autorisent les deux qu’en HTTPS
  (ou directement sur l’appareil via `localhost`). Sans HTTPS, les commandes fonctionnent quand même sous forme de texte.
- **Couleur avec la caméra** (sélecteur de couleur › 📷 Caméra). Sans HTTPS, « 🖼 Image » ou « 📸 Photo » y fonctionne.
- Le Wi-Fi **n’est pas fiable**, p. ex. un Wi-Fi invité ouvert. Sinon, mots de passe et PIN circulent non chiffrés sur le réseau.

## Intégré : HTTPS directement dans LightDeck (recommandé)

Sans internet ni programme supplémentaire. LightDeck crée pour cela sa propre **autorité de certification (AC)** sur l’appareil.

1. Dans l’application, en tant qu’admin : activez **⚙ Réglages › Système › 🔒 HTTPS**. Port : 9443 (modifiable, 1024–65535).
2. **Installer le certificat une fois par appareil :** « 📲 Installer le certificat » ouvre la page avec un code QR. Scannez-le avec le téléphone
   (ou ouvrez `http://<pi>.local:9999/zertifikat`), touchez « Télécharger le certificat » et suivez le guide pour Android, iPhone/iPad ou Windows.
   « Tester » vérifie si l’appareil fait confiance au certificat (✓).
3. Ouvrez ensuite l’application via `https://<pi>.local:9443/app/` ou `https://<IP>:9443/app/`. La caméra et le micro fonctionnent alors.

Bon à savoir :

- Les clés restent uniquement sur l’appareil (`~/.qlcplus/lightdeck-tls`, lisibles seulement par l’utilisateur). Elles n’entrent jamais dans les projets, exports ou sauvegardes.
- Le certificat serveur est valable 397 jours et se renouvelle seul, y compris après un changement d’adresse IP ou de nom. « Renouveler le certificat » le fait à la main.
  L’AC reste la même : les appareils qui l’ont installée continuent de lui faire confiance.
- **Comparer l’empreinte :** la page du certificat et les réglages affichent l’empreinte SHA-256 de l’AC. Elles doivent correspondre.
- **Rediriger HTTP vers HTTPS** (interrupteur, désactivé par défaut) : les pages ouvertes dans le navigateur passent en HTTPS. La page du certificat, le téléchargement
  et l’API (p. ex. pour Companion) restent accessibles en HTTP.
- **Port 443** (adresse sans `:9443`) : sur le Pi, lancez une fois `lightdeck-update --https-443` (ou `lightdeck https-443 an`), puis choisissez le port 443 dans l’application.
- Si vous cédez l’appareil, retirez à nouveau l’AC « LightDeck Console lokale CA (…) » des téléphones.

## Alternative : Caddy comme intermédiaire

Le plus simple est de placer **Caddy** devant comme intermédiaire (reverse proxy). Caddy génère lui-même les certificats.

## 1. Installer Caddy (Raspberry Pi OS / Debian 12)

```sh
sudo apt install caddy
```

## 2. `/etc/caddy/Caddyfile`

À la place de `raspberrypi`, indiquez le nom du Pi (`hostname`), et à la place de l’IP son adresse fixe dans le Wi-Fi :

```
raspberrypi.local, 192.168.1.50 {
    tls internal
    reverse_proxy 127.0.0.1:9999
}
```

Ensuite : `sudo systemctl reload caddy`. L’interface est alors accessible sur `https://raspberrypi.local/app/`.

Remarques sur la configuration :

- `tls internal` signifie : Caddy est sa propre autorité de certification. Pour des appareils uniquement sur le réseau local, il n’y a pas d’autre solution,
  car les certificats publics (Let's Encrypt) ne sont délivrés qu’à un domaine joignable depuis Internet.
- Caddy transmet correctement de lui-même l’en-tête `Host` et les WebSockets. La vérification d’origine de LightDeck Console (Origin) est donc satisfaite.
- **WebSocket derrière Caddy :** Caddy transmet la connexion sans limite de temps et LightDeck envoie un signe de vie (ping) toutes les 5 s – cela convient aussi aux proxys avec une limite d'inactivité de 60 s. Un `reload` de Caddy ferme cependant toutes les connexions ouvertes (les appareils se reconnectent après 1–2 s). Pour l'éviter, ajoutez la ligne `stream_close_delay 5m` dans le bloc `reverse_proxy … { }` (Caddy 2.7 ou plus récent).
- Accessible sous un **nom de domaine personnel** (p. ex. `licht.meinekirche.de`) ? Alors autorisez ce nom, sinon
  LightDeck Console refuse toutes les requêtes (navigateur, Companion, scripts) (protection contre le DNS rebinding) : dans `/etc/default/lightdeck-console`,
  indiquez `LDC_ALLOWED_HOSTS=licht.meinekirche.de` (plusieurs séparés par une virgule). Les adresses IP, `localhost`, les noms sans point
  et les suffixes locaux comme `.local`, `.lan` ou `.fritz.box` sont toujours acceptés.
  Une entrée commençant par un point vaut pour tous les noms en dessous : `.firma.de` autorise `pc.firma.de` (domaine Windows, Tailscale `.ts.net`, MyFRITZ).
  Les noms refusés sont notés une fois dans le journal.

## 3. Confirmer une fois le certificat sur les mobiles et tablettes

Avec `tls internal`, les appareils ne connaissent d’abord pas l’autorité de certification de Caddy et affichent un avertissement. Deux solutions :

- **Simple :** confirmer une fois l’avertissement dans le navigateur (« Continuer quand même »). Le microphone fonctionne ensuite en général dans
  Chrome/Android. Safari sur iPhone exige en revanche la méthode propre.
- **Propre :** installer le certificat racine sur les appareils. Il se trouve sur le Pi sous
  `/var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt`.
  - **Android :** Paramètres › Sécurité › Chiffrement › Installer un certificat (CA).
  - **iPhone/iPad :** ouvrir le fichier, installer le profil, puis activer la confiance sous Réglages › Général › Informations › Réglages de confiance des certificats.

## 4. Facultatif : bloquer HTTP depuis l’extérieur

Si vous ne voulez plus que HTTPS, laissez LightDeck Console accessible uniquement en local sur le port 9999. Pour cela, bloquez le port depuis l’extérieur, p. ex. avec le pare-feu
(`sudo ufw allow 443/tcp`, `sudo ufw deny 9999/tcp`). Caddy continue d’y accéder via `127.0.0.1`.
Pour le code QR du menu, ouvrez alors l’adresse HTTPS : il affiche toujours l’adresse avec laquelle la page est actuellement ouverte.

## Docker

En fonctionnement Docker (voir `lightdeck/docker/`), le port est déjà lié uniquement à `127.0.0.1:9060`. Un Caddy (ou un autre
reverse proxy) sur l’hôte fait suivre, p. ex. `reverse_proxy 127.0.0.1:9060`. Avec un vrai domaine, on y obtient
aussi un certificat public.
