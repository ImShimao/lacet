import { describe, expect, it } from 'vitest'
import { haversineM } from './engine/geo'
import { awayFrom, sectorPolygon } from './circle'

/** Le quartier dessiné sur la carte doit être celui où part la boucle : le nord en haut, l'est à droite. */
describe('le côté choisi sur la carte', () => {
  const ici = [7.2, 47.9]
  it('pose chaque lettre à la bonne distance et du bon côté', () => {
    const [est, nord] = [awayFrom(ici, 3000, 90), awayFrom(ici, 3000, 0)]
    expect(est[0]).toBeGreaterThan(ici[0])
    expect(est[1]).toBeCloseTo(ici[1], 9)
    expect(nord[1]).toBeGreaterThan(ici[1])
    for (const p of [est, nord]) expect(Math.abs(haversineM(ici, p) - 3000)).toBeLessThan(15)
  })
  it('couvre 45° de chaque côté, et se referme', () => {
    const [anneau] = sectorPolygon(ici, 3000, 90).coordinates
    expect(anneau[0]).toEqual(anneau.at(-1))
    expect(anneau[1]).toEqual(awayFrom(ici, 3000, 45))
    expect(anneau.at(-2)).toEqual(awayFrom(ici, 3000, 135))
  })
})
