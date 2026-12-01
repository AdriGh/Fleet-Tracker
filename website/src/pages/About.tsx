// About (spec §13): la historia real (nacido dentro de una flota que trabaja), los números
// de esa flota con fecha, el rig como plano de taller (cada pieza que puede fallar tiene un
// registro), el nombre y la marca, tres reglas como hoja técnica, contacto (solo con email)
// y el CTA. Sin fotos. Ritmo: bg · banda blanca · bg (placa) · banda blanca · bg (hoja) · bg (placa).
import Story from '../about/Story'
import ProofBand from '../about/ProofBand'
import RigElevation from '../about/RigElevation'
import TheName from '../about/TheName'
import Values from '../about/Values'
import Contact from '../about/Contact'
import AboutCta from '../about/AboutCta'
import { contactHref } from '../config'

export default function About() {
  return (
    <>
      <Story />
      <ProofBand />
      <RigElevation />
      <TheName />
      <Values />
      <Contact />
      <AboutCta afterBand={contactHref() !== null} />
    </>
  )
}
