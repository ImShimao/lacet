/** @vitest-environment jsdom */
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * La fin d'une sortie, et le signalement — les deux gestes qu'on ne fait pas.
 *
 * Le premier parce qu'on arrive essoufflé et qu'on oublie d'appuyer ; le second
 * parce qu'on ne va pas sortir le téléphone pour désigner une barrière. Ce sont
 * donc les deux qui doivent marcher sans qu'on y pense, et c'est ce qui se
 * vérifie ici : un GPS de laboratoire fait le tour de la boucle, et l'app doit
 * terminer d'elle-même en repassant sur le départ.
 */

let fixes = null
let simulated = null
vi.mock('./position', () => ({
  simulatePosition: (line, ok) => {
    simulated = line
    fixes = ok
    return () => {
      fixes = null
    }
  },
  watchPosition: (ok) => {
    fixes = ok
    return () => {
      fixes = null
    }
  },
}))
vi.mock('./voice', async (original) => ({
  ...(await original()),
  available: false,
  speak: vi.fn(),
  stop: vi.fn(),
  unlock: vi.fn(),
  setEnabled: vi.fn(),
  phrase: () => '',
}))
vi.mock('./platform', () => ({ isNative: () => false }))
vi.mock('./engine/client', () => ({ detourOnDevice: vi.fn() }))
vi.mock('./runState', () => ({ saveRun: vi.fn(), clearRun: vi.fn() }))

const LiveRun = (await import('./LiveRun.jsx')).default
const { activeReports } = await import('./reports')

/** Un carré de cent mètres de côté, refermé sur son départ. */
function carre(lon = 7.2, lat = 47.9, coteM = 100) {
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180)
  const dx = coteM / kx
  const dy = coteM / 110_540
  const coins = [
    [lon, lat],
    [lon + dx, lat],
    [lon + dx, lat + dy],
    [lon, lat + dy],
    [lon, lat],
  ]
  // Un point tous les vingt mètres : ce que verrait un vrai relevé.
  const out = []
  for (let i = 1; i < coins.length; i += 1) {
    for (let t = 0; t < 5; t += 1) {
      out.push([
        coins[i - 1][0] + ((coins[i][0] - coins[i - 1][0]) * t) / 5,
        coins[i - 1][1] + ((coins[i][1] - coins[i - 1][1]) * t) / 5,
      ])
    }
  }
  out.push([lon, lat])
  return out
}

const geometry = carre()
const boucle = {
  id: 'test',
  name: 'Le tour du pâté',
  distance_m: 400,
  geometry,
  instructions: [],
  crossings: [],
  segments: [],
  elevation_profile: null,
}

/** Envoie un relevé GPS, comme le ferait le téléphone. */
async function relever(point, t) {
  await act(async () => {
    fixes({ coords: { longitude: point[0], latitude: point[1], accuracy: 6, altitude: null, speed: 3 }, timestamp: t })
    await Promise.resolve()
  })
}

describe('la sortie guidée', () => {
  beforeEach(() => {
    localStorage.clear()
    fixes = null
  })
  afterEach(() => {
    cleanup()
  })

  it("se termine d'elle-même en revenant au départ", async () => {
    const onStop = vi.fn()
    render(
      <LiveRun route={boucle} request={null} sport="run" stage={null} onPosition={() => {}} onStop={onStop} />,
    )
    expect(fixes).not.toBeNull()

    // Le tour complet, deux secondes entre chaque point.
    let t = Date.now()
    for (const point of geometry) {
      t += 2000
      await relever(point, t)
    }
    // Arrivé sur le départ, il faut encore le relevé qui s'en éloigne — c'est
    // lui qui dit que le point le plus proche est passé.
    expect(onStop).not.toHaveBeenCalled()
    t += 2000
    await relever([geometry[1][0], geometry[1][1]], t)

    expect(onStop).toHaveBeenCalledTimes(1)
    const bilan = onStop.mock.calls[0][0]
    // Ce qui est enregistré est bien la sortie faite : le tour du carré.
    expect(bilan.distance).toBeGreaterThan(350)
    expect(bilan.distance).toBeLessThan(500)
    // Terminée d'elle-même : l'écran de fin le dit, et propose de repartir.
    expect(bilan.arrived).toBe(true)
  })

  it('en démonstration, la position suit la boucle sans GPS, et l’écran le dit', async () => {
    simulated = null
    const onStop = vi.fn()
    render(<LiveRun route={boucle} request={null} sport="run" stage={null} demo onPosition={() => {}} onStop={onStop} />)
    expect(simulated).toBe(boucle.geometry)
    expect(screen.getByText('Sortie simulée')).toBeTruthy()
    // La sortie simulée se conduit comme une vraie : elle se termine au départ.
    let t = Date.now()
    for (const point of [...geometry, geometry[1]]) {
      t += 2000
      await relever(point, t)
    }
    expect(onStop).toHaveBeenCalledTimes(1)
  })

  it("propose de terminer, sans s'arrêter, quand l'arrêt automatique est coupé", async () => {
    ;(await import('./storage')).save({ autoFinish: false })
    const onStop = vi.fn()
    render(<LiveRun route={boucle} request={null} sport="run" stage={null} onPosition={() => {}} onStop={onStop} />)
    let t = Date.now()
    for (const point of [...geometry, geometry[1]]) {
      t += 2000
      await relever(point, t)
    }
    expect(onStop).not.toHaveBeenCalled()
    expect(screen.getByText('Arrivée')).toBeTruthy()
    await act(async () => screen.getByRole('button', { name: 'Terminer la sortie' }).click())
    expect(onStop.mock.calls[0][0].arrived).toBe(true)
  })

  it("au bout d'un parcours ouvert, dit « à destination », pas « au départ »", async () => {
    ;(await import('./storage')).save({ autoFinish: false })
    // Deux côtés du carré : l'arrivée est à cent quarante mètres du départ.
    const ouvert = geometry.slice(0, 11)
    render(<LiveRun route={{ ...boucle, geometry: ouvert, distance_m: 200 }} request={null} sport="run" stage={null} onPosition={() => {}} onStop={vi.fn()} />)
    let t = Date.now()
    for (const point of [...ouvert, geometry[12]]) {
      t += 2000
      await relever(point, t)
    }
    expect(screen.getByText('Arrivée')).toBeTruthy()
    expect(screen.queryByText('Retour au départ')).toBeNull()
  })

  it('en course libre, propose de terminer en repassant au départ', async () => {
    const onStop = vi.fn()
    render(<LiveRun route={null} request={null} sport="run" stage={null} onPosition={() => {}} onStop={onStop} />)
    // Trois tours du carré : douze cents mètres, et l'on repasse au départ.
    let t = Date.now()
    for (const point of [...geometry, ...geometry, ...geometry]) {
      t += 2000
      await relever(point, t)
    }
    expect(screen.getByText('Retour au départ')).toBeTruthy()
    // Proposé, pas imposé : rien n'est terminé tant qu'on n'a pas touché.
    expect(onStop).not.toHaveBeenCalled()
    await act(async () => screen.getByRole('button', { name: 'Terminer la sortie' }).click())
    expect(onStop).toHaveBeenCalledTimes(1)
  })

  it('laisse ses huit secondes à une traversée qui suit de près la précédente', async () => {
    // Deux traversées : l'une au départ, l'autre au coin opposé du carré, hors
    // de portée d'alerte tant qu'on n'a pas fait un côté.
    const [lon, lat] = geometry[0]
    const loin = geometry[10]
    const route = {
      ...boucle,
      crossings: [
        { lon, lat, protected: true },
        { lon: loin[0], lat: loin[1], protected: false },
      ],
    }
    vi.useFakeTimers()
    try {
      render(<LiveRun route={route} request={null} sport="run" stage={null} onPosition={() => {}} onStop={() => {}} />)
      let t = Date.now()
      await relever(geometry[0], t)
      expect(screen.getByText('passage piéton')).toBeTruthy()

      // Cinq secondes plus tard, au premier coin : la seconde traversée.
      await act(async () => vi.advanceTimersByTime(5000))
      t += 5000
      await relever(geometry[5], t)
      expect(screen.getByText('sans passage piéton')).toBeTruthy()

      // Le minuteur de la première tombe ici : il ne doit pas emporter la seconde.
      await act(async () => vi.advanceTimersByTime(4000))
      expect(screen.queryByText('sans passage piéton')).not.toBeNull()

      await act(async () => vi.advanceTimersByTime(5000))
      expect(screen.queryByText('sans passage piéton')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('dit à voix haute une traversée sans passage protégé, une seule fois', async () => {
    // Écran verrouillé, le bandeau ne se voit pas : une route à 80 s'est
    // traversée sans un mot.
    const voice = await import('./voice')
    const loin = { lon: geometry[10][0], lat: geometry[10][1] }
    const dites = async (route) => {
      voice.speak.mockClear()
      const { unmount } = render(<LiveRun route={{ ...boucle, ...route }} request={null} sport="run" stage={null} onPosition={() => {}} onStop={() => {}} />)
      let t = Date.now()
      for (const point of geometry.slice(0, 11)) {
        t += 8000
        await relever(point, t)
      }
      unmount()
      return voice.speak.mock.calls.map(([text]) => text).filter((text) => /traversée/.test(text))
    }
    const seule = await dites({ crossings: [{ ...loin, protected: false }] })
    expect(seule).toHaveLength(1)
    expect(seule[0]).toMatch(/^Attention, traversée sans passage protégé dans \d+ mètres\.$/)
    // Un passage protégé garde son bandeau, sans la voix.
    expect(await dites({ crossings: [{ ...loin, protected: true }] })).toEqual([])
    // Un virage au même endroit porte déjà l'avertissement : pas de doublon.
    const virage = { dist_m: 200, turn: 'left', text: 'Tourne à gauche', road: null, caution: true, ...loin }
    const avecVirage = await dites({ crossings: [{ ...loin, protected: false }], instructions: [virage] })
    expect(avecVirage.some((text) => /^Attention/.test(text))).toBe(false)
    expect(avecVirage.length).toBeGreaterThan(0)
  })

  it('signale la même traversée à chaque tour', async () => {
    // Deux tours d'un carré de 300 m, une traversée non protégée au coin opposé
    // au départ — listée deux fois, comme le moteur la rend pour une boucle
    // répétée. Retenue par sa seule position, elle se taisait au second tour.
    const grand = carre(7.2, 47.9, 300)
    const deuxTours = [...grand, ...grand.slice(1)]
    const coin = { lon: grand[10][0], lat: grand[10][1], protected: false }
    const route = {
      ...boucle,
      geometry: deuxTours,
      distance_m: 2400,
      laps: 2,
      lap_distance_m: 1200,
      crossings: [coin, { ...coin }],
    }
    vi.useFakeTimers()
    try {
      render(<LiveRun route={route} request={null} sport="run" stage={null} onPosition={() => {}} onStop={() => {}} />)
      let t = Date.now()
      const alertes = []
      for (const [i, point] of deuxTours.entries()) {
        // Soixante mètres en quinze secondes : l'alerte d'avant, huit secondes,
        // est tombée, et celle qu'on lit vient de ce relevé-ci.
        await act(async () => vi.advanceTimersByTime(15_000))
        t += 15_000
        await relever(point, t)
        if (screen.queryByText('sans passage piéton')) alertes.push(i < grand.length ? 'premier tour' : 'second tour')
      }
      // Une alerte par passage : ni silence au second, ni doublon dans le même.
      expect(alertes).toEqual(['premier tour', 'second tour'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('ne se termine pas au milieu du tour', async () => {
    const onStop = vi.fn()
    render(
      <LiveRun route={boucle} request={null} sport="run" stage={null} onPosition={() => {}} onStop={onStop} />,
    )
    let t = Date.now()
    for (const point of geometry.slice(0, 8)) {
      t += 2000
      await relever(point, t)
    }
    // Retour sur ses pas jusqu'au départ, sans avoir fait la boucle : on est
    // sur le point d'arrivée, mais la sortie n'est pas finie.
    for (const point of geometry.slice(0, 8).reverse()) {
      t += 2000
      await relever(point, t)
    }
    expect(onStop).not.toHaveBeenCalled()
  })

  it('dit chaque virage une fois, en entier, sans que le suivant le coupe', async () => {
    // Trois virages à cent mètres d'intervalle : l'annonce de chacun tombait
    // juste après le « maintenant » du précédent, et le coupait.
    const voice = await import('./voice')
    voice.speak.mockClear()
    const coin = (k) => ({ lon: geometry[5 * k][0], lat: geometry[5 * k][1] })
    const guidee = {
      ...boucle,
      instructions: [
        { dist_m: 0, turn: 'start', text: 'Départ — rejoins Rue du Moulin et pars à droite.', road: 'Rue du Moulin', caution: false, ...coin(0) },
        { dist_m: 100, turn: 'left', text: 'Tourne à gauche sur Rue Haute', road: 'Rue Haute', caution: false, ...coin(1) },
        { dist_m: 200, turn: 'left', text: 'Tourne à gauche sur Rue Basse', road: 'Rue Basse', caution: false, ...coin(2) },
        { dist_m: 300, turn: 'left', text: 'Tourne à gauche', road: null, caution: false, ...coin(3) },
        { dist_m: 400, turn: 'finish', text: 'Tu es revenu au point de départ. Boucle terminée.', road: null, caution: false, ...coin(0) },
      ],
    }
    render(<LiveRun route={guidee} request={null} sport="run" stage={null} onPosition={() => {}} onStop={vi.fn()} />)

    // À pied : vingt mètres toutes les six secondes.
    let t = Date.now()
    for (const point of geometry) {
      t += 6000
      await relever(point, t)
    }
    t += 6000
    await relever(geometry[1], t)

    const dit = voice.speak.mock.calls.map(([texte]) => texte)
    expect(dit.filter((d) => d.startsWith('Départ'))).toEqual([
      'Départ — rejoins Rue du Moulin et pars à droite, puis dans 100 mètres, à gauche dans la rue Haute.',
    ])
    expect(dit.filter((d) => d.startsWith('Maintenant'))).toEqual([
      'Maintenant, tourne à gauche sur Rue Haute, puis dans 100 mètres, à gauche dans la rue Basse.',
      'Maintenant, tourne à gauche sur Rue Basse, puis dans 100 mètres, à gauche.',
      'Maintenant, tourne à gauche, puis arrivée dans 100 mètres.',
    ])
    // Aucune annonce isolée : chacune a été dite avec le virage d'avant.
    expect(dit.filter((d) => d.startsWith('Dans'))).toEqual([])
    // Et l'arrivée n'est dite qu'une fois, en y arrivant.
    const arrivees = dit.filter((d) => /arrivée|revenu/i.test(d) && !d.startsWith('Maintenant'))
    expect(arrivees).toHaveLength(1)
    expect(arrivees[0]).toMatch(/^Arrivée\. Sortie terminée/)
  })

  it('continue de guider pendant une pause automatique', async () => {
    // Arrêté à un feu vingt mètres avant le virage, puis reparti en marchant :
    // la pause tient encore — moins de quinze mètres, au pas —, et c'est là
    // qu'arrive le carrefour. Le guidage restait figé jusqu'à la reprise.
    const voice = await import('./voice')
    voice.speak.mockClear()
    const [lon, lat] = geometry[0]
    const kx = 111_320 * Math.cos((lat * Math.PI) / 180)
    const est = (m) => [lon + m / kx, lat]
    const guidee = {
      ...boucle,
      instructions: [
        { dist_m: 0, turn: 'start', text: 'Départ.', road: null, caution: false, lon, lat },
        { dist_m: 100, turn: 'left', text: 'Tourne à gauche sur Rue Haute', road: 'Rue Haute', caution: false, lon: est(100)[0], lat },
      ],
    }
    render(<LiveRun route={guidee} request={null} sport="run" stage={null} onPosition={() => {}} onStop={vi.fn()} />)

    let t = Date.now()
    const fix = async (m, speed) => {
      t += 1000
      await act(async () => {
        fixes({ coords: { longitude: est(m)[0], latitude: lat, accuracy: 5, altitude: null, speed }, timestamp: t })
        await Promise.resolve()
      })
    }
    for (let m = 0; m <= 80; m += 4) await fix(m, 4)
    for (let s = 0; s < 10; s += 1) await fix(80, 0)
    expect(voice.speak.mock.calls.map(([d]) => d)).toContain('Pause automatique.')
    voice.speak.mockClear()
    // Au pas, sous le seuil de reprise : toujours en pause.
    for (const m of [82, 84, 86, 88, 90]) await fix(m, 0.8)
    const dit = voice.speak.mock.calls.map(([d]) => d)
    expect(dit).not.toContain('Reprise.')
    expect(dit.some((d) => d.startsWith('Maintenant, tourne à gauche sur Rue Haute'))).toBe(true)
  })

  describe('un bout du tracé sauté', () => {
    // Le tracé va 200 m à l'est, descend 150 m au sud, remonte, et continue
    // 600 m au nord : l'aller-retour de la sortie du 2 décembre. Au carrefour, le
    // coureur part tout de suite au nord, sur le bon chemin, 300 m plus loin.
    const [lon, lat] = [7.2, 47.9]
    const kx = 111_320 * Math.cos((lat * Math.PI) / 180)
    const xy = (x, y) => [lon + x / kx, lat + y / 110_540]
    const trace = { ...boucle, distance_m: 1100, geometry: [xy(0, 0), xy(200, 0), xy(200, -150), xy(200, 0), xy(200, 600)] }

    async function courir(points, reponse = async () => null) {
      const voice = await import('./voice')
      const { detourOnDevice } = await import('./engine/client')
      voice.speak.mockClear()
      detourOnDevice.mockReset()
      detourOnDevice.mockImplementation(reponse)
      vi.useFakeTimers()
      try {
        render(<LiveRun route={trace} request={{ lat, lon }} sport="run" stage={null} onPosition={() => {}} onStop={vi.fn()} />)
        for (const [x, y, heading] of points) {
          await act(async () => {
            await vi.advanceTimersByTimeAsync(1000)
            const [longitude, latitude] = xy(x, y)
            fixes({ coords: { longitude, latitude, accuracy: 5, altitude: null, speed: 3, heading }, timestamp: Date.now() })
          })
        }
        return { dit: voice.speak.mock.calls.map(([d]) => d), recalculs: detourOnDevice.mock.calls.length, appels: [...detourOnDevice.mock.calls] }
      } finally {
        vi.useRealTimers()
        detourOnDevice.mockReset()
      }
    }
    const versLEst = Array.from({ length: 67 }, (_, i) => [i * 3, 0, 90])

    it('se reprend en silence quand on court déjà sur la suite', async () => {
      const { dit, recalculs } = await courir([...versLEst, ...Array.from({ length: 80 }, (_, i) => [200, i * 3, 0])])
      expect(dit.filter((d) => /écarté|contresens|demi-tour/.test(d))).toEqual([])
      expect(recalculs).toBe(0)
    })

    it('repart aussitôt, sans se redire perdu, quand on n’a pas suivi le demi-tour proposé', async () => {
      const { detourOnDevice } = await import('./engine/client')
      const demiTour = async ({ position, geometry }) => ({
        coords: [position, geometry.at(-1)],
        connectM: 300,
        joinIndex: geometry.length - 1,
        steps: [{ dist_m: 0, turn: 'uturn', angle: 180, road: null, text: 'Fais demi-tour pour rejoindre le parcours.', lon, lat, caution: false }],
      })
      const toutDroit = Array.from({ length: 80 }, (_, i) => [200 + i * 3, 0, 90])
      const { dit, appels } = await courir([...versLEst, ...toutDroit], demiTour)
      expect(dit.filter((d) => d.startsWith("Tu t'es écarté"))).toHaveLength(1)
      expect(appels.length).toBeGreaterThan(1)
      expect(appels[0][0].onward).toBe(false)
      expect(appels[1][0].onward).toBe(true)
      // Le cap du coureur, pas celui du demi-tour affiché.
      expect(appels[1][0].heading).toBe(90)
      // Et il vise la boucle, pas le raccord qu'on vient de refuser.
      expect(appels[1][0].fromAlong).toBeGreaterThanOrEqual(300)
    })

    it('se signale toujours quand on s’en va ailleurs', async () => {
      const { dit, recalculs } = await courir([...versLEst, ...Array.from({ length: 80 }, (_, i) => [200 + i * 3, 0, 90])])
      expect(dit.some((d) => d.startsWith("Tu t'es écarté"))).toBe(true)
      expect(recalculs).toBeGreaterThan(0)
    })
  })

  // Sur le parcours, l'arrivée se voit toute seule. À côté — à soixante mètres de la fin,
  // rentré par une autre rue, l'immeuble où le GPS se tait —, l'app attendait sans rien dire.
  describe('arrêté chez soi, l’app demande au lieu d’attendre', () => {
    const [lon, lat] = [7.2, 47.9]
    const kx = 111_320 * Math.cos((lat * Math.PI) / 180)
    const xy = (x, y) => [lon + x / kx, lat + y / 110_540]
    const square = (side) => ({ ...boucle, distance_m: 4 * side, geometry: [xy(0, 0), xy(side, 0), xy(side, side), xy(0, side), xy(0, 0)] })
    const ASKS = 'Tu as fini ?'
    let onStop
    let spoken

    beforeEach(async () => {
      vi.useFakeTimers()
      const voice = await import('./voice')
      voice.speak.mockClear()
      spoken = () => voice.speak.mock.calls.map(([d]) => d)
      onStop = vi.fn()
    })
    afterEach(() => vi.useRealTimers())

    const start = (route) => render(<LiveRun route={route} request={{ lat, lon }} sport="run" stage={null} onPosition={() => {}} onStop={onStop} />)
    /** Un relevé par seconde. */
    const fix = (x, y, speed, accuracy = 5) =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(1000)
        const [longitude, latitude] = xy(x, y)
        fixes?.({ coords: { longitude, latitude, accuracy, altitude: null, speed }, timestamp: Date.now() })
      })
    /** Court à trois mètres par seconde, d'un coin à l'autre. */
    async function run(...corners) {
      for (let i = 1; i < corners.length; i += 1) {
        const [[x0, y0], [x1, y1]] = [corners[i - 1], corners[i]]
        const steps = Math.round(Math.hypot(x1 - x0, y1 - y0) / 3)
        for (let k = 1; k <= steps; k += 1) await fix(x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps, 3)
      }
    }
    const stand = async (x, y, seconds, accuracy) => {
      for (let i = 0; i < seconds; i += 1) await fix(x, y, 0, accuracy)
    }

    it('au bout du parcours, à soixante mètres de la fin : il demande, puis termine après une minute', async () => {
      start(square(300))
      await run([0, 0], [300, 0], [300, 300], [0, 300], [0, 60])
      await stand(0, 60, 12)
      expect(screen.getAllByText(ASKS).length).toBeGreaterThan(0)
      expect(spoken().at(-1)).toBe('Tu as fini ? Touche « Terminer ».')
      expect(onStop).not.toHaveBeenCalled()
      await stand(0, 60, 60)
      expect(onStop).toHaveBeenCalledTimes(1)
      const { arrived, elapsed, distance } = onStop.mock.calls[0][0]
      expect(arrived).toBe(true)
      // La minute passée devant la porte n'entre pas dans le chrono.
      expect(elapsed).toBeGreaterThan(370)
      expect(elapsed).toBeLessThan(390)
      expect(distance).toBeGreaterThan(1100)
    })

    it('reparti, la question s’en va et la sortie finit au bout', async () => {
      start(square(300))
      await run([0, 0], [300, 0], [300, 300], [0, 300], [0, 60])
      await stand(0, 60, 20)
      await run([0, 60], [0, 45])
      expect(screen.queryByText(ASKS)).toBeNull()
      expect(onStop).not.toHaveBeenCalled()
      await run([0, 45], [0, 0])
      await stand(0, 0, 8)
      expect(onStop).toHaveBeenCalledTimes(1)
    })

    it('un feu rouge en chemin reste une pause', async () => {
      start(square(300))
      await run([0, 0], [300, 0], [300, 150])
      await stand(300, 150, 90)
      expect(screen.queryByText(ASKS)).toBeNull()
      expect(spoken().at(-1)).toBe('Pause automatique.')
      expect(onStop).not.toHaveBeenCalled()
    })

    it('rentré sans finir la boucle : il demande, et ne termine pas seul', async () => {
      start(square(1000))
      await run([0, 0], [600, 0], [40, 0])
      await stand(40, 0, 12)
      expect(screen.getAllByText(ASKS).length).toBeGreaterThan(0)
      // Un verre d'eau, et ça repart : couper ici perdrait la suite.
      await stand(40, 0, 300)
      expect(onStop).not.toHaveBeenCalled()
      await act(async () => screen.getByRole('button', { name: 'Terminer la sortie' }).click())
      expect(onStop).toHaveBeenCalledTimes(1)
    })

    it('en course libre aussi, à cinquante mètres du départ', async () => {
      start(null)
      await run([0, 0], [600, 0], [50, 0])
      await stand(50, 0, 12)
      expect(screen.getAllByText(ASKS).length).toBeGreaterThan(0)
      await stand(50, 0, 120)
      expect(onStop).not.toHaveBeenCalled()
    })

    it('l’arrêt automatique coupé, il demande seulement', async () => {
      ;(await import('./storage')).save({ autoFinish: false })
      start(square(300))
      await run([0, 0], [300, 0], [300, 300], [0, 300], [0, 60])
      await stand(0, 60, 150)
      expect(screen.getAllByText(ASKS).length).toBeGreaterThan(0)
      expect(onStop).not.toHaveBeenCalled()
    })

    it('« Reprendre » veut dire non : il ne redemande pas sur place', async () => {
      start(square(300))
      await run([0, 0], [300, 0], [300, 300], [0, 300], [0, 60])
      await stand(0, 60, 12)
      await act(async () => screen.getByRole('button', { name: 'Reprendre' }).click())
      await stand(0, 60, 90)
      expect(screen.queryByText(ASKS)).toBeNull()
      expect(onStop).not.toHaveBeenCalled()
    })

    it('rentré dans l’immeuble, le GPS se tait : la sortie se termine quand même', async () => {
      start(square(300))
      await run([0, 0], [300, 0], [300, 300], [0, 300], [0, 9])
      // Des relevés trop vagues pour compter : c'est tout ce qui passe les murs.
      await stand(0, 0, 15, 80)
      expect(onStop).toHaveBeenCalledTimes(1)
      expect(onStop.mock.calls[0][0].arrived).toBe(true)
      expect(spoken().some((d) => d.startsWith('Signal GPS perdu'))).toBe(false)
    })
  })

  describe("l'arrivée derrière soi", () => {
    // Un trajet de 600 m vers l'est dont l'arrivée a été mal placée : la vraie
    // porte est 200 m plus loin, et l'on continue.
    const [lon, lat] = [7.2, 47.9]
    const kx = 111_320 * Math.cos((lat * Math.PI) / 180)
    const xy = (x, y) => [lon + x / kx, lat + y / 110_540]
    const trajet = { ...boucle, distance_m: 600, geometry: [xy(0, 0), xy(300, 0), xy(600, 0)] }
    const droit = (de, a, y = 0) => Array.from({ length: Math.round((a - de) / 3) + 1 }, (_, i) => [de + i * 3, y])

    async function courir(points, props = {}) {
      const voice = await import('./voice')
      const { detourOnDevice } = await import('./engine/client')
      voice.speak.mockClear()
      detourOnDevice.mockReset()
      detourOnDevice.mockResolvedValue(null)
      const onStop = vi.fn()
      vi.useFakeTimers()
      try {
        render(<LiveRun route={trajet} request={{ lat, lon }} sport="run" stage={null} onPosition={() => {}} onStop={onStop} {...props} />)
        for (const [x, y] of points) {
          await act(async () => {
            await vi.advanceTimersByTimeAsync(1000)
            const [longitude, latitude] = xy(x, y)
            fixes({ coords: { longitude, latitude, accuracy: 5, altitude: null, speed: 3, heading: 90 }, timestamp: Date.now() })
          })
        }
        return { dit: voice.speak.mock.calls.map(([d]) => d), recalculs: detourOnDevice.mock.calls.length, onStop }
      } finally {
        vi.useRealTimers()
        detourOnDevice.mockReset()
      }
    }
    const alertes = (dit) => dit.filter((d) => /écarté|contresens|demi-tour|Te revoilà|chemin/i.test(d))

    it("dit une fois qu'on l'a dépassée, sans chercher de chemin pour y revenir", async () => {
      // Dans la rue d'à côté, à trente mètres : trop loin pour « arrivé ».
      const { dit, recalculs, onStop } = await courir([...droit(0, 500), ...droit(503, 900, 30)])
      expect(dit.filter((d) => d.startsWith("Tu as dépassé l'arrivée"))).toHaveLength(1)
      expect(alertes(dit)).toEqual([])
      expect(recalculs).toBe(0)
      expect(onStop).not.toHaveBeenCalled()
      expect(screen.getAllByText('C’était là').length).toBeGreaterThan(0)
    })

    it("la dit dépassée aussi quand elle est au bout d'une rue qu'on n'a pas prise", async () => {
      // Le 2 décembre : les 35 derniers mètres tournent à gauche, la sortie
      // continue tout droit, douze mètres à côté du tracé.
      const route = { ...trajet, distance_m: 635, geometry: [xy(0, 0), xy(300, 0), xy(600, 0), xy(600, 35)] }
      const { dit, recalculs } = await courir(droit(0, 900, -12), { route })
      expect(dit.filter((d) => d.startsWith("Tu as dépassé l'arrivée"))).toHaveLength(1)
      expect(alertes(dit)).toEqual([])
      expect(recalculs).toBe(0)
    })

    it("se tait après « Arrivée » quand l'arrêt automatique est coupé", async () => {
      ;(await import('./storage')).save({ autoFinish: false })
      const { dit, recalculs } = await courir(droit(0, 900))
      expect(dit.filter((d) => /^Arrivée/.test(d))).toHaveLength(1)
      expect(dit.some((d) => d.startsWith('Tu as dépassé'))).toBe(false)
      expect(alertes(dit)).toEqual([])
      expect(recalculs).toBe(0)
    })

    it('se tait aussi quand on continue une sortie déjà terminée', async () => {
      const { dit, recalculs } = await courir(droit(660, 900), { resuming: { over: 'arrived', covered: 600, elapsed: 200 } })
      expect(alertes(dit)).toEqual([])
      expect(recalculs).toBe(0)
    })

    it("signale toujours l'écart de qui quitte le tracé avant la fin", async () => {
      const { dit, recalculs } = await courir([...droit(0, 420), ...droit(0, 240).map(([m]) => [420, m])])
      expect(dit.some((d) => d.startsWith("Tu t'es écarté"))).toBe(true)
      expect(dit.some((d) => d.startsWith('Tu as dépassé'))).toBe(false)
      expect(recalculs).toBeGreaterThan(0)
    })
  })

  describe('un guidage qui réagit', () => {
    // 300 m vers le nord, à droite, puis 500 m vers l'est.
    const [lon, lat] = [7.2, 47.9]
    const kx = 111_320 * Math.cos((lat * Math.PI) / 180)
    const xy = (x, y) => [lon + x / kx, lat + y / 110_540]
    const coude = {
      ...boucle,
      distance_m: 800,
      geometry: [xy(0, 0), xy(0, 300), xy(500, 300)],
      instructions: [
        { dist_m: 0, turn: 'start', text: 'Départ.', road: null, caution: false, lon, lat },
        { dist_m: 300, turn: 'right', text: 'Tourne à droite sur Rue Haute', road: 'Rue Haute', caution: false, lon, lat: xy(0, 300)[1] },
        { dist_m: 800, turn: 'finish', text: 'Arrivée.', road: null, caution: false, lon: xy(500, 300)[0], lat: xy(500, 300)[1] },
      ],
    }

    /** Joue le scénario : `fix(x, y, cap)` puis une seconde, ou `silence(s)` sans GPS. */
    async function jouer(scenario) {
      const voice = await import('./voice')
      voice.speak.mockClear()
      const stage = document.createElement('div')
      document.body.appendChild(stage)
      const onPosition = vi.fn()
      const onStop = vi.fn()
      vi.useFakeTimers()
      try {
        render(<LiveRun route={coude} request={null} sport="run" stage={stage} onPosition={onPosition} onStop={onStop} />)
        const attendre = async (s) => {
          for (let i = 0; i < s; i += 1) await act(async () => vi.advanceTimersByTimeAsync(1000))
        }
        const fix = async (x, y, heading = 0, speed = 3) => {
          await attendre(1)
          await act(async () => {
            const [longitude, latitude] = xy(x, y)
            fixes({ coords: { longitude, latitude, accuracy: 5, altitude: null, speed, heading }, timestamp: Date.now() })
          })
        }
        const dit = () => voice.speak.mock.calls.map(([d]) => d)
        await scenario({ fix, attendre, dit, stage, onPosition, onStop })
      } finally {
        vi.useRealTimers()
        stage.remove()
      }
    }

    it('le virage raté se dit en moins de quinze secondes, et le retour aussi', async () => {
      await jouer(async ({ fix, dit, stage }) => {
        for (let y = 0; y <= 345; y += 3) await fix(0, y)
        expect(dit()).toContain('Demi-tour : ton virage est juste derrière.')
        expect(stage.textContent).toContain('Demi-tour')
        // Tant qu'on n'est pas revenu, un écart sous 45 m ne dit pas « te revoilà ».
        expect(dit()).not.toContain('Te revoilà sur le parcours.')
        for (let y = 342; y >= 303; y -= 3) await fix(0, y, 180)
        for (let x = 3; x <= 30; x += 3) await fix(x, 300, 90)
        expect(dit().filter((d) => d === 'Te revoilà sur le parcours.')).toHaveLength(1)
        expect(stage.textContent).not.toContain('juste derrière')
      })
    })

    it('GPS coupé, le virage s’annonce quand même, à l’allure tenue', async () => {
      await jouer(async ({ fix, attendre, dit, stage, onPosition }) => {
        for (let y = 0; y <= 180; y += 3) await fix(0, y)
        const avant = dit().length
        await attendre(30)
        expect(stage.textContent).toContain('GPS perdu, je te guide quand même')
        expect(dit()).toContain('Signal GPS perdu. Je te guide à ton allure.')
        // 90 m plus loin : le point a suivi la rue, avec sa marge d'erreur.
        const [[, y], , marge] = onPosition.mock.lastCall
        expect((y - lat) * 110_540).toBeCloseTo(270, -1)
        expect(marge).toBeGreaterThan(12)
        await attendre(12)
        expect(dit().slice(avant).some((d) => d.startsWith('C’est par ici : tourne à droite'))).toBe(true)
        // Au-delà de quatre-vingt-dix secondes, on ne devine plus.
        await attendre(60)
        expect(stage.textContent).not.toContain('je te guide quand même')
        expect(stage.textContent).toContain('GPS perdu')
      })
    })

    it('arrêté au moment où le GPS se coupe, il n’invente pas d’avancée', async () => {
      await jouer(async ({ fix, attendre, stage }) => {
        for (let y = 0; y <= 60; y += 3) await fix(0, y)
        for (let s = 0; s < 40; s += 1) await fix(0, 60, 0, 0)
        await attendre(30)
        expect(stage.textContent).not.toContain('je te guide quand même')
      })
    })

    it('la pause oubliée se lève, et rend ses mètres', async () => {
      await jouer(async ({ fix, dit, stage }) => {
        for (let y = 0; y <= 90; y += 3) await fix(0, y)
        await act(async () => screen.getByRole('button', { name: /pause/i }).click())
        for (let s = 0; s < 20; s += 1) await fix(0, 90, 0, 0)
        expect(stage.textContent).toContain('En pause')
        let y = 90
        while (stage.textContent.includes('En pause') && y < 200) await fix(0, (y += 3))
        expect(stage.textContent).toContain('C’est reparti')
        expect(dit().some((d) => /^C’est reparti\. Tes \d+ derniers mètres comptent\.$/.test(d))).toBe(true)
        expect(y).toBeLessThan(165)
        const compte = Number(/tes (\d+) m/.exec(stage.textContent)[1])
        expect(Math.abs(compte - (y - 90))).toBeLessThanOrEqual(10)
      })
    })
  })

  it('dit « demi-tour » à qui part du mauvais côté', async () => {
    // On sort de chez soi vers le nord, alors que la boucle part vers l'est et
    // revient par le nord : on court sa fin à rebours. L'app ne disait que
    // « Tu t'es écarté du parcours », sans dire de quel côté repartir.
    const voice = await import('./voice')
    voice.speak.mockClear()
    const grand = carre(7.2, 47.9, 300)
    const stage = document.createElement('div')
    document.body.appendChild(stage)
    render(
      <LiveRun
        route={{ ...boucle, geometry: grand, distance_m: 1200 }}
        request={null}
        sport="run"
        stage={stage}
        onPosition={() => {}}
        onStop={vi.fn()}
      />,
    )

    let t = Date.now()
    for (let m = 0; m <= 120; m += 20) {
      t += 6000
      await relever([grand[0][0], grand[0][1] + m / 110_540], t)
    }
    const dit = voice.speak.mock.calls.map(([d]) => d)
    expect(dit).toContain('Tu pars à contresens du parcours. Fais demi-tour.')
    expect(dit.some((d) => d.startsWith("Tu t'es écarté"))).toBe(false)
  })

  it('ne répète pas « pas de chemin de retour » à chaque essai', async () => {
    // Cinq minutes hors du tracé, sans chemin de retour : l'essai revenait
    // toutes les trente secondes, et la phrase avec lui — plus de soixante
    // fois de suite dans `LiveRun.voice.test.jsx`. Une voix qui radote, on la
    // coupe, et avec elle le prochain virage.
    const { detourOnDevice } = await import('./engine/client')
    const voice = await import('./voice')
    detourOnDevice.mockReset()
    detourOnDevice.mockResolvedValue(null)
    voice.speak.mockClear()
    vi.useFakeTimers()
    try {
      render(
        <LiveRun route={boucle} request={{ lat: 47.9, lon: 7.2 }} sport="run" stage={null} onPosition={() => {}} onStop={vi.fn()} />,
      )
      const [lon, lat] = geometry[0]
      const kx = 111_320 * Math.cos((lat * Math.PI) / 180)
      // Cent mètres au sud du carré, en allant et venant sur soixante mètres.
      const auSud = (k) => [lon + (15 * Math.abs((k % 8) - 4)) / kx, lat - 100 / 110_540]
      let t = Date.now()
      const pas = async (point) => {
        await act(async () => vi.advanceTimersByTimeAsync(5000))
        t += 5000
        await relever(point, t)
      }
      const sansChemin = () => voice.speak.mock.calls.filter(([d]) => d.startsWith('Pas de chemin de retour')).length

      await relever(geometry[0], t)
      for (let k = 0; k < 60; k += 1) await pas(auSud(k))
      // Les essais continuent — on aura bougé —, mais la phrase n'est dite qu'une fois.
      expect(detourOnDevice.mock.calls.length).toBeGreaterThanOrEqual(5)
      expect(sansChemin()).toBe(1)

      // Revenu sur le tracé puis reparti : c'est un autre écart, qui se dit.
      await pas(geometry[1])
      expect(voice.speak.mock.calls.map(([d]) => d)).toContain('Te revoilà sur le parcours.')
      for (let k = 0; k < 12; k += 1) await pas(auSud(k))
      expect(sansChemin()).toBe(2)
    } finally {
      vi.useRealTimers()
      detourOnDevice.mockReset()
    }
  })

  it('propose de signaler un passage fermé quand on rebrousse chemin', async () => {
    // Le portail fermé au bout de soixante mètres : on fait demi-tour sur le
    // tracé lui-même. Ce n'était pas « hors parcours », et l'app ne disait rien.
    const voice = await import('./voice')
    voice.speak.mockClear()
    const stage = document.createElement('div')
    document.body.appendChild(stage)
    render(<LiveRun route={boucle} request={null} sport="run" stage={stage} onPosition={() => {}} onStop={vi.fn()} />)

    let t = Date.now()
    const aller = geometry.slice(0, 4) // jusqu'à soixante mètres
    for (const point of aller) {
      t += 6000
      await relever(point, t)
    }
    for (const point of [...aller].reverse()) {
      t += 6000
      await relever(point, t)
    }
    expect(voice.speak.mock.calls.some(([d]) => d.startsWith('Tu reviens sur tes pas'))).toBe(true)

    await act(async () => {
      screen.getByText('Passage fermé').click()
    })
    // Le portail est signalé là où l'on a fait demi-tour, pas là où l'on est
    // soixante mètres plus loin.
    const [signale] = activeReports()
    expect(signale.kind).toBe('closed')
    expect(signale.lon).toBeCloseTo(aller.at(-1)[0], 5)
    expect(signale.lat).toBeCloseTo(aller.at(-1)[1], 5)
    expect(screen.getByText('Noté')).toBeTruthy()
    stage.remove()
  })

  it('garde le signalement fait en courant', async () => {
    render(
      <LiveRun route={boucle} request={null} sport="run" stage={null} onPosition={() => {}} onStop={vi.fn()} />,
    )
    await relever(geometry[2], Date.now())

    await act(async () => {
      screen.getByText('Signaler').click()
    })
    await act(async () => {
      screen.getByText('Passage fermé').click()
    })

    const gardes = activeReports()
    expect(gardes).toHaveLength(1)
    expect(gardes[0].kind).toBe('closed')
    // À l'endroit où l'on se trouvait, pas ailleurs.
    expect(gardes[0].lon).toBeCloseTo(geometry[2][0], 5)

    // Un appui de trop se retire aussitôt.
    await act(async () => {
      screen.getByRole('button', { name: 'Annuler' }).click()
    })
    expect(activeReports()).toHaveLength(0)
  })

  it('« Pas de trottoir » vaut pour la prochaine fois : on y est, on ne fait pas demi-tour', async () => {
    const { detourOnDevice } = await import('./engine/client')
    detourOnDevice.mockClear()
    const rue = { ...boucle, segments: [{ length_m: boucle.distance_m, road: 'Rue du Lac', level: 'safe', separation: 1.5, speed_kmh: 50 }] }
    render(<LiveRun route={rue} request={{ distance_km: 2 }} sport="run" stage={null} onPosition={() => {}} onStop={vi.fn()} />)
    await relever(geometry[2], Date.now())
    await act(async () => {
      screen.getByText('Signaler').click()
    })
    // Le temps de choisir, on avance : c'est l'endroit du premier appui qui compte.
    await relever(geometry[4], Date.now() + 12_000)
    await act(async () => {
      screen.getByText('Pas de trottoir').click()
    })
    expect(activeReports()[0]).toMatchObject({ kind: 'nowalk', name: 'Rue du Lac' })
    expect(activeReports()[0].lon).toBeCloseTo(geometry[2][0], 5)
    expect(activeReports()[0].line.length).toBeGreaterThan(1)
    expect(detourOnDevice).not.toHaveBeenCalled()
  })
})

/**
 * « Rentrer au départ », en pause : une blessure, un orage, la nuit. Le moteur
 * est simulé — `engine/reroute.test.js` vérifie le chemin lui-même ; ici, ce
 * que l'app en fait.
 */
describe('rentrer au départ', () => {
  beforeEach(() => {
    localStorage.clear()
    fixes = null
  })
  afterEach(() => {
    cleanup()
  })

  // Le coin opposé du carré, à 140 m du départ.
  const loin = geometry[10]

  /** Une sortie guidée, un relevé à `point`, puis la pause. */
  async function enPause(point) {
    const onReroute = vi.fn()
    render(
      <LiveRun route={boucle} request={{ lat: 47.9, lon: 7.2 }} sport="run" stage={null} onPosition={() => {}} onReroute={onReroute} onStop={vi.fn()} />,
    )
    await relever(point, Date.now())
    await act(async () => {
      screen.getByLabelText('Mettre en pause').click()
    })
    return onReroute
  }

  async function rentrer() {
    await act(async () => {
      screen.getByText('Rentrer au départ').click()
      await new Promise((r) => setTimeout(r, 0))
    })
  }

  it('remplace la fin de la boucle par le chemin de la porte, et repart guidé', async () => {
    const { detourOnDevice } = await import('./engine/client')
    const voice = await import('./voice')
    detourOnDevice.mockClear()
    voice.speak.mockClear()
    detourOnDevice.mockResolvedValueOnce({
      coords: [loin, geometry[15], geometry[0]],
      connectM: 200,
      joinIndex: geometry.length - 1,
      steps: [{ dist_m: 0, turn: 'left', angle: 0, road: null, text: 'Tourne à gauche pour rentrer.', lon: loin[0], lat: loin[1], caution: false }],
    })
    const onReroute = await enPause(loin)
    await rentrer()

    // Le moteur vise le départ du parcours, la distance prévue oubliée.
    expect(detourOnDevice.mock.calls[0][0].home).toEqual(geometry[0])
    const next = onReroute.mock.calls[0][0]
    expect(next.home).toBe(true)
    expect(next.instructions.at(-1).text).toBe('Te voilà rentré au départ.')
    expect(voice.speak).toHaveBeenCalledWith('Retour au départ. Tourne à gauche pour rentrer. Le départ est à 200 mètres.')
    // La pause est levée — en pause, la voix se tairait — et le bouton s'efface.
    expect(screen.getByLabelText('Mettre en pause')).toBeTruthy()
    expect(screen.queryByText('Rentrer au départ')).toBeNull()
  })

  it('le dit et garde la boucle quand il n’y a pas de chemin sûr', async () => {
    const { detourOnDevice } = await import('./engine/client')
    const voice = await import('./voice')
    detourOnDevice.mockClear()
    voice.speak.mockClear()
    detourOnDevice.mockResolvedValueOnce(null)
    const onReroute = await enPause(loin)
    await rentrer()

    expect(screen.getByText("Pas de chemin sûr d'ici : la boucle reste ton parcours.")).toBeTruthy()
    expect(voice.speak).toHaveBeenCalledWith("Je n'ai pas trouvé de chemin sûr pour rentrer d'ici. Je garde la boucle.")
    expect(onReroute).not.toHaveBeenCalled()
    // Toujours en pause, sur la boucle : on peut réessayer plus loin.
    expect(screen.getByText('Rentrer au départ')).toBeTruthy()
  })

  it('ne calcule rien à deux pas de la porte', async () => {
    const { detourOnDevice } = await import('./engine/client')
    detourOnDevice.mockClear()
    await enPause(geometry[1]) // vingt mètres
    await rentrer()

    expect(detourOnDevice).not.toHaveBeenCalled()
    expect(screen.getByText('Tu es déjà au départ : termine quand tu veux.')).toBeTruthy()
  })
})

describe('la distance et les kilomètres', () => {
  beforeEach(() => {
    localStorage.clear()
    fixes = null
  })
  afterEach(() => {
    cleanup()
  })

  const [lon, lat] = [7.2, 47.9]
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180)
  const est = (m) => [lon + m / kx, lat]
  let now = null
  beforeEach(() => {
    now = vi.spyOn(Date, 'now')
  })
  afterEach(() => {
    now.mockRestore()
  })

  /** Une course libre qu'on termine en pause, pour lire le bilan. */
  async function courir(relevés) {
    const onStop = vi.fn()
    now.mockReturnValue(relevés[0][1])
    render(<LiveRun route={null} request={null} sport="run" stage={null} onPosition={() => {}} onStop={onStop} />)
    for (const [m, t, nord = 0] of relevés) {
      // Le chrono suit l'horloge du téléphone : on la fait avancer avec les relevés.
      now.mockReturnValue(t)
      await act(async () => {
        fixes({ coords: { longitude: est(m)[0], latitude: lat + nord / 111_320, accuracy: 5, altitude: null, speed: 3 }, timestamp: t })
        await Promise.resolve()
      })
    }
    await act(async () => {
      screen.getByLabelText('Mettre en pause').click()
    })
    await act(async () => {
      screen.getByText('Terminer').click()
    })
    return onStop.mock.calls[0][0]
  }

  it('ne compte pas le tremblement de côté du GPS', async () => {
    const t0 = 1_700_000_000_000
    // Mille mètres tout droit, un relevé par seconde, qui tremble de 60 cm.
    const droit = Array.from({ length: 401 }, (_, i) => [i * 2.5, t0 + i * 1000, i % 2 ? 0.3 : -0.3])
    const { distance } = await courir(droit)
    expect(distance).toBeGreaterThan(990)
    expect(distance).toBeLessThan(1006)
  })

  it('compte les mètres courus sous un tunnel, pas un saut du GPS', async () => {
    const t0 = 1_700_000_000_000
    // Trois cents mètres sans signal, en une minute et demie : c'est courable.
    const tunnel = await courir([[0, t0], [10, t0 + 3000], [310, t0 + 93_000], [320, t0 + 96_000]])
    expect(tunnel.distance).toBeGreaterThan(310)
    // Le même saut en une seconde, c'est le GPS qui s'égare.
    cleanup()
    const saut = await courir([[0, t0], [10, t0 + 3000], [310, t0 + 4000], [320, t0 + 7000]])
    expect(saut.distance).toBeLessThan(30)
  })

  it('dit le temps du kilomètre qui vient de passer', async () => {
    const voice = await import('./voice')
    voice.speak.mockClear()
    const t0 = 1_700_000_000_000
    // Quatre mètres par seconde : 250 secondes au kilomètre.
    const relevés = []
    for (let m = 0; m <= 1040; m += 20) relevés.push([m, t0 + m * 250])
    await courir(relevés)
    const dit = voice.speak.mock.calls.map(([d]) => d)
    // La borne tombe au relevé qui la franchit, un pas de vingt mètres plus loin.
    // Par son rang, pas « ce kilomètre » ; et sans moyenne au premier, qui
    // répéterait le même temps.
    expect(dit).toEqual([expect.stringMatching(/^Premier kilomètre à 4 minutes 1\d\.$/)])
  })

  it('dit les bornes suivantes par leur rang, avec la moyenne', async () => {
    const voice = await import('./voice')
    voice.speak.mockClear()
    const t0 = 1_700_000_000_000
    const relevés = []
    for (let m = 0; m <= 3040; m += 20) relevés.push([m, t0 + m * 250])
    await courir(relevés)
    const dit = voice.speak.mock.calls.map(([d]) => d)
    expect(dit).toEqual([
      expect.stringMatching(/^Premier kilomètre à 4 minutes 1\d\.$/),
      expect.stringMatching(/^Deuxième kilomètre à 4 minutes 1\d\. Allure moyenne 4 minutes 1\d\.$/),
      expect.stringMatching(/^Troisième kilomètre à 4 minutes 1\d\. Allure moyenne 4 minutes 1\d\.$/),
    ])
  })
})

// Le kilomètre où l'app s'est fermée ne comptait que sa fin : 600 m chronométrés
// passaient pour le kilomètre le plus rapide de la sortie, et pour un record.
describe('une sortie reprise en plein kilomètre', () => {
  const [lon, lat] = [7.2, 47.9]
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180)
  let now = null
  beforeEach(() => {
    localStorage.clear()
    fixes = null
    now = vi.spyOn(Date, 'now')
  })
  afterEach(() => {
    now.mockRestore()
    cleanup()
  })

  it('compte ce kilomètre en entier', async () => {
    const t0 = 1_700_000_000_000
    const onStop = vi.fn()
    now.mockReturnValue(t0)
    // 1 400 m en 7 min : 5 min au premier kilomètre, 2 min sur les 400 m suivants.
    render(<LiveRun route={null} request={null} sport="run" stage={null} resuming={{ covered: 1400, elapsed: 420, splits: [{ km: 1, seconds: 300 }], trail: [], trailT: [] }} onPosition={() => {}} onStop={onStop} />)
    for (let m = 0; m <= 640; m += 20) {
      now.mockReturnValue(t0 + m * 300)
      await relever([lon + m / kx, lat], t0 + m * 300)
    }
    await act(async () => screen.getByLabelText('Mettre en pause').click())
    await act(async () => screen.getByText('Terminer').click())
    const { splits } = onStop.mock.calls[0][0]
    expect(splits.map((s) => s.km)).toEqual([1, 2])
    expect(splits[1].seconds).toBeGreaterThan(290)
    expect(splits[1].seconds).toBeLessThan(320)
  })
})

describe('les arrêts en chemin', () => {
  beforeEach(() => {
    localStorage.clear()
    fixes = null
  })
  afterEach(() => cleanup())

  it("annonce le point d'eau à l'approche, une seule fois", async () => {
    const voice = await import('./voice')
    voice.speak.mockClear()
    // Un point d'eau sur le deuxième côté du carré, à 150 m du départ.
    const arrets = [{ kind: 'water', lat: geometry[7][1], lon: geometry[7][0], along: 150, off: 0 }]
    render(
      <LiveRun route={boucle} request={null} sport="run" stage={null} stops={arrets} onPosition={() => {}} onStop={() => {}} />,
    )
    let t = Date.now()
    for (const point of geometry.slice(0, 7)) {
      t += 2000
      await relever(point, t)
    }
    const dit = voice.speak.mock.calls.map(([d]) => d).filter((d) => d.startsWith("Point d'eau"))
    expect(dit).toHaveLength(1)
    expect(dit[0]).toMatch(/^Point d'eau dans \d+ mètres\.$/)
    // Et l'écran le montre, avec sa distance.
    expect(document.querySelector('.runbar__row')?.textContent).toMatch(/^\d+ mpoint d'eau$/)
  })
})

/** Prévenir avant une route passante, et laisser la contourner d'un doigt. */
describe('la route passante devant soi', () => {
  afterEach(cleanup)
  const [lon, lat] = [7.2, 47.9]
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180)
  const xy = (x, y) => [lon + x / kx, lat + y / 110_540]
  const line = Array.from({ length: 21 }, (_, i) => xy(i * 100, 0))
  const rue = (from, to, watched) => ({ coords: line.slice(from / 100, to / 100 + 1), length_m: to - from, level: watched ? 'caution' : 'safe', separation: watched ? 0 : 2, speed_kmh: 50, road: 'Rue' })
  const parcours = { ...boucle, distance_m: 2000, geometry: line, segments: [rue(0, 600, false), rue(600, 1200, true), rue(1200, 2000, false)] }
  const trouve = {
    coords: [xy(330, 0), xy(330, 100), xy(1200, 100), xy(1200, 0)], connectM: 1070, joinIndex: 12, crossings: [],
    segments: [{ coords: [xy(330, 0), xy(330, 100), xy(1200, 100), xy(1200, 0)], length_m: 1070, level: 'safe', separation: 2, speed_kmh: 30, road: 'Rue Calme' }],
    steps: [{ dist_m: 0, turn: 'left', angle: -90, road: 'Rue Calme', text: 'Tourne à gauche dans la rue Calme pour rejoindre le parcours.', lon, lat, caution: false }],
  }

  async function approcher(reponse) {
    const { detourOnDevice } = await import('./engine/client')
    const voice = await import('./voice')
    detourOnDevice.mockReset()
    detourOnDevice.mockImplementation(reponse)
    voice.speak.mockClear()
    const onReroute = vi.fn()
    render(<LiveRun route={parcours} request={{ lat, lon }} sport="run" stage={null} onPosition={() => {}} onReroute={onReroute} onStop={vi.fn()} />)
    let at = Date.now()
    for (let x = 0; x <= 330; x += 10) await relever(xy(x, 0), (at += 3000))
    const dit = () => voice.speak.mock.calls.map(([d]) => d)
    return { detourOnDevice, dit, onReroute, courir: async (from, to) => { for (let x = from; x <= to; x += 10) await relever(xy(x, 0), (at += 3000)) } }
  }

  it('prévient une fois, et le bouton recalcule un chemin qui l’évite', async () => {
    const { detourOnDevice, dit, onReroute } = await approcher(async () => trouve)
    expect(dit().filter((d) => d.startsWith('Route passante'))).toEqual(['Route passante dans 300 mètres, sur 600 mètres. Touche « Contourner » pour l’éviter.'])
    expect(detourOnDevice.mock.calls[0][0]).toMatchObject({ around: [600, 1200], watched: [[600, 1200]] })
    await act(async () => {
      screen.getByRole('button', { name: 'Contourner' }).click()
      await new Promise((r) => setTimeout(r, 0))
    })
    const next = onReroute.mock.calls[0][0]
    expect(next.avoided[0]).toHaveLength(7)
    expect(dit().at(-1)).toMatch(/^Route évitée\. Tourne à gauche dans la rue Calme/)
    expect(screen.getByText('200 m de plus')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Contourner' })).toBeNull()
  })

  // Reprise sans les rues du parcours, la sortie se taisait devant chaque route
  // passante, et « Signaler » ne savait plus dans quelle rue on court.
  it('prévient encore après une coupure de l’app', async () => {
    const { saveRun } = await import('./runState')
    saveRun.mockClear()
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    render(<LiveRun route={parcours} request={null} sport="run" stage={null} onPosition={() => {}} onStop={vi.fn()} />)
    await act(async () => vi.advanceTimersByTime(1000))
    const kept = JSON.parse(JSON.stringify(saveRun.mock.calls.at(-1)[0]))
    vi.useRealTimers()
    expect(kept.route.segments.map((s) => s.coords)).toEqual([undefined, undefined, undefined])
    cleanup()
    const voice = await import('./voice')
    voice.speak.mockClear()
    render(<LiveRun route={kept.route} request={null} sport="run" stage={null} resuming={kept} onPosition={() => {}} onStop={vi.fn()} />)
    let at = Date.now()
    for (let x = 0; x <= 330; x += 10) await relever(xy(x, 0), (at += 3000))
    expect(voice.speak.mock.calls.map(([d]) => d).filter((d) => d.startsWith('Route passante'))).toHaveLength(1)
  })

  it('sans chemin plus calme, le dit sans proposer de bouton', async () => {
    const { dit, courir } = await approcher(async () => null)
    expect(dit().filter((d) => d.startsWith('Route passante'))).toEqual(['Route passante dans 300 mètres, sur 600 mètres. Attention aux voitures.'])
    expect(screen.queryByRole('button', { name: 'Contourner' })).toBeNull()
    expect(screen.getByText('route passante')).toBeTruthy()
    await courir(340, 640)
    expect(dit().filter((d) => d.startsWith('Route passante'))).toHaveLength(1)
    expect(screen.queryByText('route passante')).toBeNull()
  })
})

/**
 * « Rentrer », en course libre : on est parti sans parcours, et l'on ne sait plus par
 * où revenir. Le chemin arrive sans relancer la sortie, et se retire d'un doigt.
 */
describe('rentrer d’une course libre', () => {
  beforeEach(() => {
    localStorage.clear()
    fixes = null
  })
  afterEach(cleanup)

  const loin = geometry[10]
  const chemin = {
    coords: geometry.slice(10),
    connectM: 200,
    joinIndex: 1,
    grade: 'B',
    steps: [{ dist_m: 0, turn: 'left', angle: 0, road: null, text: 'Tourne à gauche.', lon: loin[0], lat: loin[1], caution: false }],
  }

  async function partir() {
    const props = { onReroute: vi.fn(), onStop: vi.fn(), wayBack: vi.fn(() => ({ lat: 47.9, lon: 7.2 })) }
    render(<LiveRun route={null} request={null} sport="run" stage={null} onPosition={() => {}} {...props} />)
    await relever(geometry[0], Date.now())
    await relever(loin, Date.now() + 60_000)
    return props
  }
  const toucher = (nom) =>
    act(async () => {
      screen.getByRole('button', { name: nom }).click()
      await new Promise((r) => setTimeout(r, 0))
    })

  it('demande le chemin du départ, montre sa note, et garde la même sortie', async () => {
    const { detourOnDevice } = await import('./engine/client')
    detourOnDevice.mockReset()
    detourOnDevice.mockResolvedValueOnce(chemin)
    const abonnement = fixes
    const { onReroute, wayBack } = await partir()
    await toucher('Rentrer au départ')

    expect(abonnement).toBeNull()
    expect(wayBack).toHaveBeenCalledWith(geometry[0], loin)
    expect(detourOnDevice.mock.calls[0][0]).toMatchObject({ home: geometry[0], position: loin })
    expect(onReroute.mock.calls[0][0]).toMatchObject({ home: true })
    expect(document.querySelector('.grade--B')).toBeTruthy()

    await toucher('Annuler le retour')
    expect(onReroute).toHaveBeenLastCalledWith(null)
    expect(screen.getByRole('button', { name: 'Rentrer au départ' })).toBeTruthy()
  })

  it('sur le chemin du retour, l’arrivée termine la sortie', async () => {
    const { detourOnDevice } = await import('./engine/client')
    detourOnDevice.mockReset()
    detourOnDevice.mockResolvedValueOnce(chemin)
    const { onStop } = await partir()
    await toucher('Rentrer au départ')
    let t = Date.now() + 120_000
    for (const point of [...geometry.slice(10), geometry[0], geometry[1], geometry[2]]) await relever(point, (t += 7_000))
    expect(onStop).toHaveBeenCalled()
    expect(onStop.mock.calls[0][0]).toMatchObject({ arrived: true, rerouted: false })
  })

  it('sans chemin, le dit, et la course libre continue', async () => {
    const { detourOnDevice } = await import('./engine/client')
    detourOnDevice.mockReset()
    detourOnDevice.mockResolvedValueOnce(null)
    const { onReroute } = await partir()
    await toucher('Rentrer au départ')
    expect(screen.getByText('Pas de chemin sûr d’ici')).toBeTruthy()
    expect(onReroute).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Rentrer au départ' })).toBeTruthy()
  })
})

describe('écarté du parcours', () => {
  beforeEach(() => {
    localStorage.clear()
    fixes = null
  })
  afterEach(cleanup)

  it('dit à la carte où le retrouver, et se tait une fois dessus', async () => {
    const onGuide = vi.fn()
    render(<LiveRun route={boucle} request={null} sport="run" stage={null} onPosition={() => {}} onGuide={onGuide} onStop={vi.fn()} />)
    let t = Date.now()
    for (const point of geometry.slice(0, 5)) await relever(point, (t += 7_000))
    expect(onGuide.mock.lastCall[0].rejoin).toBeNull()
    const [lon, lat] = geometry[4]
    for (let i = 1; i <= 12; i += 1) await relever([lon + 0.0004, lat - 0.0003 * i], (t += 7_000))
    expect(onGuide.mock.lastCall[0].rejoin).toHaveLength(2)
  })
})
