# App móvil (iOS / Android) para talleres y choferes

Propuesta y punto de partida. Escrita el 2026-12-01 junto con el esqueleto de
`mobile/`. Los nombres de empresas de los ejemplos son **ficticios** (el repo
es público): el taller *Brazos Diesel Works* y el carrier *Summit Freight* (el
mismo de los datos demo).

> **Estado (v2.23.0):** implementado A + B con las decisiones del dueño del
> 2026-12-01: el taller genera los códigos y los comparte (Twilio es
> opcional), una cuenta por chofer con varios talleres, la app de chofer en
> Fleet y Premium. §4 y §5 describen lo que quedó; §8, lo que sigue abierto.

---

## 1. El escenario

Un carrier (Summit Freight) tiene su propio taller (Brazos Diesel Works).
**El taller es el cliente de Rigsmith y el que paga**: es la *organización*
de la app. Los choferes del carrier llevan los camiones a ese taller. Lo que
el chofer necesita en el teléfono es poco y concreto:

1. **Reportar problemas** de su unidad (el walkaround con fotos y el mapa de
   llantas que ya existe en la web, v2.16 y v2.21).
2. **Ver el schedule** de su unidad: próximos PM e inspecciones DOT.
3. **Recibir alertas**: "tu camión tiene el PM vencido en 300 mi", "tu
   defecto pasó a la orden #1042", avisos del taller.

En el modelo actual ya encaja casi todo: la organización es el taller; el
carrier es una `company` dentro de ella (un taller que atiende a varias
flotas tiene varias companies); el roster de choferes (`tms_driver`) ya
asigna camión y tráiler a cada chofer. **Lo que falta es que el chofer tenga
una identidad en la app**: hoy el walkaround pide el nombre del chofer como
texto libre y los usuarios (`user`) son solo personal del taller.

---

## 2. Qué hace cada tipo de usuario en la app

| | Personal del taller (admin, dispatcher, mechanic…) | Chofer (rol nuevo `driver`) |
|---|---|---|
| Entra con | usuario y contraseña (los mismos de la web) | su teléfono (código por SMS), tras ser invitado |
| Ve | toda la flota de su organización, según su rol | **solo las unidades que tiene asignadas** en el roster |
| Puede | lo mismo que en la web, en formato móvil (defectos, órdenes, PM) | hacer el walkaround de su unidad, reportar un problema con fotos, ver el schedule de PM y sus alertas, ver en qué quedó lo que reportó |
| No puede | — | ver costos, facturas, otras unidades ni datos de otros choferes |

El chofer no paga y no cuenta como asiento: el sitio promete usuarios
ilimitados en todos los planes.

---

## 3. Propuestas para invitar a un chofer

Las tres terminan igual: un registro de **invitación** que, al aceptarse, crea
el usuario `driver` en la organización del taller y lo liga al chofer del
roster (y por ende a sus unidades).

> Así se propusieron. Lo implementado (§5) cambió con las decisiones del
> dueño: en A el SMS con link pasó a ser un **código que el taller comparte**
> (WhatsApp, mensajes, email; o SMS si hay Twilio), y el chofer tiene **una
> cuenta para todos sus talleres** (§4).

### Propuesta A — Invitación por SMS con link (recomendada como camino principal)

El taller invita desde la web, chofer por chofer o en bloque desde el roster.
El roster ya tiene los choferes que vienen del ELD, con su teléfono cuando el
ELD lo trae.

1. En **Settings → Driver roster**, el taller toca **Invite to the app** en un
   chofer (o **Invite all** para los que tienen teléfono).
2. Rigsmith manda un SMS: *"Brazos Diesel Works te invitó a Rigsmith para
   reportar problemas de tu unidad y ver tus PM. Instala la app: <link>"*. El
   link abre la app si ya está instalada o lleva a la tienda.
3. El chofer abre la app desde el link: la invitación ya viene adentro. Solo
   confirma su número con un **código de 6 dígitos por SMS**.
4. Entra directo a **su** unidad. El taller ve la invitación como *Accepted*.

- **A favor:** casi cero fricción para el chofer (no escribe nada salvo el
  código); el taller controla quién entra; sirve para dar de alta una flota
  entera de una vez desde el roster del ELD.
- **En contra:** necesita un proveedor de SMS (el código ya tiene Twilio en
  `core/sms_service.py`, hoy en modo simulado). En EE. UU. hay que registrar
  la marca y la campaña **A2P 10DLC** antes de mandar SMS a escala (costo y
  trámite de alta; pregunta para el dueño). También pide links universales
  (un dominio propio, ver §8).

### Propuesta B — Código o QR del taller, con aprobación (recomendada como respaldo)

1. El taller tiene un **código de invitación** visible en la web (por ejemplo
   `BRZS-4821`) y un **QR** para imprimir y pegar en el mostrador del taller.
2. El chofer instala la app, toca **Join a shop** y escribe el código (o
   escanea el QR). Pone su nombre y su teléfono, y lo verifica con SMS.
3. La solicitud queda **pendiente**: el taller la aprueba en la web y elige a
   qué chofer del roster corresponde (con sugerencia por nombre o teléfono).
4. Aprobado, el chofer ve su unidad.

- **A favor:** no depende de que el roster tenga el teléfono; sirve para el
  chofer que llega al taller sin invitación (walk-in) y para choferes de
  otras flotas que el taller atiende.
- **En contra:** un paso manual de aprobación para el taller, y el código
  puede circular: por eso la aprobación es obligatoria y el código se puede
  rotar.

### Propuesta C — El taller crea usuario y PIN (sin SMS)

El taller da de alta al chofer con un usuario y un PIN de 6 dígitos y se los
pasa en persona. Es como lo hacen muchas apps de ELD.

- **A favor:** cero costo de SMS y nada que registrar; funciona hoy con el
  modelo de usuarios actual.
- **En contra:** credenciales que pasan de mano en mano, PIN olvidados que
  vuelven al taller, y un chofer que cambia de teléfono depende del taller.
  **No recomendada** salvo como plan de emergencia.

### Recomendación

**A como camino principal y B como respaldo, sobre la misma tabla de
invitaciones.** El chofer vive en su teléfono y no en el email, así que la
verificación por SMS es lo natural. A cubre el alta masiva desde el roster y
B el caso de quien no está en el roster o no tiene teléfono cargado. C queda
descartada por seguridad.

```mermaid
sequenceDiagram
    participant T as Taller (web)
    participant R as Rigsmith API
    participant S as SMS (Twilio)
    participant C as Chofer (app)
    T->>R: POST /api/driver-app/invites {roster_name, phone}
    R->>R: crea invitación (token guardado como HMAC, vence en 7 días)
    R->>S: SMS con link rigsmith://join?t=… (o el link universal)
    S-->>C: SMS
    C->>R: POST /api/driver/join {t, phone}
    R->>S: código de 6 dígitos
    C->>R: POST /api/driver/verify {phone, code}
    R->>R: crea usuario driver, lo liga al roster, marca la invitación como aceptada
    R-->>C: sesión (Bearer) + sus unidades
```

---

## 4. Identidad del chofer: una cuenta por persona, varios talleres

Decisión del dueño (2026-12-01): **el chofer tiene una cuenta y puede estar
en más de un taller que use Rigsmith** (el owner-operator que lleva su camión
a dos talleres, o el chofer que maneja para dos empresas).

- **La cuenta** (`driver_account`) es la persona: una por teléfono, con su
  propia sesión. No pertenece a ningún taller.
- **Cada taller es una membresía:** una fila `user` con rol `driver` por
  cuenta y taller, con el chofer del roster que representa ahí. El
  aislamiento por organización sigue igual: cada request del chofer elige un
  taller (header `X-Rigsmith-Shop`) y ve solo lo de ese taller.
- Desconectar en un taller saca al chofer de ese taller; sus otros talleres
  siguen igual. El chofer también puede dejar un taller él mismo.

---

## 5. Modelo de datos y API (implementado en v2.23)

**Tablas** (migración Alembic `e1f2a3b4c5d6`)

- `driver_account`: el teléfono (E.164, único), el nombre, si el número se
  verificó por SMS, `token_version` (sesión) y la última actividad.
- `user`: columnas nuevas `driver_account_id` (la cuenta, para las filas con
  rol `driver`) y `driver_key` (el chofer del roster que representa:
  `tms_driver.name` en el roster de ese taller, de donde salen su camión y
  su tráiler; vacío mientras espera aprobación). Índice único por cuenta y
  taller. Rol nuevo `driver`, sin scopes: no aparece en *Settings → Users*
  ni en la matriz de permisos, no se crea ni se edita desde ahí y **no
  inicia sesión** (el chofer entra con su cuenta).
- `driver_invite` (org-scoped): `kind` `invite` (A: código de un solo uso
  para un chofer del roster; acá solo su HMAC) o `request` (B: pedido con el
  código del taller). `status`: invitación `pending` → `accepted` |
  `revoked`; pedido `waiting` → `accepted` | `rejected` | `revoked`.
- `driver_otp`: códigos SMS pendientes (solo con Twilio), como HMAC, con
  vencimiento e intentos.
- `walkaround.user_id`: quién arrancó la corrida (el chofer solo ve y envía
  las suyas).
- El código del taller vive en `org_setting` (`driver_join`: código y si
  acepta pedidos). Formato `BRAZ-7K4QM`: las primeras letras del taller y 5
  caracteres sin 0/O ni 1/I. Los de invitación tienen 8 (`K7QM-4XPA`).

**Rutas**

| Quién | Ruta | Qué hace |
|---|---|---|
| Chofer (sin sesión) | `GET /api/driver/config` | si el server tiene SMS |
| Chofer (sin sesión) | `POST /api/driver/join` | `{code, phone, name?}` con un código de invitación o del taller (`name` solo con el del taller). Sin SMS → la sesión; con SMS → manda el código de 6 dígitos |
| Chofer (sin sesión) | `POST /api/driver/login` | `{phone}`: entrar solo con el número (necesita SMS) |
| Chofer (sin sesión) | `POST /api/driver/verify` | `{phone, code}` → la sesión |
| Chofer | `GET /api/me` | la cuenta, sus talleres y, del elegido, su estado y sus unidades (+ token renovado) |
| Chofer | `POST /api/me/shops` · `POST /api/me/shops/{id}/leave` | sumar un taller con un código · dejar un taller |
| Chofer (taller elegido) | `GET /api/me/units/{unit}` | diagrama y llantas, PM y DOT, problemas abiertos y órdenes en el taller (solo para ver; sin costos) |
| Chofer (taller elegido) | `GET/POST /api/me/walkarounds` · `GET /api/me/walkarounds/{id}` · `POST /api/me/walkarounds/{id}/submit` · `POST /api/me/walksteps/{id}/photos` | su historial e inspeccionar **sus** unidades |
| Taller | `GET /api/driver-app` | código del taller, códigos sin usar, pedidos por aprobar y choferes conectados |
| Taller (`tms.edit`) | `POST /api/driver-app/invites` | código de un solo uso para un chofer del roster, con el mensaje para compartir; con `send_sms` (y Twilio), además por SMS |
| Taller (`tms.edit`) | `POST /api/driver-app/invites/{id}/approve` · `/decline` | aprueba un pedido emparejándolo con el roster (si ese chofer ya está conectado en otro teléfono responde 409 `roster_connected` sin cambiar nada; con `replace: true` lo desconecta), rechaza o cancela |
| Taller (`tms.edit`) | `POST /api/driver-app/drivers/{id}/disconnect` | saca al chofer de este taller |
| Taller (`tms.edit`) | `POST /api/driver-app/join-code` | apaga/prende el código o lo cambia por uno nuevo |

Todo `/api/driver-app*` y lo del taller elegido en `/api/me/*` exige el plan
**Fleet o Premium** (403 `plan_required`).

**Seguridad**

- La sesión del chofer es de su cuenta y solo sirve en `/api/me/*`: el resto
  de la API le responde 403 (`code: driver_only`), lectura incluida. Dentro,
  todo se acota al taller elegido, a sus unidades asignadas y a sus
  walkarounds.
- Códigos de invitación y SMS guardados como HMAC con el secreto de firma.
  Invitación: 8 caracteres (40 bits), un solo uso, 7 días.
- **Un código de un taller da acceso a los datos de ese taller y nada más.**
  Con SMS, entrar con un código además verifica el número (la cuenta es de
  quien tiene el teléfono). Sin SMS, el código del taller (público) no abre
  una cuenta que ya está en algún taller; una invitación sí, pero solo con
  ese taller: los otros talleres de la cuenta se desconectan en ese teléfono
  y el chofer los vuelve a sumar con un código de cada uno. Así se recupera
  quien cambió de teléfono, y lo peor que puede hacer un código ajeno es
  obligar al chofer a pedir códigos de nuevo.
- Un teléfono a la vez: cada inicio de sesión nuevo (código o SMS) cierra la
  sesión de los demás teléfonos. La sesión dura 180 días y se renueva cada
  vez que el chofer abre la app.
- Código SMS de 6 dígitos, 10 minutos, 5 intentos. Pedir códigos: 3 por
  teléfono y 10 por IP cada 10 minutos; probar códigos: 10 por teléfono y 20
  por IP; sumar talleres con sesión: 10 por cuenta (`SEC3_DRIVER_*`). Los
  SMS solo van a números de EE. UU. y Canadá.
- Entrar solo con el número no revela si es chofer de algún taller (misma
  respuesta y, si no hay cuenta, no sale SMS).
- Un chofer del roster tiene una sola cuenta conectada: si otra cuenta entra
  como ese chofer (teléfono nuevo), la vieja deja ese taller.
- Teléfonos enmascarados en la tarjeta del taller para quien no tiene
  `pii.view`.

**Configuración**

- `FLEET_DRIVER_APP_LINK`: base del link que abre la app con el código
  cargado (por defecto `rigsmith://join`, que WhatsApp y la app de mensajes
  no abren: por eso el mensaje para compartir solo lo incluye si es https).
- `FLEET_DRIVER_INVITE_RETENTION_DAYS`: días hasta borrar las invitaciones y
  los pedidos cerrados (90 por defecto; 0 = nunca). La purga corre cada 6
  horas.
- Twilio (*Integrations*): sin configurar, o en `dry_run`, la app funciona
  solo con códigos que el taller comparte.

---

## 6. Planes

Decisión del dueño (2026-12-01): **la app de chofer viene en Fleet y
Premium** (función `driver_app` de `core/plans.py`). En Basic, *Settings →
Driver app* muestra el aviso del plan, el taller no genera códigos, nadie
entra con su código y la app del chofer muestra ese taller como "no
disponible" (sus otros talleres siguen igual).

---

## 7. Estado de `mobile/`

- **Stack:** Expo SDK 58 + Expo Router + TypeScript. Es React como la web, con
  un solo código para iOS y Android; los builds y la publicación en las
  tiendas se hacen en la nube con EAS, sin Xcode ni Android Studio.
- **Personal del taller** (usuario y contraseña de la web): elige cualquier
  unidad de la flota, ve su diagrama y su PM e inspecciona. Con permiso de
  roster, desde *Account → Invite drivers* genera el código de un chofer y lo
  manda con la hoja de compartir del teléfono, comparte el código del taller
  y aprueba o rechaza pedidos.
- **Chofer** (sin contraseña): entra con el código que le mandó su taller
  (con el del taller, queda esperando aprobación); con SMS en el server,
  confirma su número y puede entrar solo con él. Una cuenta para todos sus
  talleres: arriba de *My unit* elige el taller y abajo suma otro. Ve **sus**
  unidades (camión y tráiler del roster) con el diagrama y la última
  calificación de cada llanta, el próximo PM, la inspección DOT, las órdenes
  abiertas en el taller (solo para ver) y los problemas ya reportados, e
  inspecciona sus unidades.
- **Cómo correrla:** ver `mobile/README.md` (Expo Go en el teléfono contra el
  backend local o el del VPS).

## 8. Preguntas para el dueño

Decididas (2026-12-01): A + B; la app de chofer en Fleet y Premium; códigos
para compartir además de Twilio; el chofer ve las órdenes de su unidad sin
poder editarlas; una cuenta con varios talleres; las invitaciones cerradas se
borran.

Abiertas:

1. **Dominio** para los links universales (`app.rigsmith.com/join`): el mismo
   pendiente del sitio (§19, punto 10 de la spec web). Hasta entonces el
   chofer escribe el código en la app.
2. **Retención:** ¿90 días está bien para borrar las invitaciones cerradas?
3. **Twilio:** ¿cuenta de Rigsmith con el registro A2P 10DLC, o una por
   taller?
4. **Cuentas de desarrollador:** Apple Developer (USD 99/año) y Google Play
   (USD 25 una vez), a nombre de la empresa.
