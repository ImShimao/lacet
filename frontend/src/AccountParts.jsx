/**
 * Les morceaux des pages de « Mon compte » : un titre et ce qu'il règle, posés
 * sur le fond de la page. Sans cartes autour : une carte par famille, dans une
 * page qui n'a qu'un sujet, dessinait des boîtes dans des boîtes.
 */
import { useState } from 'react'
import { haptic } from './platform'
import Icon from './Icon.jsx'
import PlusTag from './PlusTag.jsx'
import { Segmented } from './Controls.jsx'
import { t, tx } from './i18n'

/** Une famille : son titre, un mot d'explication, ce qu'elle règle. */
export function Block({ title, hint = null, plus = false, trailing = null, children }) {
  return (
    <section className="block-set" aria-label={tx(title)}>
      <h3>{tx(title)}{plus && <PlusTag />}{hint && <span>{tx(hint)}</span>}{trailing}</h3>
      {children}
    </section>
  )
}

/** Deux à quatre mots sous leur titre. */
export const Choice = ({ title, hint, ...choice }) => <Block title={title} hint={hint}><Segmented {...choice} /></Block>

/** Des images à choisir, une seule allumée. `options` : `[{ key, label, sub, pic }]`. */
export const PicChoice = ({ title, hint, options, value, onChange, className = 'pics' }) => (
  <Block title={title} hint={hint}>
    <div className={className} role="radiogroup" aria-label={t(title)}>
      {options.map((o) => (
        <button
          key={String(o.key)}
          role="radio"
          aria-checked={o.key === value}
          onClick={() => {
            if (o.key === value) return
            haptic('tickHaptic')
            onChange(o.key)
          }}
        >
          {o.pic}
          <b>{tx(o.label)}</b>
          {o.sub && <small>{tx(o.sub)}</small>}
        </button>
      ))}
    </div>
  </Block>
)

/** Un interrupteur, son nom et une précision. */
export const Switch = ({ icon, label, sub, on, onChange }) => (
  <button
    className="toggle"
    role="switch"
    aria-checked={on}
    onClick={() => {
      haptic('tickHaptic')
      onChange(!on)
    }}
  >
    {icon && <Icon name={icon} size={24} />}
    <span><b>{tx(label)}</b>{sub && <small>{tx(sub)}</small>}</span>
    <i aria-hidden="true" />
  </button>
)

/** Une ligne qui mène ailleurs : son icône, son nom, l'état du moment. */
export const Go = ({ icon, label, value = null, onClick }) => (
  <button className="golink" onClick={onClick}>
    <Icon name={icon} size={23} />
    <b>{tx(label)}</b>
    <span>{value}</span>
    <Icon name="chevronRight" size={18} />
  </button>
)

/** Ce qu'il faut savoir de la page, en une ligne, tout en bas. */
export const Note = ({ icon = 'info', children }) => <p className="footnote"><Icon name={icon} size={19} /><span>{children}</span></p>

/** Ce qui efface : en rouge, et jamais au premier toucher. */
export function Danger({ label, confirm, onConfirm }) {
  const [asking, setAsking] = useState(false)
  if (!asking) return <button className="danger-btn" onClick={() => setAsking(true)}><Icon name="trash" size={20} />{tx(label)}</button>
  return (
    <div className="danger-ask">
      <button className="btn" onClick={() => setAsking(false)}>{t('Annuler')}</button>
      <button
        className="btn btn--danger"
        onClick={async () => {
          await onConfirm()
          setAsking(false)
        }}
      >
        {tx(confirm)}
      </button>
    </div>
  )
}
