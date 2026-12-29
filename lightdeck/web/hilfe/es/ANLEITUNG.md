# LightDeck Console – Manual

LightDeck Console es un control de luces para el navegador. Se ejecuta en un ordenador pequeño (p. ej. una Raspberry Pi) sin pantalla.
Se maneja desde el móvil, la tableta o el PC de la misma wifi. LightDeck Console es un **fork de QLC+** (Q Light Controller Plus).
La técnica de iluminación de fondo es QLC+; encima hay una interfaz nueva y sencilla.

Toca una sección para desplegarla o busca arriba una palabra clave (p. ej. «Pausa», «Micrófono», «Dirección»).

> **Nota sobre los comandos de voz y de consola:** los comandos de voz (p. ej. «Gottesdienst an», «Master 50 Prozent», «alles aus») y los subcomandos del comando `lightdeck` (`lightdeck status`, `lightdeck update` …) están en alemán y se dicen o se escriben tal cual. Aquí se explican en español, pero los ejemplos se dejan en alemán.

## Abrir en el navegador

- `http://<IP-de-la-Pi>:9999/app/`: la interfaz de LightDeck. La IP la muestra, p. ej., el router o, en la Pi, `hostname -I`.
- Normalmente también funciona el nombre: `http://<nombre-de-la-Pi>.local:9999/app/` (p. ej. `raspberrypi.local`). El paquete anuncia LightDeck Console en la red mediante mDNS (Avahi); algunos móviles Android antiguos no conocen `.local`: en ese caso usa la IP o el código QR.
- El micrófono 🎙 necesita HTTPS: consulta [HTTPS.md](HTTPS.md) (Caddy delante, unos 5 minutos). El dictado del teclado del móvil funciona también sin él.
- Tras la instalación, LightDeck está **abierto**: cualquiera en la wifi puede hacerlo todo, sin contraseña.
- Proteger: ⚙ Ajustes › «Acceso» › **«Proteger el acceso»**, define una contraseña de admin. Después los demás solo pueden ver sin iniciar sesión
  (ajustable hasta «manejar»); los admins inician sesión arriba a la derecha. Además hay PIN para operador y técnico.

**Abrir en el móvil:** ☰ › «📱 Abrir en móvil/tableta (código QR)» muestra un código QR. Escanéalo con la cámara del móvil; el móvil debe estar en la misma wifi. Para tabletas junto a la mesa, en ☰ › «Enlace de Kiosk para este layout» hay un código QR que muestra solo el layout elegido.

**Asistentes** (☰ › «🪄 Asistentes», todo opcional, primero vista previa): un **layout** ya hecho, **ambientes de color** como escenas (cálido/frío, año litúrgico, colores complementarios, degradado izquierda→derecha, multicolor por grupo), **efectos de movimiento** para Moving Heads (círculo, ocho, onda, abanico, Ballyhoo) y **plantillas de lista de cues** (culto, devocional, concierto, bautismo; ambientes preasignados, cada paso espera a «Siguiente»).

**Botón Atrás** (navegador o móvil): retrocede dentro de la app, al área anterior o al subárea de Configurar; si hay un diálogo abierto, lo cierra.

**¿Eres nuevo?** ☰ › «✓ Primeros pasos» te guía paso a paso por la configuración (salida, focos, grupos, sala, escenas, guardar, PIN) y muestra qué está ya hecho.

**Para probar:** ☰ › **Proyectos …** › «🎁 Cargar proyecto de ejemplo» (como admin): «Nuestra iglesia», «Iglesia con Moving Heads» o «Escenario» con focos, escenas y secuencias de luces ya preparados. Sustituye al proyecto actual. Además, tres ejemplos por categoría: **escenarios** (cabaret, teatro, banda), **salas** (salón parroquial, salón de actos, salón de fiestas), **iglesias** (iglesia moderna, capilla, iglesia grande con crucero) y **exterior** (aire libre, patio con fachada, fiesta en el jardín).

**Elegir solo el espacio (entorno):** al crear un proyecto nuevo (☰ › Proyectos › «Proyecto nuevo …») o después en Sala › Mobiliario y sala › «🏛 Cargar entorno …», con reguladores (tamaño, filas, anfiteatro, trusses, crucero, tamaño de la carpa …) y vista previa en 3D o en planta. Focos, escenas, grupos y diseños se mantienen; si se desea, los focos se desplazan en proporción, y se indican los que quedan fuera del nuevo espacio. Los lugares al aire libre tienen cielo y suelo en lugar de paredes y techo.

## Manejar (desde operador)

Blackout, Apagar todo y el Master se ven en todas las áreas, a la derecha (en el móvil, abajo).

### Cabecera, herramientas y colores

Arriba solo quedan: el **punto de estado** con «LightDeck», las áreas (Manejar, Lista de cues, Live, Configurar, Sala), en Manejar el gran
**✎ Editar**, **🧰 Herramientas** y **☰**. En 🧰 están 👤 iniciar/cerrar sesión, 🎤 Hablar (tecla V), ▭ Escenario (tecla S), pantalla completa
y recargar. Sin sesión, **🔑 Iniciar sesión** aparece directamente arriba. Elegir layout, **◐ Grupos** y **＋ Guardar ambiente** están en
Manejar encima de los botones. Las filas largas de botones muestran las acciones principales; lo poco usado está en **⋯ Más** (tocar abre,
tocar fuera o Escape cierra). En modo edición toda la superficie tiene un **marco naranja** y arriba la barra «✎ Editar … ✓ Listo».

Cada área tiene un color, igual en pestañas, navegación, títulos y enlaces: **naranja** escenas, colores, Manejar (y todos los botones
principales) · **violeta** canciones · **azul** listas de cues, secuencias, planificador · **turquesa** efectos, movimientos, Live ·
**rosa** shows, audio y vídeo · **verde** sala, focos, grupos · **gris** sistema · **rojo** peligro (borrar, blackout, emergencia).

### Botones, Master, Blackout

Cada escena y cada secuencia de luces es un botón: tocarlo lo activa o lo desactiva. El **Master** regula todo a la vez;
**Blackout** apaga al instante (tócalo de nuevo: vuelve la luz).

### Acceso rápido a grupos (◐)

Toca un grupo y elige directamente el color y la intensidad. Esto tiene **prioridad sobre las escenas**, hasta «Liberar».
Un toque en el campo de color del extremo derecho abre el **selector de color grande** con «Usados recientemente» y colores propios (paletas).
El selector de color tiene tres pestañas: **Colores** (plantillas, usados recientemente, paletas), **Campo de color** (arrastra con el dedo
el tono y la saturación; debajo, la intensidad) y **Reguladores** (rojo, verde, azul por separado, también como número; arriba el valor hex). El campo de color y los reguladores actúan
**al instante**: en una escena ves el color ya mientras arrastras. Vale en todas partes donde hay un punto de color (escenas, grupos, patrones RGB, layout).

**Blanco y ámbar automáticos:** los focos con canal blanco y/o ámbar usan estos LED por sí solos cuando eliges un color. La parte blanca
del color (el menor de rojo/verde/azul) va al LED blanco, el resto cálido (rojo con algo de verde) al ámbar, y solo lo que queda sigue en
rojo/verde/azul: así «blanco cálido» luce con blanco y algo de ámbar, «dorado» con ámbar, «blanco frío» con blanco y un poco de azul. El canal más
fuerte queda tan alto como con la mezcla RGB pura. El **UV** nunca se mezcla automáticamente (apenas visible, hace brillar lo blanco): UV solo a
mano. En la pestaña **Reguladores**, blanco y ámbar aparecen entonces en gris con «automático»; si mueves uno, vale tu valor («a mano»),
**↺ automático** lo deshace. Desactivar (para todo el proyecto): **Configurar › DMX y entradas › Mezclar blanco y ámbar automáticamente**; entonces
solo mezclan rojo/verde/azul como antes. Las escenas existentes conservan sus valores hasta que vuelvas a fijar el color; las partes de canción se
recalculan al editarlas. Las paletas de color guardan blanco/ámbar/UV como valores fijos: las aplica QLC+ por sí mismo, sin automatismo. La pestaña **Colores** ofrece colores de escenario intensos en el orden del círculo cromático y cuatro blancos (luz de vela a blanco frío); debajo, solo si los focos tienen el canal, plantillas **con los LED adicionales**: W, WW, KW (LED blanco puro, cálido, frío), A (LED ámbar) y UV o UV+B (UV al máximo con un violeta o azul oscuro).

### Tomar un color: cuentagotas, cámara, imagen

Abajo en el selector de color (en todos los sitios con un punto de color) puedes tomar un color de la realidad:

- **📷 Cámara:** cámara trasera con una cruz en el centro. Apunta a algo de color (jersey, tela, flores): los focos elegidos muestran el
  color **al momento** (como mucho 10 veces por segundo). **«✓ Aplicar»** fija el color, **«Cancelar»** restaura el color anterior. En el
  navegador la cámara solo funciona por **HTTPS** o directamente en el equipo (`localhost`); si no, aparece un aviso con un enlace a la
  [guía HTTPS](HTTPS.md) y la opción de usar una imagen.
- **🖼 Imagen / 📸 Foto:** elige una imagen o haz una foto (funciona también sin HTTPS), luego toca la imagen o arrastra la cruz. La lupa
  muestra el punto ampliado, el marco dentro la zona medida. La imagen se queda en el equipo, no se sube nada; las fotos grandes se
  reducen.
- **💧 Cuentagotas** (solo Chrome/Edge en el PC): tomar un color de cualquier parte de la pantalla, p. ej. de una imagen o una web.

Se mide la **media de una zona pequeña** (15 × 15 píxeles); con la cámara además se suaviza en el tiempo. Después el color se **refuerza**
para la luz: brillo máximo (cuánta luz, lo regula el control de brillo) y más saturación: un jersey rojo con la luz de la sala se vuelve un
rojo claro en vez de rojo grisáceo. Lo casi gris se vuelve blanco (queda un ligero tono, p. ej. blanco cálido), lo muy oscuro se vuelve
negro (focos apagados). **«Color original (sin reforzar)»** toma el color tal cual se midió. El blanco, ámbar y UV de los focos se mezclan
como con cualquier otro color.

### Layout «Automático»

Sin un layout propio, Manejar muestra el layout **Automático**. Se crea a partir del proyecto y se actualiza solo: una escena, un grupo o una
regla nuevos aparecen enseguida, sin recargar. Las páginas sin contenido se ocultan. Las páginas:

- **Todas las funciones**: todas las fichas con filtro (escenas, chasers, efectos), como antes.
- **Ambientes**: las escenas como fichas con una muestra de color, agrupadas por carpetas y canciones.
- **Efectos**: matrices RGB (con una pequeña vista previa), secuencias, movimientos y colecciones: ficha para iniciar/detener, al lado un
  fader para la intensidad y arriba un elemento **Tempo** para todo lo que tiene tempo.
- **Grupos**: por grupo un fader de brillo (el mismo control que cualquier fader de grupo) y **Color** con **encender/apagar**. El color
  funciona como el acceso rápido a grupos (prioridad sobre las escenas); «apagar» libera el grupo.
- **Listas de cues y shows**: un elemento de lista de cues por lista, un elemento show por show.
- **Música**: «Luz según la música» encendida/apagada y las escenas que inician sus reglas.

«Automático» no se puede editar. En lugar de ✎ arriba aparece **Copiar como diseño**: lo convierte en un layout normal que puedes cambiar
libremente (las escenas nuevas ya no aparecen allí solas). Si ya existe una copia, LightDeck pregunta: sobrescribirla o conservar ambas.

### Editar layouts propios

✎ **Editar**: añade botones, faders y títulos, crea páginas.
- **Ordenar:** arrastra los elementos (en el borde la página se desplaza; en el móvil, mantén pulsado un momento y luego arrastra) o, en el menú, **«⤵ Mover a …»**
  directamente debajo de un título, al principio o al final.
- **Menú** (clic derecho o pulsación larga): editar, asignar tecla, **🎛 Aprender tecla o MIDI** (basta con pulsar la tecla del controlador
  o del teclado), abrir la escena en Configurar …
- **↶ ↷** en la barra de edición (o Ctrl+Z / Ctrl+Y) deshacen cambios del layout.
- **Escenas nuevas aquí** (en «⋯ Página y layout»): cada escena nueva aparece automáticamente como botón en esta página, también si se crea
  en otro dispositivo, por voz o como copia. Funciona en varios layouts a la vez (una página por layout).
- **Por página** (en «⋯ Página y layout»): **solo una escena activa**, **Fundido** (p. ej. 2 s) y **colocar libremente**: los elementos se colocan libremente con huecos,
  arrastrar los recoloca, la esquina cambia el tamaño. En el móvil se agrupan en el orden de lectura.
- **Arrastrar para cambiar el tamaño** funciona en medios pasos (un botón puede medir, p. ej., 1½ de ancho). Los botones pequeños ocupan los huecos junto a los grandes.
- **Colocación libre, pero en una pantalla más pequeña** (p. ej. creado en el PC, usado en la Pi): elige en «Pantallas más pequeñas»:
  **reducir** (por defecto: todo se reduce por igual, con la colocación original), **repartir** (uno debajo de otro en el orden de lectura) o
  **desplazar lateralmente** (tamaño original). Vale el ancho con el que se cambiaron posiciones por última vez.
- Los elementos Lista de cues y Tempo se adaptan a botones pequeños: primero desaparece lo secundario (a continuación, notas) y luego los botones pasan a ser iconos.
- **🪄 Asistente de layout:** crea un layout listo (culto, alabanza/concierto o sencillo) a partir de lo que hay en el proyecto.

### Elementos especiales del layout («+ Más …»)

- **Grupo solo:** solo una escena activa a la vez; con **Transición**, la escena nueva entra en fundido mientras la anterior sale.
- **Lista de cues:** Siguiente/Anterior/⏸ Pausa/Stop en la mesa. Opcionalmente «Mostrar los pasos»: desplázate por la lista, al tocar se salta al paso,
  ⏭ salta el paso siguiente, ✎ reordena pasos, cambia notas o quita pasos. Con tiempo de espera fijo corre una cuenta atrás.
- **Campo XY** (orientar Moving Heads), **patrón RGB** (patrón, color, intensidad en directo), **Reloj** (hora, cronómetro, cuenta atrás),
  **Blackout/Apagar todo**, **Master/Submaster**, **Luz según la música**, **Tempo** (marca el ritmo o ajusta los BPM: las listas de cues vinculadas,
  los patrones RGB y los movimientos lo siguen).
- **Fader «Intensidad (Dimmer) de focos/grupos»:** regula el Dimmer además del color de la escena, para que los colores se vean.
- **Faders iguales = un solo control:** los faders con el mismo destino y los mismos ajustes (p. ej. «Canales» sobre el mismo grupo de
  canales con el mismo desde/hasta) comparten un valor: el mando está en la misma posición en todos los layouts y dispositivos, también tras
  recargar. Si faders con otros ajustes, el acceso rápido o una prueba de canales controlan los mismos canales, el fader muestra
  **«controlado por: …»** y la salida real en discontinuo. Gana el **último movido** (LTP): moverlo recupera los canales. Liberar abajo del
  todo solo libera sus propios canales; lo que otro fader aún mantiene se queda. Los faders de intensidad se mezclan (gana el más brillante).
- **Show:** el show elegido con ▶/⏸, ■, tiempo, progreso (tocar salta), «a continuación» y pequeños botones de marcador; notas opcionales.
  Una tecla en el elemento alterna reproducir/pausa.
- **Imagen de la sala:** el escenario (vista 3D) como botón; arrastra la esquina para cambiar ancho y alto como en cualquier botón. Si está en la página, la imagen grande de la sala de arriba desaparece. En sus ajustes (✎): **Vista: 3D o plano**.

### Kiosk en la pantalla de la Pi

La pantalla pequeña de la Pi muestra a pantalla completa solo botones, Master, Blackout y Apagar todo, sin escenario, edición ni menú.
Qué layouts: elige el layout y luego ☰ › **«🖥 Kiosk …»** › casilla **«Mostrar también este layout en la pantalla de la Pi»**. Si hay varios liberados, en el Kiosk se cambia arriba.
Se activa en la Pi con `lightdeck kiosk an` (consulta el [manual de la Raspberry Pi](RASPBERRY-PI.md)).

### Imagen de la sala arriba: altura y mostrar/ocultar

Bajo la imagen de la sala hay un **tirador** (una barrita): arrastrarlo cambia la altura, que se recuerda por área (Manejar, Lista de cues, Live …) y dispositivo;
un **doble toque** la restablece. 🧰 Herramientas › «▭ Escenario» (o tecla S) la oculta por completo. Para ahorrar espacio en la tableta: pon la imagen de la sala como botón en el layout.

### Apariencia: barra master a la izquierda, escenario a la izquierda o derecha

⚙ Ajustes › 📱 Este dispositivo › **🪟 Apariencia**:

- **Barra master** (Master, Blackout, Apagar todo, Emergencia): derecha (como hasta ahora) o izquierda.
- **Escenario** (vista 3D de la sala): arriba (como hasta ahora), izquierda, derecha u oculto. A la izquierda/derecha queda junto al contenido,
  como en «Elegir en la sala» del editor de escenas. El **asa** vertical de al lado cambia el ancho (se recuerda por área); un **doble toque**
  lo restablece.
- Se aplica al momento y solo en este dispositivo. Izquierda/derecha desde tableta en horizontal o PC; en el móvil y en vertical el escenario
  queda arriba y la barra master abajo.
- **Guardar como predeterminado para todos los dispositivos** (admin): los dispositivos sin elección propia lo adoptan al momento, también los
  nuevos. Se guarda en la consola, no en el proyecto. **↺ Volver al predeterminado** olvida la elección propia de este dispositivo.

## Lista de cues (desde operador)

Una lista para el culto: «Ahora» y «A continuación» en grande, notas por paso, **Siguiente**.
- Funciona también con un **mando de presentaciones** (AvPág ↓ = siguiente).
- **⏸ Pausa**, junto a Siguiente/Stop, detiene la lista de cues, claramente señalizada («⏸ En pausa», marco violeta). ▶ reanuda;
  «Siguiente» pasa enseguida al paso siguiente.
- Si un paso tiene un tiempo de espera fijo, una **cuenta atrás** indica cuándo continúa.
- **＋ Secuencia:** ajusta la luz y «＋ Paso» la guarda como paso siguiente (sin crear antes escenas); «📷 importar» sustituye la luz de un paso.
- **⋯ Más** › 📋 **En el planificador** abre la lista de cues en el planificador del culto. En **⋯ Más** están también ＋ Lista de cues nueva, ＋ Secuencia y ⧉ Duplicar.
- **Vista de show** (selector arriba «Lista | Canción | **Show**»): elige un show, tiempo grande (transcurrido y restante), **▶ Reproducir / ⏸ Pausa**,
  **■ Parar**, barra de progreso con las marcas de los marcadores (tocar salta allí), grandes **botones de marcador** en su orden
  («Estribillo ▶» – el actual se ilumina; para la banda en vivo: saltar en lugar de tiempos fijos), **Ahora suena** (pista · escena, cuánto queda)
  y **A continuación** con cuenta atrás hasta el siguiente elemento o marcador, además de las 📝 notas del show y de las escenas en curso.
  Todos los dispositivos muestran el mismo estado. Teclas: espacio ▶/⏸, ←/→ marcador anterior/siguiente (anterior: más de 2 s en la sección = a su inicio).
- **Show como paso de un desarrollo:** elige simplemente un show como paso (🎬). Mientras suena, la lista muestra allí tiempo, progreso (tocar
  salta) y los botones de marcador. En el editor de pasos, en el show: **«⏭ seguir al terminar el show»** – al final el desarrollo pasa solo
  al siguiente paso (también tras pausar o saltar en el show); sin la marca espera a «Siguiente».

### 📝 Notas y formación (para sonido y luz)

Si el equipo también lleva el sonido, necesita algo que leer para cada canción y cada paso – y quién toca (micros, focos a solistas).
- **Canción** (Configurar › Canciones, sección «4. Notas y formación»): notas de la canción y una **formación** – por persona nombre,
  instrumento/rol, lugar (opcional) y una nota corta («micro 4»). Se sugieren nombres y roles; «⧉ Formación de …» toma la formación de
  otra canción. Las **notas por parte** («Estribillo: coro más alto, más reverb») están en la parte.
- **Paso de un desarrollo** (editor de pasos, planificador): título (una línea, p. ej. «Evangelio») y debajo una **nota** (📝).
- **Escenas, desarrollos, patrones RGB, movimientos, colecciones:** «📝 Nota» en el editor correspondiente.
- **Durante el uso:** Operar › Desarrollo muestra en grande todas las notas del paso actual (paso, canción y parte actual, formación,
  nota del ambiente), una vista corta del siguiente; las entradas con notas llevan 📝. En la barra de la canción 📝 despliega las notas.
  La vista de canción las muestra bajo el título, la formación como fichas («Anna · Voz · delante centro»).
- **📝 Notas** arriba en el desarrollo activa o desactiva la vista **por dispositivo** (p. ej. activa en la tableta de sonido, desactivada
  en la mesa de luz). En el elemento de layout «Canción»: casilla «📝 Mostrar notas» en los ajustes del elemento.
- La vista de impresión incluye las notas y la formación; al exportar/importar una canción se conservan.

## Live (todos)

- **🩺 Diagnóstico** (arriba en Live, también en ☰ › Diagnóstico): cuántos focos reciben señal ahora, qué está en marcha, qué está forzado
  y qué faders no están en su posición inicial (faders de intensidad, fader de reproducción de una escena por debajo del 100 %, Master, Blackout);
  cada uno se puede devolver con ↺ o usar **🧯 Restablecerlo todo**: todo apagado, todo liberado (también la mesa de mezclas), todos los faders a cero, Master 100 %,
  Blackout desactivado. En los focos, **«solo con señal»** muestra solo los que reciben ahora un valor; al tocar uno se ve qué actúa sobre él.
- Avisos (¿Blackout activado? ¿Master abajo?) y qué está en marcha (con Stop).
- **Forzado:** acceso rápido, mesa de mezclas, faders … se liberan uno a uno con «Liberar» o con **«Liberar todo»**. Los valores de la mesa de mezclas de la interfaz
  clásica de QLC+ aparecen como «Mesa de mezclas de la interfaz de QLC+ (Simple Desk)».
- Cada foco con color e intensidad. **Toca un foco:** qué actúa ahora sobre él, todos los canales, 💡 hacer parpadear, **«Liberar solo este foco»**.

## Apagar todo y Liberar

- **Mantén pulsado «Apagar todo»** hasta que se llene la barra (barra espaciadora: al instante): detiene todas las escenas y listas de cues y libera todo: colores de grupo,
  mesa de mezclas (también la de la interfaz de QLC+) y faders de intensidad.
  Basta con mantener un momento (algo menos de medio segundo). La luz **se apaga en fundido suave**: el tiempo (de inmediato hasta 5 s, por defecto 1,5 s) está en
  Configurar › DMX y entradas, en «Master»; vale también para «Apagar todo» con tecla/MIDI.
- **«Liberar todo»** (Live › Forzado y en el acceso rápido ◐) solo libera; las escenas siguen en marcha.
- **🆘 Look de emergencia** (debajo de «Apagar todo», al lado en el móvil): gran ventana de elección con hasta 4 ambientes de rescate, p. ej. «Luz de sala».
  Un toque detiene todo lo demás (como «Apagar todo», con el mismo tiempo de fundido), quita el blackout y arranca el look, también en modo quiosco.
  Se configuran en Configurar › DMX y entradas › «🆘 Looks de emergencia»; se asignan a una tecla, teclado numérico o MIDI en «Teclas y reguladores» («Tecla: look de emergencia 🆘»).
  Para operadores el botón solo aparece cuando hay al menos un look configurado.

## Configurar (desde técnico)

### Orientación: resumen, migas de pan, saltos, búsqueda

- **⌂ Resumen:** la primera vez (y mediante «⌂ Resumen» arriba en la navegación o en el campo de selección) Configurar abre una página de
  inicio con mosaicos de colores, agrupados por montaje · luz · culto · resumen. Cada mosaico muestra el número y avisos, p. ej.
  «Canciones 27 · 11 sin luz ⚠» o «Aparatos 13 · 2 sin sitio en la sala». El campo **«¿Qué quieres configurar?»** filtra los mosaicos y
  también encuentra escenas, canciones, secuencias, grupos y aparatos – al tocarlos se abren.
- **Migas de pan** (solo en Configurar y Sala): «Configurar › Canciones › Gran Dios › Estribillo» – cada parte se puede tocar, **←**
  retrocede un paso (como el botón atrás del móvil o del navegador).
- **Chips de salto** «Escena «Cálida» ↗»: donde algo remite a otra cosa (canción → base, escena de parte, efectos, secuencia de la canción;
  paso → escena/canción/show; elemento del diseño → función; escena → «Usado por»; grupo → escenas con sus focos). Al tocarlo se abre el
  editor adecuado con exactamente ese elemento.
- **Chip de regreso:** tras un salto aparece arriba «← volver a «Gran Dios › Estribillo»» – lleva exactamente de vuelta, incluso tras
  varios saltos. Si cambias tú mismo de sección, desaparece.
- **Buscar y saltar (Ctrl+K** o 🧰 › 🔍 Buscar): encontrar escenas, canciones, secuencias, shows, grupos, aparatos, pestañas de ajustes y
  temas de ayuda; ↑ ↓ elegir, Intro salta, Esc cierra.

### Estructura de cada página: lo esencial, Más, ⋯

Todas las páginas de Configurar (y Sala, Live, Lista de cues) siguen la misma estructura – no se ha quitado nada, lo poco usado solo
ya no estorba:

- **Lo esencial** está arriba: un **botón principal** relleno (p. ej. «＋ Escena nueva», «▶ Reproducir»), al lado como mucho uno o
  dos botones más (p. ej. «✨ Generador …», «🎙 Por voz / texto»).
- **ⓘ** junto al botón principal y en campos poco evidentes: al tocarlo aparece una breve explicación, «? Leer en la ayuda» abre esta
  guía en la sección adecuada.
- **⋯** está siempre **arriba a la derecha** – en la cabecera de la página y en la del editor: duplicar, renombrar, exportar,
  eliminar y otras acciones poco frecuentes. Ejemplos: Escenas › ⋯ «Importar el estado actual», «Comparar …»; Listas de cues › ⋯
  «Manejar en la lista de cues», «Abrir en el planificador»; Dispositivos › ⋯ «Lista de patch (CSV)», «Imprimir / PDF»;
  Tipos de dispositivo › ⋯ «Subir tipo de foco», «Exportar los propios»; Planificador › ⋯ «Como plantilla», «Como texto»,
  «Olvidar el plan»; Sala › ⋯ «Como vista inicial»; Todas las funciones: ⋯ por fila («¿Dónde se usa?», duplicar, eliminar).
- **Más …** (desplegable, se recuerda por dispositivo) para opciones avanzadas: p. ej. fundidos y nota de una escena,
  repetición/dirección de una lista de cues, mezcla/actúa sobre/dimmer de un patrón RGB, rejilla y ajuste de un show, «rellenar
  desde una lista de cues» y ChurchTools en el planificador, reglas de la presentación, salida de audio en Audio y vídeo.
- **Las páginas vacías se explican solas:** mientras no haya nada, una tarjeta muestra qué es, uno o dos botones para empezar
  («＋ Crear la primera escena», «✨ Sugerir …», «📄 Cargar ejemplo») y el camino a la ayuda.
- **La vista previa se llama siempre «▶ Reproducir»** (escena, patrón, movimiento, lista de cues, parte de canción).
- **Cajón:** en un paso de una lista de cues, **✎** junto a la selección abre la escena, el patrón RGB, el movimiento o la colección
  como cajón sobre la lista (tableta/PC a la derecha, móvil desde abajo); «✓ Listo» te devuelve. En una parte de canción, los chips de
  efecto («Luz corrida ✎») se abren igual. **↗** sigue saltando a la página del editor.

### Dispositivos, plan DMX

- **＋ Añadir dispositivo:** busca en la biblioteca y elige modo, cantidad y dirección. ¿No está en la biblioteca? «Crear foco propio» con la
  tabla DMX del manual del foco (solo admin).
- **🎙 Por voz / texto:** di o escribe los focos; consulta «Voz y dictado».
- En la tabla: 💡 hace parpadear un foco (para encontrarlo en la sala), ⚙ abre las propiedades del canal (fundido, prioridad HTP/LTP, curva).
- **Móvil/tableta en vertical:** cada foco muestra el nombre, el tipo con el modo y «U1 · 33» (Universe · dirección). **▸** despliega una fila: dispositivo, modo, Universe, dirección, canales, grupos, sitio en la sala y problemas uno debajo de otro, todo editable. **Todos los detalles** despliega todas las filas (se recuerda en este dispositivo).
- **Plan DMX:** los 512 canales de un Universe como cuadrícula, cada foco un bloque de color. **Arrastra** un bloque a un canal (o tócalo y toca después el
  canal) para fijar la dirección inicial: verde = libre, rojo = solapamiento. El foco elegido muestra cómo se ajusta la dirección en el foco
  (indicador d001 o **interruptores DIP**). «Distribuir sin huecos» coloca todos los focos seguidos, sin huecos.

### Sustituir dispositivo (⇄)

Dar a un foco otro tipo de foco, p. ej. «Generic RGBW» → el modelo correcto. El foco sigue siendo el mismo (nombre, grupos, sitio en la sala,
layouts) y las **escenas se recalculan** (Rojo → Rojo, Dimmer → Dimmer).
- Antes, una **vista previa** muestra qué se importa, qué desaparece y si se solapan direcciones DMX, con una sugerencia de dirección libre cercana.
- Si solo el foco nuevo tiene Dimmer, se abre en las escenas con luz (si no, se quedaría a oscuras).
- **↶** en la fila deshace la sustitución (hasta el próximo reinicio).
- **Varios a la vez:** en «Sustituir también otros focos» ya están marcados los focos iguales (mismo tipo y modo), p. ej. los 13
  «Generic» de una vez al modelo correcto. Si el foco antiguo era «Generic» sin significado de canales, asigna **por número de canal** (1 → 1).

### Tipos de foco

Configurar › **Tipos de foco** muestra todos los modelos de la biblioteca con sus modos y canales (búsqueda, «solo propios», «solo en la show»). ✎ en la
lista de dispositivos abre el tipo de un foco.
- **Focos estándar**: solo se pueden ver; «⧉ Copiar como foco propio» crea una copia modificable.
- **Focos propios:** crea, duplica, renombra y borra modos; mueve canales con el tirador ⠿, añade, renombra, define la cabeza.
- **Canales y rangos:** despliega cada canal y edita los rangos (valores de–hasta con nombre, p. ej. «0–9 Off, 10–255 Strobe lento → rápido»):
  ＋ Rango, ✕ borrar, **Dividir** en n rangos iguales, además un tipo (p. ej. shutter abierto/cerrado, strobe, color con selector de color).
  Los rangos van de 0 a 255 y no pueden solaparse (los errores aparecen justo debajo). Un canal vale para **todos los modos**
  que lo usan. Los canales con función fija de QLC+ (p. ej. «Rojo») no tienen rangos propios: **Definir los rangos a mano** los convierte.
  Los focos estándar solo muestran sus rangos.
- **Datos técnicos:** medidas (mm), peso, ángulo de apertura mín./máx., Pan/Tilt máx., potencia y temperatura de color. La sala 3D usa el
  ángulo de apertura (cono de luz, zoom), Pan/Tilt máx. (rango de movimiento) y las medidas (tamaño del foco). Si algunos modos tienen datos propios,
  los valores cambiados se anotan también allí. Si has ajustado un foco de otra forma en la sala (p. ej. el ángulo de apertura), allí sigue valiendo
  ese valor; si no, tras guardar vale el del tipo de foco.
- **Guardar:** los focos de la show que usan el tipo reciben la versión nueva y sus valores de escena acompañan al canal. **↶ Deshacer**
  revierte el último cambio guardado.
- **✎ Renombrar** (focos propios, desde técnico): cambiar fabricante y modelo, p. ej. un «Thomann – Bi-Color PAR WW/CW» importado →
  «Eurolite – LED Theatre COB 200 WW/CW». Los focos del show conservan dirección, modo, escenas, grupos y posición. Con «renombrar también en
  los demás proyectos guardados» (por defecto) también se reescriben los demás proyectos de la carpeta de proyectos; si no, ya no encontrarían
  el tipo y sus focos pasarían a «Generic». El estado anterior de cada proyecto se guarda como versión. Si el nombre nuevo ya existe, puedes pasar
  los focos al tipo existente (modos por nombre) y eliminar el antiguo. Para volver atrás, basta con renombrar de nuevo. Los focos estándar
  hay que copiarlos antes como foco propio.
- Al **descargar un proyecto**, los focos propios van en el archivo y, al subirlo en otro dispositivo, se instalan primero.
- **⬆ Subir tipo de foco:** tipos de foco propios de QLC+ (**.qxf**, p. ej. creados con el Fixture Editor de QLC+) o un ZIP con varios;
  arrástralos al campo de la ventana o usa **📂 Elegir archivo …** (abre el explorador de archivos, también en la Pi). También se puede arrastrar el archivo directamente a la lista.
  Si el tipo ya existe (mismo fabricante y modelo), solo se añaden los **modos que faltan** (los modos con los mismos canales se omiten;
  el mismo nombre con otros canales recibe el sufijo «(hochgeladen)»). En un foco estándar, que no se puede modificar,
  se crea un foco propio «… (eigene Modi)».
- **⬇ Exportar propios** descarga todos los tipos propios como ZIP, **⬇ Exportar** en un tipo concreto descarga un .qxf, para QLC+ u otro LightDeck.
- Los archivos de **Avolites (.d4)** van en la misma ventana: LightDeck los convierte (revisa luego brevemente canales y modos). Si falta un foco:
  en la [Open Fixture Library](https://open-fixture-library.org) hay casi todos; elige allí «Download» › «QLC+ (.qxf)» y sube el archivo aquí.

### Escenas

- Arriba, una **barra de vista previa** con todos los focos (en el orden de los grupos).
- **«＋ Focos / Grupos …»** abre una lista con casillas. Cada grupo es una tarjeta con color, intensidad y ✕; sus focos se despliegan dentro.
- **Degradado de color** por grupo: colores (＋ para más), arcoíris, dirección (izquierda → derecha, arriba → abajo … o por dirección DMX) e intensidad
  (igual, cada vez más claro, más oscuro …); se puede guardar como **💾 plantilla**, «🌈 Aplicar degradado».
- **👆 Seleccionar en la sala:** toca las lámparas en la imagen de la sala en vez de buscarlas (plano: arrastrar un marco; si se solapan, aparece una lista),
  los chips eligen todas, ninguna, invertir, mismo tipo de lámpara o un grupo. La barra de abajo da color, brillo o una paleta a las lámparas elegidas
  en esta escena (las que faltan se añaden). No se mueve nada; dos dedos hacen zoom, en el móvil se empieza con el plano.
  **🎚 Canales …** abre deslizadores para los canales de las lámparas elegidas (dimmer, colores, blanco/ámbar/UV, pan/tilt …), **＋ Grupo** crea un
  grupo nuevo con la selección. Lo mismo funciona en «Luz del paso …» de una secuencia (los valores van al paso) y en el acceso rápido ◐
  (anula las lámparas elegidas en vivo hasta «Liberar»). En el PC o la tableta en horizontal la sala queda a la izquierda y la lista a la derecha.
  **🎛 Fader** (con permisos de configuración) añade al layout un fader de brillo para exactamente las lámparas elegidas – un pequeño diálogo pregunta
  layout y página (preseleccionado: el que se muestra); opcionalmente se crea antes un grupo y el fader sigue después los cambios del grupo.
- **👁 Vista previa en la imagen de la sala** muestra la escena sin cambiar la sala. **🙈 A ciegas:** los cambios solo quedan en espera y se aplican luego con «Aplicar».
- **⇄ Comparar** pone dos escenas una junto a otra y prueba la transición.
- **Carpetas:** «📁 ＋ Carpeta» crea una carpeta (p. ej. «Adviento»); ordena las escenas **arrastrándolas** al título de la carpeta
  (móvil/tableta: mantén pulsado un momento y arrastra); ✎ en el título la renombra. En todos los campos de selección (pasos de lista de cues, botones de layout,
  «+ Botones») las escenas aparecen entonces bajo su carpeta. Son las carpetas de QLC+, visibles también en «Todas las funciones».
- Si otra cosa actúa ahora sobre un foco, aparece debajo (p. ej. «⚠ Prioridad: ◐ Altar (Color)»).

### Listas de cues, secuencias, efectos, shows

- **Listas de cues y secuencias:** edita pasos, repite (una vez, bucle, de ida y vuelta, aleatorio), prueba; se manejan en el área «Lista de cues».
- **Crear una secuencia sin ir y venir:** toca un paso y se enciende al instante (interruptor «mostrar el paso elegido en vivo»). Debajo, «Luz de
  paso N»: elige un grupo o focos y luego color, intensidad, Off, shutter, Pan/Tilt; va directamente al paso. **🎬 Escena** importa la
  luz de una o varias escenas (la secuencia añade los focos que falten tras preguntar). **🪄 Generar pasos:** secuencia de luces, montaje,
  desmontaje, cambio de color, efecto arcoíris, parpadeo alterno; el orden, según el grupo o según la posición en la sala. La casilla del número
  marca pasos para ajustar Fundido de entrada/Mantener en todos a la vez. «Δ» muestra cuántos focos cambian respecto al paso anterior; arriba aparece
  la duración total.
- **Patrones RGB**, **movimientos** (Moving Heads), **colecciones**. Patrones propios de LightDeck: **Arcoíris** (en movimiento, todos a la vez
  o fijo), **Onda de color** (entre dos colores), **Cometa** (punto de luz con estela), **Destello** (con «Stärke in Prozent» = intensidad: cuánto color tiene un destello – con el modo de mezcla «Restar», cuánto quita). En «Más ajustes», la
  **dirección** (izquierda → derecha, derecha → izquierda, arriba/abajo, centro → fuera …) sigue el orden del grupo; para «según la posición en la
  sala», ordena el grupo con **como en la sala**.
- **🎨 Dibujar patrón** (en el patrón RGB, junto a la selección de patrón): dibuja un patrón propio fotograma a fotograma en la cuadrícula del grupo: colores de pincel,
  «Off» para borrar y el **Color del patrón** (que luego ajustas con normalidad en el patrón RGB). Copia fotogramas, desplázalos una columna/fila
  o haz que pasen una vez con **«⧉ Barrido →»**; transición seca o suave, vista previa ▶. Tras guardar, aparece en la
  selección bajo **«🎨 Dibujado»**; **«✏️ Editar fotogramas»** lo modifica o lo borra. Funciona en QLC+ como cualquier otro patrón.
  **🧩 Kit de construcción** en la misma ventana: elige movimiento (barrido, de ida y vuelta, centro → fuera, rellenar, parpadeo alterno, destello …), ancho, repetición
  y estela, pulsa «Generar»; los fotogramas se crean con el color del pincel y luego se pueden retocar a mano.
- Las **listas** (escenas, patrones, movimientos …) tienen arriba una búsqueda y el orden «Nombre A–Z», «Más recientes primero» o «Más antiguos primero».
- **Shows:** línea de tiempo con escenas, listas de cues, patrones y música en pistas – QLC+ la reproduce (también con botones de layout, programaciones, teclas).
  - **♪ Música:** pone un archivo de Configurar › Audio y vídeo en su propia pista, con **forma de onda** (calculada y guardada en el
    navegador). La duración del show sigue a la música (línea roja «Fin»).
  - **Cabezal:** toca la regla o una pista vacía. **▶** reproduce desde ahí, otra vez = **⏸ Pausa**, **■** para y vuelve al inicio.
    **A**/**B** fijan el rango, **⟲ Bucle** lo repite (ensayos; sin A/B: elementos seleccionados o hasta el siguiente marcador). Tocar
    durante la reproducción salta ahí – todos los dispositivos ven la misma posición.
  - **Marcadores** (nombre, color): **＋ Marcador** en el cabezal, tocar para renombrar/eliminar, arrastrar para mover.
  - **Rejilla:** BPM, compás e inicio (primer pulso); **👆 Marcar** el ritmo o **♪ Estimar desde la música**. **Ajustar** a pulso, compás,
    marcadores y bordes de otros elementos (botones).
  - **Editar:** arrastrar una barra la mueve (también a otra pista), los tiradores de los bordes cambian la duración. Varios con
    Ctrl/Mayús, un recuadro (ratón) o pulsación larga (táctil); moverlos, copiarlos o borrarlos juntos. Panel: función, inicio, duración,
    **fundidos** (vacío = tiempos de la función), color, bloqueo. Pistas: nombre, color, **M** silencio, **S** solo, orden. **↶ ↷**
    deshace/rehace cambios del show. Zoom: −/＋, Ctrl+rueda o dos dedos.
  - **Teclas:** Espacio ▶/⏸, flechas desplazan (Mayús: un compás), Supr borra, Ctrl+C/V/D copiar/pegar en el cabezal/duplicar,
    Ctrl+Z/Y, M pone un marcador. Editar durante la reproducción: el show se detiene un momento, guarda y sigue en el mismo punto.
  - **Teclas y reguladores** (también teclado numérico, MIDI, OSC): «Show: reproducir» (elegir el show), «pausa/continuar», «parar»,
    «marcador siguiente/anterior» y «saltar al marcador n.º …» – sin show elegido actúan sobre el último show iniciado. Ver la reproducción: Manejar › Desarrollo › Show.
- **Audio y vídeo:** sube música o vídeos (se reproducen en el dispositivo). **Luz según la música:** con un micrófono en el dispositivo, graves, medios o
  volumen inician escenas o regulan su intensidad.
  - **🎛 Configurar luz con música …** (Audio y vídeo, Luz con música, tarjeta 🔊 Sonido): asistente en cuatro pasos – elegir la entrada de
    audio y comprobar el nivel, ambiente (tranquilo, medio, fiesta), grupos o **focos sueltos** y paleta de colores, luego la **propuesta**:
    graves → brillo («pulso de bajo»), volumen → cambio de color, medios → persecución, agudos → destellos, y una página de Manejo «Música» con el
    mosaico «Luz con música» (encendido/apagado, niveles). Arriba en la propuesta, el número de **bandas** (1–16, como esté configurado o 4): cambiarlo reasigna los disparadores y Aplicar lo fija para Luz con música. Todo se puede desmarcar; nombres, destinos y umbrales se pueden cambiar; **＋ Escena …**
    crea una escena propia y la abre en el editor de escenas. **Aplicar** lo crea todo de una vez, **↶ Deshacer** lo retira.
  - **🎬 Crear show desde música …** (Audio y vídeo, 🎬 por archivo, editor de shows «🎬 Desde música …»): el archivo se analiza en el
    navegador – tempo (BPM) y rejilla de golpes, curva de volumen, secciones (tranquilo, medio, fuerte, subida, drop, break) y picos. La **vista
    previa** muestra forma de onda y secciones: arrastrar límites, **✂ Dividir**, **⤒** unir, elegir tipo, ambiente (nuevo o escena existente,
    **＋** para una escena propia) y efecto por sección, **▶ Escuchar** con cabezal. **Aplicar** crea el show: pista de música, luz (fundidos entre
    secciones), efectos al ritmo, acentos en golpes fuertes, un marcador por sección y la rejilla (BPM). Después se edita como siempre en el editor
    de shows. **↶ Deshacer la última generación** (Audio y vídeo) elimina la última generación con todo lo creado para ella.
  - **Mosaico «Luz con música»** (Manejo › ✎ › añadir elemento): activa/desactiva las reglas y muestra los niveles; bloqueado con una indicación
    si el equipo no tiene entrada de audio.
- **Scripts:** secuencias como «escena on, esperar 10 s, escena siguiente» (iniciar programas está bloqueado por seguridad).
- **Paletas:** colores, intensidades y posiciones guardados; se aplican con un toque en escenas y en el acceso rápido. Al **probar** en
  un foco, el regulador «Intensidad» ajusta el Dimmer (si no, un color se quedaría a oscuras).
- **Programaciones:** p. ej. los domingos a las 09:30 iniciar «Apertura de puertas»; se ejecuta en el dispositivo, también sin navegador abierto (el reloj de la Pi debe estar en hora).
- **Todas las funciones** con carpetas. **☆ Función de inicio:** tócala (★): la función arranca al cargar el proyecto (p. ej. una iluminación base).
  **🔍 ¿Dónde se usa?** muestra dónde aparece la función: listas de cues, colecciones, shows, scripts, layouts (página/botón), teclas y reguladores,
  programaciones, luz según la música.
- **Patrón RGB › Fundido suave:** transición fluida entre los pasos (activada automáticamente en arcoíris y onda de color).
- **Elemento Tempo:** factor ¼ · ½ · 1× · ×2 · ×4 sobre el tempo marcado.
- **Escenas:** ⧉ en un foco copia sus valores y 📋 los pega en otro foco o en todo un grupo (mismo tipo de foco:
  canal a canal; si no, por significado: Rojo en Rojo, Pan en Pan). **🪄 Desde programas …** crea una escena por cada programa, color o gobo de un canal
  (si quieres, en una carpeta y con una lista de cues).
- **Patrón RGB › Mezclar:** normal, sumar, restar o máscara, para superponer varios patrones.
- **Grupos de canales** (Configurar › Grupos, abajo): canales con nombre, p. ej. «todos los Pan»; elige focos (todos o un grupo) y tipo de canal.
  En el layout, un **fader «Canales»** sobre ellos: rango desde/hasta, invertir, liberar abajo del todo. Fuerza las escenas (como los colores de grupo).
  **⚙ por canal:** «sigue al fader» (0–100 %) o «fijo» con un valor 0–255 – el valor fijo se aplica en cuanto el fader está por encima de 0;
  abajo del todo se libera todo (las escenas en marcha vuelven a valer). Ejemplo Eurolite LED Theatre COB 200 WW/CW: dimmer sigue, blanco cálido
  fijo 255, blanco frío fijo 0 – así el foco ya luce al 1 %. **＋ Dimmer + blanco lleno** crea un grupo así con los focos elegidos.
- **Teclas y reguladores:** además, página siguiente/anterior, layout siguiente, marcar tempo y luz según la música on/off con tecla o MIDI.

### Grupos

«Orden para patrones RGB» define cómo están colocados los focos uno junto a otro: celdas grandes con nombre, cabeza y dirección; arrastra focos para intercambiarlos,
con ＋/✕ en los números de columna y fila inserta o borra columnas/filas vacías. Los focos añadidos más tarde al grupo sin sitio aparecen
arriba, en **«Aún sin ordenar»**: arrástralos a la cuadrícula o usa «Ordenar todos» (si no, no reciben ningún patrón RGB).

**✨ Proponer grupos y paletas** (también en Paletas y en «Primeros pasos»): LightDeck propone grupos por tipo de foco, «Todos los RGB»,
«Todos los dimmers», «Todas las cabezas móviles» y, si los focos están colocados en la sala, Izquierda/Derecha/Delante/Detrás; además paletas de
colores (básicos, blanco, blanco cálido y frío según los canales), intensidad 25/50/75/100 % y posiciones aproximadas para cabezas móviles (centro,
público, escenario, techo; ajústalas luego). Los colores de la rueda del archivo del foco se convierten en pequeñas escenas en la carpeta «Rueda de
color». Solo se crea lo marcado; lo que ya existe (mismo nombre o contenido) aparece en gris.

### DMX y entradas, mesa de mezclas

- **DMX y entradas:** adónde va la luz; busca el **adaptador USB-DMX** y ajusta el tipo (p. ej. Enttec Pro u Open DMX); Art-Net/sACN con ⚙.
- **Varias salidas por universo** (como en QLC+): **＋ Salida** añade p. ej. USB-DMX a los focos **y** Art-Net a un visualizador; todas las salidas
  reciben los mismos valores. Por salida: ⚙ ajustes, ⏸ pausa, ⬛ blackout solo para esa salida y ✕ quitar (hasta reiniciar, como en QLC+ 5).
- **🔊 Sonido** (abajo en DMX y entradas): salida de audio con búfer, entrada con frecuencia de muestreo, mono/estéreo y medidor de nivel.
- **Para el QLC+ original:** Proyectos › **⬇ Para el QLC+ original (ZIP)** con tipos de aparato, instrucciones y archivo acompañante `<proyecto>.lightdeck.json`.
- **Teclas y reguladores:** aprende un controlador MIDI o pulsadores y asígnalos a escenas, «Siguiente» de la lista de cues, Master o Blackout; funciona también sin navegador abierto.
- **⌨ Teclado numérico solo para LightDeck** (Linux/Raspberry Pi, arriba en «Teclas y reguladores»): elige un teclado numérico USB o inalámbrico; entonces pasa a ser por completo de
  LightDeck y **ya no escribe en ningún sitio** (tampoco en la pantalla de la Pi). Asigna las teclas como en un controlador
  (＋ Asignación, pulsar tecla) o con el **preajuste**: Intro = lista de cues siguiente, − = anterior, 0 = apagar todo, coma = Blackout, 1–9 = escenas on/off.
  Se puede desconectar y volver a conectar en cualquier momento; «– sin teclado numérico –» lo libera de nuevo.
- **Mesa de mezclas:** todas las direcciones DMX como reguladores; muestra la salida de QLC+ (¿qué foco reacciona?) y guarda los valores fijados con «Como escena …».
- **🆘 Looks de emergencia** (debajo de «Apagar todo funde en»): hasta 4 escenas o listas de cues con nombre; ver «Apagar todo y Liberar».
- **📋 Registro de entradas** (abajo en «Teclas y reguladores», desplegar): muestra en directo todas las señales entrantes (MIDI, OSC, entrada DMX,
  pulsadores, teclado numérico) con hora, origen, canal, valor y lo que han activado (o «sin asignar»). Útil para comprobar si llega una tecla.
  **⏸ Pausar** congela la lista, **🗑 Vaciar** la vacía. El servidor solo envía las señales mientras el registro está abierto.

### Smart Home: Philips Hue

Las lámparas Hue se controlan como focos: en escenas, canciones, secuencias, layouts y en la vista de la sala. Pensado para ambientes
y transiciones suaves (salón, sala parroquial, vestíbulo), no para persecuciones rápidas ni estroboscopio: las lámparas Hue reaccionan
con un pequeño retraso y sus colores se ven algo distintos que en los focos DMX.

**Configurar una vez** (Configurar › **Smart Home**, vincular solo como administrador):
1. En la **app Hue**, crea en Ajustes › **Zonas de entretenimiento** una zona con las lámparas que debe controlar LightDeck.
2. En LightDeck, **🔍 Buscar bridge en la red**, o escribe la dirección IP (app Hue: Ajustes › Bridges › ⓘ).
3. Pulsa el **botón redondo de la parte superior del bridge** y toca **Vincular** en menos de 30 segundos. LightDeck guarda el certificado
   del bridge y a partir de entonces solo habla con ese bridge.
4. Elige la **zona de entretenimiento** (si solo hay una, se elige sola).
5. **Crear como lámparas** (modo «Color + blanco», «solo blanco» o «solo brillo»): una «Smart-Home-Lampe» por lámpara Hue, con el nombre
   de la app Hue, en su propio universo «Smart Home» con la salida ya configurada.
6. **✨ Parpadear todas brevemente** muestra si todo llega.

**Tipos de lámpara (modo «Automático»):** al crear, LightDeck detecta el tipo con los datos del bridge. Una **tira gradient** (Hue Gradient
Lightstrip) se convierte en **un** aparato con un cabezal por segmento – cada segmento recibe su propio color, en escenas, selector de color
y patrones como una barra LED. Las **bombillas E27** pasan a «White and Color Ambiance E27» o «White Ambiance E27», las lámparas
desconocidas a «Smart-Home-Lampe» como antes. Los tipos están en Configurar › Tipos de aparato › **Smart Home**.

**En la vista de la sala** las lámparas Smart Home solo iluminan su entorno: bombilla casi en todas direcciones (300°) con unos 4 m de
alcance, tira ancha hacia un lado (120°) con 1,5 m, foco estrecho (40°) con 6 m, lámpara de mesa 160° con 2,5 m. En **Sala** tocar la
lámpara: **forma**, **alcance**, en tiras **longitud** y **giro** (⟳ 90°, tecla R o arrastrar el tirador azul ⟳ en la planta). La dirección
(p. ej. hacia la pared detrás del televisor) la fija, como en los focos, el **punto objetivo**.

**¿Cuándo pertenecen las lámparas a LightDeck?** Solo mientras una de ellas esté **encendida** en LightDeck. Entonces el stream Hue está
activo y la app Hue no puede controlarlas. Cuando todo está apagado, LightDeck las libera a los **10 segundos**: la app Hue, los
interruptores y las automatizaciones vuelven a funcionar.

**⏹ Liberar Hue:** mientras el stream está activo, arriba aparece un botón rojo **⏹ Hue**. Al tocarlo se liberan las lámparas al instante
(desde operador). LightDeck solo las retoma cuando después todo estuvo apagado y se vuelve a encender algo, o con **↻ Volver a tomar**
en la página Smart Home.

**Cerrar la página:** el stream sigue en el servidor aunque se cierre el navegador. Por eso el navegador pregunta al cerrar
(«¿Salir del sitio?»; LightDeck no puede cambiar ese texto). Para devolver las lámparas, toca antes **⏹ Hue**.

**Seguridad:** las claves del bridge solo se guardan en el equipo LightDeck (archivo `lightdeck-smarthome.json` en la carpeta `.qlcplus`,
legible solo por el propietario). No están en el proyecto, ni en la exportación, ni en la copia de seguridad, y nunca llegan al navegador.
LightDeck solo habla con bridges de la red local.

**Desvincular:** solo borra la copia de la clave en LightDeck. En el bridge sigue siendo válida: en la app Hue, en Ajustes ›
**Apps**, elimina la entrada «lightdeck_console» si LightDeck ya no debe usar el bridge.

### WLED (tiras LED) por Art-Net o sACN

WLED (controlador LED ESP32/ESP8266) entiende DMX por red directamente; no hace falta la salida Smart Home:
1. Configurar › **DMX y entradas**: elige para un universo la salida **Art-Net** o **E1.31 (sACN)** (IP del equipo WLED o broadcast).
2. En WLED, en **Config › Sync Interfaces › Realtime**, activa «Receive UDP realtime», tipo **E1.31 (sACN)** o **Art-Net**, indica
   **Universe** y **DMX start address**, y **DMX mode**, p. ej. «Multi RGB» (3 canales por grupo de LED) o «Single RGB» (toda la tira de un color).
3. En LightDeck añade equipos adecuados (p. ej. «Generic RGB» por grupo de LED) a partir de esa dirección.

## Sala (desde técnico)

Sala, mobiliario y posiciones de los focos para la imagen de la sala.
- **Elegir varios:** Ctrl+clic, el interruptor «☐ Varios» (móvil/tableta) o dibujar un marco en el plano; los valores del formulario valen entonces para todos.
- **Solo un eje:** selector «libre · X · Altura · Profundidad». **Ordenar** (con dos o más elegidos): juntos, fila, misma X/altura/profundidad, centrar.
- El **mobiliario** también se puede tocar y mover en la **vista 3D** (pestaña «Mobiliario y sala», luego «3D»).
- Zoom del plano con la rueda del ratón o dos dedos, desplazamiento con un dedo sobre zona libre; «⤢ Ajustar» vuelve a mostrar todo.
- **⌂ Como punto de vista inicial** (3D): guarda el punto de vista actual; con él empieza la vista 3D al abrirse o
  recargarse, en todos los dispositivos. En «Punto de vista …», «⌂ Punto de vista inicial» vuelve a él en cualquier momento.

### Modelos 3D propios (altar, órgano, púlpito, cercha, decorado …)

Pestaña «Mobiliario y sala» › **«＋ Modelo 3D propio …»** y elige un **archivo Wavefront (.obj)**, o arrastra el archivo al plano.
Exportan estos archivos, p. ej., Blender, SketchUp o muchas webs de modelos.
- El modelo queda sobre el suelo (o sobre la tarima que haya debajo), en el centro de la sala, con la **arista más larga de 2 m**. Ajusta el tamaño real con
  **Escala** o **Altura (m)**; **Giro (°)** libre, <kbd>R</kbd> gira 90°. Color, nombre, mover, duplicar y
  borrar, como en el resto del mobiliario. La luz incide sobre la forma real del modelo y es bloqueada por ella.
- **¿El modelo está tumbado?** Muchas exportaciones tienen «Z hacia arriba»: marca antes «Z apunta hacia arriba» o pulsa después
  «↻ Girar» (otra vez = deshacer).
- Límites: archivo de **3 MB** como máximo, **5000 triángulos** como máximo; si hay más, se simplifica automáticamente al importar (más tosco);
  si no es posible, redúcelo antes en tu programa 3D (Blender: «Decimate»). Solo se leen la forma (v/f), sin texturas
  ni colores de material.
- Un modelo se puede colocar varias veces: botón con su nombre en «Modelos propios». Se guarda de forma compacta en el
  proyecto (redondeado al milímetro); si ya no se usa en ningún sitio, desaparece al guardar.

## Voz y dictado

Siempre que LightDeck entiende voz, también se puede **escribir**; y en el móvil basta con usar el **dictado del teclado** (🎤 en el
teclado): el móvil escribe lo dicho en el campo y LightDeck lo interpreta.

**El micrófono 🎙 de LightDeck** usa el reconocimiento de voz del navegador:
- **Chrome/Edge** envían la voz al servicio de Google o Microsoft, por lo que necesitan **Internet**. Sin Internet: dictado del teclado o escribir.
- El micrófono solo funciona con **https** (consulta [HTTPS.md](HTTPS.md)). El dictado del teclado funciona siempre.
- Firefox no tiene reconocimiento de voz: escribe o dicta allí.

**Los comandos de voz están en alemán.** LightDeck entiende los comandos en alemán; los ejemplos de abajo se dejan en alemán y se explican en español.

### Comandos al manejar (🎙 arriba o campo de comandos)

- „**Gottesdienst an**“, „Lobpreis Blau aus“, „Abendmahl-Licht aus“: escenas y listas de cues
- „**Master 50 Prozent**“, „heller“, „dunkler“, „**Blackout**“, „Blackout aus“, „**alles aus**“
- „**Altar blau**“, „Pfeiler warmweiß 50 Prozent“, „**Orgel Scheinwerfer 80 Prozent**“, „Links aus“, „**Links freigeben**“, „alle rot“: grupos
- „Fader Altar auf 70“: fader de un layout
- Varias cosas a la vez: „Gottesdienst an und Master 80“

Los nombres no tienen que ser exactos: valen guiones, palabras unidas („Orgelscheinwerfer“) y pequeños errores de oído.
Si coinciden varias escenas („Lobpreis an“), LightDeck pregunta.

### Crear focos (Configurar › Dispositivos › 🎙 Por voz / texto)

Cada indicación rellena tarjetas («Foco 1», «Foco 2» …); lo que falta se marca en amarillo. Solo «fertig» (o el botón) crea los focos.
- „**Neue Lampe** Typ Stairville Par 36, Name Kanzel, Adresse 40“
- „**3 neue Lampen** Typ Eurolite LED Par, Gruppe Altar“: tres focos iguales seguidos, directamente en un grupo
- „**Lampe 2** Adresse 50“, „Lampe 2 Name Taufbecken“, „Universe 2“, „8 Kanäle“ (elige el modo de 8 canales)
- „lösche Lampe 3“, „von vorne“, „**fertig**“

Sin dirección, LightDeck usa la siguiente libre.

**Buscar dispositivo:** di simplemente el fabricante o el modelo, también sin «Typ»; p. ej. „Lightmaxx“. Si coinciden varios dispositivos, la tarjeta muestra
**sugerencias** numeradas. Si lo dices con más precisión („Lightmaxx Vega“), se acota; si solo queda uno, queda elegido. Si no, tócalo o
di „**Nummer 2**“ / „den zweiten“. Aunque se oiga mal („Eurolight“), encuentra igualmente lo correcto.

## Culto: planificador, presentación, preparar a ciegas, mantenimiento

- **Planificador** (Configurar › Culto › Planificador): pega una lista de canciones (una línea por canción o punto del programa) o cárgala desde **ChurchTools**
  (introduce una vez, como admin, la dirección y el token de acceso; el token se queda en el dispositivo). Elige un ambiente para cada canción;
  se sugieren las asignaciones recordadas y las escenas cuyo nombre aparece en el título. **📷** en cada línea guarda la luz que está encendida como escena nueva para ese punto. «Crear lista de cues» crea una lista de cues
  (nota = título de la canción, «Siguiente» como siempre) y recuerda la asignación «Canción → Ambiente».
  - **Cómo se reconoce:** las líneas que empiezan por Predigt, Gebet, Lesung, Begrüßung, Abkündigung, Segen, Kollekte, Andacht, Abendmahl,
    Taufe, Anspiel, Pause, Moderation, Vorspiel o Nachspiel son puntos del programa; todo lo demás es una canción. Para decidirlo tú:
    «Song: …» o «Item: …» (o en alemán «Lied:» / «Punkt:») al principio de la línea. Un título igual que en Configurar › Canciones
    (sin importar mayúsculas) usa esa canción con sus partes. «Cómo escribir la lista» bajo el campo de texto lo muestra con un ejemplo.
  - La **selección de ambiente** está agrupada y en orden alfabético: primero 🎵 Canciones (por carpetas), luego escenas, listas de cues, patrones …
    cada uno por carpeta. Las canciones tienen carpeta en el editor de canciones (campo «Carpeta»), p. ej. para temas como «Adviento».
- **Canciones** (Configurar › Culto › Canciones): cada canción se prepara una vez y el planificador la usa en cada culto.
  **Base** = el ambiente básico de la canción (elegir escena, «📷 usar la luz actual» o «＋ nueva escena»). Las **partes** (intro, estrofa,
  estribillo, puente …) se basan en ella: «como la base» o cambios – **energía** más oscuro/más claro en pasos del 10 %, **color** para un
  grupo o para los focos que tocas en la vista de la sala (🎯), **efectos** (matriz RGB, movimiento, persecución) y el tiempo de fundido.
  El botón muestra qué cambia («−50 % · Escenario azul»), ↺ vuelve la parte a la base, ▶ Reproducir la reproduce como **vista previa** – solo una a la vez: una parte nueva termina la anterior. La barra superior («Vista previa en curso: canción › parte – ■ Terminar vista previa») queda visible al desplazarse y el botón de la parte se marca; salir de Canciones o Configurar termina la vista previa. Si una canción está en curso en el culto, aparece aparte debajo («En directo: …»).
  **Reproducir arriba:** en la cabecera de la canción, «▶ Reproducir base» y «▶ Reproducir parte «Estribillo»» (la parte elegida) y ■ Stop – la misma única vista previa que ▶ Reproducir en la parte. Si cambias la base durante la vista previa (otra escena, una copia, valores), la luz cambia al instante y limpiamente: la escena anterior se apaga, la nueva se enciende; una parte se recalcula con la nueva base y se vuelve a mostrar enseguida.
  **Escena en la canción:** bajo la base está su tarjeta – color por grupo (con blanco/ámbar/UV en el selector de color) e intensidad, «Excepciones por foco» plegables (color, intensidad, canales). Los cambios van directamente a la escena base y las partes la siguen. Si varias canciones usan la misma base («usada por 3 canciones»), la tarjeta está bloqueada y nombra las otras canciones: **«⧉ Copia para esta canción»** crea con un toque una copia «Canción – Base» en la carpeta de la canción, la toma como base y desbloquea la tarjeta (↶ Deshacer vuelve a la base anterior y borra la copia); «Editar aquí de todos modos» cambia la escena compartida.
  **«⤢ Abrir en el editor de escenas»** abre el editor de escenas grande como cajón sobre la canción (tableta/PC a la derecha, móvil desde abajo); «✓ Listo» lo cierra y vuelves a la canción en la misma parte. Lo menos usado está en «Más» (energía por grupo, canales, efectos, nota de la parte; notas y reparto de la canción) – una vez abierto, sigue abierto en este dispositivo. Duplicar, Exportar, Recalcular y Borrar están en el «⋯» junto al título.
  **Energía para el grupo …** o **＋ Energía para la selección** solo aclara/oscurece estos focos («Escenario −30 %»). **Canales**: elegir focos en la
  vista de la sala y ajustarlos en la barra en «🎚 Canales …» (p. ej. estrobo o blanco solo para ellos) – se guarda el tipo de canal, así sigue valiendo
  tras una nueva base o en otro equipo.
  **Orden**: toca las partes para añadirlas (se permiten repeticiones), muévelas arrastrando (PC) o tocando y ◀ ▶.
  **Quitar una parte** (p. ej. pre-estribillo, puente, final): «✕» arriba a la derecha en el mosaico o «✕ Quitar parte» en la parte – tras confirmar, desaparece del orden, su escena de parte se borra y la secuencia de la canción se reconstruye. El nombre y el tipo de una parte se cambian en la parte (campos «Nombre» y «Tipo»).
  Así se crean en QLC+ escenas reales «Canción › Parte» (con efectos una colección «Canción › Parte ✦») y una secuencia «Canción: título»
  (un paso por parte, espera a «Siguiente»). Si cambia la base, LightDeck recalcula las partes; sus propios cambios se mantienen.
  En el **planificador**, una canción con el mismo título recibe automáticamente su secuencia. Cada fila de canción sin canción muestra el campo **Nombre de la canción** – rellenado con el título sin el número delante («1.», «EG 123:», «Nr. 4 –»), editable. Si ya existe una canción con ese nombre, aparece «🎵 existe» y se usa. «**🎵＋ Crear todas las canciones nuevas (n)**» crea todas las que faltan de una vez (estrofa + estribillo, base = escena elegida) sin salir del planificador y las usa como ambiente; «🎵＋ crear como canción» lo hace para una fila, «✎ editar» abre la canción. El título de la fila (nota en la secuencia) se queda como está.
- **Listas de selección de funciones** (Manejar › Secuencia, Configurar › Secuencias, editor de pasos, elementos de layout, planificador, horarios, teclas y faders, presentación, canciones …) están agrupadas y en orden alfabético en todas partes: «🎵 Canciones (› carpeta)» aparte de las secuencias reales («Secuencias › carpeta»), luego escenas, secuencias de pasos, patrones RGB, movimientos, colecciones, shows … cada uno por carpeta.
- **Compartir canciones** (Configurar › Culto › Canciones): «⬇ Exportar» en una canción (o «⬇ Exportar todas» sobre la lista) descarga un archivo
  `<título>.ldcsong` – con base, escenas de partes, efectos, lista de cues de la canción, los focos y grupos que usa y tipos de foco propios.
  «⬆ Importar canción …» en otro dispositivo o en otro proyecto muestra primero qué pasará: para cada foco «usar foco existente» (mismo
  tipo; el foco idéntico viene preseleccionado) o «＋ crear nuevo» (con dirección; si está ocupada, la siguiente libre), instalar tipos de
  foco que faltan desde el archivo, y con un título repetido «añadir como … (2)» o «reemplazar la canción existente». Solo «Importar»
  lo crea todo. Focos y funciones se deshacen en un paso con ☰ › Deshacer; la entrada en la lista de canciones se queda (borrar entonces la canción).
  Si escenas o listas de cues del archivo ya existen igual (p. ej. al importar de nuevo en el mismo proyecto), aparece «ya existe – se usará»: se
  reutilizan en vez de copiarse como «… (2)». Las escenas de partes y la lista de la canción le pertenecen – solo se reutilizan con «reemplazar la canción existente».
- **Vista de canción** (Lista de cues › selector «Lista | Canción», también como elemento de diseño «Canción» para quiosco/Pi): la canción en curso
  en grande con sus partes como mosaicos en orden (la actual resaltada, la siguiente con borde discontinuo). Tocar una parte salta a ella, **Siguiente**
  pasa a la siguiente; al final de la canción se queda; «canción siguiente ▶» cambia a propósito. «Saltar» va a la siguiente parte de un tipo
  (p. ej. estribillo). Si la lista de cues del culto del planificador está en marcha, LightDeck salta dentro de ella a la canción; si no, la canción
  va sola. Todos los dispositivos muestran el mismo estado. En Teclas y reguladores (también teclado numérico) hay «Canción: siguiente/atrás/
  canción siguiente/canción anterior/parar» y «Canción: saltar a un tipo de parte».
- **Canciones en la lista de cues** (Lista de cues › Lista): los pasos que son una canción muestran 🎵, título y partes («Estrofa › Estribillo …»). En la canción en curso las partes se pueden tocar (la actual clara, la siguiente discontinua) con ◀ y Siguiente ▶, y una barra fina arriba («🎵 Título · Estribillo · siguiente: Estrofa», ◀, Siguiente ▶) queda visible al desplazarse – Siguiente allí va a la parte siguiente, el botón grande Siguiente al siguiente punto del culto. El editor de pasos, Configurar › Listas de cues y Todas las funciones también marcan canciones y partes con 🎵.
- **Presentación – la luz sigue a la diapositiva** (Configurar › Culto › Presentación): activa «La luz sigue a la presentación» y elige el programa.
  Cuando cambia la canción o la parte (estrofa, estribillo …) en el programa de letras, LightDeck cambia a la parte correspondiente de la canción de
  Configurar › Canciones (como al tocar en la vista de canción, con la secuencia del culto y el tiempo de fundido). «Probar conexión» comprueba dirección y puerto.
  - **OpenLP 3.x**: Ajustes › Control remoto, activa el acceso de red. Puerto 4316 (HTTP) y 4317 (WebSocket, avisa al instante;
    sin él LightDeck consulta cada 0,7 s). Parte = marca de verso (V1, C1, B1 …). Lecturas (Biblia) y diapositivas propias cuentan como no-canción.
  - **ProPresenter 7.9 o posterior**: Ajustes › Red › «Activar red», introduce el puerto que se muestra (no hay un puerto predeterminado
    fijo). Parte = nombre del grupo de la diapositiva («Verse 1», «Chorus»). Con flujo (al instante), si no, consulta.
  - **SongBeamer 6.04 o posterior**: Extras › «Midi / OSC Setup», activa OSC, puerto 10023. Parte = marca de verso («Vers 1», «Refrain»),
    canción = archivo `.sng`; otros archivos = no-canción. LightDeck renueva la suscripción (`/xremote`) cada 8 s y solo acepta respuestas del equipo configurado.
  - **PowerPoint (Windows)**: PowerPoint no tiene acceso de red; un pequeño ayudante (`lightdeck-powerpoint.ps1`, PowerShell, texto plano,
    sin instalación) se ejecuta en el PC de presentación. Descárgalo en LightDeck (programa «PowerPoint») y compara la suma **SHA-256** mostrada:
    `Get-FileHash lightdeck-powerpoint.ps1`. Inícialo en la carpeta del archivo:
    `powershell -ExecutionPolicy Bypass -File lightdeck-powerpoint.ps1 -Url http://<LightDeck>:9999 -Key <clave>` (Windows PowerShell 5.1;
    «Bypass» solo vale para esta llamada, la directiva del PC no cambia). Estructura: una **sección** por canción (Inicio › Sección); si no, cuenta el
    nombre del archivo; parte = marca en las **notas** entre corchetes, p. ej. `[Coro]`, `[Estrofa 2]`; `[Lectura]`/`[Anuncio]` = no-canción.
    Inicio automático: pon un acceso directo con este comando en `shell:startup`. Detener: Ctrl+C o cerrar la ventana. En lugar de `-Key` también sirve la variable de entorno `LIGHTDECK_KEY` (así la clave no aparece en la lista de procesos). «Crear clave nueva» (solo administrador) invalida la antigua. Programa, equipo y puerto solo los cambia un administrador.
  - **PowerPoint: un archivo con todas las canciones** (incluso sin títulos, secciones ni notas – Configurar › Culto › Presentación ›
    **Asignar diapositivas**): una vez por archivo, el asistente envía el número de diapositivas, el nombre del archivo, una suma de comprobación
    de los textos y el texto visible corto de cada diapositiva (como máximo 300 caracteres), después solo el número de diapositiva. LightDeck propone
    qué diapositivas pertenecen a qué canción: una **diapositiva de título** que coincide con una canción de Configurar › Canciones inicia esa canción;
    una **diapositiva vacía/negra** separa canciones; sin ninguna de las dos vale el **orden de las canciones en el programa del culto** (elegible
    arriba; por defecto, el programa en marcha o el más reciente con canciones), y los límites caen donde el texto ya no encaja con la canción
    (un estribillo que se repite mantiene unida la canción). Partes: el bloque repetido = **estribillo**, los demás en orden **estrofa 1, 2, 3**;
    un bloque corto al principio/final = intro/final. Los casos dudosos se marcan con ⚠ **dudoso** – revísalos. La lista muestra cada diapositiva
    con el inicio de su texto, en color por canción. **Toca** una diapositiva: «Nueva canción desde aquí», elegir canción, «Parte desde aquí», tipo
    (canción, sin canción, lectura, anuncio). **Arrastra ⇕** o usa ▲/▼ para mover el límite de una canción. «Proponer de nuevo» recalcula (p. ej.
    tras elegir otro programa), «Aceptar propuesta» guarda. Se guarda **por archivo**; si vuelve el mismo archivo, la asignación se aplica enseguida.
    Otro archivo con las mismas canciones (en otro orden) se reconoce por los textos de archivos ya asignados. Al seguir, la diapositiva cambia
    canción y parte como arriba (la mano tiene prioridad; no canción y desconocida → la luz se mantiene). **Modo simple** (Seguir: «simple: nueva
    canción … = siguiente paso del programa»): una diapositiva vacía o de título avanza un paso el programa elegido (una vez por límite, solo hacia
    delante); si no, la luz se mantiene.
  - **Otros programas y scripts**: `POST /api/v2/present` con la cabecera `X-LightDeck-Key: <clave>` y el JSON
    `{"song": "…", "part": "Coro", "index": 3, "type": "song|reading|other|blank"}`. **Obsoleto:** `GET /api/v2/present?key=…&song=…&slide=…`
    (la clave acaba en historiales y registros): aún funciona, cambia a POST. OSC y MIDI se configuran en DMX y entradas › Teclas y reguladores.
  - **Seguimiento**: «las partes de la canción» (por defecto) o «la secuencia: cada diapositiva nueva = secuencia siguiente» (comportamiento anterior).
    **Canción desconocida**: la luz se queda, aviso «Canción desconocida: ¿asignar?» (Operar › Secuencia y Configurar); un toque guarda la asignación
    en el proyecto (también: elegir una canción a mano mientras se muestra una desconocida). Los títulos se comparan sin tener en cuenta acentos,
    puntuación ni pequeñas erratas. **No-canción** (lectura, anuncio, sermón): su propio ambiente, si se quiere otro para lecturas; diapositiva vacía/negra:
    la luz se queda. En «Asignaciones» están las canciones aprendidas y tus marcas de parte (p. ej. «Tag» = final) para cambiarlas o borrarlas.
  - **La mano tiene prioridad**: quien toca a mano una parte o canción pausa el seguimiento **hasta la siguiente canción** (por defecto; si no, la
    siguiente diapositiva sobrescribiría la decisión enseguida) o, configurable, sigue al instante. En **Operar › Secuencia** una barra
    «🔗 sigue a OpenLP – canción · parte» ofrece **⏸ Seguir desactivado** (apagado rápido, desde operador) o **▶ seguir de nuevo**.
  - Canción → Ambiente (para canciones que no están en Configurar › Canciones) y reglas como «la diapositiva contiene ‹Segen› → iniciar escena» siguen valiendo.
    Se ejecuta en el dispositivo, también sin navegador abierto. **Seguridad**: LightDeck solo se conecta al equipo configurado de la red local, no sigue
    redirecciones, limita tiempo y tamaño; los datos de la presentación solo eligen canciones y partes existentes. OpenLP, ProPresenter y SongBeamer
    no tienen inicio de sesión propio: úsalos solo en tu propia red protegida.
- **A ciegas** (Configurar › Escenas, interruptor «🙈 A ciegas»): los cambios solo quedan en espera y en la sala todo sigue como está,
  p. ej. durante la predicación. «Aplicar» (o «Importar todas» para varias escenas) los envía a QLC+; «Descartar» los tira.
- **Mantenimiento**: Configurar › Dispositivos › «Mantenimiento: horas de uso por foco» cuenta cuánto ha estado encendido cada foco (restablecer tras cambiar la lámpara,
  aviso a partir de un número de horas). ⚠ en la cabecera avisa si un Universe con focos no tiene salida o falta el adaptador DMX
  (p. ej. desconectado). DMX no devuelve información: saber si un foco concreto «responde» solo sería posible con focos y adaptadores compatibles con RDM.

## Guardar y proyecto de inicio

☰ → **Proyectos …** → escribe un nombre → **Guardar como**. Después basta con ☰ → **💾 Guardar**. La versión anterior se conserva cada vez como
copia (hasta 20). Con **como proyecto de inicio**, el proyecto se carga automáticamente al arrancar.

**Imprimir:** ☰ › «🖨 Imprimir / PDF …» abre un diálogo con vista previa. Arriba se elige qué imprimir:
- **Lista de cues** – una lista de cues paso a paso (preseleccionada: la elegida en Manejar › Lista de cues): número, título, nota del paso, función y
  nota de la función. Si un paso es una canción, se muestran además la escena base con sus colores por grupo («Izquierda: blanco cálido 67 %»),
  las partes en orden con sus cambios («Estribillo – +20 % · Izquierda amarillo») y el tiempo de fundido, las notas de la canción y de las partes y la formación.
- **Canción(es)** – una canción o todas las de la biblioteca, parte por parte.
- **Resumen del proyecto** – lista de patch, grupos, secuencias, escenas, paletas (cada una desactivable).

Debajo, qué aparece: notas, formación, escena base, partes, tiempos (entrada/mantener), muestras de color o **apto para blanco y negro**
(solo nombres de color), **espacio para notas propias** por paso (ninguno/poco/medio/mucho, como líneas o recuadro vacío; en horizontal a la derecha del paso),
opcionalmente una página entera de notas al final, cada canción en una página nueva, vertical u horizontal, letra grande y un texto adicional en el
encabezado (p. ej. «Culto 24/12, 16 h»). El dispositivo recuerda los ajustes. «🖨 Imprimir / Guardar como PDF» abre el documento y el diálogo de
impresión del navegador, donde también se puede «Guardar como PDF». Configurar › Dispositivos › «🖨 Imprimir / PDF» empieza con el resumen del proyecto.

**Importar de otro proyecto (técnico):** ☰ › Proyectos › «⊕ Importar de otro proyecto …» trae partes de otro archivo de proyecto (.qxw, p. ej. «⬇ Descargar como .qxw» de otro dispositivo) al proyecto actual, sin sustituirlo. Arrastra o elige el archivo y marca focos, grupos, funciones y paletas. Lo que necesita una función (subfunciones, focos, grupos, paletas) se marca automáticamente («hace falta»). Los focos nuevos reciben direcciones DMX libres (si es posible, las antiguas); los nombres duplicados reciben el sufijo «(2)». Con «Seguir usando los focos iguales», las escenas importadas apuntan a focos existentes con el mismo nombre, tipo y modo en lugar de crearlos de nuevo. Los tipos de foco propios del archivo pasan a la biblioteca. No se importan grupos de canales, layouts ni posiciones de la sala. ☰ › Deshacer lo revierte todo en un paso.

**Copia de seguridad:** ☰ › Proyectos › «⬇ Copia de seguridad del dispositivo» descarga todos los proyectos, el proyecto de inicio, las definiciones de foco propias y los ajustes en un archivo. En una Pi nueva, se recupera con «⬆ Restaurar copia de seguridad». Las contraseñas y los PIN no se incluyen: vuelve a definirlos después.

**Copia de seguridad automática (admin):** ☰ › Proyectos › «Copia de seguridad automática» crea cada día (o cada 12/6/1 horas) una copia en el dispositivo, solo si algo ha cambiado; se conservan las últimas 10. Allí también están «Guardar ahora» y recuperar una copia anterior.

**Guardar automáticamente:** por defecto **«con cada cambio»**: unos segundos después del último cambio (con cambios continuos, como máximo tras 30 s) se guarda un proyecto con nombre. Arriba aparece entonces **«✓ guardado»**, mientras se guarda **«⟳ guardando …»** (el punto de estado pulsa en azul), con cambios pendientes **«● sin guardar – guardar»**. Cada estado automático queda en ☰ › Proyectos › Versiones como versión marcada **«Autoguardado»**; guardar a mano (💾 Guardar o «sin guardar – guardar») crea un estado propio **«a mano»**. Ambos se pueden abrir: así siempre vuelves a tu último estado propio. Se conservan los últimos 20 autoguardados y los últimos 20 estados a mano. Un proyecto sin nombre no se guarda automáticamente; aparece una vez el aviso «Poner nombre …». Se cambia (admin) en ⚙ Ajustes › Proyecto: «con cada cambio», «cada N minutos» o «desactivado». Si es el proyecto de inicio, tras un corte de luz la Pi arranca con el último estado guardado.

## ⚙ Ajustes

☰ › **⚙ Ajustes …** reúne en pestañas todo lo que se cambia poco (en el móvil a pantalla completa). También se abre directamente con la dirección, p. ej. `…/app/#einstellungen/zugang`.

- **📱 Este dispositivo** (solo este navegador): idioma, 📝 mostrar notas, calidad de la vista de la sala (automática, alta, ahorro – ahorro cuida la batería y las tabletas antiguas), ping junto al punto de estado, mantener la pantalla encendida (si el navegador lo permite, normalmente solo con https), tamaño de letra (normal/grande), vibrar al tocar (Android), 🔔 avisos como notificación.
- **📁 Proyecto** (desde técnico): guardar automáticamente, función de inicio, tiempo de fundido de «Apagar todo», mezclar blanco/ámbar y los looks de emergencia. Los tres últimos están también en Configurar › DMX y entradas: son los mismos ajustes.
- **📶 Conexión y dispositivos:** código QR y enlace para tabletas, enlace de quiosco, lista de dispositivos conectados (desde técnico; rol, quién, desde cuándo – la IP solo la ve el admin), estado de esta conexión y «Reconectar»; en «Pro», los tiempos de la comprobación de conexión.
- **🔐 Acceso:** quién ha iniciado sesión (cambiar la contraseña propia, cerrar sesión) y la vista **«¿Quién puede hacer qué?»** – ver abajo.
- **🛠 Sistema:** actualización, copias de seguridad, registro, reiniciar, interfaz clásica de QLC+.

## Roles, PIN y acceso de invitado

**Acceso en los ajustes (admin):** ⚙ Ajustes › Acceso muestra arriba una tabla **«¿Quién puede hacer qué?»**: invitado (mirar), operador (manejar), técnico (además configurar), admin (todo) – para cada rol, si hay un PIN o una cuenta con contraseña. Debajo: «**Permitido sin iniciar sesión**» como interruptor (y qué se permite sin sesión), establecer/cambiar/borrar PIN, cuentas con contraseña, **dispositivos con sesión** (rol, desde cuándo; «Cerrar sesión» termina al instante la sesión de ese dispositivo), el asistente de IA y el registro de admin.

- **Invitado** (sin iniciar sesión): solo ver. Se puede desactivar.
- **Operador**: manejar (botones, lista de cues, Master, Blackout).
- **Técnico**: además configurar y guardar.
- **Admin**: además DMX y entradas, abrir/sustituir proyectos, usuarios y PIN.

Para el día a día hay un **PIN por rol** (p. ej. para la tableta del altar): como admin, **⚙ Ajustes › Acceso**. Allí también se puede
desactivar el acceso de invitado. La contraseña propia se cambia en ☰ → **Cambiar mi contraseña …** (hazlo nada más iniciar sesión por primera vez).

**Registro y reinicio (admin):** ⚙ Ajustes › Sistema › «Registro» muestra quién ha cambiado qué y cuándo, además de inicios de sesión e intentos fallidos. Si LightDeck Console se ejecuta como servicio o en un contenedor Docker, también se puede reiniciar desde allí; los navegadores se reconectan solos después.

**Sin contraseña:** ⚙ Ajustes › «Acceso» › «Sin iniciar sesión se puede …»: solo ver (por defecto), manejar, manejar y configurar, o todo. Con «todo» nadie necesita contraseña, pero cualquiera en la wifi puede cambiarlo todo; úsalo solo en una red protegida.

**Avisos:** si LightDeck se reinicia (p. ej. tras una actualización) o un Universe con focos pierde su salida (adaptador USB-DMX desconectado), aparece un aviso arriba y el móvil vibra. ⚙ Ajustes › Este dispositivo › «🔔 Avisos como notificación» los muestra además como notificación del sistema mientras la app esté abierta (solo con https).

## Asistente de IA (MCP)

Un programa de IA como **Claude Code** puede leer tu proyecto y aconsejarte al preparar: qué grupos y paletas hay, qué muestra
una escena (colores e intensidad por grupo), cómo está montada una canción, qué está encendido ahora. Sigue las reglas de LightDeck
(grupos en lugar de focos sueltos, reutilizar lo que existe, canciones = base + cambios). Con el rol **«preparar»** también crea cosas cuando se le pide (ver abajo).

**Configurar (Admin):** **⚙ Ajustes › Acceso** › sección **🤖 Asistente de IA (MCP)**:
1. Activa **Permitir acceso de IA** (por defecto desactivado: entonces la interfaz no existe).
2. **🔑 Crear clave**. La clave se muestra **solo una vez**: cópiala enseguida. Después solo se puede crear una nueva.
3. Copia el **comando para Claude Code** y ejecútalo en la terminal del ordenador donde corre Claude Code:
   `claude mcp add --transport http lightdeck http://<dispositivo>:9999/mcp --header "Authorization: Bearer <clave>"`.
   Si el comando contiene `127.0.0.1` o `localhost`, usa para otro ordenador una de las direcciones que aparecen debajo.
4. Pregunta a Claude Code, p. ej.: «Mira mi proyecto de luces y propón un ambiente tranquilo para la canción ‹Cuán grande es Él›».

**Seguridad:** úsalo solo en tu propia red (p. ej. en casa). Trata la clave como una contraseña, no la compartas ni la pegues en
proyectos o chats: nunca se guarda ni se exporta con el proyecto. **Revocar clave** bloquea al instante todos los programas
conectados; al desactivarlo la interfaz desaparece. Cada acceso aparece en ⚙ Ajustes › Sistema › «Registro». Demasiadas claves erróneas
bloquean la dirección durante un minuto. El rol «preparar» permite a la IA crear (ver abajo), nunca accesos, red, actualizaciones, abrir proyectos ni patchear focos.

**Dejar que prepare (rol «preparar»):** La IA crea escenas (valores por grupo), canciones (base + partes, igual que
Configurar › Canciones), patrones RGB y movimientos, secuencias, planes de culto (como el planificador), grupos y paletas. Los cambios
se aplican al momento, con estas garantías:
- Antes del **primer cambio** de una sesión de IA, LightDeck hace una copia de seguridad del proyecto («🤖 antes de cambio de IA»).
- Todo lo creado lleva un **🤖** (en listas y campos de selección). **«✓ aceptar»** en el editor de escena o canción lo quita;
  también desaparece cuando una persona modifica la escena.
- Cada cambio de la IA muestra un aviso arriba. ⚙ Ajustes › Acceso › **Cambios de la IA** lista cada cambio (el más reciente primero)
  con **↺ deshacer**; **⟲ Deshacer sesión** carga el proyecto desde la copia (tras confirmar; también se pierden los cambios
  posteriores de personas). Deshacer nunca borra lo que una persona aceptó o modificó.
- **Lo existente queda protegido:** la IA solo cambia, renombra, mueve o borra lo que creó una IA (🤖). Con tus escenas y
  canciones crea una copia «… (KI)» y cambia esa. El interruptor **«La IA también puede cambiar escenas y canciones existentes
  (hechas por personas)»** (desactivado por defecto) lo permite directamente – como máximo 20 cosas por sesión. Nunca borra lo
  existente. Una «confirmación» de la propia IA no cuenta.
- **↺ deshacer** no restablece nada que se haya cambiado después (por ti o por un cambio posterior de la IA) – el registro dice
  entonces «Modificado después – no restablecido». Si la copia de seguridad de una sesión ya se borró, solo se puede deshacer uno a uno.

**Ver:** la IA puede ver la luz sin encender nada: una **imagen de la sala desde arriba** (la dibuja LightDeck mismo, para la salida
actual o una escena o parte de canción), una **descripción en palabras** (delante/detrás, izquierda/derecha, por grupo) y – si LightDeck está
abierto en un navegador – una **imagen 3D** como la vista Sala (el dispositivo la dibuja de forma invisible, la pantalla no cambia; un PC
responde antes que móvil y tableta). Con el interruptor **«La IA puede encender la luz para ver»** (desactivado por defecto) puede mostrar
brevemente una escena en las **luces reales**: arriba aparece en todos los dispositivos «🤖 La IA está mostrando: …» con **■ Stop**; se
apaga sola tras 5 minutos como máximo, y nunca mientras se ejecuta un orden de culto o una canción.

## Luz en 5 minutos: asistente y paquetes de ambientes

### 🪄 Asistente de configuración «Luz en 5 minutos»

Para proyectos nuevos: **☰ › Proyectos › 🪄 Proyecto nuevo con asistente …**, **☰ › Primeros pasos** o el botón de un proyecto vacío
(Manejar, Configurar › Aparatos). Seis pasos; arriba ves dónde estás y **◀ Atrás** funciona siempre.

1. **Sala:** elige una sala parecida a la tuya (elección rápida o **Elegir sala …** con deslizadores para las medidas) o sin sala.
2. **Focos:** busca por fabricante o modelo (pestaña **DMX** o **🏠 Hogar inteligente**), cantidad, modo y **¿Dónde cuelgan?** (delante,
   detrás/sobre el escenario, en las paredes, en el suelo). **📷 Foto de la placa de características** muestra la foto junto a la búsqueda
   para copiar fabricante y modelo; la foto se queda en el dispositivo. **🤷 No lo sé** ofrece PAR RGB, PAR RGBW, dimmer y cabeza móvil con
   el modo que hay que ajustar en el foco.
3. **Conexión:** adaptador USB-DMX (si hay uno conectado, ya está elegido), Art-Net, sACN, hogar inteligente (**Vincular Hue …** salta a la
   página Hogar inteligente y **🪄 Volver al asistente**, abajo a la derecha, regresa) o «Configurar más tarde».
4. **Direcciones:** consecutivas y sin solaparse, en una lista con la dirección que se ajusta en cada foco (**🖨 imprimir**).
5. **Grupos y ambientes:** grupos por tipo de foco y posición, más un paquete de ambientes (ver abajo) con vista previa. Para manejar está
   el diseño «Automático». **✓ Aplicar** lo crea todo; antes no cambia nada. Si el proyecto no está vacío, se reemplaza tras confirmar
   (solo administradores).
6. **Prueba:** **💡** hace parpadear un foco: si es el correcto, **✓**; si no, **✗** (revisa entonces dirección y modo).
   **🔎 Hacer parpadear todos uno tras otro** y **✓ ¿Listo para el evento?** comprueban el resto. Después el proyecto **aún no está
   guardado**: **💾 Guardar** con un nombre o **↶ Descartar**, y el proyecto vuelve a estar vacío.

### ✨ Paquetes de ambientes por ocasión

**Configurar › Escenas › ✨ Paquete de ambientes …** (también en páginas vacías y en el asistente). Elige la ocasión – **misa, concierto,
teatro, conferencia, fiesta, boda** – y una paleta. Un toque crea para los focos y grupos **existentes**:

- **escenas** (p. ej. luz base, sermón, oración, alabanza, bendición) según la posición del foco: **frontal** (delante del escenario, blanco
  cálido para las caras), **contraluz** (sobre/en el escenario, en color), **pared** (bañadores en las paredes laterales). Los focos sin
  mezcla de color (dimmer, halógeno, temperatura de color) reciben blanco o se quedan apagados con colores; UV solo en «Luz negra»; las
  cabezas móviles apuntan al centro del escenario.
- una **secuencia de cues** con notas (p. ej. de «Preludio / entrada» a «Postludio / salida», espera a «Siguiente»); en concierto y fiesta un
  **cambio de color** en bucle; en teatro una **tormenta**.
- **efectos:** secuencias (persecución, ola, arcoíris), un patrón RGB en un grupo de focos de color y movimientos para cabezas móviles.

Antes lo ves todo con nombres y muestras de color y puedes desmarcar elementos. **↶ Deshacer** (enseguida o más tarde con «Último creado …
↶ Deshacer») borra exactamente lo creado.

## Antes del evento: comprobación, buscar foco, términos

### ✓ ¿Listo para el evento? (comprobación general)

Un botón comprueba todo lo que puede fallar antes de una celebración o un concierto: **🧰 Herramientas › ✓ ¿Listo para el evento?**,
**☰ › Ayuda** o arriba del todo en **Configurar › ⌂ Resumen** (donde también se ve cuándo se comprobó por última vez).

- **Se comprueba:** conexión con la consola (tiempo de respuesta, cortes), si cada universo en uso tiene salida y no está en pausa ni a
  oscuras, si hay un adaptador DMX real o una salida de red, blackout y master, direcciones (solapamientos, canales por encima de 512),
  focos sin tipo de aparato, si el proyecto tiene nombre y está guardado, guardado automático, antigüedad de la última copia de
  seguridad (admin), Smart Home y certificado HTTPS (si están configurados), entrada de audio (si «luz con música» está activa),
  batería y «Mantener la pantalla encendida» de este dispositivo, y si coinciden los relojes de la consola y del dispositivo.
- **Resultado:** «Todo listo ✓» o una lista por **error**, **advertencia** y **aviso** con una breve explicación. **Corregir ↗** salta
  directamente al sitio (p. ej. Configurar › DMX y entradas o el foco en la lista) – pueden hacerlo técnicos y administradores; los
  demás ven el resultado y avisan. En «✓ … comprobaciones correctas» aparece lo que está bien.
- **💡 Prueba de luces:** todos los focos parpadean brevemente uno tras otro con el nombre en grande, para ver si se encienden todos.
- El espacio libre en la consola (aún) no se comprueba.

### 🔎 Buscar foco

**Configurar › Dispositivos › 🔎 Buscar foco** o **Sala › 🔎 Buscar foco …** – dos maneras:

- **¿Qué foco es?** Todos los focos parpadean uno tras otro con el nombre en grande. Cuando parpadee en el techo el que buscas, toca
  **✓ ¡Este!**: queda marcado en la lista de dispositivos (o seleccionado en la sala). ◀ ▶ para pasar, ⏸ para pausar.
- **¿Dónde cuelga?** Un foco parpadea; toca en el **plano** el sitio donde cuelga. La posición se guarda y parpadea el siguiente.
  **Saltar**, **◀** atrás y **↶ Deshacer** funcionan siempre; con dos dedos desplazas y amplías el plano. Así la sala se crea sobre la
  marcha. Con «solo focos sin sitio en la sala» aparecen solo los que aún no están colocados.
- Los focos en reserva no parpadean. La altura se mantiene; puedes ajustarla después en la sala.

### 📖 Términos y explicaciones

Términos técnicos como **universo**, **dirección DMX**, **modo**, **canal**, **tipo de aparato**, **escena**, **lista de cues
(chaser)**, **secuencia**, **colección**, **patrón RGB**, **movimiento (EFX)**, **show**, **forzado**, **blackout**, **prioridad
(HTP/LTP)**, **fundido**, **paleta**, **grupo**, **grupo de canales**, **layout**, **Art-Net**, **sACN** y **retroalimentación** se
explican con palabras sencillas:

- **Ayuda › 📖 Términos** muestra la lista completa (con búsqueda); la búsqueda **Ctrl+K** también encuentra términos.
- Pequeños **ⓘ** aparecen junto a los términos en cabeceras de columna y títulos (p. ej. Configurar › Dispositivos: universo,
  dirección, canales) y en la línea superior junto a la página (Escenas → «escena» …). Al tocarlos se ve la explicación; «📖 Todos los
  términos» abre la lista.
- **⚙ Ajustes › Este dispositivo › Mostrar explicaciones** activa y desactiva los ⓘ. Por defecto está **activado**: LightDeck está
  hecho para personas sin conocimientos de iluminación; quien conoce las palabras lo desactiva una vez. En modo quiosco no hay ⓘ.

## Cuando importa: modo operador, ensayo, chuleta, mando del orador

### 🙋 Modo operador «solo lo necesario»

Para voluntarios que solo deben manejar: **⚙ Ajustes › Proyecto › 🙋 Modo operador** (a partir de técnico). Activa **Modo operador
activado** y marca debajo lo que debe aparecer: ambientes (escenas), secuencias y efectos.

- Quien inicie sesión con el **PIN de operador** o una cuenta de operador (o pueda «manejar» sin iniciar sesión) solo ve **mosaicos
  grandes** de lo autorizado, para cada secuencia autorizada **Ahora / A continuación** con **◀ Atrás** y **Siguiente ▶**, abajo
  **Blackout**, **■ Apagar todo** (mantener pulsado) y **🆘 Emergencia**, arriba la conexión y el resultado de **✓ ¿Listo?**. Allí no se
  puede configurar nada.
- La propia consola también permite a los operadores solo lo autorizado (más Blackout, Apagar todo y ambientes de emergencia), nada más,
  ni siquiera desde otros programas. La interfaz clásica de QLC+ queda bloqueada para los operadores.
- Un dispositivo puede fijarse en esta vista: **⚙ › Este dispositivo › 🙋 Modo operador en este dispositivo** (p. ej. la tableta junto
  al altar). **✕ Salir del modo operador** requiere permisos de técnico o administrador.

### 🎭 Ensayo y 🗒 chuleta

- **Secuencia › 🎭 Ensayo:** recorrer la secuencia a ciegas de antemano. **Iniciar ▶ / Siguiente ▶ / ◀ / ■** solo actúan en este
  dispositivo; la luz de la sala **no** cambia. La vista de la sala y la pequeña vista previa bajo «Ahora» muestran el paso, las notas se
  ven grandes y arriba aparece «A ciegas – Ensayo: paso …». Pulsar de nuevo **🎭 Ensayo** (u otra sección) termina el ensayo.
- **Secuencia › 🗒 Chuleta** (o **☰ › 🖨 Imprimir › 🗒 Chuleta**): «qué pulsar y cuándo» para imprimir, con número de paso, indicación
  (nota, canción con partes), qué pulsar (**Iniciar ▶**, **Siguiente ▶** o «avanza solo») y los tiempos. Vertical u horizontal,
  **letra grande** para la poca luz junto a la consola.

### 📣 Mando del orador

Un enlace propio con PIN para orador, pastor o presentador: solo **Siguiente** y **Atrás** en **una** secuencia. Configuración (a partir
de técnico): **Secuencia › ⋯ › 📣 Mando del orador** o **⚙ › Conexión y dispositivos**. Elige nombre, secuencia, PIN (vacío = aleatorio,
4 dígitos; propio de 4–6 dígitos) y **Válido** (p. ej. 12 horas), luego **＋ Crear**.

- Después aparecen **código QR, enlace y PIN**, **solo ahora**. Escanea con el móvil (misma wifi que la consola) e introduce el PIN. La
  página muestra en grande **Ahora** y **A continuación** con notas, **◀ Atrás** y **Siguiente ▶** y si hay conexión. La pantalla se
  mantiene encendida (desactivable) y los punteros de presentación (Re Pág/Av Pág) también funcionan. Funciona por HTTP y HTTPS.
- El enlace **no puede hacer nada más**: ni otras secuencias, ni escenas, ni configuración. Los PIN incorrectos se frenan (bloqueo tras
  5 intentos en un minuto; tras 100 PIN incorrectos, total – entonces **⟳ Regenerar**) y todo queda en el registro de administración.
- **⟳ Regenerar** crea un enlace y un PIN nuevos: el enlace anterior y los móviles conectados dejan de funcionar al instante.
  **Eliminar** termina el mando. Pasado el plazo de validez, el enlace deja de funcionar.

## Compartir y seguir los cambios: plantillas, historial, estado anterior

### 📤 Compartir el proyecto como plantilla

**📁 Proyectos › 📤 Exportar como plantilla** (desde técnico): introduce un título, una descripción y, si quieres, la comunidad o el
autor. La vista de la sala se añade como vista previa (se puede desactivar).

- **⬇ Descargar plantilla** guarda un archivo **.ldctemplate**. Contiene escenas, secuencias, efectos, paletas, grupos, canciones,
  diseños, planes, la sala y los tipos de aparato usados (los propios con su definición).
- **No** incluye nada que pertenezca solo a esta consola: salidas y conexiones, Smart Home, mandos del orador, permisos de operador,
  accesos, PIN y claves, copias de seguridad, versiones, HTTPS; tampoco scripts ni audio/vídeo.
- **🔗 Compartir como enlace (código QR):** otro dispositivo de la misma red escanea el código y descarga la plantilla. El enlace es
  válido 30 minutos; **Finalizar enlace** lo desactiva al instante.

### 📥 Usar una plantilla

**📁 Proyectos › 📥 Usar plantilla**: elige o arrastra el archivo. Verás título, descripción, vista previa y tipos de aparato, y eliges
**Añadir al proyecto actual** o **Empezar como proyecto nuevo** (solo admin).

- **Asignar focos:** para cada foco de la plantilla elige **uno propio**, **＋ crear nuevo** (tipo de la plantilla, siguiente dirección
  libre) u **✕ omitir**. LightDeck propone primero el mismo tipo (✓) y si no, un foco parecido (≈); debajo se indica qué pasa, p. ej.
  «el color se convierte · falta: Pan, Tilt».
- Con **otro tipo**, las escenas se convierten según la función de los canales (rojo → rojo, dimmer → dimmer, pan → pan); si falta un
  sistema de color, el color se convierte (RGB, CMY, blanco, rueda de color). Los focos omitidos desaparecen de escenas y grupos.
- Antes de importar aparece un **resumen**. Después, **↶ Deshacer importación** lo revierte todo en un paso.

### 🕘 Historial: quién cambió qué y cuándo

**☰ › 🕘 Historial** o **📁 Proyectos › 🕘 Historial** (desde técnico) muestra los cambios del proyecto abierto desde todos los
dispositivos: p. ej. «Escena «Advent» cambiado», «3 focos duplicado», «Canción «Noche de paz» creado», con hora, cuenta, rol y
dispositivo (iPad, móvil Android, PC Windows…; los cambios de la IA como «KI»).

- Filtra por **área**, **dispositivo** y **periodo**, y busca. Varios cambios iguales seguidos (mover un fader) aparecen como una
  entrada con «×3».
- El manejo (iniciar, faders, siguiente paso) no aparece en el historial. Solo se guardan área, acción y nombre, nunca PIN,
  contraseñas ni claves. La consola guarda como máximo 3000 entradas y 180 días.

### ↶ Volver al estado de …

Abajo en el historial están los estados guardados del proyecto (a mano y autoguardado). **Diferencias** muestra qué vuelve, qué
desaparece o qué cambia al restablecer (funciones, focos, canciones). **↶ Volver a este estado** (solo admin, con confirmación) guarda
antes el estado actual como versión, así que también se puede deshacer el restablecimiento.

## Preguntas frecuentes

### El foco no se enciende aunque la escena esté activa

En el área **Live**, toca el foco: allí se ve qué actúa sobre él. Motivos habituales: **Blackout** activado, **Master** abajo, un color de grupo
al 0 % tiene prioridad (◐ › Liberar), el foco tiene un **canal Dimmer** que la escena no ajusta (usa el fader «Intensidad (Dimmer)» o
sube el Dimmer en la escena), o falta la **salida** (⚠ arriba en la cabecera, Configurar › DMX y entradas).

### Un foco hace algo distinto a lo que muestra la imagen de la sala

Normalmente la **dirección DMX** o el **modo** no coinciden con lo ajustado en el foco. Configurar › Dispositivos: 💡 hace parpadear el foco,
el plan DMX muestra cómo se ajusta la dirección en el foco.

### Creé un foco como «Generic» y ahora conozco el modelo

Configurar › Dispositivos › **⇄** en la fila: las escenas se recalculan; consulta «Sustituir dispositivo».

### Se cambió algo por error

☰ › **Deshacer** (para escenas, dispositivos, grupos …), en el editor de layouts ↶. Versiones anteriores: ☰ › Proyectos (versiones) o la copia de seguridad automática.

### La pantalla completa no funciona en iPad/iPhone

Apple no permite la pantalla completa en páginas web. En su lugar: botón de compartir ⬆︎ › **«Añadir a pantalla de inicio»**; después LightDeck se inicia desde el nuevo icono
como una app sin barra de direcciones (el botón ⛶ también lo explica). En Android y en el PC, ⛶ funciona directamente.

### El micrófono no funciona

Consulta «Voz y dictado»: necesita https y normalmente Internet. El dictado del teclado del móvil funciona siempre.

### La lista de cues no avanza

¿Pone arriba «⏸ En pausa»? Entonces toca ▶ (Reanudar) o «Siguiente». Los pasos con «hasta Siguiente» esperan a «Siguiente»; solo los pasos con
tiempo de espera siguen solos (cuenta atrás).

### Un valor de la interfaz clásica de QLC+ se queda colgado

Live › Forzado › libera «Mesa de mezclas de la interfaz de QLC+ (Simple Desk)», o «Liberar todo».

## Conexión

El **punto de estado** arriba a la izquierda: **verde** = todo bien · **amarillo** = lento o inestable (tiempo de respuesta alto,
un corte hace un momento, o el propio dispositivo se atasca) · **rojo** = sin conexión · **azul pulsante** = cargando o guardando.
**Tócalo** para ver un panel con tiempo de respuesta (ms), respuesta de la app, «conectado desde», último corte y su motivo, contadores y
**⟳ Reconectar**. Ahí se activa por dispositivo **«Mostrar ping junto al punto»** (p. ej. aparece «42 ms» al lado).

Sin conexión, el punto parpadea en rojo mientras LightDeck se reconecta y al lado aparece, p. ej., «Conexión perdida: reconectando … · estado de hace 40 s».

- Sin conexión, los mosaicos, faders y botones están **grises y bloqueados**: se muestra el último estado conocido; la luz puede haber cambiado.
  Las órdenes **no** se guardan para enviarlas después (una orden de luz con retraso sería más peligrosa que ninguna).
- LightDeck se reconecta solo: de inmediato al desbloquear el móvil, al volver la pestaña al frente o al volver el wifi;
  si no, con intervalos crecientes (hasta 10 s). Después se recarga todo y aparece brevemente «Conectado de nuevo».
- Si tarda más, aparece un panel con **«Reconectar»** y **«Recargar página»**. Detrás de una página de inicio de sesión (p. ej. Authelia),
  tras una pausa larga suele ayudar «Recargar página».
- Si LightDeck se reinició mientras tanto, aparece un aviso; si la sesión caducó, se abre el inicio de sesión.
- Una conexión muerta (móvil sin cobertura) se detecta en unos 10 segundos.

## Si algo no funciona

- En la Pi (por ssh): `lightdeck status`, `lightdeck protokoll`, `lightdeck neustart`; todos los comandos: `lightdeck hilfe`
  (consulta el [manual de la Raspberry Pi](RASPBERRY-PI.md), apartado 5)
- ¿Puerto ocupado? ¿Hay otro QLC+ en marcha (`pgrep -a qlcplus`)?
- Inicio de sesión bloqueado tras varios intentos fallidos: espera un poco (el bloqueo crece hasta 15 minutos).

## Ajustar la salida hacia los focos

Configurar → **DMX y entradas**: elige una salida por Universe, p. ej. el adaptador USB-DMX o Art-Net. Solo pueden hacerlo los admins.

## Importar una show del DMX Simulator

En el DMX Simulator, «Show speichern» (archivo `dmx-show.json`). En LightDeck Console, como admin: ☰ → **Proyectos …** → **Importar show desde el DMX Simulator …**.
Se importan focos, escenas, secuencias de luces, sala y layouts. Los tipos de foco propios del simulador se crean como definiciones de foco.

## La conocida interfaz de QLC+

Sigue accesible en `http://<IP-de-la-Pi>:9999/` (☰ → Interfaz clásica de QLC+). Arriba, en su barra, el botón **«LightDeck Console»** vuelve a la app. Allí el navegador pide usuario y contraseña.

## Instalar en la Raspberry Pi (64 bits) o en un PC Linux

Paso a paso, con tarjeta de memoria, pantalla táctil y VNC: **[Manual de la Raspberry Pi](RASPBERRY-PI.md)**.
Para demostraciones en un servidor con Docker/Portainer: **[Manual del servidor](SERVER.md)**.

**Actualizar:** ⚙ Ajustes › Sistema › Actualizar muestra si hay una versión nueva (punto rojo en el menú). En la Raspberry Pi y en el servidor
basta con tocar «Actualizar ahora»; en Windows allí está el instalador nuevo.

Resumen: instala Raspberry Pi OS (64-bit) y, en la Pi:

```sh
curl -fsSL https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/lightdeck-installieren.sh | bash
```

Esto descarga los paquetes ya hechos (no se compila nada), configura el servicio y muestra la primera contraseña.
Para actualizar más tarde, `lightdeck update` (todos los comandos: `lightdeck hilfe`). Un QLC+ 5 existente se sustituye; QLC+ 4 queda intacto.
