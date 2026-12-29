# LightDeck Console por HTTPS

LightDeck Console habla HTTP en el puerto 9999 y, si se activa, también **HTTPS** (puerto por defecto 9443). En tu propia wifi suele bastar HTTP.
HTTPS merece la pena en estos casos:

- **Comandos de voz con micrófono** (🎤) y **«Copiar enlace»**. Los navegadores solo permiten ambas cosas por HTTPS
  (o directamente en el propio dispositivo mediante `localhost`). Sin HTTPS, los comandos se pueden escribir como texto.
- **Color con la cámara** (selector de color › 📷 Cámara). Sin HTTPS funciona allí «🖼 Imagen» o «📸 Foto».
- La wifi **no es de fiar**, p. ej. una wifi abierta para invitados. De lo contrario, contraseñas y PIN viajan sin cifrar por la red.

## Integrado: HTTPS directamente en LightDeck (recomendado)

Sin internet y sin programas adicionales. Para ello LightDeck crea su propia **autoridad de certificación (CA)** en el dispositivo.

1. En la app como administrador: activa **⚙ Ajustes › Sistema › 🔒 HTTPS**. Puerto: 9443 (se puede cambiar, 1024–65535).
2. **Instala el certificado una vez en cada dispositivo:** «📲 Instalar certificado» abre la página con un código QR. Escanéalo con el móvil
   (o abre `http://<pi>.local:9999/zertifikat`), toca «Descargar el certificado» y sigue la guía para Android, iPhone/iPad o Windows.
   «Probar» comprueba si el dispositivo confía en el certificado (✓).
3. Después abre la app en `https://<pi>.local:9443/app/` o `https://<IP>:9443/app/`. La cámara y el micrófono ya funcionan.

Conviene saber:

- Las claves se quedan solo en el dispositivo (`~/.qlcplus/lightdeck-tls`, legibles solo por el usuario). Nunca entran en proyectos, exportaciones ni copias de seguridad.
- El certificado del servidor vale 397 días y se renueva solo, también con una nueva dirección IP o un nuevo nombre. «Renovar certificado» lo hace a mano.
  La CA no cambia, así que los dispositivos que la instalaron siguen confiando.
- **Comparar la huella:** la página del certificado y los ajustes muestran la huella SHA-256 de la CA. Deben coincidir.
- **Redirigir HTTP a HTTPS** (interruptor, desactivado por defecto): las páginas del navegador pasan a HTTPS. La página del certificado, la descarga
  y la API (p. ej. para Companion) siguen accesibles por HTTP.
- **Puerto 443** (dirección sin `:9443`): en la Pi ejecuta una vez `lightdeck-update --https-443` (o `lightdeck https-443 an`) y elige el puerto 443 en la app.
- Si cedes el dispositivo, vuelve a quitar de los móviles la CA «LightDeck Console lokale CA (…)».

## Alternativa: Caddy como intermediario

Lo más sencillo es poner delante **Caddy** como intermediario (reverse proxy). Caddy genera los certificados por sí mismo.

## 1. Instalar Caddy (Raspberry Pi OS / Debian 12)

```sh
sudo apt install caddy
```

## 2. `/etc/caddy/Caddyfile`

En lugar de `raspberrypi`, escribe el nombre de tu Pi (`hostname`); en lugar de la IP, su dirección fija en la wifi:

```
raspberrypi.local, 192.168.1.50 {
    tls internal
    reverse_proxy 127.0.0.1:9999
}
```

Después: `sudo systemctl reload caddy`. La interfaz queda accesible en `https://raspberrypi.local/app/`.

Notas sobre la configuración:

- `tls internal` significa que Caddy actúa como su propia autoridad de certificación. Para dispositivos que solo están en la red local no hay otra opción,
  porque los certificados públicos (Let's Encrypt) solo los obtiene un dominio accesible desde Internet.
- Caddy reenvía correctamente por sí mismo la cabecera `Host` y los WebSockets. Así la comprobación de origen (Origin) de LightDeck Console encaja.
- **WebSocket detrás de Caddy:** Caddy deja pasar la conexión sin límite de tiempo y LightDeck envía una señal de vida (ping) cada 5 s; también vale para proxys con un límite de inactividad de 60 s. Sin embargo, un `reload` de Caddy cierra todas las conexiones abiertas (los dispositivos se reconectan tras 1–2 s). Para evitarlo, añade la línea `stream_close_delay 5m` dentro del bloque `reverse_proxy … { }` (Caddy 2.7 o posterior).
- ¿Accedes con un **nombre de dominio propio** (p. ej. `luz.miiglesia.es`)? Entonces hay que autorizar ese nombre; si no, LightDeck Console
  rechaza todas las peticiones (navegador, Companion, scripts) (protección contra DNS rebinding): en `/etc/default/lightdeck-console`
  escribe `LDC_ALLOWED_HOSTS=luz.miiglesia.es` (varios, separados por comas). Las direcciones IP, `localhost`, los nombres sin punto
  y las terminaciones locales como `.local`, `.lan` o `.fritz.box` siempre funcionan.
  Una entrada que empieza por un punto vale para todos los nombres debajo: `.firma.de` permite `pc.firma.de` (dominio de Windows, Tailscale `.ts.net`, MyFRITZ).
  Los nombres rechazados se anotan una vez en el registro.

## 3. Confirmar el certificado una vez en móviles y tabletas

Con `tls internal`, los dispositivos no conocen al principio la autoridad de certificación de Caddy y muestran una advertencia. Hay dos caminos:

- **Sencillo:** confirma la advertencia una vez en el navegador («Continuar de todos modos»). Después el micrófono suele funcionar en
  Chrome/Android. Safari en el iPhone, en cambio, exige el camino correcto.
- **Correcto:** instala el certificado raíz en los dispositivos. Está en la Pi, en
  `/var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt`.
  - **Android:** Ajustes › Seguridad › Cifrado › Instalar certificado (CA).
  - **iPhone/iPad:** abre el archivo, instala el perfil y luego actívalo en Ajustes › General › Información › Ajustes de confianza de certificados.

## 4. Opcional: bloquear HTTP desde fuera

Si quieres solo HTTPS, deja LightDeck Console accesible únicamente en local en el puerto 9999. Por ejemplo, bloquea el puerto desde fuera con el cortafuegos
(`sudo ufw allow 443/tcp`, `sudo ufw deny 9999/tcp`). Caddy sigue llegando a él mediante `127.0.0.1`.
Para el código QR del menú, abre entonces la dirección HTTPS: siempre muestra la dirección con la que se ha abierto la página.

## Docker

En el funcionamiento con Docker (consulta `lightdeck/docker/`), el puerto ya está enlazado solo a `127.0.0.1:9060`. Un Caddy (u otro
reverse proxy) en el host reenvía, p. ej. `reverse_proxy 127.0.0.1:9060`. Con un dominio real, allí también se obtiene
un certificado público.
