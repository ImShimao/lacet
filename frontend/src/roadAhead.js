// La route passante qui arrive : celle qu'on annonce, et qu'on peut contourner.
//
// Les mêmes passages que la fiche (`watchList`) : les huit plus longs au plus, dès
// cent mètres. Mesuré sur 74 boucles de huit villes, cherchées toutes notes
// acceptées et par la route, une sur deux n'en a aucun ; sur celles que l'app
// propose d'elle-même, quatre sur cinq.

import { watchList } from './stretches'

// Une minute et demie de course : assez pour décider, et pour trouver une rue où
// tourner. À deux cents mètres, un détour sur trois commençait par un demi-tour,
// à trois cents un sur quatre.
const AHEAD_M = 300
// Passé ce point on y est, et le bandeau rend sa place.
const ON_IT_M = 30

// Un parcours ne change pas : relire toutes ses rues à chaque relevé du GPS coûterait.
const lists = new WeakMap()

/** Les passages à annoncer : à vélo, seulement les routes les plus exposées. */
export function roadsOf(route, sport = 'run') {
  if (!route) return []
  if (!lists.has(route)) {
    const { passages } = watchList(route, sport)
    lists.set(route, sport === 'bike' ? passages.filter((p) => p.kind === 'route') : passages)
  }
  return lists.get(route)
}

/** La route passante à moins de trois cents mètres devant, avec les `metres` qui restent ; ou `null`. */
export function roadAhead(route, along, sport = 'run') {
  const next = roadsOf(route, sport).find((p) => along >= p.from_m - AHEAD_M && along <= p.from_m + ON_IT_M)
  return next ? { ...next, metres: Math.max(0, next.from_m - along) } : null
}
