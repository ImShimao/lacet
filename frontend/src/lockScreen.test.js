import { describe, expect, it, vi } from 'vitest'
import { setLang } from './i18n'
import { finishedState, lockScreenState, lockScreenWords, paceEstimate, refreshEvery, shouldRefresh } from './lockScreen'
import { clockTime } from './runFormat'
import { bearing, buildTrack, headingAt } from './routeTracker'

/**
 * L'écran de verrouillage et la carte orientée pendant la course.
 *
 * Deux choses qu'on ne vérifie pas en courant : l'heure d'arrivée annoncée
 * — une estimation folle au premier feu rouge ferait douter de tout le reste —
 * et le sens de la carte, qui ne doit pas tourner sur le bruit du GPS.
 */

const ROUTE = {
  name: 'Boucle nord',
  distance_m: 6000,
  duration_s: 2340,
  instructions: [],
}

const NOW = Date.UTC(2026, 8, 18, 18, 0, 0)

/** L'état d'une sortie guidée, à 4 km sur 6, un virage dans 84 m. */
const at = (over = {}) =>
  lockScreenState({
    route: ROUTE,
    step: { step: { text: 'Tourne à gauche sur Rue Pasteur', turn: 'left', road: 'Rue Pasteur' }, remaining: 84 },
    along: 4000,
    travelled: 4000,
    elapsedS: 1200,
    now: NOW,
    ...over,
  })
const free = (over = {}) => lockScreenState({ route: null, travelled: 6310, elapsedS: 2662, fromStart: 2300, startedAt: NOW - 2_700_000, now: NOW, ...over })

describe('le bandeau', () => {
  it('montre la flèche, la distance et la rue, comme en course', () => {
    expect(at()).toMatchObject({ tone: 'blue', glyph: 'left', title: '80 m', line: 'Rue Pasteur', short: '80 m' })
  })

  it('dit « Maintenant » en même temps que la voix', () => {
    // À vélo, la voix dit « maintenant » à trente-cinq mètres : l'écran ne doit
    // pas afficher « 30 m » pendant ce temps.
    const step = { step: { text: 'Tourne à gauche', turn: 'left' }, remaining: 32 }
    expect(at({ step: { ...step, imminent: true } }).title).toBe('Maintenant')
    expect(at({ step: { ...step, imminent: false } }).title).toBe('30 m')
    // Repliée, la Dynamic Island n'a que cinquante points de large : trois lettres.
    expect(at({ step: { ...step, imminent: true } }).short).toBe('Ici')
  })

  it('montre le virage suivant quand il suit de près', () => {
    const step = { step: { text: 'Tourne à droite sur Rue de Lorraine', turn: 'right', road: 'Rue de Lorraine' }, remaining: 80, then: 'puis à gauche à 60 m' }
    expect(at({ step }).line).toBe('Rue de Lorraine, puis à gauche à 60 m')
  })

  it('annonce la route passante, sans cacher un virage tout proche', () => {
    const road = { length_m: 800 }
    const later = { step: { text: 'Tourne à gauche', turn: 'left' }, remaining: 400 }
    expect(at({ road, step: later })).toMatchObject({ tone: 'warn', title: 'Route passante', line: 'sur 800 m', short: '!' })
    expect(at({ road }).title).toBe('80 m')
  })

  it('passe au jaune hors du parcours, avec les mots de l’écran de course', () => {
    expect(at({ offRoute: true })).toMatchObject({ tone: 'warn', glyph: 'stray', title: 'Hors parcours', line: 'reviens sur la ligne bleue', short: '!' })
    expect(at({ offRoute: true, coming: true }).line).toBe('un nouveau chemin arrive')
    expect(at({ offRoute: true, missed: true })).toMatchObject({ tone: 'warn', glyph: 'uturn', title: 'Demi-tour', line: 'ton virage est juste derrière' })
    expect(at({ rerouting: true })).toMatchObject({ tone: 'dark', title: 'Nouveau chemin' })
  })

  it('dit la pause avant tout le reste', () => {
    expect(at({ paused: 'manual', offRoute: true })).toMatchObject({ paused: true, tone: 'dark', glyph: 'pause', title: 'En pause', short: '4,0 km' })
    expect(at({ paused: 'auto' }).title).toBe('Pause automatique')
    // Arrêté à sa porte : la question se lit sans déverrouiller.
    for (const paused of ['end', 'home']) expect(at({ paused })).toMatchObject({ paused: true, tone: 'blue', glyph: 'finish', title: 'Tu as fini ?' })
  })

  it('ne fait pas semblant quand le GPS se tait', () => {
    expect(at({ gps: 'lost' })).toMatchObject({ tone: 'dark', glyph: 'gps', title: 'GPS perdu' })
    expect(at({ gps: 'about' }).title).toBe('≈ 80 m')
  })

  it('dit l’arrivée', () => {
    expect(at({ step: null, along: 5990 })).toMatchObject({ glyph: 'finish', title: 'Arrivée' })
    expect(at({ over: 'arrived', offRoute: true })).toMatchObject({ tone: 'blue', glyph: 'finish', title: 'Arrivée', line: 'Le chrono tourne encore' })
  })
})

describe('le bloc de course', () => {
  it('donne les mêmes chiffres que le panneau', () => {
    const s = at()
    expect(s.km).toBe('4,00')
    expect(s.unit).toBe('km')
    expect(s.figures).toEqual([
      { value: '20:00', unit: '', clock: true },
      { value: '5:00', unit: '/km' },
    ])
    // Le chrono défile seul : l'extension n'a besoin que de son point de départ.
    expect(s.since).toBe(NOW - 1_200_000)
  })

  it('suit les chiffres choisis dans « Écran de course »', () => {
    expect(at({ tiles: { mid: 'speed', right: 'time' } }).figures.map((f) => f.unit)).toEqual(['km/h', ''])
    expect(at({ sport: 'bike' }).figures[1]).toEqual({ value: '12,0', unit: 'km/h' })
  })

  it('dit ce qui reste et l’heure du retour', () => {
    // 2 km restants à 0,3 s/m : dix minutes.
    expect(at().left).toBe('Encore *2,0 km*, *10 min*')
    expect(at().right).toBe(`Retour à *${clockTime(NOW + 600_000)}*`)
  })

  it('suit les unités et la langue de l’app', () => {
    vi.stubGlobal('localStorage', { getItem: (k) => (k === 'lacet.units' ? 'mi' : null), setItem() {} })
    expect(at()).toMatchObject({ km: '2,49', unit: 'mi' })
    vi.unstubAllGlobals()
    setLang('en')
    expect(at({ offRoute: true }).title).toBe('Off route')
    expect(lockScreenWords().resume).toBe('Resume')
    setLang('fr')
  })
})

describe('la ligne du parcours', () => {
  const route = {
    ...ROUTE,
    // 4 500 m tranquilles, puis 600 m sans trottoir à 70, puis la fin.
    segments: [
      { length_m: 4500, level: 'safe', maxspeed: 30 },
      { length_m: 600, level: 'risk', maxspeed: 70 },
      { length_m: 900, level: 'safe', maxspeed: 30 },
    ],
  }

  it('porte l’avancée et les passages encore devant', () => {
    const s = at({ route })
    expect(s.progress).toBeCloseTo(4000 / 6000)
    expect(s.watch).toEqual([{ from: 0.75, to: 0.85, red: true }])
    expect(at({ route, along: 5200, travelled: 5200 }).watch).toEqual([])
  })

  it('ne repart pas de zéro après un détour : elle compte toute la sortie', () => {
    expect(at({ along: 0, travelled: 5000, route: { distance_m: 3000 } }).progress).toBeCloseTo(5 / 8)
  })
})

describe('une course libre', () => {
  it('n’a pas de bandeau : les kilomètres, le temps, l’allure, la distance du départ', () => {
    expect(free()).toMatchObject({ tone: 'none', km: '6,31', short: '6,3 km', left: 'À *2,3 km* du départ', right: `Départ *${clockTime(NOW - 2_700_000)}*`, progress: 1 })
    expect(free().ticks).toHaveLength(6)
    expect(free().ticks[0]).toBeCloseTo(1 / 6.31, 3)
  })

  it('dit la pause et le GPS perdu, comme une sortie guidée', () => {
    expect(free({ paused: 'manual' })).toMatchObject({ tone: 'dark', title: 'En pause' })
    expect(free({ gps: 'lost' }).title).toBe('GPS perdu')
  })

  it('ne dit rien du départ tant que la position manque', () => {
    expect(free({ fromStart: null }).left).toBe('')
  })
})

describe('l’heure d’arrivée', () => {
  it('suit l’allure prévue tant que l’allure réelle ne veut rien dire', () => {
    // 90 secondes pour 150 m : un feu rouge au départ, pas une allure.
    const pace = paceEstimate({ route: ROUTE, travelled: 150, elapsedS: 90 })
    expect(pace).toBeCloseTo(2340 / 6000)
  })

  it('suit l’allure réelle ensuite', () => {
    const pace = paceEstimate({ route: ROUTE, travelled: 2000, elapsedS: 600 })
    expect(pace).toBeCloseTo(0.3)
  })
})

describe('la fréquence des mises à jour', () => {
  it('suit le pas tout près du virage, et laisse dormir l’écran plus loin', () => {
    expect(refreshEvery(40)).toBe(1000)
    expect(refreshEvery(200)).toBe(4000)
    expect(refreshEvery(900)).toBe(15_000)
    // Plus de consigne à venir : rien ne presse.
    expect(refreshEvery(undefined)).toBe(15_000)
  })

  const base = at()

  it('suit tout de suite une nouvelle consigne, une pause, un écart', () => {
    expect(shouldRefresh(base, at({ step: { step: { text: 'Tourne à droite', turn: 'right' }, remaining: 84 } }), 200)).toBe(true)
    expect(shouldRefresh(base, at({ paused: 'manual' }), 200)).toBe(true)
    expect(shouldRefresh(at({ paused: 'manual' }), base, 200)).toBe(true)
    expect(shouldRefresh(base, at({ offRoute: true }), 200)).toBe(true)
  })

  it('dit tout de suite qu’il faut tourner', () => {
    const step = { step: { text: 'Tourne à gauche', turn: 'left' }, remaining: 20 }
    expect(shouldRefresh(at({ step }), at({ step: { ...step, imminent: true } }), 200)).toBe(true)
  })

  it('ne réveille pas l’écran à chaque mètre', () => {
    const plus = at({ travelled: 4020, along: 4020 })
    expect(shouldRefresh(base, plus, 1200)).toBe(false)
    expect(shouldRefresh(base, plus, 6000)).toBe(true)
    // L'écran de course raccourcit le délai près d'un virage : cinq secondes de
    // retard, c'est quinze mètres à pied.
    expect(shouldRefresh(base, plus, 1200, 1000)).toBe(true)
  })

  it('ne renvoie rien qui n’ait changé, sauf un signe de vie par minute', () => {
    // Sans ce signe, l'écran verrouillé dit « Guidage arrêté » au bout de trois minutes.
    expect(shouldRefresh(base, at({ now: NOW + 30_000, elapsedS: 1200 }), 30_000)).toBe(false)
    expect(shouldRefresh(base, at(), 60_000)).toBe(true)
  })
})

describe('le sens de la carte', () => {
  // Un L : 500 m plein est, puis 500 m plein nord.
  const est = [2.35 + 500 / (111320 * Math.cos((48.85 * Math.PI) / 180)), 48.85]
  const L = buildTrack([[2.35, 48.85], est, [est[0], 48.85 + 500 / 111320]])

  it('mesure les caps dans le sens des aiguilles d’une montre', () => {
    expect(bearing([2.35, 48.85], [2.35, 48.86])).toBeCloseTo(0, 0)
    expect(bearing([2.35, 48.85], [2.36, 48.85])).toBeCloseTo(90, 0)
  })

  it('suit le tracé, pas le bruit', () => {
    expect(headingAt(L, 100)).toBeCloseTo(90, 0)
    expect(headingAt(L, 800)).toBeCloseTo(0, 0)
  })

  it('anticipe le virage de quelques mètres', () => {
    // À 10 m du coin, on vise déjà la branche nord : la carte pivote à temps.
    const cap = headingAt(L, 490)
    expect(cap).toBeGreaterThan(10)
    expect(cap).toBeLessThan(80)
  })
})

describe('le bilan laissé sur l’écran de verrouillage', () => {
  const trail = [[7, 48], [7.01, 48], [7.01, 48.01], [7, 48.01], [7, 48]]

  it('dit la distance et trois chiffres', () => {
    const s = finishedState({ distanceM: 10_240, elapsedS: 3500, climbM: 64, trail })
    expect(s).toMatchObject({ done: true, km: '10,24', unit: 'km', short: '10,2 km', title: '10,24 km' })
    expect(s.figures).toEqual([
      { value: '58:20', unit: 'temps' },
      { value: '5:42', unit: 'par km' },
      { value: '+64 m', unit: 'montée' },
    ])
  })

  it('dessine la boucle courue, dans un carré, sans la déformer', () => {
    const { shape } = finishedState({ distanceM: 3700, elapsedS: 1200, trail })
    // À 48° de latitude, un centième de degré est plus large en hauteur qu'en largeur.
    expect(Math.max(...shape)).toBe(100)
    expect(Math.min(...shape)).toBe(0)
    const xs = shape.filter((_, i) => i % 2 === 0)
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(67, -0.5)
    // iOS refuse un état de plus de quatre kilo-octets.
    const long = Array.from({ length: 4000 }, (_, i) => [7 + Math.cos(i / 300) / 50, 48 + Math.sin(i / 170) / 50])
    expect(finishedState({ distanceM: 9000, elapsedS: 3000, trail: long }).shape.length).toBeLessThanOrEqual(120)
  })

  it('se passe de la montée et du dessin quand il ne les a pas', () => {
    const s = finishedState({ distanceM: 5000, elapsedS: 1500, bike: true })
    expect(s.figures).toEqual([{ value: '25:00', unit: 'temps' }, { value: '12,0', unit: 'km/h' }])
    expect(s.shape).toEqual([])
  })
})

describe('ce que l’extension reçoit', () => {
  it('tient sous la limite d’iOS, au pire moment', () => {
    const segments = Array.from({ length: 40 }, (_, i) => ({ length_m: 150, level: i % 2 ? 'risk' : 'safe', maxspeed: i % 2 ? 70 : 30 }))
    const worst = at({ route: { ...ROUTE, segments }, along: 0, travelled: 0 })
    expect(new TextEncoder().encode(JSON.stringify({ ...worst, words: lockScreenWords() })).length).toBeLessThan(2500)
  })
})

describe('une séance', () => {
  const drill = { phase: 'work', tone: 'fast', word: 'Vite', what: '1 min', next: 'puis doucement', index: 3, count: 8, again: 5, share: 0.4, bars: [{ s: 600 }, { s: 900 }, { s: 500 }], now: 1000, leftM: 3000, leftS: 1140 }

  it('dit quoi faire, où l’on en est, et combien de fois encore', () => {
    const s = at({ drill })
    expect(s).toMatchObject({ tone: 'blue', title: 'Vite, 1 min', line: '3 sur 8, puis doucement', short: '3/8', progress: 0.5, watch: [] })
    expect(s.left).toBe('Encore *5 fois*')
    expect(s.right).toBe(`Retour à *${clockTime(NOW + 1140_000)}*`)
    expect(at({ drill: { ...drill, tone: 'slow', word: 'Doucement' } }).tone).toBe('dark')
    expect(at({ drill: { ...drill, again: 0 } }).left).toBe('C’est la dernière')
  })

  it('laisse la pause passer devant, et se tait au retour', () => {
    expect(at({ drill, paused: 'manual' }).title).toBe('En pause')
    expect(at({ drill: { ...drill, phase: 'home' } }).title).toBe('80 m')
  })
})
