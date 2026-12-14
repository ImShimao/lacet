import { describe, expect, it, vi } from 'vitest'
import { setLang } from './i18n'
import { finishedState, lockScreenState, lockScreenWords, paceEstimate, refreshEvery, shortDistance, shouldRefresh } from './lockScreen'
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

describe('les distances affichées', () => {
  it('arrondissent à ce qu’on lit en courant', () => {
    expect(shortDistance(124)).toBe('120 m')
    expect(shortDistance(1260)).toBe('1,3 km')
    expect(shortDistance(4)).toBe('maintenant')
  })

  it('suivent les unités et la langue de l’app', () => {
    vi.stubGlobal('localStorage', { getItem: (k) => (k === 'lacet.units' ? 'mi' : null), setItem() {} })
    expect(shortDistance(3219)).toBe('2,0 mi')
    expect(finishedState({ name: 'Boucle', distanceM: 8047, elapsedS: 2700 }).distance).toBe('5,0 mi')
    vi.unstubAllGlobals()
    setLang('en')
    expect(shortDistance(4)).toBe('now')
    expect(lockScreenWords().offRoute).toBe('Off route')
    setLang('fr')
  })

  it('disent « maintenant » en même temps que la voix', () => {
    // À vélo, la voix dit « maintenant » à trente-cinq mètres : l'écran ne doit
    // pas afficher « 30 m » pendant ce temps.
    const velo = lockScreenState({
      route: ROUTE,
      step: { step: { text: 'Tourne à gauche', turn: 'left' }, remaining: 32, imminent: true },
      along: 1000,
      travelled: 1000,
      elapsedS: 300,
      now: NOW,
    })
    expect(velo.distance).toBe('maintenant')
    const loin = lockScreenState({
      route: ROUTE,
      step: { step: { text: 'Tourne à gauche', turn: 'left' }, remaining: 32, imminent: false },
      along: 1000,
      travelled: 1000,
      elapsedS: 300,
      now: NOW,
    })
    expect(loin.distance).toBe('30 m')
  })

  it('montrent le virage suivant quand il suit de près', () => {
    const state = lockScreenState({
      route: ROUTE,
      step: { step: { text: 'Tourne à droite sur Rue de Lorraine', turn: 'right' }, remaining: 80, then: 'puis à gauche à 60 m · Rue Pasteur' },
      along: 1000,
      travelled: 1000,
      elapsedS: 300,
      now: NOW,
    })
    expect(state.instruction).toBe('Tourne à droite sur Rue de Lorraine — puis à gauche à 60 m · Rue Pasteur')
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

  it('annonce l’arrivée d’après ce qui reste', () => {
    const state = lockScreenState({
      route: ROUTE,
      step: { step: { text: 'Tourne à gauche', turn: 'left' }, remaining: 84 },
      along: 4000,
      offRoute: false,
      travelled: 4000,
      elapsedS: 1200,
      now: NOW,
    })
    // 2 km restants à 0,3 s/m : dix minutes.
    expect(state.arrival).toBe(NOW + 600_000)
    expect(state.remaining).toBe('2,0 km')
    expect(state.distance).toBe('80 m')
    expect(state.instruction).toBe('Tourne à gauche')
    expect(state.turn).toBe('left')
    expect(state.progress).toBeCloseTo(4000 / 6000)
  })

  it('annonce l’arrivée quand il n’y a plus de consigne', () => {
    const state = lockScreenState({ route: ROUTE, step: null, along: 5990, travelled: 5990, elapsedS: 2300, now: NOW })
    expect(state.turn).toBe('finish')
    expect(state.instruction).toBe('Arrivée')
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

  const base = { instruction: 'Tourne à gauche', distance: '120 m', remaining: '2,0 km', offRoute: false }

  it('suit tout de suite une nouvelle consigne', () => {
    expect(shouldRefresh(base, { ...base, instruction: 'Tourne à droite' }, 200)).toBe(true)
  })

  it('suit tout de suite une pause, et la reprise', () => {
    expect(shouldRefresh(base, { ...base, paused: true }, 200)).toBe(true)
    expect(shouldRefresh({ ...base, paused: true }, { ...base, paused: false }, 200)).toBe(true)
  })

  it('suit tout de suite une sortie du tracé', () => {
    expect(shouldRefresh(base, { ...base, offRoute: true }, 200)).toBe(true)
  })

  it('ne réveille pas l’écran à chaque mètre', () => {
    expect(shouldRefresh(base, { ...base, distance: '110 m' }, 1200)).toBe(false)
    expect(shouldRefresh(base, { ...base, distance: '110 m' }, 6000)).toBe(true)
  })

  it('suit le pas à l’approche d’un virage', () => {
    // L'écran de course raccourcit le délai près d'un virage : cinq secondes de
    // retard, c'est quinze mètres à pied.
    expect(shouldRefresh(base, { ...base, distance: '110 m' }, 1200, 1000)).toBe(true)
  })

  it('dit tout de suite qu’il faut tourner', () => {
    const pres = { ...base, distance: '20 m' }
    expect(shouldRefresh(pres, { ...pres, distance: 'maintenant' }, 200)).toBe(true)
  })

  it('ne renvoie rien qui n’ait changé', () => {
    expect(shouldRefresh(base, { ...base }, 60_000)).toBe(false)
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

describe('l’avancée après un détour', () => {
  it('ne repart pas de zéro : elle suit la part de sortie faite', () => {
    const route = { distance_m: 3000, duration_s: 1200 }
    const next = lockScreenState({ route, step: null, along: 0, offRoute: false, travelled: 5000, elapsedS: 1800, share: 0.62 })
    expect(next.progress).toBeCloseTo(0.62)
  })
})


describe('le bilan laissé sur l’écran de verrouillage', () => {
  it('dit la distance, le temps et l’allure, drapeau à damier', () => {
    const s = finishedState({ name: 'Boucle nord', distanceM: 10_240, elapsedS: 3500, now: 1000 })
    expect(s).toMatchObject({
      name: 'Boucle nord',
      instruction: 'Sortie terminée — 00:58:20 · 5:42/km',
      distance: '10,2 km',
      turn: 'finish',
      progress: 1,
      arrival: 1000,
    })
  })
})
