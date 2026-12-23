/**
 * « Progression » : la semaine ou l'année en un grand chiffre, puis une phrase
 * qui dit si l'on va plus vite, la série, et les records derrière une ligne.
 * Les calculs sont dans `progress.js`.
 */
import { useMemo, useState } from 'react'
import { EFFORTS, runEnergy } from './effort'
import { duration, km } from './format'
import Icon from './Icon.jsx'
import { bestRuns, effortsOf, faster, monthsOf, weeksOf, yearsOf } from './progress'
import { LoopShape } from './RouteCards.jsx'
import { minutes as hours } from './runFormat'
import { streaks } from './streaks'
import { unitLabel } from './units'
import useModal from './useModal'
import { t, tn, locale } from './i18n'

const day = (at, options = { day: 'numeric', month: 'short' }) => new Date(at).toLocaleDateString(locale(), options)
const minutes = (s) => (s % 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}` : `${s / 60} min`)

export default function Progress({ history, goalKm = 0, weightKg, now, onOpenRun, onClose }) {
  const today = useMemo(() => now ?? new Date(), [now])
  const [page, setPage] = useState('progress')
  const bikes = history.some((r) => r.sport === 'bike')
  const feet = history.some((r) => r.sport !== 'bike')
  const [sport, setSport] = useState(feet ? 'run' : 'bike')
  const back = page === 'records' ? () => setPage('progress') : onClose
  const panel = useModal(back)
  const title = page === 'records' ? t('Tes records') : t('Progression')

  return (
    <div className="modal modal--page">
      <div className="modal__panel oldruns" ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal__head">
          <button onClick={back} aria-label={t('Retour')}><Icon name="chevronLeft" size={24} /></button>
          <h2>{title}</h2>
          <span />
        </div>
        <div className="modal__body">
          {bikes && feet && (
            <div className="seg" role="radiogroup" aria-label={t('Activité')}>
              {[['run', t('Course')], ['bike', t('Vélo')]].map(([key, label]) => (
                <button key={key} role="radio" aria-checked={sport === key} aria-pressed={sport === key} onClick={() => setSport(key)}>
                  <Icon name={key} size={18} />{label}
                </button>
              ))}
            </div>
          )}
          {page === 'records' ? (
            <Records history={history} sport={sport} onOpenRun={onOpenRun} />
          ) : (
            <Figures key={sport} {...{ history, sport, goalKm, weightKg, now: today }} onRecords={() => setPage('records')} />
          )}
        </div>
      </div>
    </div>
  )
}

const PERIODS = ['week', 'year', 'all']

function Figures({ history, sport, goalKm, weightKg, now, onRecords }) {
  // La semaine, l'année, puis tout : un toucher sur le grand chiffre passe à la suite.
  const [period, setPeriod] = useState('week')
  const year = period !== 'week'
  const mine = useMemo(() => history.filter((r) => (r.sport || 'run') === sport), [history, sport])
  const sums = useMemo(() => (period === 'all' ? yearsOf(mine, sport, now) : year ? monthsOf(mine, sport, now.getFullYear()) : weeksOf(mine, sport, now)), [mine, sport, period, year, now])
  const efforts = useMemo(() => (year ? effortsOf(sums.runs, mine) : []), [year, sums, mine])
  const speed = useMemo(() => (sport === 'run' ? faster(mine, now) : null), [mine, sport, now])
  const weeks = useMemo(() => streaks(mine, now).weeks, [mine, now])
  const unit = unitLabel()

  return (
    <>
      <div className="oldruns__sum">
        <button className="progress__period" onClick={() => setPeriod(PERIODS[(PERIODS.indexOf(period) + 1) % 3])}>
          <b>{km(sums.m, year ? 0 : 1)}</b>
          <span>{period === 'all' ? t('{unit} en tout', { unit }) : year ? t('{unit} cette année', { unit }) : t('{unit} cette semaine', { unit })}<Icon name="updown" size={15} /></span>
        </button>
        {year ? (
          <p><b>{sums.count}</b><span>{sums.count > 1 ? t('sorties') : t('sortie')}</span></p>
        ) : (
          sums.habit_m !== null && <p><b>{km(sums.habit_m, 0)}</b><span>{t('{unit} d’habitude', { unit })}</span></p>
        )}
      </div>

      <Bars bars={sums.bars} period={period} goal={year ? 0 : goalKm * 1000} now={now} />

      {year && sums.count > 0 && (
        <div className="progress__facts">
          <p><b>{hours(Math.round(sums.time_s / 60))}</b><span>{sport === 'bike' ? t('de vélo') : t('de course')}</span></p>
          {sums.ascent_m !== null && <p><b>+{Math.round(sums.ascent_m).toLocaleString(locale())} m</b><span>{t('de montée')}</span></p>}
          <p><b>{km(sums.m / sums.count, 1)} {unit}</b><span>{t('par sortie')}</span></p>
          <p><b>{Math.round(sums.runs.reduce((e, r) => e + runEnergy(r, weightKg), 0)).toLocaleString(locale())}</b><span>{t('kcal, estimées')}</span></p>
        </div>
      )}

      {efforts.some((n) => n > 0) && (
        <section className="progress__part">
          <h3>{t('Tes efforts')}</h3>
          <div className="progress__efforts">
            {efforts.map((n, i) => n > 0 && <p key={EFFORTS[i]} data-level={i} style={{ flexGrow: n }}><i /><b>{n}</b><span>{t(EFFORTS[i])}</span></p>)}
          </div>
        </section>
      )}

      {!year && speed && <Speed {...speed} />}

      {!year && weeks.current > 1 && (
        <section className="progress__part">
          <h3>{t('{n} semaines d’affilée', { n: weeks.current })}{weeks.current >= weeks.best && <em>{t('ton record')}</em>}</h3>
          <Lace n={weeks.current} />
        </section>
      )}

      <button className="progress__row" onClick={onRecords}>
        <Icon name="medal" size={21} /><b>{t('Tes records')}</b><Icon name="chevronRight" size={18} />
      </button>
    </>
  )
}

/** Une barre par semaine ou par mois : la meilleure en clair, celle en cours en bleu plein. */
function Bars({ bars, period, goal, now }) {
  const year = period === 'year'
  const best = Math.max(...bars.map((b) => b.m))
  const top = Math.max(best, goal, 1)
  const current = year ? now.getMonth() : bars.length - 1
  const name = (b) => (period === 'all' ? String(b.from.getFullYear()) : year ? day(b.from, { month: 'long' }) : t('Semaine du {v1}', { v1: day(b.from, { day: 'numeric', month: 'long' }) }))
  // Sous les semaines, le mois à sa première barre ; sous les mois, leur initiale.
  const under = (b, i) => (period === 'all' ? String(b.from.getFullYear()) : year ? day(b.from, { month: 'narrow' }) : i === 0 || b.from.getMonth() !== bars[i - 1].from.getMonth() ? day(b.from, { month: 'short' }) : '')
  return (
    <figure className="progress__chart">
      <div className="progress__plot" aria-hidden="true">
        {goal > 0 && <em style={{ bottom: `${(100 * goal) / top}%` }}><span>{t('objectif {goalKm} {unit}', { goalKm: km(goal, 0), unit: unitLabel() })}</span></em>}
        {bars.map((b, i) => (
          <i key={+b.from} data-now={i === current || undefined} data-best={(b.m === best && b.m > 0) || undefined} style={{ height: `${(100 * b.m) / top}%` }}>
            {period !== 'week' && b.m === best && b.m > 0 && <b>{km(b.m, 0)}</b>}
          </i>
        ))}
      </div>
      <div className="progress__axis" aria-hidden="true">
        {bars.map((b, i) => <span key={+b.from} data-now={(period !== 'week' && i === current) || undefined}>{under(b, i)}</span>)}
      </div>
      <ul className="visually-hidden">
        {bars.map((b) => <li key={+b.from}>{name(b)} : {km(b.m, 1)} {unitLabel()}</li>)}
      </ul>
    </figure>
  )
}

const TITLE = { faster: 'Tu cours plus vite', steady: 'Tu gardes ton allure', slower: 'Tu cours plus tranquillement' }

/** L'allure des sorties tranquilles, en temps sur 5 km : le trait monte quand on va plus vite. */
function Speed({ points, gain_s: gain, trend }) {
  const values = points.map((p) => p.seconds)
  const [low, high] = [Math.min(...values), Math.max(...values)]
  const at = points.map((p, i) => [40 + (i * 240) / (points.length - 1), trend === 'steady' ? 30 : 14 + (32 * (p.seconds - low)) / (high - low || 1)])
  return (
    <section className="progress__part">
      <h3>{t(TITLE[trend])}</h3>
      <p>{trend === 'faster' ? (gain === 60 ? t('1 minute de gagnée sur 5 km, sans forcer') : t('{time} de gagnées sur 5 km, sans forcer', { time: gain < 60 ? `${gain} s` : minutes(gain) })) : t('Ton temps sur 5 km, sans forcer')}</p>
      <svg className="progress__line" viewBox="0 0 320 60" aria-hidden="true">
        <path d={`M${at.map((p) => p.join(' ')).join('L')}`} />
        {at.map(([x, y], i) => <circle key={x} cx={x} cy={y} r={i === at.length - 1 ? 8 : 6} data-now={i === at.length - 1 || undefined} />)}
      </svg>
      <div className="progress__times">
        {points.map((p) => <p key={+p.from}><b>{minutes(p.seconds)}</b><span>{day(p.from, { month: 'short' })}</span></p>)}
      </div>
    </section>
  )
}

const MOST_LOOPS = 12

/** Le lacet : une boucle par semaine tenue. Au-delà de douze, elles ne se compteraient plus. */
export function Lace({ n }) {
  const loops = Math.min(n, MOST_LOOPS)
  let d = 'M2 34'
  for (let i = 0; i < loops; i += 1) d += 'c18 0 30-10 30-22c0-13-14-13-14 0c0 12 12 22 30 22'
  return <svg className="progress__lace" viewBox={`0 0 ${loops * 46 + 4} 38`} aria-hidden="true"><path d={d} /></svg>
}

function Records({ history, sport, onOpenRun }) {
  const { times, longest, highest } = useMemo(() => bestRuns(history, sport), [history, sport])
  const cards = [
    ...times.map(({ km: n, seconds, run }) => ({ key: n, value: run && duration(seconds), name: n === 21 ? t('Semi') : n === 42 ? t('Marathon') : `${n} km`, run })),
    longest && { key: 'long', value: `${km(longest.actual_distance_m, 1)} ${unitLabel()}`, name: t('D’une traite'), run: longest },
    highest && { key: 'high', value: `+${Math.round(highest.actual_ascent_m)} m`, name: t('De montée'), run: highest },
  ].filter(Boolean)
  return (
    <div className="progress__records">
      {cards.map(({ key, value, name, run }) =>
        run ? (
          <button key={key} onClick={() => onOpenRun(run)}>
            <LoopShape geometry={run.track ?? run.geometry} size={84} />
            <b>{value}</b>
            <span>{name}<em>{day(run.ranAt)}</em></span>
          </button>
        ) : (
          <div key={key}>
            <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="28" /></svg>
            <b>–</b>
            <span>{name}<em>{t('à courir')}</em></span>
          </div>
        ),
      )}
    </div>
  )
}
