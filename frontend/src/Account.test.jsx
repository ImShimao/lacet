/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * Le sommaire de « Mon compte », et le retour depuis une de ses pages.
 *
 * Descendu jusqu'à « À propos », on ouvrait la page, on revenait… tout en haut
 * du sommaire, et il fallait redescendre. Une page s'ouvre en haut ; le
 * sommaire, lui, se retrouve là où on l'avait laissé.
 */

vi.mock('./platform', () => ({ isNative: () => false, saveTextFile: vi.fn(), haptic: vi.fn() }))

const Account = (await import('./Account.jsx')).default
const { DEFAULTS } = await import('./FiltersSheet.jsx')
const { parentOf } = await import('./accountSections.js')
const { voiceSettings } = await import('./voice')
const { load } = await import('./storage')

/** L'écran de l'app, réduit à ce qui compte ici : le corps qui défile, et le retour de l'en-tête. */
function Ecran() {
  const [page, setPage] = useState(null)
  return (
    <div className="side__body" data-testid="corps">
      <button onClick={() => setPage(null)}>Retour au sommaire</button>
      <Account
        page={page}
        onPage={setPage}
        params={DEFAULTS}
        geo={{ status: 'idle' }}
        history={[]}
        poiPrefs={{}}
        onPoiPrefs={() => {}}
        onProfile={() => {}}
        onClearData={async () => {}}
        onRestored={() => {}}
      />
    </div>
  )
}

/** Une ligne de réglage ouvre son menu ; on y touche le choix. */
function choisir(ligne, choix) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp('^' + ligne) }))
  fireEvent.click(screen.getByRole('option', { name: choix }))
}
const interrupteur = (nom) => screen.getByRole('switch', { name: new RegExp('^' + nom) })

describe('Mon compte', () => {
  afterEach(() => cleanup())

  it('retrouve le sommaire là où on l’avait laissé', async () => {
    render(<Ecran />)
    const corps = screen.getByTestId('corps')
    // jsdom ne fait pas défiler : le défilement est simulé par une valeur.
    Object.defineProperty(corps, 'scrollTop', { value: 0, writable: true, configurable: true })
    fireEvent.click(screen.getByRole('button', { name: 'L\'app' }))
    corps.scrollTop = 640

    await act(async () => {
      screen.getByText('À propos').closest('button').click()
    })
    // La page s'ouvre en haut…
    expect(corps.scrollTop).toBe(0)
    expect(screen.getByText('Sources')).toBeTruthy()

    await act(async () => {
      screen.getByText('Retour au sommaire').click()
    })
    // … et le sommaire revient où l'on était.
    expect(corps.scrollTop).toBe(640)
    // … sur l'onglet d'où l'on venait.
    expect(screen.getByText('À propos')).toBeTruthy()
  })

  it('dit Lacet+ activé sans le vendre : rien à acheter hors App Store, une simple ligne en bêta', async () => {
    const { setPlusState } = await import('./plus')
    const page = (key) => <Account page={key} onPage={() => {}} params={DEFAULTS} poiPrefs={{}} onProfile={() => {}} />
    act(() => setPlusState({ channel: 'other' }))
    const { rerender } = render(page('plus'))
    expect(screen.getByText('Activé, tout est inclus')).toBeTruthy()
    expect(screen.queryByText('Voir les offres')).toBeNull()
    act(() => setPlusState({ channel: 'beta' }))
    expect(screen.getByText('Activé, offert pendant la bêta')).toBeTruthy()
    // Le relecteur d'Apple doit trouver l'abonnement — sans gros bouton.
    expect(screen.getByText('Voir les offres').closest('.prow')).toBeTruthy()
    rerender(page(null))
    expect(screen.getByText('Activé, offert pendant la bêta')).toBeTruthy()
    act(() => setPlusState({ channel: null }))
  })

  it('ouvre les pages légales depuis « À propos »', () => {
    const onPage = vi.fn()
    const page = (key) => <Account page={key} onPage={onPage} params={DEFAULTS} poiPrefs={{}} onProfile={() => {}} />
    const { rerender } = render(page('about'))
    for (const [title, key] of [['Mentions légales', 'legal'], ['Conditions d\'utilisation', 'terms'], ['Confidentialité', 'privacy'], ['Sources', 'sources']]) {
      fireEvent.click(screen.getByRole('button', { name: title }))
      expect(onPage).toHaveBeenLastCalledWith(key)
      expect(parentOf(key)).toBe('about')
    }
    // La note n'est jamais présentée comme une garantie.
    rerender(page('terms'))
    expect(screen.getByText(/estimation, pas une garantie/)).toBeTruthy()
  })

  it('écrit à l’assistance par la messagerie par défaut, et copie l’adresse au cas où', async () => {
    const writeText = vi.fn().mockResolvedValue()
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }))
    render(<Account page="about" onPage={() => {}} params={DEFAULTS} poiPrefs={{}} onProfile={() => {}} />)
    const lien = screen.getByRole('link', { name: /Écris-moi/ })
    expect(lien.getAttribute('href')).toBe('mailto:contact.lacetapp@gmail.com')
    lien.addEventListener('click', (e) => e.preventDefault())
    await act(async () => fireEvent.click(lien))
    expect(writeText).toHaveBeenCalledWith('contact.lacetapp@gmail.com')
    expect(screen.getByText(/Adresse copiée/)).toBeTruthy()
    vi.unstubAllGlobals()
  })

  it('range le sommaire en deux onglets, le profil ouvert par la carte du haut', () => {
    const onPage = vi.fn()
    render(<Account page={null} onPage={onPage} params={DEFAULTS} poiPrefs={{}} onProfile={() => {}} onReplayTour={() => {}} />)
    for (const name of [/^Itinéraire/, /^À éviter/, /^Zones à éviter/, /^Recherche/, /^Raccourcis de l'accueil/, /^Filtres affichés/]) {
      expect(screen.getByRole('button', { name })).toBeTruthy()
    }
    // Hors de l'app, rien de ce qui se règle pour la sortie guidée.
    expect(screen.queryByRole('button', { name: /^Voix/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Apparence/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'L\'app' }))
    for (const name of [/^Apparence/, /^Cartes hors ligne/, /^Stockage/, /^Sauvegarde/, /^Revoir la visite/, /^À propos/]) {
      expect(screen.getByRole('button', { name })).toBeTruthy()
    }
    expect(screen.queryByRole('button', { name: /^Itinéraire/ })).toBeNull()

    // Sans pseudo, la carte dit « Ton profil », et le toucher ouvre sa page.
    fireEvent.click(screen.getByRole('button', { name: /^Ton profil/ }))
    expect(onPage).toHaveBeenCalledWith('profile')
    fireEvent.click(screen.getByRole('button', { name: /^Lacet\+/ }))
    expect(onPage).toHaveBeenCalledWith('plus')
  })

  it('rejoue la visite depuis l’onglet « L’app »', () => {
    const onReplayTour = vi.fn()
    render(<Account page={null} onPage={() => {}} params={DEFAULTS} poiPrefs={{}} onProfile={() => {}} onReplayTour={onReplayTour} />)
    fireEvent.click(screen.getByRole('button', { name: 'L\'app' }))
    fireEvent.click(screen.getByRole('button', { name: /^Revoir la visite/ }))
    expect(onReplayTour).toHaveBeenCalled()
  })

  it('ne propose plus Strava', () => {
    render(<Ecran />)
    expect(screen.queryByText('Strava')).toBeNull()
  })

  it('arrête de compter quand on lâche, même posé à deux doigts', async () => {
    vi.useFakeTimers()
    try {
      const onProfile = vi.fn()
      render(
        <Account
          page="profile"
          params={DEFAULTS}
          geo={{ status: 'idle' }}
          history={[]}
          poiPrefs={{}}
          onPoiPrefs={() => {}}
          onProfile={onProfile}
          onClearData={async () => {}}
          onRestored={() => {}}
        />,
      )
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

  it('garde les réglages de la voix pour la sortie suivante', () => {
    localStorage.clear()
    const page = (key) =>
      render(
        <Account
          page={key}
          params={DEFAULTS}
          geo={{ status: 'idle' }}
          history={[]}
          poiPrefs={{}}
          onPoiPrefs={() => {}}
          onProfile={() => {}}
          onClearData={async () => {}}
          onRestored={() => {}}
        />,
      )
    page('announce')
    choisir('Kilomètres', 'Tous les 2 km')
    fireEvent.click(interrupteur('Temps du km'))
    fireEvent.click(interrupteur('Temps couru'))
    cleanup()
    page('voice')
    choisir('Anticipation des instructions', /^Tôt/)
    choisir('Débit', 'Rapide')
    expect(voiceSettings()).toMatchObject({ km: 2, lap: false, pace: true, total: true, target: true, lead: 'early', rate: 'fast' })

    // L'écart à l'allure visée se coupe à part, sans toucher aux kilomètres.
    cleanup()
    page('announce')
    fireEvent.click(interrupteur("Écart à l'allure"))
    expect(voiceSettings()).toMatchObject({ km: 2, target: false })

    // Rouverte, la page montre ce qui a été gardé.
    cleanup()
    page('announce')
    expect(screen.getByRole('button', { name: /^Kilomètres/ }).textContent).toContain('Tous les 2 km')
    expect(interrupteur('Temps du km').getAttribute('aria-checked')).toBe('false')

    // Kilomètres tus : ce qu'ils diraient n'a plus à se régler.
    choisir('Kilomètres', 'Jamais')
    expect(screen.queryByRole('switch', { name: /^Allure/ })).toBeNull()
    expect(voiceSettings().km).toBe(0)
    localStorage.clear()
  })

  it('coupe le recalcul et l’arrêt automatiques', () => {
    localStorage.clear()
    render(
      <Account
        page="run"
        params={DEFAULTS}
        geo={{ status: 'idle' }}
        history={[]}
        poiPrefs={{}}
        onPoiPrefs={() => {}}
        onProfile={() => {}}
        onClearData={async () => {}}
        onRestored={() => {}}
      />,
    )
    expect(interrupteur('Recalcul automatique').getAttribute('aria-checked')).toBe('true')
    fireEvent.click(interrupteur('Recalcul automatique'))
    fireEvent.click(interrupteur("Arrêt automatique à l'arrivée"))
    expect(load()).toMatchObject({ autoReroute: false, autoFinish: false })
    localStorage.clear()
  })

  it('masque un filtre en le remettant à sa valeur par défaut', () => {
    const onProfile = vi.fn()
    const page = (params) =>
      render(
        <Account
          page="filters"
          params={params}
          geo={{ status: 'idle' }}
          history={[]}
          poiPrefs={{}}
          onPoiPrefs={() => {}}
          onProfile={onProfile}
          onClearData={async () => {}}
          onRestored={() => {}}
        />,
      )
    page({ ...DEFAULTS, surface: 'trail', carfree: false })
    // La longueur ne se décoche pas : sans elle, pas de recherche.
    expect(screen.getByText(/La longueur et l'allure y restent toujours/)).toBeTruthy()

    // Un « Sentier » masqué ne doit pas continuer d'agir sans qu'on le voie.
    fireEvent.click(screen.getByRole('switch', { name: /^Terrain/ }))
    expect(onProfile).toHaveBeenLastCalledWith({ hiddenFilters: ['terrain'], surface: 'mixed', carfree: true })

    // Masqué, la case dit la valeur qui s'applique ; recochée, elle réapparaît.
    cleanup()
    page({ ...DEFAULTS, hiddenFilters: ['terrain'] })
    const terrain = screen.getByRole('switch', { name: /^Terrain/ })
    expect(terrain.getAttribute('aria-checked')).toBe('false')
    expect(terrain.textContent).toContain('Masqué. Mixte')
    fireEvent.click(terrain)
    expect(onProfile).toHaveBeenLastCalledWith({ hiddenFilters: [] })
  })

  it('laisse l’écran se mettre en veille si on le demande', () => {
    localStorage.clear()
    render(
      <Account
        page="screen"
        params={DEFAULTS}
        geo={{ status: 'idle' }}
        history={[]}
        poiPrefs={{}}
        onPoiPrefs={() => {}}
        onProfile={() => {}}
        onClearData={async () => {}}
        onRestored={() => {}}
      />,
    )
    expect(interrupteur('Écran toujours allumé').getAttribute('aria-checked')).toBe('true')
    fireEvent.click(interrupteur('Écran toujours allumé'))
    expect(load().keepScreenOn).toBe(false)
    localStorage.clear()
  })

  it('règle le côté de la route, à gauche par défaut, et dit pourquoi', async () => {
    const onProfile = vi.fn()
    render(
      <Account
        page="search"
        onPage={() => {}}
        params={DEFAULTS}
        geo={{ status: 'idle' }}
        history={[]}
        poiPrefs={{}}
        onPoiPrefs={() => {}}
        onProfile={onProfile}
        onClearData={async () => {}}
        onRestored={() => {}}
      />,
    )
    // Une ligne qui dit déjà le choix : « Côté de la route · Gauche », et pourquoi.
    const ligne = screen.getByRole('button', { name: /^Côté de la route/ })
    expect(ligne.textContent).toContain('Gauche')
    fireEvent.click(ligne)
    expect(screen.getByText(/R412-36/)).toBeTruthy()
    expect(screen.getByRole('option', { name: /^Gauche/ }).getAttribute('aria-selected')).toBe('true')
    fireEvent.click(screen.getByRole('option', { name: 'Droite' }))
    expect(onProfile).toHaveBeenCalledWith({ side: 'right' })
  })

  it('laisse choisir les notes acceptées, et dit le choix dans le sommaire', () => {
    const onProfile = vi.fn()
    const page = (key, safety) => (
      <Account
        page={key}
        onPage={() => {}}
        params={{ ...DEFAULTS, safety }}
        geo={{ status: 'idle' }}
        history={[]}
        poiPrefs={{}}
        onPoiPrefs={() => {}}
        onProfile={onProfile}
        onClearData={async () => {}}
        onRestored={() => {}}
      />
    )
    // Les valeurs gardées par les versions d'avant (« Sûr », « Standard »)
    // restent les mêmes : personne n'a rien à régler de nouveau.
    const { rerender } = render(page('search', 'safe'))
    expect(screen.getByRole('button', { name: /^Notes acceptées/ }).textContent).toContain('A et B')
    choisir('Notes acceptées', /^A(?! et B)/)
    expect(onProfile).toHaveBeenLastCalledWith({ safety: 'strict' })
    choisir('Notes acceptées', /^Toutes/)
    expect(onProfile).toHaveBeenLastCalledWith({ safety: 'standard' })
    for (const [safety, dit] of [['strict', 'Note A'], ['safe', 'Notes A et B'], ['standard', 'Toutes les notes']]) {
      rerender(page(null, safety))
      expect(screen.getByRole('button', { name: /^Itinéraire/ }).textContent).toContain(dit)
    }
  })

  it('règle la direction, la forme et ce qu’on évite une fois pour toutes', () => {
    const onProfile = vi.fn()
    const page = (key) => (
      <Account
        page={key}
        params={DEFAULTS}
        geo={{ status: 'idle' }}
        history={[]}
        poiPrefs={{}}
        onPoiPrefs={() => {}}
        onProfile={onProfile}
        onClearData={async () => {}}
        onRestored={() => {}}
      />
    )
    const { rerender } = render(page('search'))
    // « NE » se lit « Nord-est » : deux lettres ne disent rien.
    choisir('Direction', 'Nord-est')
    expect(onProfile).toHaveBeenLastCalledWith({ direction: 'NE' })
    choisir('Forme', /^Deux boucles/)
    expect(onProfile).toHaveBeenLastCalledWith({ form: 'eight' })
    rerender(page('avoid'))
    fireEvent.click(interrupteur('Boucles déjà courues'))
    expect(onProfile).toHaveBeenLastCalledWith({ avoid: ['known'] })
  })
})
