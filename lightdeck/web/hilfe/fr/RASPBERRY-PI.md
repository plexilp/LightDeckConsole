# LightDeck Console sur le Raspberry Pi

Voici comment faire d’un Raspberry Pi 4 ou 5 une console lumière. Rien n’est compilé sur le Pi : il télécharge de GitHub des paquets prêts à l’emploi et testés.
Les mises à jour se font avec une seule commande.

> **Remarque :** les sous-commandes de `lightdeck …` (p. ex. `lightdeck hilfe`, `lightdeck neustart`, `lightdeck protokoll`) et les options du script d’installation (p. ex. `--probelauf`) restent en allemand – il suffit de les copier telles quelles.

Ce qui tourne à la fin :
- LightDeck Console en tant que service. Il démarre avec le Pi, même sans écran.
- Commande dans le navigateur depuis n’importe quel mobile, tablette ou PC sur le même Wi-Fi : `http://lichtpult.local:9999/app/`.
- Sur demande, l’écran tactile du Pi affiche LightDeck en plein écran comme console lumière.
- Sur demande, VNC : voir et commander l’écran du Pi depuis le PC.

## 1. Préparer la carte mémoire (sur le PC, environ 10 minutes)

1. Installer **Raspberry Pi Imager** : https://www.raspberrypi.com/software/
2. Choisir l’appareil (Raspberry Pi 4 ou 5), le système d’exploitation **« Raspberry Pi OS (64-bit) »**. Avec un écran, prenez la version **avec bureau**,
   sans écran « Lite » suffit. Choisir la carte mémoire.
3. Sous « Personnaliser les réglages » (roue dentée ou « Modifier ») :
   - **Nom d’hôte :** `lichtpult`. Le Pi s’appelle alors `lichtpult.local` sur le réseau.
   - Définir **nom d’utilisateur et mot de passe**, p. ex. `licht`.
   - Saisir le **Wi-Fi** (SSID et mot de passe), pays `FR`.
   - Onglet « Services » : **activer SSH** (avec mot de passe).
4. Écrire, insérer la carte dans le Pi, allumer. Le premier démarrage dure 2–3 minutes.

## 2. Installer LightDeck Console (une commande, environ 5 minutes)

Ouvrez un terminal sur le PC. Sous Windows, p. ex. « Windows PowerShell », puis :

```sh
ssh licht@lichtpult.local
```

La première fois, répondez `yes` à la question et saisissez le mot de passe. Puis, sur le Pi :

```sh
curl -fsSL https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/lightdeck-installieren.sh | bash
```

Le script pose quelques questions :
- **Plein écran sur l’écran :** après le démarrage, l’écran du Pi affiche LightDeck (écran tactile comme console lumière).
- **Éteindre l’écran** après 10 minutes sans utilisation. Un toucher le réveille.
- Activer **VNC**.
- **Mises à jour automatiques** chaque nuit à 3 h 30. Recommandation : désactivé, mieux vaut mettre à jour soi-même pour que rien ne change avant un culte.

À la fin, il affiche l’adresse. **Au début, il n’y a pas de mot de passe :** toute personne sur le Wi-Fi peut tout faire. Vous pouvez protéger l’accès à tout moment dans
LightDeck sous ☰ › « Accès & PIN » › « Protéger l’accès », avec mot de passe admin, PIN et rôles.
Avec un écran, redémarrez ensuite une fois : `sudo reboot`.

Pour voir d’abord ce qui va se passer : ajoutez `-s -- --probelauf` à la commande (`… | bash -s -- --probelauf`). Rien n’est alors modifié.

## 3. Commande

- Dans le navigateur : **`http://lichtpult.local:9999/app/`**. Si `.local` ne fonctionne pas sur le mobile : l’adresse IP affichée par le script.
- Dans LightDeck, sous ☰ › « Ouvrir sur mobile/tablette », un code QR est à scanner.
- Sur l’écran tactile : tourne en plein écran. Quitter avec `Alt+F4` (clavier ou via VNC).
- **Pour essayer :** ☰ › « 🎁 Charger le projet d’exemple » (en admin) charge une église prête à l’emploi avec projecteurs, scènes et chenillard.

## 4. Voir l’écran du Pi par VNC

VNC affiche sur le PC l’écran du Pi et permet de le commander à la souris et au clavier. Pour la commande de la lumière elle-même, ce n’est pas
nécessaire, cela se fait dans le navigateur. VNC est utile pour régler quelque chose sur le Pi (Wi-Fi, écran, quitter le plein écran).

**Activer sur le Pi** (si la question n’a pas déjà reçu « oui » à l’installation) :

```sh
lightdeck vnc an
sudo reboot
```

Autrement, à la main : `sudo raspi-config` → *Interface Options* → *VNC* → *Yes*.

**Se connecter depuis le PC :**

1. Installer **RealVNC Viewer** : https://www.realvnc.com/fr/connect/download/viewer/ (gratuit, utilisable sans compte).
   Passer avec « Use RealVNC Viewer without signing in ».
2. Saisir **`lichtpult.local`** dans le champ d’adresse en haut, ou l’IP du Pi (p. ex. `192.168.178.78`). Entrée.
3. Saisir le nom d’utilisateur et le mot de passe **du Pi**, donc ceux de Raspberry Pi Imager, pas le mot de passe de LightDeck.
4. L’écran du Pi apparaît, avec LightDeck en plein écran s’il est actif. **Quitter le plein écran :** `Alt+F4`.

**En cas de problème :**
- « Connexion refusée » : VNC ne tourne pas. Sur le Pi, exécutez `lightdeck vnc an`, puis `sudo reboot`.
- Vérifier si VNC tourne : `ss -ltn | grep 5900`. Une ligne avec `:5900` signifie : VNC attend des connexions.
- Image noire ou minuscule sur un Pi **sans** écran branché : `sudo raspi-config` → *Display Options* →
  *VNC Resolution* → p. ex. 1920x1080, puis redémarrer.
- Le Pi doit tourner avec bureau (« Raspberry Pi OS with desktop ») et se connecter automatiquement. C’est le réglage par défaut de l’Imager.
  Avec « Lite », il n’y a pas d’écran que VNC pourrait montrer.
- À la place de RealVNC, **TigerVNC Viewer** fonctionne aussi. L’adresse est alors `lichtpult.local:5900`.

### 4b. Écran du Pi dans le navigateur (sans programme viewer, même sans moniteur sur le Pi)

Pour un Pi **sans écran branché** : le bureau du Pi apparaît dans le navigateur, sur PC comme sur tablette.
Condition : « Raspberry Pi OS (64-bit) » **avec bureau**.

1. Activer sur le Pi (la question est posée à la première installation) :
   ```sh
   lightdeck vnc-browser an
   sudo reboot
   ```
2. Ouvrir dans le navigateur : **`https://lichtpult.local:6080`**. Attention : **https**, pas http.
3. Le navigateur affiche un avertissement la première fois (« La connexion n’est pas privée ») car le Pi a émis lui-même son certificat.
   Choisir *Avancé* → *Continuer vers lichtpult.local*. Cela n’est nécessaire qu’une fois.
4. Saisir le nom d’utilisateur et le mot de passe **du Pi**. Le bureau apparaît alors.

Pourquoi https : le chiffrement VNC de Raspberry Pi OS exige dans le navigateur des fonctions qui n’existent qu’en https.
Désactiver : `lightdeck vnc-browser aus`.

> **Problème connu :** avec le réglage par défaut de Raspberry Pi OS (wayvnc), le navigateur peut refuser la connexion
> (« Failed to connect to server », dans la console « Unsupported security types (types: 262) »). En attendant la résolution, utilisez
> **RealVNC Viewer** (section 4), qui fonctionne avec le même réglage.

## 5. La commande `lightdeck` – tout sur le Pi

Via `ssh` sur le Pi (p. ex. `ssh licht@lichtpult.local`), puis – **sans sudo**, la commande le demande elle-même si nécessaire :

```sh
lightdeck hilfe               # afficher toutes les commandes
lightdeck status              # LightDeck tourne-t-il ? version, adresses, réglages
lightdeck adresse             # adresses pour mobile, tablette et PC
lightdeck version

lightdeck start | stopp | neustart
lightdeck autostart an|aus    # démarrer avec le Pi
lightdeck protokoll           # journal en direct (Ctrl+C pour quitter)

lightdeck update              # récupérer la dernière version – projets et réglages conservés
lightdeck fassung stabil      # désormais uniquement les versions validées (… entwicklung : dernier état testé)

lightdeck kiosk an|aus        # l’écran du Pi affiche le Kiosk en plein écran (seulement les tuiles, sans scène ni modification)
lightdeck kiosk neu           # rouvrir le Kiosk sur l’écran (p. ex. après Alt+F4)
lightdeck bildschirm-aus an|aus   # éteindre l’écran après 10 minutes sans utilisation
lightdeck vnc an|aus          # VNC (section 4)
lightdeck vnc-browser an|aus  # écran du Pi dans le navigateur (section 4b)
lightdeck auto-update an|aus  # mise à jour chaque nuit à 3 h 30
lightdeck einstellungen       # réglages enregistrés

lightdeck deinstallieren          # supprimer LightDeck, les projets sont conservés
lightdeck deinstallieren --alles  # supprime aussi projets et réglages (sauvegardez avant !)
```

Après `kiosk` ou `vnc`, redémarrez une fois : `sudo reboot`.

**Kiosk sur les Pi récents (bureau Wayland) :** LightDeck apparaît comme une fenêtre agrandie sans barre d’adresse, la barre des tâches reste
visible. Le vrai plein écran reste vide avec Chromium sur certains écrans. Pour essayer quand même :
`echo LDC_KIOSK_VOLLBILD=1 > ~/.config/lightdeck/kiosk.env`, puis `lightdeck kiosk neu`.

**Ce que montre le Kiosk :** seulement les tuiles – sans scène, modification ni menu. Les Layouts concernés se définissent dans l’appli : choisir un Layout,
puis ☰ › « 🖥 Activer pour le Kiosk » (et inversement : « Retirer du Kiosk »). Si plusieurs sont activés, on bascule de l’un à l’autre en haut du Kiosk.
Sans activation, le Kiosk affiche le premier Layout personnel.

**Icônes sur le bureau du Pi** (pour un Pi avec bureau, créées une fois) : *LightDeck Console* (appli en fenêtre), *LightDeck Kiosk*
(plein écran), *LightDeck Befehle* (état et aperçu des commandes dans le terminal), *LightDeck Update*, *LightDeck neu starten*.
Celles qui sont supprimées ne reviennent pas à la mise à jour ; les recréer avec `lightdeck desktop-symbole`.

La mise à jour est aussi possible dans l’appli : ☰ › Mise à jour. L’ancienne commande `lightdeck-update` (avec des options comme `--kiosk`) fonctionne toujours.

## 6. Raccorder les projecteurs

1. Brancher l’**adaptateur USB-DMX** (p. ex. Enttec DMX USB Pro, Enttec Open DMX, Eurolite USB-DMX512 Pro, DMXKing) au Pi,
   le câble DMX vers le premier projecteur.
2. Dans LightDeck, sous **Configuration › DMX & entrées**, toucher **↻ Rechercher à nouveau** à « Adaptateur USB-DMX ». L’adaptateur apparaît
   avec nom et numéro de série.
3. En haut du tableau, pour **Universe 1**, choisir l’adaptateur sous « Sortie ».
4. Sous **Configuration › Table de mixage**, monter l’adresse 1 : le projecteur réagit-il ?
   - **Non ?** Changer le **type** sous « Adaptateur USB-DMX » et réessayer. Règle générale :
     Enttec **DMX USB Pro** et DMXKing ultraDMX → « Pro RX/TX » · Enttec **Open DMX** et adaptateurs bon marché sans affichage → « Open TX » ·
     Eurolite USB-DMX512 PRO → « Eurolite » · Enttec Pro Mk2 → « Pro Mk2 ».
   - Scintillement avec « Open TX » ? Régler la **fréquence d’envoi** sur 30 Hz ou moins.
   - Si l’adaptateur n’apparaît pas du tout : essayer un autre port USB, redémarrer le Pi (menu › Redémarrage).
5. **Art-Net/sACN** (nœud réseau au lieu d’USB) : également sous Configuration › DMX & entrées, régler IP cible et Universe via ⚙.

## 7. Wi-Fi dans une salle pleine

Beaucoup de monde dans la salle signifie beaucoup de téléphones sur 2,4 GHz – la connexion avec la tablette et le téléphone devient lente ou se coupe.
LightDeck l'indique en haut à gauche (« Connexion perdue … état d'il y a … ») et se reconnecte tout seul. Mieux vaut ne pas en arriver là :

- **Désactiver l'économie d'énergie du Wi-Fi sur le Pi.** Raspberry Pi OS l'active par défaut ; le Pi répond alors en retard et
  les connexions se coupent. Une fois sur le Pi (via ssh) :
  **L’installateur LightDeck le fait automatiquement** (nouvelle installation ou en relançant l’installateur). À la main si nécessaire :
  ```
  printf '[connection]\nwifi.powersave = 2\n' | sudo tee /etc/NetworkManager/conf.d/lightdeck-wifi-powersave.conf
  sudo iw dev wlan0 set power_save off
  ```
  Vérifier : `iw dev wlan0 get power_save` affiche `Power save: off`.
- **Un routeur/point d'accès Wi-Fi dédié plutôt que le hotspot du Pi.** La radio intégrée du Pi est faible. Mieux : un petit routeur
  réservé à la technique, le Pi relié par **câble réseau**.
- Utiliser le **5 GHz** (nom distinct pour le réseau 5 GHz, y connecter la tablette et le téléphone). En 2,4 GHz, choisir un canal fixe
  (1, 6 ou 11).
- **Emplacement :** routeur ou Pi en hauteur, en vue directe de la régie, pas dans un boîtier métallique, ni derrière le rack ou sous la table.
- Dans l'interface, **masquer la vue de la salle** quand elle n'est pas utile économise des données – LightDeck n'envoie alors pas les valeurs d'éclairage en direct à cet appareil.

## En cas de problème

- LightDeck tourne-t-il ? `lightdeck status`
- Consulter le journal : `lightdeck protokoll`
- Redémarrer : `lightdeck neustart`, ou dans LightDeck sous ☰ › « Journal & redémarrage ».
- Kiosk disparu de l’écran (seul le fond d’écran est visible) : `lightdeck kiosk neu`
- `lichtpult.local` injoignable : chercher l’adresse IP du Pi dans le routeur, ou sur le Pi `lightdeck adresse`.
