/** @vitest-environment jsdom */
/**
 * L'app entière, sans carte ni moteur : ce qui se joue entre deux écrans, et que
 * les essais de chaque écran, seuls, ne peuvent pas voir.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const asked = []
// Ce que l'app donne à la carte.
const map = {}
const phone = { on: false, outsideZone: false }
vi.mock('./platform', async (original) => ({ ...(await original()), isNative: () => phone.on }))
vi.mock('./native', () => ({
  watchPosition: (onFix) => {
    phone.fix = onFix
    return () => {}
  },
  tickHaptic: () => {},
  appVersion: async () => null,
  pulseHaptic: () => {},
  stopSpeechNative: () => {},
  onOpenedUrl: (handlers) => Object.assign(phone, handlers),
}))
vi.mock('./api', async (original) => ({
  ...(await original()),
  generateLoops: async (request) => {
    asked.push(request)
    await phone.searching
    if (phone.outsideZone) throw Object.assign(new Error('Hors de la zone'), { outsideZone: true })
    return { routes: [route('trouvée')], rejected: [], meta: { engine: 'local' } }
  },
  searchPlaces: async () => [],
  describePlace: async () => null,
}))
vi.mock('./engine/client', () => {
  const idle = vi.fn(async () => null)
  const names = ['avoidOnDevice', 'clearEngineData', 'cyclewaysOnDevice', 'detourOnDevice', 'dropZoneOnDevice', 'keepZoneOnDevice', 'leastThroughOnDevice', 'matchOnDevice', 'planOnDevice', 'prefetchOnDevice', 'reliefHintOnDevice', 'reverseOnDevice', 'tryWishesOnDevice']
  return { ...Object.fromEntries(names.map((name) => [name, idle])), matchOnDevice: vi.fn(async () => null) }
})
vi.mock('./MapView.jsx', () => ({
  default: (props) => {
    Object.assign(map, props)
    return null
  },
}))
vi.mock('./Launch.jsx', () => ({ default: () => null }))
vi.mock('maplibre-gl', () => ({ default: {} }))
globalThis.ResizeObserver = class {
  observe() {}
  disconnect() {}
}
globalThis.CSS ??= { escape: String }
Element.prototype.scrollTo ??= () => {}
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} })

const route = (id, more = {}) => ({
  id,
  name: `Boucle ${id}`,
  bearing: 90,
  geometry: [[6.1262, 45.8985], [6.1362, 45.8985], [6.1362, 45.9085], [6.1262, 45.8985]],
  distance_m: 8000,
  duration_s: 2800,
  ascent_m: 40,
  safety: { grade: 'A', label: 'Très sûr', notes: [] },
  segments: [],
  crossings: [],
  instructions: [],
  elevation_profile: [],
  ...more,
})

const App = (await import('./App.jsx')).default
const { matchOnDevice } = await import('./engine/client')

/** L'app ouverte, avec ce que le téléphone a gardé. */
const open = (stored = {}) => {
  localStorage.setItem('lacet.accueil', 'oui')
  localStorage.setItem('lacet.visite', 'oui')
  localStorage.setItem('lacet.v1', JSON.stringify({ locate: false, recentPlaces: [{ label: 'Rue Royale', sub: 'Annecy', lat: 45.8985, lon: 6.1262, at: 1 }], ...stored }))
  return render(<App />)
}
const tap = (name) => fireEvent.click(screen.getByRole('button', { name }))
const found = (n) => waitFor(() => expect(asked).toHaveLength(n))
const ZONE = { id: 'z1', name: 'Forêt', lat: 45.905, lon: 6.131, radius_m: 200, on: true }
const MIDI = { id: 'q1', name: 'Le midi', params: { mode: 'distance', distance_km: 7 } }
/** « Mon compte », jusqu'à la page voulue : son code se charge à l'ouverture. */
const account = async (...pages) => {
  fireEvent.click(screen.getAllByRole('button', { name: 'Mon compte' }).at(-1))
  for (const name of pages) fireEvent.click(await screen.findByRole('button', { name }, { timeout: 5000 }))
}

describe('l’app entière', () => {
  // À midi, toujours : passé vingt heures l'app ne propose plus d'idée du jour, et la
  // compilation de l'iPhone échouait donc chaque soir, de 21 h à 1 h.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-15T12:00:00') })
    asked.length = 0
  })
  afterEach(() => {
    vi.useRealTimers()
    cleanup()
    localStorage.clear()
    Object.assign(phone, { on: false, outsideZone: false })
    delete phone.onShortcut
    delete phone.searching
  })

  // La demande d'après une séance repartait avec la séance : on demandait
  // « 12 km », et l'app cherchait de nouveau où courir huit fois une minute.
  describe('après une séance, une autre demande oublie la séance', () => {
    const afterWorkout = async (stored) => {
      open(stored)
      tap(/^Séance/)
      tap('5 fois 400 m')
      tap('Trouver où')
      await found(1)
      expect(asked[0].workout).toBeTruthy()
      tap('Revenir au générateur')
      tap(/^Rue Royale/)
    }

    it('une recherche gardée', async () => {
      await afterWorkout({ searches: [MIDI] })
      fireEvent.click(screen.getByText('Le midi'))
      await found(2)
      expect(asked[1]).toMatchObject({ distance_km: 7 })
      expect(asked[1].workout).toBeUndefined()
    })

    it('une demande écrite', async () => {
      await afterWorkout()
      fireEvent.change(screen.getByRole('combobox'), { target: { value: '12 km plat' } })
      tap('Trouver ma boucle')
      await found(2)
      expect(asked[1]).toMatchObject({ distance_km: 12, elevation: 'flat' })
      expect(asked[1].workout).toBeUndefined()
    })
  })

  // Réglée avec des compteurs, du temps où ils existaient : elle n'a pas de phrase.
  it('une séance gardée avant Milo se rouvre écrite, et cherche le même effort', async () => {
    open({ workouts: { last: {}, kept: [{ kind: 'hill', n: 5, fast: { s: 90 } }] } })
    tap(/^Séance/)
    tap('5 × 1 min 30 · En côte')
    expect(screen.getByLabelText('Ta séance').value).toBe('5 côtes de 1 min 30')
    expect(screen.getByRole('button', { name: 'Ne plus garder cette séance' })).toBeTruthy()
    tap('Trouver où')
    await found(1)
    expect(asked[0].workout.parts.filter((p) => p.fast)).toEqual(Array(5).fill({ fast: true, s: 90 }))
  })

  // L'idée du jour prenait l'accueil, et les conseils attendaient qu'elle parte : on
  // avait cherché trois boucles sans en avoir lu un (vu sur l'iPhone, 25 décembre 2026).
  it('au premier lancement, les conseils passent avant l’idée du jour', async () => {
    const ran = (days) => ({ ...route(`r${days}`), sport: 'run', ranAt: new Date(Date.now() - days * 864e5).toISOString(), actual_distance_m: 8000, actual_duration_s: 2800 })
    open({ history: [1, 3, 5, 8].map(ran) })
    cleanup()
    asked.length = 0
    localStorage.removeItem('lacet.visite')
    render(<App />)
    expect(await screen.findByText('Glisse pour choisir ta distance', {}, { timeout: 4000 })).toBeTruthy()
    expect(screen.queryByText('L’idée du jour')).toBeNull()
    expect(asked).toHaveLength(0)
    tap('Passer')
    expect(await screen.findByText('L’idée du jour')).toBeTruthy()
    expect(screen.queryByText('Glisse pour choisir ta distance')).toBeNull()
  })

  it('un onglet retiré de l’accueil rend la main à « Boucle », tout de suite et à la prochaine ouverture', async () => {
    open({ goal: 'journey' })
    tap("Choisir l'arrivée")
    cleanup()
    open({ goal: 'journey', params: { hiddenFilters: ['journey'] } })
    expect(await screen.findByRole('button', { name: 'Trouver ma boucle' })).toBeTruthy()
    cleanup()
    open({ goal: 'journey' })
    await account(/^Accueil/, 'Aller à…')
    tap('Explorer')
    expect(await screen.findByRole('button', { name: 'Trouver ma boucle' })).toBeTruthy()
    expect(JSON.parse(localStorage.getItem('lacet.v1'))).toMatchObject({ goal: 'loop', params: { hiddenFilters: ['journey'] } })
  })

  // Le relecteur d'Apple, en Californie, n'a que ce chemin-là pour voir le guidage. La
  // recherche pose le repère sur la rue, à quelques mètres du point d'Annecy : l'app ne
  // reconnaissait plus son départ, et la sortie attendait un GPS qui n'y serait jamais.
  it('d’« Essayer à Annecy » à « Démarrer », la sortie est simulée', async () => {
    open()
    phone.outsideZone = true
    tap('Trouver ma boucle')
    const demo = await screen.findByRole('button', { name: 'Essayer à Annecy' })
    Object.assign(phone, { on: true, outsideZone: false })
    fireEvent.click(demo)
    fireEvent.click(await screen.findByRole('button', { name: 'Démarrer' }))
    phone.on = false
    expect(await screen.findByText('Sortie simulée', {}, { timeout: 6000 })).toBeTruthy()
  }, 10000)

  // La page d'un lien, « J'ai l'app : ouvrir dans Lacet » (`loopPage.js`).
  describe('la boucle d’un ami, ouverte depuis son lien', () => {
    const LOOP = { kind: 'loop', grade: 'A', sport: 'bike', distanceM: 6500, durationS: 1500, hidden: true, line: route('x').geometry.slice(0, 3) }
    /** L'app sur le téléphone, prête à recevoir un lien. */
    const onPhone = async (stored) => {
      phone.on = true
      open(stored)
      await waitFor(() => expect(phone.onShortcut).toBeTruthy())
    }
    const receive = (loop = LOOP) => act(async () => phone.onShortcut(loop))
    const kept = () => JSON.parse(localStorage.getItem('lacet.v1')).favorites ?? []

    beforeEach(() => {
      matchOnDevice.mockReset()
      matchOnDevice.mockImplementation(async ({ trace, name }) => ({ route: route('reconnue', { name, geometry: trace, imported: true, matched: true }) }))
    })

    it('s’affiche prête à partir, dans son sport, dit qu’il manque un bout, et reste dans « Mes parcours »', async () => {
      await onPhone()
      await receive()
      expect(await screen.findByRole('heading', { name: 'Boucle d’un ami' })).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Démarrer' })).toBeTruthy()
      expect(screen.getByText('Il manque un bout')).toBeTruthy()
      expect(matchOnDevice.mock.calls[0][0]).toMatchObject({ sport: 'bike', trace: LOOP.line })
      expect(JSON.parse(localStorage.getItem('lacet.v1')).params.sport).toBe('bike')
      expect(kept()).toMatchObject([{ name: 'Boucle d’un ami', grade: 'A', hidden: true }])
    })

    it('entière, ne dit rien de tel', async () => {
      await onPhone()
      await receive({ ...LOOP, hidden: false })
      expect(await screen.findByRole('heading', { name: 'Boucle d’un ami' })).toBeTruthy()
      expect(screen.queryByText('Il manque un bout')).toBeNull()
    })

    // On retouche le lien pour retrouver la boucle : le nom qu'on lui a donné s'y perdait.
    it('déjà gardée, se rouvre telle quelle, sous le nom qu’on lui a donné', async () => {
      await onPhone()
      await receive()
      await screen.findByRole('heading', { name: 'Boucle d’un ami' })
      const [first] = kept()
      cleanup()
      delete phone.onShortcut
      await onPhone({ favorites: [{ ...first, name: 'Chez Léa' }] })
      await receive()
      expect(await screen.findByRole('heading', { name: 'Chez Léa' })).toBeTruthy()
      expect(matchOnDevice).toHaveBeenCalledTimes(1)
      expect(kept()).toHaveLength(1)
    })

    // L'app garde en mémoire l'écran qu'on a quitté : la boucle s'ouvrait derrière, sans se montrer.
    it.each([
      ['les filtres', () => tap('Mixte')],
      ['la recherche d’un lieu', () => tap(/^Rue Royale/)],
      ['un lieu touché sur la carte', () => act(() => map.onSpot({ lat: 45.905, lon: 6.131, label: 'Le lac' }))],
    ])('prend la place de ce qui était resté ouvert : %s', async (_, leave) => {
      await onPhone()
      leave()
      await receive()
      expect(await screen.findByRole('button', { name: 'Démarrer' })).toBeTruthy()
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(screen.queryByRole('combobox')).toBeNull()
    })

    it('ouverte pendant une recherche, ne cède pas la place à ses boucles', async () => {
      let answer
      phone.searching = new Promise((done) => {
        answer = done
      })
      await onPhone()
      tap('Trouver ma boucle')
      await receive()
      expect(await screen.findByRole('heading', { name: 'Boucle d’un ami' })).toBeTruthy()
      await act(async () => answer())
      expect(screen.getByRole('heading', { name: 'Boucle d’un ami' })).toBeTruthy()
    })

    // L'app s'ouvre par le lien, la boucle s'affiche, le GPS répond : la carte partait à Lyon.
    it('ouverte avant que le GPS réponde, garde la carte sur elle', async () => {
      await onPhone({ locate: true, recentPlaces: [] })
      await receive()
      await screen.findByRole('heading', { name: 'Boucle d’un ami' })
      await act(async () => phone.fix({ coords: { latitude: 45.7578, longitude: 4.832, accuracy: 8 } }))
      expect(map.start).toMatchObject({ lat: 45.7578 })
      expect(map.focus).toBeNull()
    })

    // Un GPX ouvert depuis une autre app entre par la même porte.
    describe.each([
      ['Boucle d’un ami', () => phone.onShortcut(LOOP)],
      ['Tour du lac', () => phone.onFile({ name: 'x.gpx', text: async () => `<gpx><trk><name>Tour du lac</name><trkseg>${LOOP.line.map(([lon, lat]) => `<trkpt lat="${lat}" lon="${lon}"/>`).join('')}</trkseg></trk></gpx>` })],
    ])('« %s » attend son tour', (name, send) => {
      const opened = () => screen.queryByRole('heading', { name })
      const arrive = () =>
        act(async () => {
          send()
          await new Promise((done) => setTimeout(done, 200))
        })

      // La voix suivait une boucle, et la sortie passait sur une autre.
      it('reçu pendant une sortie : qu’elle soit finie', async () => {
        await onPhone({ favorites: [route('courue')] })
        tap('Mes parcours')
        fireEvent.click(await screen.findByRole('button', { name: 'Boucle courue' }))
        fireEvent.click(await screen.findByRole('button', { name: 'Démarrer' }))
        phone.on = false
        fireEvent.click(await screen.findByRole('button', { name: 'Mettre en pause' }, { timeout: 6000 }))
        await arrive()
        expect(matchOnDevice).not.toHaveBeenCalled()
        expect(map.navigate).toBe(true)
        fireEvent.click(await screen.findByRole('button', { name: /^Terminer/ }))
        await waitFor(() => expect(opened()).toBeTruthy())
      }, 10000)

      it('reçu devant une sortie interrompue : qu’elle soit rangée, et son bilan lu', async () => {
        localStorage.setItem('lacet.run.v1', JSON.stringify({ covered: 3000, elapsed: 1000, trail: LOOP.line, route: route('courue'), sport: 'run', at: Date.now() - 60_000 }))
        await onPhone()
        await arrive()
        tap('Enregistrer')
        fireEvent.click(await screen.findByRole('button', { name: 'Terminer' }))
        await waitFor(() => expect(opened()).toBeTruthy())
        expect(matchOnDevice).toHaveBeenCalledTimes(1)
      })
    })

    // Installée à cause du lien, l'app s'ouvre sur son accueil : la boucle s'y perdait.
    it('reçue pendant l’accueil de l’app, attend qu’il soit fini', async () => {
      phone.on = true
      localStorage.setItem('lacet.visite', 'oui')
      render(<App />)
      await waitFor(() => expect(phone.onShortcut).toBeTruthy())
      await receive()
      expect(matchOnDevice).not.toHaveBeenCalled()
      vi.setSystemTime(Date.now() + 5 * 60_000)
      tap('Commencer')
      tap('Sur la carte')
      expect(await screen.findByRole('heading', { name: 'Boucle d’un ami' })).toBeTruthy()
    })
  })

  // Des boucles à l'écran, les filtres mènent aux zones.
  it('une zone changée refait les boucles, sans chasser de la page des zones', async () => {
    open({ zones: [ZONE] })
    tap('Trouver ma boucle')
    await found(1)
    expect(asked[0].zones).toHaveLength(1)
    fireEvent.click(await screen.findByRole('button', { name: /^10 km/ }))
    tap(/^À éviter/)
    tap(/^Mes zones/)
    const name = await screen.findByRole('textbox', { name: 'Nom de la zone' }, { timeout: 5000 })
    // Un nom ne change rien aux boucles.
    fireEvent.change(name, { target: { value: 'Chasse' } })
    fireEvent.blur(name)
    fireEvent.click(screen.getByRole('switch', { name: 'Évitée' }))
    await found(2)
    expect(asked[1].zones).toHaveLength(0)
    expect(screen.getByRole('switch', { name: 'Ignorée' })).toBeTruthy()
  })

  // Retirer ces étapes lançait une recherche, qui chassait le favori de l'écran.
  it('un favori rouvert ne montre pas les étapes de la demande d’avant', async () => {
    open({ favorites: [route('gardée')] })
    act(() => map.onSpot({ lat: 45.905, lon: 6.131, label: 'Le lac' }))
    tap(/^Passer par là/)
    tap('Valider')
    expect(map.via).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Retirer les étapes' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Mes parcours' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Boucle gardée' }))
    await waitFor(() => expect(map.route?.id).toBe('gardée'))
    expect(screen.queryByRole('button', { name: 'Retirer les étapes' })).toBeNull()
    expect(map.via).toBeUndefined()
  })

  describe('l’écran suit ce que le téléphone garde', () => {
    const keptSearches = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Explorer' }))
      tap(/^Rue Royale/)
      const n = screen.queryAllByText('Le midi').length
      tap('Fermer la recherche')
      return n
    }

    it('« Tout effacer » efface aussi ce qui est à l’écran', async () => {
      open({ zones: [ZONE], searches: [MIDI], goal: 'journey' })
      await account(/^Mes données/, /^Tout effacer/, /^Confirmer l'effacement/)
      await screen.findByText(/^Tout est effacé/)
      fireEvent.click(screen.getByRole('button', { name: /^Zones à éviter/ }))
      expect(await screen.findByText(/^Aucune zone/)).toBeTruthy()
      expect(keptSearches()).toBe(0)
      expect(screen.getByRole('button', { name: 'Trouver ma boucle' })).toBeTruthy()
    })

    it('une sauvegarde restaurée se voit tout de suite', async () => {
      open()
      await account(/^Mes données/)
      const file = await waitFor(() => document.querySelector('.backup input[type="file"]') ?? expect.fail('pas de champ'))
      const text = async () => JSON.stringify({ app: 'lacet', v: 1, data: { zones: [ZONE], searches: [MIDI], params: { distance_km: 14 } } })
      await act(async () => fireEvent.change(file, { target: { files: [{ text }] } }))
      await screen.findByText(/^Restauré/)
      expect(keptSearches()).toBe(1)
      expect(screen.getByRole('button', { name: 'Taper la distance, 14 km' })).toBeTruthy()
      await account(/^Mes données/, /^Zones à éviter/)
      expect(await screen.findByDisplayValue('Forêt')).toBeTruthy()
    })
  })
})
