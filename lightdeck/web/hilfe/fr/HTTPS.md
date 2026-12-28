# LightDeck Console en HTTPS

LightDeck Console lui-même ne parle que HTTP (port 9999). Dans votre propre Wi-Fi, cela suffit en général.
HTTPS vaut la peine dans ces cas :

- **Commandes vocales par microphone** (🎤) et **« Copier le lien »**. Les navigateurs n’autorisent les deux qu’en HTTPS
  (ou directement sur l’appareil via `localhost`). Sans HTTPS, les commandes fonctionnent quand même sous forme de texte.
- **Couleur avec la caméra** (sélecteur de couleur › 📷 Caméra). Sans HTTPS, « 🖼 Image » ou « 📸 Photo » y fonctionne.
- Le Wi-Fi **n’est pas fiable**, p. ex. un Wi-Fi invité ouvert. Sinon, mots de passe et PIN circulent non chiffrés sur le réseau.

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
  LightDeck Console refuse les connexions du navigateur (protection contre le DNS rebinding) : dans `/etc/default/lightdeck-console`,
  indiquez `LDC_ALLOWED_HOSTS=licht.meinekirche.de` (plusieurs séparés par une virgule). Les adresses IP, `localhost`, les noms sans point
  et les suffixes locaux comme `.local`, `.lan` ou `.fritz.box` sont toujours acceptés.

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
