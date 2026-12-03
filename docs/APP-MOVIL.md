# App móvil (iOS / Android) para talleres y choferes

Propuesta y punto de partida. Escrita el 2026-12-01 junto con el esqueleto de
`mobile/`. Los nombres de empresas de los ejemplos son **ficticios** (el repo
es público): el taller *Brazos Diesel Works* y el carrier *Summit Freight* (el
mismo de los datos demo).

> **Qué decide el dueño:** cuál de las propuestas de invitación (§3), si la
> app de chofer entra en todos los planes (§6) y las preguntas abiertas (§8).
> El esqueleto de `mobile/` no depende de esa decisión: el login de personal
> del taller ya funciona contra la API actual y la pantalla "Join a shop" está
> armada para la propuesta recomendada, con el backend pendiente.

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
    T->>R: POST /api/driver-invites {roster_name, phone}
    R->>R: crea invitación (token de un solo uso, vence en 7 días)
    R->>S: SMS con link https://app/join?t=…
    S-->>C: SMS
    C->>R: POST /api/driver/join {token, phone}
    R->>S: código de 6 dígitos
    C->>R: POST /api/driver/verify {phone, code}
    R->>R: crea usuario driver, lo liga al roster, marca la invitación como aceptada
    R-->>C: sesión (Bearer) + sus unidades
```

---

## 4. Identidad del chofer: una cuenta por taller (ahora) y una por persona (después)

- **Ahora:** el chofer es un `user` con rol `driver` **dentro de la
  organización del taller** (como el resto de los usuarios). Es el cambio más
  chico: el aislamiento por organización, el RBAC y la revocación de sesión
  (`token_version`) ya existen. Si el chofer se va de la empresa, el taller
  lo desactiva y su historial queda con el taller.
- **Después (si hace falta):** una identidad por persona (el teléfono
  verificado) con **membresías** a varias organizaciones, para el
  owner-operator que trabaja con dos talleres o el chofer que cambia de
  empresa. Guardar el teléfono en E.164 desde el día uno deja ese camino
  abierto sin migrar cuentas.

---

## 5. Modelo de datos y API (boceto para cuando se elija la propuesta)

**Tablas**

- `driver_invite` (org-scoped): `id`, `roster_name` (clave del chofer en
  `tms_driver`), `phone` (E.164), `channel` (`sms` | `code`), `token_hash`
  (sha256 del token del link; nunca el token en claro), `status` (`pending` |
  `accepted` | `revoked` | `expired`), `created_by`, `created_at`,
  `expires_at` (7 días), `accepted_user_id`.
- `org_join_code` (propuesta B): un código por organización, rotable, más la
  cola de solicitudes pendientes de aprobar.
- `user`: columnas nuevas `phone` y `driver_key` (el chofer del roster al que
  representa). Rol nuevo `driver` en `core/permissions.py`, sin scopes de
  escritura salvo el walkaround y los reportes de **sus** unidades.

**Endpoints**

| Quién | Ruta | Qué hace |
|---|---|---|
| Taller | `POST /api/driver-invites` | invita (uno o varios del roster); manda el SMS |
| Taller | `GET /api/driver-invites` · `DELETE /api/driver-invites/{id}` | ver y revocar |
| Chofer (sin sesión) | `POST /api/driver/join` | token del link o código del taller + teléfono → manda el código por SMS |
| Chofer (sin sesión) | `POST /api/driver/verify` | teléfono + código → crea el usuario y devuelve la sesión (Bearer) |
| Chofer | `GET /api/me/units` · `GET /api/me/schedule` · `GET /api/me/alerts` | sus unidades, sus PM y DOT, sus alertas |

**Seguridad:** token del link de un solo uso y con vencimiento, guardado
hasheado; código SMS de 6 dígitos, válido 10 minutos y con rate limit (el de
SEC-3 ya existe); la app guarda la sesión en el llavero del teléfono
(SecureStore); desactivar al chofer o cambiarle el teléfono revoca sus
sesiones; cada invitación deja auditoría de quién invitó a quién. El
middleware tiene que filtrar por **unidades asignadas** todo lo que pide un
`driver`, no solo por organización.

---

## 6. Planes

El chofer es un usuario más: entra en **todos los planes** (usuarios
ilimitados). Lo que trae la app al chofer sale de lo que ya trae el plan del
taller:

- walkaround, reporte de problemas y schedule de PM y DOT: **todos** (Basic ya
  incluye DVIR y PM/DOT);
- **avisos a choferes** (notificaciones push del taller): **Fleet y Premium**
  (es la función `driver_notices` de v2.20).

Pendiente de confirmar por el dueño.

---

## 7. Estado de `mobile/` (este PR)

- **Stack:** Expo SDK 58 + Expo Router + TypeScript. Es React como la web, con
  un solo código para iOS y Android; los builds y la publicación en las
  tiendas se hacen en la nube con EAS, sin Xcode ni Android Studio.
- **Funciona contra la API actual:**
  - login del personal del taller (Bearer, guardado en SecureStore);
  - elegir unidad y ver su diagrama con la última calificación de cada llanta
    (la geometría es la misma de la web: `frontend/src/unitGeometry.ts`);
  - próximo PM de la unidad;
  - walkaround completo: mapa de llantas, checks, fotos con la cámara,
    lectura de odómetro y firma.
- **Armado, con backend pendiente:** pantalla *Join a shop* (código o link de
  invitación + teléfono + código SMS) según la propuesta recomendada.
- **Cómo correrla:** ver `mobile/README.md` (Expo Go en el teléfono contra el
  backend local o el del VPS).

## 8. Preguntas abiertas para el dueño

1. ¿Propuesta A + B, como se recomienda? ¿O arrancar con B sola (sin SMS
   masivo) para no depender del registro A2P 10DLC?
2. **SMS:** ¿cuenta de Twilio propia de Rigsmith con la marca registrada? ¿O
   cada taller con la suya?
3. **Dominio** para los links universales (`app.rigsmith.com/join`): el mismo
   pendiente del sitio (§19, punto 10 de la spec web).
4. ¿El chofer puede pertenecer a más de un taller desde el inicio (identidad
   por persona) o alcanza con una cuenta por taller (§4)?
5. ¿El chofer ve el estado de la orden que nació de su reporte ("tu defecto
   pasó a la orden #1042, en progreso")? Ayuda a que siga reportando, pero
   expone tiempos del taller.
6. **Cuentas de desarrollador:** Apple Developer (USD 99/año) y Google Play
   (USD 25 una vez), a nombre de la empresa.
