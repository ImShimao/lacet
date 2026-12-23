import { describe, expect, it } from 'vitest'
import { haversine } from './format'
import { buildTrack, pointAt } from './routeTracker'
import { workoutPaces, workoutParts } from './engine/workoutParts'
import { homeRoute, workoutRun } from './workoutRun'

/**
 * La séance en courant : la voix dit quand changer, quand se retourner, et par où
 * rentrer. Un coureur simulé la suit au pied de la lettre — à son allure à lui,
 * pas à celle qu'on avait supposée.
 */
const LAT = 47.9
const K = 111_195 * Math.cos((LAT * Math.PI) / 180)
const at = (m) => [7.2 + m / K, LAT]
// Mille mètres d'aller, cinq cents mètres de bon chemin, et retour par le même.
const OUT = 1000
const L = 500
const line = [...Array.from({ length: 151 }, (_, i) => at(i * 10)), ...Array.from({ length: 150 }, (_, i) => at((149 - i) * 10))]
const seance = (w, { far = false, from = OUT, to = OUT + L } = {}) => {
  const parts = workoutParts(w)
  return {
    geometry: line,
    distance_m: 5000,
    duration_s: 2400,
    instructions: [{ dist_m: 0, turn: 'start' }, { dist_m: 2500, turn: 'left', text: 'Tourne à gauche' }, { dist_m: 3000, turn: 'finish' }],
    segments: [{ length_m: 3000, level: 'safe' }],
    crossings: [],
    workout: { kind: w.kind, parts, paces: workoutPaces(w.kind, 390), count: w.n, far, from_m: from, to_m: to, end_m: OUT + L, path_m: 3000, warm_s: 390, home_s: 390 },
  }
}

/** Court la séance, une seconde après l'autre ; `v` : la vitesse de chaque ton, en m/s. */
function courir(route, v = { easy: 2.6, fast: 3.4, slow: 2 }, { depuis = null, jusqua = 4000 } = {}) {
  const drill = workoutRun(route, depuis?.saved)
  const track = buildTrack(route.geometry)
  let [t, covered, x, dir] = depuis?.me ?? [0, 0, 0, 1]
  const cues = []
  const places = []
  let turnIn = null
  for (; t < jusqua && drill.phase !== 'home'; t += 1) {
    const now = drill.view({ covered, seconds: t, along: x })
    const speed = drill.phase === 'warm' ? v.easy : now.tone === 'fast' ? v.fast : v.slow
    x += dir * speed
    covered += speed
    if (turnIn !== null && (turnIn -= speed) <= 0) {
      dir = -dir
      turnIn = null
    }
    for (const cue of drill.step({ point: at(x), along: Math.min(x, track.total), covered, seconds: t + 1 })) {
      cues.push({ ...cue, t: t + 1, x })
      if (cue.turnIn != null) turnIn = cue.turnIn
      if (cue.uturn) {
        dir = -dir
        turnIn = null
      }
      if (cue.text.startsWith('Monte')) dir = 1
    }
    if (drill.phase === 'work') places.push({ x: x - OUT, tone: drill.view({ covered, seconds: t + 1 }).tone })
  }
  return { drill, cues, places, texts: cues.map((c) => c.text), me: [t, covered, x, dir], track }
}
const eight = { kind: 'fast', n: 8, fast: { s: 60 }, slow: { s: 60 } }

describe('la séance dite à voix haute', () => {
  it('huit fois vite, sept fois doucement, à la seconde près', () => {
    const { cues, texts, drill } = courir(seance(eight))
    const vite = cues.filter((c) => /^Vite, 1 minute\. \d sur 8/.test(c.text))
    expect(vite).toHaveLength(8)
    expect(cues.filter((c) => c.text.startsWith('Doucement, 1 minute'))).toHaveLength(7)
    // Deux minutes entre deux départs, sans glisser d'une seconde à chaque fois.
    expect(vite.at(-1).t - vite[0].t).toBe(14 * 60)
    expect(texts[0]).toBe('Échauffe-toi. La séance commence dans 1 kilomètre.')
    expect(texts).toContain('La séance commence dans 100 mètres.')
    expect(texts.filter((x) => x === 'Vite dans dix secondes.')).toHaveLength(7)
    expect(texts.at(-1)).toMatch(/^C’est fini, bravo\. Rentre tranquillement\./)
    expect(drill.phase).toBe('home')
  })

  it.each([
    ['à l’allure prévue', { easy: 2.6, fast: 3.2, slow: 2 }],
    ['bien plus vite', { easy: 3.2, fast: 4.6, slow: 2.7 }],
    ['bien plus lentement', { easy: 2, fast: 2.4, slow: 1.4 }],
  ])('ne sort jamais du bon chemin en courant vite, %s', (_, v) => {
    const { places } = courir(seance(eight), v)
    const fast = places.filter((p) => p.tone === 'fast')
    expect(Math.min(...fast.map((p) => p.x))).toBeGreaterThan(-15)
    expect(Math.max(...fast.map((p) => p.x))).toBeLessThan(L + 15)
  })

  // Mesuré sur 146 séances de neuf villes : un coureur bien plus rapide que prévu, ou un
  // demi-tour tombant pile entre deux parties, faisait courir vite hors du bon chemin.
  it('sur un chemin court comme sur un long, à toutes les allures, se retourne à temps', () => {
    const dehors = []
    for (const long of [240, 290, 380, 500]) {
      for (const k of [0.75, 1, 1.25, 1.5]) {
        for (const w of [eight, { kind: 'walk', n: 8, fast: { s: 60 }, slow: { s: 90 } }, { kind: 'fast', n: 5, fast: { m: 200 }, slow: { s: 90 } }]) {
          const { places } = courir(seance(w, { to: OUT + long }), { easy: 2.6 * k, fast: 3.2 * k, slow: 1.8 * k })
          const loin = Math.max(...places.filter((p) => p.tone === 'fast').map((p) => Math.max(-p.x, p.x - long)))
          if (loin > 15) dehors.push(`${long} m, ×${k}, ${w.kind} : ${Math.round(loin)} m`)
        }
      }
    }
    expect(dehors).toEqual([])
  })

  it('deux fois 2 km sur un chemin de 500 m : la voix fait tourner à chaque bout', () => {
    const route = seance({ kind: 'fast', n: 2, fast: { m: 2000 }, slow: { s: 120 } })
    route.workout.bounce = true
    const { places, drill } = courir(route)
    expect(drill.phase).toBe('home')
    expect(Math.max(...places.map((p) => Math.max(-p.x, p.x - L)))).toBeLessThan(20)
  })

  it('l’allure visée se dit, et l’allure tenue sert à placer la suite', () => {
    const route = seance(eight)
    route.workout.parts = route.workout.parts.map((p) => (p.fast ? { ...p, pace: 240 } : p))
    const { texts, drill } = courir(route, { easy: 2.6, fast: 3.4, slow: 2 })
    expect(texts).toContain('Vite, 1 minute, allure 4 minutes. 1 sur 8.')
    // 4:00 visé, 4:54 tenu.
    expect(drill.save().paces.drift).toBeCloseTo(294 / 240, 1)
  })

  it('en mètres, change à la distance courue', () => {
    const { cues } = courir(seance({ kind: 'fast', n: 4, fast: { m: 400 }, slow: { s: 90 } }))
    const vite = cues.filter((c) => c.text.startsWith('Vite, 400 mètres'))
    expect(vite).toHaveLength(4)
  })

  it('en côte, redescend jusqu’au pied avant de repartir', () => {
    const { cues, places } = courir(seance({ kind: 'hill', n: 4, fast: { s: 45 } }, { to: OUT + 120 }))
    expect(cues.filter((c) => c.text.startsWith('Monte, 45 secondes'))).toHaveLength(4)
    expect(cues.filter((c) => c.text.startsWith('Demi-tour. Redescends'))).toHaveLength(3)
    expect(Math.max(...places.map((p) => p.x))).toBeLessThan(170)
    // « Monte » repart vers le haut : le module doit le savoir aussi.
    expect(Math.min(...places.map((p) => p.x))).toBeGreaterThan(-15)
  })

  it('marche et cours, avec leurs mots', () => {
    const { texts } = courir(seance({ kind: 'walk', n: 3, fast: { s: 60 }, slow: { s: 90 } }))
    expect(texts.some((x) => x.startsWith('Cours, 1 minute. 1 sur 3'))).toBe(true)
    expect(texts.some((x) => x.startsWith('Marche, 1 minute 30'))).toBe(true)
  })
})

describe('ce que montre l’écran', () => {
  it('le temps qui reste, ce qui vient, et combien de fois encore', () => {
    const { drill, me } = courir(seance(eight), undefined, { jusqua: 480 })
    const [t, covered, x] = me
    const v = drill.view({ covered, seconds: t, along: x })
    expect(v).toMatchObject({ phase: 'work', count: 8 })
    expect(v.again).toBe(8 - v.index)
    expect(v.timer).toMatch(/^0:\d\d$/)
    expect(v.leftM).toBeGreaterThan(2000)
    expect(v.now).toBeGreaterThan(390)
  })

  it('à l’échauffement, dit ce qu’il reste avant de commencer', () => {
    const drill = workoutRun(seance(eight))
    expect(drill.view({ covered: 0, seconds: 0, along: 400 })).toMatchObject({ phase: 'warm', startsIn: 600, again: 8, now: 156 })
  })
})

describe('reprendre une séance coupée', () => {
  it('repart de la même partie, au même endroit', () => {
    const route = seance(eight)
    const un = courir(route, undefined, { jusqua: 700 })
    const saved = JSON.parse(JSON.stringify(un.drill.save()))
    const deux = courir(route, undefined, { depuis: { saved, me: un.me } })
    const vite = [...un.cues, ...deux.cues].filter((c) => c.text.startsWith('Vite, '))
    expect(vite).toHaveLength(8)
    expect(deux.drill.phase).toBe('home')
  })
})

describe('le chemin du retour', () => {
  it('part de là où l’on est, sans refaire la séance', () => {
    const route = seance(eight)
    const { drill, me } = courir(route)
    const home = homeRoute(route, drill.homeAlong)
    expect(home.workout).toBeUndefined()
    expect(haversine(home.geometry[0], at(me[2]))).toBeLessThan(15)
    expect(haversine(home.geometry.at(-1), at(0))).toBeLessThan(1)
    expect(home.distance_m).toBeCloseTo(me[2], -2)
    // Le virage d'après se dit à sa nouvelle place, et le départ, plus du tout.
    expect(home.instructions.map((s) => s.turn)).toEqual(['left', 'finish'])
    expect(home.instructions.at(-1).dist_m).toBeCloseTo(home.distance_m, -1)
    expect(Boolean(home.rerouted)).toBe(false)
  })

  it('par l’autre bout quand le chemin continue', () => {
    const { drill } = courir(seance({ ...eight, n: 2 }, { far: true }))
    expect(drill.homeAlong).toBeGreaterThan(OUT)
    expect(drill.homeAlong).toBeLessThanOrEqual(OUT + L)
  })

  it('rien à suivre pour un parcours sans séance', () => {
    expect(workoutRun({ geometry: line })).toBeNull()
  })
})
