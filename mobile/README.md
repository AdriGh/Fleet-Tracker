# Rigsmith móvil (iOS / Android)

App para talleres y choferes. Esta es la **v0**: el punto de partida. La
propuesta completa (invitaciones de choferes, roles, planes) está en
[`docs/APP-MOVIL.md`](../docs/APP-MOVIL.md).

- **Stack:** Expo SDK 58 + Expo Router + TypeScript. Es React, como la web, y
  un solo código sirve para iOS y Android.
- **Habla con el mismo backend que la web.** Usa `Authorization: Bearer`, que
  el backend ya acepta, y guarda la sesión en el llavero del teléfono
  (expo-secure-store).
- **El diagrama de la unidad es el mismo de la web:** `src/lib/geometry.ts`
  importa `frontend/src/unitGeometry.ts`, que Metro resuelve gracias a
  `watchFolders`. Si cambia la geometría, cambia igual en la web y en el
  teléfono.

## Qué hace hoy

| Pantalla | Estado |
|---|---|
| Sign in (personal del taller) | funciona contra la API actual |
| Entrar como chofer (sin contraseña): con el código que le mandó su taller (de invitación o del taller); con SMS en el server, además confirma el número y puede entrar solo con él | funciona (v2.23) |
| My unit — personal: cualquier unidad de la flota, diagrama y próximo PM | funciona |
| My unit — chofer: selector de talleres (una cuenta, varios talleres), sus unidades del roster, diagrama, PM, inspección DOT, órdenes en el taller (solo para ver) y problemas ya reportados; "esperando aprobación" si entró con el código del taller | funciona (v2.23) |
| Add a shop (chofer): sumar otro taller con su código | funciona (v2.23) |
| Inspect: walkaround completo (mapa de llantas, checks con foto, odómetro, firma) | funciona (fotos con la cámara, firma con el dedo); el chofer solo sobre sus unidades |
| Account: usuario y plan (personal) o sus talleres, dejar uno y teléfono (chofer); cerrar sesión | funciona |
| Invite drivers (personal con permiso de roster, plan Fleet o Premium): código para un chofer del roster y botón de compartir del teléfono, código del taller y aprobar pedidos | funciona (v2.23) |

Si el taller desconecta al chofer, ese taller desaparece de su app; sus
otros talleres siguen igual. Si el chofer entra en otro teléfono, la sesión
de este se cierra (un teléfono a la vez).

## Correrla en tu teléfono (Expo Go)

1. Instala **Expo Go** en el teléfono (App Store / Google Play).
2. Instala las dependencias:

   ```powershell
   cd mobile; npm install
   ```

   `node_modules` pesa varios cientos de MB. Si el repo vive en OneDrive,
   conviene clonarlo fuera de OneDrive para trabajar en la app, para no
   saturar la sincronización.
3. **El teléfono tiene que llegar al backend:**
   - **Backend local:** arráncalo escuchando en la red (no solo en
     127.0.0.1):

     ```powershell
     cd backend; py -m uvicorn app.main:app --host 0.0.0.0 --port 8765
     ```

     Después copia `.env.example` a `.env` y pon la IP de tu PC en la Wi-Fi
     (`ipconfig`).
   - **Servidor de producción:** pon en el campo **Server** del login la URL
     del VPS.
4. Arranca Expo y escanea el QR con Expo Go (Android) o con la cámara
   (iOS):

   ```powershell
   cd mobile; npx expo start
   ```

**Versión web, solo para desarrollo:** `npx expo start --web` abre en
`localhost:8081`. El backend ya permite ese origen en CORS. En web no hay
llavero, así que la sesión cae a `localStorage`; no usar con datos reales.

## Probar el chofer en desarrollo

1. En la web, **Settings → Driver app** (plan Fleet o Premium): *Make code*
   para un chofer del roster. El código (`K7QM-4XPA`) y el mensaje salen en
   pantalla, con los botones para compartirlo. También sirve el código del
   taller (`BRAZ-7K4QM`).
2. En la app, **Driver sign-in**: escribe el código y un número (o abre el
   link: `rigsmith://join?invite=…`; en web, `http://localhost:8081/join?invite=…`).
   Sin Twilio (lo normal en desarrollo) entra directo, sin SMS.
3. Con el código del taller el chofer queda esperando: apruébalo en
   *Settings → Driver app* (o en el teléfono, *Account → Invite drivers*) y
   toca *Check again* en la app.
4. Para probar varios talleres hace falta una segunda organización con plan
   Fleet: su código se suma desde *My unit → Add a shop*.

Con Twilio configurado y enviando, entrar con un código pide además el
código de 6 dígitos por SMS, y aparece *Sign in with your number*.

## Chequeos antes de un commit

```powershell
cd mobile; npm run typecheck
```

```powershell
cd mobile; npx expo export --platform web
```

`typecheck` incluye los archivos compartidos de `frontend/src`. El `export`
confirma que Metro empaqueta todas las pantallas, incluida la geometría
compartida.

## Estructura

```
mobile/
  app.json            nombre, esquema de links (rigsmith://), plugins y permisos
  metro.config.js     watchFolders → frontend/src (geometría compartida)
  src/app/            pantallas (Expo Router): login, join, add-shop, drivers,
                      (app)/index|inspect|account
  src/components/     UnitDiagram (react-native-svg), TireInspector, SignaturePad,
                      app-tabs (nativas) y app-tabs.web (web)
  src/lib/            api (cliente con Bearer), session (llavero), geometry,
                      photos (cámara), theme (colores de la web), useAsync,
                      confirm (confirmación nativa)
```

## Pendiente para publicar en las tiendas

- **Cuentas de desarrollador** de la empresa: Apple Developer (USD 99/año) y
  Google Play (USD 25, pago único). Es una decisión del dueño.
- **Íconos y splash de la marca:** ícono de 1024×1024. Hoy la app usa los de
  Expo.
- **Identificadores:** bundle identifier de iOS y package de Android (por
  ejemplo `com.rigsmith.app`), que se agregan en `app.json`.
- **Build y envío** con EAS en la nube (no hace falta Xcode ni Android
  Studio): `npx eas-cli@latest build` y `npx eas-cli@latest submit`.
- **Links de invitación:** el link de un código es `rigsmith://join?invite=…`
  (el deep link de la app), que WhatsApp y la app de mensajes no abren: por
  eso el mensaje para compartir lleva solo el código. Para producción
  conviene un link universal https (`FLEET_DRIVER_APP_LINK` en el backend)
  que abra la app o mande a la tienda; necesita el dominio
  (docs/APP-MOVIL.md §8).
