/**
 * Les notes A et B tiennent-elles hors de France ?
 *
 * Cherche de vraies boucles dans une ville et des campagnes de chaque pays de la
 * zone de lancement, sur les archives de `lacet-data`, puis relit les
 * étiquettes OpenStreetMap brutes de chaque rue empruntée : sur quoi la note
 * repose-t-elle, et qu'est-ce qu'elle n'a pas vu ?
 *
 *   (cd frontend && npx vite-node scripts/measure_grades.mjs)
 *   … -- --only be --out mesure.json
 *
 * Les plages d'octets lues sont gardées dans `scripts/.cache/packs/`. Sans
 * relief : il ne change pas la note. Hors du code livré.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fetchArchived, setArchiveSources } from '../src/engine/archive'
import { clipToDisk, mergeExtracts } from '../src/engine/extract'
import { buildGraph } from '../src/engine/graph'
import { deriveLevel, detailLevel, tilesFor } from '../src/engine/overpass'
import { planLoops } from '../src/engine/service'

const CACHE = join(dirname(fileURLToPath(import.meta.url)), '.cache', 'packs')
mkdirSync(CACHE, { recursive: true })
setArchiveSources(['https://raw.githubusercontent.com/ImShimao/lacet-data/main/packs'])

const args = process.argv.slice(2)
const option = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : null)

// Une ville moyenne, puis deux villages par pays (un en plaine, un en relief
// quand le pays en a) ; la France sert de témoin.
const STARTS = {
  fr: { Colmar: [48.0794, 7.3585], Meursault: [46.9775, 4.7696], Lautenbach: [47.9405, 7.1555] },
  be: { Gand: [51.0543, 3.7174], 'Zomergem (Flandre)': [51.1197, 3.5622], 'Durbuy (Wallonie)': [50.3529, 5.4563] },
  lu: { Luxembourg: [49.6116, 6.1319], Vianden: [49.9349, 6.2076], Redange: [49.7653, 5.8894] },
  nl: { Utrecht: [52.0907, 5.1214], Ootmarsum: [52.4079, 6.9014], Middenbeemster: [52.5486, 4.9122] },
  ch: { Berne: [46.948, 7.4474], 'Trub (Emmental)': [46.9419, 7.8786], Zermatt: [46.0207, 7.7491] },
  de: { Fribourg: [47.9959, 7.8522], 'Uelzen-Suderburg': [52.8958, 10.4456], Berchtesgaden: [47.6302, 13.0042], Leipzig: [51.3397, 12.3731] },
  at: { Graz: [47.0707, 15.4395], Retz: [48.7569, 15.9539], 'Ramsau am Dachstein': [47.4203, 13.6535] },
  it: { Parme: [44.8015, 10.3279], Montalcino: [43.0575, 11.4905], "Cortina d'Ampezzo": [46.5405, 12.1357], Locorotondo: [40.7556, 17.3266] },
  es: { Valladolid: [41.6523, -4.7245], 'Almagro (Manche)': [38.8889, -3.7117], 'Lalín (Galice)': [42.6617, -8.1108] },
  pt: { Braga: [41.5454, -8.4265], 'Estremoz (Alentejo)': [38.8443, -7.5857], 'Ponte de Lima': [41.7671, -8.5838] },
  ad: { 'Andorre-la-Vieille': [42.5063, 1.5218] },
}
const SEARCHES = [
  { sport: 'run', distance_km: 5 },
  { sport: 'run', distance_km: 10 },
  { sport: 'run', distance_km: 16 },
  { sport: 'bike', distance_km: 30 },
]

/** `fetch`, chaque plage d'octets gardée sur le disque. */
async function cachedFetch(url, options = {}) {
  const file = join(CACHE, createHash('sha1').update(`${url} ${options.headers?.Range}`).digest('hex'))
  if (!existsSync(file)) {
    const response = await fetch(url, { headers: options.headers })
    if (response.status !== 206) return response
    writeFileSync(file, Buffer.from(await response.arrayBuffer()))
  }
  return new Response(readFileSync(file), { status: 206 })
}

const FOOTWAYS = new Set(['footway', 'path', 'pedestrian', 'steps', 'bridleway', 'living_street', 'track', 'cycleway'])
const absent = (v) => v === 'no' || v === 'none'

/** Ce que la note n'a pas vu, rue par rue : `[doute, vrai ou faux]`. */
function doubts(tags, s, sport) {
  const road = !FOOTWAYS.has(tags.highway)
  const noted = s.level === 'risk'
  const hint = [tags['maxspeed:type'], tags['source:maxspeed'], tags['zone:traffic']].find((v) => /:/.test(v ?? ''))
  const bare = road && s.separation < 1.5
  return {
    'voie de bus, via ferrata': ['busway', 'via_ferrata', 'ladder'].includes(tags.highway),
    'route à accès réglementé': tags.motorroad === 'yes',
    'piéton ou vélo renvoyé à côté': tags[sport === 'bike' ? 'bicycle' : 'foot'] === 'use_sidepath',
    'nue à 70-79 km/h': bare && !noted && s.speedKmh >= 70 && sport === 'run',
    'nue à 60-69 km/h, vitesse lue': bare && !noted && Boolean(tags.maxspeed) && s.speedKmh >= 60 && s.speedKmh < 70 && sport === 'run',
    'communale à 60 supposés': bare && tags.highway === 'unclassified' && !tags.maxspeed && s.speedKmh === 60,
    'grande route ramenée à 50': road && ['primary', 'secondary', 'tertiary'].includes(tags.highway) && !tags.maxspeed && s.inBuiltup && !noted,
    'limite écrite ailleurs, ignorée': road && !tags.maxspeed && Boolean(hint),
    'dont hors agglomération': road && !tags.maxspeed && /rural/i.test(hint ?? ''),
    'trottoir nié, cru probable': s.inferred && s.separation > 0 && ['both', 'left', 'right'].some((k) => absent(tags[`sidewalk:${k}`])),
    'maxspeed illisible': Boolean(tags.maxspeed) && road && !/^\s*\d/.test(tags.maxspeed),
  }
}

const rows = []
for (const [country, starts] of Object.entries(STARTS)) {
  if (option('only') && !option('only').split(',').includes(country)) continue
  for (const [name, [lat, lon]] of Object.entries(starts)) {
    for (const search of SEARCHES) {
      const tagsOf = new Map()
      let kept = null
      let result
      try {
        result = await planLoops(
          { lat, lon, limit: 5, safety: 'safe', time_of_day: 'day', with_elevation: false, ...search },
          {
            wind: async () => null,
            loadGraph: async (a) => {
              const tiles = tilesFor(a.lat, a.lon, a.radiusM)
              const read = await fetchArchived(tiles, { fetchImpl: cachedFetch })
              if (read.size < tiles.length) process.stderr.write(`${name} : ${tiles.length - read.size} tuiles absentes sur ${tiles.length}\n`)
              const level = detailLevel(a.targetM)
              const extract = clipToDisk(mergeExtracts([...read.values()].map((t) => deriveLevel(t.extract, level))), a.lon, a.lat, a.radiusM)
              for (const way of extract.ways) tagsOf.set(way.id, way.tags)
              return buildGraph(extract, { allowTrail: a.allowTrail, sport: a.sport })
            },
            onReversible: (r) => {
              kept = r
            },
          },
        )
      } catch (err) {
        process.stderr.write(`${name} ${search.sport} ${search.distance_km} km : ${err.message}\n`)
        continue
      }
      result.routes.forEach((route, i) => {
        const { cand } = kept.routes[i]
        const metres = {}
        const ways = {}
        for (const e of cand.edges) {
          const tags = tagsOf.get(kept.graph.edgeWayId[e]) ?? {}
          for (const [label, yes] of Object.entries(doubts(tags, kept.graph.edgeSafety[e], search.sport))) {
            if (!yes) continue
            metres[label] = (metres[label] ?? 0) + kept.graph.edgeLen[e]
            ;(ways[label] ??= {})[kept.graph.edgeWayId[e]] = `${tags.highway} ${tags.maxspeed ?? '-'} ${tags['source:maxspeed'] ?? tags['maxspeed:type'] ?? ''}`
          }
        }
        rows.push({
          country, name, ...search, grade: route.safety.grade, relaxed: result.meta.relaxed,
          distance: route.distance_m, exposed: route.safety.exposed_m, crossings: route.safety.unprotected_crossings,
          inferred: route.safety.inferred_share, metres, ways,
        })
      })
      process.stderr.write(`${country} ${name} ${search.sport} ${search.distance_km} km : ${result.routes.map((r) => r.safety.grade).join('') || '—'}${result.meta.relaxed ? ' (repli)' : ''}\n`)
    }
  }
}

const LABELS = Object.keys(doubts({}, { separation: 0 }, 'run'))
for (const sport of ['run', 'bike']) {
  console.log(`\n${sport === 'run' ? 'À pied' : 'À vélo'} — mètres par kilomètre des boucles notées A\n`)
  console.log(`| Pays | A / B / C | ${LABELS.join(' | ')} |`)
  console.log(`|---|---|${LABELS.map(() => '---').join('|')}|`)
  for (const country of Object.keys(STARTS)) {
    const all = rows.filter((r) => r.country === country && r.sport === sport)
    const a = all.filter((r) => r.grade === 'A')
    if (!all.length) continue
    const km = a.reduce((t, r) => t + r.distance, 0) / 1000
    const per = (label) => (km ? (a.reduce((t, r) => t + (r.metres[label] ?? 0), 0) / km).toFixed(1).replace('.', ',') : '—')
    console.log(`| ${country} | ${['A', 'B', 'C'].map((g) => all.filter((r) => r.grade === g).length).join(' / ')} | ${LABELS.map(per).join(' | ')} |`)
  }
}
if (option('out')) writeFileSync(option('out'), JSON.stringify(rows))
