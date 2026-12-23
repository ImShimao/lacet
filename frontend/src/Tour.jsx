/**
 * La visite guidée : après les trois pages d'accueil, des bulles posées sur
 * l'écran lui-même montrent où sont les choses — le départ, la longueur, les
 * filtres, le bouton qui cherche. Les pages disaient ce que fait l'app ; elles
 * ne montraient pas où toucher.
 *
 * Une fois, comme l'accueil. Chaque bulle éclaire son élément (le reste de
 * l'écran s'assombrit) et se pose dessous, ou dessus s'il n'y a pas la place.
 * Un élément absent — pas de règle en mode trajet, par exemple — est sauté.
 *
 * La barre d'onglets n'a pas de bulle : elle porte ses mots (« Mes parcours »,
 * « Mon compte »). L'éclairage glisse d'un élément au suivant, comme les
 * repères d'iOS, pour qu'on suive où l'œil doit aller ; des points disent où
 * l'on en est, « Retour » revient d'un cran, Échap arrête.
 */

import { useEffect, useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { t } from './i18n'

const KEY = 'lacet.visite'
// Après le lancement animé, comme l'accueil (`Welcome.jsx`).
const SHOW_AFTER_MS = 1900
// L'éclairage déborde un peu de l'élément, et la bulle garde 16 px du bord.
const HALO = 6
const EDGE = 16
const GAP = 14

// Dans l'ordre où l'œil lit l'écran : la barre du haut, la colonne d'outils,
// puis le panneau du bas. Les quatre outils de la carte tiennent dans une
// seule bulle : séparés, ils faisaient la moitié de la visite.
export const STEPS = [
  { target: '.from', title: 'Le départ', text: 'Touche ici pour partir d’ailleurs : une adresse, un parc, un lieu déjà choisi. Le cercle bleu montre jusqu’où ira ta boucle, à peu près.' },
  { target: '.stage__tools', title: 'Les outils de la carte', text: 'De haut en bas : changer le fond, te retrouver, personnaliser le parcours. Ton doigt posé longtemps sur la carte ouvre aussi ce qu’on peut faire d’un lieu.' },
  { target: '.panel--home > .seg:first-child', title: 'Boucle ou trajet', text: 'Une boucle revient à ta porte ; « Aller à… » t’emmène quelque part.' },
  { target: '.num', title: 'La longueur', text: 'Touche le chiffre pour le taper, ou « kilomètres » pour choisir un temps. La règle, dessous, se fait glisser.' },
  { target: '.looks', title: 'Les filtres', text: 'Course ou vélo, terrain, relief, ce que tu évites : touche ici pour choisir ce que tu veux sous tes pieds.' },
  { target: '.panel .btn--big', title: 'Trouver ma boucle', text: 'Lacet propose plusieurs boucles, notées A, B ou C selon leur sécurité.' },
]

/** Pour « Revoir la visite » (Mon compte) : elle se reposera à son prochain affichage. */
export function forgetTour() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Sans stockage, elle n'avait de toute façon pas été retenue.
  }
}

export function tourSeen() {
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
    // Sans stockage, la visite reviendra : rien ne casse.
  }
}

/**
 * Où poser la bulle : sous l'élément s'il reste assez de place, sinon dessus ;
 * la flèche vise le milieu de l'élément, même quand la bulle bute sur un bord.
 */
export function placeBubble(rect, view, width = 320, height = 170) {
  const w = Math.min(width, view.w - 2 * EDGE)
  const below = view.h - rect.bottom - HALO - GAP >= height
  const left = Math.min(view.w - EDGE - w, Math.max(EDGE, rect.left + rect.width / 2 - w / 2))
  const arrow = Math.min(w - 24, Math.max(24, rect.left + rect.width / 2 - left))
  return below
    ? { below, left, width: w, top: rect.bottom + HALO + GAP, arrow }
    : { below, left, width: w, bottom: view.h - rect.top + HALO + GAP, arrow }
}

/** Là où la visite se pose : `#root`, le cadre de l'app. */
const frame = () => document.getElementById('root') ?? document.body

export default function Tour({ onDone = () => {}, delay = SHOW_AFTER_MS }) {
  const [open, setOpen] = useState(false)
  const [steps, setSteps] = useState([])
  const [i, setI] = useState(0)
  const [rect, setRect] = useState(null)

  // Les étapes dont l'élément est à l'écran, relevées à l'ouverture.
  useLayoutEffect(() => {
    if (tourSeen()) return undefined
    const timer = setTimeout(() => {
      const shown = STEPS.filter((s) => document.querySelector(s.target))
      if (!shown.length) return
      setSteps(shown)
      setOpen(true)
    }, delay)
    return () => clearTimeout(timer)
  }, [])

  const step = steps[i]
  useLayoutEffect(() => {
    if (!open || !step) return undefined
    // Mesuré dans le repère du cadre, pas de la fenêtre : sur grand écran,
    // l'app tient dans un cadre de téléphone dont le `transform` devient le
    // repère des éléments `fixed`, et la bulle partait de 200 px à droite.
    const measure = () => {
      const el = document.querySelector(step.target)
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
    // selon le pointeur, sans que la fenêtre change de taille, et la bulle
    // restait alors hors du cadre, l'écran seulement grisé. Le cadre et
    // l'élément, observés, redonnent la place à chaque changement.
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    watch?.observe(frame())
    const el = document.querySelector(step.target)
    if (el) watch?.observe(el)
    return () => {
      window.removeEventListener('resize', measure)
      watch?.disconnect()
    }
  }, [open, step])

  const last = i === steps.length - 1
  const finish = () => {
    remember()
    setOpen(false)
    onDone()
  }

  // Au clavier : flèches pour avancer ou reculer, Échap pour arrêter.
  useEffect(() => {
    if (!open) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') finish()
      else if (event.key === 'ArrowRight') setI((n) => Math.min(n + 1, steps.length - 1))
      else if (event.key === 'ArrowLeft') setI((n) => Math.max(n - 1, 0))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!open || !step || !rect) return null

  const place = placeBubble(rect, rect.view)

  return createPortal(
    // Toucher le voile avance d'une bulle, comme les repères d'iOS : on n'y
    // reste jamais coincé, même si la bulle venait à manquer.
    <div
      className="tour"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-title"
      onClick={(event) => {
        if (event.target.closest('.tour__bubble')) return
        if (last) finish()
        else setI(i + 1)
      }}
    >
      {/* Sans clé : le même trou glisse d'un élément au suivant (transition
          CSS sur sa place et sa taille). La bulle, elle, repart en fondu. */}
      <div
        className="tour__hole"
        style={{ left: rect.left - HALO, top: rect.top - HALO, width: rect.width + 2 * HALO, height: rect.height + 2 * HALO, borderRadius: rect.round }}
      >
        {/* Une onde part de l'élément à chaque bulle : l'œil y va tout seul. */}
        <i key={i} className="tour__ping" />
      </div>
      <div
        key={`bubble-${i}`}
        className={`tour__bubble ${place.below ? 'tour__bubble--below' : 'tour__bubble--above'}`}
        style={{ left: place.left, width: place.width, top: place.top, bottom: place.bottom, '--arrow': `${place.arrow}px` }}
      >
        <div className="tour__head">
          <h2 id="tour-title">{t(step.title)}</h2>
          {/* Toujours là, en haut comme sur iOS : on arrête à n'importe quelle bulle. */}
          {!last && (
            <button className="tour__skip" onClick={finish}>
              {t('Passer')}
            </button>
          )}
        </div>
        <p>{t(step.text).replace(/« /g, '«\u00a0').replace(/ »/g, '\u00a0»')}</p>
        <div className="tour__foot">
          <span className="tour__dots" role="img" aria-label={t('Étape {n} sur {total}', { n: i + 1, total: steps.length })}>
            {steps.map((_, n) => (
              <i key={n} className={n === i ? 'on' : undefined} />
            ))}
          </span>
          {i > 0 && (
            <button className="tour__back" onClick={() => setI(i - 1)}>
              {t('Retour')}
            </button>
          )}
          <button className="btn btn--primary tour__next" onClick={last ? finish : () => setI(i + 1)}>
            {last ? t("C'est parti") : t('Suivant')}
          </button>
        </div>
      </div>
    </div>,
    frame(),
  )
}
