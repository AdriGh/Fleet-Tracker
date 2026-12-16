# DVIR + Walkaround: una sola función

- **Qué es:** la propuesta de diseño para fusionar las funciones "DVIR" y "Walkaround" de Rigsmith. Es la versión cerrada: ya incorpora la revisión del plan contra el código (sección 11).
- **Para quién:** el dueño (el resumen y las secciones 8, 9 y 10) y quien la implemente (todo el documento).
- **Pedido del dueño, textual:** "Fusiona la funcion del DVIR con la del Walkaround porque el walkaround es lo que produce un DVIR".
- **Base:** la rama `feature/app-redesign-web`, que sale de la cadena de PRs #3 a #8.
  - Las referencias `archivo:línea` son del momento de la propuesta, antes de que el rediseño web se juntara en un solo commit, y relativas a la raíz del repo. Pueden haberse movido.
  - El rediseño de la web siguió avanzando en esa rama después de la propuesta, así que las líneas del frontend (sobre todo `frontend/src/App.tsx` y `frontend/src/cockpit/nav.ts`) pueden moverse. Las del backend y el móvil no cambiaron en los commits del rediseño.
  - `core/<eld>.py` es el módulo del proveedor de ELD. No lo nombro porque el repo es público.
- **Estado:** aprobada por el dueño. Se implementa por fases, cada una en su PR: fase 1 (v2.26.0), fase 2 (v2.27.0) y fases 3 a 5 (v2.28.0).
- **Decisiones tomadas:**
  - Tarjeta del Dashboard: el dueño eligió la variante B, "Defects without a work order", con la barra por antigüedad en tres tramos: Today, 1–3 d y Over 3 d (ya está en v2.24.0). Reemplaza los tramos de D10.A.
  - El dueño no contestó D1, D8, D12 ni V1 a V5, y pidió seguir. Se siguió la recomendación, salvo en D12, y cada PR las deja como pregunta:
    - D1: la función se llama DVIR.
    - D8: un permiso nuevo, `dvir.inspect`, para admin, dispatcher, safety y mechanic.
    - D12: no se tocan los planes ni los precios, porque los decide el dueño. La fase 6 queda como seguimiento.
    - V1 a V5: los valores recomendados (9.2).
  - La foto diaria del Dashboard queda para un PR aparte y opcional, al final.

---

## Resumen para el dueño

**La regla.** El walkaround es la inspección y el DVIR es el reporte firmado que esa inspección produce. Cada walkaround enviado deja un DVIR con su firma, sus fotos y sus defectos. Un DVIR también puede llegar del ELD o de un archivo.

**Qué vas a ver con la fusión:**
- En el menú, Operations queda **DVIR · Defects · Cold Chain**. "Walkaround" pasa a ser el botón "New DVIR" y Driver Workflows, la pestaña "Form".
- La página DVIR tiene las pestañas DVIRs, Compliance, Daily reports y Form. Cada DVIR se abre y se imprime.
- La web y el móvil terminan en "DVIR submitted", y el chofer ve sus DVIR en "My DVIRs".
- La tarjeta "Defects without a work order" deja de separar DVIR y Walkaround, y muestra cuánto lleva esperando cada defecto.

**Lo urgente es un bug.** Los defectos que los choferes reportan en la app no llegan a Defects, al perfil, al cajón, a Fleet ni al Dashboard. Además, no hay forma de cerrarlos: en el móvil, el chofer ve una lista que nunca baja. La fase 1 los muestra y agrega un cierre a mano, también por unidad, para que al desplegar se puedan limpiar los que ya se repararon.

**El plan: la fusión son 5 fases (6 PRs), unas 4 a 5 semanas de una persona.**

| Fase | Qué entrega | Días |
|---|---|---|
| 1 | Los defectos de la app en todas las pantallas, con cierre | 3–5 |
| 2 | El registro DVIR: cada envío deja un DVIR firmado que no se puede alterar (dos PRs) | 5–9 |
| 3 | Web: una sola función DVIR | 5–7 |
| 4 | Móvil: pestaña DVIR, "DVIR submitted" y "My DVIRs" (en paralelo con la 3) | 2–4 |
| 5 | La tarjeta del Dashboard | 1–2 |

Lo demás queda en seis extensiones, de unas 7 a 11 semanas en total: la credencial del ELD por taller, los DVIR del ELD como registros, el circuito defecto → OT, el cumplimiento con todos los DVIR, los campos que le faltan al DVIR y los defectos del ELD con id. Cada una se aprueba aparte (8.3).

**Qué necesito de ti:**
- **D1 · Nombre** (antes de la fase 3): recomiendo "DVIR".
- **D8 · Quién firma desde la web** (antes de la fase 3): recomiendo un permiso nuevo para admin, dispatcher, safety y mechanic.
- **D10 · Barra de la tarjeta** (antes de la fase 5): recomiendo la antigüedad.
- **D12 · Plan Basic** (antes de anunciar la fusión): recomiendo que incluya el DVIR en la app, con una fase 6 de 2 a 4 días. Si no, hay que ajustar el texto del sitio.
- **V1 a V5:** cinco valores por defecto para confirmar, como la zona horaria Central (9.2).

**Riesgos que tienes que conocer:**
- Al desplegar la fase 1, "Open defects" puede subir de golpe con los defectos de la app que nadie cerró. Antes se cuentan por taller, y el despliegue va con un aviso en pantalla y el cierre por unidad.
- No hay backups automáticos de la base ni de las fotos. Hay que resolverlo antes de anunciar la fusión, porque el DVIR firmado vive en Rigsmith.
- Un taller sin ELD hoy ve defectos inventados por la demo del ELD. La fase 1 los marca como demo y no los suma a los reales. El arreglo de fondo es la extensión E1.

---

## 1. Concepto y nombres

### 1.1 Cuatro palabras, cuatro cosas

| Palabra | Qué es | Dónde vive |
|---|---|---|
| **Inspección (walkaround)** | El acto: el chofer recorre la unidad paso a paso, con fotos, llantas, odómetro y firma. | `walkaround`, `walkaround_step` y `walkaround_tire` (ya existen) |
| **DVIR** | El reporte firmado que deja la inspección: quién, qué unidad, cuándo, resultado y defectos. | `dvir` (nueva, fase 2a) |
| **Defecto** | Un problema reportado en un DVIR. Vive hasta que alguien lo cierra: reparado, no hacía falta o duplicado. | `defect` (ya existe, con columnas nuevas) y su historia en `defect_event` (nueva, fase 1) |
| **Reporte diario** | El resumen por empresa y día: NO DVIR, Unsafe, % SAFE y el Excel. Hoy sale de los imports; con la extensión E4 se arma con los DVIR. | `report_block` (ya existe) |

Qué implica:

- No hay walkaround sin DVIR al final. Una corrida que no se envía no es un DVIR: se cancela o se abandona. Hoy queda "in progress" para siempre.
- Un DVIR del ELD no tiene walkaround (no hay pasos ni fotos de Rigsmith), pero cuenta igual para el cumplimiento, como hoy.
- "Pre-trip" deja de tener dos significados:
  - en el reporte diario, la columna "Pre-trip" es la duración que registran los logs de HoS (D14 decide si la app puede llenarla);
  - en el DVIR, "Pre-trip" o "Post-trip" es el tipo de inspección (D4).

### 1.2 El menú

| | Operations |
|---|---|
| Hoy (`frontend/src/App.tsx:61-70`) | DVIR · Walkaround · Defects · Cold Chain · Driver Workflows |
| Propuesta | **DVIR** · Defects · Cold Chain |

- **Walkaround** se va: pasa a ser el botón "New DVIR".
- **Driver Workflows** pasa a ser la pestaña "Form" de DVIR, porque es el formulario del DVIR. Solo admin lo guarda, como hoy (`backend/app/main.py:219`).
- **Defects** sigue aparte.
  - Es la cola de trabajo del taller (mecánicos y OT), mientras que DVIR es cumplimiento (choferes y Safety).
  - El Dashboard ya enlaza a cada una por separado (`frontend/src/views/dashboard/CompliancePanel.tsx:65,71`).
- **Nombre:** recomiendo **DVIR**, pero lo decides tú (D1). Es la palabra que usan:
  - la industria;
  - el aviso oficial que ya reciben los choferes (`backend/app/core/notify.py:129-160`);
  - el sitio ("PM/DOT, DVIR and unit profiles").

### 1.3 Qué hay adentro (web)

- **New DVIR** (botón principal): el walkaround guiado de hoy (inicio, pasos, revisión y final). Termina en "DVIR submitted".
- **DVIRs** (pestaña por defecto): un renglón por DVIR, con filtros y un detalle que hoy no existe.
  - Con la fusión lista los DVIR de la app.
  - Los del ELD y los de archivos siguen por día en "Daily reports", y entran a esta lista con la extensión E2.
- **Compliance**: los paneles de hoy, con los números de siempre. La extensión E4 suma la app, el selector de mes, las unidades sin DVIR y el export del mes.
- **Daily reports**: la página DVIR de hoy, completa (el nombre nuevo es V1). Incluye:
  - los reportes por empresa y día;
  - "Create DVIR Report" (archivos) e "Import from ELD";
  - la vista previa, "Copy day", el Excel y el borrado.
- **Form**: el editor de Driver Workflows.

### 1.4 Textos que cambian

| Dónde | Hoy | Propuesta |
|---|---|---|
| Menú | DVIR · Walkaround · Driver Workflows | DVIR |
| Inicio de la inspección (web) | "Walkaround" · "Start walkaround" | "New DVIR" · "Start inspection" |
| Final (web y móvil) | "Pre-trip complete" | "DVIR submitted" |
| Listas | "Recent walkarounds" (8 filas que no se abren) y "Recent DVIRs" (días por empresa) | "DVIRs" (un renglón por DVIR, que se abre) y "Daily reports" (días por empresa, V1) |
| Pestaña del móvil | "Inspect" | "DVIR" |
| Título del móvil | "Pre-trip walkaround" | "New DVIR" ("Pre-trip DVIR" o "Post-trip DVIR" si se aprueba D4) |
| Botón del móvil | "Start inspection" | "Start DVIR" |
| Problemas reportados (móvil) | "Already reported: no need to report these again." | "Reported, waiting for the shop." (fase 1) |
| Subtítulo de Defects | "Defects reported in DVIRs (live from your ELD)" | "Defects reported in DVIRs, from the Rigsmith app and your ELD" |
| Error sin formulario | "No active workflow. Build one in Driver Workflows first." | "No active form. Set one up in DVIR → Form." (fase 3) |
| Guías | 'eld-day' y 'walkaround', por separado | "Do a DVIR" e "Import DVIRs from your ELD", las dos bajo DVIR |

La app y la web están en inglés. Si algún día se traducen, "DVIR submitted" es "DVIR enviado".

### 1.5 Lo que no cambia

- Los tipos de paso del walkaround (photo, check, tires, read, sign), el mapa de llantas, la validación paso a paso y la copia del formulario al arrancar.
  - La fase 2a hace dos ajustes: todo formulario termina en una firma obligatoria, y cada paso puede llevar una categoría que ubica su defecto en el diagrama.
  - Si apruebas D3, D4, D5 o D7, la extensión E5 sí cambia el formulario (camión y tráiler, tipo, declaración y revisión del DVIR anterior).
- Las rutas de la API que usa el móvil (`/api/me/walkarounds…`, `/api/walkarounds…`). Siguen funcionando, y su respuesta suma `dvir_id`.
- El reporte diario por empresa y su Excel (mismas columnas), el import del ELD y el de archivos.
- Los planes: DVIR está en todos; la app del chofer, en Fleet y Premium (ver D12).

### 1.6 Qué gana cada uno

**Con la fusión:**

- **Chofer:** hace una sola cosa, el DVIR en la app, y tiene su historial. Ve lo que reportó y si ya se cerró.
- **Mecánico:** cada defecto de la app le llega con las fotos del chofer, y lo puede cerrar con una nota.
- **Safety:** un DVIR firmado e imprimible, que no se puede alterar.
- **Jefe de taller:** una función en lugar de dos, y una tarjeta que dice qué defecto lleva más tiempo esperando.

**Con las extensiones:** la OT cierra y certifica sus defectos sola (E3), el cumplimiento cuenta la app (E4) y el chofer revisa el DVIR anterior (E5).

---

## 2. Modelo de datos

### 2.1 Hoy

```
ELD o CSV ──import (empresa, día)──► report_block ──cascada──► block_driver
                                         └─────────cascada──► defect (source 'dvir', block_id)
ELD en vivo o archivo de abiertos ──► /api/dvir/open-defects y /defect-stats   (no se guardan; sin id)
walkaround ──submit──► defect (source 'walkaround', block_id NULL, status 'open')
                       + walkaround_tire + lectura de odómetro + fotos
work_order ── source 'defect' + texto en el complaint      (sin enlace al defecto)
```

Lo que falla:

- **La corrida no deja un DVIR.** Solo deja defectos sueltos y un número, `defects_created` (`backend/app/core/walkarounds.py:284-331`).
- **Nada de lo que muestra defectos lee la tabla.** Las listas y los conteos de Defects, el perfil, el cajón, Fleet y el Dashboard salen del ELD (o su demo) y de un archivo exportado de defectos abiertos, nunca de `defect` (`backend/app/api/routes.py:398-477`). Defects solo usa la tabla para la evidencia fotográfica. Ese es el bug.
- **Nada lo cierra.** El defecto del walkaround nace 'open', y no hay ninguna ruta que lo cierre. Las únicas escrituras sobre defectos son borrar un bloque y subir fotos (`backend/app/api/routes.py:2450-2455,2607-2619`).
- **Cada re-reporte es una fila nueva.** Los abiertos del ELD se agrupan por unidad, tipo y texto, con un conteo (`core/<eld>.py:297-368`). Los de la app, no.
- **El texto no ubica la zona.**
  - El walkaround escribe "<etiqueta del paso> — <nota>", con raya larga (`backend/app/core/walkarounds.py:322`).
  - El perfil busca la categoría antes de " - " (`frontend/src/defectGroups.ts:10-13`), y las etiquetas del formulario por defecto no son categorías del diagrama (`frontend/src/truckZones.ts:54-101`).
  - Solo las llantas se ubican, porque su texto empieza con "Tires - ".
- **Cada origen habla distinto.**
  - Los estados son 'open', 'Open', 'Unsafe', 'Resolved' y 'Safe', según de dónde venga el defecto.
  - Defects filtra y cuenta con 'Unsafe', 'Resolved' y 'Safe' (`frontend/src/views/DefectsPage.tsx:35,355-368`).
- **Faltan enlaces.** El defecto no sabe de qué corrida ni de qué paso salió, ni qué OT lo repara. La OT solo guarda el texto (`frontend/src/components/UnitDrawer.tsx:72-83`).
- **El import pisa todo.** Importar un día borra y rehace el bloque entero con sus defectos (`backend/app/db.py:1323-1374`). Las fotos de esos defectos quedan huérfanas, porque `evidence_photo` no tiene FK (`backend/app/db.py:433-459`).
- **La demo del ELD se activa sola.**
  - Sin credencial, el módulo del ELD genera datos sintéticos, y `is_available()` siempre es verdadero (`core/<eld>.py:31-34,164-166`).
  - La credencial es global: el secret store ignora la org (`backend/app/core/secretstore.py:12-15`).

### 2.2 Propuesta

```
walkaround (inspección) ──submit──► dvir  source 'app'   walkaround_id           (fase 2a)
import del ELD ──────────────────► dvir  source 'eld'   external_id             (E2)
import de archivo ───────────────► dvir  source 'csv'   external_id             (E2)
                                     │
                                     ├──► defect (dvir_id) ──► defect_event      (historia: fase 1)
                                     │         │
                                     │         └── wo_id ──► work_order          (E3)
                                     │         ▲
                                     │         └── ELD en vivo, con clave estable (E6)
                                     │
unit_day + dvir ──reconstruye──► report_block (reporte diario y métricas)        (E4)
```

### 2.3 La tabla `dvir` (nueva, por tenant, fase 2a)

| Columna | Tipo | Para qué |
|---|---|---|
| `id` | int | |
| `source` | 'app' · 'eld' · 'csv' | Origen: 'app' desde la fase 2a; 'eld' y 'csv' desde E2 |
| `external_id` | texto, nulo | ELD: el id del DVIR allá. Archivo: hash de (Vehicle Name, Trailer, Author, Signed At). Desde E2 es único por (org, source, external_id). |
| `walkaround_id` | int, nulo, único | La inspección que lo produjo (solo 'app') |
| `company` | texto | Empresa de la unidad. Si la corrida no la trae, la empresa por defecto de la org. |
| `driver` | texto | Nombre del chofer (del roster desde las fases 3 y 4, con D8) |
| `driver_user_id` | int, nulo | El chofer de la app que firmó |
| `entered_by_user_id` | int, nulo | El usuario del taller que lo cargó por un chofer, desde la web o un teléfono del taller |
| `unit`, `unit_kind` | texto | Unidad principal: el camión, o el tráiler si va solo |
| `trailer` | texto, vacío | Tráiler de la misma inspección (D3, E5) |
| `inspection_type` | 'pre' · 'post' · '' | Tipo (D4). Queda vacío hasta D4, porque hoy la app no sabe si fue pre o post; vacío empareja con cualquiera. |
| `signed` | bool | La corrida tiene la foto de cada firma obligatoria. Las corridas viejas sin firma quedan en falso y no cuentan como DVIR en E4. |
| `result` | 'safe' · 'defects' | Lo que el chofer firmó. No cambia nunca, y con esto se calculan las métricas. |
| `status` | 'safe' · 'unsafe' · 'resolved' | Estado actual, con el mismo vocabulario del ELD. Pasa a 'resolved' cuando se cierran todos sus defectos. |
| `driver_declared` | 'safe' · 'not_safe' · '' | Declaración del chofer al firmar (D5, E5) |
| `defects_count` | int | |
| `signed_at` | fecha y hora UTC | Firma o envío |
| `fleet_day` | fecha | Día local de la flota, según `fleet_tz` de la org |
| `started_at` | fecha y hora, nulo | Inicio de la inspección (solo 'app'). Con `signed_at` da la duración real. |
| `odometer` | int, nulo | Lectura del paso 'read' |
| `prev_dvir_id`, `prev_reviewed` | nulo | El DVIR anterior que el chofer revisó (D7, E5) |
| `merged_into` | int, nulo | Si es el mismo DVIR que otro (app y ELD), apunta al principal (E2). Las métricas no lo cuentan dos veces. |
| `raw_status` | texto | El estado tal como llegó del ELD o del archivo (auditoría) |
| `withdrawn` | bool | El ELD dejó de traerlo en un reimport (E2). Nunca se borra. |
| `created_at` | fecha y hora | |

Índices: (org, fleet_day) y (org, unit, signed_at); el único de (org, source, external_id) llega con E2.

**¿Por qué una tabla nueva y no columnas en `walkaround`?**

- Los DVIR del ELD y de archivos no tienen corrida: no tienen pasos, ni fotos, ni estado "in progress".
- Con una tabla propia, la lista, el cumplimiento y el emparejamiento trabajan con un solo tipo de registro.
- `walkaround` sigue guardando el cómo: pasos, fotos y llantas.
- El costo es un join.

Conviene crear `dvir` con todas sus columnas en la fase 2a. Las que dependen de E2 y de D3, D4, D5 y D7 quedan vacías hasta su extensión, y así no hace falta otra migración.

### 2.4 Cambios en `defect`

| Columna nueva | Tipo | Para qué | Cuándo |
|---|---|---|---|
| `resolution` | '' · 'repaired' · 'not_needed' · 'duplicate' | Cómo se cerró (estado actual) | Fase 1 |
| `resolved_at` | fecha y hora, nulo | Cuándo se cerró (estado actual) | Fase 1 |
| `dvir_id` | int, nulo | El DVIR que lo reportó | Fase 2a |
| `walkaround_step_id` | int, nulo | El paso que lo produjo (solo app) | Fase 2a |
| `category` | texto | La categoría del paso, la que lo ubica en el diagrama | Fase 2a |
| `tire_pos` | texto | La posición de la llanta (solo defectos de llanta) | Fase 2a |
| `opened_at` | fecha y hora | Primer reporte: la firma del DVIR en la app, la fecha del bloque en los archivos | Fase 2a |
| `wo_id` | int, nulo (FK a `work_order`; se vacía si se borra la OT) | La OT que lo repara. Una OT puede reparar varios defectos. | E3 |
| `duplicate_of` | int, nulo | Si se fusionó con otro | E3 |
| `dedupe_key`, `reports` | texto, int | La clave estable y el conteo de los defectos del ELD | E6 |
| `out_of_service` | bool | Solo si apruebas D5 C. Las llantas bajo el mínimo DOT lo marcan solas. | E5 |

**La historia va aparte: `defect_event`** (nueva, fase 1, solo se agrega).

- Columnas: `defect_id`, `kind`, `resolution`, `note`, `user_id`, `mechanic`, `wo_id` y `at`.
- `kind` es 'closed' o 'reopened' desde la fase 1. Con E3 se suman 'linked', 'unlinked', 'repaired' y 'merged'.
- Cada cierre y cada reapertura deja un evento. Nada se sobrescribe sin rastro.
- La certificación de reparación es el evento 'repaired' (E3): quién completó la OT, el mecánico de la OT y cuándo.

**Los re-reportes se agrupan al leer.**

- Cada DVIR conserva sus propias filas de defecto, porque es un registro firmado.
- La cola del taller (Defects, el perfil, el cajón, Fleet, el Dashboard y el móvil) agrupa los abiertos de cada unidad:
  - las llantas, por posición, porque el texto cambia con la profundidad (el detalle empieza con "Tires - <posición>:");
  - el resto, por texto normalizado (minúsculas, espacios simples y sin puntuación final), la misma regla que ya usa `normKey` en la web (`frontend/src/defectGroups.ts:25-27`).
- Cada grupo muestra ×N y la fecha del primer reporte. Cerrar el grupo cierra todas sus filas, cada una con su evento.
- Un defecto que vuelve a fallar después de cerrado abre un grupo nuevo.

**Cómo quedan los estados:**

- **Defectos de la app:** 'open' o 'resolved', en minúscula, como ya los usan el walkaround y el portal del chofer. La API los traduce a lo que la web ya entiende: 'Open' en open-defects, y 'Unsafe' o 'Resolved' en defect-stats (fase 1).
- **Defectos de los reportes diarios importados:** conservan el estado del DVIR (Safe, Unsafe o Resolved) y siguen sin entrar a la cola, igual que hoy. Son el contenido de un reporte histórico.
- **Origen:** en `defect.source` no se renombra nada ('walkaround' y 'dvir', más 'eld' desde E6). La pantalla muestra "App", "ELD" o "File".

### 2.5 Qué nace al enviar un walkaround (fases 2a y 2b)

Todo va en la misma transacción que hoy (`backend/app/core/walkarounds.py:243-347`):

1. **Toma de la corrida.**
   - Un UPDATE condicional sobre `status` ('in_progress' → 'submitted') toma la corrida.
   - Si ya estaba enviada, el submit devuelve 200 con el mismo resumen y el mismo `dvir_id`, en lugar del error de hoy (`backend/app/core/walkarounds.py:250-251`).
   - Así, un reintento tras un corte de red no se ve como un fallo, y dos envíos a la vez no dan un 500.
2. **Validación** paso a paso, igual que hoy, más la firma: sin la foto de cada firma obligatoria, no se envía.
3. **Pasos y llantas**, igual que hoy.
4. **Un `dvir`**, con estos datos:
   - `source='app'` y `walkaround_id`;
   - chofer, empresa y unidad;
   - `started_at`, `signed_at` (en UTC) y `fleet_day` (con la zona de la flota);
   - `odometer`, `defects_count` y `signed`;
   - `result`: 'defects' si hay al menos uno, si no 'safe';
   - `status`: 'unsafe' o 'safe'.
5. **Defectos:** uno por paso con defecto y uno por llanta 'bad', como hoy, ahora con `dvir_id`, `walkaround_step_id`, `category`, `tire_pos` y `opened_at`.
   - El detalle pasa a ser "<categoría> - <etiqueta>: <nota>", para que el perfil lo ubique en el diagrama. Las llantas ya usan "Tires - ".
   - Las fotos del paso pasan al defecto, como hoy.
6. **Bloqueo (fase 2b):** las fotos de la corrida, incluidas la firma y las de pasos OK, quedan marcadas como parte de un DVIR firmado (2.8).
7. **Después del commit**, con el mismo criterio que hoy usa el odómetro (si algo falla, la corrida no se deshace):
   - se registra la lectura de odómetro, como hoy;
   - con E2, se intenta emparejar con un DVIR del ELD;
   - con E4, se reconstruye el reporte del día.

**La firma siempre está.**

- Hoy el editor acepta un formulario sin paso de firma o con la firma opcional (`backend/app/core/workflows.py:63-81`), y el submit solo valida la firma si es obligatoria (`backend/app/core/walkarounds.py:221-223`).
- Desde la fase 2a:
  - `start()` agrega un paso 'sign' obligatorio al final de la copia si el formulario no tiene ninguno;
  - el editor no deja guardar un formulario sin al menos un paso de firma obligatorio;
  - las corridas que estaban abiertas al desplegar y no tienen firma se envían como hoy, con `signed=false`.

**Corridas canceladas y abandonadas (fase 2b):**

- "Cancel" pasa a cancelar de verdad, con `POST /api/walkarounds/{id}/cancel` y su par en `/api/me`.
- Una corrida "in progress" con más de 24 h (V3) pasa a 'abandoned'.
  - No hay un job: se marca al listar corridas o al arrancar otra, dentro de la org de la petición. El único loop de fondo de hoy corre solo para la org por defecto (`backend/app/core/alerts.py:435-453`).
  - La migración marca de una vez las que ya están viejas.
- No son DVIR y no cuentan para nada.

**El formulario por defecto existe desde el día uno (fase 1).**

- Hoy solo se siembra cuando alguien abre Driver Workflows (`backend/app/api/routes.py:2691-2696`).
- Hasta entonces, un chofer que arranca desde la app recibe "No active workflow. Build one in Driver Workflows first." (`backend/app/core/walkarounds.py:114-117`).
- La fase 1 lo siembra también en `active_workflow()` (`backend/app/core/workflows.py:187-192`), y la fase 3 cambia el texto para que apunte a DVIR → Form.

### 2.6 DVIR del ELD y DVIR de Rigsmith (extensión E2)

Esto no es parte de la fusión: va en la extensión E2, que necesita antes la E1 (la credencial del ELD por taller).

| Situación | De dónde salen los DVIR | Qué hace Rigsmith |
|---|---|---|
| Taller sin ELD | Solo de Rigsmith (app o web) | Nada especial |
| Taller con ELD; los choferes hacen el DVIR en el ELD | Del import del ELD | Guarda cada DVIR del ELD como un `dvir` ('eld'), además del reporte diario |
| Taller con ELD y con la app de Rigsmith | De los dos, al menos durante la transición | Los empareja: un mismo DVIR hecho en los dos lados cuenta una vez |

**Antes de E2:**

- **La credencial por taller (E1).** Hoy la credencial es global y la demo se activa sola. Si E2 guardara DVIR del ELD así:
  - un taller sin ELD guardaría DVIR sintéticos como si fueran reales;
  - en un servidor con varios talleres, cada uno guardaría los DVIR de otro.
- **Un `save_block` que no borra defectos** (regla 1).
- **Los defectos del tráiler.**
  - Al normalizar un DVIR, el módulo del ELD solo lee los defectos del vehículo, y llena "Trailer Defect Details" solo si el DVIR no tiene vehículo (`core/<eld>.py:723-753`).
  - En un DVIR de camión y tráiler, los defectos del tráiler quedan a nombre del camión o se pierden.
  - Hay que verificarlo con una respuesta cruda del ELD y, si vienen aparte, atribuirlos al tráiler.

**Reglas:**

1. **Reimportar no duplica ni borra.**
   - El import guarda o actualiza cada DVIR por (`source`, `external_id`). Para el ELD hay que guardar su id, que hoy se descarta al normalizar la fila (`core/<eld>.py:735-753`).
   - Un DVIR que deja de venir se marca `withdrawn`, solo si cae dentro de la ventana que se pidió. Nunca se borra.
   - `save_block` pasa a actualizar en su lugar los defectos del bloque, con la clave empresa + día + unidad + tipo + texto normalizado. Los ids se conservan, y con ellos las fotos. Hasta entonces rige la guarda de la fase 1 (409).
2. **Un import nunca toca un DVIR de la app.**
   - El import solo reemplaza lo externo, y el reporte del día se reconstruye con todo (2.9).
   - Archivo y ELD son un solo origen externo por empresa y día: el import nuevo marca `withdrawn` lo que haya llegado antes por cualquiera de los dos. Así, un día importado por archivo y por ELD no cuenta doble.
3. **Emparejamiento app ↔ ELD.** Dos DVIR son el mismo si coinciden en tres cosas:
   - la unidad: el camión o el tráiler del DVIR del ELD;
   - el día de flota;
   - la firma, con menos de 2 h de diferencia (configurable por org).

   Lo demás no bloquea:
   - el chofer solo desempata, porque los nombres del ELD y del roster de la app no siempre coinciden (`backend/app/core/contacts.py:19-26`), y en la web hoy se escriben a mano;
   - el tipo del ELD se normaliza a 'pre' o 'post', y el de la app queda vacío hasta D4, así que empareja con cualquiera;
   - varias corridas de la app (camión y tráiler) se pueden unir a un mismo DVIR del ELD, hasta que D3 permita las dos unidades en una inspección.

   Qué pasa si coinciden:
   - uno queda como principal y el otro con `merged_into`; cuál es el principal lo decide D2;
   - las métricas cuentan solo los principales;
   - la lista muestra un renglón con origen "App + ELD", y el detalle muestra los dos;
   - el emparejamiento corre en los dos sentidos (al importar y al enviar), así que no importa cuál llega primero.
4. **Defectos repetidos entre orígenes.**
   - El texto libre no se puede emparejar con seguridad, así que nada se fusiona solo.
   - Se marca "possible duplicate" cuando dos defectos abiertos son de la misma unidad, tienen la misma categoría o la misma posición de llanta (campos de la fase 2a) y se reportaron a menos de 24 h.
   - "Merge" llega con E3 y cierra uno con `resolution='duplicate'`.
5. **Día de flota.**
   - `fleet_tz` es un setting por org desde la fase 2a. Por defecto es la hora Central (V2), la que hoy está fija en `core/<eld>.py:653-667`.
   - `signed_at` se guarda en UTC y `fleet_day` se calcula con `fleet_tz`. Así, un DVIR de las 11 p. m. cae en el mismo día en los dos orígenes.
   - Con E2, la ventana del import del ELD también usa el `fleet_tz` de la org, y las horas locales sin zona de los archivos se pasan a UTC con esa zona.
6. **Guarda multi-tenant.**
   - El upsert de un `dvir` 'eld' se niega si el módulo está en demo o si la org no es dueña de la credencial.
   - En esos casos, "Import from ELD" se oculta o queda como vista previa que no guarda.
   - Test: una org sin credencial importa y no se crea ningún `dvir`.
7. **Principal mientras no decides D2.**
   - Lo marca un setting explícito por org: el ELD es el principal si la org tiene credencial propia e importa DVIR del ELD; si no, la app.
   - `report_block` suma una columna `source` ('eld', 'csv' o 'unknown' para lo viejo), porque hoy no guarda de dónde vino.

### 2.7 Un solo circuito de defectos

**En la fusión (fase 1): cierre a mano.**

| Estado en pantalla | Cómo se guarda | Cuándo |
|---|---|---|
| **Open** | `status='open'` | Nace al enviar un walkaround (desde la fase 2a, en su DVIR) |
| **Repaired** · **No repair needed** · **Duplicate** | `status='resolved'` y `resolution`, más un evento 'closed' con nota | Alguien con `maint.edit` lo cierra a mano |

- **Cerrar:** `POST /api/defects/close {ids, resolution, note}`.
  - Sirve para un grupo de re-reportes o para todos los abiertos de una unidad ("Close all for this unit").
  - La nota es obligatoria. En "Repaired" se pide el número de OT o lo que se hizo, porque hasta E3 no hay enlace.
- **Reabrir:** `POST /api/defects/reopen {ids, note}`, para deshacer un cierre por error.
- **Permisos:** las rutas bajo `/api/defects` ya exigen `maint.edit` (`backend/app/main.py:203-204`), que tienen admin, dispatcher, safety y mechanic.
- **DVIR resuelto:** desde la fase 2a, al cerrar el último defecto abierto de un DVIR, su `status` pasa a 'resolved'.

**Con la extensión E3: el defecto viaja con la OT.**

| Estado en pantalla | Cómo se guarda | Cuándo |
|---|---|---|
| **Open** | `status='open'`, `wo_id` vacío | Nace de un DVIR |
| **In repair · WO #123** | `status='open'`, `wo_id` con una OT viva | Alguien crea la OT desde el defecto o lo suma a una OT existente |
| **Repaired** | `status='resolved'`, `resolution='repaired'` y un evento 'repaired' | La OT enlazada llega a completed |
| **No repair needed** · **Duplicate** | `status='resolved'` y un evento 'closed' | Cierre a mano, como en la fase 1 |

- **Enlazar:**
  - `POST /api/workorders` acepta `defect_ids`. El cajón de la unidad, Defects, el detalle del DVIR y la tarjeta del Dashboard mandan los ids.
  - `POST /api/defects/{id}/link {wo_id}` suma un defecto a una OT existente, y `/unlink` lo quita.
  - El complaint se sigue llenando con el texto, que le sirve al mecánico, pero el enlace ya no depende de él.
- **OT completada → defectos reparados.**
  - Se cierran en la misma sesión que cambia el estado de la OT, antes del commit. Hoy los hooks de `update_wo` corren después del commit (`backend/app/core/workorders.py:308-345`): si uno fallara, la OT quedaría completada y sus defectos, abiertos.
  - La ruta le pasa a `update_wo` el usuario que hace el cambio, que hoy no recibe (`backend/app/core/workorders.py:225`).
  - El evento 'repaired' guarda quién completó la OT, el mecánico de la OT y cuándo. Esa es la certificación de reparación (D6).
- **OT que vuelve atrás de completed** (está permitido: `backend/app/core/workorders.py:13`):
  - sus defectos vuelven a 'open', con un evento 'reopened';
  - si se vuelve a completar, se agrega otro 'repaired', y la certificación anterior queda en la historia.
- **OT borrada:** `wo_id` queda vacío y el defecto vuelve a Open, con su evento.
- **Merge:** cierra uno con `resolution='duplicate'` y `duplicate_of`.

**Defectos del ELD.**

- Hasta E6 llegan en vivo y sin id: no se cierran en Rigsmith, y "+ WO" funciona como hoy, sin enlace.
- Desde E6 se sincronizan a `defect` con `source='eld'`:
  - la clave es la que el código ya usa para deduplicar: unidad, tipo y comentario (en `_org_open`, `core/<eld>.py:297-368`);
  - `opened_at` es el primer reporte, y `reports`, las veces que se reportó;
  - si el ELD lo marca resuelto, se resuelve con un evento 'closed' del ELD;
  - si Rigsmith lo resolvió antes, gana Rigsmith, y el defecto solo se reabre si llega un reporte posterior al cierre;
  - escribirle el cierre al ELD es D11.

**Lo que ve el chofer.**

- **Fase 1:**
  - "Reported problems" agrupa los defectos abiertos de su unidad.
  - El texto pasa a "Reported, waiting for the shop." y se quita "Already reported: no need to report these again." (`mobile/src/components/DriverHome.tsx:118`), que desalienta reportar un defecto que se reparó y volvió a fallar.
  - Los defectos desaparecen cuando alguien los cierra.
- **E3:** los que tienen OT muestran "At the shop · WO #123".
- **E6:** también ve los del ELD.

### 2.8 El DVIR firmado no se toca (fase 2b)

Hoy el registro se puede alterar (`backend/app/api/routes.py:2646-2650,2784-2818`; `backend/app/main.py:203-210`):

- por la web se suben fotos a una corrida ya enviada;
- con `maint.edit` se puede borrar cualquier foto, también la firma;
- la web acepta cualquier nombre de chofer;
- cualquier usuario puede enviar la corrida abierta de otro;
- el formulario puede no tener firma (2.5).

Propuesta:

- La ruta web de fotos de un paso exige que la corrida esté abierta, como ya lo hace la del móvil (`backend/app/core/driver_portal.py:257-266`).
- La corrida web guarda `user_id`, y solo ese usuario puede enviarla, cancelarla o subirle fotos.
- `evidence_photo.locked`:
  - al enviar, se marcan las fotos de la corrida;
  - borrar una foto marcada devuelve 409 ("part of a signed DVIR");
  - las fotos que el taller suba después (antes y después de la OT) se pueden borrar como hoy.
- **"Redact", solo para admin:**
  - sirve para una foto subida por error (una cara, un documento personal);
  - borra el archivo y deja una lápida con quién, cuándo y por qué;
  - el DVIR muestra "Photo removed by <admin> on <fecha>: <motivo>".
- El chofer se elige del roster. Si quien firma no es el chofer, se guarda "Entered by" (D8, fases 3 y 4).

### 2.9 El reporte diario pasa a ser derivado (extensión E4)

- **Hoy:** el bloque de una empresa y un día solo nace de un import, y guarda métricas fijas.
- **Propuesta (E4):** `report_block` se reconstruye con:
  - todos los `dvir` principales y firmados de ese día y esa empresa, de cualquier origen;
  - `unit_day`, las unidades esperadas: millas por unidad del ELD o del archivo o, sin ELD, las unidades asignadas (D9);
  - la duración de pre-trip de HoS, si hay (D14).
- **Cómo:** `rebuild_day(company, day)` reusa `engine.build_report` y `engine.block_metrics` (`backend/app/core/engine.py:217-381`).
  - No usa `extract_defects`, porque los defectos ya existen.
  - Actualiza el bloque en su lugar, con el mismo id.
- **Cuándo corre:** al importar, después de enviar un DVIR de la app y en un job nocturno.
  - El job recorre todas las orgs y fija el tenant de cada una con `set_current_org`. Sin tenant en el contexto, las consultas no se filtran y las filas nuevas quedan sin org (`backend/app/db.py:920-946`). Lleva un test con dos orgs.
  - Solo cierra los días que ya terminaron según el `fleet_tz` de cada org, para no marcar NO DVIR antes de tiempo ni adelantar avisos.
- **Fechas:** el arreglo de `parse_signed_at` para las fechas ISO del ELD se adelanta a la fase 1.
- **Bloques viejos:** quedan como están. Son el historial y no se reconstruyen.

### 2.10 Contexto: qué pide un DVIR en EE. UU.

**Esto es contexto de producto, no asesoría legal.** Valídalo con quien lleve Safety y cumplimiento en cada cliente.

Lo que sigue es cómo entendemos la regla federal de EE. UU. (49 CFR 396.11 y 396.13):

| Lo que pide la regla | Hoy en Rigsmith | En esta propuesta |
|---|---|---|
| Un reporte escrito del chofer al terminar el día, por cada vehículo, con los defectos que afecten la operación segura | Solo "Pre-trip" y una unidad por corrida | El registro `dvir` (fase 2a); pre y post (D4) y camión y tráiler (D3) en E5 |
| Cubrir ciertas partes: frenos y conexiones de frenos del tráiler, freno de estacionamiento, dirección, luces y reflectores, llantas, bocina, limpiaparabrisas, espejos, acople, ruedas y rines, y equipo de emergencia | El formulario por defecto cubre luces, llantas y acople (`backend/app/core/workflows.py:38-44`) | Una plantilla por defecto que las incluya (E5; la valida Safety) |
| La firma del chofer | El paso 'sign' (una foto), que hoy se puede quitar del formulario o borrar | Firma obligatoria (fase 2a) y bloqueada (fase 2b) |
| Que el transportista repare antes de volver a operar, o certifique que no hacía falta | No existe | Cierre a mano con nota (fase 1); certificación al completar la OT (E3, D6) |
| Que el siguiente chofer revise el último DVIR y firme si tenía defectos | No existe | "Last DVIR" al iniciar (E5, D7) |
| Conservar el DVIR, la certificación y la firma de revisión (la regla habla de tres meses) | No hay política de borrado, pero tampoco backups automáticos | Los DVIR no se borran (fases 2a y 2b), y hay que tener backups antes de anunciar la fusión (R5) |

Un dato más: desde 2014, en transporte de carga ya no hace falta entregar un DVIR cuando no hay defectos. Aun así, muchas flotas lo exigen por política, y el aviso oficial que mandan los talleres lo pide en cada turno (`backend/app/core/notify.py:129-160`).

---

## 3. Cumplimiento (extensión E4)

Nada de esta sección es parte de la fusión. Hasta E4, Compliance muestra los números de siempre.

### 3.1 Definiciones

| Métrica | Definición propuesta | Hoy |
|---|---|---|
| **Unidad-día esperada** | Con ELD o archivo de actividad: un camión con 30 mi o más ese día (el umbral de hoy). Sin ELD: según D9. Se guarda en `unit_day` para que no cambie después. | Solo existe con actividad del ELD o del CSV (`backend/app/core/engine.py:298-312`) |
| **Unidad-día cubierta** | Al menos un DVIR principal y firmado de esa unidad ese día de flota, de cualquier origen | Solo cuentan los DVIR del import |
| **Sin DVIR (NO DVIR)** | Esperada y no cubierta. Sin ELD se muestra como "Assigned, no DVIR", para no confundirla con "Drove, no DVIR". | Igual, pero solo con ELD |
| **DVIR con defectos (Unsafe)** | DVIR principales con `result='defects'` | Las filas Unsafe del import |
| **% SAFE** | DVIR principales con `result='safe'` sobre el total del periodo (D13) | Promedio simple de los % diarios |
| **Cobertura** (nueva) | Unidades-día cubiertas sobre unidades-día esperadas | No existe |
| **Incidentes** (tendencia) | Sin DVIR más DVIR con defectos, por día | Igual, pero solo con bloques |

### 3.2 Cómo cuenta un walkaround

- **Un walkaround enviado y firmado es un DVIR ('app')** del día de flota en que se firmó. Los que tienen `signed=false` no cuentan.
  - Cuenta para su unidad, y también para su tráiler si se aprueba D3.
  - Cuenta para su chofer. Si lo cargó el taller en su nombre, lo decide D15.
  - Cuenta para el % SAFE según su `result`.
- **Si es el mismo DVIR que uno del ELD** (2.6), cuenta una sola vez.
- **Las corridas canceladas o abandonadas** no cuentan.
- **Tipo de inspección:**
  - hasta D4, el tipo de los DVIR de la app queda vacío;
  - la cobertura cuenta cualquier tipo;
  - si D4 suma post-trip, Compliance muestra "Pre-trip" y "Post-trip" por separado.

### 3.3 Qué periodo se muestra

- **Hoy:** el top de choferes sin DVIR, el % SAFE y la tendencia usan el mes del bloque más reciente, no el mes en curso (`backend/app/db.py:1420-1534`). Si en diciembre no se importa nada, en diciembre se ve noviembre.
- **Propuesta:** según D13. Recomiendo el mes en curso con selector en Compliance, y los últimos 30 días en el Dashboard.

### 3.4 Choferes y unidades

- **Top de choferes sin DVIR:** igual que hoy, pero con todos los DVIR.
  - Cada NO DVIR se atribuye al chofer asignado a la unidad en el roster de la app (`tms_driver`).
  - `roster.csv` queda solo como respaldo mientras se migra.
  - Hoy son dos rosters distintos (`backend/app/config.py:10`; `backend/app/core/driver_portal.py:52-70`).
- **Unidades sin DVIR** (lista nueva): días sin DVIR por unidad en el mes.
- **Historial del chofer** (DriverModal y DriverDrawer): días con y sin DVIR según el modelo nuevo, más sus defectos de todos los orígenes.
- **Dashboard:** "Drivers missing DVIRs" pasa a mostrar el total real. Hoy muestra el largo de un top 10, así que nunca pasa de 10 (`frontend/src/views/dashboard/CompliancePanel.tsx:67-72`).

### 3.5 Reporte mensual

Un botón "Export month" en Compliance arma un Excel con tres hojas:

1. Por empresa y día: cobertura, sin DVIR, con defectos y % SAFE.
2. La lista de DVIR del mes.
3. Los defectos abiertos y cerrados en el mes, con su OT y su certificación.

Reusa `backend/app/core/excel.py`. Los Excel diarios siguen en "Daily reports".

### 3.6 Lo que también usa estas métricas

- **Auto-archivo por inactividad.**
  - Hoy usa solo el último DVIR del ELD, así que una unidad que solo hace walkarounds se puede archivar sola (`backend/app/api/routes.py:2037-2045`).
  - La fase 1 ya considera la fecha del último walkaround. E4 usa el último DVIR de cualquier origen.
- **Onboarding.**
  - El paso "Import your first DVIR day" pasa a ser "Do your first DVIR (app or ELD)".
  - Se cumple con cualquier `dvir` o bloque (`backend/app/core/setup_status.py:35,50-51`).
- **Avisos NO DVIR: según D16.**
  - Hoy leen la planilla de reportes en línea, o su copia offline, y no la base (`backend/app/core/datasource.py:34-44`).
  - Si pasan a leer la base, un chofer que hizo el walkaround pero no el DVIR en el ELD deja de recibir el aviso, aunque el texto oficial le pide hacerlo en el ELD. Por eso no lo doy por hecho.
- **Columna Pre-trip del Excel: según D14.**
  - El motor ya recibe una duración por chofer (`backend/app/core/engine.py:202-207`).
  - Pero la duración de la app es otra medida: cuánto tardó el formulario, no el tiempo on duty registrado. Con el umbral de 15 min (`backend/app/core/engine.py:42-56`), muchas saldrían cortas, en rojo y con aviso SHORT.
- **Historial viejo.** Los meses importados antes de E4 se ven con sus números de siempre.

---

## 4. Web

### 4.1 La página DVIR (fase 3)

```
DVIR                                                              [ New DVIR ]
Inspections your drivers sign in the Rigsmith app.
 DVIRs | Compliance | Daily reports | Form

 Last 7 days v  Unit v  Driver v  Result v                          Search...
 +-------------+----------------+----------+------------+---------------+
 | Signed      | Unit           | Driver   | Result     | Defects       |
 +-------------+----------------+----------+------------+---------------+
 | Today 7:42  | 101            | Driver A | 2 defects  | 1 open        |
 | Today 6:15  | 102            | Driver B | Safe       |               |
 | Yest. 18:03 | T-203          | Driver C | 1 defect   | Closed        |
 +-------------+----------------+----------+------------+---------------+
```

- **DVIRs** lee `GET /api/dvirs` (fase 2a).
  - Filtros: fecha, unidad, chofer y resultado. Va paginada, y un clic abre el detalle.
  - Con la fusión lista los DVIR de la app. Si la org importa del ELD, una línea arriba dice "DVIRs from your ELD are listed by day in Daily reports", hasta E2.
  - E2 suma la columna Source (App, ELD, File o App + ELD) y E3, la columna Work y el filtro "Without WO".
- **Compliance** son los paneles de hoy (`frontend/src/views/DvirPage.tsx:225-268`): "Top missing", la dona de % SAFE y la tendencia.
  - Muestran los números de siempre.
  - Si la org no tiene reportes diarios, el estado vacío explica que el cumplimiento sale de ellos y que los DVIR de la app están en la pestaña DVIRs.
  - E4 suma la app, el selector de mes, "Units without DVIR" y "Export month".
- **Daily reports** es la página DVIR de hoy, completa: `RecentBlocks`, `CreateReportModal`, `EldPreviewModal`, `PreviewTable` y "Copy day".
  - Una nota en pantalla explica, durante un tiempo, que "Recent DVIRs" pasó a llamarse "Daily reports" (V1).
  - Los textos de `EldPreviewModal`, incluido el tooltip del botón de importar, pasan al inglés: hoy están en español rioplatense (`frontend/src/components/EldPreviewModal.tsx:46-197`) (V4).
- **Form** es `WorkflowsPage`, con el selector de categoría por paso y la regla de la firma de la fase 2a. Quien no es admin la ve, pero no puede guardar.

### 4.2 New DVIR (fase 3)

- **Flujo:** es el de `frontend/src/views/WalkaroundPage.tsx`, sin cambios en los pasos. Corre a pantalla completa dentro de DVIR.
- **Inicio:**
  - La unidad y el chofer se eligen de listas (D8).
  - Siempre hay formulario, porque la fase 1 lo siembra. Si alguien lo desactiva, el error apunta a DVIR → Form.
- **Revisión:** "N defects will be reported to the shop", el mismo texto que el móvil.
- **Final:** "DVIR submitted · #1042", con tres botones:
  - "View DVIR", que abre el detalle;
  - "View defects", que abre Defects filtrado por la unidad;
  - "New DVIR".
- **Reintento:** si el envío vuelve con la corrida ya enviada, la página muestra el final igual (el submit es idempotente desde la fase 2a).
- **Caché:** al enviar se invalidan `open-defects`, `defect-stats`, `db-defects`, `unit-open-defects`, `unit-tires`, `fleet` y `dvirs`. La fase 1 ya corrige la clave que hoy no usa nadie, `dvir-defects` (`frontend/src/views/WalkaroundPage.tsx:371`).

### 4.3 Detalle del DVIR (cajón ancho, fase 3)

```
DVIR #1042 · Truck 101                                                 [ Print ]
Signed by Driver A · Dec 11, 7:42 AM · 14 min · Odometer 412,880 · App
Result: 2 defects

Steps
 ✓ Lights & reflectors        1 photo
 ✗ Coupling & air lines       "glad hand seal leaking" · 2 photos     Defect #881 · Open  [Close...]
 ~ Tires & wheels             diagram · 1 bad · 2 fair                Defect #882 · Repaired (note: WO #212)
 ✓ Odometer                   412,880 mi
   Signature                  (image)

Defects
 #881 Air Lines - Coupling & air lines: glad hand seal leaking   Open · [Close...]
 #882 Tires - 2LO: bad, 3/32" (below DOT minimum)                Repaired · Dec 12 · by Mechanic B
```

- **Datos:** lee `GET /api/dvirs/{id}`.
- **Qué muestra:**
  - el encabezado;
  - los pasos con sus fotos, incluidas las de pasos OK y la firma, que hoy no se ven en ningún lado;
  - las llantas de esa corrida sobre el diagrama;
  - los defectos con su estado y su historia (quién cerró, cuándo y con qué nota);
  - las fotos quitadas con "Redact", con su lápida.
- **"Print"** usa `@media print`. Es la hoja que el taller muestra en una auditoría.
- **Más adelante:** E2 suma el detalle de los DVIR del ELD (encabezado, estado, texto de los defectos y el DVIR de la app emparejado); E3, la OT de cada defecto con "+ WO" y "Add to WO #…"; y E5, el tipo, el tráiler y "Last DVIR reviewed".

### 4.4 Defects

**Fase 1:**

- **Datos:** la tabla y los KPIs suman los defectos de la app, agrupados (2.4).
- **Cada grupo de la app muestra:**
  - un chip "App";
  - la antigüedad, desde el primer reporte;
  - "×N" si se reportó varias veces;
  - "Close…", con resolución y nota, y "Close all for this unit".
- **Estados:** el KPI Unsafe, el % resuelto y el filtro por estado cuentan los de la app.
- **Demo:** con demo implícita, las filas sintéticas del ELD llevan un chip "Demo" y no entran en los KPIs.
- **Aviso:** "N defects reported in the Rigsmith app now show here. Close the ones already repaired." Se ve hasta que alguien lo cierra (V5).
- **Evidencia:** funciona para todos los defectos con id. El texto que pide generar un reporte DVIR antes de subir fotos (`frontend/src/views/DefectsPage.tsx:231-233`) pasa a explicar que las fotos cuelgan de los defectos de la app y de los reportes importados.
- **Sin cambios:** el nombre "Defects" y su lugar en el menú.

**E3:** la columna "Work" ("WO #123 · In progress", "+ WO", "Add to WO #…" o "Close…"), el filtro "Without WO" (la tarjeta del Dashboard lleva ahí) y "Merge".

### 4.5 Perfil de unidad, cajón y Fleet

- **Perfil:**
  - "Open defects" y las zonas rojas del mapa cuentan los defectos de la app (fase 1).
    - En la fase 1 se ubican las llantas y los pasos del formulario por defecto; los pasos de formularios propios, desde la fase 2a, con su categoría.
  - "Last DVIR" muestra el más nuevo entre el último DVIR de la app y el último del ELD que ya conoce Fleet, con enlace al detalle (fase 3).
  - Hay una sección nueva, "DVIR history", con los últimos 10 DVIR de la unidad (fase 3; los del ELD, desde E2).
  - "Tires checked" queda igual.
- **Cajón (`UnitDrawer`):**
  - lista todos los defectos abiertos, también los de la app (fase 1);
  - "→ WO" funciona como hoy, sin enlace; con E3 manda `defect_ids` y cada defecto con OT muestra su chip.
- **Fleet:** "With open defects" y "N open" cuentan los grupos de la app, y "Last DVIR" considera el último walkaround (fase 1).

### 4.6 OT (extensión E3)

- **Origen.** La sección "Origin" del cajón de la OT (`frontend/src/views/workorders/WoOrigin.tsx:31-39`) pasa a mostrar los defectos enlazados:
  - el detalle del defecto;
  - "Reported by Driver A in DVIR #1042 (Dec 11)", con enlace al DVIR;
  - las fotos del chofer, que son la evidencia que el mecánico necesita.
- **Al completar:**
  - antes, un aviso: "Completing closes 2 defects as repaired";
  - después, "Certified repaired by <mecánico> · <fecha>".
- **Desde Defects o el DVIR:** "Add to WO #…" suma un defecto a la OT viva de esa unidad.
- **Sin cambios:**
  - el badge "from defect" y `source='defect'` (`frontend/src/cockpit/wo.ts:24-30`);
  - las garantías, que enlazan OT y no defectos;
  - la facturación.

### 4.7 Permisos en pantalla

Hoy DvirPage, WalkaroundPage y WorkflowsPage no usan `usePerms`, así que muestran botones que después devuelven 403.

- **Fase 1:** "Close…", "Close all for this unit" y "Reopen", solo con `maint.edit`.
- **Fase 3:**
  - "Import from ELD" y la papelera de un reporte diario, solo con `fleet.edit`;
  - "Save" en Form, solo admin;
  - "New DVIR", según D8. Con B, solo con el scope nuevo `dvir.inspect`.
- **El scope nuevo no puede dejar a nadie afuera.**
  - Cuando una org personalizó sus roles, su matriz de `role_scope` manda, y un rol sin la fila del scope se queda sin él (`backend/app/core/permissions.py:78-100`).
  - Por eso la migración de la fase 3 inserta `dvir.inspect` en cada org personalizada, para los roles que hoy tienen `maint.edit` o `fleet.edit`. Lleva un test con una org personalizada y una nota en el changelog.
- **E3:** "+ WO", "Add to WO" y "Merge", solo con `maint.edit`.

---

## 5. Móvil

### 5.1 Pestañas (fase 4)

- Las pestañas quedan "My unit" · **"DVIR"** · "Account" (`mobile/src/components/app-tabs.tsx:15-18`, `app-tabs.web.tsx:35-41`).
- Solo cambia la etiqueta. La ruta interna sigue siendo `/inspect`, porque cambiarla rompería los enlaces (`rigsmith://inspect`) y las versiones viejas.

### 5.2 El flujo del chofer termina en "DVIR submitted" (fase 4)

```
 [DVIR]                          [Review & sign]                  [Done]
 New DVIR                        ✓ Lights & reflectors            ✓ DVIR submitted
 Truck 101                       ✗ Coupling: seal leaking         #1042 · Truck 101
 Driver: Driver A                ~ Tires: 1 bad                   2 defects sent to the shop
 [ Start inspection ]            2 defects will be sent           7:42 AM · odometer logged
                                 [ Sign & submit DVIR ]           [ View my DVIR ]
                                                                  [ Back to my unit ]
```

**Fase 4** (con D1, y D8 para el personal del taller):

- los títulos "New DVIR" y "Review & sign";
- el final "DVIR submitted", con el número, la unidad, la hora, los defectos y el odómetro;
- el botón "View my DVIR";
- si el envío vuelve con la corrida ya enviada (un reintento tras un corte de red), la app muestra el final igual, no un error.

**E5** (con D3, D4, D5 y D7):

- camión y tráiler en un mismo DVIR;
- el selector de pre o post;
- "Safe to drive?" al firmar;
- la tarjeta "Last DVIR" al iniciar, con "Reviewed";
- **"Still there":** en cada paso, si la unidad ya tiene un defecto abierto con esa categoría, se muestra para que el chofer lo vuelva a reportar sin crear otro. En las llantas la clave es la posición, así que esto puede ser automático. Usa los campos `category` y `tire_pos` de la fase 2a.

### 5.3 My unit

- **Fase 1:**
  - "Back to my unit" recarga la vista. Hoy solo navega, y la unidad queda con datos viejos (`mobile/src/app/(app)/inspect.tsx:251`, `mobile/src/lib/useAsync.ts`).
  - "Reported problems" agrupa los re-reportes y cambia el texto (2.7). Hoy solo cuenta los del walkaround, porque filtra `status == 'open'` (`backend/app/core/driver_portal.py:185-197`).
- **Fase 4:** una tarjeta nueva, "Last DVIR" ("Today 7:42 AM · 2 defects"), y el botón "Start DVIR".
- **E3:** "At the shop · WO #123" en los defectos que tienen OT.
- **E6:** también los defectos del ELD.

### 5.4 My DVIRs (fase 4)

- Es una lista de los últimos 30 días, con un detalle de solo lectura: pasos, fotos y firma.
- Usa `GET /api/me/dvirs` (fase 2a). Equivale a la `GET /api/me/walkarounds` que ya existe y que el móvil no usa (`backend/app/api/routes.py:3088-3094`).

### 5.5 Personal del taller en el móvil (fase 4)

- Usa el mismo flujo.
- El campo "Driver" pasa a ser una lista del roster, no texto libre. Hoy, si no lo cambia, la corrida queda con su propio nombre (`mobile/src/app/(app)/inspect.tsx:61`).
- Se guarda "Entered by" (D8).

### 5.6 Versiones viejas en los teléfonos

- Siguen funcionando: las rutas no cambian.
- Los campos nuevos (tipo, tráiler, declaración y revisión) son opcionales en el server.
- Cuando la versión nueva esté en todos los teléfonos, el server puede exigirlos con una versión mínima.

---

## 6. La tarjeta "Defects without a work order"

**Pregunta que responde:** ¿qué reportaron los choferes en sus DVIR que nadie agendó?

### 6.1 De dónde sale el dato

- **Con la fusión (fase 5):**
  - Usa la lista de abiertos de la fase 1. Trae los grupos de la app con sus ids, `source`, la fecha del primer reporte y ×N, más los del ELD.
  - Un grupo cuenta como "sin OT" si su unidad no tiene una OT viva de origen defect. Es la aproximación que usa la tarjeta desde el rediseño web (v2.24.0).
  - "+ WO" crea la OT como hoy, sin enlace.
- **Con E3:** los de la app pasan a ser exactos: `GET /api/defects?status=open&without_wo=1` devuelve los abiertos con `wo_id` vacío, y "+ WO" manda los `defect_ids`.
- **Con E6:** los del ELD también tienen id. Recién ahí la llamada única es exacta para todo; antes, las filas del ELD siguen con la aproximación por unidad.

### 6.2 Qué reemplaza a la barra DVIR / Walkaround

La reemplaza la **antigüedad desde el primer reporte**, en tres tramos: Today, 1–3 d y Over 3 d (lo que eligió el dueño; ver D10). Usa la misma pieza de parte-de-un-todo que PM & DOT.

```
 Defects without a work order
 7 defects                    |██████|███████████|████|
 On 5 units · oldest 12 d       1 Over 3 d   4 1–3 d   2 Today

 Trailer T-202 Marker light out, rear left                    12 d  ×3   [+ WO]
 Truck 102     Wiper blade worn                                 4 d       [+ WO]  (tooltip: Add to WO #1052)
 Trailer T-203 Tires - 2LO: bad, 3/32" (below DOT minimum)      5 h       [+ WO]
```

- **La cifra:** los defectos sin OT, con "On N units · oldest X d" debajo.
- **La barra:** Over 3 d, 1–3 d y Today.
- **Los renglones:** van del más viejo al más nuevo. Cada uno muestra:
  - la unidad, el defecto y la antigüedad;
  - "×N" si se reportó varias veces (dato real: las filas del grupo en la app, `reports` en el ELD);
  - el botón "+ WO". Si la unidad ya tiene una OT viva, el tooltip ofrece "Add to WO #…" (con E3).
- **El origen** (App o ELD) deja de partir la tarjeta. Sigue visible en Defects y en el detalle del DVIR.
- **Estado vacío:** "Every reported defect has a work order."
- **Coherencia:** "Open defects" (en Compliance) y esta tarjeta salen de la misma lista, así que "sin OT" nunca puede superar a "abiertos".

### 6.3 Para que la antigüedad sea verdad

- **En la app:** `opened_at` (fase 2a) es la firma del DVIR; en un grupo, la del primer reporte.
- **En el ELD:**
  - Hoy, en las filas del ELD, `block_date` es la última actualización del defecto, no el primer reporte: `_org_open` se queda con la fecha más nueva de cada grupo (`core/<eld>.py:297-368`). La edad saldría de menos.
  - La fase 5 hace que `_org_open` devuelva también `opened_at`, con la primera fecha de creación de cada grupo. Es un cambio chico.
- **En los archivos:** la fecha del bloque.

### 6.4 Gravedad: todavía no

Hoy la gravedad no existe como dato:

- el ELD normaliza "safe with defects" y "needs resolution" como Unsafe (`core/<eld>.py:647-650`);
- la "severidad" de `frontend/src/defectAnalysis.ts:72-81` es una adivinanza a partir del texto, y solo la usa el PDF.

Mostrarla en el Dashboard sería inventar un dato.

- Se puede sumar cuando exista la declaración del chofer (D5) o una marca "out of service".
- La única señal segura de hoy, la llanta bajo el mínimo DOT, ya aparece en el texto del defecto.
- Esto lo decides en D10.

---

## 7. Migración y compatibilidad

### 7.1 Datos

- Cada migración va en Alembic. En esta rama el head es `f2a3b4c5d6e7`; si al implementar `main` tiene otro (por ejemplo, el de planes), se encadena a ese.
- Cada una lleva su espejo en `db._migrate` para el SQLite de desarrollo, como `b8c9d0e1f2a3`.
- Todas se pueden correr más de una vez sin efecto.

**La fusión:**

- **Fase 1**
  - **Migración:** `defect.resolution`, `defect.resolved_at` y la tabla `defect_event`.
  - **Relleno:** nada. Los defectos de la app siguen 'open' hasta que alguien los cierre.
  - **Antes de desplegar:** una consulta cuenta, por org, los defectos de la app abiertos y sus grupos. Con eso se sabe el tamaño del salto y se ajusta el aviso (V5).
- **Fase 2a**
  - **Migración:** la tabla `dvir` con todas sus columnas; en `defect`, `dvir_id`, `walkaround_step_id`, `category`, `tire_pos` y `opened_at`; y `workflow_step.category`.
  - **Relleno:**
    - un `dvir` por cada walkaround enviado (ver más abajo);
    - las categorías de los pasos del formulario por defecto;
    - `opened_at` de los defectos importados: la fecha de su bloque.
- **Fase 2b**
  - **Migración:** `evidence_photo.locked` y los datos de la lápida (`redacted_at`, `redacted_by`, `redact_reason`); y los estados 'cancelled' y 'abandoned' en `walkaround`.
  - **Relleno:** las fotos de las corridas enviadas pasan a `locked`, y las corridas "in progress" de más de 24 h, a 'abandoned'.
- **Fase 3**
  - **Migración (con D8 = B):** `dvir.inspect` en `role_scope` para las orgs personalizadas (4.7).

**Relleno de `dvir` desde los walkarounds enviados (fase 2a):**

- `source='app'`, `walkaround_id`, unidad, chofer (el texto de hoy) y empresa.
- `walkaround.user_id` va a `driver_user_id` si es la membresía de un chofer de la app, y a `entered_by_user_id` si es un usuario del taller.
- `unit_kind` sale del layout de la corrida.
- `signed_at` es `submitted_at` convertido a UTC con la zona del server. Hay que verificar esa zona antes de migrar (R6).
- `fleet_day`, con `fleet_tz`.
- `inspection_type` vacío, y `result` y `status` según `defects_created` y los cierres de la fase 1.
- `signed`: verdadero solo si la corrida tiene la foto de cada firma obligatoria.
- `odometer`, del paso 'read'.

**Enlace de los defectos viejos del walkaround con su DVIR (fase 2a).**

El defecto no guarda su corrida, pero se puede enlazar de forma exacta, porque cada defecto nace de un paso (etiqueta + nota) o de una llanta (posición):

- se buscan los defectos por org, unidad, chofer y día de envío;
- cada defecto se compara con los pasos con defecto y las llantas 'bad' de cada corrida candidata, y se enlaza con la que coincide; también se llenan `walkaround_step_id`, `category` y `tire_pos`, y su `opened_at` pasa a ser el `signed_at` de su DVIR;
- solo si dos corridas siguen empatadas, se reparte en orden: las corridas por `submitted_at` y los defectos por id;
- el resultado es siempre el mismo, y la migración lista los casos que se repartieron por orden (R12).

**Las extensiones:**

- **E1:** la credencial del ELD por org. La credencial global de hoy pasa a la org por defecto.
- **E2**
  - **Migración:** el índice único de `dvir` por origen y `report_block.source` ('unknown' para lo viejo).
  - **Relleno:** reimportar el mes en curso desde el ELD, solo cuando el upsert de `save_block` ya conserve los ids, y solo en las orgs con credencial propia.
- **E3**
  - **Migración:** `defect.wo_id` y `defect.duplicate_of`.
  - **Relleno de enlaces defecto → OT** (para las OT creadas desde el cajón antes de E3):
    - candidatas: OT con `source='defect'`, de la misma unidad y con el complaint "From open defect (…): <detalle>" (`frontend/src/components/UnitDrawer.tsx:80`);
    - se enlaza solo si la OT se creó después del `opened_at` del defecto, y si el defecto no se volvió a reportar después del cierre de la OT;
    - si hay varias candidatas, gana la más cercana en el tiempo;
    - si la OT ya está completada y el enlace es seguro, el defecto queda 'repaired' con un evento fechado al cierre de la OT;
    - los casos dudosos (complaint editado, varias candidatas a la misma distancia) no se cierran solos: se listan para revisión a mano.
- **E4**
  - **Migración:** `unit_day`, y `n_dvirs` y `n_safe` en `report_block`.
  - **Relleno:** los bloques viejos no se tocan.
- **E6**
  - **Migración:** `defect.dedupe_key` y `defect.reports`.
  - **Relleno:** el primer sync crea los defectos abiertos del ELD con su `opened_at` real. Los datos de demo nunca se guardan.

### 7.2 API

**Rutas que se mantienen:**

- **Walkaround** (`POST /api/walkarounds`, `/{id}/submit`, `/api/walksteps/{id}/photos` y `/api/me/walkarounds…`):
  - siguen funcionando;
  - la respuesta del submit suma `dvir_id`, y un submit repetido devuelve el mismo resultado (fase 2a);
  - cambia el permiso según D8, y la web solo puede enviar sus propias corridas abiertas (fase 2b).
- **`GET /api/walkarounds/recent`:** sigue, marcada como vieja. La reemplaza `GET /api/dvirs`.
- **Panel DVIR** (`GET /api/dvir/recent`, `/missing`, `/summary`, `/trends`, `/blocks/…` y `/drivers/{name}`):
  - siguen, para Daily reports y Compliance;
  - con E4, `summary`, `trends` y `missing` suman el parámetro `month`.
- **`GET /api/dvir/defects`:** sigue, y suma `source` y `block_id` (fase 1), `dvir_id` (fase 2a) y `wo` (E3). Con el parámetro opcional `group_of` (fase 3) trae solo el grupo de un defecto de la app, con la clave del backend: el detalle del DVIR cierra y reabre con eso el grupo entero, también con otra grafía de la unidad o con la unidad archivada.
- **`GET /api/dvir/open-defects` y `/defect-stats`:**
  - siguen con la misma forma, más los campos de grupo (`ids`, `reports`, `opened_at`) y `demo`;
  - desde la fase 1 incluyen los defectos de la app;
  - con E3 envuelven la lista unificada.

**Rutas nuevas:**

- **Fase 1:** `POST /api/defects/close` y `POST /api/defects/reopen`.
- **Fase 2a:** `GET /api/dvirs`, `GET /api/dvirs/{id}`, `GET /api/me/dvirs` y `GET /api/me/dvirs/{id}`.
- **Fase 2b:** `POST /api/walkarounds/{id}/cancel` y su par en `/api/me`, y `POST /api/evidence/{id}/redact`.
- **E2:** deshacer un emparejamiento (`POST /api/dvirs/{id}/unmerge`).
- **E3:** `GET /api/defects`; `POST /api/defects/{id}/link`, `/unlink` y `/merge`; y `defect_ids` en `POST /api/workorders`.

**Permisos:**

- Cada escritura nueva se declara de forma explícita en `_scope_for` (`backend/app/main.py:135-219`), aunque un prefijo ya la cubra. Lo que no coincide con nada cae en solo admin.
- `/api/defects/*` ya exige `maint.edit` por prefijo.
- Las rutas de `/api/dvirs` son lecturas, que no piden scope. Su única escritura, `unmerge` (E2), ya caería en `fleet.edit` por el prefijo `/api/dvir` (`backend/app/main.py:195`), que también atrapa `/api/dvirs`. Conviene declararla igual, para no depender de una coincidencia de texto.
- `/api/evidence/{id}/redact` es solo admin (`settings.manage`). Hay que declararlo antes de la regla de `/api/evidence`, que hoy da `maint.edit`.
- `/api/walkarounds*` y `/api/walksteps*` hoy no piden scope (`backend/app/main.py:209-210`). Con D8 = B pasan a `dvir.inspect`. Las rutas del chofer (`/api/me/*`) siguen igual.

### 7.3 Navegación web y enlaces guardados

- **No hay enlaces que se rompan.** La web no tiene URLs por sección: la sección vive en el estado de React (`frontend/src/App.tsx:216,242`).
- **Alias para las llamadas internas:**
  - `navigate('walkaround')` pasa a ser `navigate('dvir', { kind: 'dvir-new' })`;
  - `navigate('workflows')` pasa a ser `navigate('dvir', { kind: 'dvir-tab', tab: 'form' })`.

  Así siguen funcionando las llamadas de las guías, del onboarding (la `section` que manda el backend) y de cualquier otra pantalla. El tipo `NavIntent` está en `frontend/src/cockpit/nav.ts`.
- **URLs a futuro:** si el rediseño suma URLs, conviene reservar `/dvir`, `/dvir/new` y `/dvir/:id`.

### 7.4 Móvil

- La ruta `/inspect` y el esquema `rigsmith://inspect` no cambian.
- Las versiones viejas siguen enviando walkarounds, que igual producen DVIR. Lo único que no ven es el texto nuevo.
- Los cambios de la fase 1 en el móvil (recarga y texto) necesitan una versión nueva de la app; las de la fase 4, otra o la misma.

### 7.5 Ayuda, onboarding, avisos y Excel

- **Guías** (`frontend/src/guides.ts:20-31,134-147`):
  - se conservan los ids 'eld-day' y 'walkaround', y cambian sus textos y su sección a DVIR;
  - el consejo de la guía de Driver Workflows, que hoy nombra la página Walkaround (`frontend/src/guides.ts:132`), pasa a nombrar "New DVIR";
  - se corrigen los botones que no existen: "Generate from ELD" e "Import to Recent DVIRs";
  - el consejo "No ELD yet? Demo mode…" (`frontend/src/guides.ts:30`) aclara que la demo no guarda nada (desde E1).
- **Onboarding:**
  - el paso pasa a decir "Do your first DVIR (app or ELD)";
  - los pasos que hoy llevan a 'workflows' pasan a la pestaña Form.
- **Error sin formulario:** "No active form. Set one up in DVIR → Form." (fase 3).
- **Avisos:** no cambian con la fusión. Con E4, según D16.
- **Excel diario:** mantiene las mismas columnas. Con E4 aparecen también los choferes que hicieron el DVIR en la app (y la columna Pre-trip, según D14).
- **Cambio de significado:**
  - hoy, "Recent DVIRs" son días por empresa;
  - pasan a llamarse "Daily reports", y "DVIRs" pasa a ser cada inspección (V1);
  - una nota en la pantalla lo avisa durante un tiempo.

---

## 8. Plan: la fusión y las extensiones

### 8.1 Tamaños

Aproximados para una persona:

- **S:** hasta 2 días.
- **M:** de 3 a 5 días.
- **L:** de 6 a 10 días.

Cada fase o extensión es un PR con sus tests (`backend/tests/`) y deja la app funcionando.

### 8.2 La fusión

| # | Fase | Depende de | Decisiones | Tamaño |
|---|---|---|---|---|
| 1 | Los defectos de la app en todas las pantallas, con cierre | — | V5 | M (3–5 días) |
| 2a | El registro DVIR | 1 | V2 | M (3–5 días) |
| 2b | El DVIR firmado no se toca | 2a | V3 | S–M (2–4 días) |
| 3 | Web: una sola función DVIR | 2a | D1, D8, V1, V4 | M–L (5–7 días) |
| 4 | Móvil: DVIR | 2a | D1, D8 | S–M (2–4 días) |
| 5 | Tarjeta "Defects without a work order" | 1, 2a y el Dashboard nuevo | D10 | S (1–2 días) |
| 6 | Solo si D12 = B: el DVIR en la app para Basic | — | D12 | S–M (2–4 días) |

- **Orden:** 1 → 2a → 2b → 3 y 4 en paralelo → 5. La 6 va antes de anunciar la fusión.
- **Total:** unas 4 a 5 semanas de una persona, o 5 a 6 con la fase 6.
- **Antes de anunciar la fusión:** los backups (R5) y D12.

#### Fase 1 · Los defectos de la app en todas las pantallas, con cierre (M, 3 a 5 días)

- **Backend, lectura:**
  - `/api/dvir/open-defects` y `/api/dvir/defect-stats` suman los defectos abiertos de la app (`source='walkaround'`) en las tres ramas: con ELD, con error del ELD y solo con CSV (`backend/app/api/routes.py:398-477`).
    - Mismas filas que hoy, más `id`, `ids`, `source`, `reports` y `opened_at`.
    - Agrupan los re-reportes (2.4), como ya hace el ELD. Así, "Open defects" cuenta grupos y no filas.
    - Traducen el estado: 'open' sale como 'Open' en open-defects y como 'Unsafe' en defect-stats; 'resolved', como 'Resolved' en defect-stats.
    - Quitan las unidades archivadas también por nombre: hoy filtran por el id del ELD (`backend/app/api/routes.py:415,450`), que los defectos de la app no tienen. El id se traduce a nombre con la lista de Fleet.
    - Con demo implícita (sin credencial y sin `FLEET_DEMO=1`), las filas sintéticas llevan `demo: true`: se ven con un chip "Demo" y no se suman a los conteos. Es el criterio que ya usan Cold Chain y las alertas (`backend/app/core/reefer.py:34-46`, `backend/app/core/alerts.py:241-246`).
    - Ubican la zona de los defectos de la app al leer: la raya larga pasa a " - ", y las etiquetas del formulario por defecto se traducen a categorías del diagrama (por ejemplo, "Lights & reflectors" a Lights). No se reescribe lo guardado.
  - `list_defects` devuelve `source` y `block_id` (`backend/app/db.py:1476-1504`).
  - `/api/fleet`:
    - suma los grupos abiertos de la app en `open_defects`;
    - usa la fecha del último walkaround en `last_dvir` cuando es más nueva, para que la unidad no se auto-archive.
- **Backend, cierre (2.7):** la migración de `resolution`, `resolved_at` y `defect_event`, y las rutas `close` y `reopen`, con `maint.edit`.
- **Backend, de paso:**
  - `parse_signed_at` entiende las fechas ISO del ELD (con `datetime.fromisoformat`) y las pasa a la zona de la flota: en esta fase, la constante que ya usa el módulo del ELD; desde la 2a, `fleet_tz`.
    - Hoy no las entiende, y el "estado más reciente" de cada unidad sale mal en el reporte diario (`backend/app/core/engine.py:71-82,188-192`).
    - Solo cambia lo que se importe desde ese día.
  - `save_block` y `DELETE /api/dvir/blocks/{id}` devuelven 409 si algún defecto del bloque tiene fotos. Hoy las dejan huérfanas. E2 lo reemplaza por un upsert que conserva los ids.
  - `active_workflow()` siembra el formulario por defecto si la org no tiene ninguno (2.5).
- **Web:**
  - Defects con los grupos de la app, "Close…", "Close all for this unit", el aviso y el texto nuevo de la evidencia (4.4);
  - el perfil, el cajón y Fleet con los defectos de la app (4.5);
  - WalkaroundPage invalida las claves correctas (4.2).
- **Móvil:** "Back to my unit" recarga la unidad, y "Reported problems" agrupa y cambia el texto (5.3).
- **Tests:**
  - con el ELD de demo, un walkaround con un defecto aparece en open-defects ('Open'), en defect-stats ('Unsafe') y en el conteo de Fleet;
  - el KPI Unsafe y el filtro por estado de Defects lo cuentan;
  - dos re-reportes del mismo texto, o de la misma llanta, son un grupo ×2;
  - cerrar el grupo lo saca de todo, deja un evento por fila, y reabrirlo lo devuelve;
  - una unidad archivada no aparece;
  - con demo implícita, las filas sintéticas no entran en los conteos;
  - `parse_signed_at` entiende ISO;
  - reimportar o borrar un día con fotos en sus defectos da 409;
  - un taller nuevo arranca una inspección sin abrir Form.
- **Listo cuando** un walkaround enviado con un defecto:
  - se ve en Defects (tabla, KPI y filtro), en el perfil (conteo y zona roja), en el cajón con "→ WO", en Fleet y en "Open defects" del Dashboard;
    - en el perfil se pintan las llantas y los pasos del formulario por defecto; los pasos de formularios propios, desde la fase 2a;
  - alguien con `maint.edit` lo cierra con una nota, y sale de los abiertos en todas esas pantallas y en el móvil (en las estadísticas de Defects pasa a Resolved).

#### Fase 2a · El registro DVIR (M, 3 a 5 días)

- **Datos:** la migración y el relleno (7.1).
- **Submit (2.5):** crea el `dvir`, es idempotente, exige la firma y escribe el detalle con la categoría.
- **Formulario:**
  - `start()` agrega la firma si falta;
  - el editor exige al menos un paso de firma obligatorio;
  - el editor suma un selector de categoría por paso, con las categorías del diagrama.
- **Cierre:** al cerrar o reabrir defectos, se recalcula el `status` de su DVIR.
- **Configuración:** `fleet_tz` por org (V2).
- **Rutas:** `GET /api/dvirs`, `GET /api/dvirs/{id}`, `GET /api/me/dvirs` y su detalle.
- **Tests:**
  - el relleno con dos corridas de la misma unidad el mismo día (enlace exacto por paso y por llanta);
  - el submit y el doble envío (mismo `dvir_id`, sin 500);
  - un formulario sin firma no se guarda, y una corrida sin firma no se envía;
  - la zona pintada de un defecto que no es de llanta.
- **Listo cuando:** cada walkaround enviado, viejo o nuevo, tiene su DVIR con sus defectos, y uno nuevo no se puede enviar sin firma.

#### Fase 2b · El DVIR firmado no se toca (S–M, 2 a 4 días)

- **Integridad (2.8):** fotos solo en corridas abiertas, la corrida web es de su usuario, `locked` y "Redact" para admin.
- **Corridas:** cancelar (en la web y en el móvil) y abandono perezoso a las 24 h (V3).
- **Tests:**
  - borrar la firma de un DVIR enviado da 409;
  - "Redact" deja la lápida;
  - otro usuario no puede enviar ni cancelar una corrida ajena;
  - una corrida vieja pasa a 'abandoned' al listar.
- **Listo cuando:** a un DVIR enviado no se le pueden borrar ni agregar fotos, salvo un "Redact" con rastro.

#### Fase 3 · Web: una sola función DVIR (M–L, 5 a 7 días)

- **Incluye:**
  - el menú (1.2) y la página con pestañas (4.1);
  - New DVIR (4.2) y el detalle imprimible (4.3);
  - los alias de navegación (7.3);
  - los permisos en pantalla y, con D8 = B, el scope `dvir.inspect` con su migración (4.7);
  - las guías, el onboarding y el texto del error sin formulario (7.5);
  - "Last DVIR" y "DVIR history" en el perfil (4.5).
- **No depende de E2:** la pestaña DVIRs lista los de la app, y los del ELD siguen en Daily reports.
- **Tests:**
  - una org con roles personalizados conserva el walkaround en los roles que tienen `maint.edit` o `fleet.edit`;
  - con D8 = B, un viewer no ve "New DVIR" y su POST da 403.
- **Listo cuando:**
  - no queda "Walkaround" en el menú;
  - desde DVIR se hace una inspección, que aparece en la lista con su detalle completo;
  - los reportes diarios funcionan como hoy.

#### Fase 4 · Móvil (S–M, 2 a 4 días)

- **Incluye:**
  - la pestaña "DVIR" y los textos nuevos (5.1 y 5.2);
  - el final "DVIR submitted" y "View my DVIR";
  - "My DVIRs" (5.4) y la tarjeta "Last DVIR" (5.3);
  - el chofer del roster en el modo del personal del taller (5.5).
- **Listo cuando:** el chofer termina en "DVIR submitted" y encuentra el DVIR en "My DVIRs", y un reintento tras un corte de red termina en la misma pantalla.

#### Fase 5 · Tarjeta "Defects without a work order" (S, 1 a 2 días)

- **Incluye:** la tarjeta de la sección 6 en su versión de la fusión, y `opened_at` en las filas del ELD (6.3).
- **Cómo entra:** si el Dashboard nuevo todavía no está en `main`, entra con el PR del rediseño.
- **Listo cuando:** la cifra coincide con los grupos abiertos de Defects cuya unidad no tiene una OT viva de origen defect.

#### Fase 6 · Solo si D12 = B: el DVIR en la app para Basic (S–M, 2 a 4 días)

- una función nueva, `driver_dvir`, en los tres planes (`backend/app/core/plans.py:55-76`);
- un gate por ruta: hoy todo `/api/me/*` del taller exige `driver_app` (`backend/app/main.py:121`). La inspección y My DVIRs pasan a exigir `driver_dvir`, y el resto sigue con `driver_app`;
- las invitaciones de choferes habilitadas en Basic, que hoy corta `app_included` (`backend/app/core/driver_invites.py:74,166-174`);
- el móvil muestra solo las pestañas que incluye el plan;
- el texto del sitio (`website/src/pricing/Plans.tsx:40-63`);
- los tests de plan.

### 8.3 Extensiones (aparte de la fusión)

Cada una es una propuesta propia: se aprueba, se estima y se agenda por separado. Juntas son unas 7 a 11 semanas de una persona.

| # | Extensión | Depende de | Decisiones | Tamaño |
|---|---|---|---|---|
| E1 | La credencial del ELD por taller | — | — | M (3–5 días) |
| E2 | Los DVIR del ELD y de archivos como registros, con emparejamiento | E1 y fase 2a | D2 (el setting arranca con el comportamiento de hoy) | L (6–10 días) |
| E3 | El circuito defecto → OT y la tarjeta exacta | fases 1 y 2a | D6 | L (6–10 días) |
| E4 | El cumplimiento con todos los DVIR | fase 2a; E2 en los talleres con ELD | D9, D13, D14, D15, D16 | L (6–10 días) |
| E5 | Lo que le falta al DVIR | fase 2a; mejor después de E3 | D3, D4, D5, D7 | L (6–10 días) |
| E6 | Los defectos del ELD con id | E1 y E3 | D2, D11 | M–L (5–8 días) |

- Si te importa más que el % SAFE y "sin DVIR" cuenten la app que el circuito con la OT, E4 puede ir antes que E3. En los talleres sin ELD, E4 no necesita E2.
- R15 aplica a todas: lo que no alimenta al taller (defecto → OT) queda fuera.

#### E1 · La credencial del ELD por taller (M, 3 a 5 días)

- El secret store guarda la credencial por org (hoy ignora la org: `backend/app/core/secretstore.py:12-15`). La credencial global de hoy pasa a la org por defecto.
- Un flag por org: "tiene ELD propio".
- Sin credencial propia, "Import from ELD" queda como vista previa que no guarda, y la guía lo dice.
- La empresa de cada unidad sale de la configuración de la org, no de prefijos fijos de un cliente (`core/<eld>.py:684-690`).
- **Listo cuando:** dos orgs con credenciales distintas importan cada una lo suyo, y una org sin credencial no guarda nada del ELD.

#### E2 · Los DVIR del ELD y de archivos como registros (L, 6 a 10 días)

- Todo lo de 2.6: los requisitos previos (E1, `save_block` y los defectos del tráiler) y las siete reglas.
- `_dvir_to_row` conserva el id del DVIR en el ELD.
- El upsert de `save_block` conserva los ids de los defectos y levanta la guarda 409 de la fase 1.
- **Tests:**
  - reimportar no duplica;
  - una foto subida a un defecto importado sigue en el mismo defecto después de reimportar el día;
  - un día importado por archivo y por ELD cuenta una vez;
  - un DVIR de la app y uno del ELD con nombres de chofer distintos, en una zona que no es la Central, se emparejan;
  - una org sin credencial importa y no crea ningún `dvir`.
- **Listo cuando:** `GET /api/dvirs` lista, sin repetir, los DVIR del ELD, de los archivos y de la app.

#### E3 · El circuito defecto → OT (L, 6 a 10 días)

- **Backend:**
  - las columnas y el relleno de enlaces (7.1);
  - `GET /api/defects`, unificado;
  - link, unlink y merge;
  - `defect_ids` al crear la OT;
  - el cierre y la reapertura en `update_wo`, dentro de la transacción y con el usuario (2.7).
- **Web:** Defects (4.4), el cajón (4.5), el detalle del DVIR (4.3), el origen de la OT (4.6) y la tarjeta exacta para los defectos de la app (6.1).
- **Móvil:** "At the shop · WO #123".
- **Tests:**
  - completar la OT cierra sus defectos en la misma transacción;
  - volver atrás los reabre con un evento, y volver a completar agrega otro;
  - borrar la OT los suelta;
  - en el relleno, un defecto re-reportado después del cierre de la OT no se enlaza.
- **Listo cuando:** un defecto de la app recorre Open → In repair → Repaired solo con el trabajo normal de la OT, y queda registrado quién lo certificó y cuándo.

#### E4 · El cumplimiento con todos los DVIR (L, 6 a 10 días)

- **Datos:** `unit_day`, y `rebuild_day` en el import, en el submit y en el job nocturno por org (2.9).
- **Métricas (sección 3):** el periodo según D13, las unidades sin DVIR y el total real en el Dashboard.
- **También:** el export del mes, la atribución por el roster de la app, el auto-archivo y el onboarding leyendo la base; los avisos según D16 y la columna Pre-trip según D14.
- **Listo cuando:**
  - un taller sin ELD ve su cumplimiento solo con DVIR de la app;
  - un taller con ELD ve un solo número que suma los dos orígenes sin repetir.

#### E5 · Lo que le falta al DVIR (L, 6 a 10 días)

- **Según D3, D4, D5 y D7:**
  - camión y tráiler en una sola inspección, con dos diagramas de llantas;
  - el selector de tipo;
  - "Safe to drive?" al firmar;
  - "Last DVIR" con "Reviewed".
- **También:**
  - el re-reporte con "Still there" (5.2);
  - la plantilla por defecto ampliada (2.10), validada con Safety;
  - `out_of_service`, si lo apruebas.
- **Alcance:** web y móvil, en el mismo PR.
- **Listo cuando:** el DVIR de la app cubre todo lo de la tabla de 2.10.

#### E6 · Los defectos del ELD con id (M–L, 5 a 8 días)

- **Sync:**
  - usa una clave estable (2.7);
  - corre en la lectura, con caché, y en un loop que recorre las orgs con `set_current_org`;
  - hace lo mismo con el archivo de defectos abiertos de las empresas que el ELD no cubre;
  - nunca guarda datos de demo.
- **Import:** el del ELD deja de crear defectos sueltos; el texto queda en el DVIR.
- **Escritura al ELD:** según D11.
- **Listo cuando:** un defecto del ELD tiene id, OT enlazada y antigüedad real, y el chofer lo ve en la app.

---

## 9. Decisiones que son tuyas

Para cada una van las opciones, mi recomendación y por qué. Donde el código necesita un valor antes de que decidas, uso el más conservador y lo digo.

La versión anterior decía que no había tomado ninguna decisión, pero fijaba tres reglas que cambian números y avisos. Ahora son D14, D15 y D16.

### 9.1 Para la fusión

#### D1 · ¿Cómo se llama la función y qué queda en el menú?

*Antes de la fase 3.*

- **A.** "DVIR", con Form adentro y Defects aparte.
- **B.** "Inspections".
- **C.** "DVIR & Inspections".
- **D.** "DVIR", y Driver Workflows sigue en el menú.

**Recomiendo A.**

- DVIR es la palabra de la industria, del aviso a los choferes y del sitio.
- El formulario es parte del DVIR.
- Menos entradas en el menú es justo lo que pediste.
- B pierde la palabra que la gente busca, y C es largo.

#### D8 · ¿Quién puede hacer y firmar un DVIR desde la web o desde el teléfono del taller?

*Antes de la fase 3.*

- **A.** Cualquier usuario, viewer incluido, con el nombre del chofer escrito a mano (como hoy).
- **B.** Un permiso nuevo, `dvir.inspect`:
  - por defecto lo tienen admin, dispatcher, safety y mechanic;
  - en las orgs que personalizaron sus roles, lo reciben los roles que hoy tienen `maint.edit` o `fleet.edit`;
  - el chofer se elige del roster y se guarda "Entered by".
- **C.** Solo los choferes, desde la app. La web solo muestra.

**Recomiendo B.**

- Hoy un viewer puede firmar por cualquiera, y eso debilita el registro.
- C deja sin DVIR al plan Basic, que no tiene app, y al mecánico que inspecciona en el patio.
- Sin la migración de las orgs personalizadas, en esas orgs solo el admin podría hacer DVIR al desplegar.

#### D10 · ¿Qué muestra la barra de la tarjeta "Defects without a work order"?

*Antes de la fase 5.*

- **A.** La antigüedad desde el primer reporte: menos de 1 día, de 1 a 7 días y más de 7 días.
- **B.** La gravedad: "Not safe to drive" contra el resto (solo si apruebas D5).
- **C.** Las veces que se reportó.
- **D.** Sin barra: solo la cifra y la lista.

**Recomiendo A.**

- Es un dato que existe en todos los orígenes, con el `opened_at` de las fases 2a y 5.
- Responde qué lleva más tiempo esperando.
- B hoy sería una adivinanza a partir del texto.
- C ya va en cada renglón ("×3").

#### D12 · ¿El plan Basic incluye el DVIR desde la app del chofer?

*Antes de anunciar la fusión.*

- **A.** No (como hoy): en Basic, el DVIR se hace desde la web del taller. No lleva código, pero el texto del sitio tiene que decirlo.
- **B.** Sí: Basic trae "DVIR en la app" (la inspección y My DVIRs), y Fleet y Premium, el resto de la app. Cuesta la fase 6 (2 a 4 días).
- **C.** Mover el DVIR a Fleet.

**Recomiendo B.** Si prefieres no tocar precios, A, pero ajustando el texto del sitio.

- Si el DVIR es la inspección del chofer, en Basic nadie va a cargarlo todos los días desde la web del taller.
- El sitio vende "DVIR" en Basic.
- El resto de la app sigue siendo un motivo para subir de plan.
- En cualquier caso, la tarjeta de Fleet del sitio hoy no menciona la app del chofer (`website/src/pricing/Plans.tsx:53-63`). Conviene sumarla.

### 9.2 Valores por defecto (confírmalos o cámbialos)

Son decisiones chicas. Si no dices nada, se usa la recomendada.

#### V1 · ¿"Recent DVIRs" pasa a llamarse "Daily reports"?

*Fase 3.*

- **A.** Sí, con una nota en pantalla durante un tiempo.
- **B.** No: se queda "Recent DVIRs", y la lista nueva se llama "Inspections".

**Recomiendo A.** "DVIR" pasa a ser cada inspección. Si la lista de días se sigue llamando "Recent DVIRs", hay dos cosas distintas con el mismo nombre.

#### V2 · ¿Qué zona horaria tiene una flota si nadie la configura?

*Fase 2a.*

- **A.** La hora Central, la que hoy usa el módulo del ELD, con el campo editable en Settings.
- **B.** La del servidor.
- **C.** Pedirla en el onboarding, y usar la Central mientras tanto.

**Recomiendo A.** Es lo que ya asume el import del ELD, así que no mueve ningún día de los reportes de hoy. B depende de dónde esté el servidor. C se puede sumar después.

#### V3 · ¿Cuándo se abandona una corrida que nadie envió?

*Fase 2b.*

- **A.** A las 24 h.
- **B.** Al terminar el día de flota.
- **C.** Nunca: solo se cancela a mano.

**Recomiendo A.** Da margen a un turno largo y no deja corridas abiertas para siempre. B puede cortar una inspección que empezó a las 11 p. m.

#### V4 · ¿Se traduce al inglés la ventana de importar del ELD?

*Fase 3.*

- **A.** Sí, como el resto de la web.
- **B.** No, se deja como está.

**Recomiendo A.** Hoy esa ventana y el tooltip del botón están en español rioplatense (`frontend/src/components/EldPreviewModal.tsx:46-197`), y el resto de la web, en inglés.

#### V5 · Al desplegar la fase 1, ¿cómo se muestran los defectos viejos de la app que nadie cerró?

*Fase 1.*

- **A.** Todos, con un aviso en pantalla y el cierre por unidad.
- **B.** Solo los de los últimos 30 días, con un enlace "Show older".

**Recomiendo A.**

- Están abiertos de verdad: nadie los cerró, y esconderlos puede esconder un problema de seguridad.
- Antes de desplegar se cuentan por taller. Si el número es grande, el aviso lo dice y ofrece el cierre por unidad.

### 9.3 Para las extensiones

#### D2 · Con ELD, ¿dónde hace el chofer el DVIR?

*E2 crea el setting; hay que decidirlo antes de E6.*

- **A. En Rigsmith.**
  - El DVIR del ELD deja de pedirse.
  - El ELD sigue aportando millas y HoS.
  - Sus DVIR, si llegan, quedan como secundarios.
- **B. En el ELD, como hoy.**
  - El walkaround de Rigsmith queda como evidencia emparejada (fotos y llantas).
  - El principal es el DVIR del ELD.
- **C. Un setting por taller** (A o B), con el emparejamiento siempre activo.

**Recomiendo C, con A como meta.**

- Por defecto: B en los talleres con credencial propia que hoy importan DVIR del ELD, y A en el resto.
- Tu pedido apunta a A, pero hoy un cliente tiene un aviso oficial que manda a hacer el DVIR en el ELD.
- Cambiarlo de golpe le duplica el trabajo al chofer o deja días sin DVIR.
- Con un setting se migra taller por taller, cuando su Safety cambie el aviso.

#### D3 · ¿Una inspección cubre una unidad, o camión y tráiler?

*E5.*

- **A.** Una unidad por DVIR (como hoy).
- **B.** Camión y tráiler en un mismo DVIR.
- **C.** Como B, pero también se puede inspeccionar una sola unidad (bobtail o tráiler suelto).

**Recomiendo C.**

- Hoy, para cubrir camión y tráiler, un chofer enganchado tiene que hacer dos walkarounds: la app le muestra las dos unidades, pero cada corrida es de una.
- El ELD y el aviso tratan camión y tráiler como un solo DVIR.
- Con C, el emparejamiento es uno a uno y el % SAFE se calcula igual en los dos orígenes. Mientras tanto, E2 une las dos corridas de la app a un mismo DVIR del ELD.
- Las llantas y los defectos siguen siendo por unidad, con dos diagramas.

#### D4 · ¿Pre-trip y post-trip?

*E5.*

- **A.** Solo pre-trip (como hoy).
- **B.** Pre y post con el mismo formulario, y un selector al inicio.
- **C.** Pre y post con formularios distintos.

**Recomiendo B ahora, y C si Safety lo pide.**

- La regla federal habla del reporte al terminar el día y de la revisión antes de manejar.
- El ELD trae el tipo, y el aviso pide los dos.
- B cuesta un campo y un selector.
- C rompe la regla de un formulario activo por org y obliga a cambiar el editor.

#### D5 · ¿El chofer declara si es seguro manejar?

*E5.*

- **A.** No: el resultado sale de los defectos (como hoy, de forma implícita).
- **B.** Sí: al firmar, si hay defectos, elige "Safe to drive" o "Not safe to drive".
- **C.** Como B, más una marca "out of service" en cada defecto.

**Recomiendo B.**

- Es lo que pide el aviso ("Safe to Drive" o "Unsafe") y lo que guarda el ELD.
- Además da el único dato real de gravedad que podría usar el Dashboard.
- C le suma un paso al chofer en cada defecto, y se puede agregar después.

#### D6 · ¿Cómo se cierra un defecto y quién certifica la reparación?

*Antes de E3. El cierre a mano de la fase 1 existe en cualquier caso.*

- **A.** Solo a mano: un botón "Certify repair", con nombre (requiere `maint.edit`).
- **B.** Automático al completar la OT enlazada: certifica el mecánico de la OT y queda quién la completó. Sigue el cierre a mano "No repair needed" o "Duplicate", con nota.
- **C.** Como B, más la firma del mecánico al completar.

**Recomiendo B.**

- No le suma pasos al mecánico, que ya completa la OT.
- Deja registrado quién certificó y cuándo, en un evento que no se pisa.
- Cubre el caso "no hacía falta".
- C se agrega si un cliente lo pide para auditorías.

#### D7 · ¿El chofer revisa el DVIR anterior antes de inspeccionar?

*E5.*

- **A.** No (como hoy).
- **B.** Se le muestra el último DVIR de la unidad, con el estado de sus defectos, sin pedirle nada.
- **C.** Como B, y si el anterior tuvo defectos, el chofer marca "Reviewed", que queda en su DVIR.

**Recomiendo C.**

- Es la parte del circuito que hoy falta.
- Reusa la firma que ya existe.
- El chofer ve qué se reparó, así que re-reporta menos.

#### D9 · Sin ELD, ¿qué cuenta como "sin DVIR"?

*E4.*

- **A.** Las unidades asignadas en el roster de la app, en los días hábiles que configure el taller ("Assigned, no DVIR").
- **B.** Solo si hay evidencia de que la unidad se movió (una lectura de odómetro distinta).
- **C.** No medir "sin DVIR" sin ELD; mostrar solo los DVIR hechos.

**Recomiendo A.**

- B casi nunca tiene datos sin ELD: el odómetro sale del ELD o de cargas a mano.
- C deja al taller sin su métrica principal.
- A es honesta si la etiqueta dice que la unidad estaba asignada, no que rodó.

#### D11 · ¿Rigsmith marca como resuelto el defecto también en el ELD?

*E6.*

- **A.** No: Rigsmith solo lee el ELD, y lo que se resuelve en Rigsmith gana en Rigsmith.
- **B.** Sí: al certificar la reparación, Rigsmith lo marca resuelto en el ELD.

**Recomiendo A por ahora, y revisarlo después de E6.**

- Escribir en el ELD exige otro permiso del token y probarlo con una cuenta real.
- Si en D2 eliges que el DVIR se haga en el ELD, B gana valor, porque el chofer ve los pendientes en la app del ELD.

#### D13 · ¿Cómo se calcula "Fleet SAFE" y qué periodo se muestra?

*E4.*

- **A.** Como hoy: el promedio simple de los % diarios, en el mes del último bloque.
- **B.** Los DVIR seguros sobre el total, en el mes en curso, con un selector de mes.
- **C.** Los DVIR seguros sobre el total, en los últimos 30 días (ventana móvil).

**Recomiendo B en Compliance y C en el Dashboard, con etiquetas que lo digan ("· December" y "· 30 days").**

- Compliance es un reporte mensual con export, así que va por mes calendario.
- En el Dashboard, la ventana móvil evita que el número salte el día 1 de cada mes.
- Con DVIR todos los días, "el mes del último bloque" deja de tener sentido.
- El promedio simple pesa igual un día con 3 DVIR que uno con 80.
- El número va a cambiar, así que hay que avisarle al cliente. Los meses viejos se pueden seguir mostrando con su cálculo de siempre.

#### D14 · Sin HoS, ¿la columna Pre-trip del Excel usa la duración de la inspección de la app?

*E4.*

- **A.** No: la columna Pre-trip sale solo de HoS; sin HoS, queda como hoy.
- **B.** Sí, en la misma columna, con el mismo umbral de 15 min y los mismos avisos SHORT.
- **C.** Una columna aparte, "Inspection time", solo informativa, sin avisos.

**Recomiendo A ahora, y C si Safety la quiere.**

- Es otra medida: cuánto tardó el formulario, no el tiempo on duty que registra el chofer.
- Con el umbral de 15 min, muchas saldrían cortas, en rojo y con aviso SHORT a choferes que sí cumplieron.
- C cambia las columnas del Excel, que hoy se mantienen.

#### D15 · ¿Un DVIR que carga el taller en nombre de un chofer cuenta para ese chofer?

*E4.*

- **A.** Sí, igual que si lo hubiera hecho él, con la marca "Entered by", que se puede filtrar.
- **B.** Cuenta para la unidad, pero no para el chofer: el chofer sigue figurando sin DVIR.
- **C.** Cuenta para el chofer recién cuando Safety lo aprueba.

**Recomiendo B.**

- La regla pide el reporte del chofer.
- A permite cubrir a quien no inspeccionó.
- B mantiene honesta la cobertura de la unidad sin inflar la del chofer.
- C le suma una tarea diaria a Safety. Se puede agregar si un cliente lo pide.

#### D16 · ¿Los avisos NO DVIR pasan a leer la base de Rigsmith?

*E4.*

- **A.** Sí, al terminar E4: un chofer con DVIR en la app deja de recibir el aviso.
- **B.** No: siguen leyendo la fuente de hoy (la planilla en línea o su copia) hasta que el área de Safety del cliente cambie el proceso.
- **C.** Lo decide el setting de D2 en cada taller: si el DVIR se hace en Rigsmith, leen la base; si se hace en el ELD, la fuente de hoy.

**Recomiendo C, y que arranque como B en todos los talleres.**

- El aviso oficial le pide al chofer hacer el DVIR en la app del ELD.
- Con A, un chofer que solo hizo el walkaround deja de recibir el aviso aunque el proceso del cliente le exige el ELD.
- C ata los avisos a la misma decisión que dice dónde se hace el DVIR.

---

## 10. Riesgos

| # | Riesgo | Mitigación |
|---|---|---|
| R1 | **Los números cambian.** La fase 1 suma a "Open defects" los defectos de la app que nadie cerró. Con E4, sumar la app, cambiar el periodo y ponderar el % SAFE mueven el % SAFE y el NO DVIR que ve el cliente. | Fase 1: conteo previo por taller, aviso en pantalla y cierre por unidad (V5). E4: nota en pantalla y meses viejos intactos. |
| R2 | **Duplicados en la transición (E2).** Si el emparejamiento falla, los conteos se inflan. Los defectos en texto libre no se emparejan solos. | Emparejamiento por unidad, día y ventana, con el chofer solo para desempatar; archivo y ELD como un solo origen; "possible duplicate" con Merge; D2. |
| R3 | **Multi-tenant.** La credencial del ELD y el archivo de defectos son globales, y un taller sin ELD ve datos de demo. Guardar algo del ELD así copiaría datos entre talleres o guardaría datos inventados. | E1 antes de E2 y de E6, con la guarda del upsert. En la fase 1, la demo implícita se marca y no se suma. |
| R4 | **Registro alterable hasta las fases 2a y 2b.** Hoy se pueden agregar o borrar fotos (también la firma), quitar la firma del formulario, firmar por otro y enviar corridas ajenas. | Fases 2a y 2b, y D8. |
| R5 | **Sin backups automáticos.** La auditoría del repo ya lo marca (OPS-3), y las fotos están en el disco del server. Con la fusión, el DVIR firmado vive en Rigsmith: perder la base o la carpeta de fotos es perder registros que el cliente debe conservar. | Backups de la base y de `uploads/` antes de anunciar la fusión. |
| R6 | **Zona horaria.** El walkaround usa la hora del server, y el ELD, la de la flota. El relleno depende de la zona del server. | `fleet_tz` (V2), `signed_at` en UTC, verificar la zona del server antes del relleno de la fase 2a, y ventanas del ELD con la zona de la org (E2). |
| R7 | **Plan Basic.** El sitio vende DVIR en Basic, pero sin la app del chofer ese DVIR solo se hace desde la web. | D12 y, si eliges B, la fase 6. |
| R8 | **Proceso del cliente.** El aviso oficial manda a hacer el DVIR en la app del ELD, y los avisos leen la planilla, no la base. Cambiar el proceso lo tiene que aprobar el área de Safety del cliente. | D2 y D16: los avisos siguen con la fuente de hoy hasta que el cliente cambie el proceso. |
| R9 | **Cumplimiento incompleto.** Hasta E3 y E5 falta la certificación ligada a la OT, el formulario por defecto no cubre todas las partes que enumera la regla y no hay pre y post. Venderlo como DVIR completo antes de eso puede exponer al cliente. | No anunciarlo así hasta E5, y validar con Safety. Esto no es asesoría legal. |
| R10 | **Versiones viejas de la app.** No mandan tipo, tráiler, declaración ni revisión, y no conocen el submit idempotente. | Campos opcionales hasta exigir una versión mínima. El submit idempotente responde igual a cualquier versión. |
| R11 | **Sin conexión.** Las fotos se suben paso a paso, así que en un patio sin señal no se puede enviar. Si este es el DVIR oficial, el problema pesa más. | Una cola local, fuera de este plan. |
| R12 | **Relleno ambiguo.** Los defectos viejos del walkaround no guardan su corrida. | Enlace exacto por paso y por llanta; reparto por orden solo en empates, y la lista de esos casos. |
| R13 | **Conflictos con el ELD (E6).** Un defecto resuelto en Rigsmith puede seguir abierto en el ELD. | Gana Rigsmith, salvo que llegue un reporte posterior al cierre; D11. |
| R14 | **Roster doble.** El archivo global y el roster de la app pueden atribuir un NO DVIR a otro nombre. | Unificar en el roster de la app en E4. |
| R15 | **Alcance.** El documento de producto pone al DVIR como soporte, no como protagonista (`PRODUCT.md:13,20`). El riesgo es terminar construyendo un ELD. | La fusión se limita a las fases 1 a 5 (y la 6 si aplica). Cada extensión se aprueba aparte, y lo que no alimenta al taller (defecto → OT) queda fuera. |
| R16 | **Fotos perdidas al reimportar.** Hoy reimportar o borrar un día borra sus defectos, y sus fotos quedan huérfanas. | La guarda 409 desde la fase 1, y el upsert que conserva los ids en E2. |
| R17 | **El permiso nuevo deja gente afuera.** Con D8 = B, en una org con roles personalizados solo el admin podría hacer DVIR desde la web al desplegar. | La migración de la fase 3 da el permiso a los roles con `maint.edit` o `fleet.edit`, con su test y una nota en el changelog. |

---

## 11. Revisión del plan: qué se aplicó y qué no

Una revisión adversarial contrastó la versión anterior de esta propuesta con el código de la rama. Encontró 25 problemas: 3 de severidad alta, 13 de severidad media y 9 de severidad baja. Comprobé en el código los que cambian el plan, y sus referencias coinciden.

### 11.1 Dónde quedó cada hallazgo

| # | Hallazgo | Sev. | Dónde quedó |
|---|---|---|---|
| 1 | La fase 1 mostraba defectos que no se podían cerrar, sin agrupar re-reportes, y el texto del móvil desalentaba volver a reportar | Alta | Fase 1: cierre, reapertura y cierre por unidad (2.7), agrupación al leer (2.4), texto del móvil, conteo previo y aviso (V5) |
| 2 | E2 (antes fase 3) guardaba DVIR de la demo o de la credencial global | Alta | E1 antes de E2, guarda del upsert (2.6, regla 6) y demo marcada en la fase 1 |
| 3 | Reimportar borra defectos y deja fotos huérfanas | Alta | Guarda 409 en la fase 1 y upsert que conserva ids en E2 (2.6, regla 1); R16 |
| 4 | La firma no era obligatoria en el formulario | Media | Fase 2a (2.5), `dvir.signed` y su relleno (7.1) |
| 5 | Emparejamiento app ↔ ELD demasiado estricto | Media | E2 (2.6, reglas 3 y 5) |
| 6 | Archivo y ELD del mismo día contaban doble | Media | E2 (2.6, regla 2) |
| 7 | Tres reglas de números y avisos tomadas sin preguntar | Media | D14, D15 y D16; 3.2 y 3.6 ya no las dan por hechas |
| 8 | `dvir.inspect` dejaba sin walkaround a las orgs con roles propios | Media | Fase 3 (4.7), D8 y R17 |
| 9 | D12 B no tenía fase | Media | Fase 6 y D12 |
| 10 | La zona roja del perfil no se pintaba | Media | Fase 1 (traducción al leer) y fase 2a (categoría por paso y nuevo formato del detalle) |
| 11 | Faltaban paso, categoría y posición de llanta en el defecto | Media | Fase 2a (2.4) y relleno exacto (7.1) |
| 12 | Los hooks de la OT corrían fuera de la transacción y sin usuario | Media | E3 (2.7) y `defect_event` desde la fase 1 |
| 13 | El relleno de enlaces cerraba re-reportes posteriores | Media | E3 (7.1) |
| 14 | Los jobs de fondo no tienen tenant | Media | Abandono perezoso (2.5) y job por org en E4 (2.9) |
| 15 | El arreglo de `parse_signed_at` llegaba tarde | Media | Fase 1; las horas de los archivos, en E2 |
| 16 | El alcance superaba lo pedido | Media | Sección 8: la fusión en las fases 1 a 5 y seis extensiones aparte |
| 17 | Los estados en minúscula no entraban en KPIs ni filtros | Baja | Fase 1 (2.4) y su test |
| 18 | El submit no era idempotente | Baja | Fase 2a (2.5), fases 3 y 4 (pantallas) |
| 19 | Las fotos bloqueadas no tenían salida | Baja | "Redact" en la fase 2b (2.8) y backups (R5); ver 11.2 |
| 20 | La fase 2 estaba subestimada | Baja | Partida en 2a y 2b |
| 21 | No se sabía si una org importa del ELD | Baja | E2 (2.6, regla 7) |
| 22 | Los defectos del tráiler se pierden en un DVIR de camión y tráiler | Baja | Requisito previo de E2 (2.6) |
| 23 | Decisiones menores sin pasar por ti, y D13 sin ventana móvil | Baja | V1 a V5, y D13 opción C |
| 24 | Inconsistencias menores del texto | Baja | 1.5, 7.2 (permisos de `/api/dvirs`), 6.1 (llamada única exacta desde E6) y fase 1 (filtro de archivadas por nombre) |
| 25 | Un taller nuevo no tiene formulario hasta abrir Driver Workflows | Baja | Fase 1 (siembra) y fase 3 (texto del error) |

### 11.2 No aplicado, o aplicado con cambios

- **19, en parte.**
  - Sí: "Redact" con lápida, y los backups antes de anunciar la fusión.
  - No: una política de retención con borrado ni la compresión al subir.
  - Por qué: hoy no se borra nada, así que el mínimo de conservación que pide la regla se cumple con el bloqueo y los backups. Borrar fotos viejas es otra decisión, que no hace falta para la fusión. La compresión ahorra disco, pero no cambia nada de lo que hace la fusión; conviene verla junto con los backups.
- **4, con un cambio.** La revisión pedía exactamente un paso de firma; aquí es al menos uno obligatorio. Así no se rompen formularios que ya tengan dos firmas (por ejemplo, chofer y mecánico). `signed` exige todas las firmas obligatorias, que es lo que el submit ya valida hoy.
- **10, con un cambio.** Las etiquetas de los defectos viejos se traducen al leer, sin reescribir lo guardado: es un registro y no conviene tocarlo.
- **16, con un cambio.** La revisión proponía como fusión solo el arreglo de defectos, el registro, la web y el móvil. Aquí la fusión también incluye la tarjeta del Dashboard, en su versión aproximada: la tarjeta del prototipo parte los defectos en DVIR y Walkaround, que es justo la división que el pedido elimina. Cuesta 1 o 2 días.
- **1, una alternativa queda como opción.** La revisión también ofrecía mostrar solo los defectos de los últimos N días. Quedó como opción B de V5; recomiendo mostrarlos todos, porque esconderlos puede esconder un problema de seguridad.
- **3, una de dos alternativas.** Para el periodo anterior a E2, la revisión ofrecía devolver 409 o conservar los defectos con fotos. Elegí el 409: es más simple y no deja datos a medias. Conservarlos bien es justo el upsert de E2.
- **12, con un cambio de diseño.** La revisión proponía `defect_event` para E3. Aquí nace en la fase 1, porque el cierre a mano llega ahí y ya necesita guardar quién cerró y por qué. En los defectos de la app, las columnas `reports` y `last_reported_at` de la versión anterior se reemplazan por la agrupación al leer, para que cada DVIR conserve sus propias filas de defecto. Los del ELD sí guardan `reports` (E6), porque ya llegan agrupados.

---

## Anexo · Evidencia principal

| Tema | Dónde |
|---|---|
| Menú y ruteo | `frontend/src/App.tsx:61-70` y `630-641`; estado de la sección en `216` y `242` |
| Modelos | `backend/app/db.py`: `ReportBlock` 57-74 (cascada 71-74), `BlockDriver` 77-85, `Defect` 88-112, `WorkOrder` 142-206, `EvidencePhoto` 433-459 (sin FK), `Walkaround` 808-831, `WalkaroundStep` 834-850, `WalkaroundTire` 853-871 |
| Funciones del panel DVIR | `backend/app/db.py`: `save_block` 1323-1374, `missing_drivers` 1420-1447, `month_summary` 1450-1473, `list_defects` 1476-1504, `trends` 1507-1534, `driver_history` 1537-1577 |
| Submit del walkaround | `backend/app/core/walkarounds.py:243-347` (ya enviada 250-251, defecto 289-298, detalle con raya larga 322, sello 329-331); arranque 100-125 (error sin formulario 114-117); firma 221-223; llantas 230-240 |
| Formulario | `backend/app/core/workflows.py`: por defecto 38-44, `_clean_steps` 63-81, `ensure_default` 83-101, `active_workflow` 187-192; siembra en `backend/app/api/routes.py:2691-2696` |
| Defectos abiertos y estadísticas | `backend/app/api/routes.py:398-477` (filtro de archivadas por id del ELD en 415 y 450) |
| Escrituras sobre defectos | `backend/app/api/routes.py:2450-2455` (borrar bloque) y `2607-2619` (fotos) |
| Import del ELD y por archivos | `backend/app/api/routes.py:323-366` (`save_block` en 358) y `203-292` |
| Fleet y auto-archivo | `backend/app/api/routes.py:2006-2059` |
| Rutas del walkaround (web y móvil) | `backend/app/api/routes.py:2784-2818` y `3079-3143`; borrar foto 2646-2650 |
| Permisos por ruta | `backend/app/main.py:135-219` (`/api/dvir` en 195; `/api/defects` en 203; walkaround abierto en 209; solo admin en 219); app del chofer por plan en 121 |
| Permisos por org | `backend/app/core/permissions.py`: matriz por defecto 43-55, `role_scope` autoritativo 78-100 |
| Planes | `backend/app/core/plans.py:55-76`; `backend/app/core/driver_invites.py:74,166-174`; `website/src/pricing/Plans.tsx:40-63` |
| Motor del reporte | `backend/app/core/engine.py:42-56` (umbral), `71-82` (fechas), `188-192` (estado más reciente), `202-207` (Pre-trip), `217-325` (reporte), `361-381` (métricas), `389-424` (defectos) |
| ELD: demo, normalización, día de flota y defectos | `core/<eld>.py:31-34` (demo), `164-166` (`is_available`), `297-368` (abiertos agrupados), `647-650` (estados), `653-667` (zona Central), `684-690` (empresa por prefijo), `723-753` (defectos del DVIR) |
| Secretos | `backend/app/core/secretstore.py:12-15` |
| Demo explícita como precedente | `backend/app/core/reefer.py:34-46`; `backend/app/core/alerts.py:241-246` |
| Jobs y tenant | `backend/app/core/alerts.py:435-453`; `backend/app/db.py:920-946` |
| Defecto → OT | `frontend/src/components/UnitDrawer.tsx:70-91` y `110-119`; `backend/app/core/workorders.py:13` (retroceder), `164-222` (crear), `225-345` (estados y hooks; commit en 308) |
| Zonas del diagrama | `frontend/src/defectGroups.ts:10-13`; `frontend/src/truckZones.ts:54-101`; `frontend/src/views/UnitProfilePage.tsx:195-198` |
| Estados en la web | `frontend/src/views/DefectsPage.tsx:35`, `231-233` (texto de la evidencia) y `355-368`; `frontend/src/api.ts:269-285` |
| Portal del chofer | `backend/app/core/driver_portal.py:171-266` (abiertos 185-197; fotos solo en corrida abierta 257-266) |
| Móvil | `mobile/src/app/(app)/inspect.tsx:143-159` (submit) y `163-253`; `mobile/src/components/DriverHome.tsx:109-118` y `333` |
| Evidencia | `backend/app/core/evidence.py:46` (12 MB por foto) |
| Producto y auditoría | `PRODUCT.md:13,20`; `docs/AUDITORIA.md` (OPS-3, backups; ARCH-1, loop de fondo) |
