<p align="center">
  <img src="docs/icon.png" width="160" alt="Icono de Proyectos">
</p>

<h1 align="center">Proyectos</h1>

<p align="center">
  Todos tus proyectos, en un sitio.<br>
  Cómo va el plan de cada uno, qué te espera y qué hay en marcha, dibujado de varias formas.
</p>

<p align="center">
  <a href="../../releases/latest"><b>⬇︎ Descargar la última versión</b></a>
</p>

<p align="center">
  <img src="docs/capturas/portada.png" width="880" alt="Portada de Proyectos: una tarjeta por proyecto con su avance y lo que espera">
</p>

<p align="center"><sub>Las capturas usan proyectos de ejemplo inventados.</sub></p>

---

## Qué hace

Añades la carpeta o el repositorio de GitHub de cada proyecto y la app te enseña:

- **Portada.** Una tarjeta por proyecto: avance del plan, cuánto te espera, cuánto hay por revisar, en marcha y terminado sin cerrar.
- **Proyecto.** Resumen, plan con sus tareas, los cuatro estados con enlace a cada hilo, artefactos y un buscador.
- **Diagramas.** Los mismos datos dibujados con Mermaid, de un proyecto o de todos a la vez, agrupados por la pregunta que responden.

La app **solo lee**. Nunca escribe dentro de un proyecto.

<p align="center">
  <img src="docs/capturas/proyecto.png" width="430" alt="Vista de un proyecto">
  <img src="docs/capturas/diagramas.png" width="430" alt="Diagramas de un proyecto">
</p>

## De dónde salen los datos

1. Si la carpeta tiene un `datos.json` (en la raíz, en `dashboard/` o en `.proyectos/`), la app lo lee tal cual. Es el formato del skill `progreso-del-proyecto`. Se vuelve a leer cada 15 minutos y al volver a la app.
2. Si no lo tiene, al pulsar **Refrescar** Claude Code lee la carpeta (plan, tareas pendientes) sin poder cambiar nada, y la app guarda lo que escribe en `~/Library/Application Support/Proyectos/datos/`.

Claude solo trabaja cuando lo pides, con la sesión de Claude Code que ya tienes en el Mac. La app no guarda claves ni habla con Anthropic por su cuenta. Ningún porcentaje se inventa: lo que no está medido sale como «sin medir».

## Diagramas

| Pregunta | Vistas de un proyecto | Vistas de todos |
|---|---|---|
| ¿Qué me espera? | Tablero por estado | Qué me espera en cada proyecto · Dónde poner el foco |
| ¿Cuándo y cuánto lleva? | Gantt · Cronología | Gantt de lo abierto |
| ¿Cuánto falta? | Plan en barras · Radar · Dónde está el trabajo · Reparto por estado | Avance comparado · Dónde me esperan |
| ¿Cómo se relaciona todo? | Mapa mental · Flujo | Mapa de proyectos |
| Del proyecto | Los que traiga su `datos.json` en `diagramas` | |

## Requisitos

- macOS 13 Ventura o posterior, en Mac con Apple silicon o Intel.
- Para que Claude lea un proyecto sin `datos.json`: Claude Code instalado y con la sesión iniciada. Lo demás funciona sin él.
- Para añadir un proyecto por su dirección de GitHub: `git`, que viene con las herramientas de línea de comandos de Xcode.

## Instalación

1. Descarga `Proyectos-<versión>.dmg` desde [Releases](../../releases/latest).
2. Ábrelo y arrastra **Proyectos** a la carpeta **Aplicaciones**.
3. Abre la app. La primera vez, macOS muestra un aviso (ver abajo).

### Primera apertura: aviso de macOS

Proyectos todavía no está firmada con un certificado de desarrollador de Apple, así que macOS la bloquea la primera vez:

1. Intenta abrirla y pulsa **Aceptar** en el aviso. No pulses «Trasladar a la Papelera».
2. Ve a **Ajustes del Sistema › Privacidad y seguridad** y baja hasta **Seguridad**.
3. Junto al mensaje sobre «Proyectos», pulsa **Abrir igualmente** y confirma con tu contraseña o Touch ID.

A partir de ahí se abre con normalidad. La imagen de disco trae estos pasos en «Primeros pasos».

### Actualizaciones

La app busca una versión nueva al abrirse y una vez al día, te la enseña y, si aceptas, la descarga, comprueba su firma y se sustituye sola. También a mano, en **Proyectos › Buscar actualizaciones…** o en **Ajustes › Acerca de**, donde se puede desactivar la búsqueda automática.

## Compilar

Hace falta macOS 13 o posterior y las herramientas de línea de comandos de Xcode. No hay proyecto de Xcode. La primera vez, `scripts/sparkle.sh` descarga Sparkle y comprueba su huella.

```bash
scripts/build.sh
```

Compila `src/main.swift`, firma e instala en `/Applications/Proyectos.app`. Con `--no-install` solo compila.

Para publicar una versión: sube el número en `src/Info.plist` (los dos campos, iguales), añade su sección en `CHANGELOG.md` y ejecuta `scripts/release.sh`. Deja en `dist/` la imagen de disco universal, su huella y `appcast.xml`, que se adjuntan a la Release `v<versión>`. La firma de las actualizaciones usa una clave privada que solo está en el llavero del autor.

## Probar sin datos reales

```bash
python3 scripts/demo.py
```

Monta en `build.noindex/demo/` los proyectos inventados de `samples/` con fechas de hoy y escribe la ruta de un archivo de ajustes. Con él:

- `build.noindex/Proyectos.app/Contents/MacOS/Proyectos --state <archivo>` abre la app con la demo.
- Añadiendo `--snapshot salida.png [--eval "js"] [--size 1240x780] [--delay 3] [--appearance dark]` saca una captura y se cierra.
- `python3 scripts/dev.py --fake` sirve la interfaz en `http://localhost:8767/` para trabajarla en un navegador.
- `PROYECTOS_CLAUDE_BIN=scripts/fake-claude` sustituye a Claude Code por un doble que lee las casillas del `PROJECT_PLAN.md`.

## Cómo está hecha

- `src/main.swift`: la ventana, los menús y el puente con la web. Un solo archivo, compilado con `swiftc`.
- `src/web/`: la interfaz, en HTML, CSS y JavaScript sin empaquetador. Un archivo por vista, colgando del global `PR`.
- `src/icon.svg`: el dibujo del icono; `src/AppIcon.icns` es su versión para macOS y `src/web/logo.png`, el dibujo sin fondo.
- `src/dmg-background.swift` y `src/dmg-guide.html`: fondo y guía de la imagen de disco.
- `scripts/`: compilar, publicar, demo, servidor de desarrollo y doble de Claude.
- `samples/`: proyectos de ejemplo inventados.

Los ajustes y los datos viven en `~/Library/Application Support/Proyectos/`.

## Dependencias

- [Mermaid](https://mermaid.js.org) 13.0.0, licencia MIT, incluida en el repositorio (`src/web/vendor/mermaid-LICENSE.txt` y `mermaid-THIRD_PARTY_NOTICES.txt`). Va dentro de la app; los diagramas no cargan nada de internet.
- [Sparkle](https://sparkle-project.org) 2.11.0, licencia MIT, para las actualizaciones. La descarga `scripts/sparkle.sh` al compilar y su licencia va dentro de la app.

## Licencia

Software propietario: puedes descargar y usar la app; ver [LICENSE](LICENSE). No es un producto de Anthropic ni está avalado por ella.
