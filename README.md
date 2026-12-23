<p align="center">
  <img src="docs/icon.png" width="160" alt="Icono de Proyectos">
</p>

<h1 align="center">Proyectos</h1>

<p align="center">
  Todos tus proyectos, en un sitio.<br>
  Cómo va el plan de cada uno, qué te espera y qué hay en marcha, dibujado de varias formas.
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

## Compilar

Hace falta macOS 13 o posterior y las herramientas de línea de comandos de Xcode. No hay proyecto de Xcode ni dependencias que instalar.

```bash
scripts/build.sh
```

Compila `src/main.swift`, genera el icono con `src/icon.swift`, firma e instala en `/Applications/Proyectos.app`. Con `--no-install` solo compila.

## Probar sin datos reales

```bash
python3 scripts/demo.py
```

Monta en `build.noindex/demo/` los proyectos inventados de `samples/` con fechas de hoy y escribe la ruta de un archivo de ajustes. Con él:

- `build.noindex/Proyectos.app/Contents/MacOS/Proyectos --state <archivo>` abre la app con la demo.
- Añadiendo `--snapshot salida.png [--eval "js"] [--size 1240x780] [--delay 3]` saca una captura y se cierra.
- `python3 scripts/dev.py --fake` sirve la interfaz en `http://localhost:8767/` para trabajarla en un navegador.
- `PROYECTOS_CLAUDE_BIN=scripts/fake-claude` sustituye a Claude Code por un doble que lee las casillas del `PROJECT_PLAN.md`.

## Cómo está hecha

- `src/main.swift`: la ventana, los menús y el puente con la web. Un solo archivo, compilado con `swiftc`.
- `src/web/`: la interfaz, en HTML, CSS y JavaScript sin empaquetador. Un archivo por vista, colgando del global `PR`.
- `src/icon.swift`: dibuja el icono.
- `scripts/`: compilar, demo, servidor de desarrollo y doble de Claude.
- `samples/`: proyectos de ejemplo inventados.

Los ajustes y los datos viven en `~/Library/Application Support/Proyectos/`.

## Dependencias

Una sola, incluida en el repositorio: [Mermaid](https://mermaid.js.org) 13.0.0, licencia MIT (`src/web/vendor/mermaid-LICENSE.txt` y `mermaid-THIRD_PARTY_NOTICES.txt`). Va dentro de la app; no se carga nada de internet.
