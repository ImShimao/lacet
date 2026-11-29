/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Télécharger une zone entière : un carré des archives de rues, avec son fond
 * et son relief. Ce fichier protège le découpage (un carré ne déborde pas sur
 * ses voisins) et le journal (une zone se liste, se compte à part des parcours,
 * et se retire sans laisser ses rues épinglées).
 */

// `isAvailable` ne regarde que la présence d'IndexedDB ; le magasin, lui,
// retombe en mémoire quand l'ouverture échoue.
globalThis.indexedDB = { open: () => { throw new Error('pas ici') } }

const offline = await import('./offlineMaps')
const { wipe } = await import('./storage')
const { blockTiles } = await import('./engine/overpass')

const TEMPLATE = 'https://tiles.example/{z}/{x}/{y}.mvt'
const STYLE = { key: 'test', label: 'Test', style: { version: 8, sources: { s: { type: 'vector', tiles: [TEMPLATE] } }, layers: [] } }

beforeEach(async () => {
  wipe()
  await offline.clear()
  vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array(100), { status: 200 })))
})

describe('les zones', () => {
  it('découpe le même carré pour le fond et pour les rues', () => {
    expect(offline.blockAt(7.21, 47.91)).toEqual([14, 95])
    const tiles = blockTiles(14, 95)
    expect(tiles).toHaveLength(100)
    // 0,05° par tuile de rues : de 7,00 à 7,45 en longitude.
    expect(tiles[0]).toEqual([140, 950])
    expect(tiles.at(-1)).toEqual([149, 959])
    const [[w, s], , [e, n]] = offline.zoneRoute(14, 95).geometry
    expect([w, s]).toEqual([7, 47.5])
    expect(e).toBeLessThan(7.5)
    expect(n).toBeLessThan(48)
  })

  it('garde le fond, compte les rues, et se retire en entier', async () => {
    const keepStreets = vi.fn(async () => ({ kept: 60, shipped: 40, bytes: 5_000_000 }))
    const progress = []
    const { maxZoom } = await offline.downloadZone(14, 95, STYLE, keepStreets, (f) => progress.push(f))

    expect(keepStreets).toHaveBeenCalledWith({ bx: 14, by: 95 }, expect.any(Function))
    expect(maxZoom).toBe(14)
    expect(progress.at(-1)).toBe(1)
    const [zone] = offline.storedZones()
    expect(zone).toMatchObject({ key: 'zone:14:95', bx: 14, by: 95, streets: 100 })
    expect(zone.bytes).toBeGreaterThan(5_000_000)
    // Une zone n'est pas un parcours avec carte.
    expect(offline.storedCount()).toBe(0)
    // Ses tuiles servent la carte hors ligne.
    const url = fetch.mock.calls.map(([u]) => u).find((u) => u.includes('/14/'))
    expect(offline.offlineRequest(url, 'Tile')).toBeDefined()

    const dropStreets = vi.fn(async () => {})
    await offline.removeZone(14, 95, dropStreets)
    expect(dropStreets).toHaveBeenCalledWith({ bx: 14, by: 95 })
    expect(offline.storedZones()).toEqual([])
    expect(offline.offlineRequest(url, 'Tile')).toBeUndefined()
  })

  it('garde le fond même quand les rues ne viennent pas', async () => {
    await offline.downloadZone(14, 95, STYLE, async () => { throw new Error('hors réseau') })
    expect(offline.storedZones()[0].streets).toBe(0)
  })
})
