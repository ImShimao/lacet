import { describe, expect, it } from 'vitest'
import { emptyExtract, fromOverpass } from './extract'
import { haversineM } from './geo'
import { buildGraph } from './graph'
import { planWorkout } from './workout'
import { layOut, workoutParts } from './workoutParts'

/**
 * Une séance trouve son chemin : un bout sans voitures, plat, sans rien à
 * traverser, où tombent les parties rapides ; les demi-tours, eux, tombent
 * pendant les parties douces.
 *
 * Sur une ville inventée : des rues tous les deux cents mètres, et dehors une
 * piste plate au nord, une côte à l'est.
 */
const LAT = 47
const LON = 5
const M_LAT = 1 / 111_195
const M_LON = M_LAT / Math.cos((LAT * Math.PI) / 180)
const place = (x, y) => ({ lat: LAT + y * M_LAT, lon: LON + x * M_LON })

/** Des voies données en mètres depuis le départ ; deux points au même endroit sont le même carrefour. */
function town(ways) {
  const ids = new Map()
  const id = ([x, y]) => {
    const key = `${x},${y}`
    if (!ids.has(key)) ids.set(key, ids.size + 1)
    return ids.get(key)
  }
  const elements = ways.map(([tags, ...points], i) => ({
    type: 'way',
    id: i + 1,
    tags,
    nodes: points.map(id),
    geometry: points.map(([x, y]) => place(x, y)),
  }))
  return buildGraph(fromOverpass({ elements }, emptyExtract()), { sport: 'run' })
}

const street = (name) => ({ highway: 'residential', sidewalk: 'both', maxspeed: '30', name })
const line = (from, to, step) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step)
const cross = line(-1000, 1000, 200)
const streets = [
  ...cross.map((y) => [street(`Rue ${y}`), ...cross.map((x) => [x, y])]),
  ...cross.map((x) => [street(`Allée ${x}`), ...cross.map((y) => [x, y])]),
]
// La piste part du haut de la ville ; une rue la traverse à 1 200 m de là.
const track = [{ highway: 'cycleway', name: 'Voie verte' }, ...line(0, 1800, 100).map((x) => [x, 1000]).map(([x, y]) => (x ? [x, y + 60] : [x, y]))]
const crossing = [{ highway: 'tertiary', maxspeed: '50', name: 'Route du Pont' }, [1200, 1000], [1200, 1060], [1200, 1400]]
// Et la côte, de l'autre côté : 60 mètres de montée sur un kilomètre.
const hill = [{ highway: 'track', surface: 'gravel', name: 'Chemin du Haut' }, ...line(1000, 2000, 50).map((x) => [x, 0])]

const height = ([lon, lat]) => {
  const x = (lon - LON) / M_LON
  const y = (lat - LAT) / M_LAT
  return x > 1000 && Math.abs(y) < 40 ? 200 + (x - 1000) * 0.06 : 200
}
const deps = (graph, relief = height) => ({
  loadGraph: async () => graph,
  fetchElevations: async (routes) => routes.map((coords) => (relief ? { values: coords.map(relief), coarse: false } : null)),
  now: () => new Date('2026-06-15T10:00:00Z'),
})
const from = { lat: LAT, lon: LON, sport: 'run', pace_sec_per_km: 390 }
const eight = { kind: 'fast', parts: workoutParts({ kind: 'fast', n: 8, fast: { s: 60 }, slow: { s: 60 } }) }

describe('les parties d’une séance', () => {
  it('alterne vite et doucement, et ne finit pas par une récupération', () => {
    const parts = workoutParts({ kind: 'fast', n: 3, fast: { s: 60 }, slow: { s: 30 } })
    expect(parts).toEqual([{ fast: true, s: 60 }, { s: 30 }, { fast: true, s: 60 }, { s: 30 }, { fast: true, s: 60 }])
  })

  it('en côte, on redescend ce qu’on a monté', () => {
    expect(workoutParts({ kind: 'hill', n: 2, fast: { s: 45 } })).toEqual([{ fast: true, s: 45 }, { back: true }, { fast: true, s: 45 }])
  })
})

describe('placer les parties sur un bout de chemin', () => {
  const lengths = (n, fast, slow) => Array.from({ length: 2 * n - 1 }, (_, i) => (i % 2 ? slow : fast))

  it('ne fait jamais demi-tour pendant une partie rapide', () => {
    const laid = layOut(600, lengths(8, 190, 118))
    expect(laid.views).toHaveLength(8)
    for (const [a, b] of laid.views) {
      expect(Math.abs(b - a)).toBeCloseTo(190, 5)
      expect(Math.min(a, b)).toBeGreaterThanOrEqual(-0.5)
      expect(Math.max(a, b)).toBeLessThanOrEqual(600.5)
    }
    expect(laid.turns.length).toBeGreaterThan(0)
  })

  it('va tout droit quand tout tient d’un seul tenant', () => {
    expect(layOut(3000, lengths(8, 190, 118), { far: true })).toMatchObject({ turns: [], dir: 1 })
  })

  it('repart d’où l’on est : au bout du chemin, le demi-tour vient tout de suite', () => {
    const laid = layOut(400, [118, 190], { at: 400, dir: 1, fast: false })
    expect(laid.turns).toHaveLength(1)
    expect(laid.views[0][1]).toBeLessThan(laid.views[0][0])
  })

  it('dit non quand le chemin est plus court qu’une partie rapide', () => {
    expect(layOut(150, lengths(2, 190, 118))).toBe(null)
  })
})

describe('une partie plus longue que tout chemin calme', () => {
  it('fait demi-tour au bout, et le compte', () => {
    expect(layOut(1000, [4000])).toBeNull()
    const laid = layOut(1000, [4000, 300, 4000], { bounce: true })
    expect(laid.views).toHaveLength(2)
    expect(laid.turns.filter((x) => x.part === 0)).toHaveLength(3)
    expect(laid.end).toBeGreaterThanOrEqual(0)
    expect(laid.end).toBeLessThanOrEqual(1000)
  })

  it('ne le fait pas pour une partie qui tient', () => {
    expect(layOut(1000, [400, 200, 400], { bounce: true })).toEqual(layOut(1000, [400, 200, 400]))
  })
})

describe('le chemin d’une séance', () => {
  const graph = town([...streets, track, crossing, hill])

  it('met les parties rapides sur la piste, avant la rue qui la traverse', async () => {
    const { routes, meta } = await planWorkout({ ...from, workout: eight }, deps(graph))
    expect(meta.workout).toBe(true)
    const [route] = routes
    const { workout } = route
    expect(route.name).toBe('Voie verte')
    expect(workout).toMatchObject({ carfree: true, flat: true, clear: true, quiet: 8, count: 8 })
    // Le morceau s'arrête à la Route du Pont.
    expect(workout.to_m - workout.from_m).toBeLessThanOrEqual(1220)
    expect(route.safety.grade).toBe('A')
  })

  it('part de la porte et y revient, avec une distance et une durée de séance entière', async () => {
    const [route] = (await planWorkout({ ...from, workout: eight }, deps(graph))).routes
    const door = [LON, LAT]
    expect(haversineM(route.geometry[0], door)).toBeLessThan(5)
    expect(haversineM(route.geometry.at(-1), door)).toBeLessThan(5)
    const work = 8 * (60 / 0.316) + 7 * (60 / 0.511)
    expect(route.distance_m).toBeGreaterThan(work + 2 * 900)
    // Quinze minutes de travail, et l'aller-retour à l'allure tranquille.
    expect(route.duration_s).toBeGreaterThan(15 * 60 + 2 * 900 * 0.39)
    expect(route.duration_s).toBeLessThan(45 * 60)
    expect(route.workout.parts).toEqual(eight.parts)
  })

  it('deux fois 4 km : sur la même piste, en y allant et venant', async () => {
    const graph = town([...streets, track, crossing])
    const { routes } = await planWorkout({ ...from, workout: { kind: 'fast', parts: [{ fast: true, m: 4000 }, { s: 120 }, { fast: true, m: 4000 }] } }, deps(graph))
    expect(routes[0].workout.bounce).toBe(true)
    expect(routes[0].workout.turns).toBeGreaterThan(5)
    expect(routes[0].distance_m).toBeGreaterThan(9500)
  })

  it('ne monte pas en montagne pour trouver un chemin plus long : il fait demi-tour en bas', async () => {
    // Un kilomètre et demi de plat, mais cent cinquante mètres plus haut ; en bas, sept cents.
    const bas = [{ highway: 'cycleway', name: 'Piste du bas' }, [0, 1000], ...line(100, 700, 100).map((x) => [x, 1060])]
    const lacet = [{ highway: 'track', surface: 'gravel', name: 'Montée' }, ...line(1000, 2000, 50).map((x) => [x, 0])]
    const haut = [{ highway: 'track', surface: 'gravel', name: 'Crête' }, ...line(2000, 3500, 100).map((x) => [x, 0])]
    const relief = ([lon]) => 200 + 0.15 * Math.max(0, Math.min(1000, (lon - LON) / M_LON - 1000))
    const { routes } = await planWorkout({ ...from, workout: { kind: 'fast', warm_s: 1000, parts: [{ fast: true, m: 1000 }, { s: 120 }, { fast: true, m: 1000 }] } }, deps(town([...streets, bas, lacet, haut]), relief))
    expect(routes[0].name).toBe('Piste du bas')
    expect(routes[0].workout.bounce).toBe(true)
  })

  it('cherche plus loin quand l’échauffement demandé est plus long', async () => {
    const graph = town([...streets, track, crossing])
    const aller = async (warm_s) => (await planWorkout({ ...from, ...place(0, 800), workout: { ...eight, warm_s } }, deps(graph))).routes[0].workout.from_m
    const court = await aller(120)
    expect(court).toBeLessThan(500)
    expect(await aller(600)).toBeGreaterThan(court + 500)
  })

  it('n’emprunte jamais une zone à éviter', async () => {
    const zones = [{ lon: place(500, 1060).lon, lat: place(500, 1060).lat, radius_m: 700 }]
    const found = await planWorkout({ ...from, zones, workout: eight }, deps(graph)).catch(() => ({ routes: [] }))
    for (const r of found.routes) {
      const { from_m: a, to_m: b } = r.workout
      expect(r.name === 'Voie verte' && b > a && r.geometry.some((p) => haversineM(p, [zones[0].lon, zones[0].lat]) < 600)).toBe(false)
    }
  })

  it('cherche une vraie côte pour les montées', async () => {
    const workout = { kind: 'hill', parts: workoutParts({ kind: 'hill', n: 6, fast: { s: 45 } }) }
    const [route] = (await planWorkout({ ...from, workout }, deps(graph))).routes
    expect(route.name).toBe('Chemin du Haut')
    expect(route.workout.grade).toBeGreaterThan(0.05)
    expect(route.workout.grade).toBeLessThan(0.07)
    expect(route.workout.quiet).toBe(6)
  })

  it('sans relief, ne dit pas « plat », et ne cherche pas de côte', async () => {
    const [route] = (await planWorkout({ ...from, workout: eight }, deps(graph, null))).routes
    expect(route.workout.flat).toBe(null)
    const workout = { kind: 'hill', parts: workoutParts({ kind: 'hill', n: 6, fast: { s: 45 } }) }
    await expect(planWorkout({ ...from, workout }, deps(graph, null))).rejects.toThrow(/relief/)
  })

  it('refuse un chemin en montagnes russes, même si ses deux bouts sont à la même hauteur', async () => {
    // Douze mètres de haut tous les quatre cents mètres : d'un carrefour à l'autre, rien ne se voit.
    const humps = ([lon]) => 200 + 12 * (1 - Math.abs((((lon - LON) / M_LON + 4000) % 400) / 200 - 1))
    await expect(planWorkout({ ...from, workout: eight }, deps(graph, humps))).rejects.toThrow(/plat/)
  })

  it('le dit quand rien ne convient, plutôt que d’envoyer courir dans la rue', async () => {
    await expect(planWorkout({ ...from, workout: eight }, deps(town(streets)))).rejects.toThrow(/sans voitures/)
  })
})
