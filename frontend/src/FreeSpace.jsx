/**
 * « Faire de la place » : on choisit ce qui part. Le poids compte la carte hors
 * ligne de la sortie, de loin le plus lourd, sauf si un autre parcours s'en sert.
 */
import { useMemo, useState } from 'react'
import { Segmented } from './Controls.jsx'
import { km } from './format'
import Icon from './Icon.jsx'
import * as offline from './offlineMaps'
import { LoopShape } from './RouteCards.jsx'
import { routeName } from './stepText'
import { unitLabel } from './units'
import useModal from './useModal'
import { t, tn, locale } from './i18n'

const PAGE = 60
const ORDERS = {
  old: (a, b) => String(a.run.ranAt).localeCompare(String(b.run.ranAt)),
  short: (a, b) => a.run.actual_distance_m - b.run.actual_distance_m,
  heavy: (a, b) => b.bytes - a.bytes,
}
const day = (iso) => {
  const at = new Date(iso)
  const old = at.getFullYear() !== new Date().getFullYear()
  return at.toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...(old ? { year: 'numeric' } : { weekday: 'short' }) })
}

export default function FreeSpace({ history, saved, onForget, onStrip, onClose }) {
  const panel = useModal(onClose)
  const [order, setOrder] = useState('old')
  const [picked, setPicked] = useState(() => new Set())
  const [limit, setLimit] = useState(PAGE)
  // La suppression est sans retour : le bouton rouge se touche deux fois.
  const [sure, setSure] = useState(false)

  const rows = useMemo(() => {
    const uses = new Map()
    for (const r of [...saved, ...history]) uses.set(offline.keyOf(r), (uses.get(offline.keyOf(r)) ?? 0) + 1)
    return history
      .map((run) => ({ run, bytes: (run.bytes ?? JSON.stringify(run).length) + (uses.get(offline.keyOf(run)) === 1 ? offline.storedBytes(run) : 0) }))
      .sort(ORDERS[order])
  }, [history, saved, order])

  const chosen = rows.filter((r) => picked.has(r.run.ranAt))
  const pick = (next) => {
    setPicked(next)
    setSure(false)
  }
  const toggle = (id) => {
    const next = new Set(picked)
    if (!next.delete(id)) next.add(id)
    pick(next)
  }
  const all = chosen.length === rows.length
  const act = (what) => {
    const runs = chosen.map((r) => r.run)
    const left = new Set([...saved, ...history.filter((r) => !picked.has(r.ranAt))].map(offline.keyOf))
    for (const r of runs) if (offline.isStored(r) && !left.has(offline.keyOf(r))) offline.remove(r).catch(() => {})
    what(runs)
    pick(new Set())
  }

  return (
    <div className="modal modal--page">
      <div className="modal__panel space" ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('Faire de la place')}>
        <div className="modal__head">
          <button className="space__word" onClick={onClose}>{t('Fermer')}</button>
          <h2>{chosen.length ? tn('{n} choisie', '{n} choisies', chosen.length, { n: chosen.length }) : t('Faire de la place')}</h2>
          <button className="space__word" onClick={() => pick(new Set(all ? [] : rows.map((r) => r.run.ranAt)))}>{all && rows.length ? t('Aucune') : t('Tout')}</button>
        </div>
        <div className="modal__body">
          <Segmented
            options={[{ key: 'old', label: t('Anciennes') }, { key: 'short', label: t('Courtes') }, { key: 'heavy', label: t('Lourdes') }]}
            value={order}
            onChange={setOrder}
          />
          <div className="space__list">
            {rows.slice(0, limit).map(({ run, bytes }) => (
              <button key={run.ranAt} role="checkbox" aria-checked={picked.has(run.ranAt)} onClick={() => toggle(run.ranAt)}>
                <i className="space__check">{picked.has(run.ranAt) && <Icon name="check" size={18} />}</i>
                <i className="space__shape">{run.geometry?.length > 1 ? <LoopShape geometry={run.geometry} size={46} /> : <Icon name={run.sport === 'bike' ? 'bike' : 'run'} size={22} />}</i>
                <span><b>{routeName(run.name)}</b><em>{day(run.ranAt)} · {km(run.actual_distance_m, 1)} {unitLabel()}</em></span>
                <small>{offline.formatBytes(bytes)}</small>
              </button>
            ))}
          </div>
          {rows.length > limit && <button className="btn" onClick={() => setLimit(limit + PAGE)}>{t('Afficher les suivantes ({v1})', { v1: rows.length - limit })}</button>}
        </div>
        <div className="modal__foot space__foot">
          <button className="btn btn--big space__drop" disabled={!chosen.length} onClick={() => (sure ? act(onForget) : setSure(true))}>
            <Icon name="trash" size={20} />
            {sure
              ? t('Oui, supprimer pour toujours')
              : chosen.length
                ? t('Supprimer, {size}', { size: offline.formatBytes(chosen.reduce((sum, r) => sum + r.bytes, 0)) })
                : t('Choisis des sorties')}
          </button>
          <button className="space__word" disabled={!chosen.length} onClick={() => act(onStrip)}>{t('Garder juste les chiffres')}</button>
        </div>
      </div>
    </div>
  )
}
