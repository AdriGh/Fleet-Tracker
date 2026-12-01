// Copy de la página Features (spec §11.1 y §9.5), EN y ES tal cual el spec.
// Gates de verdad (§3): solo las integraciones que existen (ELD/telemática, telemática OEM
// del reefer, facturas, cuarto de partes, CSV); nada de la lista "No se puede decir".
// DVIR → WO es UN CLIC (no automático); el reset de intervalo es solo para PM;
// falla de reefer → WO "≤ 60 s" (un ciclo de alertas), nunca un cronómetro en segundos.
// Los kickers van ya en mayúsculas (sin text-transform): "POs" no debe volverse "POS".
// Espacios duros ( ) solo tipográficos, el copy no cambia: un título nunca corta "shop / loop"
// ni deja una línea terminada en "la", "se" o "su"; una línea partida nunca empieza con "·".
// `satisfies AreaCopy[]` (no `as`): un id de área mal escrito no compila.

export type AreaId = 'reefer-wo' | 'work-orders' | 'parts' | 'pm' | 'units' | 'cold-chain'

export interface AreaCopy {
  id: AreaId
  kicker: string
  title: string
  body: string
  bullets: string[]
  chip?: string
}

export const FEATURES_EN = {
  eyebrow: 'Features',
  h1: 'The whole shop\u00a0loop, in one place.',
  lead: 'Core first: the shop and the cold chain, wired together. Then everything that keeps a fleet legal and moving.',
  uiNote: '',
  index: {
    label: 'On this page',
    core: 'Core',
    supporting: 'Supporting',
    items: {
      'reefer-wo': 'Reefer → work order',
      'work-orders': 'Work orders',
      parts: 'Parts & PO',
      pm: 'PM / DOT',
      units: 'Unit profiles',
      'cold-chain': 'Cold chain',
      supporting: 'DVIR\u00a0· map\u00a0· notices\u00a0· reports',
      day: 'A day on Rigsmith',
      integrations: 'Integrations',
    },
  },
  runIt: 'Run it yourself on the home page',
  areas: [
    {
      id: 'reefer-wo',
      kicker: 'THE BRIDGE · REEFER → WORK ORDER',
      title: 'A reefer fault opens its own work order.',
      body: 'Set the minimum severity once. Every fault that meets it becomes a work order with the unit, the fault and the temps attached, and never a duplicate while one is open.',
      bullets: [
        'Severity threshold you control (1\u00a0info\u00a0· 2\u00a0check\u00a0· 3\u00a0urgent)',
        'One open work order per unit and fault',
        'Opens within one alert cycle (≤\u00a060\u00a0s) of the alarm reaching Rigsmith',
        'Ships off: nothing opens until you turn the rule on',
      ],
      chip: 'from reefer fault',
    },
    {
      id: 'work-orders',
      kicker: 'AI INVOICE SCAN · WORK ORDERS',
      title: 'Scan the invoice. The work order writes itself.',
      body: 'Drop the shop’s PDF or a photo. The AI reads it, matches your units and fills the whole order.',
      bullets: [
        'Vendor, units, parts and labor filled in about 3 seconds',
        'Multi-unit invoices split into parent and child orders (4\u00a0/\u00a04.1) without duplicating cost',
        'Printable invoice that matches the shop’s, with your own numbering',
        'The original PDF stays attached',
      ],
      chip: '~3 s per invoice',
    },
    {
      id: 'parts',
      kicker: 'PARTS · VENDORS · POs',
      title: 'The parts room, accounted for.',
      body: 'On-hand counts, reorder points and purchasing in the same loop as the work orders.',
      bullets: [
        'Inventory with bins, on hand and reorder points',
        'Low stock feeds QuickBuy: one click from shortage to purchase order',
        'Receiving updates stock and cost',
        'Parts used on work orders draw from inventory at real cost',
      ],
    },
    {
      id: 'pm',
      kicker: 'PM · DOT',
      title: 'Preventive maintenance on real mileage.',
      body: 'Odometers sync from telematics. Alerts fire before a service is due, not after.',
      bullets: [
        'No manual meter entry',
        'Alerts ahead of every interval, per unit',
        'Annual DOT inspections on the same board',
        'Closing a PM work order resets its interval',
      ],
    },
    {
      id: 'units',
      kicker: 'UNIT PROFILES',
      title: 'Every unit, one honest record.',
      body: 'Defects by zone, PM, DVIRs and work orders for every truck and trailer, on the same diagram your mechanics use.',
      bullets: [
        'Defect zones on a truck or trailer diagram',
        'PM due, last DVIR and open work orders at a glance',
        'One click turns a DVIR defect into a work order',
        'CSV export of everything',
      ],
    },
    {
      id: 'cold-chain',
      kicker: 'COLD CHAIN',
      title: 'Every reefer, watched around the clock.',
      body: 'Setpoint against return and supply air for every unit, from the OEM telematics the reefer already has.',
      bullets: [
        'Setpoint vs return and supply, refreshed every minute',
        '24-hour temperature history and excursions',
        'Door-open and fuel alerts',
        'Faults feed the bridge above',
      ],
    },
  ] satisfies AreaCopy[],
  supporting: {
    title: 'Supporting',
    cards: [
      {
        title: 'DVIR',
        body: 'Inspections land from the ELD as drivers sign; defects flagged by severity.',
        datum: 'today 128 · 3 open defects',
      },
      {
        title: 'Live map',
        body: 'Every unit on one map: location, duty status and fuel.',
        datum: '128 moving · 7 in shop',
      },
      {
        title: 'Driver notices',
        body: 'A heads-up to the driver when the shop needs the truck. Simulate is the default; real sends are labeled and start off.',
        datum: 'last notice 2:20 p.m.',
      },
      {
        title: 'Reports',
        body: 'Spend by category, unit and month, with CSV export.',
        datum: '$18,940 YTD',
      },
    ],
  },
  integrations: {
    eyebrow: 'Integrations',
    title: 'Plugs into what you already run.',
    sub: 'No new hardware, no rip-and-replace. Adapters read the telematics you already have into one record per unit, and the shop works from that record.',
    inputs: [
      { title: 'Your ELD / telematics', sub: 'odometer · DVIR · engine faults' },
      { title: 'OEM reefer telematics', sub: 'temps · alarms · fault codes', hot: true },
      { title: 'Shop invoices', sub: 'PDF or photo · AI-scanned' },
      { title: 'Your parts room', sub: 'bins · on hand · reorder points' },
    ],
    hub: { title: 'Rigsmith', sub: 'ONE RECORD PER UNIT' },
    outputs: [
      { title: 'Work orders open themselves', sub: 'from reefer faults', hot: true },
      { title: 'Defect → work order in one click', sub: 'DVIR defects, prefilled' },
      { title: 'PM on real mileage', sub: 'no manual meter entry' },
      { title: 'Cost per unit, ready for your books', sub: 'reports · CSV export' },
    ],
    inLabel: 'What Rigsmith reads',
    outLabel: 'What your shop gets',
    note: 'Running an ELD we haven’t met yet? The adapter framework was built for exactly that.',
  },
  cta: {
    title: 'See it on your own fleet.',
    sub: 'Thirty days free, no card. Connect your ELD and scan your first invoice today.',
    pricing: 'See pricing',
  },
}

export const FEATURES_ES: typeof FEATURES_EN = {
  eyebrow: 'Funciones',
  h1: 'Todo el ciclo del taller, en un solo lugar.',
  lead: 'Primero el núcleo: el taller y la cadena de frío, conectados. Después, todo lo que mantiene a la flota en regla y rodando.',
  uiNote: 'La interfaz de la app hoy está en inglés; la versión en español viene en camino.',
  index: {
    label: 'En esta página',
    core: 'Núcleo',
    supporting: 'Soporte',
    items: {
      'reefer-wo': 'Reefer → orden',
      'work-orders': 'Órdenes de trabajo',
      parts: 'Partes y OC',
      pm: 'PM / DOT',
      units: 'Perfiles de unidad',
      'cold-chain': 'Cadena de frío',
      supporting: 'DVIR\u00a0· mapa\u00a0· avisos\u00a0· reportes',
      day: 'Un día en Rigsmith',
      integrations: 'Integraciones',
    },
  },
  runIt: 'Pruébalo tú mismo en el inicio',
  areas: [
    {
      id: 'reefer-wo',
      kicker: 'EL PUENTE · REEFER → ORDEN',
      title: 'Una falla de reefer abre su\u00a0propia orden de trabajo.',
      body: 'Defines la severidad mínima una vez. Cada falla que la alcanza se vuelve una orden con la unidad, la falla y las temperaturas, y nunca se duplica mientras haya una abierta.',
      bullets: [
        'Umbral de severidad que tú controlas (1\u00a0info\u00a0· 2\u00a0revisar\u00a0· 3\u00a0urgente)',
        'Una orden abierta por unidad y falla',
        'Se abre dentro de un ciclo de alertas (≤\u00a060\u00a0s) desde que la alarma llega a Rigsmith',
        'Viene apagada: nada se abre hasta que activas la regla',
      ],
      chip: 'por falla de reefer',
    },
    {
      id: 'work-orders',
      kicker: 'ESCANEO CON IA · ÓRDENES',
      title: 'Escanea la\u00a0factura. La orden se\u00a0escribe sola.',
      body: 'Suelta el PDF del taller o una foto. La IA lo lee, reconoce tus unidades y llena toda la orden.',
      bullets: [
        'Proveedor, unidades, partes y mano de obra en unos 3 segundos',
        'Facturas multi-unidad separadas en orden madre e hijas (4\u00a0/\u00a04.1) sin duplicar costo',
        'Factura imprimible igual a la del taller, con tu propia numeración',
        'El PDF original queda adjunto',
      ],
      chip: '~3 s por factura',
    },
    {
      id: 'parts',
      kicker: 'PARTES · PROVEEDORES · OC',
      title: 'El cuarto de partes, en orden.',
      body: 'Existencias, puntos de reorden y compras en el mismo ciclo que las órdenes.',
      bullets: [
        'Inventario con ubicaciones, existencias y reorden',
        'El stock bajo alimenta QuickBuy: de faltante a orden de compra en un clic',
        'Recibir actualiza stock y costo',
        'Las partes usadas salen del inventario a costo real',
      ],
    },
    {
      id: 'pm',
      kicker: 'PM · DOT',
      title: 'Mantenimiento preventivo con millaje real.',
      body: 'Los odómetros se sincronizan desde la telemática. Las alertas llegan antes de que venza un servicio.',
      bullets: [
        'Sin capturar odómetros',
        'Alertas antes de cada intervalo, por unidad',
        'Inspecciones DOT anuales en el mismo tablero',
        'Cerrar una orden de PM reinicia su intervalo',
      ],
    },
    {
      id: 'units',
      kicker: 'PERFILES DE UNIDAD',
      title: 'Cada unidad, un solo registro honesto.',
      body: 'Defectos por zona, PM, DVIR y órdenes de cada tractor y tráiler, sobre el mismo diagrama que usan tus mecánicos.',
      bullets: [
        'Zonas de defecto en el diagrama del tractor o tráiler',
        'PM pendiente, último DVIR y órdenes abiertas de un vistazo',
        'Un clic convierte un defecto del DVIR en orden',
        'Exportación CSV de todo',
      ],
    },
    {
      id: 'cold-chain',
      kicker: 'CADENA DE FRÍO',
      title: 'Cada reefer, vigilado día y noche.',
      body: 'Setpoint contra aire de retorno y de suministro de cada unidad, desde la telemática OEM que el reefer ya trae.',
      bullets: [
        'Setpoint vs retorno y suministro, actualizado cada minuto',
        'Historial de 24 h y excursiones',
        'Alertas de puerta abierta y combustible',
        'Las fallas alimentan el puente de arriba',
      ],
    },
  ],
  supporting: {
    title: 'Soporte',
    cards: [
      {
        title: 'DVIR',
        body: 'Las inspecciones llegan del ELD al firmar el chofer; defectos marcados por severidad.',
        datum: 'hoy 128 · 3 defectos abiertos',
      },
      {
        title: 'Mapa en vivo',
        body: 'Cada unidad en un mapa: ubicación, estatus y combustible.',
        datum: '128 en ruta · 7 en taller',
      },
      {
        title: 'Avisos a choferes',
        body: 'Un aviso al chofer cuando el taller necesita el camión. Simular es lo predeterminado; los envíos reales van etiquetados y nacen apagados.',
        datum: 'último aviso 2:20 p.m.',
      },
      {
        title: 'Reportes',
        body: 'Gasto por categoría, unidad y mes, con exportación CSV.',
        datum: '$18,940 en el año',
      },
    ],
  },
  integrations: {
    eyebrow: 'Integraciones',
    title: 'Se conecta a lo que ya usas.',
    sub: 'Sin hardware nuevo y sin cambiarlo todo. Los adaptadores leen la telemática que ya tienes en un solo registro por unidad, y el taller trabaja sobre ese registro.',
    inputs: [
      { title: 'Tu ELD / telemática', sub: 'odómetro · DVIR · fallas de motor' },
      { title: 'Telemática OEM del reefer', sub: 'temperaturas · alarmas · códigos de falla', hot: true },
      { title: 'Facturas del taller', sub: 'PDF o foto · escaneo con IA' },
      { title: 'Tu cuarto de partes', sub: 'ubicaciones · existencias · reorden' },
    ],
    hub: { title: 'Rigsmith', sub: 'UN REGISTRO POR UNIDAD' },
    outputs: [
      { title: 'Órdenes que se abren solas', sub: 'desde fallas del reefer', hot: true },
      { title: 'Defecto → orden en un clic', sub: 'defectos del DVIR, prellenados' },
      { title: 'PM con millaje real', sub: 'sin capturar odómetros' },
      { title: 'Costo por unidad, listo para tu contabilidad', sub: 'reportes · CSV' },
    ],
    inLabel: 'Lo que Rigsmith lee',
    outLabel: 'Lo que recibe tu taller',
    note: '¿Tu ELD no está en la lista? El framework de adaptadores se hizo justo para eso.',
  },
  cta: {
    title: 'Míralo con tu propia flota.',
    sub: 'Treinta días gratis, sin tarjeta. Conecta tu ELD y escanea tu primera factura hoy.',
    pricing: 'Ver precios',
  },
}
