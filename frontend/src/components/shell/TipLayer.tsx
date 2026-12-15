// Tooltip único del shell (§3.8 del spec). Un solo div fijo, aria-hidden: el
// nombre accesible lo pone cada control (aria-label o texto). Escucha en
// document sobre cualquier [data-tip]:
//
//   data-tip="Text"          el texto
//   data-tip-kbd="["         opcional: un kbd al final
//   data-tip-badge="3"       opcional: un badge (p. ej. pendientes del riel)
//   data-tip-pos="top"       encima y centrado (rótulos cortos del contenido)
//
// Sin data-tip-pos, dentro del sidebar sale a la derecha del borde + 8 px,
// centrado en vertical. En el sidebar abierto solo lo muestran los íconos sin
// texto (.fx-tool): los ítems ya dicen su nombre. Se oculta al hacer scroll,
// al hacer clic o al perder el foco.
import { useEffect, useRef } from 'react'

const GAP = 8

function wantsTip(el: HTMLElement): boolean {
  if (!el.dataset.tip) return false
  if (el.dataset.tipPos === 'top') return true
  const inSidebar = el.closest('.fx-sb')
  if (!inSidebar) return true
  if (el.classList.contains('fx-tool')) return true
  return document.documentElement.dataset.sidebar === 'collapsed'
}

function tipTarget(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof Element)) return null
  return node.closest<HTMLElement>('[data-tip]')
}

export default function TipLayer() {
  const ref = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const tip = ref.current
    if (!tip) return
    let anchor: HTMLElement | null = null

    function hide() {
      if (!tip || !anchor) return
      anchor = null
      tip.removeAttribute('data-open')
      tip.removeAttribute('data-pos')
    }

    function place(el: HTMLElement) {
      if (!tip) return
      const r = el.getBoundingClientRect()
      const tw = tip.offsetWidth
      const th = tip.offsetHeight
      const vw = window.innerWidth
      if (el.dataset.tipPos !== 'top') {
        const side = el.closest('.fx-sb')
        let x = side ? side.getBoundingClientRect().right + GAP : r.right + 12
        if (!side && x + tw > vw - GAP) x = r.left - tw - 12
        if (x >= GAP && x + tw <= vw - GAP) {
          tip.removeAttribute('data-pos')
          tip.style.left = `${Math.round(x)}px`
          tip.style.top = `${Math.round(r.top + r.height / 2)}px`
          return
        }
        // No entra al costado (drawer móvil angosto): va encima o debajo.
      }
      const cx = Math.min(Math.max(r.left + r.width / 2, tw / 2 + GAP), vw - tw / 2 - GAP)
      tip.style.left = `${Math.round(cx)}px`
      if (r.top - GAP - th >= GAP) {
        tip.dataset.pos = 'top'
        tip.style.top = `${Math.round(r.top - GAP)}px`
      } else {
        tip.dataset.pos = 'bottom'
        tip.style.top = `${Math.round(r.bottom + GAP)}px`
      }
    }

    function show(el: HTMLElement) {
      if (!tip) return
      if (!wantsTip(el)) { hide(); return }
      anchor = el
      tip.textContent = ''
      tip.append(document.createTextNode(el.dataset.tip ?? ''))
      if (el.dataset.tipBadge) {
        const b = document.createElement('span')
        b.className = 'fx-tip-badge'
        b.textContent = el.dataset.tipBadge
        tip.append(b)
      }
      if (el.dataset.tipKbd) {
        const k = document.createElement('kbd')
        k.className = 'fx-kbd'
        k.textContent = el.dataset.tipKbd
        tip.append(k)
      }
      tip.setAttribute('data-open', '')
      place(el)
    }

    const onOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      const el = tipTarget(e.target)
      if (el && el !== anchor) show(el)
      else if (!el && anchor) hide()
    }
    const onOut = (e: PointerEvent) => {
      if (!anchor) return
      const to = e.relatedTarget
      if (to instanceof Node && anchor.contains(to)) return
      // Si el control tiene el foco de teclado, el tooltip se queda.
      if (document.activeElement === anchor && anchor.matches(':focus-visible')) return
      hide()
    }
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target
      const el = tipTarget(target)
      if (el && target instanceof Element && target.matches(':focus-visible')) show(el)
      else hide()
    }
    const onFocusOut = () => hide()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hide() }

    document.addEventListener('pointerover', onOver)
    document.addEventListener('pointerout', onOut)
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    document.addEventListener('pointerdown', hide, true)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('scroll', hide, { capture: true, passive: true })
    window.addEventListener('resize', hide)
    return () => {
      document.removeEventListener('pointerover', onOver)
      document.removeEventListener('pointerout', onOut)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
      document.removeEventListener('pointerdown', hide, true)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
    }
  }, [])

  return <div ref={ref} className="fx-tip" aria-hidden="true" />
}
