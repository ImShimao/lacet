import { afterEach, describe, expect, it, vi } from 'vitest'
import { eraseVoid, loadPhoto } from './photoTiles'

/** Le blanc que l'IGN met là où il n'a pas de photo : un trou éblouissant au bord du lac Léman. */

const [VOID, FRINGE, ROOF, GRASS] = [[255, 255, 255], [232, 236, 230], [252, 252, 250], [80, 96, 60]]

/** Une image d'après un dessin : `.` herbe, `#` vide, `+` lisière du vide, `o` toit clair. */
const photo = (...rows) => {
  const inks = { '.': GRASS, '#': VOID, '+': FRINGE, o: ROOF }
  return { width: rows[0].length, height: rows.length, data: Uint8ClampedArray.from([...rows.join('')].flatMap((c) => [...inks[c], 255])) }
}
const seen = ({ data, width }) =>
  Array.from({ length: data.length / 4 / width }, (_, y) =>
    Array.from({ length: width }, (_, x) => (data[(y * width + x) * 4 + 3] ? '.' : ' ')).join(''))

describe('le vide des photos', () => {
  it('s’efface depuis le bord, avec sa lisière, et laisse la photo', () => {
    const image = photo('###+..', '##+...', '#+....', '......')
    expect(eraseVoid(image)).toBe(true)
    expect(seen(image)).toEqual(['    ..', '   ...', '  ....', '......'])
  })

  it('s’efface aussi quand il ne touche aucun coin', () => {
    // À Annemasse, il en restait un trait blanc au milieu de la carte.
    const image = photo('......', '#+....', '#+....', '......')
    expect(eraseVoid(image)).toBe(true)
    expect(seen(image)).toEqual(['......', '  ....', '  ....', '......'])
  })

  it('s’efface partout quand on voit le pays entier : un bout de mer entre deux photos y fait une tache', () => {
    const image = photo('......', '..##..', '......')
    expect(eraseVoid(image, true)).toBe(true)
    expect(seen(image)).toEqual(['......', '..  ..', '......'])
  })

  it('un toit clair loin du vide reste sur la photo', () => {
    const image = photo('##....', '##..oo', '##..oo', '##....')
    eraseVoid(image)
    expect(seen(image)).toEqual(['  ....', '  ....', '  ....', '  ....'])
  })

  it('une photo entière ne change pas : ni un toit clair au bord, ni un point éblouissant', () => {
    const field = '.'.repeat(60)
    for (const image of [photo(`oooo${field}`, `oooo${field}`), photo(`#+..${field}`, `....${field}`)]) {
      expect(eraseVoid(image)).toBe(false)
      expect(seen(image)).toEqual(Array(2).fill('.'.repeat(64)))
    }
  })
})

describe('le chargeur des photos', () => {
  afterEach(() => vi.unstubAllGlobals())
  const answer = (status) => {
    vi.stubGlobal('fetch', async () => ({ status, ok: status < 400 }))
    vi.stubGlobal('ImageData', class { constructor(width, height) { Object.assign(this, { width, height }) } })
    vi.stubGlobal('createImageBitmap', async (image) => image)
    return loadPhoto({ url: 'photo-ign://https://data.geopf.fr/wmts' }, {})
  }

  it('rend une image vide à l’étranger : une erreur y ferait agrandir une vue de plus loin', async () => {
    expect((await answer(404)).data).toMatchObject({ width: 1, height: 1 })
  })

  it('laisse une panne être une panne', async () => {
    await expect(answer(503)).rejects.toThrow('503')
  })
})
