// El texto de un defecto con lo principal en negrita: "Tires · LF: bad, 2/32"",
// "Lights & reflectors: Left marker lamp out" (sin repetir la categoría).
import { defectParts } from '../../appDefects'

export function DefectWhat({ detail }: { detail: string }) {
  const { lead, sep, rest } = defectParts(detail)
  if (!lead) return <>{rest || '—'}</>
  return <><b>{lead}</b>{sep || rest ? <span>{sep}{rest}</span> : null}</>
}
