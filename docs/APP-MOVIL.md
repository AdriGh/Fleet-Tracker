# App móvil (iOS / Android) para talleres y choferes

Propuesta y punto de partida. Escrita el 2026-12-01 junto con el esqueleto de
`mobile/`. Los nombres de empresas de los ejemplos son **ficticios** (el repo
es público): el taller *Brazos Diesel Works* y el carrier *Summit Freight* (el
mismo de los datos demo).

> **Estado (v2.23.0):** el dueño eligió **A + B** y están implementadas:
> backend, tarjeta *Settings → Driver app* en la web y la app móvil con el
> chofer real. §5 describe lo que quedó (tablas, rutas y seguridad). Siguen
> abiertas: si la app de chofer entra en todos los planes (§6) y las
> preguntas de §8.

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

## 5. Modelo de datos y API (implementado en v2.23)

**Tablas** (migración Alembic `e1f2a3b4c5d6`)

- `user`: columnas nuevas `phone` (E.164, verificado por SMS) y `driver_key`
  (el chofer del roster al que representa: `tms_driver.name`, de donde salen
  su camión y su tráiler). Rol nuevo `driver`, sin scopes: no aparece en
  *Settings → Users* ni en la matriz de permisos y no se crea ni se edita
  desde ahí. No tiene contraseña usable: solo entra por SMS.
- `driver_invite` (org-scoped), una tabla para los tres casos (`kind`):
  `link` (A), `code` (pedido con el código del taller, B) y `login` (volver
  a entrar). Guarda el teléfono, el nombre, el HMAC del token del link y el
  del código SMS (vencimiento e intentos), quién invitó y el usuario que
  resultó. `status`: `pending` → (`verified`, solo B: espera aprobación) →
  `accepted` | `revoked` | `rejected`.
- `walkaround.user_id`: quién arrancó la corrida (el chofer solo ve y envía
  las suyas).
- El código del taller vive en `org_setting` (`driver_join`: código y si
  acepta pedidos). Formato `BRAZ-7K4QM`: las primeras letras del taller y 5
  caracteres sin 0/O ni 1/I.

**Rutas**

| Quién | Ruta | Qué hace |
|---|---|---|
| Chofer (sin sesión) | `POST /api/driver/join` | `{phone, t}` (link), `{phone, code, name}` (código del taller) o `{phone}` (invitación sin abrir o volver a entrar) → manda el código por SMS |
| Chofer (sin sesión) | `POST /api/driver/verify` | `{phone, code}` → sesión (Bearer) + `status` (`active` o `pending_approval`) |
| Chofer | `GET /api/me` | su taller, su estado y sus unidades |
| Chofer | `GET /api/me/units/{unit}` | diagrama y llantas, PM y DOT, problemas abiertos y órdenes en el taller (sin costos) |
| Chofer | `GET/POST /api/me/walkarounds` · `GET /api/me/walkarounds/{id}` · `POST /api/me/walkarounds/{id}/submit` · `POST /api/me/walksteps/{id}/photos` | su historial e inspeccionar **sus** unidades |
| Taller | `GET /api/driver-app` | código del taller, links pendientes, pedidos por aprobar y choferes conectados |
| Taller (`tms.edit`) | `POST /api/driver-app/invites` | invita a un chofer del roster (sin teléfono = el del roster) |
| Taller (`tms.edit`) | `POST /api/driver-app/invites/{id}/approve` · `/decline` | aprueba un pedido emparejándolo con el roster, rechaza o cancela |
| Taller (`tms.edit`) | `POST /api/driver-app/drivers/{id}/disconnect` | desconecta al chofer (su sesión muere en el acto) |
| Taller (`tms.edit`) | `POST /api/driver-app/join-code` | apaga/prende el código o lo cambia por uno nuevo |

**Seguridad**

- El middleware deja al rol `driver` **solo** `/api/me/*`: el resto de la API
  le responde 403 (`code: driver_only`), lectura incluida. Dentro de
  `/api/me/*` todo se acota a sus unidades asignadas y a sus walkarounds.
- Token del link y código SMS guardados como HMAC con el secreto de firma.
  El link solo sirve con el teléfono al que se mandó.
- Código SMS de 6 dígitos, 10 minutos, 5 intentos (después hay que pedir
  otro). Pedir códigos: 3 por teléfono y 10 por IP cada 10 minutos; probar
  códigos: 10 por teléfono y 20 por IP (`SEC3_DRIVER_*` para ajustarlos).
- Entrar solo con el número no revela si es chofer de algún taller (misma
  respuesta y, si no hay cuenta, no sale SMS).
- Un teléfono por chofer del roster: invitar al mismo chofer con un número
  nuevo desconecta el viejo cuando el nuevo acepta. Desconectar o rechazar
  sube `token_version`: la sesión del teléfono muere en el acto.
- Teléfonos enmascarados en la tarjeta del taller para quien no tiene
  `pii.view`.
- Con Twilio sin configurar (o en `dry_run`) los SMS no salen: el texto va al
  log del server, para probar en desarrollo.

**Configuración:** `FLEET_DRIVER_APP_LINK` (base del link del SMS; por
defecto `rigsmith://join`, el deep link de la app; en producción conviene un
link universal https).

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

## 7. Estado de `mobile/`

- **Stack:** Expo SDK 58 + Expo Router + TypeScript. Es React como la web, con
  un solo código para iOS y Android; los builds y la publicación en las
  tiendas se hacen en la nube con EAS, sin Xcode ni Android Studio.
- **Personal del taller** (usuario y contraseña de la web): elige cualquier
  unidad de la flota, ve su diagrama y su PM e inspecciona.
- **Chofer** (v2.23, sin contraseña): entra con el link del SMS, con el código
  del taller (queda esperando aprobación) o solo con su número. Ve **sus**
  unidades (camión y tráiler del roster) con el diagrama y la última
  calificación de cada llanta, el próximo PM, la inspección DOT, las órdenes
  abiertas en el taller y los problemas ya reportados, e inspecciona sus
  unidades. Si el taller lo desconecta, la app cierra la sesión sola.
- **Cómo correrla:** ver `mobile/README.md` (Expo Go en el teléfono contra el
  backend local o el del VPS).

## 8. Preguntas abiertas para el dueño

1. ~~¿Propuesta A + B?~~ Decidido: A + B (implementado en v2.23).
2. **SMS:** ¿cuenta de Twilio propia de Rigsmith con la marca registrada? ¿O
   cada taller con la suya?
3. **Dominio** para los links universales (`app.rigsmith.com/join`): el mismo
   pendiente del sitio (§19, punto 10 de la spec web).
4. ¿El chofer puede pertenecer a más de un taller desde el inicio (identidad
   por persona) o alcanza con una cuenta por taller (§4)?
5. ¿El chofer ve el estado de la orden que nació de su reporte ("tu defecto
   pasó a la orden #1042, en progreso")? Ayuda a que siga reportando, pero
   expone tiempos del taller. **En v2.23** la ficha de su unidad muestra las
   órdenes abiertas de esa unidad (título, estado y fecha de servicio; sin
   costos ni notas). Se apaga quitando `work_orders` de
   `driver_portal.unit_view` si el dueño prefiere que no.
6. **Cuentas de desarrollador:** Apple Developer (USD 99/año) y Google Play
   (USD 25 una vez), a nombre de la empresa.
