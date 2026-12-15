// CSV de Cold Chain (aprobado): "cold-chain.csv", BOM y las mismas 12
// columnas, en el orden de la API. Equivalente idéntico al exportCsv de antes,
// ahora con downloadCsv (mismas comillas, separador, saltos y tipo).
import type { ReeferUnit } from '../../api'
import { downloadCsv } from '../../cockpit/format'

const HEADER = ['Unit', 'Company', 'Setpoint F', 'Return F', 'Supply F',
  'Ambient F', 'Run mode', 'State', 'Fuel %', 'Door', 'Alarms', 'Updated']

export function exportColdChainCsv(units: ReeferUnit[]): void {
  downloadCsv('cold-chain.csv', HEADER, units.map((u) => [
    u.unit, u.company, u.setpoint_f ?? '', u.return_f ?? '',
    u.supply_f ?? '', u.ambient_f ?? '', u.run_mode, u.state,
    u.fuel_pct ?? '', u.door,
    u.alarms.map((a) => `${a.code} ${a.description}`).join(' | '),
    u.updated,
  ]))
}
