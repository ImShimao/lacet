/**
 * La barre au-dessus des boucles trouvées, à la place de la recherche : revenir,
 * ce qu'on a demandé, et les filtres. Sur la fiche, il n'en reste que deux
 * ronds, pour laisser la carte.
 */
import Icon from './Icon.jsx'

import { t } from './i18n'

export default function ResultBar({ sheet, ask, onHome, onPeek, onOpenFilters, onShare, waiting = false }) {
  if (sheet === 'full') {
    return (
      <div className="stage__top stage__top--sheet">
        <button className="askbar__round" onClick={onPeek} aria-label={t('Revenir aux boucles')}>
          <Icon name="chevronLeft" size={22} />
        </button>
        <button className="askbar__round" onClick={onShare} aria-label={t('Envoyer ce parcours')}>
          <Icon name="share" size={22} />
        </button>
      </div>
    )
  }
  const comparing = sheet === 'compare'
  const [first, ...others] = (comparing ? t('Comparer') : ask).split(' · ')
  return (
    <div className="stage__top stage__top--results">
      <div className={comparing ? 'askbar askbar--title' : 'askbar'}>
        <button onClick={comparing ? onPeek : onHome} aria-label={comparing ? t('Revenir aux boucles') : t('Revenir au générateur')}>
          <Icon name="chevronLeft" size={22} />
        </button>
        {comparing ? (
          <b>{first}</b>
        ) : (
          // Pendant la recherche, elle dit seulement ce qu'on a demandé.
          <button className="askbar__ask" onClick={onOpenFilters} disabled={waiting}>
            <b>{first}</b>
            <span>{others.join(' · ')}</span>
            {!waiting && <Icon name="sliders" size={21} />}
          </button>
        )}
      </div>
    </div>
  )
}
