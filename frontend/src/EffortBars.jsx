/**
 * « Dur pour toi » : cette boucle à côté de tes propres sorties. Trois barres
 * debout, qui ont chacune un nom ; ce que la montée ajoute se voit au sommet.
 * Pas d'échelle ni de points : il fallait les expliquer.
 */
import { EFFORTS } from './effort'
import { km } from './format'
import { capitalize } from './runFormat'
import { unitLabel, unitM } from './units'

import { locale, t } from './i18n'

const H = 124
const W = 82
const DAY_MS = 86_400_000

/** « samedi » cette semaine, « 6 déc. » avant. */
const dayName = (at) =>
  new Date(at).toLocaleDateString(locale(), Date.now() - new Date(at) < 6 * DAY_MS ? { weekday: 'long' } : { day: 'numeric', month: 'short' })

/** Une phrase : les kilomètres d'abord, puis la montée si elle change la donne. */
function sentence({ now, best }) {
  const gap = Math.round((now.m - best.m) / unitM())
  const said = { n: Math.abs(gap), unit: unitLabel() }
  // La montée se dit quand elle pèse un kilomètre de plat de plus que là-bas.
  const steeper = now.flat_m - now.m > best.flat_m - best.m + 1000
  if (gap > 0) return t('{n} {unit} de plus que ta plus grosse sortie', said) + (steeper ? t(', et ça monte plus') : '')
  return (gap ? t('{n} {unit} de moins que ta plus grosse sortie', said) : t('Autant de km que ta plus grosse sortie')) + (steeper ? t(', mais ça monte plus') : '')
}

/** Une sortie courue se compare à une date ; une boucle à venir, à « ta plus grosse sortie ». */
function ranSentence({ now, best }) {
  const n = Math.round((now.m - best.m) / unitM())
  const day = new Date(best.ranAt).toLocaleDateString(locale(), { day: 'numeric', month: 'long' })
  if (n > 0) return t('{n} {unit} de plus que le {day}', { n, unit: unitLabel(), day })
  return now.m > best.m ? t('{n} {unit} de plus que le {day}', { n: Math.round(now.m - best.m), unit: 'm', day }) : t('Plus de montée que le {day}', { day })
}

export default function EffortBars({ effort, entry = null }) {
  const biggest = entry && effort.now.flat_m > effort.best.flat_m
  const bars = [
    ['habit', t('d’habitude'), effort.habit],
    ['best', dayName(effort.best.ranAt), effort.best],
    ['now', entry ? dayName(entry.ranAt) : t('cette boucle'), effort.now],
  ]
  const top = Math.max(...bars.map(([, , b]) => Math.max(b.m, b.flat_m)))
  return (
    <section className="effort">
      <h3>{biggest ? t('Ta plus grosse sortie du mois') : t('{level} pour toi', { level: capitalize(t(EFFORTS[effort.level])) })}</h3>
      <p>{biggest ? ranSentence(effort) : sentence(effort)}</p>
      <div className="effort__bars">
        {bars.map(([key, name, { m, flat_m }]) => {
          const h = (Math.max(m, flat_m) / top) * H
          const up = (Math.max(0, flat_m - m) / top) * H
          return (
            <div key={key} className={`effort__bar effort__bar--${key}`}>
              <b>
                {km(m, 0)} {unitLabel()}
              </b>
              <svg width={W} height={h} viewBox={`0 0 ${W} ${h}`} aria-hidden="true">
                {/* Sous six pixels, une montagne ne se lit plus : la barre reste entière. */}
                {up >= 6 ? (
                  <>
                    <path className="effort__climb" d={`M0 ${up}L${W * 0.2} ${up * 0.34} ${W * 0.3} ${up * 0.6} ${W * 0.52} 0 ${W * 0.7} ${up * 0.66} ${W * 0.82} ${up * 0.4} ${W} ${up}Z`} />
                    <rect y={up + 2} width={W} height={h - up - 2} />
                  </>
                ) : (
                  <rect width={W} height={h} rx="8" />
                )}
              </svg>
              <span>{name}</span>
            </div>
          )
        })}
      </div>
    </section>
  )
}
