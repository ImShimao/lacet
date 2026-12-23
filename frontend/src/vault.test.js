import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Le grand rangement : un fichier par sortie et par favori, une liste légère.
 *
 * Une sortie perdue ne se refait pas. Ces essais coupent donc l'app à chaque
 * étape du passage de l'ancien rangement au nouveau, abîment la liste, refusent
 * les écritures — et comptent les sorties après.
 */

const disque = (files = new Map()) => ({
  files,
  full: false,
  left: Infinity,
  async list() {
    return [...files.keys()]
  },
  async read(name) {
    return files.get(name) ?? null
  },
  async write(name, text) {
    if (this.full || (this.left -= 1) < 0) throw new Error('plus de place')
    files.set(name, text)
  },
  async remove(name) {
    files.delete(name)
  },
})

const trace = Array.from({ length: 200 }, (_, i) => [7.2 + 0.01 * Math.sin(i / 32), 47.9 + 0.01 * Math.cos(i / 32)])
const sortie = (i) => ({
  id: `h${i}`, name: `Sortie ${i}`, ranAt: new Date(Date.UTC(2026, 9, 1) - i * 864e5).toISOString(), sport: 'run',
  actual_distance_m: 10_000 + i, actual_duration_s: 3600, track: trace, track_t: trace.map((_, k) => k * 18), spoken: [{ text: 'Tourne' }],
  geometry: trace, instructions: [{ text: 'Départ' }],
})
const favori = (i) => ({ id: `r${i}`, name: `Boucle ${i}`, distance_m: 10_000 + i, grade: 'A', geometry: trace, instructions: [{ text: 'Départ' }], segments: [{ length_m: 5 }] })

let storage, vault
/** Relance l'app : la mémoire est vidée, le téléphone garde son stockage. */
const lancer = async (disk) => {
  vi.resetModules()
  storage = await import('./storage')
  vault = await import('./vault')
  return storage.openStore(disk)
}
const entieres = (kind) => Promise.all(storage.load()[kind].map(vault.whole))
const net = ({ file, bytes, ...rest }) => rest

describe('le grand rangement', () => {
  beforeEach(() => {
    const data = new Map()
    vi.stubGlobal('localStorage', { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k), data })
  })
  const ancien = (n = 30, f = 3) => ({ history: Array.from({ length: n }, (_, i) => sortie(i)), favorites: Array.from({ length: f }, (_, i) => favori(i)), params: { distance_km: 8 } })
  const poser = (data) => localStorage.setItem('lacet.v1', JSON.stringify(data))

  it('reprend l’ancien rangement, sortie par sortie, et en garde une copie', async () => {
    const avant = ancien()
    poser(avant)
    const d = disque()
    expect(await lancer(d)).toBe(true)
    expect(await entieres('history').then((l) => l.map(net))).toEqual(avant.history)
    expect(await entieres('favorites').then((l) => l.map(net))).toEqual(avant.favorites)
    expect(storage.load().params).toEqual({ distance_km: 8 })
    // Le petit stockage ne porte plus les listes ; l'ancien texte reste sur le disque.
    expect(JSON.parse(localStorage.getItem('lacet.v1')).history).toEqual([])
    expect(JSON.parse(d.files.get('avant.json'))).toEqual(avant)
    // Et rien ne bouge au lancement d'après.
    await lancer(d)
    expect(await entieres('history').then((l) => l.map(net))).toEqual(avant.history)
  })

  it('coupée n’importe où pendant le passage, ne perd ni ne double rien', async () => {
    for (let left = 0; left < 12; left += 1) {
      localStorage.data.clear()
      poser(ancien(6, 2))
      const d = disque()
      d.left = left
      // Neuf écritures passent les sorties, les favoris et la copie ; à la dixième, la liste.
      expect(await lancer(d)).toBe(left >= 9)
      expect(storage.load().history).toHaveLength(6)
      d.left = Infinity
      expect(await lancer(d)).toBe(true)
      expect(storage.load().history.map((r) => r.ranAt)).toEqual(ancien(6).history.map((r) => r.ranAt))
      expect(storage.load().favorites).toHaveLength(2)
    }
  })

  it('n’a plus de limite', async () => {
    const d = disque()
    await lancer(d)
    storage.save({ history: Array.from({ length: 1500 }, (_, i) => ({ ...sortie(i), geometry: null })), favorites: Array.from({ length: 80 }, (_, i) => favori(i)) })
    await vault.settled()
    await lancer(d)
    expect(storage.load().history).toHaveLength(1500)
    expect(storage.load().favorites).toHaveLength(80)
    expect((await vault.whole(storage.load().history[1499])).track).toHaveLength(200)
    // La liste s'ouvre vite : moins de deux kilo-octets par sortie.
    expect(d.files.get('liste.json').length / 1580).toBeLessThan(2000)
  })

  it('garde un dessin léger, assez juste pour reconnaître le chemin', async () => {
    await lancer(disque())
    storage.save({ history: [sortie(1)] })
    const [legere] = storage.load().history
    expect(legere.track).toBeUndefined()
    expect(legere.geometry.length).toBeLessThan(60)
    const { alreadyRun } = await import('./knownRoutes')
    expect(alreadyRun({ geometry: trace, distance_m: 10_000 }, [legere])?.share).toBeGreaterThan(0.95)
  })

  it('renomme et annote sans perdre la trace', async () => {
    const d = disque()
    await lancer(d)
    storage.save({ history: [sortie(1), sortie(2)] })
    const [a, b] = storage.load().history
    storage.save({ history: [{ ...a, name: 'Le tour du lac', note: 'Vent' }, b] })
    await vault.settled()
    await lancer(d)
    const relue = await vault.whole(storage.load().history[0])
    expect(relue).toMatchObject({ name: 'Le tour du lac', note: 'Vent', spoken: [{ text: 'Tourne' }] })
    expect(relue.track).toEqual(trace)
    expect(relue.light).toBeUndefined()
  })

  it('retire le fichier d’une sortie supprimée', async () => {
    const d = disque()
    await lancer(d)
    storage.save({ history: [sortie(1), sortie(2)] })
    storage.save({ history: storage.load().history.slice(1) })
    await vault.settled()
    await lancer(d)
    expect(storage.load().history.map((r) => r.id)).toEqual(['h2'])
    expect([...d.files.keys()].filter((n) => n.startsWith('run-'))).toHaveLength(1)
  })

  it('refait la liste depuis les fichiers quand elle est abîmée', async () => {
    const d = disque()
    await lancer(d)
    storage.save({ history: [sortie(1), sortie(2), sortie(3)], favorites: [favori(1)] })
    await vault.settled()
    // Une liste coupée au milieu : son double prend le relais. Les deux : les fichiers.
    d.files.set('liste.json', '{"history":[{"id"')
    await lancer(d)
    expect(storage.load().history.map((r) => r.id)).toEqual(['h1', 'h2', 'h3'])
    d.files.set('liste.json', '{')
    d.files.set('liste-2.json', '')
    await lancer(d)
    expect(storage.load().history.map((r) => r.id)).toEqual(['h1', 'h2', 'h3'])
    expect(storage.load().favorites.map((r) => r.id)).toEqual(['r1'])
  })

  it('retrouve la sortie finie juste avant que l’app soit coupée', async () => {
    const d = disque()
    await lancer(d)
    d.write = () => new Promise(() => {}) // coupée avant la moindre écriture
    storage.save({ history: [sortie(7)] })
    await lancer(disque(d.files))
    expect((await entieres('history')).map((r) => [r.id, r.track.length])).toEqual([['h7', 200]])
  })

  it('téléphone plein : le dit, garde la sortie en mémoire, et l’écrit dès que possible', async () => {
    const d = disque()
    await lancer(d)
    d.full = true
    storage.save({ history: [sortie(1)] })
    await vault.settled()
    expect(storage.usage().refusedAt).toBeTruthy()
    expect((await vault.whole(storage.load().history[0])).track).toHaveLength(200)
    d.full = false
    storage.save({ history: [sortie(2), ...storage.load().history] })
    await vault.settled()
    expect(storage.usage().refusedAt).toBeNull()
    await lancer(d)
    expect((await entieres('history')).map((r) => r.track.length)).toEqual([200, 200])
  })

  it('téléphone plein puis app fermée : la trace de la dernière sortie revient quand même', async () => {
    // La liste, toute petite, passe encore ; le fichier de la sortie, non. Au
    // lancement suivant, la liste connaissait la sortie, et la trace mise de côté
    // dans le petit stockage était jetée comme déjà rangée.
    const d = disque()
    await lancer(d)
    const { write } = d
    d.write = async (name, text) => {
      if (name.startsWith('run-')) throw new Error('plus de place')
      return write.call(d, name, text)
    }
    storage.save({ history: [sortie(1)] })
    await vault.settled()
    d.write = write
    await lancer(d)
    await vault.settled()
    expect(storage.load().history).toHaveLength(1)
    expect((await vault.whole(storage.load().history[0])).track).toHaveLength(200)
  })

  it('un double laissé par une coupure s’efface, au lieu de dormir là pour toujours', async () => {
    const d = disque()
    await lancer(d)
    storage.save({ history: [sortie(1)] })
    await vault.settled()
    d.files.set('run-double.json', JSON.stringify(sortie(1)))
    await lancer(d)
    await vault.settled()
    expect([...d.files.keys()].filter((n) => n.startsWith('run-'))).toHaveLength(1)
    expect((await vault.whole(storage.load().history[0])).track).toHaveLength(200)
  })

  it('la sauvegarde emporte tout, et se remet sans rien écraser', async () => {
    await lancer(disque())
    storage.save({ history: [sortie(1), sortie(2)], favorites: [favori(1)] })
    const texte = await storage.exportAll()
    expect(JSON.parse(texte).data.history.map(net)).toEqual([sortie(1), sortie(2)])
    await lancer(disque())
    storage.save({ history: [{ ...sortie(2), name: 'Renommée' }, sortie(5)] })
    expect(storage.importAll(texte)).toMatchObject({ favorites: 1, history: 3 })
    const noms = (await entieres('history')).map((r) => [r.name, r.track.length])
    expect(noms).toEqual([['Sortie 1', 200], ['Renommée', 200], ['Sortie 5', 200]])
  })

  it('un fichier illisible n’est jamais remplacé par son résumé', async () => {
    const d = disque()
    await lancer(d)
    storage.save({ history: [sortie(1)] })
    await vault.settled()
    const [nom] = [...d.files.keys()].filter((n) => n.startsWith('run-'))
    const entier = d.files.get(nom)
    d.read = async () => {
      throw new Error('disque')
    }
    storage.save({ history: storage.load().history.map((r) => ({ ...r, name: 'Autre nom' })) })
    await vault.settled()
    expect(d.files.get(nom)).toBe(entier)
  })

  it('ne garder que les chiffres enlève la trace, pas la sortie', async () => {
    const d = disque()
    await lancer(d)
    storage.save({ history: [sortie(1), sortie(2)] })
    await vault.settled()
    const avant = storage.usage().history.bytes
    storage.save({ history: storage.load().history.map((r, i) => (i ? r : storage.brief(r))) })
    await vault.settled()
    await lancer(d)
    const [a, b] = await entieres('history')
    expect(a.track).toBeUndefined()
    expect(a.actual_distance_m).toBe(10_001)
    expect(b.track).toHaveLength(200)
    expect(storage.usage().history.bytes).toBeLessThan(avant * 0.6)
  })

  it('dit que les sorties sont à l’abri quand le rangement ne s’ouvre pas', async () => {
    poser(ancien(2, 0))
    const d = disque()
    await lancer(d)
    expect(storage.locked()).toBe(false)
    await lancer({ ...d, list: async () => { throw new Error('disque') } })
    expect(storage.locked()).toBe(true)
    // La sortie courue ce jour-là rejoint les autres au lancement suivant.
    storage.save({ history: [sortie(-1)] })
    await lancer(d)
    expect(storage.load().history).toHaveLength(3)
    expect(storage.locked()).toBe(false)
  })

  it('tout effacer ne laisse rien, copie comprise', async () => {
    poser(ancien(3, 1))
    const d = disque()
    await lancer(d)
    storage.wipe()
    await vault.settled()
    expect([...d.files.keys()]).toEqual([])
    await lancer(d)
    expect(storage.load().history).toEqual([])
  })
})
