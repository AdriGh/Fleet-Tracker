// Elevación lateral "línea de acero" del rig (spec §13.3). Solo el dibujo (sin anotaciones).
// Geometría COPIADA (no importada) de frontend/src/components/TruckDiagram.tsx:
//   - tractor = `truckSide` (viewBox 380×200, frente a la izquierda), coordenadas intactas
//     dentro de translate(TRACTOR);
//   - tráiler = `trailerSide` (frente a la izquierda) detrás del tractor, dentro de
//     translate(TRAILER). El cuerpo se alarga 1.9× EDITANDO LAS X (280 → 532: el cuerpo, las
//     puertas y todo el tren trasero corren +STRETCH); los círculos nunca se escalan.
//   - unidad reefer nueva (20×52) en la cara frontal del tráiler.
// Acople (solo y/x, nada se escala):
//   - la caja del tráiler (cuerpo, puertas, luces, reefer, rieles del costado) sube LIFT sobre
//     su tren rodante: acoplado, el piso pasa POR ENCIMA de las llantas motrices del tractor
//     (como en un rig real) en vez de cortarlas. Las ruedas de ambos pisan el mismo suelo
//     (r 24 y r 22);
//   - el piso se apoya adelante en la quinta rueda del tractor y atrás en el bastidor del
//     tándem del tráiler (los dos nuevos). Van DETRÁS de las llantas: se ven entre el piso y
//     las llantas y en la V entre las dos llantas de cada tándem;
//   - tren de aterrizaje corrido con el cuerpo (+80), recogido (acoplado: no toca el piso) y
//     con las patas hasta la caja;
//   - del riel de 5 px del tráiler queda el tramo trasero (soporte del guardafango); con la
//     caja elevada, un riel largo a la altura de los ejes colgaba suelto debajo del piso;
//   - guardafango del tráiler 2 más corto (como el del tractor, no apoya en el piso);
//   - omitidos: la cuña delantera del tráiler, el arco del tándem de AMBOS (cruzaba las
//     llantas por debajo de su borde: con las llantas a la vista se leía como un trazo suelto)
//     y los plafones que colgaban bajo el cuerpo;
//   - agregados: faldón delantero que une capó y paragolpes (en el original flotaba), rieles
//     superior/inferior del costado del tráiler, 6 birlos simétricos en lugar de 3 rayos.
// Trazos: var(--color-control) 1.25 px UNIFORMES (vector-effect: non-scaling-stroke, lo pone
// el <svg> contenedor); las líneas que salían de 5 px (rieles) se dibujan como perfil con
// trazo de 1.25. Rellenos var(--color-surface-2) y blanco para vidrios/llantas/piezas
// "sólidas" del original. Sin sombreado. `fine=false` (mobile) omite los detalles que a
// ~0.4 px/unidad serían ruido (birlos, manijas, parrilla, rejillas, rieles del costado).

export const VB = { x: 0, y: 0, w: 1000, h: 292 }
/** Recorte mobile: el rig + margen para los globos ①②③ (sin bandas de texto). */
export const VB_MOBILE = { x: 112, y: 60, w: 804, h: 222 }

/** Cuánto sube la caja del tráiler sobre su tren rodante (deja el piso encima de las motrices). */
const LIFT = 20
export const TRACTOR = { x: 105, y: 48 }
/** Origen del tren rodante del tráiler (ruedas r 22 en el mismo suelo que las r 24 del tractor). */
export const TRAILER = { x: 331, y: 50 }
/** Corrimiento del tren trasero del tráiler: cuerpo 280 → 532 (×1.9). */
const STRETCH = 252
export const GROUND_Y = 222

/** Piso de la caja del tráiler (borde inferior del cuerpo), en coordenadas del viewBox. */
const FLOOR_Y = TRAILER.y - LIFT + 138

/** Unidad reefer en coordenadas del viewBox (cara frontal del tráiler, sube con la caja). */
export const REEFER_BOX = { x: TRAILER.x + 6, y: TRAILER.y - LIFT + 48, w: 20, h: 52 }

/** Puntos de anclaje de los callouts (coordenadas del viewBox). */
export const ANCHORS = {
  /** Capó (truckSide 106,115): entre la rueda delantera y la cabina, el leader baja limpio. */
  engine: { x: TRACTOR.x + 106, y: TRACTOR.y + 115 },
  /** El mismo capó, más adelante (bolsillo libre arriba para el globo mobile). */
  engineMobile: { x: TRACTOR.x + 63, y: TRACTOR.y + 115 },
  /** Maza del primer eje motriz (zona `brakes` de truckSide, cx 256). */
  brakes: { x: TRACTOR.x + 256, y: TRACTOR.y + 150 },
}

const TRACTOR_WHEELS = [74, 256, 300]
const TRAILER_WHEELS = [250 + STRETCH, 288 + STRETCH]

function Wheel({ cx, r, fine }: { cx: number; r: number; fine: boolean }) {
  return (
    <g>
      <circle cx={cx} cy={150} r={r} />
      <circle cx={cx} cy={150} r={11.5} className="fill-surface" />
      {fine &&
        [0, 60, 120, 180, 240, 300].map((a) => {
          const t = (a * Math.PI) / 180
          return (
            <line
              key={a}
              x1={cx + Math.cos(t) * 7.5}
              y1={150 + Math.sin(t) * 7.5}
              x2={cx + Math.cos(t) * 10}
              y2={150 + Math.sin(t) * 10}
            />
          )
        })}
      {/* zona `brakes` del original: la maza */}
      <circle cx={cx} cy={150} r={6} />
    </g>
  )
}

function Tractor({ fine }: { fine: boolean }) {
  const floor = FLOOR_Y - TRACTOR.y // piso del tráiler en coordenadas del tractor
  return (
    <g transform={`translate(${TRACTOR.x} ${TRACTOR.y})`}>
      {/* riel del chasis: la línea de 5 del original, dibujada como perfil (trazo uniforme) */}
      <rect x={118} y={147.5} width={204} height={5} rx={1.5} />
      {/* quinta rueda (nueva): del riel al piso del tráiler, sobre el centro del tándem.
          Va antes de las llantas: asoma entre el piso y las llantas y en la V entre ellas. */}
      <rect x={262} y={floor} width={32} height={147.5 - floor} rx={1.5} />
      {/* suspension */}
      <rect x={246} y={147} width={60} height={7} rx={3} />
      <rect x={58} y={147} width={32} height={6} rx={3} />
      {/* tires + brakes */}
      {TRACTOR_WHEELS.map((cx) => (
        <Wheel key={cx} cx={cx} r={24} fine={fine} />
      ))}
      {/* faldón delantero (nuevo): une capó y paragolpes, que en el original quedaban separados
          por un hueco y en línea de acero se leían como una caja flotando */}
      <rect x={20} y={133} width={26} height={18} rx={1.5} />
      {/* engine */}
      <path d="M24 134 L24 120 C24 113 27 109 35 107 L106 96 L122 92 L122 134 Z" />
      {/* cab */}
      <path d="M122 150 L122 70 C122 63 126 58 134 57 L150 55 L150 47 C150 44 153 43 158 43 L196 42 C205 42 210 46 210 56 L210 150 Z" />
      {/* glass */}
      <g className="fill-surface">
        <path d="M126 90 L126 72 C126 67 129 64 134 63 L152 62 L152 90 Z" />
        <path d="M122 90 L122 76 L126 72 L126 90 Z" />
        <rect x={112} y={70} width={5} height={22} rx={2} />
      </g>
      {/* lightsFront: faro + paragolpes */}
      <path d="M26 121 L41 119 L42 131 L27 133 Z" className="fill-surface" />
      <path d="M14 150 L14 160 C14 165 17 168 22 168 L44 168 L44 150 Z" />
      {/* lightsRear */}
      <rect x={204} y={126} width={6} height={15} rx={1.5} className="fill-surface" />
      {/* detalles de línea; van ANTES de las piezas "solid" para que el tanque tape la línea
          de la puerta (en el original la cruzaba) */}
      <g className="fill-none">
        <path d="M48 134 Q74 104 100 134" />
        <line x1={158} y1={62} x2={158} y2={148} />
        <line x1={324} y1={150} x2={324} y2={156} />
        {fine && (
          <>
            <line x1={142} y1={104} x2={150} y2={104} />
            <line x1={28} y1={112} x2={40} y2={111} />
            <line x1={28} y1={116} x2={40} y2={115} />
          </>
        )}
      </g>
      {/* detalles "solid" del original: tanque, escape, guardafango */}
      <g className="fill-surface">
        <rect x={130} y={124} width={54} height={30} rx={15} />
        <rect x={212} y={66} width={5} height={84} rx={2} />
        <rect x={318} y={156} width={12} height={16} rx={1} />
      </g>
    </g>
  )
}

function Trailer({ fine }: { fine: boolean }) {
  const S = STRETCH
  const floor = 138 - LIFT // piso de la caja en coordenadas del tren rodante
  return (
    <g transform={`translate(${TRAILER.x} ${TRAILER.y})`}>
      {/* ---- tren rodante (en el suelo) ---- */}
      {/* bastidor del tándem (nuevo): del piso a los ejes. Antes de las llantas: asoma entre
          el piso y las llantas y en la V entre ellas */}
      <rect x={236 + S} y={floor} width={66} height={150 - floor} rx={1.5} />
      {/* riel: solo el tramo trasero, el soporte del guardafango (nace detrás del bastidor) */}
      <rect x={290 + S} y={145.5} width={30} height={5} rx={1.5} />
      {/* suspension */}
      <rect x={244 + S} y={147} width={62} height={7} rx={3} />
      {/* tires + brakes */}
      {TRAILER_WHEELS.map((cx) => (
        <Wheel key={cx} cx={cx} r={22} fine={fine} />
      ))}
      {/* landingGear: corrido con el cuerpo (+80), recogido (acoplado: no toca el piso) y con
          las patas hasta la caja elevada */}
      <rect x={184} y={floor} width={8} height={162 - floor} rx={2} />
      <rect x={198} y={floor} width={8} height={162 - floor} rx={2} />
      <rect x={180} y={160} width={30} height={6} rx={2} />
      {/* guardafango (solid) y su colgante */}
      <line x1={320 + S} y1={150} x2={320 + S} y2={156} className="fill-none" />
      <rect x={314 + S} y={156} width={12} height={14} rx={1} className="fill-surface" />

      {/* ---- caja (sube LIFT) ---- */}
      <g transform={`translate(0 ${-LIFT})`}>
        {/* body ×1.9 */}
        <path d={`M26 138 L26 50 Q26 44 32 44 L${306 + S} 44 L${306 + S} 138 Z`} />
        {/* riel superior e inferior del costado (nuevo): sin ellos el cuerpo largo era una losa */}
        {fine && (
          <g className="fill-none">
            <line x1={30} y1={50} x2={306 + S} y2={50} />
            <line x1={26} y1={131} x2={306 + S} y2={131} />
          </g>
        )}
        {/* doors */}
        <rect x={306 + S} y={46} width={20} height={92} rx={2} />
        <line x1={316 + S} y1={50} x2={316 + S} y2={134} className="fill-none" />
        {fine && (
          <>
            <circle cx={309.5 + S} cy={92} r={1.6} />
            <circle cx={322.5 + S} cy={92} r={1.6} />
          </>
        )}
        {/* lights: la trasera (los plafones laterales del original colgaban bajo el cuerpo y en
            línea de acero se leían como basura: se omiten) */}
        <rect x={310 + S} y={120} width={12} height={14} rx={2} className="fill-surface" />
        {/* unidad reefer en la cara frontal: condensador arriba, motor/compresor abajo */}
        <rect x={6} y={48} width={20} height={52} rx={3} />
        <line x1={6} y1={82} x2={26} y2={82} className="fill-none" />
        {fine && (
          <g className="fill-none">
            {[56, 62, 68, 74].map((y) => (
              <line key={y} x1={10} y1={y} x2={22} y2={y} />
            ))}
            <rect x={10} y={87} width={7} height={8} rx={1} className="fill-surface" />
          </g>
        )}
      </g>
    </g>
  )
}

/** El rig completo. Va dentro de un <svg> que fija trazo/relleno y non-scaling-stroke. */
export function RigArt({ fine = true }: { fine?: boolean }) {
  return (
    <g className="fill-surface-2 stroke-control" strokeWidth={1.25} strokeLinecap="round" strokeLinejoin="round">
      <line x1={VB_MOBILE.x} y1={GROUND_Y} x2={VB_MOBILE.x + VB_MOBILE.w} y2={GROUND_Y} className="stroke-line-heavy" strokeWidth={1} />
      <Tractor fine={fine} />
      <Trailer fine={fine} />
    </g>
  )
}
