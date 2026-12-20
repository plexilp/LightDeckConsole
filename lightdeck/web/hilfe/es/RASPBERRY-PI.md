# LightDeck Console en la Raspberry Pi

Así se convierte una Raspberry Pi 4 o 5 en una mesa de luces. En la Pi no se compila nada: descarga paquetes ya hechos y probados de GitHub.
Las actualizaciones llegan con un solo comando.

Qué acaba funcionando:
- LightDeck Console como servicio. Arranca con la Pi, incluso sin pantalla.
- Manejo desde el navegador de cualquier móvil, tableta o PC de la misma wifi: `http://lichtpult.local:9999/app/`.
- Si quieres, la pantalla táctil de la Pi muestra LightDeck a pantalla completa como mesa de luces.
- Si quieres, VNC: ver y manejar la pantalla de la Pi desde el PC.

## 1. Preparar la tarjeta de memoria (en el PC, unos 10 minutos)

1. Instala **Raspberry Pi Imager**: https://www.raspberrypi.com/software/
2. Elige el dispositivo (Raspberry Pi 4 o 5) y el sistema operativo **«Raspberry Pi OS (64-bit)»**. Con pantalla, usa la versión **con escritorio**;
   sin pantalla basta «Lite». Elige la tarjeta de memoria.
3. En «Personalizar ajustes» (rueda dentada o «Editar»):
   - **Nombre de host:** `lichtpult`. Así la Pi se llamará `lichtpult.local` en la red.
   - Define **nombre de usuario y contraseña**, p. ej. `licht`.
   - Introduce la **wifi** (SSID y contraseña) y el país `ES`.
   - Pestaña «Servicios»: **activa SSH** (con contraseña).
4. Escribe, pon la tarjeta en la Pi y enciéndela. El primer arranque tarda 2–3 minutos.

## 2. Instalar LightDeck Console (un comando, unos 5 minutos)

En el PC, abre un terminal. En Windows, p. ej., «Windows PowerShell», y escribe:

```sh
ssh licht@lichtpult.local
```

La primera vez, responde a la pregunta con `yes` e introduce la contraseña. Después, en la Pi:

```sh
curl -fsSL https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/lightdeck-installieren.sh | bash
```

El script te hace unas preguntas breves:
- **Pantalla completa en el monitor:** tras el arranque, la pantalla de la Pi muestra LightDeck (pantalla táctil como mesa de luces).
- **Apagar la pantalla** tras 10 minutos sin uso. Al tocarla, se despierta.
- Activar **VNC**.
- **Actualizaciones automáticas** cada noche a las 3:30. Recomendación: desactivadas; es mejor actualizar tú mismo, para que nada cambie justo antes de un culto.

Al final muestra la dirección. **Al principio no hay contraseña:** cualquiera en la wifi puede hacerlo todo. Puedes protegerlo en cualquier momento en
LightDeck, en ☰ › «Acceso y PIN» › «Proteger el acceso», con contraseña de admin, PIN y roles.
Con pantalla, reinicia después una vez: `sudo reboot`.

Si primero quieres ver qué pasará: añade al comando `-s -- --probelauf` (`… | bash -s -- --probelauf`). Entonces no se cambia nada.

## 3. Manejar

- En el navegador: **`http://lichtpult.local:9999/app/`**. Si `.local` no funciona en el móvil: usa la dirección IP que mostró el script.
- En LightDeck, en ☰ › «Abrir en móvil/tableta», hay un código QR para escanear.
- En la pantalla táctil: funciona a pantalla completa. Se sale con `Alt+F4` (teclado o por VNC).
- **Para probar:** ☰ › «🎁 Cargar proyecto de ejemplo» (como admin) carga una iglesia ya preparada con focos, escenas y secuencia de luces.

## 4. Ver la pantalla de la Pi por VNC

VNC muestra en el PC la pantalla de la Pi y permite manejarla con ratón y teclado. Para controlar la luz en sí no hace falta;
eso se hace en el navegador. VNC sirve para ajustar algo en la Pi (wifi, pantalla, salir de la pantalla completa).

**Activarlo en la Pi** (si no lo respondiste ya con «sí» en la instalación):

```sh
lightdeck vnc an
sudo reboot
```

Alternativa a mano: `sudo raspi-config` → *Interface Options* → *VNC* → *Yes*.

**Conectar desde el PC:**

1. Instala **RealVNC Viewer**: https://www.realvnc.com/es/connect/download/viewer/ (gratuito, se puede usar sin cuenta).
   Salta el inicio de sesión con «Use RealVNC Viewer without signing in».
2. Arriba, en el campo de dirección, escribe **`lichtpult.local`** o la IP de la Pi (p. ej. `192.168.178.78`). Intro.
3. Introduce el nombre de usuario y la contraseña **de la Pi**, es decir, los del Raspberry Pi Imager, no la contraseña de LightDeck.
4. Aparece la pantalla de la Pi, con LightDeck a pantalla completa si está en marcha. **Salir de la pantalla completa:** `Alt+F4`.

**Si no funciona:**
- «Conexión rechazada»: VNC no está en marcha. En la Pi, ejecuta `lightdeck vnc an` y después `sudo reboot`.
- Comprobar si VNC está en marcha: `ss -ltn | grep 5900`. Una línea con `:5900` significa que VNC espera conexiones.
- Imagen negra o diminuta en una Pi **sin** pantalla conectada: `sudo raspi-config` → *Display Options* →
  *VNC Resolution* → p. ej. 1920x1080, y reinicia.
- La Pi debe funcionar con escritorio («Raspberry Pi OS with desktop») e iniciar sesión automáticamente. Es lo habitual en el Imager.
  Con «Lite» no hay pantalla que VNC pueda mostrar.
- En lugar de RealVNC también sirve **TigerVNC Viewer**. La dirección es entonces `lichtpult.local:5900`.

### 4b. La pantalla de la Pi en el navegador (sin programa visor, también sin monitor en la Pi)

Para una Pi **sin pantalla conectada**: el escritorio de la Pi aparece en el navegador, tanto en el PC como en la tableta.
Requisito: «Raspberry Pi OS (64-bit)» **con escritorio**.

1. Actívalo en la Pi (en la primera instalación se pregunta):
   ```sh
   lightdeck vnc-browser an
   sudo reboot
   ```
2. Ábrelo en el navegador: **`https://lichtpult.local:6080`**. Ojo: **https**, no http.
3. La primera vez el navegador avisa («La conexión no es privada») porque la Pi ha emitido su propio certificado.
   Elige *Avanzado* → *Continuar a lichtpult.local*. Solo hace falta una vez.
4. Introduce el nombre de usuario y la contraseña **de la Pi**. Aparece el escritorio.

Por qué https: el cifrado VNC de Raspberry Pi OS necesita funciones del navegador que solo existen con https.
Desactivar: `lightdeck vnc-browser aus`.

> **Problema conocido:** con el ajuste estándar de Raspberry Pi OS (wayvnc), puede que el navegador rechace el inicio de sesión
> («Failed to connect to server», en la consola «Unsupported security types (types: 262)»). Hasta que se resuelva, usa
> **RealVNC Viewer** (apartado 4), que funciona con el mismo ajuste.

## 5. El comando `lightdeck`: todo en la Pi

Entra en la Pi por `ssh` (p. ej. `ssh licht@lichtpult.local`) y escribe, **sin sudo** (el comando lo pide por sí mismo si hace falta). Los subcomandos de `lightdeck` están en alemán y se escriben tal cual:

```sh
lightdeck hilfe               # mostrar todos los comandos
lightdeck status              # ¿está en marcha LightDeck? Versión, direcciones, ajustes
lightdeck adresse             # direcciones para móvil, tableta y PC
lightdeck version

lightdeck start | stopp | neustart
lightdeck autostart an|aus    # arrancar con la Pi
lightdeck protokoll           # registro en directo (Ctrl+C lo termina)

lightdeck update              # descargar la última versión; los proyectos y ajustes se conservan
lightdeck fassung stabil      # en adelante, solo versiones liberadas (… entwicklung: la última versión probada)

lightdeck kiosk an|aus        # la pantalla de la Pi muestra el Kiosk a pantalla completa (solo botones, sin escenario ni edición)
lightdeck kiosk neu           # volver a abrir el Kiosk en la pantalla (p. ej. tras Alt+F4)
lightdeck bildschirm-aus an|aus   # apagar la pantalla tras 10 minutos sin uso
lightdeck vnc an|aus          # VNC (apartado 4)
lightdeck vnc-browser an|aus  # pantalla de la Pi en el navegador (apartado 4b)
lightdeck auto-update an|aus  # actualizar cada noche a las 3:30
lightdeck einstellungen       # ajustes guardados

lightdeck deinstallieren          # quitar LightDeck; los proyectos se conservan
lightdeck deinstallieren --alles  # además, borrar proyectos y ajustes (¡haz antes una copia de seguridad!)
```

Tras `kiosk` o `vnc`, reinicia una vez: `sudo reboot`.

**Kiosk en Pi más nuevas (escritorio Wayland):** LightDeck aparece como ventana maximizada sin barra de direcciones; la barra de tareas sigue
visible. La pantalla completa real con Chromium se queda en blanco en algunas pantallas. Si aun así quieres probarla:
`echo LDC_KIOSK_VOLLBILD=1 > ~/.config/lightdeck/kiosk.env`, y después `lightdeck kiosk neu`.

**Qué muestra el Kiosk:** solo los botones, sin escenario, edición ni menú. Qué layouts se muestran se decide en la app: elige el layout
y luego ☰ › «🖥 Liberar para el Kiosk» (de nuevo: «Quitar del Kiosk»). Si hay varios liberados, en el Kiosk se cambia entre ellos arriba.
Sin liberar ninguno, el Kiosk muestra el primer layout propio.

**Iconos en el escritorio de la Pi** (en una Pi con escritorio, se crean una vez): *LightDeck Console* (app en ventana), *LightDeck Kiosk*
(pantalla completa), *LightDeck Befehle* (estado y resumen de comandos en el terminal), *LightDeck Update*, *LightDeck neu starten*.
Los que borres no vuelven con la actualización; créalos de nuevo con `lightdeck desktop-symbole`.

También se puede actualizar en la app: ☰ › Actualizar. El comando anterior `lightdeck-update` (con opciones como `--kiosk`) sigue funcionando.

## 6. Conectar los focos

1. Conecta un **adaptador USB-DMX** (p. ej. Enttec DMX USB Pro, Enttec Open DMX, Eurolite USB-DMX512 Pro, DMXKing) a la Pi
   y el cable DMX al primer foco.
2. En LightDeck, en **Configurar › DMX y entradas**, en «Adaptador USB-DMX», pulsa **↻ Buscar de nuevo**. El adaptador aparece
   con su nombre y número de serie.
3. Arriba, en la tabla, en **Universe 1**, en «Salida», elige el adaptador.
4. En **Configurar › Mesa de mezclas**, sube la dirección 1: ¿reacciona el foco?
   - **¿No?** En «Adaptador USB-DMX», cambia el **tipo** y prueba de nuevo. Regla general:
     Enttec **DMX USB Pro** y DMXKing ultraDMX → «Pro RX/TX» · Enttec **Open DMX** y adaptadores baratos sin pantalla → «Open TX» ·
     Eurolite USB-DMX512 PRO → «Eurolite» · Enttec Pro Mk2 → «Pro Mk2».
   - ¿Parpadeo con «Open TX»? Ajusta la **frecuencia de envío** a 30 Hz o menos.
   - Si el adaptador no aparece en absoluto: prueba otro puerto USB y reinicia la Pi (menú › Reinicio).
5. **Art-Net/sACN** (nodo de red en lugar de USB): también en Configurar › DMX y entradas; con ⚙ se ajustan la IP de destino y el Universe.

## 7. Wifi en salas llenas

Mucha gente en la sala significa muchos móviles en 2,4 GHz: la conexión con la tableta y el móvil se vuelve lenta o se corta.
LightDeck lo indica arriba a la izquierda («Conexión perdida … estado de hace …») y se reconecta solo. Mejor no llegar a eso:

- **Desactivar el ahorro de energía del wifi en la Pi.** Raspberry Pi OS lo activa de fábrica; la Pi responde entonces con retraso y
  las conexiones se cortan. Una vez en la Pi (por ssh):
  **El instalador de LightDeck lo hace automáticamente** (en una instalación nueva o al volver a ejecutar el instalador). A mano, si hace falta:
  ```
  printf '[connection]\nwifi.powersave = 2\n' | sudo tee /etc/NetworkManager/conf.d/lightdeck-wifi-powersave.conf
  sudo iw dev wlan0 set power_save off
  ```
  Comprobar: `iw dev wlan0 get power_save` muestra `Power save: off`.
- **Un router/punto de acceso wifi propio en lugar del hotspot de la Pi.** La radio integrada de la Pi es débil. Mejor: un router pequeño
  solo para la técnica, con la Pi conectada por **cable de red**.
- Usar **5 GHz** (nombre propio para la red de 5 GHz, conectar allí la tableta y el móvil). En 2,4 GHz, elegir un canal fijo
  (1, 6 u 11).
- **Ubicación:** router o Pi en alto y con línea de visión a la mesa, no en una caja metálica, ni detrás del rack o bajo la mesa.
- En la interfaz, **ocultar la vista de la sala** cuando no se necesita ahorra datos: LightDeck ya no envía valores de luz en directo a ese dispositivo.

## Si algo no funciona

- ¿Está en marcha LightDeck? `lightdeck status`
- Ver el registro: `lightdeck protokoll`
- Reiniciar: `lightdeck neustart`, o en LightDeck en ☰ › «Registro y reinicio».
- El Kiosk ha desaparecido de la pantalla (solo se ve el fondo): `lightdeck kiosk neu`
- No se puede acceder a `lichtpult.local`: busca la dirección IP de la Pi en el router o ejecuta en la Pi `lightdeck adresse`.
