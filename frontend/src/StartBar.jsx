/**
 * La barre du haut de l'accueil : d'où l'on part, et où l'on va. Toucher un nom
 * ouvre la recherche de ce lieu-là.
 */
import Icon from './Icon.jsx'
import { t } from './i18n'

export default function StartBar({ start, label, locating = false, ready = false, loading = false, journey = false, destination = null, onFind, onSwap, onClear }) {
  const from = label || (start ? t('Point choisi') : locating ? t('Localisation…') : t('D’où pars-tu ?'))
  if (!journey) {
    return (
      <div className="stage__top stage__top--from">
        <button className="from" onClick={() => onFind('start')}>
          <Icon name="pin" size={23} />
          <span>
            <b>{from}</b>
            {/* Les rues prêtes : la recherche part tout de suite, même sans réseau. */}
            <small>{ready ? t('Départ · prêt sans réseau') : loading ? t('Départ · rues en préparation') : t('Départ')}</small>
          </span>
          <Icon name="search" size={21} />
        </button>
      </div>
    )
  }
  return (
    <div className="stage__top stage__top--ends">
      <div className="ends">
        <svg className="ends__rail" width="24" height="96" viewBox="0 0 24 96" aria-hidden="true">
          <circle cx="12" cy="25" r="6" fill="currentColor" />
          <path d="M12 38v21" stroke="var(--pic-lace)" strokeWidth="4" strokeLinecap="round" strokeDasharray=".1 7" />
          <circle cx="12" cy="71" r="5" fill="none" stroke="currentColor" strokeWidth="3.5" />
        </svg>
        <span>
          <button onClick={() => onFind('start')} aria-label={t('Départ : {name}', { name: from })}>{from}</button>
          <span className="ends__to">
            <button onClick={() => onFind('to')} data-empty={!destination || undefined}>{destination ? destination.label || t('Point d\'arrivée') : t('Où vas-tu ?')}</button>
            {destination && <button className="ends__clear" onClick={onClear} aria-label={t('Effacer l\'arrivée')}><Icon name="close" size={19} /></button>}
          </span>
        </span>
        {destination && start && <button className="ends__swap" onClick={onSwap} aria-label={t('Inverser départ et arrivée')}><Icon name="updown" size={23} /></button>}
      </div>
    </div>
  )
}
