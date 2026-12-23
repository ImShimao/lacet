import { afterEach, describe, expect, it, vi } from 'vitest'
import { currentWind } from './environment'
import { RELAY_URL } from './relay'

/**
 * Le vent passe par le relais de Lacet (MET Norway), plus par Open-Meteo, dont
 * l'offre gratuite est interdite à une app commerciale. On vérifie l'adresse,
 * la position arrondie au kilomètre, et le sens : le relais dit d'où vient le
 * vent, le moteur veut où il va.
 */
describe('currentWind', () => {
  it('lit le relais et retourne la direction', async () => {
    const asked = []
    const relay = async (url) => {
      asked.push(url)
      return { ok: true, json: async () => ({ speed_kmh: 20, from_deg: 270 }) }
    }
    const wind = await currentWind(47.90123, 7.21098, relay)
    expect(asked).toEqual([`${RELAY_URL}/wind?lat=47.90&lon=7.21`])
    expect(wind.speedKmh).toBe(20)
    expect(wind.bearing).toBe(90) // un vent d'ouest souffle vers l'est
  })

  it('garde la température et la pluie quand le relais les donne', async () => {
    const relay = async () => ({ ok: true, json: async () => ({ speed_kmh: 5, from_deg: 0, temp_c: 2.5, rain_mm: 1.2 }) })
    const wind = await currentWind(30.5, 40.5, relay)
    expect(wind.weather).toEqual({ temp_c: 2.5, rain_mm: 1.2 })
  })

  it('garde les heures qui viennent, pour l’idée du jour', async () => {
    const hours = [[1798000000, 3.2, 0], [1798003600, 4, 0.5]]
    const relay = async () => ({ ok: true, json: async () => ({ speed_kmh: 5, from_deg: 0, temp_c: 2.5, hours }) })
    expect((await currentWind(31.5, 41.5, relay)).hours).toEqual(hours)
    const ancien = async () => ({ ok: true, json: async () => ({ speed_kmh: 5, from_deg: 0, hours: 'x' }) })
    expect((await currentWind(32.5, 42.5, ancien)).hours).toBeUndefined()
  })

  it('sans relais, pas de vent — et pas d’erreur', async () => {
    const panne = async () => ({ ok: false, status: 502 })
    expect(await currentWind(10.5, 20.5, panne)).toBeNull()
  })

  afterEach(() => vi.useRealTimers())
  it('redemande une minute après une panne, pas une heure après', async () => {
    // L'app ouverte dans un tunnel : une heure sans météo ni vent, réseau revenu.
    vi.useFakeTimers({ toFake: ['Date'] })
    let appels = 0
    const relay = async () => {
      appels += 1
      if (appels === 1) throw new Error('hors ligne')
      return { ok: true, json: async () => ({ speed_kmh: 20, from_deg: 270, temp_c: 4 }) }
    }
    expect(await currentWind(11.5, 21.5, relay)).toBeNull()
    expect(await currentWind(11.5, 21.5, relay)).toBeNull()
    expect(appels).toBe(1)
    vi.setSystemTime(Date.now() + 61_000)
    expect((await currentWind(11.5, 21.5, relay)).speedKmh).toBe(20)
  })
})
