/**
 * L'idée du jour : une distance d'après les sorties du mois, et l'heure la plus
 * agréable d'ici ce soir. Module pur ; l'écran est dans `Idea.jsx`.
 *
 * Rien n'est deviné : sans trois sorties dans le mois il n'y a pas d'habitude à
 * suivre, et l'accueil reste l'accueil. Le lendemain d'une sortie très dure, un
 * jour où l'on a déjà couru ou le soir venu, elle se tait aussi.
 */
import { EFFORTS, LEARN_RUNS, effortFor, effortOf, monthRuns } from './effort'

const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000
const MIN_KM = 2
// Le dernier départ proposé : passé vingt heures, on remet à demain.
const LAST_HOUR = 20
// Une sortie dure se paie deux jours ; dix jours d'arrêt, on reprend.
const HARD_DAYS = 2
const BREAK_DAYS = 10
const REST_DAYS = 4

const dayOf = (at) => {
  const d = new Date(at)
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS
}
/** Le jour du téléphone, pour ne proposer qu'une fois par jour. */
export const dayKey = (now = new Date()) => dayOf(now)

/**
 * `{ km, level, why }` : la distance, ce qu'elle demande (rang dans `EFFORTS`), et la
 * raison — `{ kind: 'hard' | 'back' | 'fresh' | 'usual', … }`. `null` : pas d'idée.
 */
export function ideaOf(history, now = new Date()) {
  if (now.getHours() >= LAST_HOUR) return null
  const runs = monthRuns(history, 'run', now).sort((a, b) => new Date(b.ranAt) - new Date(a.ranAt))
  if (runs.length < LEARN_RUNS) return null
  const [last] = runs
  const days = dayOf(now) - dayOf(last.ranAt)
  if (days < 1) return null

  const byLength = runs.map((r) => r.actual_distance_m / 1000).sort((a, b) => a - b)
  const habit = (byLength[(byLength.length - 1) >> 1] + byLength[byLength.length >> 1]) / 2
  const round = (km) => Math.max(MIN_KM, Math.round(km * 2) / 2)
  const hard = effortOf(last, history)?.level ?? 1
  if (hard >= 3 && days < 2) return null
  if (hard >= 2 && days <= HARD_DAYS) return { km: round(habit * 0.6), level: 0, why: { kind: 'hard', ranAt: last.ranAt, m: last.actual_distance_m, days } }
  if (days >= BREAK_DAYS) return { km: round(habit * 0.6), level: 0, why: { kind: 'back', days } }
  if (days >= REST_DAYS) return { km: round(Math.min(habit * 1.15, byLength.at(-1))), level: 1, why: { kind: 'fresh', days } }
  return { km: round(habit), level: 1, why: { kind: 'usual' } }
}

/**
 * Les boucles de l'idée. La mieux notée d'abord : l'app la propose d'elle-même. Puis
 * celles qui ne demandent pas plus que prévu : « facile » et pleine de côtes ne va pas.
 */
export const ideaRoutes = (routes, history, level) => {
  const over = (r) => Math.max(0, (effortFor(r, history)?.level ?? level) - level)
  const grade = (r) => r.safety?.grade ?? 'D'
  return [...routes].sort((a, b) => grade(a).localeCompare(grade(b)) || over(a) - over(b))
}

/** Le mot de l'effort : celui de la boucle si elle est là, sinon celui qu'on vise. */
export const ideaWord = (route, history, level) => EFFORTS[(route && effortFor(route, history)?.level) ?? level]

/**
 * L'heure la plus agréable pour partir, d'ici vingt heures : `{ hours, best }`, ou
 * `null` sans prévision ou s'il ne reste plus le choix.
 *
 * `forecast` : `[instant en secondes, °C, mm de pluie]`, heure par heure. La pluie pèse
 * le plus, puis la nuit, puis l'écart à douze degrés — la chaleur plus que le froid.
 */
export function bestHour(forecast, seconds, isNight, now = new Date()) {
  const today = dayOf(now)
  const all = (forecast ?? [])
    .map(([at, temp, rain]) => ({ at: at * 1000, temp, rain: rain ?? 0, night: isNight(new Date(at * 1000)) }))
    .filter((h) => dayOf(h.at) === today && h.at > now - HOUR_MS)
  const hours = all.filter((h) => new Date(h.at).getHours() <= LAST_HOUR)
  if (hours.length < 2) return null
  const cost = (h) => (h.rain >= 0.2 ? 15 + 10 * h.rain : 0) + (h.night ? 12 : 0) + (h.temp > 12 ? 1.5 * (h.temp - 12) : 12 - h.temp)
  const span = Math.max(1, Math.ceil((seconds * 1000) / HOUR_MS))
  const scored = hours.map((h, i) => {
    const during = all.slice(all.indexOf(h), all.indexOf(h) + span)
    return { i, cost: during.reduce((sum, x) => sum + cost(x), 0) / during.length, during }
  })
  const best = scored.reduce((a, b) => (b.cost < a.cost ? b : a))
  return {
    hours,
    best: best.i,
    now: hours[best.i].at <= now,
    rain: best.during.some((h) => h.rain >= 0.2),
    night: best.during.some((h) => h.night),
  }
}
