import { describe, expect, it } from 'vitest'
import { oldGrade, regrade } from './regrade'

/**
 * Un favori noté A avant que les routes passantes ne comptent : soit on le
 * renote, soit on dit que sa note est ancienne. Jamais une note au hasard.
 */
const favori = { name: 'Boucle', grade: 'A', distance_m: 10_000, duration_s: 3900, geometry: [[7, 47], [7.1, 47]], safety: { grade: 'A' } }
const rendu = (extra = {}, share = 1) => async () => ({
  share,
  route: { distance_m: 10_050, segments: [{ length_m: 10_050, level: 'caution' }], safety: { grade: 'C', unsure_m: 3000 }, ...extra },
})

describe('la note d’un favori d’avant', () => {
  it('se reconnaît à la mesure qui manque', () => {
    expect(oldGrade(favori)).toBe(true)
    expect(oldGrade({ ...favori, safety: { grade: 'A', unsure_m: 0 } })).toBe(false)
    // Un parcours sans note n'en a pas d'ancienne, et le vélo garde sa règle.
    expect(oldGrade({ ...favori, grade: null })).toBe(false)
    expect(oldGrade({ ...favori, duration_s: 1800 })).toBe(false)
  })

  it('est refaite quand on retrouve bien ses rues', async () => {
    expect(await regrade(favori, rendu())).toMatchObject({ grade: 'C', safety: { unsure_m: 3000 } })
  })

  it('reste telle quelle dans le doute', async () => {
    expect(await regrade(favori, rendu({}, 0.8))).toBeNull()
    expect(await regrade(favori, rendu({ distance_m: 9000 }))).toBeNull()
    expect(await regrade(favori, async () => ({ route: null }))).toBeNull()
    expect(await regrade(favori, async () => { throw new Error('réseau') })).toBeNull()
  })
})
