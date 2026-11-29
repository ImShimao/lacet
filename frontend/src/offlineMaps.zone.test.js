/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Télécharger une zone entière : une tuile Web Mercator au zoom 11, avec son
 * fond, ses rues et son relief. Ce fichier protège le découpage (un vrai carré,
 * qui ne prend pas les tuiles de fond de ses voisins) et le journal (une zone se
 * liste, se compte à part des parcours, et se retire sans libérer les rues
 * qu'un voisin encore gardé partage).
 */

// `isAvailable` ne regarde que la présence d'IndexedDB ; le magasin, lui,
// retombe en mémoire quand l'ouverture échoue.
globalThis.indexedDB = { open: () => { throw new Error('pas ici') } }

const offline = await import('./offlineMaps')
const { wipe } = await import('./storage')
const { TILE_DEG } = await import('./engine/overpass')
const { haversineM } = await import('./engine/geo')

const TEMPLATE = 'https://tiles.example/{z}/{x}/{y}.mvt'
const STYLE = { key: 'test', label: 'Test', style: { version: 8, sources: { s: { type: 'vector', tiles: [TEMPLATE] } }, layers: [] } }
const streets = async (tiles) => ({ kept: tiles.length, shipped: 0, sizes: Object.fromEntries(tiles.map((t) => [t.join(':'), 100_000])) })
const zoomOf = (url) => Number(url.match(/example\/(\d+)\//)[1])

// Guebwiller.
const [X, Y] = offline.zoneAt(7.21, 47.91)

beforeEach(async () => {
  wipe()
  await offline.clear()
  vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array(100), { status: 200 })))
})

describe('le découpage', () => {
  it('fait de vrais carrés d’une treizaine de kilomètres', () => {
    const [w, s, e, n] = offline.zoneBounds(X, Y)
    expect(w).toBeLessThanOrEqual(7.21)
    expect(e).toBeGreaterThan(7.21)
    expect(s).toBeLessThanOrEqual(47.91)
    expect(n).toBeGreaterThan(47.91)
    const width = haversineM([w, s], [e, s])
    const height = haversineM([w, s], [w, n])
    expect(width / 1000).toBeGreaterThan(12)
    expect(width / 1000).toBeLessThan(14.5)
    expect(Math.abs(width - height) / height).toBeLessThan(0.02)
  })

  it('reprend le pas des tuiles de rues du moteur', () => {
    expect(offline.STREET_DEG).toBe(TILE_DEG)
    const tiles = offline.zoneStreetTiles(X, Y)
    // 13 km sur 3,7 × 5,6 km : quatre à cinq colonnes, trois à quatre rangées.
    expect(tiles.length).toBeGreaterThanOrEqual(12)
    expect(tiles.length).toBeLessThanOrEqual(30)
    expect(tiles).toContainEqual([Math.floor(7.21 / 0.05), Math.floor(47.91 / 0.05)])
  })
})

describe('les zones', () => {
  it('garde exactement les tuiles du carré, et se retire en entier', async () => {
    const keepStreets = vi.fn(streets)
    const progress = []
    const { maxZoom } = await offline.downloadZone(X, Y, STYLE, keepStreets, (f) => progress.push(f))

    expect(keepStreets).toHaveBeenCalledWith(offline.zoneStreetTiles(X, Y), expect.any(Function))
    expect(maxZoom).toBe(14)
    expect(progress.at(-1)).toBe(1)
    const urls = fetch.mock.calls.map(([u]) => u).filter((u) => u.startsWith('https://tiles.example/'))
    // 64 tuiles au zoom 14, 16 au 13, 4 au 12, une au 11 et une au 10 : pas une de plus.
    const byZoom = Object.groupBy(urls, zoomOf)
    expect(Object.fromEntries(Object.entries(byZoom).map(([z, l]) => [z, l.length]))).toEqual({ 10: 1, 11: 1, 12: 4, 13: 16, 14: 64 })

    const [zone] = offline.storedZones()
    expect(zone).toMatchObject({ key: offline.zoneKey(X, Y), x: X, y: Y })
    expect(zone.bytes).toBeGreaterThan(1_000_000)
    // Une zone n'est pas un parcours avec carte.
    expect(offline.storedCount()).toBe(0)
    expect(offline.offlineRequest(urls.at(-1), 'Tile')).toBeDefined()

    const dropStreets = vi.fn(async () => {})
    await offline.removeZone(X, Y, dropStreets)
    expect(dropStreets).toHaveBeenCalledWith(offline.zoneStreetTiles(X, Y))
    expect(offline.storedZones()).toEqual([])
    expect(offline.offlineRequest(urls.at(-1), 'Tile')).toBeUndefined()
  })

  it('ne libère pas les rues qu’un voisin encore gardé partage', async () => {
    await offline.downloadZone(X, Y, STYLE, streets)
    await offline.downloadZone(X + 1, Y, STYLE, streets)
    const shared = offline.zoneStreetTiles(X, Y).filter(([a, b]) => offline.zoneStreetTiles(X + 1, Y).some(([c, d]) => a === c && b === d))
    expect(shared.length).toBeGreaterThan(0)

    const dropStreets = vi.fn(async () => {})
    await offline.removeZone(X, Y, dropStreets)
    const freed = dropStreets.mock.calls[0][0]
    for (const tile of shared) expect(freed).not.toContainEqual(tile)
    expect(offline.zonesStreetTiles()).toEqual(offline.zoneStreetTiles(X + 1, Y))
  })

  it('compte une seule fois les rues que deux voisins partagent', async () => {
    await offline.downloadZone(X, Y, STYLE, streets)
    await offline.downloadZone(X + 1, Y, STYLE, streets)
    const unique = new Set([...offline.zoneStreetTiles(X, Y), ...offline.zoneStreetTiles(X + 1, Y)].map((t) => t.join(':')))
    const maps = offline.totalBytes()
    expect(offline.zonesBytes()).toBe(maps + unique.size * 100_000)
    const sum = offline.storedZones().reduce((a, z) => a + z.bytes, 0)
    expect(offline.zonesBytes()).toBeLessThan(sum)
  })

  it('dit quels carrés une boucle traverse sans les avoir', async () => {
    // Un aller-retour de Guebwiller vers l'est, sur deux carrés.
    const [, , east] = offline.zoneBounds(X, Y)
    const loop = [[7.21, 47.91], [east + 0.01, 47.91], [7.21, 47.91]]
    expect(offline.missingZones(loop)).toEqual([offline.zoneKey(X, Y), offline.zoneKey(X + 1, Y)])
    await offline.downloadZone(X, Y, STYLE, streets)
    expect(offline.missingZones(loop)).toEqual([offline.zoneKey(X + 1, Y)])
  })

  it('se tait quand on a dit « Ne plus me le proposer »', async () => {
    const { save } = await import('./storage')
    expect(offline.offersZones()).toBe(true)
    save({ zonePrompt: false })
    expect(offline.offersZones()).toBe(false)
  })

  it('n’épingle aucune rue pour un carré dont le fond n’est pas arrivé', async () => {
    // Dans l'autre ordre, les rues restaient épinglées pour un carré absent du
    // journal : plus rien ne pouvait les libérer.
    fetch.mockImplementation(async () => { throw new TypeError('Pas de réseau') })
    const keepStreets = vi.fn(streets)
    await expect(offline.downloadZone(X, Y, STYLE, keepStreets)).rejects.toThrow()
    expect(keepStreets).not.toHaveBeenCalled()
    expect(offline.storedZones()).toEqual([])
  })

  it('reprend au départ les carrés traversés de plus de deux mois, ou d’un autre fond', async () => {
    const loop = [[7.21, 47.91], [7.22, 47.92]]
    await offline.downloadZone(X, Y, STYLE, streets)
    expect(offline.staleZones(loop, STYLE)).toEqual([])
    const later = Date.now() + 61 * 86_400_000
    expect(offline.staleZones(loop, STYLE, later)).toEqual([offline.zoneKey(X, Y)])
    expect(offline.staleZones(loop, { ...STYLE, key: 'autre' })).toEqual([offline.zoneKey(X, Y)])
    // Un carré que la boucle ne traverse pas n'est pas repris : pas de forfait pour un voyage fini.
    expect(offline.staleZones([[2.35, 48.85]], STYLE, later)).toEqual([])
  })

  it('ne remplace pas une carte fine par une reprise coupée en route', async () => {
    await offline.downloadZone(X, Y, STYLE, streets)
    const avant = offline.storedZones()[0]
    // Le réseau ne laisse passer que le zoom 10, et plus de rues.
    fetch.mockImplementation(async (url) => {
      if (/example\/1[1-4]\//.test(url)) throw new TypeError('Pas de réseau')
      return new Response(new Uint8Array(100), { status: 200 })
    })
    await offline.downloadZone(X, Y, STYLE, async () => { throw new Error('hors réseau') })
    const après = offline.storedZones()[0]
    expect(après.maxZoom).toBe(14)
    expect(après.at).toBe(avant.at)
    expect(après.streets).toBe(avant.streets)
    expect(après.bytes).toBeGreaterThanOrEqual(avant.bytes)
    const z14 = fetch.mock.calls.map(([u]) => u).find((u) => u.includes('/14/'))
    expect(offline.offlineRequest(z14, 'Tile')).toBeDefined()
  })

  it('garde le fond même quand les rues ne viennent pas', async () => {
    await offline.downloadZone(X, Y, STYLE, async () => { throw new Error('hors réseau') })
    expect(offline.storedZones()[0].streets).toBe(0)
  })
})
