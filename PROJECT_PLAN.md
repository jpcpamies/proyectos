# Proyectos · plan

App nativa de Mac para ver y navegar todos los proyectos desde un sitio. Retoma el panel del skill `progreso-del-proyecto` y le pone la piel de la familia (TeleProm, Archivador Skills, Cafeína).

**Estado:** Fase 1 entregada el 2026-12-23, pendiente de que Jordi la valide. **Siguiente:** cerrar la lista de diagramas.

## Decisiones

| Fecha | Decisión |
|---|---|
| 2026-12-23 | Un proyecto es una carpeta de este Mac o un repositorio de GitHub. La app pregunta dónde está. (Jordi) |
| 2026-12-23 | Si la carpeta trae `datos.json` (formato del skill, §6), la app lo lee tal cual. Si no, Claude Code lee la carpeta en solo lectura cuando se pulsa «Refrescar» y la app guarda el resultado en `~/Library/Application Support/Proyectos/datos/`. Nunca se escribe dentro de un proyecto. |
| 2026-12-23 | Claude solo trabaja a petición. Releer archivos sí es automático (cada 15 min y al volver a la app). |
| 2026-12-23 | Ningún porcentaje inventado: lo que no está medido sale como «sin medir» y no entra en los gráficos. |
| 2026-12-23 | ~~Repositorio privado, sin Sparkle ni imagen de disco por ahora. Por defecto, a falta de respuesta de Jordi.~~ Sustituida el mismo día por la siguiente. |
| 2026-12-23 | Repositorio público, con Sparkle e imagen de disco, como TeleProm y Archivador Skills. Decidido por Jordi. |
| 2026-12-23 | La carpeta y el repositorio se llaman `proyectos`, sin prefijo «app-», como el resto de la familia. (Jordi) |
| 2026-12-23 | Icono: variante «a», el cohete grande a 45° con base ancha de humo. (Jordi) |
| 2026-12-23 | Mermaid 13.0.0 va dentro de la app; es la única dependencia. Sankey descartado: no admite acentos ni «ñ». |

## Fases

### Fase 1 · Primera versión que abre — hecha (2026-12-23)
- [x] Shell nativa (`src/main.swift`), puente, menús, `--snapshot`, firma local
- [x] Lista lateral de proyectos: añadir (carpeta o GitHub), renombrar, ordenar, quitar
- [x] Portada con una tarjeta por proyecto y buscador
- [x] Vista de proyecto: resumen, plan, cuatro estados, artefactos, buscador
- [x] Diagramas por proyecto y de todos, agrupados por la pregunta que responden
- [x] «Leer con Claude» para carpetas sin `datos.json`
- [x] Ajustes: proyectos, Claude, acerca de
- [x] Proyectos de ejemplo inventados, `scripts/demo.py`, `scripts/dev.py`, `scripts/fake-claude`
- [x] Tres variantes del icono (`docs/icono/`)

### Fase 2 · Lo que decide Jordi
- [x] Elegir la variante del icono: la «a» (Jordi, 2026-12-23). Las variantes b y c quedan en `docs/icono/` y en `src/icon.swift`, sin usar
- [ ] Repasar la tabla de diagramas: cuáles se quedan
- [ ] Probar con un clic si `claude://` abre el hilo en la app de Claude
- [ ] Decidir cómo llega el `datos.json` de los proyectos de Claude (como JORDI OS) a una carpeta del Mac

### Fase 3 · Pulido
- [ ] Probar un repositorio de GitHub privado y uno público de principio a fin
- [ ] Avisos de Claude sin sesión o sin instalar, vistos en pantalla
- [ ] Atajos de teclado y arrastrar para ordenar la lista
- [ ] Historial: guardar cada lectura con su fecha para ver cómo avanza un proyecto

### Fase 4 · Distribución
- [x] Imagen de disco y actualización con Sparkle, como Archivador Skills. Probada con una copia 0.0.9 que se actualizó sola a la 0.1.0 desde un servidor local
- [x] Hacer público el repositorio y publicar la 0.1.0

## Notas de la Fase 1
- Probado con `--snapshot`: portada, vista de proyecto, 16 vistas de diagrama, ajustes, diálogo de añadir, proyecto sin datos y lectura completa con `fake-claude`.
- Una lectura real con Claude Code sobre un repositorio local (plan de 37 KB): 34 s, JSON válido.
- Fallo encontrado y corregido: un guardado antes de terminar de cargar vaciaba la lista de proyectos.
- Sin probar: añadir por URL de GitHub, el selector de carpeta, el inicio de sesión de Claude desde la app, `claude://`, y `dev.py` en un navegador (solo sus respuestas).
