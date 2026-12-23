/**
 * La demande envoyée au calcul, figée avant la refonte de l'accueil et des
 * filtres (décembre 2026). Un écran redessiné ne doit rien changer aux boucles :
 * pour chaque réglage d'avant, la demande reste la même, au champ près.
 *
 * Si ce test échoue, c'est qu'un réglage existant part autrement au moteur. Le
 * total ne se met à jour que si c'est voulu, et après avoir comparé les boucles.
 */
import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { DEFAULTS, DIRECTIONS } from './FiltersSheet.jsx'
import { toRequest } from './request'

const FROZEN = { length: 2904, sha1: '64927ee5751b99949b8b7b9dbb7ada0f84309e2b' }

const HERE = { lat: 47.9, lon: 7.2 }
const AXES = {
  sport: ['run', 'bike'],
  surface: ['road', 'mixed', 'trail'],
  elevation: ['flat', 'rolling', 'hilly'],
  safety: ['strict', 'safe', 'standard'],
  climb_m: [null, 300],
  mode: ['distance', 'duration'],
  precise: [false, true],
  avoid: [[], ['steps'], ['lights', 'unlit', 'known']],
  carfree: [undefined, false],
}
const ALONE = {
  side: ['left', 'right', 'any'],
  direction: DIRECTIONS.map((d) => d.key),
  form: ['auto', 'loop', 'stretched', 'eight', 'clover', 'laps'],
  laps: [2, 5],
  time_of_day: ['auto', 'day', 'night'],
  max_grade: [0, 8],
  count: [3, 5, 20],
  distance_km: [0.5, 10, 21.0975, 42.195],
  duration_min: [10, 60, 300],
  speedUnit: ['pace', 'speed'],
  pace_sec_per_km: [120, 390, 2000],
  speed_kmh: [12, 25],
}

function every(axes) {
  return Object.entries(axes).reduce((all, [key, values]) => all.flatMap((p) => values.map((v) => ({ ...p, [key]: v }))), [{}])
}

it('chaque réglage d’avant donne la même demande qu’avant', () => {
  const asked = [
    ...every(AXES),
    ...Object.entries(ALONE).flatMap(([key, values]) =>
      values.flatMap((v) => every({ sport: ['run', 'bike'], mode: ['distance', 'duration'], form: ['auto', 'laps'], [key]: [v] })),
    ),
  ].map((p) => JSON.stringify(toRequest({ ...DEFAULTS, ...p }, HERE)))
  expect(asked).toHaveLength(FROZEN.length)
  expect(createHash('sha1').update(asked.join('\n')).digest('hex')).toBe(FROZEN.sha1)
})
