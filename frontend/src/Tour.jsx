/**
 * Les astuces : une seule à la fois, sur l'écran qu'elle explique, au moment où
 * elle sert. Elles étaient six bulles d'affilée avant la première recherche : on
 * les passait toutes, et l'on ne savait plus rien une minute après.
 *
 * L'ordre est celui où l'app se découvre. Une astuce attend que la précédente ait
 * été lue ; celles des boucles attendent donc qu'il y ait des boucles, et l'on
 * n'en voit jamais deux au même passage sur un écran. Un toucher n'importe où, ou
 * Échap, la referme. « À propos › Astuces » les fait revenir.
 */

import { useEffect, useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { t } from './i18n'

const KEY = 'lacet.visite'
// Le lancement s'efface en 1,4 s (`Launch.jsx`), et une feuille met un instant à
// se poser : la bulle visait sinon un élément encore en route.
const SHOW_AFTER_MS = 1800
// L'éclairage déborde un peu de l'élément, et la bulle garde 16 px du bord.
const HALO = 6
const EDGE = 16
const GAP = 14

const Slide = () => (
  <>
    <path d="M12 9.5 4.500 17l7.500 7.500M46 9.500 53.500 17 46 24.500" />
    <circle cx="29" cy="17" r="13" fill="currentColor" fillOpacity=".2" stroke="none" />
    <circle cx="29" cy="17" r="7.500" fill="currentColor" stroke="none" />
  </>
)
const Tap = () => (
  <>
    <circle cx="29" cy="17" r="15" strokeOpacity=".3" />
    <circle cx="29" cy="17" r="7.500" fill="currentColor" stroke="none" />
  </>
)
const Hold = () => (
  <>
    <circle cx="29" cy="17" r="15" strokeOpacity=".3" />
    <path d="M29 2a15 15 0 1 1-13 7.500" />
    <circle cx="29" cy="17" r="7.500" fill="currentColor" stroke="none" />
  </>
)

export const TIPS = [
  { key: 'length', on: 'home', target: '.ruler', Pic: Slide, text: 'Glisse pour choisir ta distance' },
  { key: 'cards', on: 'results', target: '.cards', Pic: Tap, text: 'Touche une boucle pour la voir sur la carte' },
  { key: 'looks', on: 'home', target: '.looks', Pic: Tap, text: 'Route ou chemin, plat ou côtes : choisis ici' },
  { key: 'grade', on: 'results', target: '.saferow', Pic: Tap, text: 'Touche la note pour savoir d’où elle vient' },
  { key: 'from', on: 'home', target: '.from', Pic: Tap, text: 'Touche ici pour partir d’ailleurs' },
  { key: 'map', on: 'home', target: '.stage__tools', Pic: Hold, text: 'Laisse ton doigt sur la carte pour partir de là, y passer ou l’éviter' },
]

/** « À propos › Astuces » : elles reviendront une à une, depuis la première. */
export function forgetTour() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Sans stockage, elles n'avaient de toute façon pas été retenues.
  }
}

/** Combien d'astuces ont été lues. « oui » : toutes, ou l'ancienne visite. */
function read() {
  try {
    const kept = localStorage.getItem(KEY)
    return kept === 'oui' ? TIPS.length : Number(kept) || 0
  } catch {
    return 0
  }
}

function remember(n) {
  try {
    localStorage.setItem(KEY, n >= TIPS.length ? 'oui' : String(n))
  } catch {
    // Sans stockage, l'astuce reviendra : rien ne casse.
  }
}

/**
 * Où poser la bulle : sous l'élément s'il reste assez de place, sinon dessus ;
 * la flèche vise le milieu de l'élément, même quand la bulle bute sur un bord.
 */
export function placeBubble(rect, view, width = 320, height = 100) {
  const w = Math.min(width, view.w - 2 * EDGE)
  const below = view.h - rect.bottom - HALO - GAP >= height
  const left = Math.min(view.w - EDGE - w, Math.max(EDGE, rect.left + rect.width / 2 - w / 2))
  const arrow = Math.min(w - 24, Math.max(24, rect.left + rect.width / 2 - left))
  return below
    ? { below, left, width: w, top: rect.bottom + HALO + GAP, arrow }
    : { below, left, width: w, bottom: view.h - rect.top + HALO + GAP, arrow }
}

/** Là où la bulle se pose : `#root`, le cadre de l'app. */
const frame = () => document.getElementById('root') ?? document.body

/** `screen` : l'écran prêt à recevoir une astuce, `home` ou `results`, ou `null`. */
export default function Tour({ screen }) {
  const [tip, setTip] = useState(null)
  const [rect, setRect] = useState(null)

  useEffect(() => {
    setTip(null)
    setRect(null)
    if (!screen) return undefined
    const timer = setTimeout(() => {
      const next = TIPS[read()]
      if (next?.on === screen && document.querySelector(next.target)) setTip(next)
    }, SHOW_AFTER_MS)
    return () => clearTimeout(timer)
  }, [screen])

  useLayoutEffect(() => {
    if (!tip) return undefined
    // Mesuré dans le repère du cadre, pas de la fenêtre : sur grand écran,
    // l'app tient dans un cadre de téléphone dont le `transform` devient le
    // repère des éléments `fixed`, et la bulle partait de 200 px à droite.
    const measure = () => {
      const el = document.querySelector(tip.target)
      if (!el) return setRect(null)
      const r = el.getBoundingClientRect()
      const f = frame().getBoundingClientRect()
      // L'arrondi suit celui de l'élément, élargi du halo : une gélule reste
      // une gélule, un carré arrondi reste un carré arrondi.
      const round = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 12, Math.min(r.width, r.height) / 2)
      setRect({ left: r.left - f.left, top: r.top - f.top, width: r.width, height: r.height, bottom: r.bottom - f.top, round: round + HALO, view: { w: f.width, h: f.height } })
    }
    measure()
    window.addEventListener('resize', measure)
    // `resize` ne suffit pas : le cadre de téléphone apparaît ou disparaît
    // selon le pointeur, sans que la fenêtre change de taille.
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    watch?.observe(frame())
    const el = document.querySelector(tip.target)
    if (el) watch?.observe(el)
    return () => {
      window.removeEventListener('resize', measure)
      watch?.disconnect()
    }
  }, [tip])

  const close = () => {
    remember(TIPS.indexOf(tip) + 1)
    setTip(null)
  }
  useEffect(() => {
    if (!tip) return undefined
    const onKey = (event) => event.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!tip || !rect) return null
  const place = placeBubble(rect, rect.view)
  const { Pic } = tip
  return createPortal(
    <div className="tour" role="dialog" aria-modal="true" aria-label={t('Astuce')} onClick={close}>
      <div
        className="tour__hole"
        style={{ left: rect.left - HALO, top: rect.top - HALO, width: rect.width + 2 * HALO, height: rect.height + 2 * HALO, borderRadius: rect.round }}
      />
      <button
        autoFocus
        className={`tour__bubble ${place.below ? 'tour__bubble--below' : 'tour__bubble--above'}`}
        style={{ left: place.left, width: place.width, top: place.top, bottom: place.bottom, '--arrow': `${place.arrow}px` }}
      >
        <svg width="58" height="34" viewBox="0 0 58 34" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><Pic /></svg>
        <b>{t(tip.text)}</b>
      </button>
    </div>,
    frame(),
  )
}
