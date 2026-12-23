/** @vitest-environment jsdom */
import { Blob as NodeBlob } from 'node:buffer'
import { crc32, deflateRawSync, gzipSync } from 'node:zlib'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { readRuns } from './oldRuns'

/**
 * Les anciennes sorties, lues dans les fichiers d'une montre ou d'une autre app.
 *
 * Trois formats, et une archive qui les mélange. Un fichier abîmé ne doit pas
 * emporter les autres, et une sortie déjà là ne doit pas compter deux fois.
 */

const T0 = Date.UTC(2026, 2, 14, 8, 0, 0)
// Droit vers le nord, 3 m par seconde, dix minutes : 1,8 km. Une minute d'arrêt au milieu.
const points = Array.from({ length: 660 }, (_, s) => {
  const run = s < 300 ? s : s < 360 ? 300 : s - 60
  return { t: T0 + s * 1000, lat: 45.9 + (run * 3) / 111_195, lon: 6.12, ele: 450 + run / 20 }
})
const iso = (t) => new Date(t).toISOString()
const file = (name, data) => Object.assign(new NodeBlob([data]), { name })
const gpx = ({ type = 'running', shift = 0 } = {}) =>
  `<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Tour du lac</name>${type ? `<type>${type}</type>` : ''}<trkseg>${points
    .map((p) => `<trkpt lat="${p.lat}" lon="${p.lon}"><ele>${p.ele}</ele><time>${iso(p.t + shift)}</time></trkpt>`)
    .join('')}</trkseg></trk></gpx>`
const tcx = `<?xml version="1.0"?><TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities><Activity Sport="Biking"><Lap><TotalTimeSeconds>600</TotalTimeSeconds><DistanceMeters>1810</DistanceMeters><Track>${points
  .map((p) => `<Trackpoint><Time>${iso(p.t)}</Time><Position><LatitudeDegrees>${p.lat}</LatitudeDegrees><LongitudeDegrees>${p.lon}</LongitudeDegrees></Position><AltitudeMeters>${p.ele}</AltitudeMeters></Trackpoint>`)
  .join('')}</Track></Lap></Activity></Activities></TrainingCenterDatabase>`

/** Un fichier de montre, écrit à la main : une définition, ses relevés, son bilan. */
function fit({ sport = 1 } = {}) {
  const b = []
  const u8 = (v) => b.push(v & 255)
  const u16 = (v) => (u8(v), u8(v >> 8))
  const u32 = (v) => (u16(v & 65535), u16(v >>> 16))
  const define = (local, global, fields) => {
    u8(0x40 | local), u8(0), u8(0), u16(global), u8(fields.length)
    fields.forEach(([n, size, type]) => (u8(n), u8(size), u8(type)))
  }
  define(0, 20, [[253, 4, 0x86], [0, 4, 0x85], [1, 4, 0x85], [2, 2, 0x84]])
  const semi = (deg) => Math.round((deg * 2 ** 31) / 180)
  for (const p of points) u8(0), u32(p.t / 1000 - 631_065_600), u32(semi(p.lat)), u32(semi(p.lon)), u16(Math.round((p.ele + 500) * 5))
  define(1, 18, [[5, 1, 0], [8, 4, 0x86], [9, 4, 0x86], [22, 2, 0x84]])
  u8(1), u8(sport), u32(600_000), u32(180_500), u16(31)
  const body = Uint8Array.from(b)
  const head = new DataView(new ArrayBuffer(14))
  head.setUint8(0, 14)
  head.setUint32(4, body.length, true)
  ;[...'.FIT'].forEach((c, i) => head.setUint8(8 + i, c.charCodeAt(0)))
  return Buffer.concat([Buffer.from(head.buffer), body, Buffer.alloc(2)])
}

function zip(entries) {
  const parts = []
  const central = []
  let at = 0
  for (const [name, raw] of entries) {
    const data = Buffer.from(raw)
    const packed = deflateRawSync(data)
    const n = Buffer.from(name)
    const common = Buffer.alloc(26)
    common.writeUInt16LE(20, 0), common.writeUInt16LE(8, 4), common.writeUInt32LE(crc32(data), 10)
    common.writeUInt32LE(packed.length, 14), common.writeUInt32LE(data.length, 18), common.writeUInt16LE(n.length, 22)
    parts.push(Buffer.from('504b0304', 'hex'), common, n, packed)
    const tail = Buffer.alloc(14)
    tail.writeUInt32LE(at, 10)
    central.push(Buffer.from('504b01021400', 'hex'), common, tail, n)
    at += 30 + n.length + packed.length
  }
  const dir = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0), end.writeUInt16LE(entries.length, 8), end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(dir.length, 12), end.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, dir, end])
}

describe('les anciennes sorties', () => {
  beforeAll(() => vi.stubGlobal('Blob', NodeBlob))

  const juste = (run) => {
    expect(run.actual_distance_m / 1800).toBeCloseTo(1, 1)
    // La minute d'arrêt n'entre pas dans le temps couru.
    expect(Math.abs(run.actual_duration_s - 600)).toBeLessThan(5)
    expect(run.ranAt).toBe(iso(T0 + 659_000))
    expect(run.track.length).toBe(run.track_t.length)
    expect(run.track[0]).toEqual([6.12, 45.9])
    expect(Math.abs(run.actual_ascent_m - 30)).toBeLessThan(4)
    expect(run).toMatchObject({ free: true, old: true })
    // Un kilomètre à 3 m/s : 333 s, où qu'il commence.
    expect(Math.abs(run.bests[1] - 333)).toBeLessThan(4)
    expect(run.splits).toHaveLength(1)
  }

  it('lit un GPX, avec son nom', async () => {
    const { runs } = await readRuns([file('a.gpx', gpx())])
    juste(runs[0])
    expect(runs[0]).toMatchObject({ name: 'Tour du lac', sport: 'run' })
  })

  it('lit un TCX et le fichier d’une montre, compressés ou non', async () => {
    const { runs } = await readRuns([file('b.tcx.gz', gzipSync(tcx))])
    juste(runs[0])
    expect(runs[0].sport).toBe('bike')
    const montre = await readRuns([file('c.FIT', fit())])
    juste(montre.runs[0])
    expect(montre.runs[0].name).toMatch(/^Course /)
    // La distance de la montre, plutôt que celle qu'on recompte.
    expect(montre.runs[0]).toMatchObject({ sport: 'run', actual_distance_m: 1805, actual_ascent_m: 31 })
  })

  it('lit une archive entière d’un coup, et dit ce qu’elle laisse', async () => {
    const lot = zip([
      ['activities/1.gpx', gpx({ shift: -864e5 })],
      ['activities/2.fit.gz', gzipSync(fit())],
      ['activities/double.gpx', gpx()],
      ['activities/3.gpx', gpx({ type: 'hiking', shift: -5 * 864e5 })],
      ['activities/abime.gpx', '<gpx><trk>'],
      ['photos/moi.jpg', 'x'],
    ])
    const vu = vi.fn()
    const { runs, same, others, unread } = await readRuns([file('export.zip', lot)], [], vu)
    expect(runs.map((r) => r.ranAt)).toEqual([iso(T0 + 659_000), iso(T0 + 659_000 - 864e5)])
    expect({ same, others, unread }).toEqual({ same: 1, others: 1, unread: 1 })
    expect(vu).toHaveBeenLastCalledWith(5, 5)
  })

  // Un Mac glisse dans chaque archive une ombre de chaque fichier (« ._nom ») :
  // elles se comptaient comme autant de sorties illisibles.
  it('laisse de côté les ombres qu’un Mac ajoute aux archives', async () => {
    const lot = zip([['1.gpx', gpx()], ['__MACOSX/._1.gpx', 'Mac OS X'], ['._2.gpx', 'Mac OS X']])
    const { runs, unread } = await readRuns([file('export.zip', lot)])
    expect(runs).toHaveLength(1)
    expect(unread).toBe(0)
  })

  it('ne reprend pas une sortie déjà dans Lacet', async () => {
    const { runs, same } = await readRuns([file('a.gpx', gpx())], [{ ranAt: iso(T0 + 700_000) }])
    expect(runs).toEqual([])
    expect(same).toBe(1)
  })

  it('sans activité écrite, la devine à la vitesse', async () => {
    expect((await readRuns([file('a.gpx', gpx({ type: null }))])).runs[0].sport).toBe('run')
  })

  it('un parcours sans heures n’est pas une sortie', async () => {
    const sans = gpx().replace(/<time>[^<]*<\/time>/g, '')
    expect(await readRuns([file('a.gpx', sans)])).toMatchObject({ runs: [], unread: 1 })
  })
})
