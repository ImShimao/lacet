import { describe, expect, it } from 'vitest'
import { loopLink } from './loopLink'
import { shortcutOf } from './shortcut'

/** Les adresses que la vignette d'écran d'accueil ouvre : une faute ici, et la toucher ne fait rien. */
describe('la vignette d’écran d’accueil', () => {
  it('lance une recherche à la distance touchée', () => {
    expect(shortcutOf('lacet://search?d=10&u=km')).toEqual({ kind: 'search', km: 10 })
    expect(shortcutOf('lacet://search?d=5&u=mi')).toEqual({ kind: 'search', km: 8.047 })
  })

  it('part sans parcours', () => {
    expect(shortcutOf('lacet://free')).toEqual({ kind: 'free' })
  })

  it('n’invente rien d’une adresse qu’elle ne connaît pas', () => {
    // La vignette d'avant, une distance absurde, un fichier GPX, rien.
    for (const url of ['lacet://explore', 'lacet://search', 'lacet://search?d=0', 'lacet://search?d=9999', 'lacet://search?d=abc', 'file:///a.gpx', '', null]) {
      expect(shortcutOf(url)).toBeNull()
    }
  })
})

/** Le bouton « ouvrir dans Lacet », sur la page d'un lien envoyé par un ami. */
describe('la boucle d’un ami', () => {
  const line = [[6.1262, 45.8985], [6.1362, 45.8985], [6.1362, 45.9085], [6.1262, 45.8985]]
  const link = loopLink({ geometry: line, distance_m: 3250, duration_s: 900, safety: { grade: 'A' } }, { sport: 'bike', hide: false })
  const sent = link.slice(link.indexOf('#') + 1)

  it('arrive entière, avec son sport', () => {
    expect(shortcutOf(`lacet://loop?${sent}`)).toMatchObject({ kind: 'loop', sport: 'bike', hidden: false, line })
  })

  it('coupée en route, n’ouvre que l’app', () => {
    for (const cut of ['', sent.slice(0, 12), sent.slice(0, -8)]) expect(shortcutOf(`lacet://loop?${cut}`)).toBeNull()
  })
})
