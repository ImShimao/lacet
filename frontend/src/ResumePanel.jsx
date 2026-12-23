import { Danger } from './AccountParts.jsx'
import { km } from './format'
import { t } from './i18n'
import { SolidIcon } from './Icon.jsx'
import { minutes } from './runFormat'
import { unitLabel } from './units'

/**
 * La sortie coupée, retrouvée au lancement : l'app a été fermée en plein effort,
 * par iOS ou par une batterie vide. Elle prend la place de l'accueil, trace sur
 * la carte : en bandeau au milieu des autres avis, elle se manquait — et la croix
 * qui l'effaçait se touchait par erreur, alors qu'une sortie ne se refait pas.
 */
export default function ResumePanel({ pending, onResume, onKeep, onDrop, now = Date.now() }) {
  const total = pending.route?.distance_m
  const time = Math.round(pending.elapsed / 60)
  return (
    <div className="panel panel--resume">
      <div>
        <h2>{t('Ta sortie s’est arrêtée')}</h2>
        <p>{ago(now - pending.at)}</p>
      </div>
      <p className="resume__big">
        <span><b>{km(pending.covered, 1)}</b>{' '}{total ? t('{unit} sur {n}', { unit: unitLabel(), n: km(total, 1) }) : unitLabel()}</span>
        <span>{time < 60 ? <><b>{time}</b>{' '}min</> : <b>{minutes(time)}</b>}</span>
      </p>
      {total > 0 && <i className="resume__bar" aria-hidden="true"><u style={{ width: `${Math.min(100, (pending.covered / total) * 100)}%` }} /></i>}
      <div className="resume__acts">
        <button className="btn" onClick={onKeep}>{t('Enregistrer')}</button>
        <button className="btn btn--primary" onClick={onResume}><SolidIcon name="play" size={17} />{t('Reprendre')}</button>
      </div>
      <Danger label="Oublier cette sortie" confirm="Oublier" onConfirm={onDrop} />
    </div>
  )
}

/** « à l'instant », « il y a 25 min », « il y a 3 h » : elle reste proposée douze heures. */
export function ago(ms) {
  const n = Math.round(ms / 60_000)
  if (n < 1) return t('à l\'instant')
  if (n < 60) return t('il y a {minutes} min', { minutes: n })
  return t('il y a {v1} h', { v1: Math.round(n / 60) })
}
