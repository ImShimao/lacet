import { useMemo, useState } from 'react'
import Icon from './Icon.jsx'
import { shareText } from './contact'
import { km, unitWords } from './format'
import { calendarOf, monthKey, monthLabel, monthName, monthSummary } from './monthSummary'
import { LoopShape } from './RouteCards.jsx'
import { minutes } from './runFormat'
import { shareMonthCard } from './shareCard'
import { routeName } from './stepText'
import { unitLabel } from './units'
import useModal from './useModal'

import { t, tn, locale } from './i18n'
/**
 * Le bilan d'un mois : chaque jour couru montre sa boucle, et les totaux dessous.
 * Il lit `monthSummary`, comme l'image partagée : un seul calcul pour les deux.
 *
 * Le partage passe par la feuille d'iOS ; si l'image ne se fait pas, le texte
 * part à sa place.
 */
export default function MonthReport({ history, month, now, onOpenRun, onClose }) {
  const today = useMemo(() => now ?? new Date(), [now])
  const panel = useModal(onClose)
  const [shown, setShown] = useState(month)
  const summary = useMemo(() => monthSummary(history, shown), [history, shown])
  const cells = useMemo(() => calendarOf(history, shown), [history, shown])
  const first = useMemo(() => history.map((r) => monthKey(r.ranAt)).filter(Boolean).reduce((a, b) => (b < a ? b : a), shown), [history, shown])
  const last = monthKey(today)
  const { active, total } = summary.weeks
  const step = (n) => {
    const [y, m] = shown.split('-').map(Number)
    setShown(monthKey(new Date(y, m - 1 + n, 1)))
  }
  const [y, m] = shown.split('-').map(Number)
  const dayName = (day) => new Date(y, m - 1, day).toLocaleDateString(locale(), { day: 'numeric', month: 'long' })
  // Le 1er janvier 2024 était un lundi : ses sept jours donnent les initiales.
  const initials = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'narrow' }))

  const share = async () => {
    const label = monthLabel(shown)
    try {
      await shareMonthCard(summary, label, cells)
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
    <div className="modal modal--page">
      <div className="modal__panel oldruns monthrep" ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('Bilan du mois')}>
        <div className="modal__head">
          <button onClick={onClose} aria-label={t('Retour')}><Icon name="chevronLeft" size={24} /></button>
          <div className="monthrep__nav">
            <button onClick={() => step(-1)} disabled={shown <= first} aria-label={t('Mois précédent')}><Icon name="chevronLeft" size={20} /></button>
            <h2 aria-live="polite">{monthName(shown, today)}</h2>
            <button onClick={() => step(1)} disabled={shown >= last} aria-label={t('Mois suivant')}><Icon name="chevronRight" size={20} /></button>
          </div>
          <span />
        </div>
        <div className="modal__body">
          <div className="monthrep__days">
            {initials.map((name, i) => <em key={i} aria-hidden="true">{name}</em>)}
            {cells.map(({ day, run }, i) => {
              const now = shown === last && day === today.getDate()
              const line = run && (run.track ?? run.geometry)
              if (!day) return <span key={i} />
              if (!run) return <span key={i} data-now={now || undefined} data-later={(shown === last && day > today.getDate()) || undefined}>{day}</span>
              return (
                <button key={i} data-now={now || undefined} onClick={() => onOpenRun(run)} aria-label={`${dayName(day)} : ${routeName(run.name)}, ${km(run.actual_distance_m, 1)} ${unitLabel()}`}>
                  {line?.length > 1 ? <LoopShape geometry={line} /> : <b>{day}</b>}
                </button>
              )
            })}
          </div>
          {summary.count === 0 ? (
            <p className="monthrep__none">{t('Aucune sortie ce mois-ci.')}</p>
          ) : (
            <>
              <div className="rundet__top">
                <p className="rundet__big"><b>{km(summary.distance_m, 1)}</b><span>{unitWords()}</span></p>
                <p><b>{summary.count}</b><span>{summary.count > 1 ? t('sorties') : t('sortie')}</span></p>
                <p><b>{minutes(Math.round(summary.time_s / 60))}</b><span>{t('temps')}</span></p>
              </div>
              <div className="rundet__facts">
                {summary.ascent_m != null && <p><b>+{Math.round(summary.ascent_m).toLocaleString(locale())} m</b><span>{t('de montée')}</span></p>}
                {summary.longest && <p><b>{km(summary.longest.actual_distance_m, 1)} {unitLabel()}</b><span>{t('la plus longue')}</span></p>}
                <p><b>{t('{active} sur {total}', { active, total })}</b><span>{t('semaines')}</span></p>
              </div>
              {summary.foot_m > 0 && summary.bike_m > 0 && (
                <p className="monthrep__none">{t('Course : {v1} {unit} · Vélo : {v2} {unit}', { v1: km(summary.foot_m, 1), v2: km(summary.bike_m, 1), unit: unitLabel() })}</p>
              )}
            </>
          )}
        </div>
        {summary.count > 0 && (
          <div className="modal__foot">
            <button className="btn btn--primary btn--big" onClick={share}>
              <Icon name="share" size={18} />{t('Partager ce mois')}</button>
          </div>
        )}
      </div>
    </div>
  )
}
