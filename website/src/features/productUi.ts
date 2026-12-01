// UI de producto dentro de mocks y demos (spec §8.1): labels de WO, pills, columnas,
// leyendas. Se muestra en INGLÉS mientras FLAGS.productUiEs sea false (la app todavía no
// tiene i18n), y el contenedor lleva lang="en" cuando la página es ES. El string ES ya
// está escrito en cada componente: el día que el flag se active, cambia solo.
// Uso:
//   const ui = useProductUi({ en: UI_EN, es: UI_ES })   // UI_ES: typeof UI_EN
//   <div lang={useProductLang()}>…</div>               // 'en' en /es mientras la UI sea inglés
import { useLang, type Bilingual } from '../components/i18n'
import { FLAGS } from '../config'

/** Copy de UI de producto: ES solo con FLAGS.productUiEs y página en español. */
export function useProductUi<T>(copy: Bilingual<T>): T {
  const lang = useLang()
  return FLAGS.productUiEs && lang === 'es' ? copy.es : copy.en
}

/** Atributo lang del contenedor de UI de producto (undefined cuando coincide con la página). */
export function useProductLang(): 'en' | undefined {
  const lang = useLang()
  return !FLAGS.productUiEs && lang === 'es' ? 'en' : undefined
}
