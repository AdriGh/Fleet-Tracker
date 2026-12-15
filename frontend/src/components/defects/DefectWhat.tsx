// El texto de un defecto con su categoría en negrita: "Tires · LF: bad, 2/32"".
import { bodyOf, categoryOf } from '../../defectGroups'

export function DefectWhat({ detail }: { detail: string }) {
  const cat = categoryOf(detail || '')
  const body = bodyOf(detail || '')
  if (cat === 'Other') return <>{body || '—'}</>
  return <><b>{cat}</b>{body ? <span> · {body}</span> : null}</>
}
