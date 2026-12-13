/**
 * Combien de vraies boucles entières, différentes, la recherche rend-elle ?
 *
 * Lance `planLoops` hors ligne sur les rues d'Alsace livrées
 * (`frontend/public/region/`), depuis quatre départs autour de Soultz et de
 * Guebwiller, à 5, 9 et 15 km, 8 et 12 propositions, Plat et Vallonné, mode Sûr
 * et Standard — et relève, par recherche : boucles entières rendues, tours,
 * quasi-doublons écartés, candidats bruts, temps de calcul.
 *
 * Le relief de la zone vient de l'IGN, demandé une fois puis gardé dans
 * `scripts/.cache/` : sans lui, Plat et Vallonné traceraient les mêmes
 * polygones. Le profil des boucles retenues est lu sur cette même grille, et
 * non redemandé point par point : il ne sert ici qu'à les ranger.
 *
 *   (cd frontend && npx vite-node scripts/measure_loops.mjs)
 *   … -- --region <dossier des tuiles> --out mesure.json --only soultz --heading
 *
 * `--seed` mesure deux recherches identiques qui se suivent, comme dans l'app :
 * chacune sa graine, la seconde connaissant les boucles montrées par la première
 * (`familiar`). Combien de boucles neuves, la première changée ou non, et ce que
 * ça coûte en note. `--forms` demande chaque forme et compte les
 * propositions, celles hors de la forme, les refus, les rues que deux propositions
 * partagent, et jusqu'où l'on s'éloigne du départ.
 *
 * `--climb` mesure plutôt le D+ visé (« environ 150 m ») : combien de boucles
 * tombent à ±20 % du D+ demandé, avec la préférence la plus proche (Plat,
 * Vallonné, Côtes) puis avec le D+ lui-même. Le dénivelé y est celui de l'app,
 * sur l'altitude IGN fine, gardée dans `scripts/.cache/elevation.json`.
 *
 * Les budgets de temps de la recherche sont pensés pour l'iPhone, un peu plus
 * de deux fois plus lent qu'un PC de bureau (`docs/performances.md`) : ils sont
 * divisés par `--ratio` (2,2 par défaut), pour que le PC s'arrête là où
 * l'appareil s'arrêterait.
 *
 * Hors du code livré : rien ici n'est importé par l'app.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { clipToDisk, emptyExtract, mergeExtracts } from '../src/engine/extract'
import { buildGraph } from '../src/engine/graph'
import { deriveLevel, detailLevel, tilesFor } from '../src/engine/overpass'
import { fromRegionTile } from '../src/engine/region'
import { Terrain, fetchMany } from '../src/engine/environment'
import { SETTINGS, WIDEN_BUDGET_MS, graphRequest, planLoops } from '../src/engine/service'
import { bearingGap, HEADING_WINDOW_DEG } from '../src/engine/loops'
import { haversineM } from '../src/engine/geo'

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const option = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
const flag = (name) => args.includes(`--${name}`)

const REGION = resolve(option('region', join(here, '..', 'public', 'region')))
const CACHE = join(here, '.cache')
const OUT = option('out')
const RATIO = Number(option('ratio', 2.2))

const STARTS = {
  // Rue des Primevères : le départ des mesures de `generation.md`.
  soultz: { lat: 47.8915, lon: 7.2289 },
  guebwiller: { lat: 47.9097, lon: 7.2106 },
  // Dans la vallée de la Lauch : le réseau s'étire entre deux versants.
  buhl: { lat: 47.928, lon: 7.1835 },
  // En plaine, à l'est : des chemins agricoles, la Lauch.
  issenheim: { lat: 47.903, lon: 7.251 },
}
const DISTANCES = [5, 9, 15]
const LIMITS = [8, 12]
const ELEVATIONS = ['flat', 'rolling']
const SAFETIES = ['safe', 'standard']

if (!existsSync(join(REGION, 'index.json'))) {
  console.error(`Pas de carte régionale dans ${REGION} — passe --region <dossier>.`)
  process.exit(1)
}
const index = JSON.parse(readFileSync(join(REGION, 'index.json'), 'utf8'))
const shipped = new Set(index.tiles)

// --- les rues : comme `fetchArea`, mais seulement depuis la carte livrée -------

const tileCache = new Map()
function regionExtract(ix, iy) {
  const key = `${ix}_${iy}`
  if (!shipped.has(key)) return null
  if (!tileCache.has(key)) tileCache.set(key, fromRegionTile(JSON.parse(readFileSync(join(REGION, `${key}.json`), 'utf8'))))
  return tileCache.get(key)
}

const graphs = new Map()
function graphFor(a) {
  const key = `${a.lat},${a.lon},${a.radiusM},${detailLevel(a.targetM)},${a.allowTrail}`
  if (!graphs.has(key)) {
    const level = detailLevel(a.targetM)
    const tiles = tilesFor(a.lat, a.lon, a.radiusM)
    const missing = tiles.filter(([ix, iy]) => !shipped.has(`${ix}_${iy}`)).length
    const parts = tiles.map(([ix, iy]) => {
      const extract = regionExtract(ix, iy)
      return extract ? deriveLevel(extract, level) : emptyExtract()
    })
    const extract = clipToDisk(mergeExtracts(parts), a.lon, a.lat, a.radiusM)
    graphs.set(key, { graph: buildGraph(extract, { allowTrail: a.allowTrail, sport: a.sport }), missing })
  }
  return graphs.get(key)
}

// --- le relief : demandé une fois, gardé sur le disque -------------------------

mkdirSync(CACHE, { recursive: true })
const terrainFile = join(CACHE, 'terrain.json')
const terrainStore = existsSync(terrainFile) ? JSON.parse(readFileSync(terrainFile, 'utf8')) : {}

async function terrainFor(lat, lon, radiusM) {
  const grid = new Terrain(lat, lon, radiusM)
  const key = `${lat},${lon},${radiusM}`
  if (!terrainStore[key]) {
    const [relief] = await fetchMany([grid.points()])
    if (!relief?.values?.length) throw new Error(`Relief indisponible pour ${key}`)
    terrainStore[key] = relief.values
    writeFileSync(terrainFile, JSON.stringify(terrainStore))
  }
  grid.values = terrainStore[key]
  return grid
}

/** `fetchElevations` hors ligne : la grille de la zone, puis des lectures dessus. */
function offlineElevations(grid) {
  const gridPoints = grid.points()
  return async (routes) =>
    routes.map((coords) => {
      if (coords.length === gridPoints.length && coords[0][0] === gridPoints[0][0] && coords[0][1] === gridPoints[0][1]) {
        return { values: grid.values, coarse: false }
      }
      return { values: coords.map(([x, y]) => grid.at(x, y)), coarse: false }
    })
}

/**
 * `fetchElevations` réel, l'altitude IGN de chaque point, gardée sur le disque
 * au cent-millième de degré comme dans l'app : le D+ qu'on compte est celui
 * que l'app annoncerait. La grille de la zone, elle, reste celle du cache.
 */
const fineFile = join(CACHE, 'elevation.json')
const fineStore = existsSync(fineFile) ? JSON.parse(readFileSync(fineFile, 'utf8')) : {}
const fineKey = ([x, y]) => `${x.toFixed(5)},${y.toFixed(5)}`
function fineElevations(grid) {
  const terrain = offlineElevations(grid)
  return async (routes) => {
    if (routes.length === 1 && routes[0].length === grid.points().length) return terrain(routes)
    const unknown = [...new Set(routes.flat().map(fineKey))].filter((k) => !(k in fineStore))
    if (unknown.length) {
      const [relief] = await fetchMany([unknown.map((k) => k.split(',').map(Number))])
      if (!relief?.values?.length) throw new Error('Altitude IGN indisponible')
      unknown.forEach((k, i) => {
        fineStore[k] = relief.values[i]
      })
      writeFileSync(fineFile, JSON.stringify(fineStore))
    }
    return routes.map((coords) => ({ values: coords.map((c) => fineStore[fineKey(c)]), coarse: false }))
  }
}

// --- une recherche -------------------------------------------------------------

async function run(name, distanceKm, limit, elevation, safety, extra = {}, keep = false) {
  const { lat, lon } = STARTS[name]
  const input = { lat, lon, distance_km: distanceKm, limit, elevation, safety, time_of_day: 'day', ...extra }
  const a = graphRequest(input)
  const { graph, missing } = graphFor(a)
  const grid = await terrainFor(lat, lon, a.radiusM)
  let raw = 0
  let duplicates = 0
  const t0 = performance.now()
  const result = await planLoops(input, {
    loadGraph: async () => graph,
    fetchElevations: flag('climb') || flag('hint') ? fineElevations(grid) : offlineElevations(grid),
    wind: async () => null,
    settings: { ...SETTINGS, widenBudgetMs: WIDEN_BUDGET_MS / RATIO },
    trace: {
      raw: (_s, _t, batch) => {
        raw += batch.length
      },
      duplicate: () => {
        duplicates += 1
      },

    },
  })
  const seconds = (performance.now() - t0) / 1000
  const whole = result.routes.filter((r) => r.laps === 1)
  const grades = { A: 0, B: 0, C: 0 }
  for (const r of whole) grades[r.safety.grade] += 1
  return {
    name, distanceKm, limit, elevation, safety, ...extra,
    routes: result.routes.length,
    whole: whole.length,
    laps: result.routes.length - whole.length,
    grades,
    duplicates,
    eights: result.routes.filter((r) => r.figure_eight).length,
    raw,
    seconds: Math.round(seconds * 100) / 100,
    relaxed: Boolean(result.meta.relaxed),
    headingMissed: result.meta.heading_missed ?? null,
    missingTiles: missing,
    bearings: whole.map((r) => r.bearing),
    shapes: whole.map((r) => r.shape),
    ascents: result.routes.map((r) => r.ascent_m),
    routeGrades: result.routes.map((r) => r.safety.grade),
    message: result.meta.message ?? null,
    full: keep ? result.routes : undefined,
  }
}

// --- deux recherches qui se suivent ------------------------------------------------

if (flag('seed')) {
  const { familiarTo, traceOf } = await import('../src/knownRoutes.js')
  const traces = (row) => row.full.map((r) => traceOf(r.geometry, r.distance_m))
  const fresh = (row, before) => row.full.filter((r) => !familiarTo(r.geometry, traces(before))).length
  const mean = (row) => row.full.reduce((t, r) => t + r.score, 0) / Math.max(1, row.full.length)
  const a = (row) => row.routeGrades.filter((g) => g === 'A').length
  const lines = []
  let k = 0
  for (const name of option('only')?.split(',') ?? Object.keys(STARTS)) {
    for (const km of DISTANCES) {
      k += 1
      const base = await run(name, km, 5, 'rolling', 'safe', {}, true)
      const first = await run(name, km, 5, 'rolling', 'safe', { seed: 1000 + k }, true)
      const alone = await run(name, km, 5, 'rolling', 'safe', { seed: 2000 + k }, true)
      const second = await run(name, km, 5, 'rolling', 'safe', { seed: 2000 + k, familiar: traces(first) }, true)
      const row = {
        name, km,
        routes: [base.routes, first.routes, second.routes],
        // Les boucles de la seconde recherche qu'on n'a pas vues à la première.
        freshAlone: fresh(alone, first),
        fresh: fresh(second, first),
        firstAgain: familiarTo(second.full[0].geometry, traces(first)),
        // La même boucle en tête que la fois d'avant.
        sameFirst: familiarTo(second.full[0].geometry, [traces(first)[0]]),
        sameOrder: second.full.every((r, i) => first.full[i] && familiarTo(r.geometry, [traces(first)[i]])),
        score: [mean(base), mean(first), mean(second)],
        a: [a(base), a(first), a(second)],
        whole: [base.whole, first.whole, second.whole],
        seconds: [base.seconds, first.seconds, second.seconds],
      }
      lines.push(row)
      process.stderr.write(
        `${name} ${km} km : ${row.fresh}/${second.routes} neuves (${row.freshAlone} sans mémoire), 1re ${row.firstAgain ? 'déjà vue' : 'neuve'}, ` +
          `note ${row.score.map((x) => x.toFixed(3)).join(' → ')}, A ${row.a.join(' → ')}
`,
      )
    }
  }
  const total = (key, i) => lines.reduce((t, r) => t + (i === undefined ? Number(r[key]) : r[key][i]), 0)
  const n = lines.length
  console.log('\n| | Sans graine | 1ʳᵉ recherche | 2ᵉ recherche |')
  console.log('|---|---|---|---|')
  console.log(`| Propositions | ${total('routes', 0)} | ${total('routes', 1)} | ${total('routes', 2)} |`)
  console.log(`| … boucles entières | ${total('whole', 0)} | ${total('whole', 1)} | ${total('whole', 2)} |`)
  console.log(`| … notées A | ${total('a', 0)} | ${total('a', 1)} | ${total('a', 2)} |`)
  console.log(`| Note moyenne | ${(total('score', 0) / n).toFixed(3)} | ${(total('score', 1) / n).toFixed(3)} | ${(total('score', 2) / n).toFixed(3)} |`)
  console.log(`\nBoucles neuves à la 2ᵉ recherche : ${total('fresh')} / ${total('routes', 2)} (graine seule : ${total('freshAlone')}) ; ` +
    `première proposition déjà vue : ${total('firstAgain')} / ${n}, la même qu'avant : ${total('sameFirst')} / ${n} ; liste identique dans le même ordre : ${total('sameOrder')} / ${n}.`)
  if (OUT) writeFileSync(OUT, JSON.stringify(lines, null, 1))
  process.exit(0)
}

// --- la forme demandée -------------------------------------------------------------

if (flag('forms')) {
  const FORMS = [{ form: 'auto' }, { form: 'loop' }, { form: 'stretched' }, { form: 'eight' }, { form: 'clover' }, { form: 'laps', laps: 2 }, { form: 'laps', laps: 3 }]
  const LIMIT = Number(option('limit', 8))
  const fits = (r, f) =>
    f.form === 'auto' ? true
    : f.form === 'loop' || f.form === 'stretched' ? r.laps === 1
    : f.form === 'laps' ? r.laps === f.laps && !r.figure_eight
    : r.figure_eight && r.laps === (f.form === 'clover' ? 3 : 2)
  // La part d'une proposition déjà dans la plus ressemblante des autres : ce que
  // l'on perd à choisir l'une plutôt que l'autre.
  const shared = (routes) => {
    const keys = routes.map((r) => new Set(r.geometry.map((p) => p.slice(0, 2).join())))
    return routes.map((r, i) =>
      Math.max(0, ...keys.map((k, j) => (j === i ? 0 : r.geometry.filter((p) => k.has(p.slice(0, 2).join())).length / r.geometry.length))),
    )
  }
  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
  console.log('\n| Forme | Recherches servies | Propositions | Hors forme | Refus annoncés | Rues communes | Écart de distance | Portée | A | Note | Plus lente |')
  console.log('|---|---|---|---|---|---|---|---|---|---|---|')
  for (const f of FORMS) {
    let served = 0, routes = 0, outside = 0, refused = 0, total = 0, slowest = 0, good = 0
    const common = [], off = [], reach = [], score = []
    for (const name of option('only')?.split(',') ?? Object.keys(STARTS)) {
      for (const km of DISTANCES) {
        total += 1
        try {
          const row = await run(name, km, LIMIT, 'rolling', 'safe', f, true)
          routes += row.routes
          outside += row.full.filter((r) => !fits(r, f)).length
          common.push(...shared(row.full))
          off.push(...row.full.map((r) => Math.abs(r.distance_m / (km * 1000) - 1)))
          reach.push(...row.full.map((r) => Math.max(...r.geometry.map((p) => haversineM(r.geometry[0], p))) / r.distance_m))
          score.push(...row.full.map((r) => r.score))
          good += row.full.filter((r) => r.safety.grade === 'A').length
          slowest = Math.max(slowest, row.seconds)
          if (row.routes) served += 1
          else if (row.message) refused += 1
        } catch (err) {
          refused += 1
          process.stderr.write(`${name} ${km} km ${JSON.stringify(f)} : ${err.message}
`)
        }
      }
    }
    console.log(`| ${f.form}${f.laps ? ` ×${f.laps}` : ''} | ${served} / ${total} | ${routes} | ${outside} | ${refused} | ${Math.round(mean(common) * 100)} % | ${(mean(off) * 100).toFixed(1)} % | ${mean(reach).toFixed(2)} | ${good} | ${mean(score).toFixed(2)} | ${slowest} s |`)
  }
  process.exit(0)
}

// --- « environ 150 m » -------------------------------------------------------------

if (flag('climb')) {
  // Des D+ ronds, comme on les tape, de la plaine aux Vosges.
  const CLIMBS = { 5: [25, 50, 75, 100, 150], 9: [40, 75, 110, 150, 225, 300], 15: [60, 120, 180, 250, 375, 500] }
  // Les cibles de `ELEVATION_TARGET_PER_KM` : avant, on prenait la plus proche.
  const PRESETS = { flat: 3, rolling: 10, hilly: 22 }
  const nearest = (perKm) =>
    Object.keys(PRESETS).reduce((a, b) => (Math.abs(PRESETS[b] - perKm) < Math.abs(PRESETS[a] - perKm) ? b : a))
  const near = (ascent, climb) => ascent !== null && Math.abs(ascent - climb) <= 0.2 * climb
  const presetRuns = new Map()
  const cases = []
  for (const name of option('only')?.split(',') ?? Object.keys(STARTS)) {
    for (const [km, climbs] of Object.entries(CLIMBS)) {
      for (const climb of climbs) {
        const preset = nearest(climb / km)
        const key = `${name},${km},${preset}`
        if (!presetRuns.has(key)) presetRuns.set(key, await run(name, Number(km), 8, preset, 'safe'))
        const before = presetRuns.get(key)
        const after = await run(name, Number(km), 8, preset, 'safe', { climb_m: climb })
        const tally = (row) => ({
          near: row.ascents.filter((z) => near(z, climb)).length,
          first: near(row.ascents[0] ?? null, climb),
          routes: row.routes,
          a: row.routeGrades.filter((g) => g === 'A').length,
          seconds: row.seconds,
        })
        cases.push({ name, km: Number(km), climb, preset, before: tally(before), after: tally(after) })
        process.stderr.write(
          `${name} ${km} km ${climb} m (${preset}) : ±20 % ${tally(before).near} → ${tally(after).near} / 8, ` +
            `A ${tally(before).a} → ${tally(after).a}, D+ ${after.ascents.join(' ')}\n`,
        )
      }
    }
  }
  const add = (g, side, key) => g.reduce((t, c) => t + Number(c[side][key]), 0)
  const line = (label, g) =>
    `| ${label} | ${add(g, 'before', 'near')} / ${add(g, 'before', 'routes')} | ${add(g, 'after', 'near')} / ${add(g, 'after', 'routes')} | ` +
    `${add(g, 'before', 'first')} → ${add(g, 'after', 'first')} / ${g.length} | ${add(g, 'before', 'a')} → ${add(g, 'after', 'a')} |`
  console.log('\n| Demande | Boucles à ±20 %, avant | Après | 1ʳᵉ proposition à ±20 % | Notées A |')
  console.log('|---|---|---|---|---|')
  for (const [km, climbs] of Object.entries(CLIMBS)) {
    for (const climb of climbs) console.log(line(`${km} km, ${climb} m`, cases.filter((c) => c.km === Number(km) && c.climb === climb)))
  }
  for (const name of new Set(cases.map((c) => c.name))) console.log(line(name, cases.filter((c) => c.name === name)))
  console.log(line('Total', cases))
  if (OUT) writeFileSync(OUT, JSON.stringify(cases, null, 1))
  process.exit(0)
}

// --- le badge de relief ------------------------------------------------------------

// `--hint` : le D+ que le badge croit possible autour du départ (`reliefHint`, lu
// sur les tuiles terrarium), face à celui des boucles que Plat, Vallonné et Côtes
// rendent vraiment. C'est sur cette mesure que se calent les seuils de
// `reliefBadge` (`explain.js`).
if (flag('hint')) {
  const { terrariumGrid, terrariumPixel, terrainTileUrl, reachableClimbPerKm, TERRAIN_ZOOM } = await import(
    '../src/engine/environment'
  )
  // Plus loin dans les Vosges, et en pleine plaine : les deux bouts de l'échelle.
  Object.assign(STARTS, {
    lautenbach: { lat: 47.9405, lon: 7.1555 },
    rouffach: { lat: 47.9585, lon: 7.3005 },
    ensisheim: { lat: 47.8655, lon: 7.3525 },
  })
  const grids = new Map()
  async function load(tx, ty) {
    const url = terrainTileUrl(tx, ty)
    if (grids.has(url)) return
    const file = join(CACHE, `terrarium-${TERRAIN_ZOOM}-${tx}-${ty}.png`)
    if (!existsSync(file)) {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`${url} : ${res.status}`)
      writeFileSync(file, Buffer.from(await res.arrayBuffer()))
    }
    grids.set(url, await terrariumGrid(new Uint8Array(readFileSync(file))))
  }
  const pixelAt = (x, y) => {
    const tx = Math.floor(x / 256)
    const ty = Math.floor(y / 256)
    const grid = grids.get(terrainTileUrl(tx, ty))
    return grid ? grid[(y - ty * 256) * 256 + (x - tx * 256)] : null
  }
  const rows = []
  for (const name of option('only')?.split(',') ?? Object.keys(STARTS)) {
    const { lat, lon } = STARTS[name]
    for (const km of [5, 10, 15]) {
      const radius = Math.max(500, (km * 1000) / 2)
      const dLat = radius / 111_320
      const dLon = radius / (111_320 * Math.cos((lat * Math.PI) / 180))
      const [x0, y0] = terrariumPixel(lon - dLon, lat + dLat)
      const [x1, y1] = terrariumPixel(lon + dLon, lat - dLat)
      for (let tx = Math.floor(x0 / 256); tx <= Math.floor(x1 / 256); tx += 1) {
        for (let ty = Math.floor(y0 / 256); ty <= Math.floor(y1 / 256); ty += 1) await load(tx, ty)
      }
      const hint = reachableClimbPerKm(lat, lon, km, pixelAt)
      const perKm = {}
      for (const elevation of ['flat', 'rolling', 'hilly']) {
        const row = await run(name, km, 8, elevation, 'standard')
        perKm[elevation] = row.ascents.filter((z) => z != null).map((z) => Math.round((10 * z) / km) / 10)
      }
      rows.push({ name, km, hint, ...perKm })
      process.stderr.write(
        `${name} ${km} km : badge ${hint} m/km | plat ${perKm.flat.join(' ')} | vallonné ${perKm.rolling.join(' ')} | côtes ${perKm.hilly.join(' ')}\n`,
      )
    }
  }
  if (OUT) writeFileSync(OUT, JSON.stringify(rows, null, 1))
  process.exit(0)
}

// --- le tableau ------------------------------------------------------------------

const only = option('only')
const names = only ? only.split(',') : Object.keys(STARTS)
const rows = []
for (const name of names) {
  for (const distanceKm of DISTANCES) {
    for (const elevation of ELEVATIONS) {
      for (const safety of SAFETIES) {
        for (const limit of LIMITS) {
          const row = await run(name, distanceKm, limit, elevation, safety)
          rows.push(row)
          process.stderr.write(
            `${name} ${distanceKm} km ${elevation} ${safety} ×${limit} : ${row.whole} entières, ${row.laps} tours, ` +
              `${row.duplicates} doublons, ${row.raw} bruts, ${row.seconds} s` +
              `${row.missingTiles ? ` (${row.missingTiles} tuiles hors carte)` : ''}\n`,
          )
        }
      }
    }
  }
}

const sum = (list, key) => list.reduce((t, r) => t + (typeof key === 'function' ? key(r) : r[key]), 0)
const median = (values) => {
  const s = [...values].sort((x, y) => x - y)
  return s.length ? s[Math.floor(s.length / 2)] : 0
}
const fmt = (n) => String(n).replace('.', ',')

console.log('\n| Distance, propositions | Entières | Tours | Doublons écartés | Bruts | A / B / C | Temps médian (max) |')
console.log('|---|---|---|---|---|---|---|')
for (const distanceKm of DISTANCES) {
  for (const limit of LIMITS) {
    const g = rows.filter((r) => r.distanceKm === distanceKm && r.limit === limit)
    if (!g.length) continue
    const asked = g.length * limit
    console.log(
      `| ${distanceKm} km, ${limit} | ${sum(g, 'whole')} / ${asked} | ${sum(g, 'laps')} | ${sum(g, 'duplicates')} | ${sum(g, 'raw')} | ` +
        `${sum(g, (r) => r.grades.A)} / ${sum(g, (r) => r.grades.B)} / ${sum(g, (r) => r.grades.C)} | ` +
        `${fmt(median(g.map((r) => r.seconds)).toFixed(2))} s (${fmt(Math.max(...g.map((r) => r.seconds)).toFixed(2))} s) |`,
    )
  }
}
console.log('\n| Départ | Entières | Tours | Recherches complètes en entières |')
console.log('|---|---|---|---|')
for (const name of names) {
  const g = rows.filter((r) => r.name === name)
  console.log(`| ${name} | ${sum(g, 'whole')} / ${sum(g, 'limit')} | ${sum(g, 'laps')} | ${g.filter((r) => r.whole >= r.limit).length} / ${g.length} |`)
}
console.log(
  `\nTotal : ${sum(rows, 'whole')} entières / ${sum(rows, 'limit')} demandées, ${sum(rows, 'laps')} tours dont ${sum(rows, 'eights')} « 8 », ` +
    `${sum(rows, 'duplicates')} doublons, temps médian ${fmt(median(rows.map((r) => r.seconds)).toFixed(2))} s, ` +
    `max ${fmt(Math.max(...rows.map((r) => r.seconds)).toFixed(2))} s, ${rows.filter((r) => r.relaxed).length} repli(s) Standard.`,
)

// « Partir vers… » : chaque direction rend ses boucles, toutes de son côté.
if (flag('heading')) {
  console.log('\n| Départ, cap | Entières | Tours | Hors fenêtre | Repli |')
  console.log('|---|---|---|---|---|')
  for (const name of names) {
    for (const heading of [0, 90, 180, 270]) {
      const row = await run(name, 9, 8, 'flat', 'safe', { heading })
      const outside = row.bearings.filter((b) => bearingGap(b, heading) > HEADING_WINDOW_DEG).length
      console.log(`| ${name}, ${heading}° | ${row.whole} | ${row.laps} | ${outside} | ${row.headingMissed ? `rien vers le ${row.headingMissed}` : row.relaxed ? 'Standard' : ''} |`)
    }
  }
}

if (OUT) writeFileSync(OUT, JSON.stringify(rows, null, 1))
