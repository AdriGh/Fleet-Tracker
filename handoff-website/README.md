# handoff-website (temporal)

Material para seguir el trabajo del sitio en otra máquina. Se puede borrar cuando el
QA esté cerrado y la spec actualizada.

- `qa/INTERRUPTED.md` — **leer primero**: las correcciones se cortaron a la mitad; qué quedó tocado y cómo seguir.
- `qa/STATUS.md` — estado del QA global: las 63 tareas, diferidos, refutados y lo que depende del dueño.
- `qa/findings.json` — los 68 hallazgos con su verificación, triage y estado de corrección (datos completos).
- `qa/qa-workflow.reference.js` — el workflow de QA que corrió en la Mac (referencia; las rutas son de la Mac).
- `tools/shot.mjs` — capturas headless con Chrome o Edge vía DevTools, sin dependencias (Node ≥ 22).
  `node handoff-website/tools/shot.mjs <url> <salida.png> [--size 1440x900,390x844] [--full] [--reduced] [--lang en-US|es-419] [--eval "js"]`
- `foundation-api-digest.md` — resumen de la API compartida (primitivas de Foundation) para quien toque el código.
