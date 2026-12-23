import { createPortal } from 'react-dom'
import useModal from './useModal'

import { t } from './i18n'
/**
 * Une question posée par-dessus l'écran : une feuille au bas, un titre, et un
 * seul bouton qui valide. Toucher à côté la referme sans rien changer.
 */
export default function AskSheet({ title, caption = null, label = title, action = t('Valider'), onAct, disabled = false, onClose, children }) {
  const panel = useModal(onClose)
  return createPortal(
    <div className="asksheet" onClick={onClose}>
      <div className="asksheet__panel" ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
        <span className="asksheet__grip" aria-hidden="true" />
        {title && (
          <header className="asksheet__head">
            <h2>{title}</h2>
            {caption && <span>{caption}</span>}
          </header>
        )}
        {children}
        <button className="btn btn--primary btn--big" onClick={onAct} disabled={disabled}>{action}</button>
      </div>
    </div>,
    document.body,
  )
}
