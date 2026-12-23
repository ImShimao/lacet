/**
 * Toutes les boucles côte à côte, dans le même tableau : ouvrir l'une, retenir
 * ses chiffres, revenir, ouvrir l'autre, on comparait de tête. Une colonne par
 * boucle, une ligne par question, la meilleure valeur en bleu. Sur la carte,
 * elles sont toutes là.
 */
import { km } from './format'
import { minutes } from './runFormat'
import { Grade, carfreeShare, metres } from './SafetyPanel.jsx'
import { LoopShape } from './RouteCards.jsx'
import { watchList } from './stretches'
import { unitLabel } from './units'

import { t } from './i18n'

/** Le rang de la seule meilleure valeur, ou -1 : à `min` près, personne ne gagne. */
function winner(values, min) {
  const known = values.filter((v) => v != null).sort((a, b) => a - b)
  if (known.length < 2 || known[1] - known[0] <= min) return -1
  return values.indexOf(known[0])
}

export default function Compare({ routes, selected, params, onSelect }) {
  const { sport } = params
  const watched = routes.map((r) => (r.safety ? watchList(r, sport).total_m : null))
  const green = routes.map((r) => (r.safety ? carfreeShare(r, sport) : null))
  const climb = routes.map((r) => r.ascent_m ?? null)
  const target = params.mode === 'duration' ? null : params.distance_km * 1000
  const most = (list) => Math.max(1e-9, ...list.map((v) => v ?? 0))
  const rows = [
    { label: t('Montée'), values: climb, show: (v) => `+${Math.round(v)} m`, best: winner(climb, 15) },
    { label: sport === 'bike' ? t('Voies cyclables') : t('Sans voitures'), values: green, show: (v) => `${Math.round(v * 100)} %`, best: winner(green.map((v) => v && -v), 0.03) },
    { label: t('À surveiller'), values: watched, show: metres, best: winner(watched, 50), watch: true },
  ]
  // La plus proche de ce qu'on a demandé, pas la plus courte.
  const closest = target ? winner(routes.map((r) => Math.abs(r.distance_m - target)), 100) : -1
  const tone = (r) => (r.id === selected.id ? 'compare__on' : '')

  return (
    <div className="compare" style={{ '--n': routes.length }}>
      <table>
        <thead>
          <tr>
            {/* La colonne des noms de lignes, sans largeur : ils s'écrivent au-dessus des valeurs. */}
            <td />
            {routes.map((r, i) => (
              <th key={r.id} scope="col" className={tone(r)}>
                <button
                  onClick={() => onSelect(r)}
                  aria-pressed={r.id === selected.id}
                  aria-label={t('Boucle {n}, {km} {unit}, note {grade}', { n: i + 1, km: km(r.distance_m, 1), unit: unitLabel(), grade: r.safety?.grade ?? '—' })}
                >
                  <LoopShape geometry={r.geometry} />
                  <Grade grade={r.safety?.grade} />
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <Row label={`${t('Distance')} (${unitLabel()})`}>
            {routes.map((r, i) => (
              <td key={r.id} className={tone(r)} onClick={() => onSelect(r)}>
                <b className={i === closest ? 'compare__best' : ''}>{km(r.distance_m, 1)}</b>
                <small>{minutes(Math.round(r.duration_s / 60))}</small>
              </td>
            ))}
          </Row>
          {rows.map((row) => (
            <Row key={row.label} label={row.label}>
              {row.values.map((v, i) => (
                <td key={routes[i].id} className={tone(routes[i])} onClick={() => onSelect(routes[i])}>
                  <i className={row.watch ? 'compare__bar compare__bar--watch' : 'compare__bar'} style={{ height: `${4 + ((v ?? 0) / most(row.values)) * 26}px` }} />
                  <b className={i === row.best ? 'compare__best' : ''}>{v == null ? '—' : row.show(v)}</b>
                </td>
              ))}
            </Row>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Le nom de la ligne reste à gauche quand les colonnes défilent. */
function Row({ label, children }) {
  return (
    <tr>
      <th scope="row">{label}</th>
      {children}
    </tr>
  )
}
