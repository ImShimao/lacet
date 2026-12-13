/**
 * Glisser vers la droite pour revenir en arrière, comme partout sur iPhone.
 *
 * La page suit le doigt ; lâchée au-delà d'un tiers de l'écran, ou d'un geste
 * vif, elle sort et l'on revient — sinon elle reprend sa place. Seul un
 * mouvement franchement horizontal compte : le reste fait défiler la page. Ce
 * qui se glisse déjà (une carte, un curseur, un champ, une feuille ouverte) garde
 * son geste.
 */
import { useEffect, useRef } from 'react'
import { haptic } from './platform'

const OWN_GESTURE = 'input, textarea, [role="slider"], [role="dialog"], [role="listbox"], .pop__scrim, .maplibregl-map'
// En deçà, on ne sait pas encore si le doigt glisse ou fait défiler.
const SLOP_PX = 12
const FLICK_PX_PER_MS = 0.5
const EXIT_MS = 180

/** `page` : la page ouverte, dont l'élément change avec elle. */
export function useSwipeBack(ref, page, onBack) {
  const back = useRef(onBack)
  back.current = onBack
  const enabled = Boolean(onBack)

  useEffect(() => {
    const el = ref.current
    if (!el || !enabled) return undefined
    // Toute la zone répond, même sous une page courte ; seule la page bouge.
    const zone = el.closest('.side__body') ?? el
    let from = null
    let dx = 0
    let timer = null

    const settle = (x, done = null) => {
      el.style.transition = `transform ${EXIT_MS}ms var(--ease), opacity ${EXIT_MS}ms`
      el.style.transform = x ? `translateX(${x}px)` : ''
      el.style.opacity = x ? '0' : ''
      timer = setTimeout(done ?? (() => (el.style.transition = '')), EXIT_MS)
    }
    const start = (e) => {
      if (e.touches.length !== 1 || e.target.closest(OWN_GESTURE)) {
        // Un second doigt au milieu du geste : la page reprend sa place.
        if (from?.sliding) settle(0)
        from = null
        return
      }
      from = { x: e.touches[0].clientX, y: e.touches[0].clientY, at: e.timeStamp, sliding: false }
      dx = 0
    }
    const move = (e) => {
      if (!from) return
      dx = e.touches[0].clientX - from.x
      const dy = Math.abs(e.touches[0].clientY - from.y)
      if (!from.sliding) {
        if (Math.max(Math.abs(dx), dy) < SLOP_PX) return
        if (dx < 1.5 * dy) {
          from = null
          return
        }
        from.sliding = true
        // L'entrée de la page, encore en cours, garderait la main sur `transform`.
        el.style.animation = 'none'
        el.style.transition = 'none'
      }
      e.preventDefault()
      el.style.transform = `translateX(${Math.max(0, dx - SLOP_PX)}px)`
    }
    const end = (e) => {
      if (!from?.sliding) {
        from = null
        return
      }
      const width = el.clientWidth || 390
      const flick = dx / Math.max(1, e.timeStamp - from.at) > FLICK_PX_PER_MS
      from = null
      if (e.type !== 'touchcancel' && (dx > width / 3 || (flick && dx > 40))) {
        haptic('tickHaptic')
        settle(width, () => back.current?.())
      } else settle(0)
    }

    zone.addEventListener('touchstart', start, { passive: true })
    // Non passif : une fois la page prise, elle ne défile plus sous le doigt.
    zone.addEventListener('touchmove', move, { passive: false })
    zone.addEventListener('touchend', end)
    zone.addEventListener('touchcancel', end)
    return () => {
      clearTimeout(timer)
      zone.removeEventListener('touchstart', start)
      zone.removeEventListener('touchmove', move)
      zone.removeEventListener('touchend', end)
      zone.removeEventListener('touchcancel', end)
    }
  }, [ref, enabled, page])
}
