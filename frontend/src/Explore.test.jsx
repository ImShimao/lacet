/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import Explore from './Explore.jsx'

/**
 * L'écran des propositions.
 *
 * Il porte six avertissements — départ déplacé, bord de zone manquant, relief
 * absent, tolérance élargie, calcul fait ailleurs, vent — et chacun **ne doit
 * paraître que s'il est vrai**. Un avertissement qui s'affiche à tort apprend à
 * ne plus les lire ; un avertissement manquant laisse croire à un bug. Ils ne
 * se voient pas dans les tests du moteur : ils vivent ici.
 *
 * Et deux chiffres doivent rester honnêtes quand le moteur n'a rien su dire :
 * une note absente s'écrit « — », pas « A », et un dénivelé inconnu ne s'écrit
 * pas « 0 m ».
 */

// La bande de propositions se recentre sur celle qu'on choisit ; jsdom ne sait
// pas faire défiler, et n'a de toute façon pas de largeur à faire défiler.
Element.prototype.scrollTo = () => {}

afterEach(cleanup)

const boucle = (extra = {}) => ({
  id: 'r1',
  name: 'Boucle est · Rue Principale',
  distance_m: 9900,
  duration_s: 3900,
  ascent_m: 66,
  grade: 'A',
  bearing: 90,
  laps: 1,
  protected_share: 0.98,
  surfaces: { asphalt_m: 9900 },
  geometry: [
    [7.2, 47.9],
    [7.21, 47.91],
    [7.2, 47.9],
  ],
  safety: { grade: 'A', exposed_m: 0, crossings: [], protected_share: 0.98, notes: [] },
  ...extra,
})

function afficher(props = {}) {
  const routes = props.routes ?? [boucle()]
  return render(
    <Explore
      start={{ lat: 47.9, lon: 7.2 }}
      startLabel="Guebwiller"
      geo={{ status: 'ready', position: [7.2, 47.9], accuracy: 8, following: false }}
      busy={false}
      error={null}
      result={{ routes, rejected: [], meta: props.meta ?? {}, request: {} }}
      selected={routes[0]}
      sheet="full"
      params={{ sport: 'run', surface: 'mixed', elevation: 'rolling', safety: 'safe', distance_km: 10, mode: 'distance' }}
      isFavorite={() => false}
      onSearch={() => {}}
      onSelect={() => {}}
      onStart={() => {}}
      onFreeRun={() => {}}
      onFavorite={() => {}}
      onOpenFilters={() => {}}
      onOpenDetail={() => {}}
      onScrub={() => {}}
      onPlace={() => {}}
      onOpenSaved={() => {}}
      {...props}
    />,
  )
}

describe('les avertissements de l’écran', () => {
  it('se taisent quand tout s’est bien passé', () => {
    afficher()
    expect(screen.queryByText(/posé sur la rue/)).not.toBeInTheDocument()
    expect(screen.queryByText(/relief n'a pas répondu/)).not.toBeInTheDocument()
    expect(screen.queryByText(/bord de la zone/)).not.toBeInTheDocument()
  })

  it('disent quand la note en écarte, et où changer d’avis', () => {
    // Sans cette phrase, deux boucles au lieu de cinq passaient pour un coin
    // sans rues.
    afficher({ meta: { fewer: true, message: 'Peu de boucles ici : les autres ont une note plus basse.' } })
    expect(screen.getByText(/^Peu de boucles ici/)).toBeInTheDocument()
  })

  it('disent de combien le départ a rejoint la rue', () => {
    afficher({ snapped: 118 })
    expect(screen.getByText(/posé sur la rue, à 118 m/)).toBeInTheDocument()
  })

  it('disent que le relief manque — et pourquoi le classement s’en est passé', () => {
    afficher({ meta: { elevation_skipped: true } })
    expect(screen.getByText(/relief n'a pas répondu à temps/)).toBeInTheDocument()
  })

  it('disent l’heure de retour si l’on part maintenant', () => {
    // À midi : près de la tombée de la nuit, l'écran dit la nuit à la place, et
    // ce test échouait chaque fin d'après-midi d'hiver.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-06-15T12:00:00'))
    try {
      afficher()
      expect(screen.getByText('retour prévu')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('disent la météo du départ et la tenue qui va avec', () => {
    afficher({ meta: { weather: { temp_c: 1.6, rain_mm: 0 } } })
    expect(screen.getByText(/2 °C au départ : gants, bonnet/)).toBeInTheDocument()
  })

  it('disent qu’une bordure de la zone n’est pas arrivée', () => {
    afficher({ meta: { partial: true } })
    expect(screen.getByText(/bord de la zone n'est pas encore arrivé/)).toBeInTheDocument()
  })

  it('proposent la recherche qui répond, en un toucher', () => {
    const onSearchWith = vi.fn()
    const onSearch = vi.fn()
    afficher({
      onSearchWith,
      onSearch,
      meta: { partial: true },
      params: { sport: 'run', surface: 'mixed', elevation: 'rolling', climb_m: 300, safety: 'safe', distance_km: 10, mode: 'distance' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Viser 66 m' }))
    expect(onSearchWith).toHaveBeenCalledWith({ climb_m: 66 })
    fireEvent.click(screen.getByRole('button', { name: 'Relancer' }))
    expect(onSearch).toHaveBeenCalled()
  })

  it('n’inventent pas de note quand le moteur n’a pas pu juger', () => {
    // Le calculateur de secours ne regarde ni trottoirs ni traversées : sans
    // cette règle, la pastille affichait « A » et le tracé passait pour sûr.
    const { container } = afficher({ routes: [boucle({ grade: null, safety: null, ascent_m: null })] })
    const pastille = container.querySelector('.grade')
    expect(pastille).toHaveTextContent('—')
    expect(pastille.className).toContain('grade--unknown')
    expect(screen.queryByText('+0 m')).not.toBeInTheDocument()
  })

})

describe('pendant la recherche', () => {
  it('propose d’abandonner', () => {
    const onCancel = vi.fn()
    afficher({ busy: 'search', result: null, onCancel })
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onCancel).toHaveBeenCalled()
  })

  it('ne propose rien quand l’attente ne s’abandonne pas', () => {
    afficher({ busy: 'work', result: null, onCancel: null })
    expect(screen.queryByRole('button', { name: 'Annuler' })).not.toBeInTheDocument()
  })
})

describe('la feuille de route', () => {
  it('montre sur la carte la consigne touchée', () => {
    // Le point s'allumait sous la feuille dépliée, sans que rien ne bouge : la
    // consigne passe maintenant son point à `App`, qui replie la feuille et y
    // amène la carte.
    const onShowStep = vi.fn()
    const instructions = [
      { text: 'Départ', dist_m: 0, turn: 'start', lon: 7.2, lat: 47.9 },
      { text: 'Tourne à droite sur Brunleweg', dist_m: 1200, turn: 'right', lon: 7.205, lat: 47.903 },
      { text: 'Te voilà rentré au départ.', dist_m: 9900, turn: 'finish', lon: 7.2, lat: 47.9 },
    ]
    afficher({ routes: [boucle({ instructions })], onShowStep })
    fireEvent.click(screen.getByRole('button', { name: /Brunleweg.*montrer sur la carte/ }))
    expect(onShowStep).toHaveBeenCalledWith([7.205, 47.903])
  })
})

describe('un « 8 »', () => {
  it('montre ses deux boucles, pas « × 2 »', () => {
    // Deux boucles différentes enchaînées au départ : « 4,6 km × 2 » laisserait
    // croire qu'on refait deux fois les mêmes rues.
    const huit = boucle({ laps: 2, lap_distance_m: 4950, lap_distances_m: [5120.4, 4779.6], figure_eight: true })
    afficher({ routes: [huit] })
    expect(screen.getByText('5,1 + 4,8 km')).toBeInTheDocument()
    expect(screen.getByText(/Deux boucles différentes/)).toBeInTheDocument()
    expect(screen.queryByText(/à parcourir/)).not.toBeInTheDocument()
  })

  it('laisse une boucle répétée dire combien de fois', () => {
    const tours = boucle({ laps: 2, lap_distance_m: 4950, lap_distances_m: [4950, 4950], figure_eight: false })
    afficher({ routes: [tours] })
    expect(screen.getByText('5,0 km × 2')).toBeInTheDocument()
    expect(screen.getByText(/à parcourir/)).toBeInTheDocument()
  })
})

/** L'accueil, sans proposition : la distance se règle d'un geste, sans ouvrir les filtres. */
describe('l’accueil : la distance en grand', () => {
  const params = { sport: 'run', mode: 'distance', distance_km: 10, surface: 'mixed', elevation: 'rolling', safety: 'safe', pace_sec_per_km: 390 }
  const accueil = (props = {}) => {
    const onQuickParams = vi.fn()
    render(<Explore start={{ lat: 47.9, lon: 7.2 }} params={params} history={[]} onQuickParams={onQuickParams} onSearch={() => {}} onOpenFilters={() => {}} {...props} />)
    return onQuickParams
  }
  const sortie = (jours, metres = 6000) => ({ sport: 'run', ranAt: new Date(Date.now() - jours * 864e5).toISOString(), actual_distance_m: metres, actual_duration_s: metres * 0.38 })

  it('affiche la distance en grand, et le temps avec la montée', () => {
    accueil()
    expect(screen.getByRole('button', { name: 'Taper la distance, 10 km' })).toBeInTheDocument()
    // 10 km à 6:30 font 1 h 05 à plat ; vallonné, quelques minutes de plus.
    expect(screen.getByRole('button', { name: /^Ton rythme : 1 h 09 temps, 6:55 par km/ })).toBeInTheDocument()
  })

  it('se règle à la règle, par demi-kilomètre : au défilement comme au clavier', () => {
    const onQuickParams = accueil()
    const regle = screen.getByRole('slider', { name: 'Distance de la boucle' })
    // Vingt-trois crans de 12 px depuis 1 km : 12,5 km. L'écart demandé au clavier s'efface.
    regle.scrollLeft = 23 * 12
    fireEvent.scroll(regle)
    expect(onQuickParams).toHaveBeenLastCalledWith({ distance_km: 12.5, mode: 'distance', range_km: null })
    fireEvent.keyDown(regle, { key: 'ArrowRight' })
    expect(onQuickParams).toHaveBeenLastCalledWith({ distance_km: 10.5, mode: 'distance', range_km: null })
  })

  it('garde une distance plus longue que la règle', () => {
    // La règle s'arrête à 42 km : sa mise en place ne doit pas ramener 60 à 42.
    const onQuickParams = accueil({ params: { ...params, distance_km: 60 } })
    fireEvent.scroll(screen.getByRole('slider'))
    const regle = screen.getByRole('slider')
    regle.scrollLeft = 82 * 12
    fireEvent.scroll(regle)
    expect(onQuickParams).not.toHaveBeenCalledWith(expect.objectContaining({ distance_km: 42 }))
  })

  it('passe en durée d’un toucher sur l’unité', () => {
    const onQuickParams = accueil()
    fireEvent.click(screen.getByRole('button', { name: 'Choisir une durée' }))
    expect(onQuickParams).toHaveBeenLastCalledWith({ mode: 'duration' })
  })

  it('dit l’effort de chaque raccourci quand il connaît la personne, et rien avant', () => {
    accueil({ history: [sortie(2)] })
    expect(screen.getByText('Encore 2 sorties pour savoir ce qui est facile pour toi')).toBeInTheDocument()
    expect(screen.queryByText('facile')).not.toBeInTheDocument()
    cleanup()
    accueil({ history: [2, 5, 9, 12].map((j) => sortie(j)) })
    expect(screen.getByRole('button', { name: /^3 km ?facile/ })).toBeInTheDocument()
    expect(screen.getByText('pour toi, d’après tes 4 sorties du mois')).toBeInTheDocument()
  })

  it('compte sur le bouton les choix faits dans les filtres', () => {
    accueil({ params: { ...params, avoid: ['steps'], direction: 'SE' } })
    expect(screen.getByRole('button', { name: 'Filtres, 2 choix' })).toBeInTheDocument()
  })

  it('court sans parcours depuis « Libre »', () => {
    const onFreeRun = vi.fn()
    accueil({ goal: 'free', onFreeRun, onGoal: () => {} })
    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Démarrer' }))
    expect(onFreeRun).toHaveBeenCalledOnce()
  })
})

describe('une boucle importée', () => {
  it('se signale à son arrivée', () => {
    afficher({ routes: [boucle({ imported: true, matched: true })], freshImport: true })
    expect(screen.getByRole('status')).toHaveTextContent('importé et analysé')
  })
})

/** Repliée : ce qu'il faut pour choisir, sans ouvrir la fiche. */
describe('les résultats', () => {
  const petite = (extra) => boucle({ surfaces: { paved_m: 9900, gravel_m: 0, trail_m: 0, unknown_m: 0 }, ...extra })
  const params = { sport: 'run', surface: 'mixed', elevation: 'flat', safety: 'safe', distance_km: 10, mode: 'distance' }

  it('disent ce que la boucle tient, et de combien elle rate le reste', () => {
    afficher({ sheet: 'peek', params, routes: [petite({ ascent_m: 110 })] })
    expect(screen.getByText('Plat').closest('li')).toHaveTextContent(/m de trop/)
  })

  it('le disent quand aucune n’a la bonne longueur', () => {
    afficher({ sheet: 'peek', params: { ...params, distance_km: 15 }, routes: [petite()] })
    expect(screen.getByText('La plus proche de tes 15 km')).toBeInTheDocument()
  })

  it('se taisent sur la demande pour un favori rouvert : il ne répond à aucune', () => {
    afficher({ sheet: 'peek', params, routes: [petite({ ascent_m: 110 })], result: { routes: [petite({ ascent_m: 110 })], meta: {} } })
    expect(screen.queryByText('Plat')).not.toBeInTheDocument()
  })

  it('disent si c’est dur pour soi, une fois trois sorties courues', () => {
    const history = [5000, 5200, 5400].map((m, i) => ({ sport: 'run', ranAt: new Date(Date.now() - (i + 1) * 86_400_000).toISOString(), actual_distance_m: m, actual_duration_s: m * 0.36 }))
    afficher({ sheet: 'peek', history, routes: [petite()] })
    expect(screen.getByText('Très dur')).toBeInTheDocument()
    cleanup()
    afficher({ sheet: 'peek', routes: [petite()] })
    expect(screen.queryByText('pour toi')).not.toBeInTheDocument()
    expect(screen.getByText('de montée')).toBeInTheDocument()
  })

  it('changent de boucle au toucher, et ouvrent la fiche de celle qu’on regarde', () => {
    const onSelect = vi.fn()
    const onOpenDetail = vi.fn()
    const routes = [petite(), petite({ id: 'r2', distance_m: 10_400 })]
    afficher({ sheet: 'peek', routes, onSelect, onOpenDetail })
    fireEvent.click(screen.getByRole('button', { name: /^10,4 km/ }))
    expect(onSelect).toHaveBeenCalledWith(routes[1])
    fireEvent.click(screen.getByRole('button', { name: /^9,9 km/ }))
    expect(onOpenDetail).toHaveBeenCalled()
  })
})

describe('rien trouvé', () => {
  it('propose d’enlever un filtre, ou tous', () => {
    const onSearchWith = vi.fn()
    const params = { sport: 'run', surface: 'trail', elevation: 'flat', safety: 'safe', distance_km: 10, mode: 'distance', avoid: ['steps'] }
    afficher({ routes: [], selected: null, onSearchWith, params, meta: { message: 'Aucune boucle.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enlever « Sentier »' }))
    expect(onSearchWith).toHaveBeenLastCalledWith({ surface: 'mixed' })
    fireEvent.click(screen.getByRole('button', { name: 'Chercher sans filtre' }))
    expect(onSearchWith).toHaveBeenLastCalledWith({ surface: 'mixed', elevation: 'rolling', climb_m: null, climb_most: false, avoid: [] })
  })
})

/**
 * « Aller à… » : le type de trajet en dessins, la longueur seulement quand elle
 * compte — et pendant qu'on pose l'arrivée sur la carte, une ligne.
 */
describe("l'écran Aller à", () => {
  const parc = { lat: 47.91, lon: 7.21, label: 'Parc' }
  const formulaire = (props) =>
    render(
      <Explore
        start={{ lat: 47.9, lon: 7.2 }}
        busy={false}
        error={null}
        result={null}
        params={{ sport: 'run', surface: 'mixed', elevation: 'rolling', safety: 'safe', distance_km: 10, mode: 'distance', pace_sec_per_km: 390 }}
        goal="journey"
        tripKind="stretch"
        onGoal={() => {}}
        onTripKind={() => {}}
        onQuickParams={() => {}}
        onSearch={() => {}}
        onOpenFilters={() => {}}
        {...props}
      />,
    )

  it('ne demande une longueur que pour un trajet « Plus long »', () => {
    formulaire()
    expect(screen.getByRole('slider')).toBeInTheDocument()
    cleanup()
    formulaire({ tripKind: 'oneway' })
    expect(screen.queryByRole('slider')).toBeNull()
  })

  it("demande l'arrivée, puis cherche", () => {
    formulaire()
    expect(screen.getByRole('button', { name: "Choisir l'arrivée" })).toBeInTheDocument()
    cleanup()
    formulaire({ destination: parc })
    expect(screen.getByRole('button', { name: 'Trouver mon trajet' })).toBeInTheDocument()
  })

  it("pendant la pose, ne garde que la consigne, qu'on peut abandonner", () => {
    const onStopPlacing = vi.fn()
    formulaire({ placingDest: true, onStopPlacing })
    expect(screen.getByText('touche la carte là où tu veux arriver')).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Plus long' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onStopPlacing).toHaveBeenCalled()
  })

  it('replié, rend la carte : une barre, qui cherche et se rouvre', () => {
    const onUnfold = vi.fn()
    const onSearch = vi.fn()
    formulaire({ destination: parc, folded: true, onUnfold, onSearch })
    expect(screen.queryByRole('radio', { name: 'Plus long' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /touche pour rouvrir/ }))
    expect(onUnfold).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Trouver' }))
    expect(onSearch).toHaveBeenCalled()
  })
})


describe('hors de la zone de lancement', () => {
  it('propose de partir d’Annecy au lieu de « Réessayer »', () => {
    // Réessayer depuis Cupertino ne donnerait rien : le relecteur d'Apple doit
    // pouvoir tout voir en un geste.
    const onTryDemo = vi.fn()
    const error = Object.assign(new Error('Lacet couvre pour l’instant la France et ses voisins.'), { outsideZone: true })
    afficher({ error, result: null, onTryDemo })
    expect(screen.queryByText('Réessayer')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('Essayer à Annecy'))
    expect(onTryDemo).toHaveBeenCalledOnce()
  })
})
