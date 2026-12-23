/**
 * La page « Progression », en chiffres : les semaines, l'année, les efforts,
 * l'allure et les records d'une personne, comparée à elle-même seulement.
 *
 * Module pur, sans React. Il lit les entrées légères de « Mes parcours »
 * (`vault.js`) : aucune trace à rouvrir. Course et vélo ne se mêlent jamais.
 */

import { effortFor, EFFORTS, LEARN_RUNS, runFactor } from './effort'
import { bestTimes } from './knownRoutes'
import { monday } from './monthSummary'

const WEEKS = 12

const sum = (runs, key) => runs.reduce((total, r) => total + (r[key] || 0), 0)
const middle = (values) => [...values].sort((a, b) => a - b)[values.length >> 1]
const dated = (history, sport) => (history ?? []).filter((r) => (r.sport || 'run') === sport && !Number.isNaN(new Date(r.ranAt).getTime()))

/** Les totaux d'une période. `ascent_m` reste `null` si rien ne l'a mesurée. */
function totals(runs) {
  const climbed = runs.filter((r) => r.actual_ascent_m != null)
  return {
    runs,
    count: runs.length,
    m: sum(runs, 'actual_distance_m'),
    time_s: sum(runs, 'actual_duration_s'),
    ascent_m: climbed.length ? sum(climbed, 'actual_ascent_m') : null,
  }
}

/** Range les sorties dans des périodes qui se suivent, bornées par `edges`. */
function split(runs, edges) {
  return edges.slice(0, -1).map((from, i) => {
    const inside = runs.filter((r) => new Date(r.ranAt) >= from && new Date(r.ranAt) < edges[i + 1])
    return { from, ...totals(inside) }
  })
}

/**
 * Les douze dernières semaines, et celle en cours. `habit_m` : la semaine du
 * milieu depuis la première sortie, celle en cours mise à part — `null` avant
 * trois semaines, ou quand on court moins d'une semaine sur deux.
 */
export function weeksOf(history, sport = 'run', now = new Date()) {
  const start = monday(now)
  // Par la date et non par 7 × 24 h : une semaine de changement d'heure en a une de plus ou de moins.
  const edges = Array.from({ length: WEEKS + 1 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7 * (i - WEEKS + 1)))
  const bars = split(dated(history, sport), edges)
  const first = bars.findIndex((b) => b.count > 0)
  const past = first < 0 ? [] : bars.slice(first, -1)
  return { bars, ...totals(bars.at(-1).runs), habit_m: past.length >= 3 ? middle(past.map((b) => b.m)) || null : null }
}

/** Une année, mois par mois. */
export function monthsOf(history, sport = 'run', year = new Date().getFullYear()) {
  const bars = split(dated(history, sport), Array.from({ length: 13 }, (_, i) => new Date(year, i, 1)))
  return { bars, ...totals(bars.flatMap((b) => b.runs)) }
}

/** Depuis la première sortie, année par année. */
export function yearsOf(history, sport = 'run', now = new Date()) {
  const runs = dated(history, sport)
  const first = runs.reduce((y, r) => Math.min(y, new Date(r.ranAt).getFullYear()), now.getFullYear())
  const bars = split(runs, Array.from({ length: now.getFullYear() - first + 2 }, (_, i) => new Date(first + i, 0, 1)))
  return { bars, ...totals(bars.flatMap((b) => b.runs)) }
}

/**
 * Le rang d'une sortie dans `EFFORTS`, d'après les trente jours d'avant elle ;
 * `null` avant trois sorties. Les dates se lisent une fois pour toutes : relues à
 * chaque sortie, une année de 1 500 sorties prenait une demi-seconde.
 */
function levels(history) {
  const times = (history ?? []).map((r) => new Date(r.ranAt).getTime())
  return (run) => {
    const at = new Date(run.ranAt)
    const before = history.filter((_, i) => times[i] < +at && times[i] >= at - 30 * 864e5)
    return effortFor({ distance_m: run.actual_distance_m * runFactor(run) }, before, run.sport || 'run', at)?.level ?? null
  }
}

/** Combien de `runs` ont été faciles, normales, dures, très dures — jugées sur ce qu'on courait alors. */
export function effortsOf(runs, history) {
  const levelOf = levels(history)
  const out = EFFORTS.map(() => 0)
  for (const run of runs) {
    const level = levelOf(run)
    if (level !== null) out[level] += 1
  }
  return out
}

// L'allure d'un mois bouge de deux ou trois secondes au kilomètre sans raison :
// en dessous de cinq, ce n'est pas un progrès.
const STEADY_S_PER_KM = 5
const LOOK_BACK_MONTHS = 6
const SHORTEST_M = 1500

/**
 * Le temps d'un 5 km à l'allure des sorties tranquilles, sur les trois derniers
 * mois qui en ont assez. À plat, et sans les sorties dures : une course courue à
 * fond, ou un mois passé en montagne, passerait sinon pour un changement de forme.
 * `null` quand il n'y a pas deux mois à comparer, ou rien de récent.
 */
export function faster(history, now = new Date()) {
  const feet = dated(history, 'run')
  const levelOf = levels(feet)
  const edges = Array.from({ length: LOOK_BACK_MONTHS + 1 }, (_, i) => new Date(now.getFullYear(), now.getMonth() + i - LOOK_BACK_MONTHS + 1, 1))
  const months = split(feet.filter((r) => r.actual_distance_m >= SHORTEST_M && r.actual_duration_s > 0), edges).map(({ from, runs }) => {
    const paces = runs.filter((r) => !(levelOf(r) >= 2)).map((r) => r.actual_duration_s / (r.actual_distance_m / 1000) / runFactor(r))
    return { from, seconds: paces.length >= LEARN_RUNS ? Math.round(5 * middle(paces)) : null }
  })
  const points = months.filter((m) => m.seconds !== null).slice(-3)
  if (points.length < 2 || !months.slice(-2).includes(points.at(-1))) return null
  const gain = points[0].seconds - points.at(-1).seconds
  const trend = Math.abs(gain) < 5 * STEADY_S_PER_KM ? 'steady' : gain > 0 ? 'faster' : 'slower'
  return { points, gain_s: gain, trend }
}

/**
 * Les records d'un sport, chacun avec la sortie qui le porte. Une distance
 * jamais courue reste, vide : c'est la prochaine à essayer. Le marathon n'y vient
 * qu'une fois couru.
 */
export function bestRuns(history, sport = 'run') {
  const runs = dated(history, sport)
  const top = (key) => runs.reduce((best, r) => ((r[key] || 0) > (best?.[key] || 0) ? r : best), null)
  const known = sport === 'bike' ? [] : runs.map((run) => ({ run, bests: run.bests ?? bestTimes(run) }))
  const times = [1, 5, 10, 21, 42].map((km) => {
    const best = known.reduce((a, b) => ((b.bests?.[km] ?? Infinity) < (a?.bests[km] ?? Infinity) ? b : a), null)
    return { km, seconds: best?.bests[km] ?? null, run: best?.run ?? null }
  })
  return {
    times: sport === 'bike' ? [] : times.filter((t) => t.km !== 42 || t.run),
    longest: top('actual_distance_m'),
    highest: top('actual_ascent_m'),
  }
}
