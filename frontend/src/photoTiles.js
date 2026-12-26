/**
 * Les photos aériennes de « Satellite » : celles que chaque pays publie, une image par case
 * de la carte (`photoServices.js` dit à qui la demander). Passé la frontière ou au large, un
 * service rend du vide, blanc et éblouissant sur une carte sombre : on l'efface, la photo du
 * voisin bouche le trou, et sans elle la carte dessinée dessous prend la suite.
 *
 * La neige des glaciers est parfois aussi blanche que ce vide. Elle s'efface avec lui
 * sans que ça se voie : dessous, les glaciers sont dessinés en clair. Les toits, eux,
 * n'atteignent ce blanc pur que par points isolés (un point au plus au bord de 206 images de
 * villes, d'usines et de serres des treize pays, le 26 décembre 2026).
 */
import { photoUrl, servicesAt } from './photoServices'

export const PHOTO_PROTOCOL = 'photo'

const SIZE = 256
// La compression salit le vide sur quelques points, au bord de la photo.
const FRINGE = 225
// Un service muet retient seize images à la fois, tout ce que la carte charge ensemble : on le
// laisse alors une minute. Le Portugal, qui calcule les siennes, met jusqu'à douze secondes.
const WAIT_MS = 20000
const REST_MS = 60000

/** Efface le vide qui touche le bord de l'image : blanc, ou noir au bout des photos italiennes. */
export function eraseVoid({ data, width, height }, white = 255) {
  const pixels = new Uint32Array(data.buffer)
  const last = width * height - 1
  const lightness = (i) => Math.min(data[4 * i], data[4 * i + 1], data[4 * i + 2])
  const isBlack = (i) => pixels[i] && Math.max(data[4 * i], data[4 * i + 1], data[4 * i + 2]) <= 2
  const edge = []
  for (let x = 0; x < width; x += 1) edge.push(x, last - x)
  for (let y = 1; y < height - 1; y += 1) edge.push(y * width, (y + 1) * width - 1)
  const todo = edge.filter((i) => lightness(i) >= white || isBlack(i))
  if (todo.length < width / 32) return
  while (todo.length) {
    const i = todo.pop()
    if (!pixels[i] || (lightness(i) < FRINGE && !isBlack(i))) continue
    pixels[i] = 0
    if (i % width) todo.push(i - 1)
    if ((i + 1) % width) todo.push(i + 1)
    if (i >= width) todo.push(i - width)
    if (i <= last - width) todo.push(i + width)
  }
}

/** Les services dont on montre une photo : ceux que citent le « i » de la carte et l'image d'une sortie partagée. */
export const shownCredits = new Set()

/**
 * Le « i » de la carte, réduit aux services dont une photo s'est montrée : les vingt-trois faisaient
 * dix lignes, en partie sous les boutons. La liste entière est dans « Sources ».
 */
export function creditPhotos(map) {
  const photos = map.getSource('photos')
  const shown = `© ${[...shownCredits].join(' · ')}`
  if (!photos || !shownCredits.size || photos.attribution === shown) return
  photos.attribution = shown
  // MapLibre ne relit les crédits qu'à l'arrivée d'une source : on la lui annonce.
  map.fire('sourcedata', { dataType: 'source', sourceDataType: 'metadata', sourceId: 'photos' })
}

const resting = new Map()

/** L'image d'un service, `null` s'il n'en a pas ici. */
async function ask(service, z, x, y, signal) {
  if (resting.get(service) > Date.now()) throw new Error(`Photo : ${service.credit} ne répond pas`)
  const stop = new AbortController()
  const abort = () => stop.abort()
  signal.addEventListener('abort', abort)
  const late = setTimeout(() => {
    resting.set(service, Date.now() + REST_MS)
    abort()
  }, WAIT_MS)
  try {
    const response = await fetch(photoUrl(service, z, x, y), { signal: stop.signal })
    if (response.status === 404) return null
    if (!response.ok) throw new Error(`Photo : HTTP ${response.status}`)
    return await createImageBitmap(await response.blob())
  } finally {
    clearTimeout(late)
    signal.removeEventListener('abort', abort)
  }
}

let canvas = null

/** Le chargeur de ces photos, enregistré par `maplibregl.addProtocol`. */
export async function loadPhoto({ url }, { signal }) {
  const [z, x, y] = url.slice(PHOTO_PROTOCOL.length + 3).split('/').map(Number)
  const lon = ((x + 0.5) / 2 ** z) * 360 - 180
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (y + 0.5) / 2 ** (z - 1)))) * 180) / Math.PI
  let photo = null
  let points = null
  let failure = null
  for (const service of servicesAt(lon, lat)) {
    // Plus près que sa dernière image : le quart de celle-ci.
    const up = z > (service.maxzoom ?? z) ? 1 : 0
    let image = null
    try {
      image = await ask(service, z - up, x >> up, y >> up, signal)
    } catch (error) {
      if (signal.aborted) throw error
      failure = error
    }
    if (!image) continue
    canvas ??= Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE })
    const g = canvas.getContext('2d', { willReadFrequently: true })
    const side = image.width >> up
    g.clearRect(0, 0, SIZE, SIZE)
    g.drawImage(image, (x & up) * side, (y & up) * side, side, side, 0, 0, SIZE, SIZE)
    const layer = g.getImageData(0, 0, SIZE, SIZE)
    eraseVoid(layer, service.white)
    const seen = new Uint32Array(layer.data.buffer)
    if (!seen.some(Boolean)) continue
    shownCredits.add(service.credit)
    if (photo) {
      for (let i = 0; i < points.length; i += 1) points[i] ||= seen[i]
    } else {
      if (!up && !seen.includes(0)) return { data: image }
      photo = layer
      points = seen
    }
    if (!points.includes(0)) break
  }
  if (!photo && failure) throw failure
  // Aucune photo ici : une image vide, sinon la carte agrandit jusqu'au flou une vue de plus loin.
  return { data: await createImageBitmap(photo ?? new ImageData(1, 1)) }
}
