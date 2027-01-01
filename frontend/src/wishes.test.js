import { describe, expect, it } from 'vitest'
import { DEFAULTS } from './FiltersSheet.jsx'
import { droppable, heldWishes, holdsRequest } from './wishes'

/**
 * Ce que la boucle tient de ce qu'on a demandé, et ce qu'on peut lâcher quand
 * rien ne sort. Une coche posée à tort est pire que pas de coche : on la croit.
 */
const boucle = (extra = {}) => ({ distance_m: 10_000, duration_s: 3900, ascent_m: 80, surfaces: { paved_m: 5000, gravel_m: 3000, trail_m: 2000, unknown_m: 0 }, ...extra })
const dit = (route, params) => heldWishes(route, { ...DEFAULTS, ...params }).map(({ key, label, ok, note }) => [key, label, ok, note])

describe('ce que tient la boucle', () => {
  it('coche le terrain et le relief tenus', () => {
    expect(dit(boucle(), {})).toEqual([['surface', 'Mixte', true, null], ['relief', 'Vallonné', true, null]])
    expect(dit(boucle(), { surface: 'trail', elevation: 'flat' })).toEqual([['surface', 'Sentier', true, '50 %'], ['relief', 'Plat', true, null]])
  })

  it('dit de combien elle rate la demande', () => {
    expect(dit(boucle({ ascent_m: 144 }), { surface: 'road', elevation: 'flat' })).toEqual([
      ['surface', 'Route', false, '50 % de chemins'],
      ['relief', 'Plat', false, '44 m de trop'],
    ])
    expect(dit(boucle(), { surface: 'trail', elevation: 'hilly' })[1]).toEqual(['relief', 'Côtes', false, '40 m de moins'])
  })

  it('ne reproche pas « 0 m de moins » à une boucle qui tient à un demi-mètre près', () => {
    // Vu par un testeur le 31 décembre 2026 : « Côtes ≠ 0 m de moins ».
    expect(dit(boucle({ ascent_m: 119.7 }), { elevation: 'hilly' })[1]).toEqual(['relief', 'Côtes', true, null])
    expect(dit(boucle({ ascent_m: 100.3 }), { elevation: 'flat' })[1]).toEqual(['relief', 'Plat', true, null])
    expect(dit(boucle({ ascent_m: 119 }), { elevation: 'hilly' })[1]).toEqual(['relief', 'Côtes', false, '1 m de moins'])
  })

  it('compare une montée précise à sa fourchette', () => {
    expect(dit(boucle({ ascent_m: 160 }), { climb_m: 150 })[1]).toEqual(['relief', '150 m de montée', true, null])
    expect(dit(boucle({ ascent_m: 80 }), { climb_m: 150 })[1]).toEqual(['relief', '150 m de montée', false, '70 m de moins'])
  })

  it('« au plus » n’est raté que par le haut', () => {
    const most = { climb_m: 100, climb_most: true }
    expect(dit(boucle({ ascent_m: 20 }), most)[1]).toEqual(['relief', '100 m au plus', true, null])
    expect(dit(boucle({ ascent_m: 130 }), most)[1]).toEqual(['relief', '100 m au plus', false, '30 m de trop'])
  })

  it('« entre 9 et 9,6 km » n’est pas tenu à 10 km', () => {
    const range = { ...DEFAULTS, mode: 'distance', distance_km: 9.3, range_km: [9, 9.6] }
    expect(holdsRequest(boucle(), range)).toBe(false)
    expect(holdsRequest(boucle(), { ...range, distance_km: 10, range_km: [9, 11] })).toBe(true)
  })

  it('ne dit rien de « Mixte » en ville, ni du relief sans altitudes', () => {
    expect(dit(boucle({ ascent_m: null, surfaces: { paved_m: 10_000, gravel_m: 0, trail_m: 0, unknown_m: 0 } }), {})).toEqual([])
  })

  it('ne coche la vignette que si tout y est, longueur comprise', () => {
    expect(holdsRequest(boucle(), DEFAULTS)).toBe(true)
    expect(holdsRequest(boucle({ distance_m: 11_400, ascent_m: 90 }), DEFAULTS)).toBe(false)
    expect(holdsRequest(boucle({ ascent_m: 300 }), DEFAULTS)).toBe(false)
    expect(holdsRequest(boucle({ duration_s: 3700 }), { ...DEFAULTS, mode: 'duration', duration_min: 60 })).toBe(true)
  })
})

describe('les filtres qu’on peut enlever', () => {
  const cles = (params) => droppable({ ...DEFAULTS, ...params }).map((f) => f.key)

  it('sont ceux qui s’écartent du réglage ouvert, chacun avec son retour', () => {
    expect(cles({})).toEqual([])
    const tout = droppable({ ...DEFAULTS, surface: 'trail', elevation: 'flat', avoid: ['steps', 'known'], direction: 'N', form: 'laps', precise: true })
    expect(tout.map((f) => f.label)).toEqual(['Sentier', 'Plat', 'Sans escaliers', 'Boucles jamais courues', 'vers le nord', '2 tours', 'Distance exacte'])
    expect(tout[0].patch).toEqual({ surface: 'mixed' })
    expect(tout[1].patch).toEqual({ elevation: 'rolling', climb_m: null, climb_most: false })
    expect(tout[2].patch).toEqual({ avoid: ['known'] })
  })

  it('proposent d’accepter les B, jamais les C', () => {
    // Élargir la sécurité jusqu'au bout reste un choix à faire dans les réglages.
    expect(droppable({ ...DEFAULTS, safety: 'strict' })).toMatchObject([{ key: 'safety', patch: { safety: 'safe' } }])
    expect(cles({ safety: 'safe' })).toEqual([])
  })
})
