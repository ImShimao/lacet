import { useState } from 'react'
import { createPortal } from 'react-dom'
import useModal from './useModal'

import { t } from './i18n'
/**
 * Nommer un point de départ — ou une recherche — pour le retrouver d'un geste.
 *
 * On part presque toujours des mêmes endroits — de chez soi, du bureau, du
 * parking du club — et retaper l'adresse à chaque fois est le genre de friction
 * qui décide, certains soirs, de ne pas sortir.
 */
export default function PlaceSheet({
  title = t('Enregistrer ce départ'),
  hint = t('Il apparaîtra dans le menu du point de départ, et restera sur cet appareil.'),
  placeholder = t('Chez moi, Le boulot, Le club…'),
  suggestion,
  onSave,
  onClose,
}) {
  const [name, setName] = useState(suggestion || '')
  const panel = useModal(onClose)

  return createPortal(
    <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
      <div className="sheet__panel" ref={panel} tabIndex={-1}>
        <h3>{title}</h3>
        <p className="muted">{hint}</p>
        <input
          className="field"
          type="text"
          autoCapitalize="sentences"
          autoCorrect="off"
          placeholder={placeholder}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || !name.trim()) return
            // Le bouton d'où l'on vient reprend le curseur : sans ceci, la même
            // touche l'enfonçait, et la feuille se rouvrait.
            e.preventDefault()
            onSave(name.trim())
          }}
        />
        <div className="row">
          <button className="btn" onClick={onClose}>{t('Annuler')}</button>
          <button className="btn btn--primary" disabled={!name.trim()} onClick={() => onSave(name.trim())}>{t('Enregistrer')}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
