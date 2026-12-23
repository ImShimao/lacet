/**
 * Reprendre ses anciennes sorties : les fichiers d'une montre ou d'une autre app.
 *
 * GPX et TCX sont du XML ; FIT est le format des montres, en binaire. Une app
 * qu'on quitte les rend tous ensemble dans une archive ZIP, souvent compressés
 * une deuxième fois. Tout se lit ici, sur le téléphone : rien ne part ailleurs.
 *
 * Il en sort des sorties comme les autres (`toEntry`, `request.js`), sans note
 * ni parcours prévu. Un fichier illisible est compté, pas fatal.
 */

import { haversineM } from './engine/geo'
import { bestTimes } from './knownRoutes'
import { STOPPED_MS } from './runTrace'
import { keptIndices, trailRecorder } from './trail'
import { freeRunName } from './request'

const USEFUL = /\.(gpx|tcx|fit)(\.gz)?$|\.zip$/i
// Une sortie finie à moins de dix minutes d'une autre est la même, enregistrée
// deux fois : la montre et le téléphone ne s'arrêtent pas au même instant.
const SAME_END_MS = 600_000
const MIN_M = 200
// Au-dessus de 16 km/h de moyenne, du vélo ; sous 6 km/h, de la marche.
const BIKE_MS = 4.5
const WALK_MS = 1.7

/**
 * Les sorties de ces fichiers, la plus récente d'abord. `same` : déjà là ;
 * `others` : ni course ni vélo ; `unread` : illisibles.
 */
export async function readRuns(files, history = [], onProgress = () => {}) {
  const out = { runs: [], same: 0, others: 0, unread: 0 }
  const ends = history.map((r) => Date.parse(r.ranAt))
  const sources = []
  for (const file of files) sources.push(...(await sourcesOf(file).catch(() => [{ read: () => Promise.reject(new Error()) }])))
  let done = 0
  for (const { name, read } of sources) {
    try {
      const run = toRun(await parseRun(name, await read()))
      const end = run && Date.parse(run.ranAt)
      if (!run) out.others += 1
      else if (ends.some((e) => Math.abs(e - end) < SAME_END_MS)) out.same += 1
      else {
        ends.push(end)
        out.runs.push(run)
      }
    } catch {
      out.unread += 1
    }
    onProgress((done += 1), sources.length)
  }
  out.runs.sort((a, b) => b.ranAt.localeCompare(a.ranAt))
  return out
}

// --- les fichiers -------------------------------------------------------------

const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer())
// WebKit l'a depuis iOS 16.4, comme pour les archives de rues.
const inflate = (blob, format) => new Response(blob.stream().pipeThrough(new DecompressionStream(format))).arrayBuffer().then((b) => new Uint8Array(b))

async function sourcesOf(file) {
  if (!/\.zip$/i.test(file.name)) return [{ name: file.name, read: () => unzipped(file.name, file) }]
  const entries = await listZip(file)
  const out = []
  // `._nom` : l'ombre qu'un Mac ajoute à chaque fichier d'une archive.
  for (const { name, blob } of entries.filter((e) => USEFUL.test(e.name) && !/(^|\/)\._/.test(e.name))) {
    // Une archive dans l'archive : c'est ainsi que Garmin rend un compte entier.
    if (/\.zip$/i.test(name)) out.push(...(await sourcesOf(Object.assign(new Blob([await (await blob()).arrayBuffer()]), { name }))))
    else out.push({ name, read: async () => unzipped(name, await blob()) })
  }
  return out
}

const unzipped = (name, blob) => (/\.gz$/i.test(name) ? inflate(blob, 'gzip') : bytesOf(blob))

/** La table d'un ZIP, lue par morceaux : une archive d'années de sorties ne tient pas en mémoire. */
// shortcut: pas de ZIP64, donc 4 Go et 65 000 fichiers au plus ; à lire si une archive plus grosse se présente.
async function listZip(file) {
  const tail = await bytesOf(file.slice(Math.max(0, file.size - 65_557)))
  let end = tail.length - 22
  const at = (v, i) => new DataView(v.buffer, v.byteOffset + i)
  while (end >= 0 && at(tail, end).getUint32(0, true) !== 0x06054b50) end -= 1
  if (end < 0) throw new Error('zip')
  const eocd = at(tail, end)
  const from = eocd.getUint32(16, true)
  const dir = await bytesOf(file.slice(from, from + eocd.getUint32(12, true)))
  const out = []
  for (let i = 0; i + 46 <= dir.length; ) {
    const head = at(dir, i)
    const [method, size] = [head.getUint16(10, true), head.getUint32(20, true)]
    const [n, extra, comment] = [28, 30, 32].map((k) => head.getUint16(k, true))
    const start = head.getUint32(42, true)
    out.push({
      name: new TextDecoder().decode(dir.subarray(i + 46, i + 46 + n)),
      async blob() {
        const local = at(await bytesOf(file.slice(start, start + 30)), 0)
        const body = start + 30 + local.getUint16(26, true) + local.getUint16(28, true)
        const packed = file.slice(body, body + size)
        return method === 0 ? packed : new Blob([await inflate(packed, 'deflate-raw')])
      },
    })
    i += 46 + n + extra + comment
  }
  return out
}

// --- les formats --------------------------------------------------------------

const parseRun = (name, bytes) => {
  if (/\.fit(\.gz)?$/i.test(name)) return parseFit(bytes)
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(bytes).trim(), 'application/xml')
  if (doc.querySelector('parsererror')) throw new Error('xml')
  return /\.tcx(\.gz)?$/i.test(name) ? parseTcx(doc) : parseGpx(doc)
}

const textIn = (node, tag) => node.getElementsByTagName(tag)[0]?.textContent?.trim() || null
const numberIn = (node, tag) => {
  const text = textIn(node, tag)
  return text === null ? null : Number(text)
}

function parseGpx(doc) {
  const track = doc.getElementsByTagName('trk')[0]
  return {
    name: textIn(track, 'name'),
    sport: sportOf(textIn(track, 'type')),
    points: [...track.getElementsByTagName('trkpt')].map((p) => ({
      lon: Number(p.getAttribute('lon')),
      lat: Number(p.getAttribute('lat')),
      ele: numberIn(p, 'ele'),
      t: Date.parse(textIn(p, 'time')),
    })),
  }
}

function parseTcx(doc) {
  const activity = doc.getElementsByTagName('Activity')[0]
  const laps = [...activity.getElementsByTagName('Lap')]
  const total = (tag) => laps.reduce((sum, lap) => sum + (numberIn(lap, tag) || 0), 0)
  return {
    sport: sportOf(activity.getAttribute('Sport')),
    distance: total('DistanceMeters'),
    seconds: total('TotalTimeSeconds'),
    points: [...activity.getElementsByTagName('Trackpoint')].map((p) => ({
      lon: numberIn(p, 'LongitudeDegrees'),
      lat: numberIn(p, 'LatitudeDegrees'),
      ele: numberIn(p, 'AltitudeMeters'),
      t: Date.parse(textIn(p, 'Time')),
    })),
  }
}

/** Le sport écrit dans le fichier ; `null` si on ne le reconnaît pas. 9 et 1 : ceux de Strava. */
function sportOf(word) {
  if (/run|trail|jog|^9$/i.test(word ?? '')) return 'run'
  if (/cycl|bik|ride|^1$/i.test(word ?? '')) return 'bike'
  return /walk|hik|swim|ski|row|yoga|strength/i.test(word ?? '') ? 'other' : null
}

const FIT_EPOCH_S = 631_065_600
const FIT_SPORTS = { 1: 'run', 2: 'bike' }
const SEMI = 180 / 2 ** 31

/**
 * Un fichier FIT : des messages, chacun décrit par une définition lue avant lui.
 * On n'en garde que deux — le relevé (20) et le bilan (18) —, et on saute le
 * reste, dont les champs propres à chaque marque.
 */
function parseFit(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (String.fromCharCode(...bytes.subarray(8, 12)) !== '.FIT') throw new Error('fit')
  const end = Math.min(bytes.length, view.getUint8(0) + view.getUint32(4, true))
  const kinds = {}
  const points = []
  let session = null
  let clock = 0
  let i = view.getUint8(0)
  while (i < end) {
    const head = view.getUint8(i)
    i += 1
    const short = head & 0x80
    const local = short ? (head >> 5) & 3 : head & 15
    if (!short && head & 0x40) {
      const little = view.getUint8(i + 1) === 0
      const count = view.getUint8(i + 4)
      const fields = []
      for (let k = 0; k < count; k += 1) fields.push({ id: view.getUint8(i + 5 + 3 * k), size: view.getUint8(i + 6 + 3 * k) })
      const kind = { global: view.getUint16(i + 2, little), little, fields }
      i += 5 + 3 * count
      if (head & 0x20) {
        const own = view.getUint8(i)
        for (let k = 0; k < own; k += 1) fields.push({ id: null, size: view.getUint8(i + 2 + 3 * k) })
        i += 1 + 3 * own
      }
      kinds[local] = kind
      continue
    }
    const kind = kinds[local]
    if (!kind) throw new Error('fit')
    const got = {}
    for (const { id, size } of kind.fields) {
      if (id !== null) got[id] = size === 4 ? view.getUint32(i, kind.little) : size === 2 ? view.getUint16(i, kind.little) : view.getUint8(i)
      i += size
    }
    if (got[253] !== undefined) clock = got[253]
    // Une heure en cinq bits, comptée depuis la précédente.
    else if (short) clock += ((head & 31) - (clock & 31) + 32) & 31
    if (kind.global === 20) {
      const place = got[0] !== undefined && got[0] !== 0x7fffffff && got[1] !== 0x7fffffff
      const [fine, rough] = [got[78], got[2]]
      const alt = fine !== undefined && fine !== 0xffffffff ? fine : rough !== undefined && rough !== 0xffff ? rough : null
      if (place) points.push({ lat: (got[0] | 0) * SEMI, lon: (got[1] | 0) * SEMI, ele: alt === null ? null : alt / 5 - 500, t: (clock + FIT_EPOCH_S) * 1000 })
    } else if (kind.global === 18 && !session) session = got
  }
  const known = (v, none) => (v === undefined || v === none ? null : v)
  return {
    points,
    sport: session && session[5] ? (FIT_SPORTS[session[5]] ?? 'other') : null,
    distance: (known(session?.[9], 0xffffffff) ?? 0) / 100,
    seconds: (known(session?.[8], 0xffffffff) ?? 0) / 1000,
    ascent: known(session?.[22], 0xffff),
  }
}

// --- la sortie ----------------------------------------------------------------

/** Une sortie de l'app, ou `null` si ce n'est ni de la course ni du vélo. */
function toRun({ points: all, name, sport: said, distance, seconds, ascent }) {
  if (said === 'other') return null
  const points = all.filter((p) => Number.isFinite(p.t) && Number.isFinite(p.lat) && Number.isFinite(p.lon) && (p.lat || p.lon))
  // shortcut: une séance sur tapis n'a pas de tracé, on la laisse ; à reprendre si quelqu'un la réclame.
  if (points.length < 10) throw new Error('vide')

  const start = points[0].t
  const line = points.map((p) => [p.lon, p.lat])
  const times = points.map((p) => (p.t - start) / 1000)
  // Mesurée sur la trace allégée : seconde par seconde, le tremblement du GPS
  // s'ajouterait à la distance.
  const kept = keptIndices(line)
  let measured = 0
  for (let k = 1; k < kept.length; k += 1) measured += haversineM(line[kept[k - 1]], line[kept[k]])
  const metres = Math.round(distance > 0 ? distance : measured)
  if (metres < MIN_M) throw new Error('trop court')

  // Le temps couru, kilomètre par kilomètre : un arrêt n'y entre pas.
  const splits = []
  const raw = line.slice(1).map((p, i) => haversineM(line[i], p))
  const scale = metres / raw.reduce((a, b) => a + b, 0)
  let [along, moving, last] = [0, 0, 0]
  raw.forEach((m, i) => {
    const dt = times[i + 1] - times[i]
    if (dt > 0 && m / dt >= STOPPED_MS) moving += dt
    along += m * scale
    while (along >= (splits.length + 1) * 1000) {
      splits.push({ km: splits.length + 1, seconds: Math.round(moving - last) })
      last = moving
    }
  })
  const duration = Math.round(moving)
  const sport = said ?? (metres / duration > BIKE_MS ? 'bike' : 'run')
  if (!said && metres / duration < WALK_MS) return null

  const trail = trailRecorder()
  points.forEach((p) => trail.push([p.lon, p.lat], p.ele))
  const relief = points.every((p) => Number.isFinite(p.ele))
  const ranAt = new Date(points[points.length - 1].t).toISOString()
  const entry = {
    id: `old-${start}`,
    name: name || freeRunName(sport, start),
    ranAt,
    sport,
    free: true,
    old: true,
    distance_m: metres,
    actual_distance_m: metres,
    actual_duration_s: duration,
    actual_ascent_m: ascent ?? (relief ? trail.ascent : null),
    actual_ascent_source: ascent != null || relief ? 'gps' : null,
    paused_s: Math.max(0, Math.round(times[times.length - 1] - duration)),
    splits,
    arrived: true,
    track: kept.map((i) => line[i].map((v) => Math.round(v * 1e5) / 1e5)),
    track_t: kept.map((i) => Math.round(times[i])),
    track_alt: relief ? kept.map((i) => Math.round(points[i].ele * 10) / 10) : null,
  }
  return { ...entry, bests: bestTimes({ track: line, track_t: times, actual_distance_m: metres }) }
}
