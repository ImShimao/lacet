/**
 * L'idée du jour, à la place de l'accueil : une distance, la raison, l'heure la plus
 * agréable et la boucle déjà dessinée sur la carte. Une seule, et une croix pour
 * l'écarter jusqu'au lendemain. Le choix est dans `idea.js`.
 */
import { useEffect, useMemo, useState } from 'react'
import Icon from './Icon.jsx'
import { generateLoops } from './api'
import { currentWind, isNight } from './engine/environment'
import { km } from './format'
import { bestHour, dayKey, ideaOf, ideaRoutes, ideaWord } from './idea'
import { fieldNotes } from './reports'
import { askedOf, toRequest } from './request'
import { capitalize, clockTime } from './runFormat'
import { unitLabel } from './units'
import { locale, t } from './i18n'

/** « 13 h », « 1 PM » ; là où l'heure seule serait un chiffre nu, « 13:00 ». */
const hourText = (at) => {
  const text = new Date(at).toLocaleTimeString(locale(), { hour: 'numeric' })
  return /^\d+$/.test(text) ? clockTime(at) : text.replace(/^0(?=\d)/, '')
}

function whyText({ kind, days, ranAt, m }) {
  if (kind === 'hard') {
    const day = days === 1 ? t('Hier') : capitalize(new Date(ranAt).toLocaleDateString(locale(), { weekday: 'long' }))
    return t('{v1}, tes {v2} étaient durs.', { v1: day, v2: `${km(m, 0)} ${unitLabel()}` })
  }
  if (kind === 'back') return t('{n} jours sans courir : on reprend doucement.', { n: days })
  if (kind === 'fresh') return t('{n} jours de repos : un peu plus long.', { n: days })
  return t('Comme tes sorties du mois.')
}

const weatherText = ({ rain, night, hours, best }) => {
  const v1 = `${Math.round(hours[best].temp)}°`
  if (rain) return night ? t('sous la pluie, {v1}, et de nuit', { v1 }) : t('sous la pluie, {v1}, et de jour', { v1 })
  return night ? t('au sec, {v1}, mais de nuit : prends une lumière', { v1 }) : t('au sec, {v1}, et de jour', { v1 })
}

function Hours({ hours, best }) {
  const temps = hours.map((h) => h.temp)
  const [low, high] = [Math.min(...temps), Math.max(...temps)]
  const last = hours.length - 1
  return (
    <div className="hours" aria-hidden="true">
      {hours.map((h, i) => (
        <span key={h.at} data-best={i === best || undefined} data-night={h.night || undefined}>
          {i === best && <b>{Math.round(h.temp)}°</b>}
          <i style={{ height: `${40 + (60 * (h.temp - low)) / Math.max(1, high - low)}%` }} />
          {/* L'heure choisie d'abord : collée au bord, elle prend la place de l'autre. */}
          {(i === best || ((i === 0 || i === last) && Math.abs(i - best) > 2)) && <small>{hourText(h.at)}</small>}
        </span>
      ))}
    </div>
  )
}

export default function Idea({ idea, route = null, history, hour, onOpen, onOther = null, onClose }) {
  const metres = route?.distance_m ?? idea.km * 1000
  return (
    <div className="panel panel--idea">
      <div className="idea">
        <p>{t('L’idée du jour')}</p>
        <h1>{`${km(metres, metres % 1000 ? 1 : 0)} ${unitLabel()}, ${t(ideaWord(route, history, idea.level))}`}</h1>
        <span>{whyText(idea.why)}</span>
        <button onClick={onClose} aria-label={t('Pas aujourd’hui')}><Icon name="close" size={18} /></button>
      </div>
      {/* La place des heures est tenue pendant qu'elles arrivent : le bouton ne bouge pas sous le doigt. */}
      {hour === undefined && <div className="idea__wait" />}
      {hour && (
        <>
          <Hours {...hour} />
          <div className="idea__when">
            <Icon name={hour.rain ? 'rain' : hour.night ? 'moon' : 'sun'} size={26} />
            <p><b>{hour.now ? t('Pars maintenant') : t('Pars vers {v1}', { v1: hourText(hour.hours[hour.best].at) })}</b><span>{weatherText(hour)}</span></p>
          </div>
        </>
      )}
      <button className="btn btn--primary btn--big" onClick={onOpen}><Icon name="play" size={19} />{t('Voir la boucle')}</button>
      {/* Invisible tant qu'il n'y a qu'une boucle : arrivé d'un coup, il poussait le bouton bleu. */}
      <button className="idea__other" disabled={!onOther} onClick={onOther}><Icon name="shuffle" size={21} />{t('Une autre idée')}</button>
    </div>
  )
}

/** Les réglages d'une recherche, à la distance de l'idée. */
export const ideaParams = (params, idea) => ({ ...params, mode: 'distance', distance_km: idea.km, range_km: null })

/**
 * L'idée du moment et ce qui l'habille. Le panneau s'ouvre tout de suite, sur la seule
 * distance : la boucle et la météo le rejoignent, au lieu de remplacer l'accueil sous
 * le doigt. `ready` : les rues d'ici sont là ; avant, on ne cherche rien.
 */
export function useIdea({ wanted, start, ready, params, history, pace }) {
  const today = dayKey()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const idea = useMemo(() => (wanted ? ideaOf(history) : null), [wanted, history, today])
  const [found, setFound] = useState(null)
  const [pick, setPick] = useState(0)
  const [hour, setHour] = useState(undefined)
  const at = start && askedOf(start)
  const key = idea && at ? `${today} ${idea.km} ${at.lat} ${at.lon}` : null

  useEffect(() => {
    setHour(undefined)
    if (!key) return undefined
    let alive = true
    currentWind(at.lat, at.lon).then((wind) => {
      if (alive) setHour(bestHour(wind?.hours, idea.km * pace, (when) => isNight(at.lat, at.lon, when)))
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  useEffect(() => {
    setFound(null)
    setPick(0)
    if (!key || !ready) return undefined
    let alive = true
    // Une graine par jour : l'app rouverte retrouve la même boucle.
    const request = { ...toRequest(ideaParams(params, idea), start), seed: 1 + today, ...fieldNotes() }
    generateLoops(request)
      .then((payload) => alive && payload.routes.length && setFound({ payload, request, routes: ideaRoutes(payload.routes, history, idea.level) }))
      // Sans boucle, le bouton lance une recherche ordinaire, qui dira pourquoi.
      .catch(() => {})
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready])

  const routes = found?.routes ?? []
  return {
    idea,
    hour,
    found,
    route: routes[pick] ?? null,
    other: routes.length > 1 ? () => setPick((n) => (n + 1) % routes.length) : null,
  }
}
