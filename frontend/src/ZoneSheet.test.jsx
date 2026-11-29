/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * La file des zones à télécharger : elle vit hors de l'écran, pour qu'on puisse
 * le fermer sans rien perdre, et elle ne prend pas deux fois le même carré.
 */

// Pas de WebGL sous jsdom : une carte factice qui retient ce qu'elle cadre.
const cadres = []
vi.mock('maplibre-gl', () => {
  class Map {
    constructor(options) { cadres.push(options) }
    setStyle() {}
    on() {}
    remove() {}
    getSource() { return null }
  }
  return { default: { Map } }
})
vi.mock('./engine/client', () => ({ keepZoneOnDevice: vi.fn(), dropZoneOnDevice: vi.fn() }))

const { default: ZoneSheet, cancelQueue, enqueueZones, gridFor, zoneQueue } = await import('./ZoneSheet.jsx')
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

describe('la proposition au départ', () => {
  afterEach(cleanup)
  const loop = [[7.2, 47.9], [7.3, 47.92], [7.2, 47.9]]
  const offer = { keys: [zoneKey(...zoneAt(7.2, 47.9)), zoneKey(...zoneAt(7.3, 47.92))], geometry: loop }

  it('cadre les carrés de la boucle, déjà choisis : il ne reste qu’à toucher', () => {
    const onStart = vi.fn()
    render(<ZoneSheet mapStyle={null} offer={offer} onStart={onStart} onClose={() => {}} />)
    expect(screen.getByText('Garder la zone de la boucle ?')).toBeTruthy()
    expect(screen.getByText(/2 carrés pas encore téléchargés/)).toBeTruthy()
    // Les carrés entiers, boucle comprise.
    const [[w, south], [e, n]] = cadres.at(-1).bounds
    expect(w).toBeLessThanOrEqual(7.2)
    expect(e).toBeGreaterThan(7.3)
    expect(south).toBeLessThanOrEqual(47.9)
    expect(n).toBeGreaterThan(47.92)
    // Pas de mode Supprimer ici : on part courir, pas faire du rangement.
    expect(screen.queryByText('Supprimer')).toBeNull()

    fireEvent.click(screen.getByText(/Télécharger et partir/))
    expect(onStart).toHaveBeenCalledWith('download')
    cancelQueue()
  })

  it('laisse partir sans télécharger, ou ne plus le proposer', () => {
    const onStart = vi.fn()
    render(<ZoneSheet mapStyle={null} offer={offer} onStart={onStart} onClose={() => {}} />)
    fireEvent.click(screen.getByText('Partir sans télécharger'))
    fireEvent.click(screen.getByText('Ne plus me le proposer'))
    expect(onStart.mock.calls).toEqual([['skip'], ['never']])
  })
})
