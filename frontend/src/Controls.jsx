/** Les sélecteurs communs à tous les écrans : le segment, la tuile, la règle, le nombre qu'on monte et qu'on baisse. */

import { useLayoutEffect, useRef, useState } from 'react'
import { haptic } from './platform'
import { t } from './i18n'
import Icon from './Icon.jsx'

/** Une image et un mot, à toucher. */
export function Tile({ label, icon, on, onClick, focusFirst = false }) {
  return (
    <button
      className={`tile ${on ? 'tile--on' : ''}`}
      aria-pressed={on}
      onClick={onClick}
      data-autofocus={focusFirst || undefined}
    >
      <Icon name={icon} size={24} />
      {label}
    </button>
  )
}

/** Deux à quatre mots : la pastille glisse jusqu'au choix. */
export function Segmented({ options, value, onChange }) {
  const at = options.findIndex((o) => o.key === value)
  return (
    // La pastille glisse d'un choix à l'autre (`seg--slide`) ; sans choix, rien.
    <div className={at >= 0 ? 'seg seg--slide' : 'seg'} style={{ '--n': options.length, '--at': at }}>
      {options.map((o) => (
        <button
          key={String(o.key)}
          aria-pressed={value === o.key}
          aria-label={t(o.title)}
          title={t(o.title)}
          onClick={() => {
            // Un tapotement au changement de choix, comme les sélecteurs d'iOS.
            if (o.key !== value) haptic('tickHaptic')
            onChange(o.key)
          }}
        >
          {t(o.label)}
        </button>
      ))}
    </div>
  )
}

// L'écart entre deux graduations, en pixels.
const TICK = 12

/**
 * La règle graduée : elle défile sous le pouce, l'aiguille reste au milieu.
 *
 * `cfg` : ses bornes, son pas, une grande graduation tous les `major` pas ; `per`
 * pas tiennent entre deux graduations (un, d'ordinaire). `mark` écrit le nombre
 * rond au-dessus des grandes.
 */
export function Ruler({ value, cfg, label, text, mark, onSet }) {
  const ref = useRef(null)
  const px = TICK / (cfg.per ?? 1)
  const at = (v) => ((v - cfg.min) / cfg.step) * px
  // Où la règle est, d'elle-même ou parce qu'on l'y a mise.
  const rest = useRef(null)
  const clampStep = (v) => Math.min(cfg.max, Math.max(cfg.min, cfg.min + Math.round((v - cfg.min) / cfg.step) * cfg.step))
  const set = (v) => {
    const next = Math.round(clampStep(v) * 1000) / 1000
    // Au-delà du bout de la règle (60 km tapés au clavier), son défilement n'est pas un choix.
    if (Math.abs(at(next) - rest.current) < px / 2) return
    haptic('tickHaptic')
    rest.current = at(next)
    onSet(next)
  }

  // La règle suit la valeur quand elle change d'ailleurs (clavier, sport,
  // changement de mode), jamais celle qu'elle vient de poser : l'écran se
  // redessine après coup, et la ramenait en arrière sous le doigt.
  useLayoutEffect(() => {
    const target = at(clampStep(value))
    if (rest.current !== null && Math.abs(target - rest.current) < px / 2) return
    rest.current = target
    ref.current.scrollLeft = target
  })

  // Les grandes graduations tombent sur les nombres ronds (5, 10, 15 km).
  const every = cfg.major * cfg.step
  const first = Math.ceil(cfg.min / every) * every
  const shape = { width: at(cfg.max) + 1, '--major': `${cfg.major * px}px`, '--offset': `${at(first)}px` }
  return (
    <div className="ruler">
      <div
        ref={ref}
        className="ruler__track"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={cfg.min}
        aria-valuemax={cfg.max}
        aria-valuenow={value}
        aria-valuetext={text}
        onScroll={(e) => set(cfg.min + Math.round(e.currentTarget.scrollLeft / px) * cfg.step)}
        // Au doigt, la bande défile d'elle-même. À la souris (l'aperçu sur
        // ordinateur), il faut la tirer, ou tourner la molette.
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse') return
          const el = e.currentTarget
          const x0 = e.clientX
          const s0 = el.scrollLeft
          const move = (ev) => (el.scrollLeft = s0 - (ev.clientX - x0))
          const up = () => {
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', up)
          }
          window.addEventListener('pointermove', move)
          window.addEventListener('pointerup', up)
        }}
        onWheel={(e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY
        }}
        onKeyDown={(e) => {
          const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]
          if (!d) return
          e.preventDefault()
          set(value + d * cfg.step)
        }}
      >
        <span className="ruler__pad" />
        <span className="ruler__ticks" style={shape}>
          {/* Le chemin déjà dans la demande, en bleu jusqu'à l'aiguille. */}
          <i style={{ width: at(clampStep(value)) }} />
          {mark && Array.from({ length: Math.floor((cfg.max - first) / every) + 1 }, (_, i) => first + i * every).map((v) => (
            <b key={v} style={{ left: at(v) }} aria-hidden="true">{mark(v)}</b>
          ))}
        </span>
        <span className="ruler__pad" />
      </div>
      <span className="ruler__needle" aria-hidden="true" />
    </div>
  )
}

/** Valeur avec incréments, et saisie directe quand elle est autorisée. */
export function Stepper({ text, onStep, canDown, canUp, editable }) {
  const [typing, setTyping] = useState(null)

  const commit = () => {
    const parsed = parseFloat(String(typing).replace(',', '.'))
    if (Number.isFinite(parsed)) editable.onCommit(parsed)
    setTyping(null)
  }

  return (
    <div className="stepper">
      {editable && typing !== null ? (
        <input
          className="stepper__value stepper__input"
          value={typing}
          autoFocus
          inputMode="decimal"
          onChange={(e) => setTyping(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit()
            if (e.key === 'Escape') setTyping(null)
          }}
          aria-label={t('Valeur')}
        />
      ) : (
        <button
          className={`stepper__value ${editable ? 'stepper__value--editable' : ''}`}
          onClick={() => editable && setTyping(String(editable.value))}
          disabled={!editable}
          title={editable ? t('Cliquer pour saisir une valeur') : undefined}
        >
          {text}
        </button>
      )}
      <div className="stepper__pad">
        <button onClick={() => onStep(-1)} disabled={!canDown} aria-label={t('Diminuer')}>
          <Icon name="minus" size={18} />
        </button>
        <button onClick={() => onStep(1)} disabled={!canUp} aria-label={t('Augmenter')}>
          <Icon name="plus" size={18} />
        </button>
      </div>
    </div>
  )
}
