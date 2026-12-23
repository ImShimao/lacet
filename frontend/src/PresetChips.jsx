import { useState } from 'react'
import Icon from './Icon.jsx'
import { Block } from './AccountParts.jsx'
import { parsePresets, presets, setPresets } from './presets'
import { minutes } from './runFormat'
import { dec, t } from './i18n'

/**
 * Une liste de raccourcis en puces : la croix en retire un, « Ajouter » en
 * ajoute un. Une liste tapée d'un trait (« 3 · 5 · 10 ») se lisait comme un
 * texte, pas comme des touches.
 */
export default function PresetChips({ kind, title, unit, onChange }) {
  const [list, setList] = useState(() => presets(kind))
  const [adding, setAdding] = useState(false)
  const keep = (next) => {
    setPresets(kind, next)
    setList(next)
    onChange?.()
  }
  const add = (text) => {
    const [value] = parsePresets(text) ?? []
    if (value) keep(parsePresets([...list, value].join(' ')))
    setAdding(false)
  }
  return (
    <Block
      title={title}
      trailing={list.length < 6 && !adding && <button className="block-set__act" onClick={() => setAdding(true)} aria-label={t('Ajouter une valeur, en {unit}', { unit })}>{t('Ajouter')}</button>}
    >
      <div className="picks">
        {list.map((v) => {
          const text = kind === 'duration' ? minutes(v) : <>{String(v).replace('.', dec())} <small>{unit}</small></>
          // La dernière reste : sans aucun raccourci, l'accueil reprendrait ceux d'origine.
          return list.length > 1
            ? <button key={v} onClick={() => keep(list.filter((x) => x !== v))} aria-label={t('Retirer {v} {unit}', { v, unit })}>{text}<Icon name="close" size={14} /></button>
            : <span key={v}>{text}</span>
        })}
        {adding && (
          <input
            autoFocus
            inputMode="decimal"
            aria-label={t('Nouvelle valeur, en {unit}', { unit })}
            placeholder={unit}
            onBlur={(e) => add(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        )}
      </div>
    </Block>
  )
}
