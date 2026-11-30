// Home (spec §9): el hero ES el moat (El Puente en el primer viewport) -> prueba con
// fecha -> La Forja (factura en ~3 s) -> producto -> integraciones -> bilingüe ->
// comparación -> precio -> cierre de marca. Ritmo de bandas: bg / banda blanca / bg…
// Cada sección es de su paquete (§17.0); acá solo el orden.
import Hero from '../home/Hero'
import InstrumentBand from '../home/InstrumentBand'
import Forge from '../home/Forge'
import ProductTabs from '../home/ProductTabs'
import PlatformDiagram from '../home/PlatformDiagram'
import Bilingual from '../home/Bilingual'
import Compare from '../home/Compare'
import PriceBand from '../home/PriceBand'
import FinalCta from '../home/FinalCta'

export default function Home() {
  return (
    <>
      <Hero />
      <InstrumentBand />
      <Forge />
      <ProductTabs />
      <PlatformDiagram />
      <Bilingual />
      <Compare />
      <PriceBand />
      <FinalCta />
    </>
  )
}
