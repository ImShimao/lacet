/** Les sélecteurs communs à tous les écrans : le segment, la tuile, le nombre qu'on monte et qu'on baisse. */

import { useState } from 'react'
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
