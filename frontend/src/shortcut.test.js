import { describe, expect, it } from 'vitest'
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
