/** @vitest-environment jsdom */
import { describe, expect, it, vi } from 'vitest'
import { loopLink } from './loopLink'

/**
 * Ce qu'un ami lit en ouvrant une boucle reçue. « 5,0 km, 24 min » seul lui laissait
 * croire que ce serait son temps à lui : l'allure qui donne ce temps est à côté.
 */

// Pas de WebGL sous jsdom : une carte factice, qui ne dessine rien.
vi.mock('maplibre-gl', () => {
  class Map { addControl() {} setStyle() {} once() {} on() {} remove() {} }
  class LngLatBounds { extend() { return this } }
  class AttributionControl {}
  return { default: { Map, LngLatBounds, AttributionControl } }
})
vi.stubGlobal('matchMedia', () => ({ matches: false }))

/** Un rond d'Annecy, de la longueur annoncée : plus court, le lien passerait pour coupé. */
const circle = (metres) => Array.from({ length: 201 }, (_, i) => {
  const a = (2 * Math.PI * (i % 200)) / 200
  const r = metres / (2 * Math.PI)
  return [6.1262 + (r * Math.cos(a)) / 77500, 45.8985 + (r * Math.sin(a)) / 111320]
})

/** La page ouverte dans cette langue, et ses chiffres dans l'ordre où on les lit. */
async function figures(language, sport, distance_m, duration_s, { grade = 'A', hide = false } = {}) {
  Object.defineProperty(navigator, 'languages', { value: [language], configurable: true })
  document.body.innerHTML = '<div id="map"></div><main id="panel"></main>'
  const link = loopLink({ geometry: circle(distance_m), distance_m, duration_s, safety: { grade } }, { sport, hide })
  // Sans `hashchange` : les pages des essais d'avant y répondraient aussi, dans leur langue.
  history.replaceState(null, '', link.slice(link.indexOf('#')))
  vi.resetModules()
  await import('./loopPage')
  return [...document.querySelectorAll('.figures > div')].map((f) => [...f.children].map((c) => c.textContent).join(' '))
}

describe('la page d’une boucle reçue', () => {
  it('dit l’allure à côté du temps', async () => {
    expect(await figures('fr-FR', 'run', 5000, 1440)).toEqual(['5,0 km', '24 min en courant', '4:48 par km'])
  })

  it('n’écrit jamais « 4:60 »', async () => {
    expect(await figures('fr-FR', 'run', 5000, 1499)).toContain('5:00 par km')
  })

  it('dit la vitesse à vélo', async () => {
    expect(await figures('fr-FR', 'bike', 25000, 4020)).toEqual(['25,0 km', '1 h 07 à vélo', '22,4 km/h'])
  })

  it('compte en miles pour un Américain, à pied comme à vélo', async () => {
    expect(await figures('en-US', 'run', 5000, 1440)).toEqual(['3.1 mi', '24 min running', '7:43 per mile'])
    expect(await figures('en-US', 'bike', 25000, 4020)).toContain('13.9 mph')
  })

  it('n’invente pas d’allure quand le lien ne dit pas le temps', async () => {
    expect(await figures('fr-FR', 'run', 5000, null)).toEqual(['5,0 km'])
  })

  // Quatre chiffres sur la ligne passaient à deux sur presque tous les téléphones.
  it('met la note à côté de ce qu’elle vaut, et ne parle du départ que s’il est caché', async () => {
    const note = () => document.querySelector('.note')?.textContent
    await figures('fr-FR', 'run', 5000, 1440, { hide: true })
    expect(note()).toMatch(/^A.*estimée.*\n.*caché/)
    await figures('fr-FR', 'run', 5000, 1440)
    expect(note()).toMatch(/^A.*estimée/)
    expect(note()).not.toMatch(/caché/)
    await figures('fr-FR', 'run', 5000, 1440, { grade: null })
    expect(note()).toBeUndefined()
  })
})
