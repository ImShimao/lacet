/** @vitest-environment jsdom */
import { describe, expect, it, vi } from 'vitest'

/**
 * La file des zones à télécharger : elle vit hors de l'écran, pour qu'on puisse
 * le fermer sans rien perdre, et elle ne prend pas deux fois le même carré.
 */

vi.mock('maplibre-gl', () => ({ default: {} }))
vi.mock('./engine/client', () => ({ keepZoneOnDevice: vi.fn(), dropZoneOnDevice: vi.fn() }))

const { cancelQueue, enqueueZones, gridFor, zoneQueue } = await import('./ZoneSheet.jsx')
const { zoneAt, zoneKey } = await import('./offlineMaps')

/** Un téléchargement qu'on termine à la main. */
function manual() {
  const pending = []
  const download = vi.fn((x, y) => new Promise((resolve) => pending.push({ key: zoneKey(x, y), resolve })))
  const finish = async () => {
    pending.shift().resolve()
    await new Promise((r) => setTimeout(r, 0))
  }
  return { download, finish, pending }
}

describe('la file des zones', () => {
  it('télécharge un carré après l’autre, sans doublon', async () => {
    const { download, finish } = manual()
    const all = enqueueZones(['zone:1:1', 'zone:1:2'], {}, download)
    // Ajouté pendant la file, et une seconde fois le carré en cours : ignoré.
    enqueueZones(['zone:1:1', 'zone:1:3'], {}, download)
    expect(zoneQueue().busy.key).toBe('zone:1:1')
    expect(zoneQueue().total).toBe(3)

    await finish()
    expect(zoneQueue().busy.key).toBe('zone:1:2')
    expect(zoneQueue().done).toBe(1)
    await finish()
    await finish()
    await all
    expect(download.mock.calls.map(([x, y]) => zoneKey(x, y))).toEqual(['zone:1:1', 'zone:1:2', 'zone:1:3'])
    expect(zoneQueue().busy).toBeNull()
  })

  it('annule ce qui attend, et finit le carré en cours', async () => {
    const { download, finish } = manual()
    const all = enqueueZones(['zone:2:1', 'zone:2:2', 'zone:2:3'], {}, download)
    cancelQueue()
    expect(zoneQueue().total).toBe(1)
    await finish()
    await all
    expect(download).toHaveBeenCalledTimes(1)
  })

  it('note une erreur sans arrêter la suite', async () => {
    const download = vi.fn(async (x) => {
      if (x === 3) throw new Error('Aucune tuile')
    })
    await enqueueZones(['zone:3:1', 'zone:4:1'], {}, download)
    expect(download).toHaveBeenCalledTimes(2)
    expect(zoneQueue().error).toBe('Aucune tuile')
  })
})

describe('la grille', () => {
  it('couvre la vue, et renonce quand elle est trop large', () => {
    const view = [[7.1, 47.8], [7.4, 48.0]]
    const grid = gridFor(view, new Map([[zoneKey(...zoneAt(7.21, 47.91)), 'stored']]))
    const keys = grid.features.map((f) => f.properties.key)
    expect(keys).toContain(zoneKey(...zoneAt(7.11, 47.81)))
    expect(keys).toContain(zoneKey(...zoneAt(7.39, 47.99)))
    expect(grid.features.filter((f) => f.properties.state === 'stored')).toHaveLength(1)
    expect(gridFor([[-5, 42], [8, 51]], new Map())).toBeNull()
  })
})
