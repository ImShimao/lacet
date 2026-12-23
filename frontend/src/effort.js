/**
 * Ce que coûte une sortie, au-delà de sa longueur : la pente.
 *
 * Module pur, sans React. La même règle que le moteur pour la durée d'une boucle
 * (`slopeFactor`, `engine/environment.js`), appliquée à ce qu'on a couru : les
 * calories, et l'allure qu'on aurait tenue sur du plat.
 */

import { climbCost, slopeFactor } from './engine/environment'
import { haversine } from './format'

// Une pente se lit sur cinquante mètres, comme dans `runTrace.js`.
const BLOCK_M = 50
// Au-delà, la boucle ne s'est pas refermée : un départ et une arrivée voisins
// ont la même altitude, deux rues plus loin déjà plus.
const CLOSED_M = 50
// La météo déplace le baromètre de quelques mètres dans l'heure : 9 m sur une
// sortie de 15 km. Un écart de trente mètres vient d'ailleurs.
const MAX_DRIFT_M = 30

/**
 * La montée et la descente d'une sortie qui revient à son départ : égales.
 * L'écart est la dérive du baromètre, qui suit aussi la météo ; répartie sur
 * toute la sortie, elle en ajoute autant d'un côté qu'elle en retire de l'autre.
 */
export function closeClimb(ascent, descent, trail) {
  if (ascent == null || descent == null || !(trail?.length > 2)) return [ascent, descent]
  if (haversine(trail[0], trail[trail.length - 1]) > CLOSED_M || Math.abs(ascent - descent) > MAX_DRIFT_M) return [ascent, descent]
  const both = Math.round((ascent + descent) / 2)
  return [both, both]
}

/** Combien de fois l'effort du plat, d'après les altitudes de la trace. */
function measuredFactor(track, alts) {
  if (!(track?.length > 2) || alts?.length !== track.length) return 1
  let total = 0
  let cost = 0
  let from = 0
  let m = 0
  for (let i = 1; i < track.length; i += 1) {
    m += haversine(track[i - 1], track[i])
    if (m < BLOCK_M || !Number.isFinite(alts[i])) continue
    if (Number.isFinite(alts[from])) {
      total += m
      cost += m * climbCost((100 * (alts[i] - alts[from])) / m)
    }
    from = i
    m = 0
  }
  return total > 0 ? cost / total : 1
}

/**
 * Combien de fois l'effort du plat a coûté cette sortie. L'altitude du GPS
 * tremble trop pour y lire une pente : sans baromètre, on compte du plat.
 */
export function runFactor(entry) {
  if (entry.sport === 'bike') return 1
  if (entry.climb_factor != null) return entry.climb_factor
  return entry.actual_ascent_source === 'baro' ? measuredFactor(entry.track, entry.track_alt) : 1
}

/** Le même, pour une boucle proposée : son profil a un point à pas égal. */
export function routeFactor(profile) {
  if (!(profile?.length > 2)) return 1
  return slopeFactor(profile.map((p) => p.ele_m), profile[1].dist_m - profile[0].dist_m)
}

// Coût énergétique approximatif, en kcal par kilogramme et par kilomètre.
// La course coûte à peu près une kcal/kg/km quelle que soit l'allure — c'est le
// déplacement du corps qui domine. Le vélo, porté par la machine, coûte trois
// fois moins à distance égale.
const KCAL_PER_KG_PER_KM = { run: 0.95, bike: 0.30 }

/**
 * Les calories d'une distance, au coût de son sport. `factor` : ce que la pente y
 * ajoute à pied — 2 % sur du plat, une douzaine dans les côtes.
 */
export function energy(distanceM, weightKg, sport = 'run', factor = 1) {
  const cost = KCAL_PER_KG_PER_KM[sport] ?? KCAL_PER_KG_PER_KM.run
  return (distanceM / 1000) * (weightKg || 70) * cost * (sport === 'bike' ? 1 : factor)
}

/** Les calories d'une sortie. */
export const runEnergy = (entry, weightKg) => energy(entry.actual_distance_m || 0, weightKg, entry.sport, runFactor(entry))

// Le tour du pâté de maisons ne dit pas une allure.
const LEARN_MIN_M = 1500
export const LEARN_RUNS = 3
const DAY_MS = 86_400_000

const ofSport = (history, sport) => (history ?? []).filter((r) => (r.sport || 'run') === sport && r.actual_distance_m >= LEARN_MIN_M)

/**
 * L'allure tenue à plat ces trente derniers jours, en secondes par kilomètre —
 * à défaut, ces trois derniers mois. `null` avant trois sorties à pied : on
 * n'apprend rien de deux. Celle du milieu, et non la moyenne : une sortie
 * marchée avec un ami ne doit pas ralentir toutes les autres.
 */
export function learnedPace(history, now = new Date()) {
  const runs = ofSport(history, 'run').filter((r) => r.actual_duration_s > 0)
  for (const days of [30, 90]) {
    const recent = runs.filter((r) => now - new Date(r.ranAt) <= days * DAY_MS)
    if (recent.length < LEARN_RUNS) continue
    const paces = recent
      .map((r) => r.actual_duration_s / (r.actual_distance_m / 1000) / runFactor(r))
      .sort((a, b) => a - b)
    return Math.min(1200, Math.max(150, Math.round(paces[Math.floor(paces.length / 2)] / 5) * 5))
  }
  return null
}

/** Les sorties des trente derniers jours : celles auxquelles se compare une distance. */
export const monthRuns = (history, sport = 'run', now = new Date()) => ofSport(history, sport).filter((r) => now - new Date(r.ranAt) <= 30 * DAY_MS)

/** Les mots de `effortFor`, du plus doux au plus rude — ceux du ressenti d'après course. */
export const EFFORTS = ['facile', 'normal', 'dur', 'très dur']

/**
 * Ce que cette boucle demande à **cette** personne : sa longueur, montée comprise,
 * à côté de ses sorties des trente derniers jours. Rend le niveau (rang dans
 * `EFFORTS`), et trois mesures à dessiner — l'habitude, la plus grosse, celle-ci —
 * en mètres courus (`m`) et en mètres de plat qui demandent autant (`flat_m`).
 * `null` avant trois sorties : deux ne font pas une habitude.
 */
export function effortFor(route, history, sport = 'run', now = new Date()) {
  if (!(route?.distance_m > 0)) return null
  return besideRuns(route.distance_m, route.distance_m * (sport === 'bike' ? 1 : routeFactor(route.elevation_profile)), monthRuns(history, sport, now))
}

/** La même mesure pour une sortie courue, à côté de celles des trente jours d'avant elle. */
export function effortOf(entry, history) {
  const [at, sport, m] = [new Date(entry.ranAt), entry.sport || 'run', entry.actual_distance_m || 0]
  const before = (history ?? []).filter((r) => new Date(r.ranAt) < at)
  return m > 0 ? besideRuns(m, m * runFactor(entry), monthRuns(before, sport, at)) : null
}

function besideRuns(m, flat, history) {
  const runs = history
    .map((r) => ({ m: r.actual_distance_m, flat_m: r.actual_distance_m * runFactor(r), ranAt: r.ranAt }))
    .sort((a, b) => a.flat_m - b.flat_m)
  if (runs.length < LEARN_RUNS) return null
  const habit = runs[(runs.length - 1) >> 1]
  const best = runs.at(-1)
  const middle = (habit.flat_m + runs[runs.length >> 1].flat_m) / 2
  const level = [0.75 * middle, (middle + best.flat_m) / 2, 1.1 * best.flat_m].filter((limit) => flat > limit).length
  return { level, habit, best, now: { m, flat_m: flat } }
}
