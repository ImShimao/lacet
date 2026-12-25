/**
 * Les conseils du premier lancement : tous d'affilée, avant la première recherche.
 * Ils venaient un par un, chacun sur l'écran qu'il explique, et l'idée du jour les
 * faisait attendre : on avait cherché trois boucles sans en avoir lu un.
 *
 * Un toucher passe au suivant, « Passer » ou Échap les ferme tous. Ceux des boucles
 * se lisent aussi à l'accueil : une image les montre, dessinée avec les vraies
 * pièces de l'écran. « À propos › Astuces » les fait revenir.
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import RouteCards from './RouteCards.jsx'
import { SafetyRow } from './SafetyPanel.jsx'
import { t } from './i18n'

const KEY = 'lacet.visite'
// Le lancement s'efface en 1,4 s (`Launch.jsx`) : la bulle visait sinon un élément
// encore en route. Après l'accueil de première ouverture, le panneau se pose vite,
// et l'on doit lire avant de chercher.
const AFTER_LAUNCH_MS = 1800
const SETTLE_MS = 500
// L'éclairage déborde un peu de l'élément, et la bulle garde 16 px du bord.
const HALO = 6
const EDGE = 16
const GAP = 14
// Le rond éclairé sur la carte, réduit quand le panneau n'en laisse qu'une bande.
const SPOT = { least: 44, most: 120 }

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

const line = (points) => points.map(([x, y]) => [x / 1000, y / 1000])
/** Trois boucles inventées, pour l'image : au premier lancement, il n'y en a pas encore. */
const LOOPS = [
  { id: 'a', distance_m: 5000, ascent_m: 12, safety: { grade: 'A', protected_share: 0.8 }, geometry: line([[0, 0], [2, 3], [1, 6], [4, 8], [8, 7], [9, 4], [6, 3], [7, 1], [3, -1], [0, 0]]) },
  { id: 'b', distance_m: 5200, ascent_m: 24, safety: { grade: 'A' }, geometry: line([[0, 0], [-2, 2], [-6, 3], [-6, 6], [-3, 8], [0, 7], [2, 4], [0, 0]]) },
  { id: 'c', distance_m: 4900, ascent_m: 31, safety: { grade: 'B' }, geometry: line([[0, 0], [3, 1], [6, 0], [8, 3], [6, 6], [7, 9], [3, 8], [2, 5], [0, 0]]) },
]
const Found = () => <RouteCards routes={LOOPS} selected={LOOPS[0]} />
const Graded = () => <SafetyRow route={LOOPS[0]} />

const SEARCH = '.panel--home .btn--big'
const TIPS = [
  { key: 'length', target: '.ruler', Pic: Slide, text: 'Glisse pour choisir ta distance' },
  { key: 'looks', target: '.looks', Pic: Tap, text: 'Route ou chemin, plat ou côtes : choisis ici' },
  { key: 'from', target: '.from', Pic: Tap, text: 'Touche ici pour partir d’ailleurs' },
  { key: 'map', target: '.stage', spot: true, Pic: Hold, text: 'Laisse ton doigt sur la carte pour partir de là, y passer ou l’éviter' },
  { key: 'cards', target: SEARCH, Show: Found, Pic: Tap, text: 'Lance la recherche, puis touche une boucle pour la voir' },
  { key: 'grade', target: SEARCH, Show: Graded, Pic: Tap, text: 'Touche sa note pour savoir d’où elle vient' },
]

/** « À propos › Astuces » : ils reviendront, depuis le premier. */
export function forgetTour() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Sans stockage, elles n'avaient de toute façon pas été retenues.
  }
}

/** Déjà lus, ou passés. Un nombre vient d'avant, quand ils se lisaient un par un : à revoir en entier. */
export function toured() {
  try {
    return localStorage.getItem(KEY) === 'oui'
  } catch {
    return false
  }
}

function remember() {
  try {
    localStorage.setItem(KEY, 'oui')
  } catch {
    // Sans stockage, ils reviendront : rien ne casse.
  }
}

/**
 * Où poser la bulle : sous l'élément s'il reste assez de place, sinon dessus ;
 * la flèche vise le milieu de l'élément, même quand la bulle bute sur un bord.
 */
export function placeBubble(rect, view, width = 320, height = 130) {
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
/** VoiceOver lit le conseil dès qu'il paraît ; le cadre de focus reste aux boutons qu'on atteint au clavier. */
const focus = (el) => el?.focus({ preventScroll: true })

const boxOf = (selector) => document.querySelector(selector)?.getBoundingClientRect()

/** Le rond à éclairer sur la carte : au milieu de ce qu'en laissent la barre du haut, le panneau et les boutons. */
function mapSpot() {
  const map = boxOf('.stage')
  const tools = boxOf('.stage__tools')
  const right = tools?.width ? tools.left : map.right
  const top = boxOf('.from')?.bottom ?? map.top
  const bottom = boxOf('.side')?.top ?? map.bottom
  const size = Math.max(SPOT.least, Math.min(SPOT.most, bottom - top - 4 * HALO))
  const left = (map.left + right - size) / 2
  const y = (top + bottom - size) / 2
  return { left, top: y, right: left + size, bottom: y + size, width: size, height: size }
}

/** `ready` : l'accueil est posé, rien d'autre n'y demande l'œil. `onDone` : ils sont lus, ou passés. */
export default function Tour({ ready, onDone }) {
  // Ceux que l'écran permet de montrer, ou `null` tant qu'il n'est pas prêt.
  const [tips, setTips] = useState(null)
  const [step, setStep] = useState(0)
  const [rect, setRect] = useState(null)
  const tip = tips?.[step]

  useEffect(() => {
    setTips(null)
    if (!ready) return undefined
    const timer = setTimeout(
      () => setTips(TIPS.filter(({ target }) => document.querySelector(target))),
      document.querySelector('.launch') ? AFTER_LAUNCH_MS : SETTLE_MS,
    )
    return () => clearTimeout(timer)
  }, [ready])

  useLayoutEffect(() => {
    setRect(null)
    if (!tip) return undefined
    // Mesuré dans le repère du cadre, pas de la fenêtre : sur grand écran,
    // l'app tient dans un cadre de téléphone dont le `transform` devient le
    // repère des éléments `fixed`, et la bulle partait de 200 px à droite.
    const measure = () => {
      const el = document.querySelector(tip.target)
      if (!el) return setRect(null)
      const r = tip.spot ? mapSpot() : el.getBoundingClientRect()
      const f = frame().getBoundingClientRect()
      // L'arrondi suit celui de l'élément, élargi du halo : une gélule reste
      // une gélule, un carré arrondi reste un carré arrondi.
      const half = Math.min(r.width, r.height) / 2
      const round = tip.spot ? half : Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 12, half)
      setRect({ left: r.left - f.left, top: r.top - f.top, width: r.width, height: r.height, bottom: r.bottom - f.top, round: round + HALO, view: { w: f.width, h: f.height } })
    }
    measure()
    window.addEventListener('resize', measure)
    // `resize` ne suffit pas : le cadre de téléphone apparaît ou disparaît selon
    // le pointeur, et le panneau grandit quand son contenu arrive.
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    for (const el of [frame(), document.querySelector(tip.target), document.querySelector('.side')]) if (el) watch?.observe(el)
    return () => {
      window.removeEventListener('resize', measure)
      watch?.disconnect()
    }
  }, [tip])

  const finish = () => {
    remember()
    setTips(null)
    setStep(0)
    onDone?.()
  }
  const last = tips && step === tips.length - 1
  const next = () => (last ? finish() : setStep(step + 1))
  const finishRef = useRef(finish)
  finishRef.current = finish
  useEffect(() => {
    if (!tip) return undefined
    const onKey = (event) => event.key === 'Escape' && finishRef.current()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tip])

  if (!tip || !rect) return null
  const place = placeBubble(rect, rect.view)
  const { Pic, Show } = tip
  return createPortal(
    // Une clé par conseil : le suivant se rejoue, et VoiceOver le lit.
    <div key={tip.key} ref={focus} tabIndex={-1} className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-say" onClick={next}>
      <div
        className="tour__hole"
        style={{ left: rect.left - HALO, top: rect.top - HALO, width: rect.width + 2 * HALO, height: rect.height + 2 * HALO, borderRadius: rect.round }}
      />
      <div
        className={`tour__bubble ${place.below ? 'tour__bubble--below' : 'tour__bubble--above'}`}
        style={{ left: place.left, width: place.width, top: place.top, bottom: place.bottom, '--arrow': `${place.arrow}px` }}
      >
        {Show && <div className="tour__pic" inert="" aria-hidden="true"><Show /></div>}
        <div className="tour__line">
          <svg width="58" height="34" viewBox="0 0 58 34" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><Pic /></svg>
          <b id="tour-say" className="tour__say">{t(tip.text)}</b>
        </div>
        <div className="tour__foot">
          <span className="tour__dots" aria-hidden="true">{tips.map((x, i) => <i key={x.key} data-on={i === step || undefined} />)}</span>
          {!last && <button onClick={(e) => { e.stopPropagation(); finish() }}>{t('Passer')}</button>}
          {/* Le toucher remonte à l'écran entier, qui passe au suivant. */}
          <button className="tour__next">{last ? t('C’est parti') : t('Suivant')}</button>
        </div>
      </div>
    </div>,
    frame(),
  )
}
