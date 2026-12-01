# Correcciones del QA: cortadas a la mitad

El 2026-11-30 a las 20:11 (UTC-3) el dueño pidió detener todo porque la laptop (Mac) no
daba más. En ese momento:

- Corrían 6 correctores, uno por dueño de archivos: **F** (Foundation, 16 tareas),
  **WP1** (Hero + El Puente, 13), **WP2** (La Forja, 4), **WP3** (Features + producto, 14),
  **WP4** (narrativa del Home, 7) y **WP5** (Pricing, 4). Ninguno llegó a reportar, así que
  no hay lista de qué terminó cada uno.
- **WP6** (About, 4 tareas) no empezó: sus archivos están intactos.
- No corrieron la **integración** (AX-02) ni la **compuerta final** (§18).

Por eso `STATUS.md` muestra las 63 tareas como pendientes. En realidad muchas ya están
hechas, o hechas a medias, en los archivos de abajo.

## Cómo seguir

1. `npm run typecheck`, `npm run test` y `npm run build` en `website/`: los errores
   señalan archivos editados a medias.
2. Recorre las tareas de `STATUS.md` por dueño. Para cada una, lee el código actual de
   sus archivos: si el fix ya está completo, márcala hecha; si está a medias, termínalo;
   si no empezó, hazlo. Ojo con lo típico de un corte: un componente nuevo que todavía no
   se usa, imports sin uso, un cambio en EN sin su par en ES, un handler agregado sin su
   cleanup.
3. Después, WP6 (About), la integración AX-02 y la compuerta final de la spec §18.

## Archivos modificados por los correctores antes del corte (42)

Foundation (F):
- `website/nginx.conf`
- `website/public/sw.js`
- `website/src/App.tsx`
- `website/src/main.tsx`
- `website/src/components/ErrorBoundary.tsx` (nuevo)
- `website/src/components/Footer.tsx`
- `website/src/components/LangHint.tsx`
- `website/src/components/LangSwitch.tsx`
- `website/src/components/Logo.tsx`
- `website/src/components/Nav.tsx`
- `website/src/components/ScrollManager.tsx`
- `website/src/components/effects.tsx`
- `website/src/lib/storage.ts`
- `website/src/pages/NotFound.tsx`

WP1 (Hero + El Puente):
- `website/src/home/Hero.tsx`
- `website/src/experience/bridge/HeatChart.tsx`
- `website/src/experience/bridge/Instrument.tsx`
- `website/src/experience/bridge/ShopBoard.tsx`
- `website/src/experience/bridge/useBridge.ts`

WP2 (La Forja):
- `website/src/home/Forge.tsx`
- `website/src/experience/forge/ForgeStage.tsx`
- `website/src/experience/forge/Invoice.tsx`
- `website/src/experience/forge/copy.ts`

WP3 (Features + producto):
- `website/src/home/ProductTabs.tsx`
- `website/src/home/mocks.tsx`
- `website/src/pages/Features.tsx`
- `website/src/features/BridgeMini.tsx`
- `website/src/features/DayReplay.tsx`
- `website/src/features/FeatureIndex.tsx`
- `website/src/features/Integrations.tsx`
- `website/src/features/Sentences.tsx` (nuevo)
- `website/src/features/copy.ts`

WP4 (narrativa del Home):
- `website/src/home/Bilingual.tsx`
- `website/src/home/Compare.tsx`
- `website/src/home/FinalCta.tsx`
- `website/src/home/InstrumentBand.tsx`
- `website/src/home/PlatformDiagram.tsx`
- `website/src/home/PriceBand.tsx`

WP5 (Pricing):
- `website/src/pages/Pricing.tsx`
- `website/src/pricing/Calculator.tsx`
- `website/src/pricing/Faq.tsx`
- `website/src/pricing/PricingCta.tsx`
