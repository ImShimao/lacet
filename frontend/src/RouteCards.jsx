/**
 * Les boucles trouvées, en vignettes : leur forme, leur longueur, leur note et
 * leur montée. On en touche une, la carte la montre et les chiffres changent
 * sur place.
 */
import { useEffect, useMemo, useRef } from 'react'
import Icon from './Icon.jsx'
import { Grade } from './SafetyPanel.jsx'
import { km } from './format'
import { sketch } from './routeDraw'
import { unitLabel } from './units'

import { t } from './i18n'

const SIZE = 44

/** La forme de la boucle, son départ en blanc. */
export function LoopShape({ geometry, size = SIZE }) {
  const shape = useMemo(() => {
    // Une centaine de points suffit à 44 px.
    const step = Math.max(1, Math.floor((geometry?.length ?? 0) / 120))
    return sketch(geometry?.filter((_, i) => i % step === 0 || i === geometry.length - 1), SIZE, SIZE, 5)
  }, [geometry])
  if (!shape) return null
  return (
    <svg className="loopshape" width={size} height={size} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
      <path d={shape.d} />
      <circle cx={shape.start[0]} cy={shape.start[1]} r="4" />
    </svg>
  )
}

export default function RouteCards({ routes, selected, onSelect, onOpenDetail, known, held, children }) {
  const track = useRef(null)
  const cardOf = (id) => track.current?.querySelector(`[data-id="${CSS.escape(String(id))}"]`)

  // Une boucle choisie sur la carte vient se montrer dans la bande. Calculé à la
  // main : `scrollIntoView` ferait aussi défiler le panneau.
  const first = useRef(true)
  useEffect(() => {
    const el = track.current
    const card = cardOf(selected?.id)
    if (!el || !card) return
    const still = first.current || matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ left: card.offsetLeft - (el.clientWidth - card.offsetWidth) / 2, behavior: still ? 'auto' : 'smooth' })
    first.current = false
  }, [selected?.id])

  const onKeyDown = (e) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    const next = step && routes[routes.findIndex((r) => r.id === selected?.id) + step]
    if (!next) return
    e.preventDefault()
    onSelect(next)
    cardOf(next.id)?.focus({ preventScroll: true })
  }

  return (
    <div className="cards" ref={track} onKeyDown={onKeyDown}>
      {routes.map((r) => {
        const on = r.id === selected?.id
        return (
          <button
            key={r.id}
            data-id={r.id}
            className={`rcard ${on ? 'rcard--on' : ''}`}
            aria-pressed={on}
            // Toucher la vignette déjà choisie ouvre sa fiche : c'est le geste
            // qu'on tente naturellement.
            onClick={() => (on ? onOpenDetail?.() : onSelect(r))}
          >
            <LoopShape geometry={r.geometry} />
            <span>
              <b>
                {km(r.distance_m, 1)} {unitLabel()}
                {held?.has(r.id) && (
                  <i className="rcard__held" title={t('Tient toute ta demande')}>
                    <Icon name="check" size={12} />
                  </i>
                )}
              </b>
              <em>
                <Grade grade={r.safety?.grade} />
                {r.ascent_m == null ? '—' : `+${Math.round(r.ascent_m)} m`}
                {known?.has(r.id) && <Icon name="history" size={14} title={t('Déjà couru')} />}
              </em>
            </span>
          </button>
        )
      })}
      {children}
    </div>
  )
}
