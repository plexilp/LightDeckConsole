# LightDeck Console sur un serveur (Docker/Portainer)

Pour essayer et présenter sans appareil dédié, p. ex. sur un serveur loué. Aucun projecteur n’y est raccordé.
Pour de la vraie lumière, LightDeck doit tourner sur un Raspberry Pi ou un PC avec adaptateur DMX (voir [Raspberry Pi](RASPBERRY-PI.md)).

Après chaque test réussi, GitHub construit une image prête à l’emploi : `ghcr.io/plexilp/lightdeckconsole:entwicklungsstand`
(dernière version testée) ou `:stabil` (version validée). Le serveur n’a donc rien à compiler lui-même.

## 1. Image

L’image est publique, Portainer n’a pas besoin de connexion à GitHub. (Si le téléchargement échoue quand même avec
« unauthorized » : vérifiez la visibilité sur GitHub sous Packages › lightdeckconsole › Package settings.)

## 2. Port

La pile utilise le port fixe **9062** (en local uniquement, `127.0.0.1`). Pour Caddy, dans le fichier central `/opt/ports-caddy.env` :

```
PORT_LIGHTDECK=9062
```

Ensuite `sudo systemctl restart caddy` – un `reload` ne relit pas les nouvelles lignes de ce fichier.

## 3. Créer la pile (stack) dans Portainer

**Stacks › Add stack › Repository :**

- Repository URL : `https://github.com/plexilp/LightDeckConsole`
- Reference : `refs/heads/develop` (version de développement) – plus tard `refs/heads/master` pour « Stable »
- Compose path : `lightdeck/docker/server/docker-compose.yml`
- **Deploy the stack**

Pour « Stable », ajoutez en plus dans `/opt/ports-caddy.env` : `LIGHTDECK_IMAGE_TAG=stabil`.

## 4. Caddy (avec Authelia)

Dans `/etc/caddy/Caddyfile`, comme pour les autres sites protégés :

```
dmx.plexdev.de {
    import authelia
    import proxy {$PORT_LIGHTDECK}
}
```

`sudo systemctl reload caddy` – LightDeck est ensuite accessible sur `https://dmx.plexdev.de/app/`.
Avec `redir / /app/` dans le bloc, `https://dmx.plexdev.de/` y mène aussi directement.

- Derrière Authelia, LightDeck n’a pas besoin de son propre mot de passe : toute personne connectée à Authelia peut tout faire.
  **Sans Authelia**, définissez immédiatement un mot de passe admin sous ☰ › Accès, sinon n’importe qui sur Internet peut tout faire.
- Le nom `dmx.plexdev.de` est autorisé dans le fichier de la pile (`LDC_ALLOWED_HOSTS`). Un autre nom doit y être
  ajouté, sinon LightDeck refuse toutes les requêtes (navigateur, Companion, scripts) (protection contre le DNS rebinding).
- Pour essayer : ☰ › Charger le projet d’exemple.
- **WebSocket derrière Caddy :** Caddy transmet la connexion sans limite de temps et LightDeck envoie un signe de vie (ping) toutes les 5 s – cela convient aussi aux proxys avec une limite d'inactivité de 60 s. Un `reload` de Caddy ferme cependant toutes les connexions ouvertes (les appareils se reconnectent après 1–2 s). Pour l'éviter, ajoutez la ligne `stream_close_delay 5m` dans le bloc `reverse_proxy … { }` (Caddy 2.7 ou plus récent).
  Ce n'est pas possible avec `import proxy …` ; utilisez alors `reverse_proxy 127.0.0.1:{$PORT_LIGHTDECK} { stream_close_delay 5m }`.

## 5. Mettre à jour

**Avec le bouton dans LightDeck (recommandé) :**

1. Dans Portainer, sur la pile, activez **GitOps updates**, mécanisme **Webhook**, **Re-pull image** activé.
   Copiez l’adresse du webhook affichée.
2. Ajoutez-la dans `/opt/ports-caddy.env` :
   `LIGHTDECK_UPDATE_WEBHOOK=<adresse du webhook>`
   (l’adresse doit être joignable depuis le conteneur, p. ex. via votre domaine Portainer).
3. Redéployez la pile une fois (**Pull and redeploy**).

Ensuite, LightDeck indique sous **☰ › Mise à jour** (point rouge sur le menu) qu’une nouvelle version existe.
« Mettre à jour maintenant » fait récupérer la nouvelle image par Portainer et redémarrer le conteneur (1–2 minutes).
Les projets et réglages se trouvent dans le volume `lightdeck-data` et sont conservés.

**Automatiquement (Portainer interroge le dépôt Git, « polling ») :**

Portainer redéploie dès qu’un nouveau commit arrive dans la branche surveillée. Sur `develop`, le commit arrive toutefois
tout de suite, l’image Docker correspondante seulement ~25 minutes plus tard (après les tests) – Portainer récupérait alors l’ancienne image
et plus jamais ensuite. C’est pourquoi la CI met à jour des branches dédiées seulement **une fois l’image publiée** :

| Canal | Branche pour Portainer | Tag d’image |
|---|---|---|
| Développement | `server-entwicklungsstand` | `entwicklungsstand` |
| Stable | `server-stabil` | `stabil` |

Dans Portainer, sur la pile : **GitOps updates** activé, mécanisme **Polling**, **Repository reference**
`refs/heads/server-entwicklungsstand` (ou `refs/heads/server-stabil`), **Re-pull image** activé.
Ensuite, chaque nouvelle version est sur le serveur au plus tard un intervalle d’interrogation après la CI verte.

**À la main :** dans Portainer, sur la pile, **Pull and redeploy** (avec « Re-pull image »).

Si votre version de Portainer ne propose pas de webhook, LightDeck indique quand même qu’une mise à jour existe – seul le bouton
manque alors.
