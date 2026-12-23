/**
 * Taper la longueur : un pavé de chiffres, les distances de course d'un toucher,
 * et à quel point elle compte. « Entre » prend deux nombres. La règle de
 * l'accueil va par demi-kilomètre : c'est ici qu'on demande 21,1 ou 8,4.
 */
import { useState } from 'react'
import AskSheet from './AskSheet.jsx'
import { Segmented } from './Controls.jsx'
import { DURATIONS, MAX_KM, MAX_MIN, MIN_KM, MIN_MIN, RACES, RIDES, clamp, formatDistance, raceOf } from './FiltersSheet.jsx'
import Icon from './Icon.jsx'
import { haptic } from './platform'
import { minutes } from './runFormat'
import { fromKm, toKm, unitLabel } from './units'
import { dec, t } from './i18n'

const parse = (text) => Number(text.replace(dec(), '.'))
const written = (km) => String(Number(fromKm(km).toFixed(km % 1 ? 1 : 2))).replace('.', dec())

/** Les réglages que donnent ces chiffres, ou `null` si ça ne fait pas une longueur. */
export function lengthPatch({ texts, how, sport }) {
  const km = texts.map((text) => clamp(toKm(parse(text)), MIN_KM, MAX_KM[sport]))
  if (how === 'range') {
    if (!texts.every((text) => parse(text) > 0) || km[0] === km[1]) return null
    const [low, high] = [...km].sort((a, b) => a - b)
    return { mode: 'distance', distance_km: (low + high) / 2, range_km: [low, high], precise: false }
  }
  if (!(parse(texts[0]) > 0)) return null
  // Un semi tapé « 21,1 » est un semi, au mètre près.
  const race = sport === 'run' && how === 'exact' ? RACES.find((r) => written(r.km) === texts[0]) : null
  return { mode: 'distance', distance_km: race?.km ?? Math.round(km[0] * 1000) / 1000, range_km: null, precise: how === 'exact' }
}

export default function NumberSheet({ params, onChange, onClose }) {
  const bike = params.sport === 'bike'
  const duration = params.mode === 'duration'
  const range = params.range_km
  const [how, setHow] = useState(range ? 'range' : params.precise ? 'exact' : 'loose')
  const [texts, setTexts] = useState(() => (range ?? [params.distance_km, params.distance_km + (bike ? 10 : 2)]).map(written))
  const [time, setTime] = useState(() => String(Math.floor(params.duration_min / 60)) + String(params.duration_min % 60).padStart(2, '0'))
  const [at, setAt] = useState(0)
  // Le premier chiffre tapé remplace ce qui était écrit, les suivants s'y ajoutent.
  const [fresh, setFresh] = useState(true)

  const total = Number(time.slice(0, -2) || 0) * 60 + Number(time.slice(-2))
  const patch = duration
    ? total >= MIN_MIN ? { mode: 'duration', duration_min: Math.min(MAX_MIN, total) } : null
    : lengthPatch({ texts, how, sport: params.sport })

  const type = (key) => {
    haptic('tickHaptic')
    setFresh(false)
    if (duration) {
      setTime((v) => (key === 'erase' ? v.slice(0, -1) : (fresh ? key : v + key).slice(-4)))
      return
    }
    setTexts((all) =>
      all.map((v, i) => {
        if (i !== at) return v
        if (key === 'erase') return v.slice(0, -1)
        const next = fresh ? (key === dec() ? `0${key}` : key) : v + key
        // Une seule virgule, trois chiffres après, trois avant.
        return /^\d{0,3}([.,]\d{0,3})?$/.test(next) ? next : v
      }),
    )
  }
  const choose = (km, exact) => {
    setTexts((all) => [written(km), all[1]])
    setAt(0)
    setFresh(true)
    setHow(exact ? 'exact' : how === 'range' ? 'loose' : how)
  }
  const pick = (next) => {
    setHow(next)
    setAt(0)
    setFresh(true)
  }

  const current = patch?.distance_km
  const keys = [1, 2, 3, 4, 5, 6, 7, 8, 9, duration ? null : dec(), 0, 'erase']
  return (
    <AskSheet label={duration ? t('Durée') : t('Distance')} onAct={() => patch && onChange(patch)} disabled={!patch} onClose={onClose}>
      {duration ? (
        <p className="typed" aria-live="polite">
          <b>{time.slice(0, -2) || '0'}</b><span>h</span><b>{time.slice(-2).padStart(2, '0')}</b><span>min</span>
        </p>
      ) : how === 'range' ? (
        <div className="typed typed--two">
          {[0, 1].map((i) => (
            <button key={i} aria-pressed={at === i} aria-label={i ? t('Au plus, {v} {unit}', { v: texts[1], unit: unitLabel() }) : t('Au moins, {v} {unit}', { v: texts[0], unit: unitLabel() })} onClick={() => { setAt(i); setFresh(true) }}>
              {texts[i] || '0'}
            </button>
          ))}
          <span>{unitLabel()}</span>
        </div>
      ) : (
        <p className="typed" aria-live="polite"><b>{texts[0] || '0'}</b><span>{unitLabel()}</span></p>
      )}
      <div className="typed__quick" role="group" aria-label={duration ? t('Durées courantes') : bike ? t('Distances usuelles') : t('Distances de course')}>
        {duration
          ? DURATIONS[params.sport].map((v) => (
              <button key={v} className="chip" aria-pressed={total === v} onClick={() => { setTime(String(Math.floor(v / 60)) + String(v % 60).padStart(2, '0')); setFresh(true) }}>{minutes(v)}</button>
            ))
          : bike
            ? RIDES.map((v) => <button key={v} className="chip" aria-pressed={current === v} onClick={() => choose(v, false)}>{formatDistance(v)}</button>)
            : RACES.map((r) => <button key={r.key} className="chip" aria-pressed={raceOf(current ?? 0)?.key === r.key} onClick={() => choose(r.km, true)}>{t(r.label)}</button>)}
      </div>
      {!duration && (
        <Segmented
          options={[
            { key: 'loose', label: <>{t('À peu près')}<small>±10 %</small></> },
            { key: 'exact', label: <>{t('Pile')}<small>{`±2${dec()}5 %`}</small></> },
            { key: 'range', label: t('Entre') },
          ]}
          value={how}
          onChange={pick}
        />
      )}
      <div className="pad">
        {keys.map((k, i) =>
          k === null ? <span key={i} /> : (
            <button key={i} onClick={() => type(String(k))} aria-label={k === 'erase' ? t('Effacer') : undefined}>
              {k === 'erase' ? <Icon name="erase" size={27} /> : k}
            </button>
          ),
        )}
      </div>
    </AskSheet>
  )
}
