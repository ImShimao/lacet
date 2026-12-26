/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from 'vitest'
import { drawRunCard, figuresOf, templatesFor } from './shareCard'
import { setUnits } from './units'

/**
 * Ce que dit l'image partagée : les chiffres de la sortie, dans l'unité choisie,
 * et seulement les modèles qui ont de quoi se dessiner ; et ce qui passe derrière
 * la trace, carte ou photo.
 */
afterEach(() => setUnits('km'))

const course = { actual_distance_m: 10000, actual_duration_s: 3000, actual_ascent_m: 84, sport: 'run' }
const velo = { actual_distance_m: 40000, actual_duration_s: 4800, actual_ascent_m: null, sport: 'bike' }

describe('les chiffres partagés', () => {
  it('donnent distance, allure, temps et D+ d’une course', () => {
    expect(figuresOf(course)).toEqual([
      ['10,00 km', 'Distance'],
      ['5:00 /km', 'Allure'],
      ['50:00', 'Temps'],
      ['84 m', 'Dénivelé +'],
    ])
  })

  it('donnent la vitesse à vélo, et taisent un D+ inconnu', () => {
    const f = figuresOf(velo)
    expect(f[1]).toEqual(['30,0 km/h', 'Vitesse'])
    expect(f.find(([, l]) => l === 'Dénivelé +')).toBeUndefined()
  })

  it('suivent les miles, vitesse comprise', () => {
    setUnits('mi')
    expect(figuresOf(course)[0][0]).toMatch(/ mi$/)
    expect(figuresOf(course)[1][0]).toMatch(/\/mi$/)
    // 30 km/h, c'est 18,6 mph : l'image disait « 30,0 km/h » en miles.
    expect(figuresOf(velo)[1][0]).toBe('18,6 mph')
  })
})

describe('les modèles d’image', () => {
  it('ne proposent la trace et les kilomètres que s’il y en a', () => {
    expect(templatesFor(course).map((t) => t.key)).toEqual(['plain', 'photo', 'figures', 'band'])
    const complete = { ...course, track: [[7, 47], [7.01, 47.01]], splits: [{ km: 1 }, { km: 2 }] }
    expect(templatesFor(complete).map((t) => t.key)).toEqual(['card', 'plain', 'photo', 'trace', 'figures', 'band', 'splits'])
  })
})

// jsdom ne connaît ni canevas ni tracés : celui-ci note chaque appel, et les réglages du moment.
globalThis.Path2D ??= class {}
function canevas() {
  const calls = []
  const answers = { measureText: { width: 100 }, createLinearGradient: { addColorStop() {} } }
  const ctx = new Proxy({}, {
    get: (set, name) => set[name] ?? ((...args) => (calls.push({ name, args, set: { ...set } }), answers[name])),
    set: (set, name, value) => ((set[name] = value), true),
  })
  return { canvas: { getContext: () => ctx }, calls }
}

describe('ce qui passe derrière la trace', () => {
  const sortie = { ...course, ranAt: '2026-12-26T09:00:00Z', name: 'Boucle du lac', track: [[7, 47], [7.01, 47.01], [7, 47.02]] }
  const said = (calls) => calls.filter((c) => c.name === 'fillText').map((c) => c.args[0])

  it('borde la trace d’angles ronds : vifs, ils piquaient la carte à chaque demi-tour', () => {
    const { canvas, calls } = canevas()
    drawRunCard(canvas, sortie, null, { image: { width: 1080, height: 1350 }, points: [[0, 0], [500, 0], [0, 9]], paces: null, dark: true })
    expect(calls.find((c) => c.name === 'stroke').set.lineJoin).toBe('round')
    expect(said(calls)).toContain('© OpenMapTiles © OpenStreetMap')
  })

  it('crédite aussi l’IGN quand le fond montre ses photos ou son relief', () => {
    const { canvas, calls } = canevas()
    drawRunCard(canvas, sortie, null, { image: { width: 1080, height: 1350 }, points: [[0, 0], [9, 9]], paces: null, dark: true, credit: '© IGN' })
    const { args } = calls.find((c) => c.args[0] === '© IGN © OpenMapTiles © OpenStreetMap')
    // Aux frontières allemandes, les noms sont longs : ils se resserrent au lieu de sortir de l'image.
    expect(args[3]).toBe(1000)
  })

  it('pose une photo sans la déformer, centrée, et ne la crédite pas aux cartes', () => {
    const { canvas, calls } = canevas()
    drawRunCard(canvas, sortie, null, { image: { naturalWidth: 4000, naturalHeight: 3000 }, dark: true })
    expect(calls.find((c) => c.name === 'drawImage').args.slice(1)).toEqual([-360, 0, 1800, 1350])
    expect(calls.some((c) => c.name === 'stroke')).toBe(true)
    expect(said(calls)).toEqual(expect.arrayContaining(['Lacet', '10,00', 'Boucle du lac']))
    expect(said(calls)).not.toContain('© OpenMapTiles © OpenStreetMap')
  })
})
