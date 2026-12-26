import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { creditPhotos, eraseVoid, loadPhoto, shownCredits } from './photoTiles'

/** Le blanc qu'un pays met là où il n'a pas de photo : un trou éblouissant au bord du lac Léman. */

const [VOID, FRINGE, ROOF, GRASS, BLACK] = [[255, 255, 255], [232, 236, 230], [252, 252, 250], [80, 96, 60], [1, 0, 0]]

/** Une image d'après un dessin : `.` herbe, `#` vide, `+` lisière du vide, `o` toit clair, `x` vide noir. */
const photo = (...rows) => {
  const inks = { '.': GRASS, '#': VOID, '+': FRINGE, o: ROOF, x: BLACK }
  return { width: rows[0].length, height: rows.length, data: Uint8ClampedArray.from([...rows.join('')].flatMap((c) => [...inks[c], 255])) }
}
const seen = ({ data, width }) =>
  Array.from({ length: data.length / 4 / width }, (_, y) =>
    Array.from({ length: width }, (_, x) => (data[(y * width + x) * 4 + 3] ? '.' : ' ')).join(''))
const erased = (image, white) => {
  eraseVoid(image, white)
  return seen(image)
}

describe('le vide des photos', () => {
  it('s’efface depuis le bord, avec sa lisière, et laisse la photo', () => {
    expect(erased(photo('###+..', '##+...', '#+....', '......'))).toEqual(['    ..', '   ...', '  ....', '......'])
  })

  it('s’efface aussi quand il ne touche aucun coin', () => {
    // À Annemasse, il en restait un trait blanc au milieu de la carte.
    expect(erased(photo('......', '#+....', '#+....', '......'))).toEqual(['......', '  ....', '  ....', '......'])
  })

  it('s’efface aussi quand il est noir : l’Italie finit ainsi, au bord de la Suisse', () => {
    expect(erased(photo('xxx...', 'xx....', '...x..', '......'))).toEqual(['   ...', '  ....', '......', '......'])
  })

  it('le blanc de l’Autriche n’est pas tout à fait pur', () => {
    const almost = { width: 4, height: 1, data: Uint8ClampedArray.from([253, 253, 253, 255, 253, 253, 253, 255, ...GRASS, 255, ...GRASS, 255]) }
    expect(erased({ ...almost, data: almost.data.slice() })).toEqual(['....'])
    expect(erased(almost, 253)).toEqual(['  ..'])
  })

  it('un toit clair loin du vide reste sur la photo', () => {
    expect(erased(photo('##....', '##..oo', '##..oo', '##....'))).toEqual(['  ....', '  ....', '  ....', '  ....'])
  })

  it('une photo entière ne change pas : ni un toit clair au bord, ni un point éblouissant', () => {
    const field = '.'.repeat(60)
    for (const image of [photo(`oooo${field}`, `oooo${field}`), photo(`#+..${field}`, `....${field}`)]) {
      expect(erased(image)).toEqual(Array(2).fill('.'.repeat(64)))
    }
  })
})

describe('le chargeur des photos', () => {
  const SIZE = 256
  // Une image de deux encres, la moitié gauche et la moitié droite.
  const split = (left, right = left) => {
    const data = new Uint8ClampedArray(SIZE * SIZE * 4)
    for (let i = 0; i < SIZE * SIZE; i += 1) data.set([...(i % SIZE < SIZE / 2 ? left : right), 255], 4 * i)
    return { width: SIZE, height: SIZE, data }
  }
  const [FRENCH, GERMAN, SWISS] = [[10, 20, 30], [40, 50, 60], [70, 80, 90]]
  const ink = ({ data }, x) => [...data.slice(4 * x, 4 * x + 3)]

  let answers
  let asked
  let drawn
  let clock = 0
  beforeEach(() => {
    // L'heure avance d'un essai à l'autre : le repos d'un service en panne n'y passe pas.
    clock += 1e6
    vi.useFakeTimers({ now: clock })
    answers = {}
    asked = []
    shownCredits.clear()
    vi.stubGlobal('fetch', async (url, { signal }) => {
      asked.push(url)
      const answer = Object.entries(answers).find(([host]) => new URL(url).host.includes(host))?.[1] ?? 404
      if (answer === 'jamais') return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('interrompu'))))
      return typeof answer === 'number' ? { status: answer, ok: false } : { status: 200, ok: true, blob: async () => answer }
    })
    vi.stubGlobal('ImageData', class { constructor(width, height) { Object.assign(this, { width, height, data: new Uint8ClampedArray(4 * width * height) }) } })
    vi.stubGlobal('createImageBitmap', async (image) => image)
    // Un dessin, réduit à ce que le chargeur en lit : la dernière image posée.
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({
          clearRect() {},
          drawImage: (image, ...where) => { drawn = { image, where } },
          getImageData: () => ({ width: SIZE, height: SIZE, data: drawn.image.data.slice() }),
        }),
      }),
    })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const tile = (lon, lat, z = 16) => {
    const n = 2 ** z
    const y = (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2
    return `photo://${z}/${Math.floor(((lon + 180) / 360) * n)}/${Math.floor(y * n)}`
  }
  const load = (url, signal = new AbortController().signal) => loadPhoto({ url }, { signal })
  const hosts = () => asked.map((url) => new URL(url).host)
  const KEHL = tile(7.8, 48.57)
  const BASEL = tile(7.59, 47.56)

  it('en France, une seule demande, et la photo telle quelle', async () => {
    answers = { 'geopf.fr': split(FRENCH) }
    expect((await load(tile(7.75, 48.58))).data).toBe(answers['geopf.fr'])
    expect(hosts()).toEqual(['data.geopf.fr'])
    expect([...shownCredits]).toEqual(['IGN'])
  })

  it('à la frontière, la photo du voisin bouche le vide de la première', async () => {
    answers = { 'geopf.fr': split(FRENCH, VOID), 'lgl-bw.de': split(VOID, GERMAN) }
    const { data } = await load(KEHL)
    expect([ink(data, 0), ink(data, SIZE - 1)]).toEqual([FRENCH, GERMAN])
    expect([...shownCredits]).toEqual(['IGN', 'LGL-BW'])
  })

  it('un vide que personne ne remplit reste transparent : la carte dessinée s’y voit', async () => {
    answers = { 'geopf.fr': split(FRENCH, VOID) }
    const { data } = await load(tile(-1.6, 49.7))
    expect(data.data[4 * (SIZE - 1) + 3]).toBe(0)
  })

  it('sans aucune photo, rend une image vide : une erreur ferait agrandir une vue de plus loin', async () => {
    expect((await load(tile(1.52, 42.51))).data).toMatchObject({ width: 1, height: 1 })
    expect(shownCredits.size).toBe(0)
  })

  it('un service qui n’a que du vide n’est pas cité', async () => {
    answers = { 'geopf.fr': split(VOID), 'lgl-bw.de': split(GERMAN) }
    await load(KEHL)
    expect([...shownCredits]).toEqual(['LGL-BW'])
  })

  it('le « i » de la carte ne cite que les services dont elle a montré une photo', async () => {
    // Les vingt-trois d'un coup faisaient dix lignes, en partie sous les boutons de la carte.
    const source = { attribution: 'tous' }
    const map = { getSource: () => source, fire: vi.fn() }
    creditPhotos(map)
    expect(source.attribution).toBe('tous')
    answers = { 'geopf.fr': split(FRENCH, VOID), 'lgl-bw.de': split(VOID, GERMAN) }
    await load(KEHL)
    creditPhotos(map)
    creditPhotos(map)
    expect(source.attribution).toBe('© IGN · LGL-BW')
    // MapLibre ne relit ce texte qu'à cet événement.
    expect(map.fire.mock.calls).toEqual([['sourcedata', expect.objectContaining({ sourceDataType: 'metadata' })]])
    // Les autres fonds n'ont pas ces photos.
    expect(() => creditPhotos({ getSource: () => undefined })).not.toThrow()
  })

  it('un service en panne laisse la place au suivant, et reste demandé : une coupure de réseau passe vite', async () => {
    answers = { 'geopf.fr': 503, 'geo.admin.ch': split(SWISS) }
    expect((await load(BASEL)).data).toBe(answers['geo.admin.ch'])
    answers = { 'geopf.fr': split(FRENCH) }
    expect((await load(BASEL)).data).toBe(answers['geopf.fr'])
  })

  it('une panne reste une panne tant qu’il n’y a rien à montrer : une image vide resterait à l’écran', async () => {
    answers = { 'geopf.fr': 503 }
    await expect(load(tile(2.35, 48.86))).rejects.toThrow('503')
  })

  it('un service muet ne retient la carte qu’une fois par minute', async () => {
    answers = { 'geopf.fr': 'jamais', 'geo.admin.ch': split(SWISS) }
    const answer = load(BASEL)
    // Le Portugal calcule ses images une à une : la dernière d'une vue met une douzaine de secondes.
    await vi.advanceTimersByTimeAsync(15e3)
    expect(hosts()).toEqual(['data.geopf.fr'])
    await vi.advanceTimersByTimeAsync(6e3)
    expect((await answer).data).toBe(answers['geo.admin.ch'])
    asked = []
    expect((await load(BASEL)).data).toBe(answers['geo.admin.ch'])
    expect(hosts()).not.toContain('data.geopf.fr')
    await expect(load(tile(2.35, 48.86))).rejects.toThrow('IGN')
    vi.advanceTimersByTime(61e3)
    answers = { 'geopf.fr': split(FRENCH) }
    expect((await load(BASEL)).data).toBe(answers['geopf.fr'])
  })

  it('une image que la carte n’attend plus n’est pas une panne', async () => {
    answers = { 'geopf.fr': 'jamais' }
    const map = new AbortController()
    const answer = load(tile(2.35, 48.86), map.signal)
    map.abort()
    await expect(answer).rejects.toThrow()
    answers = { 'geopf.fr': split(FRENCH) }
    expect((await load(tile(2.35, 48.86))).data).toBe(answers['geopf.fr'])
  })

  it('l’Italie s’arrête au zoom 18 : de plus près, le quart de sa dernière image', async () => {
    answers = { 'agea.gov.it': split(FRENCH) }
    const { data } = await load('photo://19/280347/194886')
    expect(asked.find((url) => url.includes('agea'))).toMatch(/\/tile\/18\/97443\/140173$/)
    expect(drawn.where).toEqual([128, 0, 128, 128, 0, 0, SIZE, SIZE])
    expect(data === answers['agea.gov.it']).toBe(false)
  })
})
