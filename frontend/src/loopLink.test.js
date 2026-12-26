import { describe, expect, it } from 'vitest'
import { haversine } from './format'
import { loopLink, readLoop } from './loopLink'

/**
 * Une boucle entière dans un lien : rien n'est gardé sur un serveur. Le tracé est
 * après le `#`, que les navigateurs n'envoient jamais au site, et la porte de
 * qui l'envoie n'y est pas, sauf s'il le demande.
 */
const HOME = [6.1262, 45.8985]
const circle = (n, r) => Array.from({ length: n + 1 }, (_, i) => {
  const a = (2 * Math.PI * (i % n)) / n
  return [HOME[0] + (r * (Math.cos(a) - 1)) / 77500, HOME[1] + (r * Math.sin(a)) / 111320]
})
const route = { geometry: circle(400, 1500), distance_m: 9425, duration_s: 3480, safety: { grade: 'A' }, name: 'Par la rue de chez moi' }
const hash = (link) => link.slice(link.indexOf('#'))

describe('la boucle dans un lien', () => {
  it('se relit à quelques mètres près, avec sa note, sa distance et sa durée', () => {
    const read = readLoop(hash(loopLink(route, { sport: 'run', hide: false })))
    expect(read).toMatchObject({ grade: 'A', sport: 'run', distanceM: 9425, durationS: 3480, hidden: false })
    expect(haversine(read.line[0], HOME)).toBeLessThan(2)
    for (const p of route.geometry) expect(Math.min(...read.line.map((q) => haversine(p, q)))).toBeLessThan(150)
  })

  it('ne dit ni la porte, ni le nom des rues', () => {
    const link = loopLink(route, { sport: 'run', hide: true })
    const read = readLoop(hash(link))
    expect(read.hidden).toBe(true)
    for (const p of read.line) expect(haversine(p, HOME)).toBeGreaterThan(190)
    expect(link).not.toMatch(/rue|chez/i)
  })

  it('renvoyée à un autre, dit encore que son départ est caché', () => {
    expect(readLoop(hash(loopLink({ ...route, hidden: true }, { sport: 'run', hide: false }))).hidden).toBe(true)
  })

  it('garde tout après le « # », en lettres qu’aucune messagerie ne coupe', () => {
    const link = loopLink(route, { sport: 'bike', hide: false })
    expect(link).toMatch(/^https:\/\/[a-z.]+\/boucle\.html#[A-Za-z0-9._-]+$/)
    expect(link).not.toMatch(/[.]$/)
  })

  it('reste court, même à vélo sur cent kilomètres de virages', () => {
    const wavy = Array.from({ length: 9000 }, (_, i) => [6 + i * 1e-4, 45 + Math.sin(i / 3) * 4e-4])
    expect(loopLink({ ...route, geometry: wavy }, { sport: 'bike', hide: false }).length).toBeLessThan(4000)
  })

  it('refuse un lien coupé ou inventé, sans tomber', () => {
    const good = hash(loopLink(route, { sport: 'run', hide: false }))
    for (const bad of ['', '#', '#1.A.run', '#2' + good.slice(2), '#1.<b>.r.9.9.0.AAAA', good.slice(0, 24) + '%%%', '#1.A.r.9.9.0.' + '_'.repeat(50)]) expect(readLoop(bad)).toBeNull()
  })

  it('refuse un lien coupé pile entre deux points, qui se lirait sans la fin du parcours', () => {
    for (const hide of [true, false]) {
      const good = hash(loopLink(route, { sport: 'run', hide }))
      expect(readLoop(good)).not.toBeNull()
      for (let n = 30; n < good.length * 0.8; n += 1) expect(readLoop(good.slice(0, n))).toBeNull()
    }
  })
})
