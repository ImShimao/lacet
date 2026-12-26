/**
 * Les photos aériennes de l'IGN, pour « Satellite » : libres et sans clé, partout en
 * France, outre-mer compris. Passé la frontière ou au large, l'image est
 * d'un blanc pur, éblouissant sur une carte sombre : on l'efface, et la carte dessinée
 * dessous prend la suite.
 *
 * La neige des glaciers est parfois aussi blanche que ce vide. Elle s'efface avec lui
 * sans que ça se voie : dessous, les glaciers sont dessinés en clair. Les toits, eux,
 * n'atteignent ce blanc que par points isolés (trois points au bord de 162 images de
 * zones industrielles, de serres et de dunes, le 26 décembre 2026).
 */
export const PHOTO_PROTOCOL = 'photo-ign'

const VOID = 0xffffffff
// La compression salit le vide sur quelques points, au bord de la photo.
const FRINGE = 225

/**
 * Efface le vide qui touche le bord de l'image. Rend `false` si la photo la couvre toute.
 * `far` : une vue du pays, où un point fait trois cents mètres. Il n'y a plus de toits à
 * épargner : tout blanc pur s'efface, jusqu'aux bouts de mer entre deux photos.
 */
export function eraseVoid({ data, width, height }, far = false) {
  const pixels = new Uint32Array(data.buffer)
  const last = width * height - 1
  const edge = []
  for (let x = 0; x < width; x += 1) edge.push(x, last - x)
  for (let y = 1; y < height - 1; y += 1) edge.push(y * width, (y + 1) * width - 1)
  const todo = (far ? [...pixels.keys()] : edge).filter((i) => pixels[i] === VOID)
  if (!far && todo.length < width / 32) return false
  while (todo.length) {
    const i = todo.pop()
    if (!pixels[i] || Math.min(data[4 * i], data[4 * i + 1], data[4 * i + 2]) < FRINGE) continue
    pixels[i] = 0
    if (i % width) todo.push(i - 1)
    if ((i + 1) % width) todo.push(i + 1)
    if (i >= width) todo.push(i - width)
    if (i <= last - width) todo.push(i + width)
  }
  return true
}

let canvas = null

/** Le chargeur de ces photos, enregistré par `maplibregl.addProtocol`. */
export async function loadPhoto({ url }, { signal }) {
  const response = await fetch(url.slice(PHOTO_PROTOCOL.length + 3), { signal })
  // À l'étranger, rien : une image vide, sinon la carte agrandit jusqu'au flou une vue de plus loin.
  if (response.status === 404) return { data: await createImageBitmap(new ImageData(1, 1)) }
  if (!response.ok) throw new Error(`Photo IGN : HTTP ${response.status}`)
  const image = await createImageBitmap(await response.blob())
  canvas ??= Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
  const g = canvas.getContext('2d', { willReadFrequently: true })
  g.drawImage(image, 0, 0)
  const pixels = g.getImageData(0, 0, canvas.width, canvas.height)
  return { data: eraseVoid(pixels, /TILEMATRIX=\d&/.test(url)) ? await createImageBitmap(pixels) : image }
}
