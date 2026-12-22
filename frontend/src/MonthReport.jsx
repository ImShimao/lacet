import { useMemo } from 'react'
import Icon from './Icon.jsx'
import { duration, km, unitWords } from './format'
import { shareText } from './contact'
import { monthLabel, monthSummary } from './monthSummary'
import { shareMonthCard } from './shareCard'
import { unitLabel } from './units'

import { t, tn } from './i18n'
/**
 * Le bilan d'un mois, ouvert depuis Mes parcours. Il lit `monthSummary`, comme la
 * carte partagée : un seul calcul pour l'écran et l'image.
 *
 * Le partage passe par la feuille d'iOS, comme l'écran de fin d'une sortie ; si
 * l'image ne se fait pas, le texte part à sa place.
 */
export default function MonthReport({ history, month, onClose }) {
  const summary = useMemo(() => monthSummary(history, month), [history, month])
  const label = monthLabel(month)
  const { active, total } = summary.weeks

  const share = async () => {
    try {
      await shareMonthCard(summary, label)
    } catch (error) {
      if (/cancel/i.test(error?.message || '')) return
      shareText(
        [
          t('{label} — {v2} {v3} en {runs}', { label, v2: km(summary.distance_m, 1), v3: unitLabel(), runs: tn('{count} sortie', '{count} sorties', summary.count, { count: summary.count }) }),
          summary.ascent_m != null ? `D+ ${summary.ascent_m} m` : null,
          tn('{active} semaine sur {total} avec une sortie', '{active} semaines sur {total} avec une sortie', active, { active, total }),
        ]
          .filter(Boolean)
          .join(' · ') + t(' — avec Lacet'),
        t('Mon bilan du mois'),
      )
    }
  }

  return (
    <div className="panel summary">
      <div className="summary__hero">
        <b>{label}</b>
        <em>{t('Bilan du mois')}</em>
      </div>

      {summary.count === 0 ? (
        <p className="muted">{t('Aucune sortie ce mois-ci.')}</p>
      ) : (
        <>
          <div className="summary__big">
            <b>{km(summary.distance_m)}</b>
            <span>{unitWords().toUpperCase()}</span>
          </div>
          <div className="stats stats--four">
            <div>
              <b>{summary.count}</b>
              <span>{summary.count > 1 ? t('sorties') : t('sortie')}</span>
            </div>
            <div>
              <b>{duration(summary.time_s)}</b>
              <span>{t('de course')}</span>
            </div>
            <div>
              <b>{summary.ascent_m != null ? `${summary.ascent_m} m` : '—'}</b>
              <span>{t('Dénivelé +')}</span>
            </div>
            <div>
              <b>{summary.longest ? km(summary.longest.actual_distance_m, 1) : '—'}</b>
              <span>{t('{unit}, plus longue', { unit: unitLabel() })}</span>
            </div>
          </div>
          {summary.foot_m > 0 && summary.bike_m > 0 && (
            <p className="muted small">{t('Course : {v1} {unit} · Vélo : {v2} {unit}', { v1: km(summary.foot_m, 1), v2: km(summary.bike_m, 1), unit: unitLabel() })}</p>
          )}
          <p className="muted small">{tn('Régularité : {active} semaine sur {total} avec une sortie.', 'Régularité : {active} semaines sur {total} avec une sortie.', active, { active, total })}</p>
        </>
      )}

      <div className="row">
        <button className="btn" onClick={onClose}>{t('Retour')}</button>
        {summary.count > 0 && (
          <button className="btn btn--primary" onClick={share}>
            <Icon name="share" size={17} />{t('Partager')}</button>
        )}
      </div>
    </div>
  )
}
