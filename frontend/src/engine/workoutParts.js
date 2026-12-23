// Une séance, en morceaux : vite, doucement, vite… et où chacun tombe sur le
// chemin.
//
// Partagé par le moteur, qui choisit le chemin (`workout.js`), l'écran qui la
// règle, et la course, qui replace la suite à l'allure réelle : ces trois-là
// doivent compter pareil.

/**
 * Les parties d'une séance réglée à l'écran. Chacune se mesure en secondes (`s`)
 * ou en mètres (`m`) ; `back`, en côte : redescendre ce qu'on vient de monter.
 * Pas de récupération après la dernière : c'est déjà le retour.
 */
export function workoutParts({ kind, n, fast, slow }) {
  const rest = kind === 'hill' ? { back: true } : { ...slow }
  return Array.from({ length: Math.max(0, 2 * n - 1) }, (_, i) => (i % 2 ? { ...rest } : { fast: true, ...fast }))
}

// La zone à charger : celle d'une boucle de sept kilomètres, quatre de rayon.
export const WORKOUT_ZONE_KM = 7
// L'allure de chaque partie, d'après celle d'une sortie tranquille : à 6:30, on
// accélère à 5:15 et l'on souffle à 8:30. Qui débute court à son allure et marche.
const WALK = 720
// Le temps d'aller jusqu'au bon chemin, en s'échauffant.
export const WARM_S = { walk: 300, default: 600 }
/** Les allures d'une séance, en secondes au kilomètre. */
export function workoutPaces(kind, easy) {
  if (kind === 'walk') return { easy: WALK, fast: easy, slow: WALK }
  // En montant, l'effort d'une accélération donne la vitesse d'une sortie tranquille.
  if (kind === 'hill') return { easy, fast: easy, slow: easy * 1.1 }
  return { easy, fast: easy * 0.81, slow: easy * 1.31 }
}

/**
 * L'allure d'une partie : celle qu'on a écrite (`pace`), sinon celle de son genre.
 * `drift` : en course, de combien on la tient vraiment.
 */
export const paceOf = (p, paces) => (p.pace ? p.pace * (paces.drift ?? 1) : p.fast ? paces.fast : paces.slow)

/** La longueur de chaque partie, en mètres. */
export function partLengths(parts, paces) {
  const out = []
  for (const p of parts) out.push(p.back ? out[out.length - 1] : (p.m ?? (p.s / paceOf(p, paces)) * 1000))
  return out
}

/** Le temps de toutes les parties, en secondes. */
export function workoutSeconds(parts, paces) {
  const metres = partLengths(parts, paces)
  return parts.reduce((sum, p, i) => sum + (p.s ?? (metres[i] / 1000) * paceOf(p, paces)), 0)
}

// Le pas des demi-tours essayés, et celui où deux places n'en font qu'une.
const TURN_STEP_M = 5
const SAME_PLACE_M = 4
// Ce que coûte un demi-tour, en mètres à refaire pour l'éviter.
const TURN_COST_M = 60

/**
 * Où court-on sur un chemin de `length` mètres ? Chaque partie rapide d'une
 * traite, et les demi-tours seulement pendant les douces. On finit au plus près
 * de la sortie : le début du chemin, ou l'autre bout (`far`).
 *
 * `at`, `dir`, `fast` : d'où l'on part, dans quel sens, et si la première partie
 * est rapide — pour replacer la suite en course. `bounce` : une partie rapide plus
 * longue que le chemin fait demi-tour à ses bouts, plutôt que de ne pas se courir.
 *
 * @returns `{ views, turns, end, dir, rest, half }`, ou `null` si ça ne tient pas :
 *   les parties rapides de… à…, les demi-tours `{ part, at }`, où l'on finit, ce
 *   qui reste jusqu'à la sortie et s'il faut encore s'y retourner
 */
export function layOut(length, lengths, { at = 0, dir = 1, fast = true, far = false, bounce = false } = {}) {
  let states = [{ p: at, s: dir, turns: 0, prev: null }]
  for (let i = 0; i < lengths.length; i += 1) {
    const L = lengths[i]
    const next = new Map()
    const keep = (state) => {
      const key = Math.round(state.p / SAME_PLACE_M) * 2 + (state.s > 0 ? 1 : 0)
      const known = next.get(key)
      if (!known || known.turns > state.turns) next.set(key, state)
    }
    const inside = (p) => p >= -0.5 && p <= length + 0.5
    for (const e of states) {
      const p = e.p + e.s * L
      if ((i % 2 === 0) === fast) {
        if (inside(p)) keep({ p, s: e.s, turns: e.turns, prev: e, view: [e.p, p] })
        else if (bounce) {
          let [q, s, n] = [p, e.s, 0]
          while (!inside(q)) {
            q = q > length ? 2 * length - q : -q
            s = -s
            n += 1
          }
          keep({ p: q, s, turns: e.turns + n, prev: e, view: [0, length], bounces: n, part: i })
        }
        continue
      }
      if (inside(p)) keep({ p, s: e.s, turns: e.turns, prev: e })
      // On trottine un peu au-delà du bout par où l'on est entré, ou par où l'on
      // sortira, et l'on revient : jamais au-delà de l'autre, où passe une rue.
      const ahead = (e.s > 0 ? length - e.p : e.p) + (e.s < 0 || far ? L / 2 : 0)
      for (let y = 0; y <= Math.min(ahead, L); y += TURN_STEP_M) {
        const back = e.p + e.s * (2 * y - L)
        if (inside(back)) keep({ p: back, s: -e.s, turns: e.turns + 1, prev: e, turn: { part: i, at: e.p + e.s * y } })
      }
    }
    states = [...next.values()]
  }
  let best = null
  for (const e of states) {
    const rest = far ? length - e.p : e.p
    const half = e.s !== (far ? 1 : -1) && rest > 1
    const cost = rest + TURN_COST_M * (e.turns + (half ? 1 : 0))
    if (!best || cost < best.cost) best = { e, rest: Math.max(0, rest), half, cost }
  }
  if (!best) return null
  const views = []
  const turns = []
  for (let e = best.e; e; e = e.prev) {
    if (e.view) views.unshift(e.view)
    if (e.turn) turns.unshift(e.turn)
    for (let k = 0; k < (e.bounces ?? 0); k += 1) turns.unshift({ part: e.part })
  }
  return { views, turns, end: best.e.p, dir: best.e.s, rest: best.rest, half: best.half }
}
