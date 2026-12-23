// Soleil, vent et altitude — portage de `solar.py`, `wind.py` et `elevation.py`.
//
// Les calculs sont fidèles aux modules Python. Les appels réseau, eux, partent
// désormais du téléphone, avec les mêmes précautions — le vent seul passe par
// le relais de Lacet, vers MET Norway (échec silencieux pour le vent, repli IGN → tuiles gardées → tuiles AWS pour
// l'altitude), et le cache vit dans IndexedDB.

import { resample } from './geo'
import { RELAY_URL } from './relay'
import { serviceUrl } from './services'
import { store } from './store'
import { degrees, pyFixed, pyfloordiv, pyHypot, pymod, pyRound, pyRoundInt, radians } from './py'

// === Soleil ===================================================================

const ZENITH_DEG = 90.833

function dayOfYearUtc(date) {
  const start = Date.UTC(date.getUTCFullYear(), 0, 1)
  return Math.floor((date.getTime() - start) / 86_400_000) + 1
}

/** Fait-il nuit à cet endroit, à cet instant ? — `is_night`. */
export function isNight(lat, lon, when = new Date()) {
  const day = dayOfYearUtc(when)
  const hour = when.getUTCHours()
  const gamma = ((2 * Math.PI) / 365) * (day - 1 + (hour - 12) / 24)

  const eqtime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma))
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma)

  const latRad = radians(lat)
  const cosHa =
    Math.cos(radians(ZENITH_DEG)) / (Math.cos(latRad) * Math.cos(decl)) - Math.tan(latRad) * Math.tan(decl)

  if (cosHa > 1 || cosHa < -1) return !(hour >= 6 && hour < 20)

  const ha = degrees(Math.acos(cosHa))
  const sunrise = 720 - 4 * (lon + ha) - eqtime
  const sunset = 720 - 4 * (lon - ha) - eqtime
  const nowMinutes = hour * 60 + when.getUTCMinutes()
  return !(sunrise <= nowMinutes && nowMinutes <= sunset)
}

// === Vent =====================================================================

// Le vent passe par le relais de Lacet, qui le demande à MET Norway : l'offre
// gratuite d'Open-Meteo, appelée avant, est interdite à une app commerciale.
// Le moteur Python de référence garde Open-Meteo : il ne sort pas du dépôt.
const WIND_URL = `${RELAY_URL}/wind`
const MIN_SPEED_KMH = 12
const FULL_SPEED_KMH = 35
const WIND_TTL_MS = 3_600_000
const WIND_CELL_DEG = 0.1

export class Wind {
  /** `bearing` : direction vers laquelle le vent **souffle**. */
  constructor(bearing, speedKmh) {
    this.bearing = bearing
    this.speedKmh = speedKmh
  }

  get matters() {
    return this.speedKmh >= MIN_SPEED_KMH
  }

  get strength() {
    if (!this.matters) return 0
    return Math.min(1, (this.speedKmh - MIN_SPEED_KMH) / (FULL_SPEED_KMH - MIN_SPEED_KMH))
  }
}

const windCache = new Map()

export async function currentWind(lat, lon, fetchImpl = fetch) {
  const cell = `${pyRoundInt(lat / WIND_CELL_DEG)},${pyRoundInt(lon / WIND_CELL_DEG)}`
  const hit = windCache.get(cell)
  // Une panne ne s'oublie pas en une heure : l'app ouverte dans un tunnel n'avait
  // plus de météo de toute la sortie.
  if (hit && Date.now() - hit.at < (hit.wind ? WIND_TTL_MS : REST_MS)) return hit.wind

  let wind = null
  try {
    // Au centième de degré : le relais n'en garde pas plus, et c'est sa clé de cache.
    const params = new URLSearchParams({ lat: pyFixed(lat, 2), lon: pyFixed(lon, 2) })
    const response = await withTimeout(fetchImpl(`${serviceUrl('vent', WIND_URL)}?${params}`), 3000)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const current = await response.json()
    const speed = Number(current.speed_kmh)
    const from = Number(current.from_deg)
    if (Number.isFinite(speed) && Number.isFinite(from)) {
      wind = new Wind(pymod(from + 180, 360), speed)
      // Propre à l'app : la tenue conseillée, hors du classement et de la parité.
      const temp = Number(current.temp_c)
      const rain = Number(current.rain_mm)
      if (Number.isFinite(temp)) wind.weather = { temp_c: temp, rain_mm: Number.isFinite(rain) ? rain : 0 }
      // Les heures qui viennent, pour l'idée du jour ; l'ancien relais ne les donne pas.
      if (Array.isArray(current.hours)) wind.hours = current.hours
    }
  } catch {
    wind = null // la météo est un bonus, jamais un socle
  }

  windCache.set(cell, { at: Date.now(), wind })
  if (windCache.size > 400) windCache.clear()
  return wind
}

/** Part du dernier tiers courue vent dans le dos — `tailwind_finish`. */
export function tailwindFinish(geometry, wind) {
  if (wind === null || !wind.matters || geometry.length < 8) return 0.5

  const start = Math.trunc((geometry.length * 2) / 3)
  let aligned = 0
  let total = 0
  for (let i = start; i < geometry.length - 1; i += 1) {
    const a = geometry[i]
    const b = geometry[i + 1]
    const dx = (b[0] - a[0]) * Math.cos(radians(a[1]))
    const dy = b[1] - a[1]
    const length = pyHypot(dx, dy)
    if (length === 0) continue
    const heading = pymod(degrees(Math.atan2(dx, dy)), 360)
    const delta = Math.abs(pymod(heading - wind.bearing + 180, 360) - 180)
    aligned += length * (1 - delta / 180)
    total += length
  }
  return total ? aligned / total : 0.5
}

// === Altitude =================================================================

/**
 * Le relief de l'IGN, demandé **en image** : une grille d'altitudes, pas une
 * liste de points.
 *
 * Point par point, le service met les requêtes en file : deux à onze secondes
 * par recherche, l'essentiel de l'attente. La même donnée passe par le service
 * de cartes en 0,4 s. Mesuré le 23 décembre 2026 sur 42 boucles, de Strasbourg
 * à Annecy, contre l'altitude point par point : au pas de 25 m, D+ à +0,1 % au
 * total et 3,5 % d'écart moyen ; au pas de 50 m, 9,8 %. D'où 25 m.
 *
 * Les carrés suivent la grille des rues (0,05°) et restent sur l'appareil :
 * 121 Ko chacun, une fois. Chacun porte ses quatre bords, si bien qu'un point se
 * lit toujours dans un seul carré.
 */
const IGN_URL = 'https://data.geopf.fr/wms-r/wms'
const SQUARE_DEG = 0.05
const SQUARE_COLS = 150
const SQUARE_ROWS = 200
const SQUARE_W = SQUARE_COLS + 1
const SQUARE_H = SQUARE_ROWS + 1
// Une image couvre au plus quatre carrés sur quatre : 1,9 Mo.
const IMAGE_SQUARES = 4
// Au-delà, le relief d'une zone se lit sur une image réduite : quelques
// dizaines de kilo-octets au lieu de deux mégaoctets et plus.
const ZONE_SQUARES = 16
// Ce qu'on attend d'un service muet avant de passer au suivant : 20 s avant,
// deux fois. Le délai ne vise que le silence ; une réponse commencée a le temps
// d'arriver sur un réseau lent.
const SILENCE_MS = 3000
const BODY_MS = 20_000
// Puis on le laisse tranquille : sans cela, chaque étape attendait à nouveau.
const REST_MS = 60_000
/**
 * Compter le dénivelé : tous les combien, lissé comment, à partir de quand.
 *
 * Le calcul d'avant — un point tous les 100 m, une moyenne sur trois points,
 * un seuil de deux mètres — rabotait les côtes. Une moyenne sur trois points
 * espacés de cent mètres, c'est un lissage sur trois cents : une bosse de
 * quinze mètres sur deux cents y fond de moitié. On annonçait 150 m, on en
 * montait 200.
 *
 * Mesuré le 4 octobre 2026 sur 54 boucles proposées par l'app autour de
 * Guebwiller, Soultz, Buhl, Cernay et Bollwiller — de la plaine aux Vosges —,
 * contre leur altitude IGN relevée tous les cinq mètres (lissée sur une
 * quinzaine de mètres, seuil d'un mètre : ce que mesure un altimètre) :
 *
 *                                total     écart moyen   pire boucle
 *   avant (100 m, 3 pts, 2 m)    −10 %        15 %          −48 %
 *   après (50 m, 60 m, 1 m)       −1 %       1,7 %          10 %
 *
 * L'écart venait presque tout entier du lissage : sans lui, cent mètres de pas
 * suffisaient déjà (2,5 %). Cinquante mètres gardent les bosses courtes, et un
 * noyau triangulaire de soixante mètres — un point voisin compte pour un
 * sixième — efface le tremblement du modèle sans toucher au relief. Triangle et
 * non gaussienne : sans exponentielle, le calcul est le même au bit près dans
 * le moteur Python de référence.
 *
 * Les ponts et passages souterrains, où le modèle de terrain voit la rivière ou
 * le talus, ne pesaient que 0,3 % sur ces 54 boucles : pas de traitement à part.
 *
 * **Le modèle grossier** (hors de France : Valhalla à l'époque de la mesure,
 * les tuiles d'AWS depuis, ~30 m) tremble davantage :
 * en ville plate, un seuil de deux mètres lui faisait annoncer 72 m de D+ à
 * Paris contre 17. Mesuré sur les mêmes boucles, son meilleur réglage est un
 * noyau de cent mètres et un seuil de trois : −2 % au total et 11 % d'écart
 * moyen, contre −14 % et 21 % avec l'ancien seuil de huit mètres.
 */
export const ELEVATION_STEP_M = 50
const FINE = { kernelM: 60, thresholdM: 1 }
const COARSE = { kernelM: 100, thresholdM: 3 }
const ASCENT_THRESHOLD_M = FINE.thresholdM

const elevationStore = store('elevation')

// Les altitudes gardées avant la correction des points sans donnée valent zéro
// mètre là où le fournisseur ne savait pas. Un cache empoisonné : sans ce
// ménage, l'app continuerait d'annoncer « D+ 0 m » sur toutes les boucles d'un
// séjour à l'étranger, sans jamais redemander. On le vide une fois, et la
// marque reste pour ne pas recommencer à chaque recherche.
const FORMAT_KEY = 'meta:format'
// 4 : des carrés entiers, plus des points.
const FORMAT = 4
let purge = null

function purgeLegacy() {
  if (!purge) {
    purge = (async () => {
      if ((await elevationStore.get(FORMAT_KEY)) === FORMAT) return
      await elevationStore.clear()
      await elevationStore.set(FORMAT_KEY, FORMAT)
    })()
  }
  return purge
}

/**
 * Un point sans donnée — pas un point à zéro mètre.
 *
 * L'IGN couvre la France et répond -99999 partout ailleurs. Prendre ces
 * -99999 pour le niveau de la mer rendait **plate toute boucle hors de
 * France** : cinq itinéraires en Valais, « D+ 0 m » sur les cinq. Pire, la
 * réponse passait pour valide, et le fournisseur suivant — celui qui couvre le
 * monde — n'était jamais interrogé.
 */
const missing = (z) => z === null || z === undefined || z < -1000

// Le relief de la zone, avant de tracer — voir `Terrain` dans `elevation.py`.
const TERRAIN_STEP_DEG = [0.003, 0.002]
const TERRAIN_RADIUS_PER_STEP_M = 5000
// La grille voit plus de pente que la rue n'en suit — voir `TERRAIN_SLOPE_SHARE` en Python.
const TERRAIN_SLOPE_SHARE = 0.83
const TERRAIN_SLOPE_STEP_M = 50
export const TERRAIN_CLIMB_SHARE = 0.78

/** L'altitude en tout point de la zone, interpolée sur une grille — `Terrain`. */
export class Terrain {
  constructor(lat, lon, radiusM) {
    const mult = Math.max(1, Math.ceil(radiusM / TERRAIN_RADIUS_PER_STEP_M))
    this.stepLon = TERRAIN_STEP_DEG[0] * mult
    this.stepLat = TERRAIN_STEP_DEG[1] * mult
    const halfLat = radiusM / 111_320
    const halfLon = radiusM / (111_320 * Math.cos((lat * Math.PI) / 180))
    this.i0 = Math.floor((lat - halfLat) / this.stepLat)
    this.j0 = Math.floor((lon - halfLon) / this.stepLon)
    this.nLat = Math.ceil((lat + halfLat) / this.stepLat) - this.i0 + 1
    this.nLon = Math.ceil((lon + halfLon) / this.stepLon) - this.j0 + 1
    this.values = []
  }

  /** Les nœuds de la grille, ligne de latitude après ligne de latitude. */
  points() {
    const out = []
    for (let i = 0; i < this.nLat; i += 1) {
      for (let j = 0; j < this.nLon; j += 1) out.push([(this.j0 + j) * this.stepLon, (this.i0 + i) * this.stepLat])
    }
    return out
  }

  /** Interpolation bilinéaire ; au-delà du bord, la valeur du bord. */
  at(lon, lat) {
    const fi = lat / this.stepLat - this.i0
    const fj = lon / this.stepLon - this.j0
    const a = Math.min(this.nLat - 2, Math.max(0, Math.floor(fi)))
    const b = Math.min(this.nLon - 2, Math.max(0, Math.floor(fj)))
    const u = Math.min(1, Math.max(0, fi - a))
    const v = Math.min(1, Math.max(0, fj - b))
    const z = this.values
    const row = a * this.nLon
    const next = (a + 1) * this.nLon
    return (1 - u) * ((1 - v) * z[row + b] + v * z[row + b + 1]) + u * ((1 - v) * z[next + b] + v * z[next + b + 1])
  }

  /** Somme des montées et des descentes le long d'une ligne. */
  climb(coords) {
    let total = 0
    let prev = this.at(coords[0][0], coords[0][1])
    for (let k = 1; k < coords.length; k += 1) {
      const z = this.at(coords[k][0], coords[k][1])
      total += Math.abs(z - prev)
      prev = z
    }
    return total
  }

  /** Ce que la pente ajoutera à la durée, estimé avant l'altitude fine — `Terrain.slope`. */
  slope(coords) {
    const zs = resample(coords, TERRAIN_SLOPE_STEP_M).map(([, c]) => this.at(c[0], c[1]))
    return 1 + TERRAIN_SLOPE_SHARE * (slopeFactor(zs, TERRAIN_SLOPE_STEP_M) - 1)
  }
}

/**
 * Altitudes de plusieurs tracés en une fois — `fetch_many`.
 *
 * `zone` : le `Terrain` dont `routes` porte les nœuds. Grand, il se lit sur une
 * image réduite, qui n'est pas gardée.
 */
export async function fetchMany(routes, { fetchImpl = fetch, providers = ['ign', 'terrain', 'aws'], zone = null } = {}) {
  if (!routes.length) return []
  await purgeLegacy()

  const found = await fetchWithFallback(routes.flat(), providers, fetchImpl, zone)
  let from = 0
  // Un tracé dont un seul point manque n'a pas de profil : mieux vaut « D+ — »
  // qu'un dénivelé calculé sur des trous. Les autres tracés gardent le leur.
  //
  // Chaque tracé dit **si ses altitudes sont grossières** : le plus grossier de
  // ses points décide du lissage et du seuil (voir `shapeRelief`). Une boucle à
  // cheval sur la frontière ne mérite pas la finesse française sur sa moitié
  // suisse.
  return routes.map((coords) => {
    const to = from + coords.length
    const values = found.values.slice(from, to)
    const coarse = found.coarse.slice(from, to).some(Boolean)
    from = to
    return !values.length || values.some((v) => v === null) ? null : { values, coarse }
  })
}

/**
 * Chaque fournisseur complète ce que le précédent n'a pas su dire.
 *
 * Le second ne remplace pas le premier : il ne reçoit que les points restés
 * sans réponse. Une boucle à cheval sur la frontière garde ainsi le mètre de
 * l'IGN côté français et prend AWS côté suisse, au lieu de tout redemander
 * au second et de perdre la précision du premier.
 *
 * Rend une liste à trous, avec, point par point, si l'altitude vient d'un
 * modèle grossier : c'est ce qui décide du seuil.
 */
async function fetchWithFallback(coords, providers, fetchImpl, zone) {
  const values = new Array(coords.length).fill(null)
  const coarse = new Array(coords.length).fill(false)
  let todo = coords.map((_, i) => i)

  for (const provider of providers) {
    if (!todo.length) break
    let answer = null
    try {
      answer = await fetchProvider(
        provider,
        todo.map((i) => coords[i]),
        fetchImpl,
        zone,
      )
    } catch {
      continue /* fournisseur suivant */
    }
    const rest = []
    todo.forEach((index, k) => {
      if (answer[k] === null) rest.push(index)
      else {
        values[index] = answer[k]
        coarse[index] = provider !== 'ign'
      }
    })
    todo = rest
  }

  return { values, coarse }
}

async function fetchProvider(provider, coords, fetchImpl, zone) {
  if (provider === 'terrain') return storedTerrain(coords)
  if (provider === 'ign') return ignRelief(coords, fetchImpl, zone)

  // 'aws' : les tuiles qui manquent sont téléchargées et gardées, puis lues.
  await fetchTerrainTiles(terrainTilesFor(coords), fetchImpl)
  return storedTerrain(coords)
}

const restsUntil = new Map()
const heardAt = new Map()

/** Pour les tests : plus aucun service n'est laissé tranquille. */
export function resetRests() {
  restsUntil.clear()
  heardAt.clear()
}

/** Le contenu d'une adresse d'un service de relief, ou une erreur dès qu'il se tait. */
async function bytesFrom(service, base, rest, fetchImpl) {
  if (Date.now() < (restsUntil.get(service) ?? 0)) throw new Error(`${service} au repos`)
  const stop = new AbortController()
  let since = Date.now()
  let timer
  const listen = () => {
    timer = setTimeout(() => {
      // Une autre réponse est arrivée entre-temps : il n'est pas muet, celle-ci
      // attend son tour. Neuf tuiles sur un réseau lent font la queue.
      if (heardAt.get(service) > since) {
        since = Date.now()
        return listen()
      }
      restsUntil.set(service, Date.now() + REST_MS)
      stop.abort()
    }, SILENCE_MS)
  }
  listen()
  try {
    const response = await fetchImpl(serviceUrl(service, base) + rest, { signal: stop.signal })
    clearTimeout(timer)
    heardAt.set(service, Date.now())
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    timer = setTimeout(() => stop.abort(), BODY_MS)
    const bytes = await response.arrayBuffer()
    heardAt.set(service, Date.now())
    return bytes
  } finally {
    clearTimeout(timer)
  }
}

/** Les altitudes d'une grille de `w` × `h` nœuds, du sud au nord ; le premier en `lon, lat`. */
async function ignImage(lon, lat, stepLon, stepLat, w, h, fetchImpl) {
  // Un nœud est le centre d'un pixel : l'image déborde d'un demi-pas.
  const edges = [lat - stepLat / 2, lon - stepLon / 2, lat + (h - 0.5) * stepLat, lon + (w - 0.5) * stepLon]
  const params = new URLSearchParams({
    SERVICE: 'WMS',
    VERSION: '1.3.0',
    REQUEST: 'GetMap',
    LAYERS: 'ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES',
    STYLES: '',
    CRS: 'EPSG:4326',
    BBOX: edges.map((v) => pyFixed(v, 8)).join(','),
    WIDTH: w,
    HEIGHT: h,
    FORMAT: 'image/x-bil;bits=32',
  })
  const north = new Float32Array(await bytesFrom('ign', IGN_URL, `?${params}`, fetchImpl))
  if (north.length !== w * h) throw new Error('image inattendue')
  const out = new Float32Array(w * h)
  for (let j = 0; j < h; j += 1) out.set(north.subarray((h - 1 - j) * w, (h - j) * w), j * w)
  return out
}

// 8 Mo : de quoi couvrir une longue sortie sans relire l'appareil.
const SQUARES_MEMORY = 64
const squares = new Map()
// Ceux qui arrivent : la préparation d'avance et la recherche partent coup sur coup.
const coming = new Map()

const squareOf = ([lon, lat]) => `${Math.floor(lon / SQUARE_DEG)}_${Math.floor(lat / SQUARE_DEG)}`

async function ignRelief(coords, fetchImpl, zone) {
  const names = [...new Set(coords.map(squareOf))]
  if (zone && names.length > ZONE_SQUARES) {
    const { i0, j0, stepLon, stepLat, nLon, nLat } = zone
    const z = await ignImage(j0 * stepLon, i0 * stepLat, stepLon, stepLat, nLon, nLat, fetchImpl)
    return Array.from(z, (v) => (missing(v) ? null : v))
  }
  const here = await ignSquares(names, fetchImpl)
  return coords.map((c) => {
    const square = here.get(squareOf(c))
    if (!square) return null
    const x = (c[0] / SQUARE_DEG - Math.floor(c[0] / SQUARE_DEG)) * SQUARE_COLS
    const y = (c[1] / SQUARE_DEG - Math.floor(c[1] / SQUARE_DEG)) * SQUARE_ROWS
    const i = Math.min(SQUARE_COLS - 1, Math.floor(x))
    const j = Math.min(SQUARE_ROWS - 1, Math.floor(y))
    const at = j * SQUARE_W + i
    const near = [square[at], square[at + 1], square[at + SQUARE_W], square[at + SQUARE_W + 1]]
    if (near.some(missing)) return null
    const u = x - i
    const v = y - j
    return (1 - v) * ((1 - u) * near[0] + u * near[1]) + v * ((1 - u) * near[2] + u * near[3])
  })
}

/** Les carrés demandés, par nom : en mémoire, sur l'appareil, ou à l'IGN. Un carré introuvable reste absent. */
async function ignSquares(names, fetchImpl) {
  const here = new Map()
  const blocks = new Map()
  await Promise.all(
    names.map(async (name) => {
      const known = squares.get(name) ?? (await elevationStore.get(name))
      if (known) return here.set(name, known)
      const [x, y] = name.split('_').map(Number)
      const block = `${Math.floor(x / IMAGE_SQUARES)}_${Math.floor(y / IMAGE_SQUARES)}`
      if (!blocks.has(block)) blocks.set(block, [])
      return blocks.get(block).push([x, y])
    }),
  )
  const loads = new Set()
  for (const wanted of blocks.values()) {
    const fresh = wanted.filter(([x, y]) => !coming.has(`${x}_${y}`))
    if (fresh.length) {
      const load = loadBlock(fresh, fetchImpl).catch(() => new Map())
      for (const [x, y] of fresh) coming.set(`${x}_${y}`, load)
      load.then(() => fresh.forEach(([x, y]) => coming.delete(`${x}_${y}`)))
    }
    for (const [x, y] of wanted) loads.add(coming.get(`${x}_${y}`))
  }
  for (const loaded of await Promise.all(loads)) for (const [name, square] of loaded) here.set(name, square)
  for (const name of names) {
    if (!here.has(name)) continue
    squares.delete(name)
    squares.set(name, here.get(name))
    if (squares.size > SQUARES_MEMORY) squares.delete(squares.keys().next().value)
  }
  return here
}

/** Une image pour des carrés voisins, découpée puis rangée. */
async function loadBlock(wanted, fetchImpl) {
  const xs = wanted.map(([x]) => x)
  const ys = wanted.map(([, y]) => y)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const w = (x1 - x0 + 1) * SQUARE_COLS + 1
  const h = (y1 - y0 + 1) * SQUARE_ROWS + 1
  const image = await ignImage(x0 * SQUARE_DEG, y0 * SQUARE_DEG, SQUARE_DEG / SQUARE_COLS, SQUARE_DEG / SQUARE_ROWS, w, h, fetchImpl)
  const out = new Map()
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const square = new Float32Array(SQUARE_W * SQUARE_H)
      for (let j = 0; j < SQUARE_H; j += 1) {
        const at = ((y - y0) * SQUARE_ROWS + j) * w + (x - x0) * SQUARE_COLS
        square.set(image.subarray(at, at + SQUARE_W), j * SQUARE_W)
      }
      out.set(`${x}_${y}`, square)
      // Un carré tout vide n'est pas rangé : le garder interdirait de le
      // redemander le jour où l'IGN le couvrira. La mémoire suffit d'ici là.
      if (!square.every(missing)) elevationStore.set(`${x}_${y}`, square)
    }
  }
  return out
}

// === Terrain Tiles ============================================================

/**
 * L'altitude sans réseau — `TERRAIN_URL` dans `elevation.py`.
 *
 * Les carrés de l'IGN ne couvrent que la France, et là où l'on a cherché. Les
 * Terrain Tiles d'AWS (Mapzen, d'après Copernicus EU-DEM en Europe) se gardent,
 * elles, avec la carte d'un parcours (`offlineMaps.js`), dans le même magasin.
 * Mesuré le 19 octobre 2026 autour de Guebwiller et Soultz : au zoom 12, 3,5 m
 * d'écart moyen avec l'IGN et un D+ à −1 % au total — au réglage grossier, que
 * ce fournisseur reçoit puisqu'il n'est pas l'IGN. Les zooms 13 et 14 ne font
 * qu'agrandir les mêmes données. En France, l'IGN répond mieux : il passe
 * d'abord, et les tuiles ne servent qu'à ce qu'il ignore, ou sans réseau.
 */
const TERRAIN_BASE = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium'
export const TERRAIN_URL = `${TERRAIN_BASE}/{z}/{x}/{y}.png`
export const TERRAIN_ZOOM = 12
export const terrainTileUrl = (x, y, z = TERRAIN_ZOOM) =>
  TERRAIN_URL.replace('{z}', z).replace('{x}', x).replace('{y}', y)

const mapFiles = store('maps')
// Une tuile décodée pèse 256 Ko : on en garde une poignée, de quoi couvrir
// une recherche de quinze kilomètres (six tuiles) sans tout relire.
const GRID_MEMORY = 16
const grids = new Map()

/** Les octets RGB d'un PNG 8 bits sans entrelacement, filtres défaits — `decode_png`. */
export async function decodePng(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  const signature = [137, 80, 78, 71, 13, 10, 26, 10]
  if (signature.some((v, i) => data[i] !== v)) throw new Error('pas un PNG')
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const idat = []
  let width = 0
  let height = 0
  let channels = 0
  for (let pos = 8; pos < data.length; ) {
    const length = view.getUint32(pos)
    const kind = String.fromCharCode(...data.subarray(pos + 4, pos + 8))
    const body = data.subarray(pos + 8, pos + 8 + length)
    if (kind === 'IHDR') {
      width = view.getUint32(pos + 8)
      height = view.getUint32(pos + 12)
      const [depth, color, , , interlace] = body.subarray(8, 13)
      if (depth !== 8 || interlace !== 0 || (color !== 2 && color !== 6)) throw new Error('PNG inattendu')
      channels = color === 2 ? 3 : 4
    } else if (kind === 'IDAT') idat.push(body)
    pos += 12 + length
  }
  // DecompressionStream plutôt qu'une bibliothèque : WebKit l'a depuis iOS 16.4.
  const stream = new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate'))
  const raw = new Uint8Array(await new Response(stream).arrayBuffer())

  const stride = width * channels
  const rgb = new Uint8Array(width * height * 3)
  let prev = new Uint8Array(stride)
  for (let y = 0; y < height; y += 1) {
    const start = y * (stride + 1)
    const kind = raw[start]
    const line = raw.slice(start + 1, start + 1 + stride)
    for (let i = 0; i < stride; i += 1) {
      const a = i >= channels ? line[i - channels] : 0
      const b = prev[i]
      const c = i >= channels ? prev[i - channels] : 0
      if (kind === 1) line[i] = (line[i] + a) & 255
      else if (kind === 2) line[i] = (line[i] + b) & 255
      else if (kind === 3) line[i] = (line[i] + ((a + b) >> 1)) & 255
      else if (kind === 4) {
        const p = a + b - c
        const pa = Math.abs(p - a)
        const pb = Math.abs(p - b)
        const pc = Math.abs(p - c)
        line[i] = (line[i] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255
      }
    }
    for (let x = 0; x < width; x += 1) {
      for (let k = 0; k < 3; k += 1) rgb[(y * width + x) * 3 + k] = line[x * channels + k]
    }
    prev = line
  }
  return { width, height, rgb }
}

/**
 * Les altitudes d'une tuile, ligne après ligne — `terrarium_grid`.
 *
 * Float32 suffit et reste exact : R × 256 + G + B / 256 tient en 24 bits.
 */
export async function terrariumGrid(bytes) {
  const { width, height, rgb } = await decodePng(bytes)
  const grid = new Float32Array(width * height)
  for (let k = 0; k < grid.length; k += 1) grid[k] = rgb[3 * k] * 256 + rgb[3 * k + 1] + rgb[3 * k + 2] / 256 - 32768
  return grid
}

/** La position en pixels du monde entier au zoom `z` — `terrarium_pixel`. */
export function terrariumPixel(lon, lat, z = TERRAIN_ZOOM) {
  const n = 2 ** z * 256
  const gx = ((lon + 180) / 360) * n - 0.5
  const s = Math.sin(radians(lat))
  const gy = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n - 0.5
  return [gx, gy]
}

/**
 * L'altitude de chaque point, interpolée entre les quatre centres de pixels
 * voisins — `terrain_values`. `tile(z, x, y)` rend la grille d'une tuile (256 ×
 * 256, ligne après ligne) ou `null` : le point reste alors sans réponse.
 */
export function terrainValues(coords, tile, z = TERRAIN_ZOOM) {
  const seen = new Map()
  const px = (x, y) => {
    const tx = pyfloordiv(x, 256)
    const ty = pyfloordiv(y, 256)
    const key = `${tx},${ty}`
    if (!seen.has(key)) seen.set(key, tile(z, tx, ty))
    const grid = seen.get(key)
    return grid ? grid[pymod(y, 256) * 256 + pymod(x, 256)] : null
  }
  return coords.map(([lon, lat]) => {
    const [gx, gy] = terrariumPixel(lon, lat, z)
    const x0 = Math.floor(gx)
    const y0 = Math.floor(gy)
    const u = gx - x0
    const v = gy - y0
    const a = px(x0, y0)
    const b = px(x0 + 1, y0)
    const c = px(x0, y0 + 1)
    const d = px(x0 + 1, y0 + 1)
    if (a === null || b === null || c === null || d === null) return null
    const top = (1 - u) * a + u * b
    const bottom = (1 - u) * c + u * d
    return (1 - v) * top + v * bottom
  })
}

/** Les tuiles qu'il faut pour ces points : celles des quatre pixels voisins. */
function terrainTilesFor(coords, z = TERRAIN_ZOOM) {
  const keys = new Set()
  for (const [lon, lat] of coords) {
    const [gx, gy] = terrariumPixel(lon, lat, z)
    for (const x of [Math.floor(gx), Math.floor(gx) + 1]) {
      for (const y of [Math.floor(gy), Math.floor(gy) + 1]) keys.add(`${pyfloordiv(x, 256)},${pyfloordiv(y, 256)}`)
    }
  }
  return [...keys].map((k) => k.split(',').map(Number))
}

/** Les altitudes lues dans les tuiles gardées, sans jamais toucher au réseau. */
async function storedTerrain(coords) {
  const here = await storedGrids(terrainTilesFor(coords))
  return terrainValues(coords, (z, x, y) => here.get(terrainTileUrl(x, y, z)) ?? null)
}

/** Les grilles gardées de ces tuiles, par adresse — celles qui manquent restent absentes. */
async function storedGrids(tiles) {
  // Celles de cet appel à part : le ménage de la mémoire ne doit pas jeter une
  // tuile dont un long parcours a encore besoin.
  const here = new Map()
  for (const [x, y] of tiles) {
    const url = terrainTileUrl(x, y)
    if (grids.has(url)) {
      here.set(url, grids.get(url))
      continue
    }
    let grid = null
    try {
      const file = await mapFiles.get(url)
      if (file) grid = await terrariumGrid(file.bytes)
    } catch {
      grid = null // une tuile illisible vaut une tuile absente
    }
    // Une tuile absente n'est pas retenue : elle peut arriver avec la
    // prochaine carte gardée.
    if (!grid) continue
    if (grids.size >= GRID_MEMORY) grids.delete(grids.keys().next().value)
    grids.set(url, grid)
    here.set(url, grid)
  }
  return here
}

/**
 * Le D+ qu'un parcours de `distanceKm` peut ramasser près de `lat, lon`, en
 * m/km, d'après les altitudes déjà gardées — sans réseau, avant la recherche.
 *
 * Un parcours s'éloigne au plus de `distanceKm / 2` du départ ; sur ce disque,
 * un tracé qui va et revient ramasse la moitié de ce qu'il parcourt en
 * dénivelé, soit `500 × pente` m/km. `pixelAt(x, y)` rend l'altitude d'un pixel
 * du monde à `z`, ou `null`. Rend `null` si moins de la moitié du disque est
 * gardée : une estimation à moitié vide ment.
 */
export function reachableClimbPerKm(lat, lon, distanceKm, pixelAt, z = TERRAIN_ZOOM) {
  const radius = Math.max(500, (distanceKm * 1000) / 2)
  const metresPerPixel = (40_075_016.686 * Math.cos(radians(lat))) / 2 ** (z + 8)
  const [cx, cy] = terrariumPixel(lon, lat, z)
  const reach = radius / metresPerPixel
  const inside = (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= reach * reach
  let climb = 0
  let length = 0
  let expected = 0
  let known = 0
  for (let y = Math.floor(cy - reach); y <= Math.ceil(cy + reach); y += 1) {
    for (let x = Math.floor(cx - reach); x <= Math.ceil(cx + reach); x += 1) {
      if (!inside(x, y)) continue
      expected += 1
      const here = pixelAt(x, y)
      if (here === null) continue
      known += 1
      // Un voisin à l'est et un au sud : chaque paire compte une fois.
      for (const [nx, ny] of [
        [x + 1, y],
        [x, y + 1],
      ]) {
        if (!inside(nx, ny)) continue
        const next = pixelAt(nx, ny)
        if (next === null) continue
        climb += Math.abs(next - here)
        length += metresPerPixel
      }
    }
  }
  if (known < expected / 2 || length === 0) return null
  return Math.round((10 * 500 * climb) / length) / 10
}

/**
 * Va chercher chez AWS les tuiles d'altitude qui manquent, et les garde avec
 * celles des cartes hors ligne. Sans elles, le badge de relief ne s'affichait
 * que là où l'on avait déjà gardé une carte : presque jamais. Données ouvertes,
 * sans clé ni coût ; une à quatre tuiles d'environ 100 Ko par départ. Une tuile
 * qui échoue reste absente.
 */
export async function fetchTerrainTiles(tiles, fetchImpl = fetch) {
  // Ensemble : l'une après l'autre, quatre tuiles prenaient deux secondes.
  await Promise.all(
    tiles.map(async ([x, y]) => {
      const url = terrainTileUrl(x, y)
      if (grids.has(url) || (await mapFiles.get(url))) return
      try {
        const bytes = new Uint8Array(await bytesFrom('aws', TERRAIN_BASE, url.slice(TERRAIN_BASE.length), fetchImpl))
        await mapFiles.set(url, { type: 'image/png', bytes })
      } catch {
        // hors ligne ou trop lent : le badge attendra
      }
    }),
  )
}

/**
 * Le D+ possible autour du départ, lu sur les grilles d'altitude de l'appareil
 * — voir `reachableClimbPerKm`. Les tuiles manquantes sont téléchargées une
 * fois ; sans réseau, une tuile absente rend `null`, et la réponse aussi.
 */
export async function reliefHint(lat, lon, distanceKm, { fetchImpl = fetch } = {}) {
  const radius = Math.max(500, (distanceKm * 1000) / 2)
  const dLat = radius / 111_320
  const dLon = radius / (111_320 * Math.cos(radians(lat)))
  const corners = [
    [lon - dLon, lat - dLat],
    [lon + dLon, lat - dLat],
    [lon - dLon, lat + dLat],
    [lon + dLon, lat + dLat],
  ]
  // Toutes les tuiles entre les coins, pas seulement celles des coins : au-delà
  // de 13 km, le disque en enjambe une troisième par le milieu.
  const cornerTiles = terrainTilesFor(corners)
  const xs = cornerTiles.map(([x]) => x)
  const ys = cornerTiles.map(([, y]) => y)
  const tiles = []
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 1) {
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += 1) tiles.push([x, y])
  }
  await fetchTerrainTiles(tiles, fetchImpl)
  const here = await storedGrids(tiles)
  const pixelAt = (x, y) => {
    const tx = Math.floor(x / 256)
    const ty = Math.floor(y / 256)
    const grid = here.get(terrainTileUrl(tx, ty))
    if (!grid) return null
    const z = grid[(y - ty * 256) * 256 + (x - tx * 256)]
    return missing(z) ? null : z
  }
  return reachableClimbPerKm(lat, lon, distanceKm, pixelAt)
}

// Au-delà, ce n'est plus une côte qu'on court : un pont, un tunnel ou un trou du relief.
const STEEPEST_UP = 16
const STEEPEST_DOWN = -22

/** Combien de fois l'effort du plat, sur une pente de `grade` pour cent — `climb_cost`. */
export function climbCost(grade) {
  const g = Math.min(STEEPEST_UP, Math.max(STEEPEST_DOWN, grade))
  return 1 + 0.034 * g + 0.0021 * g * g
}

/** Ce que la pente ajoute à la durée d'un tracé relevé tous les `stepM` mètres — `slope_factor`. */
export function slopeFactor(elevations, stepM) {
  if (elevations.length < 2) return 1
  let total = 0
  for (let i = 1; i < elevations.length; i += 1) total += climbCost((100 * (elevations[i] - elevations[i - 1])) / stepM)
  return total / (elevations.length - 1)
}

/** D+ et D− avec seuil d'hystérésis — `ascent_descent`. */
export function ascentDescent(elevations, threshold = ASCENT_THRESHOLD_M) {
  if (elevations.length < 2) return [0, 0]
  let ascent = 0
  let descent = 0
  let reference = elevations[0]
  for (let i = 1; i < elevations.length; i += 1) {
    const value = elevations[i]
    const delta = value - reference
    if (delta >= threshold) {
      ascent += delta
      reference = value
    } else if (delta <= -threshold) {
      descent += -delta
      reference = value
    }
  }
  return [pyRound(ascent, 1), pyRound(descent, 1)]
}

/**
 * Les altitudes d'un tracé échantillonné tous les `stepM` mètres, prêtes à
 * compter : lissées selon la finesse de leur source, avec le seuil qui leur
 * convient — `shape_relief`. `relief` est ce que rend `fetchMany`.
 */
export function shapeRelief(relief, stepM = ELEVATION_STEP_M) {
  const { kernelM, thresholdM } = relief.coarse ? COARSE : FINE
  return { values: smoothAlong(relief.values, stepM, kernelM), threshold: thresholdM }
}

/**
 * Lissage triangulaire le long du tracé — `smooth_along`. Un voisin à `d`
 * mètres pèse `1 − d / kernelM` ; au-delà du noyau, rien. Aux deux bouts, le
 * noyau tronqué est renormalisé.
 *
 * Les sommes se font une à une, dans l'ordre : c'est ce qui garde le résultat
 * identique au bit près à celui de Python.
 */
export function smoothAlong(elevations, stepM, kernelM) {
  const reach = Math.floor(kernelM / stepM)
  if (reach < 1 || elevations.length < 3) return elevations.slice()
  const weights = []
  for (let k = 0; k <= reach; k += 1) weights.push(1 - (k * stepM) / kernelM)
  const out = []
  for (let i = 0; i < elevations.length; i += 1) {
    let sum = 0
    let total = 0
    for (let k = -reach; k <= reach; k += 1) {
      const j = i + k
      if (j < 0 || j >= elevations.length) continue
      const w = weights[Math.abs(k)]
      sum += elevations[j] * w
      total += w
    }
    out.push(sum / total)
  }
  return out
}

export function withTimeout(promise, ms) {
  let timer
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('délai dépassé')), ms)
    }),
  ])
}
