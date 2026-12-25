/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * « Mon compte » : un sommaire d'une seule page, et onze pages de réglages.
 *
 * Les pages ont changé de forme, jamais les réglages : ce qu'une version d'avant
 * a gardé doit s'y lire tel quel, et ce qu'on y touche doit s'écrire sous les
 * mêmes noms. Le retour d'une page, lui, ramène là où l'on était.
 */

const phone = vi.hoisted(() => ({ on: false, voices: [] }))
vi.mock('./platform', () => ({ isNative: () => phone.on, saveTextFile: vi.fn(), haptic: vi.fn() }))
const openExternal = vi.hoisted(() => vi.fn(async () => ({ completed: true })))
vi.mock('./native', () => ({
  openExternal,
  voicesNative: async () => phone.voices,
  lockScreenStatus: async () => ({ supported: true, enabled: true, extension: true }),
  appVersion: async () => null,
}))
const said = vi.hoisted(() => ({ text: null }))
vi.mock('./voice', async (original) => ({ ...(await original()), preview: (text) => (said.text = text) }))
vi.mock('./plus', async (original) => {
  const real = await original()
  return { ...real, tip: vi.fn(real.tip) }
})

const Account = (await import('./Account.jsx')).default
const { DEFAULTS } = await import('./FiltersSheet.jsx')
const { SECTIONS, parentOf } = await import('./accountSections.js')
const { VOICE_DEFAULTS, voiceSettings } = await import('./voice')
const { load, save, wipe } = await import('./storage')
const { setUnits } = await import('./units')
const { saveTextFile } = await import('./platform')

/** Une page de « Mon compte », avec ce que l'app lui donne. */
const page = (key, props = {}) => (
  <div className="side__body" data-testid="corps">
    <Account page={key} onPage={() => {}} params={DEFAULTS} history={[]} saved={[]} poiPrefs={{}} onPoiPrefs={() => {}} onProfile={() => {}} onClearData={async () => {}} onRestored={() => {}} {...props} />
  </div>
)
const toucher = (role, name) => fireEvent.click(screen.getByRole(role, { name }))
/** Le choix d'un segment, sous son titre. */
const dans = (titre) => within(screen.getByRole('region', { name: titre }))
const choisi = (titre) => dans(titre).getAllByRole('button').find((b) => b.getAttribute('aria-pressed') === 'true')?.textContent

beforeEach(() => {
  phone.on = false
  phone.voices = []
  localStorage.clear()
  wipe()
})
afterEach(() => cleanup())

describe('le sommaire', () => {
  it('retrouve le sommaire là où on l’avait laissé', async () => {
    function Ecran() {
      const [key, setKey] = useState(null)
      return (
        <>
          <button onClick={() => setKey(null)}>Retour</button>
          {page(key, { onPage: setKey })}
        </>
      )
    }
    render(<Ecran />)
    const corps = screen.getByTestId('corps')
    // jsdom ne fait pas défiler : le défilement est simulé par une valeur.
    Object.defineProperty(corps, 'scrollTop', { value: 0, writable: true, configurable: true })
    corps.scrollTop = 640
    await act(async () => toucher('button', /^À propos/))
    // La page s'ouvre en haut…
    expect(corps.scrollTop).toBe(0)
    expect(screen.getByRole('button', { name: /^Sources/ })).toBeTruthy()
    await act(async () => toucher('button', 'Retour'))
    // … et le sommaire revient où l'on était.
    expect(corps.scrollTop).toBe(640)
  })

  it('tient en une seule page : la course en images, puis avant de partir, puis l’app', () => {
    phone.on = true
    save({ emergencyContact: '06 12 34 56 78' })
    const onPage = vi.fn()
    render(page(null, { onPage }))
    for (const [name, key] of [
      [/^Ton profil/, 'profile'], [/^Lacet\+/, 'plus'],
      [/^Voix/, 'voice'], [/^Écran de course/, 'screen'], [/^Automatique/, 'run'], [/^Contact d'urgence.*06 12 34 56 78/, 'safety'],
      [/^Recherche/, 'search'], [/^Accueil.*3 · 5 · 10 · 15 km/, 'home'],
      [/^Apparence/, 'appearance'], [/^Langue et unités.*Français, km/, 'language'], [/^Cartes hors ligne/, 'offline'], [/^Mes données/, 'data'], [/^À propos/, 'about'],
    ]) {
      toucher('button', name)
      expect(onPage).toHaveBeenLastCalledWith(key)
    }
    expect(screen.queryByText('Strava')).toBeNull()
  })

  it('hors de l’app, ne montre rien de ce qui se règle pour la sortie guidée', () => {
    render(page(null))
    for (const name of [/^Voix/, /^Écran de course/, /^Automatique/, /^Contact/, /^Offrir un café/]) expect(screen.queryByRole('button', { name })).toBeNull()
    expect(screen.getByRole('button', { name: /^Recherche/ })).toBeTruthy()
  })

  it('offre un café dans une vraie carte, éteinte tant que l’App Store ne peut pas l’encaisser', async () => {
    const { setPlusState, tip } = await import('./plus')
    phone.on = true
    act(() => setPlusState({ channel: 'other' }))
    render(page(null))
    const card = () => screen.getByRole('button', { name: /^Offrir un café/ })
    expect(card().disabled).toBe(true)
    expect(card().textContent).toContain('Bientôt')

    act(() => setPlusState({ channel: 'store' }))
    expect(card().textContent).toContain('sans abonnement')
    // L'offre manque chez RevenueCat : la carte le dit, et rien n'est payé.
    await act(async () => fireEvent.click(card()))
    expect(card().textContent).toContain('pas encore disponible')
    tip.mockResolvedValueOnce('paid')
    await act(async () => fireEvent.click(card()))
    expect(card().textContent).toContain('Merci, vraiment')
    tip.mockRejectedValueOnce(new Error('réseau'))
    await act(async () => fireEvent.click(card()))
    expect(card().textContent).toContain('n’a pas répondu')
    act(() => setPlusState({ channel: null }))
  })

  it('garde un chemin de retour pour chaque page', () => {
    for (const { key } of SECTIONS) expect(parentOf(key) === null || SECTIONS.some((s) => s.key === parentOf(key)), key).toBe(true)
    // Ouvertes aussi depuis les filtres, elles se rangent dans « Mes données ».
    expect([parentOf('zones'), parentOf('reports'), parentOf('legal')]).toEqual(['data', 'data', 'about'])
  })

  it('dit Lacet+ activé sans le vendre : rien à acheter hors App Store, une simple ligne en bêta', async () => {
    const { setPlusState } = await import('./plus')
    act(() => setPlusState({ channel: 'other' }))
    const { rerender } = render(page('plus'))
    expect(screen.getByText('Activé, tout est inclus')).toBeTruthy()
    expect(screen.queryByText('Voir les offres')).toBeNull()
    act(() => setPlusState({ channel: 'beta' }))
    expect(screen.getByText('Offert pendant la bêta')).toBeTruthy()
    // Le relecteur d'Apple doit trouver l'abonnement — sans gros bouton.
    expect(screen.getByText('Voir les offres').closest('.prow')).toBeTruthy()
    rerender(page(null))
    expect(screen.getByText('Offert pendant la bêta')).toBeTruthy()
    act(() => setPlusState({ channel: null }))
  })
})

describe('la voix', () => {
  it('se compose au doigt : la phrase montrée est celle qu’on entendra', () => {
    render(page('voice'))
    const phrase = dans('Ce que dit la voix')
    expect(phrase.getByText(/Quatorzième kilomètre/)).toBeTruthy()
    toucher('button', 'Écouter')
    expect(said.text).toMatch(/^Quatorzième kilomètre à 6 minutes 35\. Allure moyenne .*En avance de/)

    fireEvent.click(phrase.getByRole('button', { name: /^à 6 minutes 35/ }))
    fireEvent.click(phrase.getByRole('button', { name: /de course/ }))
    fireEvent.click(phrase.getByRole('button', { name: /En avance/ }))
    expect(voiceSettings()).toMatchObject({ lap: false, pace: true, total: true, target: false })
    toucher('button', 'Écouter')
    expect(said.text).toMatch(/^Quatorzième kilomètre\. Allure moyenne [^.]+\. 1 heure 38 de course\.$/)
  })

  it('garde chaque réglage sous son nom, et le relit', () => {
    save({ voice: { ...VOICE_DEFAULTS, km: 2, lead: 'late', music: 'pause', timeEvery: 15 } })
    render(page('voice'))
    expect([choisi('Quand'), choisi('Annonce des virages'), choisi('Ta musique')]).toEqual(['Tous les 2 km', 'Tard', 'Se met en pause'])
    expect(screen.getByRole('button', { name: /^Rappel du temps/ }).textContent).toContain('Toutes les 15 min')
    fireEvent.click(dans('Annonce des virages').getByText('Tôt'))
    fireEvent.click(dans('Vitesse de la voix').getByText('Rapide'))
    fireEvent.click(dans('Volume').getByText('Faible'))
    expect(voiceSettings()).toEqual({ ...VOICE_DEFAULTS, km: 2, lead: 'early', music: 'pause', timeEvery: 15, rate: 'fast', volume: 'low' })
    // Kilomètres tus : ce qu'ils diraient n'a plus à se régler, l'écart à l'allure si.
    fireEvent.click(dans('Quand').getByText('Jamais'))
    expect(voiceSettings().km).toBe(0)
    expect(screen.queryByText(/Allure moyenne/)).toBeNull()
    expect(screen.getByRole('button', { name: /En avance/ })).toBeTruthy()
  })

  const THOMAS = { id: 'compact.fr-FR.Thomas', name: 'Thomas', language: 'fr-FR', quality: 'default', gender: 'male' }
  const AMELIE = { id: 'compact.fr-CA.Amelie', name: 'Amélie', language: 'fr-CA', quality: 'default', gender: 'female' }
  const voix = () => screen.getAllByRole('radio').map((b) => b.textContent)
  const cochee = () => screen.getByRole('radio', { checked: true }).textContent

  it('propose les voix de l’iPhone, et fait entendre celle qu’on touche', async () => {
    phone.on = true
    phone.voices = [THOMAS, AMELIE]
    render(page('voice'))
    await screen.findByRole('radio', { name: /Thomas/ })
    expect(voix()).toEqual(["Comme l'iPhone", 'AmélieFemme · Canada', 'ThomasHomme · France'])
    expect(cochee()).toBe("Comme l'iPhone")

    said.text = null
    toucher('radio', /Amélie/)
    expect(voiceSettings().voiceId).toBe(AMELIE.id)
    expect(cochee()).toContain('Amélie')
    // `preview` sans phrase dit celle des virages, avec la voix qui vient d'être gardée.
    expect(said.text).toBeUndefined()
  })

  it('trouve la voix téléchargée dans les Réglages au retour, et la prend si c’est la même en mieux', async () => {
    save({ voice: { ...VOICE_DEFAULTS, voiceId: THOMAS.id } })
    phone.on = true
    phone.voices = [THOMAS]
    render(page('voice'))
    await screen.findByRole('radio', { name: /Thomas/ })
    toucher('button', 'Ajouter une voix')
    expect(screen.getByText(/Lire et énoncer › Voix/)).toBeTruthy()

    phone.voices = [THOMAS, { ...THOMAS, id: 'premium.fr-FR.Thomas', name: 'Thomas (premium)', quality: 'premium' }]
    fireEvent(document, new Event('visibilitychange'))
    await screen.findByRole('radio', { name: /voix naturelle/ })
    expect(voix()).toEqual(["Comme l'iPhone", 'ThomasHomme · France · voix naturelle'])
    expect(voiceSettings().voiceId).toBe('premium.fr-FR.Thomas')
  })

  it('compte en miles quand l’app est en miles', () => {
    setUnits('mi')
    render(page('voice'))
    expect(screen.getByText(/Quatorzième mile/)).toBeTruthy()
    expect(choisi('Quand')).toBe('Chaque mi')
    setUnits('km')
  })
})

describe('pendant la course', () => {
  it('choisit le chiffre de chaque case en touchant l’aperçu', () => {
    render(page('screen'))
    const auto = () => screen.getByRole('button', { name: 'Automatique' })
    // Rien de choisi : l'app décide, et l'aperçu montre ce qu'elle choisira.
    expect(auto().getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('radio', { name: /temps/ }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('radio', { name: /heure/ }))
    expect(load().liveTiles).toEqual({ mid: 'time', right: 'auto' })
    toucher('button', /^Case du bas/)
    fireEvent.click(screen.getByRole('radio', { name: /restants/ }))
    expect(load().liveTiles).toEqual({ mid: 'time', right: 'remaining' })
    // Et l'on peut lui rendre la main.
    fireEvent.click(auto())
    expect(load().liveTiles).toEqual({ mid: 'time', right: 'auto' })
  })

  it('laisse l’écran se mettre en veille si on le demande', () => {
    render(page('screen'))
    const ligne = screen.getByRole('switch', { name: /^Écran toujours allumé/ })
    expect(ligne.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(ligne)
    toucher('switch', /^Infos sur l'écran verrouillé/)
    expect(load()).toMatchObject({ keepScreenOn: false, lockScreen: false })
  })

  it('coupe un par un ce que Lacet fait tout seul', () => {
    const onPoiPrefs = vi.fn()
    render(page('run', { poiPrefs: { water: true }, onPoiPrefs }))
    for (const name of [/^Nouveau chemin/, /^Pause aux arrêts/, /^Arrêt à l'arrivée/, /^Points d'eau/]) {
      expect(screen.getByRole('switch', { name }).getAttribute('aria-checked')).toBe('true')
      toucher('switch', name)
    }
    expect(load()).toMatchObject({ autoReroute: false, autoPause: false, autoFinish: false })
    expect(onPoiPrefs).toHaveBeenCalledWith({ water: false })
  })

  it('montre au contact les messages tels qu’ils partiront, et rappelle le numéro manquant', () => {
    render(page('safety'))
    toucher('switch', /^Au départ et au retour/)
    expect(load().notifyContact).toBe(true)
    expect(screen.getByText(/sans lui, rien ne part/)).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: /Numéro du contact/ }), { target: { value: '06 12 34 56 78 ' } })
    expect(load().emergencyContact).toBe('06 12 34 56 78')
    expect(screen.queryByText(/sans lui, rien ne part/)).toBeNull()
    expect(screen.getByText(/Je pars courir/)).toBeTruthy()
    expect(screen.getByText(/De retour de ma sortie/)).toBeTruthy()
  })
})

describe('avant de partir', () => {
  it('garde un nombre de boucles choisi avant, même s’il n’est plus proposé', () => {
    const onProfile = vi.fn()
    const { rerender } = render(page('search', { onProfile, params: { ...DEFAULTS, count: 12 } }))
    expect(choisi('Boucles proposées')).toBe('12')
    fireEvent.click(dans('Boucles proposées').getByText('20'))
    expect(onProfile).toHaveBeenLastCalledWith({ count: 20 })
    rerender(page('search', { onProfile, params: { ...DEFAULTS, count: 5 } }))
    expect(dans('Boucles proposées').getAllByRole('button').map((b) => b.textContent)).toEqual(['3', '5', '10', '20'])
  })

  it('sans Lacet+, montre trois boucles et ouvre l’offre au-delà', async () => {
    vi.stubEnv('DEV', false)
    const plus = await import('./plus')
    act(() => plus.setPlusState({ channel: 'store', subscribed: false }))
    const onProfile = vi.fn()
    render(page('search', { onProfile }))
    expect(choisi('Boucles proposées')).toContain('3')
    fireEvent.click(dans('Boucles proposées').getByText('20'))
    expect(plus.plusState().paywall).toBe('count')
    expect(onProfile).not.toHaveBeenCalled()
    act(() => plus.setPlusState({ channel: null, paywall: null }))
    vi.unstubAllEnvs()
  })

  it('règle le moment, le côté de la route, la pente à vélo et l’ouverture', () => {
    const onProfile = vi.fn()
    save({ launchGoal: 'journey' })
    render(page('search', { onProfile, params: { ...DEFAULTS, max_grade: 6 } }))
    expect(screen.getByRole('radio', { name: /^À gauche/ }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('radio', { name: '6 %' }).getAttribute('aria-checked')).toBe('true')
    expect(choisi('À l\'ouverture')).toBe('Aller à…')
    toucher('radio', 'Nuit')
    expect(onProfile).toHaveBeenLastCalledWith({ time_of_day: 'night' })
    toucher('radio', /^À droite/)
    expect(onProfile).toHaveBeenLastCalledWith({ side: 'right' })
    toucher('radio', 'Peu importe')
    expect(onProfile).toHaveBeenLastCalledWith({ max_grade: 0 })
    fireEvent.click(dans('À l\'ouverture').getByText('Le dernier'))
    expect(load().launchGoal).toBe('last')
  })

  it('ajoute et retire un raccourci, à pied comme à vélo', () => {
    render(page('home'))
    toucher('button', 'Retirer 3 km')
    toucher('button', 'Ajouter une valeur, en km')
    const champ = screen.getByRole('textbox', { name: 'Nouvelle valeur, en km' })
    fireEvent.change(champ, { target: { value: '21,1' } })
    fireEvent.blur(champ)
    expect(JSON.parse(localStorage.getItem('lacet.presets')).run).toEqual([5, 10, 15, 21.1])
    toucher('button', 'Vélo')
    expect(screen.getByRole('button', { name: 'Retirer 100 km' })).toBeTruthy()
  })

  it('masque un filtre en le remettant à sa valeur par défaut', () => {
    const onProfile = vi.fn()
    const { rerender } = render(page('home', { onProfile, params: { ...DEFAULTS, surface: 'trail', carfree: false } }))
    // Un « Sentier » masqué ne doit pas continuer d'agir sans qu'on le voie.
    fireEvent.click(dans('Boutons affichés').getByRole('button', { name: 'Terrain' }))
    expect(onProfile).toHaveBeenLastCalledWith({ hiddenFilters: ['terrain'], surface: 'mixed', carfree: true })
    rerender(page('home', { onProfile, params: { ...DEFAULTS, hiddenFilters: ['terrain', 'presets'] } }))
    expect(dans('Boutons affichés').getByRole('button', { name: 'Terrain' }).getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(dans('Boutons affichés').getByRole('button', { name: 'Raccourcis' }))
    expect(onProfile).toHaveBeenLastCalledWith({ hiddenFilters: ['terrain'] })
  })

  it('retire et remet un onglet de l’accueil, jamais « Boucle »', () => {
    const onProfile = vi.fn()
    const { rerender } = render(page('home', { onProfile, params: { ...DEFAULTS, hiddenFilters: ['relief'] } }))
    const onglet = (name) => dans('Onglets affichés').getByRole('button', { name })
    expect(onglet('Boucle').disabled).toBe(true)
    fireEvent.click(onglet('Séance'))
    // Le terrain et l'allure restent comme ils sont : un onglet n'est pas un filtre.
    expect(onProfile).toHaveBeenLastCalledWith({ hiddenFilters: ['relief', 'workout'] })
    rerender(page('home', { onProfile, params: { ...DEFAULTS, hiddenFilters: ['workout'] } }))
    expect(onglet('Séance').getAttribute('aria-pressed')).toBe('false')
    // L'aperçu, au-dessus, montre l'accueil tel qu'il sera.
    expect([...document.querySelectorAll('.demo--home .seg button')].map((b) => b.textContent.replace('Lacet+', '').trim())).toEqual(['Boucle', 'Aller à…', 'Libre'])
    fireEvent.click(onglet('Séance'))
    expect(onProfile).toHaveBeenLastCalledWith({ hiddenFilters: [] })
  })

  it('ne propose pas d’ouvrir sur un onglet retiré', () => {
    render(page('search', { params: { ...DEFAULTS, hiddenFilters: ['journey'] } }))
    expect(screen.queryByRole('region', { name: "À l'ouverture" })).toBeNull()
  })
})

describe('ce que l’app garde', () => {
  it('rend un nom à la zone dont on efface le nom', () => {
    // La ligne restait vide à l'écran, alors que la zone avait retrouvé le sien.
    const zone = { id: 'z', name: 'Bois', lon: 6.1, lat: 45.9, radius_m: 200, reason: 'works' }
    save({ zones: [zone] })
    const onZones = vi.fn()
    render(page('zones', { zones: [zone], onZones }))
    const field = screen.getByRole('textbox', { name: 'Nom de la zone' })
    fireEvent.change(field, { target: { value: '  ' } })
    fireEvent.blur(field)
    const [[saved]] = onZones.mock.calls
    expect(saved[0].name).toMatch(/^Zone /)
    expect(field.value).toBe(saved[0].name)
  })

  it('pèse tout, et mène au tri, aux cartes et aux zones', () => {
    phone.on = true
    const onPage = vi.fn()
    const onFreeSpace = vi.fn()
    save({ history: [{ ranAt: '2026-12-01T09:00:00Z', actual_distance_m: 5000 }] })
    render(page('data', { onPage, onFreeSpace, history: load().history, zones: [{ id: 'z', name: 'Chasse' }] }))
    toucher('button', /^Faire de la place/)
    expect(onFreeSpace).toHaveBeenCalled()
    for (const [name, key] of [[/^Cartes/, 'offline'], [/^Passages signalés/, 'reports'], [/^Zones à éviter.*1/, 'zones']]) {
      toucher('button', name)
      expect(onPage).toHaveBeenLastCalledWith(key)
    }
  })

  it('n’efface tout qu’au second toucher', async () => {
    const onClearData = vi.fn().mockResolvedValue()
    render(page('data', { onClearData }))
    toucher('button', 'Tout effacer')
    expect(onClearData).not.toHaveBeenCalled()
    await act(async () => toucher('button', 'Confirmer l\'effacement'))
    expect(onClearData).toHaveBeenCalled()
  })

  it('restaure un fichier et dit ce qui est revenu', async () => {
    const { container } = render(page('data'))
    const file = new File([JSON.stringify({ app: 'lacet', v: 1, data: { favorites: [], history: [{ ranAt: '2026-11-01T09:00:00Z', actual_distance_m: 8000 }], voice: { km: 2 }, liveTiles: { mid: 'time', right: 'auto' } } })], 's.json')
    file.text = async () => JSON.stringify({ app: 'lacet', v: 1, data: { favorites: [], history: [{ ranAt: '2026-11-01T09:00:00Z', actual_distance_m: 8000 }], voice: { km: 2 }, liveTiles: { mid: 'time', right: 'auto' } } })
    await act(async () => fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [file] } }))
    expect(screen.getByRole('status').textContent).toMatch(/Restauré/)
    expect(load()).toMatchObject({ voice: { km: 2 }, liveTiles: { mid: 'time', right: 'auto' } })
  })

  it('ne dit la sauvegarde écrite que si elle l’est', async () => {
    render(page('data'))
    const sauver = async () => {
      await act(async () => toucher('button', /^Sauvegarder/))
      return screen.getByRole('status').textContent
    }
    // La feuille de partage refermée : rien n'est parti.
    saveTextFile.mockResolvedValueOnce(false)
    expect(await sauver()).toBe('')
    saveTextFile.mockRejectedValueOnce(new Error('No space left on device'))
    expect(await sauver()).toMatch(/n’a pas pu s’écrire/)
    saveTextFile.mockResolvedValueOnce(true)
    expect(await sauver()).toMatch(/^Sauvegarde écrite/)
  })
})

describe('le profil et « À propos »', () => {
  it('arrête de compter quand on lâche, même posé à deux doigts', async () => {
    vi.useFakeTimers()
    try {
      const onProfile = vi.fn()
      render(page('profile', { onProfile }))
      const plus = screen.getByRole('button', { name: 'Augmenter poids' })
      fireEvent.pointerDown(plus)
      fireEvent.pointerDown(plus)
      fireEvent.pointerUp(plus)
      const auLacher = onProfile.mock.calls.length
      await act(async () => vi.advanceTimersByTime(3000))
      expect(onProfile.mock.calls.length).toBe(auLacher)
    } finally {
      vi.useRealTimers()
    }
  })

  it('ouvre les pages légales, et ne présente jamais la note comme une garantie', () => {
    const onPage = vi.fn()
    const { rerender } = render(page('about', { onPage }))
    expect(screen.getByText('Une estimation, pas une garantie')).toBeTruthy()
    for (const [title, key] of [[/^Mentions légales/, 'legal'], [/^Conditions/, 'terms'], [/^Confidentialité/, 'privacy'], [/^Sources/, 'sources']]) {
      toucher('button', title)
      expect(onPage).toHaveBeenLastCalledWith(key)
    }
    rerender(page('terms'))
    expect(screen.getByText(/estimation, pas une garantie/)).toBeTruthy()
  })

  it('mène à la version complète, sur le site, sans quitter la page de l’app', async () => {
    phone.on = true
    const { rerender } = render(page('privacy'))
    // Ce que le SOS demande au réseau est dit là aussi.
    expect(screen.getByText(/ta position si tu touches SOS/)).toBeTruthy()
    for (const [key, file] of [['privacy', 'confidentialite'], ['terms', 'conditions']]) {
      rerender(page(key))
      await act(async () => toucher('button', 'La version complète, sur le site'))
      expect(openExternal).toHaveBeenLastCalledWith(`https://lacet.lacet.workers.dev/${file}.html`)
    }
  })

  it('dit qui vérifie l’abonnement, et seulement dans l’app qui le fait vérifier', async () => {
    const { setPlusState } = await import('./plus')
    // Installée par SideStore, ou sur Android, l'app ne demande rien à RevenueCat : le dire y serait faux.
    act(() => setPlusState({ channel: 'other' }))
    render(page('privacy'))
    expect(screen.queryByText(/RevenueCat/)).toBeNull()
    act(() => setPlusState({ channel: 'store' }))
    expect(screen.getByText(/RevenueCat vérifie si tu as un abonnement, avec un identifiant anonyme/)).toBeTruthy()
    act(() => setPlusState({ channel: null }))
  })

  it('rejoue la visite', () => {
    const onReplayTour = vi.fn()
    render(page('about', { onReplayTour }))
    toucher('button', 'Astuces')
    expect(onReplayTour).toHaveBeenCalled()
  })

  it('écrit à l’assistance par la messagerie par défaut, et copie l’adresse au cas où', async () => {
    const writeText = vi.fn().mockResolvedValue()
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }))
    render(page('about'))
    const lien = screen.getByRole('link', { name: 'M\'écrire' })
    expect(lien.getAttribute('href')).toBe('mailto:contact.lacetapp@gmail.com')
    lien.addEventListener('click', (e) => e.preventDefault())
    await act(async () => fireEvent.click(lien))
    expect(writeText).toHaveBeenCalledWith('contact.lacetapp@gmail.com')
    expect(screen.getByText(/Adresse copiée/)).toBeTruthy()
    vi.unstubAllGlobals()
  })
})
