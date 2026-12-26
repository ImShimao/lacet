/** @vitest-environment jsdom */
/** La carte partagée ne montre pas la porte : le début et la fin de la trace n'y sont pas. Et elle cite ce qu'elle montre. */
import { describe, expect, it, vi } from 'vitest'
import { haversine } from './format'

// Une carte qui ne s'ouvre pas, faute de puce graphique ici : elle note ce qui était cité à cet instant.
let citedAtStart
vi.mock('maplibre-gl', () => ({
  default: {
    addProtocol: () => {},
    LngLatBounds: class { extend() { return this } },
    Map: class { constructor() { citedAtStart = [...shownCredits]; throw new Error('pas de WebGL') } },
  },
}))
const { withoutEnds } = await import('./trail')
const { creditOf, mapBehind } = await import('./shareMap')
const { shownCredits } = await import('./photoTiles')

// Un point tous les cinquante mètres environ, aller puis retour par la même rue.
const out = Array.from({ length: 41 }, (_, i) => [7.2 + (i * 50) / 74_600, 47.9])
const loop = [...out, ...[...out].reverse()]

describe('la trace partagée sur une carte', () => {
  it('s’arrête à deux cents mètres du départ, aux deux bouts', () => {
    const { line, from } = withoutEnds(loop)
    expect(line[0]).toEqual(loop[from])
    for (const end of [line[0], line.at(-1)]) expect(haversine(end, loop[0])).toBeGreaterThanOrEqual(198)
  })

  it('se tait quand la sortie est trop courte pour être cachée', () => {
    expect(withoutEnds(out.slice(0, 7))).toBeNull()
    expect(withoutEnds(null)).toBeNull()
  })
})

describe('qui citer sous la carte partagée', () => {
  const drawn = (...ids) => (id) => ids.includes(id)

  it('« Satellite » : les satellites, et les seuls pays dont une photo s’y voit', () => {
    shownCredits.clear()
    for (const name of ['IGN', 'swisstopo']) shownCredits.add(name)
    expect(creditOf(drawn('openmaptiles', 'far', 'photos'))).toBe('© Mapterhorn · IGN · swisstopo')
  })

  it('« Nature » : le relief et l’IGN, sans les photos d’une carte d’avant', () => {
    shownCredits.clear()
    shownCredits.add('swisstopo')
    expect(creditOf(drawn('openmaptiles', 'relief', 'contours', 'ign'))).toBe('© Mapterhorn · IGN')
  })

  it('l’image ne cite que ses pays à elle, et la carte de l’écran retrouve les siens', async () => {
    shownCredits.clear()
    shownCredits.add('swisstopo')
    await expect(mapBehind(loop, 'satellite', 900, 900, 10)).rejects.toThrow('WebGL')
    expect(citedAtStart).toEqual([])
    expect([...shownCredits]).toEqual(['swisstopo'])
  })

  it('les autres fonds : personne de plus', () => {
    expect(creditOf(drawn('openmaptiles'))).toBe('')
  })
})
