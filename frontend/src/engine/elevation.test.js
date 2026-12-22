import { deflateSync } from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'
import {
  ELEVATION_STEP_M,
  Terrain,
  ascentDescent,
  fetchMany,
  reachableClimbPerKm,
  reliefHint,
  resetRests,
  shapeRelief,
  smoothAlong,
  terrainTileUrl,
  terrariumGrid,
  terrariumPixel,
} from './environment'
import { store } from './store'

/**
 * L'altitude des boucles proposées.
 *
 * L'IGN interrogé point par point faisait presque toute l'attente d'une
 * recherche : deux à onze secondes. Le même relief, demandé en image, arrive en
 * 0,4 s, et le carré reçu reste sur l'appareil. On vérifie donc à qui l'on
 * parle et combien de fois, pas seulement le résultat.
 */

/**
 * Un faux service IGN : l'altitude vaut la longitude × 100, pour vérifier la
 * place de chaque pixel ; au-delà de `border`, -99999 comme hors de France.
 */
function fakeIgn({ border = Infinity, tile = null } = {}) {
  const calls = []
  const fetchImpl = async (url) => {
    if (String(url).startsWith('https://s3.amazonaws.com/elevation-tiles-prod/')) {
      calls.push({ service: 'aws', url: String(url) })
      if (!tile) return { ok: false, status: 404 }
      return { ok: true, arrayBuffer: async () => tile.buffer.slice(tile.byteOffset, tile.byteOffset + tile.byteLength) }
    }
    const params = new URL(url).searchParams
    const [w, h] = [Number(params.get('WIDTH')), Number(params.get('HEIGHT'))]
    calls.push({ service: 'ign', w, h })
    const [south, west, north, east] = params.get('BBOX').split(',').map(Number)
    expect(north).toBeGreaterThan(south)
    const z = new Float32Array(w * h)
    for (let k = 0; k < z.length; k += 1) {
      const lon = west + (((k % w) + 0.5) * (east - west)) / w
      z[k] = lon < border ? lon * 100 : -99999
    }
    return { ok: true, status: 200, arrayBuffer: async () => z.buffer }
  }
  return { fetchImpl, calls }
}

// 131 × 256 + 232 − 32768 = 1000 m, sur toute la tuile d'AWS.
const milleMetres = () => {
  const rows = Array.from({ length: 256 }, () => Array.from({ length: 256 }, () => [131, 232, 0]))
  return png(rows, rows.map(() => 0))
}
const fakeBorder = () => fakeIgn({ border: 7.2, tile: milleMetres() })
const horsLigne = async () => {
  throw new TypeError('Load failed')
}

/** `n` points distincts, dans une zone propre à chaque test (les carrés gardés sont partagés). */
const points = (n, zone) => Array.from({ length: n }, (_, i) => [zone + i * 0.0001, 45 + i * 0.00005])

describe("l'altitude hors de la zone couverte", () => {
  it('ne prend pas un point sans donnée pour un point à zéro mètre', async () => {
    // Cinq boucles en Valais annonçaient « D+ 0 m » : l'IGN répondait -99999,
    // et ces -99999 passaient pour le niveau de la mer. Pire, la réponse
    // passait pour valide, et le fournisseur mondial n'était jamais interrogé.
    const { fetchImpl } = fakeBorder()
    const suisse = [
      [7.3856, 46.2578],
      [7.386, 46.258],
    ]
    const [relief] = await fetchMany([suisse], { fetchImpl })
    expect(relief.values).toEqual([1000, 1000])
    // Le modèle de 30 m tremble : il est marqué grossier, et son lissage et son
    // seuil montent — sinon la ville plate se met à grimper. Mesuré : 72 m de
    // D+ inventés à Paris.
    expect(relief.coarse).toBe(true)
    expect(shapeRelief(relief).threshold).toBe(3)
  })

  it('demande les altitudes lointaines aux tuiles ouvertes d’AWS, et à rien d’autre', async () => {
    // Valhalla FOSSGIS répondait aussi, mais rien n'y autorise une app vendue.
    // On vérifie donc à qui l'on parle.
    const { fetchImpl, calls } = fakeBorder()
    const [relief] = await fetchMany([[[8.5, 47.3]]], { fetchImpl, providers: ['aws'] })
    expect(calls.length).toBeGreaterThan(0)
    expect(calls.every((c) => c.service === 'aws')).toBe(true)
    expect(relief.values).toEqual([1000])
  })

  it('n’interroge le second fournisseur que sur ce que le premier ignore', async () => {
    const { fetchImpl, calls } = fakeBorder()
    const frontière = [
      [7.1, 47.5],
      [7.11, 47.5],
      [7.3, 47.501],
    ]
    const [relief] = await fetchMany([frontière], { fetchImpl })
    expect(relief.values[0]).toBeCloseTo(710, 1)
    expect(relief.values[2]).toBe(1000)
    // Un seul point grossier suffit à emporter le seuil du tracé entier.
    expect(relief.coarse).toBe(true)
    // Seules les tuiles du point suisse sont demandées : celles de 7,1° (x = 2128
    // au zoom 12) n'ont pas lieu d'être.
    const xs = calls.filter((c) => c.service === 'aws').map((c) => Number(c.url.split('/').at(-2)))
    expect(xs.length).toBeGreaterThan(0)
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(2131)
  })

  it('rend un tracé sans profil plutôt qu’un dénivelé calculé sur des trous', async () => {
    const { fetchImpl } = fakeBorder()
    const suisse = [
      [7.5, 46.3],
      [7.51, 46.3],
    ]
    const [values] = await fetchMany([suisse], { fetchImpl, providers: ['ign'] })
    expect(values).toBeNull()
  })
})

describe("l'altitude", () => {
  it('arrive en une image, et le carré gardé répond ensuite sans réseau', async () => {
    const ign = fakeIgn()
    const route = points(400, 1.02)
    const [relief] = await fetchMany([route], { fetchImpl: ign.fetchImpl })
    // 1,02° à 1,06° : deux carrés de 0,05°, un seul envoi. Un bord partagé, donc
    // 301 pixels et non 302.
    expect(ign.calls).toEqual([{ service: 'ign', w: 301, h: 201 }])
    expect(relief.values[0]).toBeCloseTo(102, 2)
    expect(relief.values[399]).toBeCloseTo(route[399][0] * 100, 2)
    // L'IGN est fin : un mètre de seuil, après un lissage léger.
    expect(relief.coarse).toBe(false)
    expect(shapeRelief(relief).threshold).toBe(1)

    const [encore] = await fetchMany([route], { fetchImpl: horsLigne })
    expect(encore).toEqual(relief)
  })

  it('ne demande pas deux fois un carré déjà en route', async () => {
    // La préparation d'avance et la recherche partent souvent coup sur coup.
    const ign = fakeIgn()
    const route = points(20, 2.01)
    await Promise.all([fetchMany([route], { fetchImpl: ign.fetchImpl }), fetchMany([route], { fetchImpl: ign.fetchImpl })])
    expect(ign.calls).toHaveLength(1)
  })

  it('lit une grande zone sur une image réduite, sans télécharger tous ses carrés', async () => {
    // Une sortie à vélo de 60 km fouille 25 km à la ronde : une centaine de
    // carrés, dix mégaoctets, pour savoir de quel côté sont les côtes.
    const ign = fakeIgn()
    const zone = new Terrain(45, 3, 25_000)
    const [relief] = await fetchMany([zone.points()], { fetchImpl: ign.fetchImpl, zone })
    expect(ign.calls).toEqual([{ service: 'ign', w: zone.nLon, h: zone.nLat }])
    expect(relief.values).toHaveLength(zone.nLon * zone.nLat)
    zone.values = relief.values
    expect(zone.at(3.1, 45.1)).toBeCloseTo(310, 1)
  })

  it('passe à la suite après trois secondes de silence, et ne retoque pas aussitôt', async () => {
    vi.useFakeTimers()
    try {
      const { fetchImpl, calls } = fakeIgn({ tile: milleMetres() })
      let demandes = 0
      const muet = (url, options) => {
        if (String(url).startsWith('https://s3.')) return fetchImpl(url, options)
        demandes += 1
        return new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(new Error('abandon'))))
      }
      let relief = null
      const attente = fetchMany([[[4.01, 45.01]]], { fetchImpl: muet }).then(([r]) => (relief = r))
      await vi.advanceTimersByTimeAsync(2900)
      expect(calls).toHaveLength(0)
      await vi.advanceTimersByTimeAsync(200)
      vi.useRealTimers()
      await attente
      expect(relief).toEqual({ values: [1000], coarse: true })
      // Un autre endroit, juste après : l'IGN est laissé tranquille.
      await fetchMany([[[4.51, 45.01]]], { fetchImpl: muet })
      expect(demandes).toBe(1)
    } finally {
      vi.useRealTimers()
      resetRests()
    }
  })

  it('n’attend pas non plus des tuiles muettes, et ne recommence pas à la recherche suivante', async () => {
    // Les deux sources coupées, chaque recherche attendait treize secondes.
    vi.useFakeTimers()
    try {
      let demandes = 0
      const muet = (_, options) => {
        demandes += 1
        return new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(new Error('abandon'))))
      }
      let fini = false
      const attente = fetchMany([[[5.01, 45.01]]], { fetchImpl: muet }).then(() => (fini = true))
      await vi.advanceTimersByTimeAsync(6200)
      expect(fini).toBe(true)
      await attente
      const avant = demandes
      await fetchMany([[[5.51, 45.01]]], { fetchImpl: muet })
      expect(demandes).toBe(avant)
    } finally {
      vi.useRealTimers()
      resetRests()
    }
  })
})

/**
 * Le dénivelé annoncé.
 *
 * On annonçait 150 m, on en montait 200 : un point tous les 100 m, lissé sur
 * trois points, rabotait les côtes courtes. Mesuré sur 54 boucles de l'app
 * contre l'altitude IGN relevée tous les cinq mètres : −10 % au total, jusqu'à
 * −48 % sur une boucle. Voir `environment.js` pour le réglage qui l'a remplacé.
 */
describe('le dénivelé annoncé', () => {
  const plat = (n, z = 200) => Array.from({ length: n }, () => z)
  const gain = (values, coarse = false) => {
    const shaped = shapeRelief({ values, coarse }, ELEVATION_STEP_M)
    return ascentDescent(shaped.values, shaped.threshold)[0]
  }

  it('garde la hauteur d’une bosse courte', () => {
    // Quinze mètres sur deux cents : l'ancienne moyenne en gardait la moitié.
    const bosse = [...plat(10), 205, 210, 215, 210, 205, ...plat(10)]
    expect(gain(bosse)).toBeGreaterThan(13)
    expect(gain(bosse)).toBeLessThanOrEqual(15)
  })

  it('ne compte pas le tremblement du modèle', () => {
    // Un mètre de bruit, un point sur deux : le lissage l'efface avant le seuil.
    const bruit = Array.from({ length: 40 }, (_, i) => 100 + (i % 2))
    expect(gain(bruit)).toBe(0)
  })

  it('compte une longue côte en entier', () => {
    const cote = Array.from({ length: 41 }, (_, i) => 200 + i * 2.5)
    expect(gain([...plat(5), ...cote, ...plat(5, 300)])).toBeCloseTo(100, 0)
  })

  it('lisse et seuille davantage un modèle grossier', () => {
    // Deux mètres de tremblement : rien pour le grossier, qui en a l'habitude.
    const bruit = Array.from({ length: 40 }, (_, i) => 100 + (i % 2) * 2)
    expect(gain(bruit, true)).toBe(0)
  })

  it('ne lisse rien quand les points sont plus espacés que le noyau', () => {
    expect(smoothAlong([100, 104, 100, 104], 100, 60)).toEqual([100, 104, 100, 104])
  })
})

/**
 * Un PNG RGB dont chaque ligne porte le filtre demandé (0 à 4). Les vraies
 * tuiles mêlent les cinq, surtout le quatrième (Paeth) : un filtre mal défait
 * décale l'altitude de toute la suite de la ligne.
 */
function png(rows, filters) {
  const width = rows[0].length
  const lines = rows.map((row) => Uint8Array.from(row.flat()))
  const out = []
  lines.forEach((line, y) => {
    const prev = y ? lines[y - 1] : new Uint8Array(line.length)
    const f = filters[y]
    const enc = line.map((v, i) => {
      const a = i >= 3 ? line[i - 3] : 0
      const b = prev[i]
      const c = i >= 3 ? prev[i - 3] : 0
      const p = a + b - c
      const paeth =
        Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c
      const pred = [0, a, b, (a + b) >> 1, paeth][f]
      return (v - pred) & 255
    })
    out.push(f, ...enc)
  })
  const chunk = (kind, body) => {
    const head = Buffer.alloc(8)
    head.writeUInt32BE(body.length, 0)
    head.write(kind, 4, 'latin1')
    return Buffer.concat([head, Buffer.from(body), Buffer.alloc(4)])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(rows.length, 4)
  ihdr.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.from(out))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

describe("l'altitude sans réseau, dans les tuiles gardées", () => {
  it('décode un PNG terrarium quel que soit le filtre de ligne', async () => {
    // 128 × 256 + 10 + 128 / 256 − 32768 = 10,5 m
    const rows = [
      [[128, 10, 128], [128, 20, 0], [130, 0, 0]],
      [[128, 30, 64], [127, 255, 0], [129, 7, 192]],
      [[128, 1, 0], [128, 2, 0], [128, 3, 0]],
    ]
    for (const filters of [[0, 0, 0], [1, 2, 3], [4, 4, 4], [3, 1, 4]]) {
      expect([...(await terrariumGrid(png(rows, filters)))]).toEqual([10.5, 20, 512, 30.25, -1, 263.75, 1, 2, 3])
    }
  })

  it('donne un D+ hors ligne quand la tuile est gardée, sans le figer dans le cache', async () => {
    // Une pente douce d'ouest en est : un mètre par pixel, sur toute la tuile.
    const rows = Array.from({ length: 256 }, () => Array.from({ length: 256 }, (_, x) => [128, x, 0]))
    const [lon, lat] = [7.2108, 47.9097]
    const [gx, gy] = terrariumPixel(lon, lat)
    const url = terrainTileUrl(Math.floor(gx / 256), Math.floor(gy / 256))
    await store('maps').set(url, { type: 'image/png', bytes: png(rows, rows.map(() => 4)) })

    const route = [[lon, lat], [lon + 0.0005, lat]]
    const [relief] = await fetchMany([route], { fetchImpl: horsLigne })
    expect(relief.coarse).toBe(true)
    expect(relief.values[1]).toBeGreaterThan(relief.values[0])

    // Le réseau revenu, l'IGN est redemandé : sa réponse vaut mieux que la tuile.
    const { fetchImpl, calls } = fakeIgn()
    const [enLigne] = await fetchMany([route], { fetchImpl })
    expect(calls.length).toBeGreaterThan(0)
    expect(enLigne.coarse).toBe(false)
  })

  it('sans tuile ni réseau, pas de profil — et pas d’erreur', async () => {
    expect(await fetchMany([[[-60.1, -20.2]]], { fetchImpl: horsLigne })).toEqual([null])
  })
})

/**
 * Le D+ possible près du départ, lu sur les altitudes gardées — `reachableClimbPerKm`.
 * Une pente pure en x donne un D+ qu'on peut écrire à la main : 250 × h / m.
 */
describe('reachableClimbPerKm', () => {
  it('rend 0 sur un plateau', () => {
    expect(reachableClimbPerKm(0, 0, 10, () => 120)).toBe(0)
  })

  it('rend null quand moins de la moitié du disque est gardée', () => {
    expect(reachableClimbPerKm(0, 0, 10, () => null)).toBeNull()
  })

  it('reliefHint télécharge une fois les tuiles manquantes, puis répond sans réseau', async () => {
    // Le badge ne s'affichait que là où une carte hors ligne était gardée.
    const rows = Array.from({ length: 256 }, () => Array.from({ length: 256 }, (_, x) => [128, x, 0]))
    const tile = png(rows, rows.map(() => 0))
    const demandes = []
    const aws = async (url) => {
      demandes.push(url)
      return { ok: true, arrayBuffer: async () => tile.buffer.slice(tile.byteOffset, tile.byteOffset + tile.byteLength) }
    }
    const premier = await reliefHint(-33.9, 151.2, 5, { fetchImpl: aws })
    expect(premier).toBeGreaterThan(0)
    expect(demandes.length).toBeGreaterThan(0)
    expect(demandes.every((u) => u.startsWith('https://s3.amazonaws.com/elevation-tiles-prod/'))).toBe(true)

    expect(await reliefHint(-33.9, 151.2, 5, { fetchImpl: horsLigne })).toBe(premier)
  })

  it('compte la moitié de la pente, en m/km', () => {
    // À l'équateur, zoom 12 : 38,2 m par pixel. Un pixel de plus d'altitude
    // tous les 0,01 pixel de distance, soit une pente de 1 %, donne ~2,5 m/km
    // (un pixel sur deux est une paire horizontale, l'autre verticale).
    const h = 0.01 * 38.22
    const climb = reachableClimbPerKm(0, 0, 10, (x) => x * h)
    expect(climb).toBeGreaterThan(2)
    expect(climb).toBeLessThan(3)
  })
})
