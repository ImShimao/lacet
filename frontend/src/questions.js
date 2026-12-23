// Ce qu'on demande au retour : ce que la carte ne savait pas, et que tu viens de voir.
//
// Une réponse vaut pour toute la rue, et corrige les boucles suivantes — voir
// `reports.js`. Seulement les rues longées pour de vrai, et trois questions au
// plus : un questionnaire, on ne le remplit pas.

import { lengthOf } from './engine/gpxImport'
import { isOnLine } from './reports'
import { roadsOf } from './roadAhead'
import { lineBetween } from './stretches'

const MAX_ASKED = 3
// Le GPS d'un téléphone, d'un trottoir à l'autre d'une grande route.
const PASSED_BY_M = 35

const middleOf = (line) => lineBetween(line, 0, lengthOf(line) / 2).at(-1)

/**
 * @param route  le parcours suivi à la fin de la sortie, recalculs compris ; `dodged`,
 *   les rues contournées d'un doigt : `{ name, line }`
 * @param track  la trace courue
 * @param told   ce qu'on a déjà dit (`activeReports`)
 * @returns `[{ kind: 'avoid' | 'walk', name, line, length_m, mid }]`
 */
export function questionsAfter(route, track, sport = 'run', told = []) {
  if (!route || !(track?.length > 1)) return []
  const asked = []
  const ask = (q) => {
    const known = [...told.filter((r) => r.line), ...asked]
    if (q.mid && !known.some((k) => isOnLine(q.mid, k.line))) asked.push(q)
  }
  for (const { name, line } of route.dodged ?? []) ask({ kind: 'avoid', name, line, length_m: lengthOf(line), mid: middleOf(line) })
  // À vélo, un trottoir ne change rien.
  const roads = sport === 'bike' ? [] : [...roadsOf(route)].sort((a, b) => b.length_m - a.length_m)
  for (const { name, from_m, length_m, mid } of roads) {
    if (mid && isOnLine(mid, track, PASSED_BY_M)) ask({ kind: 'walk', name, line: lineBetween(route.geometry, from_m, from_m + length_m), length_m, mid })
  }
  return asked.slice(0, MAX_ASKED)
}
