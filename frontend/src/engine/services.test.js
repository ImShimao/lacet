import { beforeEach, describe, expect, it } from 'vitest'
import { loadServices, resetServices, serviceUrl } from './services'

/**
 * L'interrupteur à distance.
 *
 * Il doit pouvoir couper ou remplacer un service sans mise à jour de l'app, et
 * surtout ne jamais rien casser lui-même : absent, illisible ou muet, tout
 * marche comme s'il n'existait pas.
 */

const ICI = 'https://ici.test'
const sert = (body) => {
  const calls = []
  return { calls, fetchImpl: async (url) => (calls.push(url), { ok: true, json: async () => body }) }
}

beforeEach(resetServices)

describe('l’interrupteur', () => {
  it('ne change rien tant qu’il n’a rien dit', async () => {
    expect(serviceUrl('photon', ICI)).toBe(ICI)
    await loadServices({ fetchImpl: async () => { throw new TypeError('Load failed') } })
    expect(serviceUrl('photon', ICI)).toBe(ICI)
  })

  it('coupe un service, en remplace un autre', async () => {
    await loadServices({ fetchImpl: sert({ photon: false, ign: 'https://ailleurs.test' }).fetchImpl })
    expect(() => serviceUrl('photon', ICI)).toThrow()
    expect(serviceUrl('ign', ICI)).toBe('https://ailleurs.test')
    expect(serviceUrl('aws', ICI)).toBe(ICI)
  })

  it('ignore ce qu’il ne comprend pas', async () => {
    for (const body of [null, 'non', ['photon'], { photon: 'http://clair.test', ign: 3 }]) {
      resetServices()
      await loadServices({ fetchImpl: sert(body).fetchImpl })
      expect(serviceUrl('photon', ICI)).toBe(ICI)
      expect(serviceUrl('ign', ICI)).toBe(ICI)
    }
  })

  it('se relit au plus une fois par heure, et oublie une coupure levée', async () => {
    const coupé = sert({ photon: false })
    await loadServices({ fetchImpl: coupé.fetchImpl, now: 1000 })
    await loadServices({ fetchImpl: coupé.fetchImpl, now: 2000 })
    expect(coupé.calls).toHaveLength(1)
    await loadServices({ fetchImpl: sert({}).fetchImpl, now: 1000 + 3_600_001 })
    expect(serviceUrl('photon', ICI)).toBe(ICI)
  })
})
