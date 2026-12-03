// Geometría del diagrama por unidad COMPARTIDA con la web: es el mismo
// archivo que usa el diagrama de la web (frontend/src/unitGeometry.ts), que
// a propósito no toca el DOM. Metro lo resuelve gracias a `watchFolders` en
// metro.config.js. Un cambio de geometría se ve igual en la web y en el
// teléfono, sin copiar código.
export {
  geometryFor, minTread, positionName, tireLabel, W,
} from '../../../frontend/src/unitGeometry'
export type {
  Geometry, Part, TireMap, TireShape,
} from '../../../frontend/src/unitGeometry'
export type {
  TireRating, TireState, UnitAxle, UnitBody, UnitLayout,
} from '../../../frontend/src/unitTypes'
