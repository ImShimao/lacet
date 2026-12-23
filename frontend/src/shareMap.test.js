/** @vitest-environment jsdom */
/** La carte partagée ne montre pas la porte : le début et la fin de la trace n'y sont pas. */
import { describe, expect, it, vi } from 'vitest'
import { haversine } from './format'

vi.mock('maplibre-gl', () => ({ default: { addProtocol: () => {} } }))
const { withoutEnds } = await import('./shareMap')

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
