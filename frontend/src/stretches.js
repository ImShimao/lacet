/**
 * Les rues d'une boucle, en quatre sortes, et les passages à surveiller.
 *
 * Module pur, sans React : la fiche, la carte, le profil et la comparaison
 * colorent les mêmes mètres de la même façon, et comptent les mêmes.
 *
 * - `sure` : trottoir noté sur la carte, ou voie sans voitures ;
 * - `calme` : 30 km/h, ou petite rue de ville au trottoir probable ;
 * - `axe` : grande rue de ville, au trottoir seulement probable ;
 * - `route` : aucun trottoir connu, à plus de 30 km/h.
 */

import { haversine } from './format'

const PROBABLE = 1.5
const QUIET_KMH = 30
// Un carrefour ou un passage piéton ne met pas fin à la route qu'on longe.
const JOIN_M = 60
// En dessous, c'est une traversée, pas un passage : elle reste colorée sur la
// carte, mais une liste de trente lignes ne se lirait plus.
const LISTED_M = 100
const MAX_LISTED = 8

const LEVEL_KIND = { safe: 'calme', caution: 'axe', risk: 'route' }
export const KINDS = ['sure', 'calme', 'axe', 'route']
export const isWatched = (kind) => kind === 'axe' || kind === 'route'

/** La sorte d'un tronçon, ou `null` quand Lacet n'a pas pu le juger. */
export function streetKind(seg, sport = 'run') {
  if (seg.level === 'unknown') return null
  // Un favori d'avant cette mesure ne garde que son niveau.
  if (seg.separation == null) return LEVEL_KIND[seg.level] ?? 'calme'
  if (seg.separation >= 2) return 'sure'
  if (seg.speed_kmh <= QUIET_KMH) return 'calme'
  // À vélo, un trottoir ne compte pas : c'est le niveau du moteur qui départage.
  if (sport === 'bike' || seg.separation === PROBABLE) return LEVEL_KIND[seg.level] ?? 'axe'
  return 'route'
}

/** Les mètres de chaque sorte, ou `null` pour un tracé sans rues reconnues. */
export function streetTotals(route, sport = 'run') {
  const segments = route?.segments ?? []
  if (!segments.some((s) => streetKind(s, sport))) return null
  const out = { sure: 0, calme: 0, axe: 0, route: 0 }
  for (const s of segments) {
    const kind = streetKind(s, sport)
    if (kind) out[kind] += s.length_m
  }
  if (segments[0].separation == null && route.safety) {
    out.sure = Math.min(out.calme, Math.round(route.safety.protected_share * route.distance_m))
    out.calme -= out.sure
  }
  return out
}

/** Un tracé coupé en bouts de ces longueurs ; le dernier va jusqu'à l'arrivée. */
export function cutLine(line, lengths) {
  const parts = []
  let i = 1
  let from = line[0]
  for (const [n, length] of lengths.entries()) {
    const part = [from]
    let left = n === lengths.length - 1 ? Infinity : length
    while (i < line.length) {
      const step = haversine(from, line[i])
      if (step > left) {
        const f = left / step
        from = [from[0] + (line[i][0] - from[0]) * f, from[1] + (line[i][1] - from[1]) * f]
        part.push(from)
        break
      }
      left -= step
      from = line[i]
      part.push(from)
      i += 1
    }
    if (part.length < 2) part.push(from)
    parts.push(part)
  }
  return parts
}

/** Le bout du tracé entre deux distances, en mètres depuis le départ. */
export const lineBetween = (geometry, from, to) => cutLine(geometry, [from, to - from, Infinity])[1]

// Une rue peut traverser toute la ville : on ne parle que de ce qu'on a sous les yeux.
const AROUND_M = 300

/** La rue où l'on est, à `along` mètres : le bout du tracé qui la suit, ou `null`. */
export function streetLine(route, along) {
  const segments = route?.segments ?? []
  let start = 0
  const spans = segments.map((s) => ({ road: s.road || null, from: start, to: (start += s.length_m) }))
  const i = spans.findIndex((s) => along <= s.to)
  if (i < 0 || !route.geometry?.length) return null
  let [a, b] = [i, i]
  while (spans[i].road && spans[a - 1]?.road === spans[i].road) a -= 1
  while (spans[i].road && spans[b + 1]?.road === spans[i].road) b += 1
  const [from, to] = [Math.max(spans[a].from, along - AROUND_M), Math.min(spans[b].to, along + AROUND_M)]
  return to - from > 1 ? lineBetween(route.geometry, from, to) : null
}

/** Le point du tracé à `along` mètres du départ. */
function pointAt(geometry, along) {
  let done = 0
  for (let i = 1; i < geometry.length; i += 1) {
    const [a, b] = [geometry[i - 1], geometry[i]]
    const step = haversine(a, b)
    if (done + step >= along && step > 0) {
      const f = (along - done) / step
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
    }
    done += step
  }
  return geometry.at(-1)
}

/**
 * Les passages à surveiller, dans l'ordre du parcours : `passages` (sorte, nom,
 * mètre où il commence, longueur, milieu), `total_m` de route longée, et
 * `rest_m`, ce que la liste ne montre pas.
 */
export function watchList(route, sport = 'run') {
  const runs = []
  let along = 0
  let total = 0
  for (const s of route?.segments ?? []) {
    const kind = streetKind(s, sport)
    if (isWatched(kind)) {
      total += s.length_m
      let run = runs.at(-1)
      if (!run || along - run.to > JOIN_M) runs.push((run = { from: along, watched: 0, roads: new Map(), axe: 0, route: 0 }))
      run.to = along + s.length_m
      run.watched += s.length_m
      run[kind] += s.length_m
      run.roads.set(s.road || '', (run.roads.get(s.road || '') ?? 0) + s.length_m)
    }
    along += s.length_m
  }
  const listed = runs
    .filter((r) => r.to - r.from >= LISTED_M)
    .sort((a, b) => b.to - b.from - (a.to - a.from))
    .slice(0, MAX_LISTED)
    .sort((a, b) => a.from - b.from)
  return {
    total_m: total,
    rest_m: total - listed.reduce((m, r) => m + r.watched, 0),
    passages: listed.map((r) => ({
      kind: r.route > r.axe ? 'route' : 'axe',
      name: [...r.roads].reduce((a, b) => (b[1] > a[1] ? b : a))[0],
      from_m: r.from,
      length_m: r.to - r.from,
      mid: route.geometry?.length ? pointAt(route.geometry, (r.from + r.to) / 2) : null,
    })),
  }
}
