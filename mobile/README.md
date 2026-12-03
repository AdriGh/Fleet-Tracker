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
| Join a shop (choferes con invitación) | interfaz lista; el backend está pendiente (ver docs/APP-MOVIL.md §3) |
| My unit: diagrama con la última calificación de cada llanta y próximo PM | funciona |
| Inspect: walkaround completo (mapa de llantas, checks con foto, odómetro, firma) | funciona (fotos con la cámara, firma con el dedo) |
| Account: usuario, plan del taller, servidor, cerrar sesión | funciona |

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
  src/app/            pantallas (Expo Router): login, join, (app)/index|inspect|account
  src/components/     UnitDiagram (react-native-svg), TireInspector, SignaturePad,
                      app-tabs (nativas) y app-tabs.web (web)
  src/lib/            api (cliente con Bearer), session (llavero), geometry,
                      photos (cámara), theme (colores de la web), useAsync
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
- **Backend de invitaciones de choferes y rol `driver`:** ver
  docs/APP-MOVIL.md §3–§5.
