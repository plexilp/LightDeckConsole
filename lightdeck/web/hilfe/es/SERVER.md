# LightDeck Console en un servidor (Docker/Portainer)

Para probar y hacer demostraciones sin un dispositivo propio, p. ej. en un servidor alquilado. Allí no hay focos conectados.
Para luz real, LightDeck debe estar en una Raspberry Pi o un PC con adaptador DMX (consulta [Raspberry Pi](RASPBERRY-PI.md)).

Tras cada prueba correcta, GitHub construye una imagen lista: `ghcr.io/plexilp/lightdeckconsole:entwicklungsstand`
(la última versión probada) o `:stabil` (versión liberada). Así el servidor no tiene que compilar nada.

## 1. Imagen

La imagen es pública, Portainer no necesita iniciar sesión en GitHub. (Si la descarga fallara aun así con
«unauthorized»: revisa la visibilidad en GitHub, en Packages › lightdeckconsole › Package settings.)

## 2. Puerto

El stack ocupa de forma fija el puerto **9062** (solo local, `127.0.0.1`). Para Caddy, en el archivo central `/opt/ports-caddy.env`:

```
PORT_LIGHTDECK=9062
```

Después `sudo systemctl restart caddy`: un `reload` no lee las líneas nuevas de este archivo.

## 3. Crear el stack en Portainer

**Stacks › Add stack › Repository:**

- Repository URL: `https://github.com/plexilp/LightDeckConsole`
- Reference: `refs/heads/develop` (versión de desarrollo); más adelante `refs/heads/master` para «Estable»
- Compose path: `lightdeck/docker/server/docker-compose.yml`
- **Deploy the stack**

Para «Estable», añade además en `/opt/ports-caddy.env`: `LIGHTDECK_IMAGE_TAG=stabil`.

## 4. Caddy (con Authelia)

En `/etc/caddy/Caddyfile`, como en las demás páginas protegidas:

```
dmx.plexdev.de {
    import authelia
    import proxy {$PORT_LIGHTDECK}
}
```

`sudo systemctl reload caddy`: después LightDeck queda accesible en `https://dmx.plexdev.de/app/`.
Con `redir / /app/` en el bloque, también `https://dmx.plexdev.de/` lleva directamente allí.

- Detrás de Authelia, LightDeck no necesita contraseña propia: quien haya iniciado sesión en Authelia puede hacerlo todo.
  **Sin Authelia**, define de inmediato una contraseña de admin en ☰ › Acceso y PIN; si no, cualquiera desde Internet puede hacerlo todo.
- El nombre `dmx.plexdev.de` está autorizado en el archivo del stack (`LDC_ALLOWED_HOSTS`). Cualquier otro nombre debe
  añadirse allí; si no, LightDeck rechaza todas las peticiones (navegador, Companion, scripts) (protección contra DNS rebinding).
- Para probar: ☰ › Cargar proyecto de ejemplo.
- **WebSocket detrás de Caddy:** Caddy deja pasar la conexión sin límite de tiempo y LightDeck envía una señal de vida (ping) cada 5 s; también vale para proxys con un límite de inactividad de 60 s. Sin embargo, un `reload` de Caddy cierra todas las conexiones abiertas (los dispositivos se reconectan tras 1–2 s). Para evitarlo, añade la línea `stream_close_delay 5m` dentro del bloque `reverse_proxy … { }` (Caddy 2.7 o posterior).
  Con `import proxy …` no es posible; usa en su lugar `reverse_proxy 127.0.0.1:{$PORT_LIGHTDECK} { stream_close_delay 5m }`.

## 5. Actualizar

**Con el botón de LightDeck (recomendado):**

1. En Portainer, en el stack, activa **GitOps updates**, mecanismo **Webhook**, y **Re-pull image**.
   Copia la dirección del webhook que se muestra.
2. Añádela en `/opt/ports-caddy.env`:
   `LIGHTDECK_UPDATE_WEBHOOK=<dirección del webhook>`
   (la dirección debe ser accesible desde el contenedor, p. ej. mediante vuestro dominio de Portainer).
3. Vuelve a desplegar el stack una vez (**Pull and redeploy**).

Después, LightDeck muestra en **☰ › Actualización** (punto rojo en el menú) cuándo hay una versión nueva.
«Actualizar ahora» hace que Portainer descargue la imagen nueva y reinicie el contenedor (1–2 minutos).
Los proyectos y ajustes están en el volumen `lightdeck-data` y se conservan.

**Automático (Portainer consulta el repositorio Git, «polling»):**

Portainer vuelve a desplegar en cuanto hay un commit nuevo en la rama vigilada. En `develop`, sin embargo, el commit llega
enseguida, pero la imagen Docker correspondiente solo ~25 minutos después (tras las pruebas); entonces Portainer descargaba la imagen aún antigua
y después ya no volvía a hacerlo. Por eso la CI actualiza ramas propias solo **cuando la imagen ya está publicada**:

| Canal | Rama para Portainer | Etiqueta de la imagen |
|---|---|---|
| Versión de desarrollo | `server-entwicklungsstand` | `entwicklungsstand` |
| Estable | `server-stabil` | `stabil` |

En Portainer, en el stack: **GitOps updates** activado, mecanismo **Polling**, **Repository reference**
`refs/heads/server-entwicklungsstand` (o `refs/heads/server-stabil`), **Re-pull image** activado.
Después, cada versión nueva estará en el servidor, como mucho, un intervalo de consulta después de que la CI se ponga en verde.

**A mano:** en Portainer, en el stack, **Pull and redeploy** (con «Re-pull image»).

Si vuestra versión de Portainer no ofrece webhook, LightDeck muestra igualmente que hay una actualización; solo
falta el botón.
