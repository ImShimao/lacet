import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { blockOf, fetchArchived, resetArchives, setArchiveSources } from './archive'
import { clearTiles } from './tilestore'

/**
 * Les archives de rues, lues à l'octet près.
 *
 * Ce qui est vérifié ici, c'est **l'accord entre les deux langages** : l'archive
 * d'essai est fabriquée par `scripts/pack_tiles.py`, en Python, et relue par le
 * client JavaScript de l'app. Un décalage d'un octet dans l'en-tête ou le
 * répertoire ne se verrait nulle part ailleurs — l'app dirait simplement, sans
 * raison visible, qu'elle n'a pas de rues pour ce coin.
 *
 * Et **la frugalité** : une recherche ne doit demander que les tuiles qu'elle
 * veut, en quelques requêtes, pas l'archive entière.
 *
 * L'archive d'essai se refabrique en appelant `pack.pack()` sur trois tuiles
 * synthétiques — voir l'historique de `__fixtures__/archive/14_94.lct`.
 */

const archive = readFileSync(new URL('./__fixtures__/archive/14_94.lct', import.meta.url))

/** Un serveur qui honore les plages d'octets, comme jsDelivr et GitHub. */
function fakeCdn({ ranges = true, only = null, file = archive } = {}) {
  const calls = []
  const fetchImpl = async (url, { headers } = {}) => {
    const name = String(url).split('/').pop()
    if (only && name !== only) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) }
    const range = headers?.Range?.match(/bytes=(\d+)-(\d+)/)
    calls.push({ name, range: range ? [Number(range[1]), Number(range[2])] : null })
    if (!range || !ranges) {
      return { ok: true, status: 200, arrayBuffer: async () => toBuffer(file) }
    }
    const [, from, to] = range.map(Number)
    return {
      ok: true,
      status: 206,
      arrayBuffer: async () => toBuffer(file.subarray(from, Math.min(to + 1, file.length))),
    }
  }
  return { fetchImpl, calls }
}

const toBuffer = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)

beforeEach(async () => {
  resetArchives()
  // Les répertoires sont aussi gardés sur l'appareil : sans ce ménage, le
  // deuxième test croirait les avoir déjà lus.
  await clearTiles()
  setArchiveSources(['https://exemple.test/packs'])
})

/**
 * Plusieurs dépôts d'archives.
 *
 * Un dépôt GitHub s'essouffle au-delà de quelques gigaoctets : la couverture
 * grandira en ajoutant des dépôts, pas en gonflant celui-ci. Deux choses
 * doivent alors tenir — qu'un bloc absent du premier soit cherché dans le
 * suivant, et qu'on ne repaie pas cet aller-retour à chaque tuile.
 */
describe('plusieurs dépôts', () => {
  it('cherche dans le dépôt suivant ce que le premier n’a pas', async () => {
    const cdn = fakeCdn()
    const visites = []
    const fetchImpl = async (url, init) => {
      visites.push(new URL(url).host)
      if (url.startsWith('https://premier.test')) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) }
      return cdn.fetchImpl(url, init)
    }
    setArchiveSources(['https://premier.test/packs', 'https://exemple.test/packs'])
    const got = await fetchArchived([[140, 940]], { fetchImpl })
    expect(got.has('140:940')).toBe(true)
    expect(visites[0]).toBe('premier.test')
    expect(visites).toContain('exemple.test')
  })

  it('reparle d’abord à celui qui a répondu', async () => {
    const cdn = fakeCdn()
    const visites = []
    const fetchImpl = async (url, init) => {
      visites.push(new URL(url).host)
      if (url.startsWith('https://premier.test')) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) }
      return cdn.fetchImpl(url, init)
    }
    setArchiveSources(['https://premier.test/packs', 'https://exemple.test/packs'])
    await fetchArchived([[140, 940]], { fetchImpl })
    const avant = visites.filter((h) => h === 'premier.test').length
    visites.length = 0
    // Les tuiles du même bloc, demandées ensuite : le dépôt muet n'est plus
    // interrogé le premier.
    await fetchArchived([[141, 941]], { fetchImpl })
    expect(visites.filter((h) => h === 'premier.test')).toHaveLength(0)
    expect(avant).toBeGreaterThan(0)
  })

  it('passe au dépôt suivant après trois secondes de silence, puis laisse le muet tranquille', async () => {
    // Quinze secondes d'attente avant : une recherche entière en prend deux.
    vi.useFakeTimers()
    try {
      const cdn = fakeCdn()
      let toques = 0
      const fetchImpl = (url, init) => {
        if (!url.startsWith('https://premier.test')) return cdn.fetchImpl(url, init)
        toques += 1
        return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('abandon'))))
      }
      setArchiveSources(['https://premier.test/packs', 'https://exemple.test/packs'])
      const attente = fetchArchived([[140, 940]], { fetchImpl })
      await vi.advanceTimersByTimeAsync(2900)
      expect(cdn.calls).toHaveLength(0)
      await vi.advanceTimersByTimeAsync(200)
      vi.useRealTimers()
      expect((await attente).has('140:940')).toBe(true)
      // Un autre fichier, dont personne ne sait encore qui le sert.
      await fetchArchived([[300, 800]], { fetchImpl })
      expect(toques).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('les archives de rues', () => {
  it('range les tuiles par blocs d’un demi-degré', () => {
    expect(blockOf(140, 940)).toEqual([14, 94])
    expect(blockOf(141, 941)).toEqual([14, 94])
    expect(blockOf(150, 940)).toEqual([15, 94])
    // Les longitudes négatives tombent du bon côté : Brest n'est pas Berlin.
    expect(blockOf(-3, 940)).toEqual([-1, 94])
  })

  it('relit ce que le paquetage Python a écrit', async () => {
    const cdn = fakeCdn()
    const got = await fetchArchived(
      [
        [140, 940],
        [141, 941],
      ],
      { fetchImpl: cdn.fetchImpl },
    )
    expect([...got.keys()].sort()).toEqual(['140:940', '141:941'])

    const { at, extract } = got.get('140:940')
    expect(at).toBe(1_750_000_000_000)
    expect(extract.ways.length).toBe(12)
    expect(extract.ways[0].tags.name).toBe('Rue 140-0')
    // Les numéros de nœuds sont écrits en écarts : mal relus, les jonctions ne
    // se rejoindraient plus et les boucles seraient fausses.
    expect(extract.ways[1].nodes).toEqual([9_000_000_002, 9_000_000_003])
    // Coordonnées en centièmes de millionième de degré, premier point absolu.
    expect(extract.ways[0].flat[0]).toBeCloseTo(7.01, 7)
    expect(extract.crossings[0].tags.crossing).toBe('zebra')
  })

  it('ne demande que ce qu’elle lit', async () => {
    const cdn = fakeCdn()
    await fetchArchived([[141, 940]], { fetchImpl: cdn.fetchImpl })
    // Une requête pour le répertoire, une pour la tuile — et pas l'archive
    // entière : c'est tout l'intérêt.
    expect(cdn.calls.length).toBe(2)
    const [, tuile] = cdn.calls
    expect(tuile.range[1] - tuile.range[0]).toBeLessThan(archive.length)
  })

  it('demande d’un bloc les tuiles qui se suivent', async () => {
    const cdn = fakeCdn()
    await fetchArchived(
      [
        [140, 940],
        [141, 940],
        [141, 941],
      ],
      { fetchImpl: cdn.fetchImpl },
    )
    // Les tuiles voisines se suivent dans le fichier : une seule plage les
    // couvre toutes les trois, après la lecture du répertoire.
    expect(cdn.calls.length).toBe(2)
  })

  it('s’accommode d’un serveur qui ignore les plages', async () => {
    // Certains proxys rendent le fichier entier avec « HTTP 200 ». C'est
    // correct, seulement plus lourd : il ne faut pas pour autant se tromper de
    // tuile en la découpant.
    const cdn = fakeCdn({ ranges: false })
    const got = await fetchArchived([[141, 941]], { fetchImpl: cdn.fetchImpl })
    expect(got.get('141:941').extract.ways.length).toBe(5)
  })

  it('rend la main sans rien quand l’archive n’existe pas', async () => {
    // L'étranger, pour l'instant : Overpass reprend la main, et rien ne casse.
    const cdn = fakeCdn({ only: 'aucune.lct' })
    const got = await fetchArchived([[300, 800]], { fetchImpl: cdn.fetchImpl })
    expect(got.size).toBe(0)
  })

  it('oublie un répertoire périmé au lieu de lire de travers', async () => {
    // Les archives sont refaites tous les mois et les positions changent. Un
    // répertoire gardé sur l'appareil désignerait alors n'importe quoi : aucune
    // tuile ne se décode, et l'app retomberait sur Overpass sans savoir
    // pourquoi. Elle doit le relire une fois.
    const cdn = fakeCdn()
    await fetchArchived([[140, 940]], { fetchImpl: cdn.fetchImpl })
    resetArchives()

    // La même archive, mais décalée : les positions gardées ne valent plus rien.
    const decalee = Buffer.concat([Buffer.alloc(8), archive])
    const bancal = {
      fetchImpl: async (url, { headers } = {}) => {
        const [, from, to] = headers.Range.match(/bytes=(\d+)-(\d+)/).map(Number)
        const part = decalee.subarray(from, Math.min(to + 1, decalee.length))
        return {
          ok: true,
          status: 206,
          arrayBuffer: async () => part.buffer.slice(part.byteOffset, part.byteOffset + part.byteLength),
        }
      },
    }
    // Rien de lisible aux anciennes positions ; la relecture du répertoire, elle,
    // échoue proprement sur l'en-tête décalé — l'important est qu'on ne rende
    // pas de tuile fausse.
    const got = await fetchArchived([[140, 940]], bancal)
    expect(got.size).toBe(0)
  })

  it('relit un répertoire périmé même quand une autre tuile, elle, n’a pas changé', async () => {
    // La tuile qu'on a déjà comptait comme lue : la nouvelle, introuvable à son
    // ancienne place, partait chez Overpass, qui met de cinq à quarante secondes.
    const avant = fakeCdn()
    const { length } = (await fetchArchived([[140, 940]], { fetchImpl: avant.fetchImpl })).get('140:940')

    // L'archive refaite : tout ce qui suit le répertoire a glissé de huit octets.
    const table = 32 + 20 * archive.readUInt32LE(20)
    const refaite = Buffer.concat([archive.subarray(0, table), Buffer.alloc(8), archive.subarray(table)])
    for (let at = 32; at < table; at += 20) refaite.writeBigUInt64LE(refaite.readBigUInt64LE(at + 8) + 8n, at + 8)
    const { fetchImpl } = fakeCdn({ file: refaite })
    const have = new Map([['140:940', { at: 0, length }]])
    const got = await fetchArchived([[140, 940], [141, 941]], { fetchImpl, have })
    expect(got.get('140:940').same).toBe(true)
    expect(got.get('141:941')?.extract.ways.length).toBeGreaterThan(0)
  })

  it('ne reprend pas une tuile qui n’a pas changé', async () => {
    // Une nouvelle fabrication redate toutes les tuiles ; la plupart des
    // villages sont restés les mêmes. Le répertoire suffit à le savoir.
    const cdn = fakeCdn()
    const premier = (await fetchArchived([[140, 940]], { fetchImpl: cdn.fetchImpl })).get('140:940')
    expect(premier.length).toBeGreaterThan(0)
    cdn.calls.length = 0

    const voulu = (have) => fetchArchived([[140, 940]], { fetchImpl: cdn.fetchImpl, have: new Map([['140:940', have]]) })
    const pareil = (await voulu({ at: 0, length: premier.length })).get('140:940')
    expect(pareil).toEqual({ at: premier.at, same: true })
    // Une copie plus récente que l'archive n'a rien à y gagner non plus.
    expect((await voulu({ at: premier.at + 1 })).get('140:940').same).toBe(true)
    expect(cdn.calls).toHaveLength(0)

    const autre = (await voulu({ at: 0, length: premier.length + 1 })).get('140:940')
    expect(autre.extract.ways.length).toBeGreaterThan(0)
    expect(cdn.calls).toHaveLength(1)
  })

  it('ne redemande pas un répertoire déjà lu', async () => {
    const cdn = fakeCdn()
    await fetchArchived([[140, 940]], { fetchImpl: cdn.fetchImpl })
    await fetchArchived([[141, 941]], { fetchImpl: cdn.fetchImpl })
    const repertoires = cdn.calls.filter((c) => c.range && c.range[0] === 0)
    expect(repertoires.length).toBe(1)
  })
})
