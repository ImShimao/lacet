/**
 * « Au fil des kilomètres » : où l'on a accéléré, où l'on a coulé. Le trait est
 * l'allure moyenne ; au-dessus, plus vite. Une colonne de chiffres y répondait mal.
 */
import { lapTime } from './format'
import { t, tn } from './i18n'

// Une barre pleine vaut au moins trente secondes d'écart : sans ce plancher, deux
// secondes de différence dessinaient des montagnes sur une sortie régulière.
const FULL_S = 30
// En dessous, la fin d'une sortie est trop courte pour avoir une allure : le
// temps de s'arrêter y pèse plus que la course.
const END_MIN_M = 150

/** Les derniers mètres, après la dernière borne : leur longueur et leur allure. */
function lastStretch(entry, splits) {
  const metres = (entry.actual_distance_m || 0) - splits[splits.length - 1].km * 1000
  const seconds = (entry.actual_duration_s || 0) - splits.reduce((sum, s) => sum + s.seconds, 0)
  // Un kilomètre ou plus sans borne : les tours sont incomplets — une sortie
  // d'avant, ou reprise sans eux —, et le reste n'est pas « la fin ».
  if (metres < END_MIN_M || metres >= 1000 || seconds <= 0) return null
  return { metres, seconds: seconds / (metres / 1000) }
}

export default function RunRhythm({ splits, entry }) {
  const end = lastStretch(entry, splits)
  const bars = [...splits.map((s) => ({ name: s.km, seconds: s.seconds })), ...(end ? [{ name: t('fin'), seconds: end.seconds, end }] : [])]
  const mean = splits.reduce((sum, s) => sum + s.seconds, 0) / splits.length
  const full = Math.max(FULL_S, ...bars.map((b) => Math.abs(b.seconds - mean)))
  const best = Math.min(...splits.map((s) => s.seconds))
  // L'allure du parcours prévu : sans elle, les barres ne disent pas si l'on a tenu.
  const target = entry.sport !== 'bike' && !entry.free && entry.duration_s > 0 && entry.distance_m > 0 ? entry.duration_s / (entry.distance_m / 1000) : null
  const under = target ? splits.filter((s) => s.seconds <= target).length : 0
  const every = bars.length > 24 ? 10 : bars.length > 8 ? 5 : 1
  return (
    <section className="runpart">
      <h3>{t('Au fil des kilomètres')}<em>{t('en haut, plus vite')}</em></h3>
      <div className="rhythm" aria-hidden="true">
        {bars.map((b, i) => {
          const up = b.seconds <= mean
          const top = !b.end && b.seconds === best
          return (
            <div key={i} className="rhythm__bar" data-side={up ? 'up' : 'down'} data-best={top || undefined}>
              <i style={{ height: `${Math.max(4, (100 * Math.abs(b.seconds - mean)) / full)}%` }}>{top && bars.findIndex((x) => x.seconds === best) === i && <b>{lapTime(b.seconds)}</b>}</i>
            </div>
          )
        })}
      </div>
      <div className="rhythm__axis" aria-hidden="true">
        {bars.map((b, i) => <span key={i}>{b.end ? '' : i === 0 || b.name % every === 0 ? b.name : ''}</span>)}
      </div>
      <ul className="visually-hidden">
        {bars.map((b, i) => <li key={i}>{b.end ? t('Fin : {time}', { time: lapTime(b.seconds) }) : t('Kilomètre {n} : {time}', { n: b.name, time: lapTime(b.seconds) })}</li>)}
      </ul>
      {target && (
        <p>{tn('Allure visée {v1}{v2} : {under} kilomètre sur {length} dans les temps.', 'Allure visée {v1}{v2} : {under} kilomètres sur {length} dans les temps.', under, { v1: lapTime(target), v2: '/km', under, length: splits.length })}</p>
      )}
    </section>
  )
}
