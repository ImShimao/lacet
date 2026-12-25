/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import Library from './Library.jsx'
import { keyOf } from './offlineMaps'
import { load, save } from './storage'
import useLibrary from './useLibrary'

/**
 * Renommer et retirer depuis la liste, d'un glissé.
 *
 * Un favori gardait à vie son nom automatique, et le retirer demandait de
 * l'ouvrir sur la carte pour décocher son cœur. Le glissé lui-même est le
 * défilement natif de la ligne (voir `Item`) : jsdom ne défile pas, mais les
 * deux boutons qu'il découvre sont là, et c'est eux qu'on touche.
 */

/** La liste branchée sur les vraies listes gardées, comme dans `App.jsx`. */
function Ecran({ stored }) {
  const lib = useLibrary(stored)
  return (
    <Library
      saved={lib.saved}
      history={lib.history}
      onRename={lib.rename}
      onForget={lib.forget}
      onOpen={() => {}}
      onOpenRun={() => {}}
    />
  )
}

const favori = { id: 'r1', name: 'Boucle est · Orschwihrerweg', distance_m: 10383, ascent_m: 81, grade: 'A', geometry: [[7.21, 47.91], [7.22, 47.92]] }
const sortie = { ...favori, ranAt: '2026-10-28T17:30:00.000Z', actual_distance_m: 10420, actual_duration_s: 3900, sport: 'run' }
const carte = { urls: [], bytes: 1258291, maxZoom: 14, at: '2026-10-28T17:00:00.000Z', styleKey: 'dark', styleLabel: 'Sombre' }

describe('glisser une ligne de « Mes parcours »', () => {
  beforeEach(() => localStorage.clear())
  afterEach(cleanup)

  it('renomme un favori, qui garde sa carte et son cœur', () => {
    render(<Ecran stored={{ favorites: [favori], history: [], places: [] }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Plus de gestes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Renommer' }))
    const champ = screen.getByRole('textbox', { name: 'Nom du favori' })
    expect(document.activeElement).toBe(champ)
    fireEvent.change(champ, { target: { value: '  Tour du Bollenberg ' } })
    fireEvent.keyDown(champ, { key: 'Enter' })

    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByText('Tour du Bollenberg')).toBeTruthy()
    const garde = load().favorites[0]
    expect(garde.name).toBe('Tour du Bollenberg')
    // La clé d'avant : celle de la carte hors ligne, et celle de la même
    // boucle quand une recherche la retrouve.
    expect(keyOf(garde)).toBe(keyOf(favori))
  })

  it('renonce au nouveau nom sur Échap', () => {
    // Échap enregistrait quand même : le champ, quitté aussitôt, gardait
    // l'état d'avant l'annulation.
    render(<Ecran stored={{ favorites: [favori], history: [], places: [] }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Plus de gestes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Renommer' }))
    const champ = screen.getByRole('textbox', { name: 'Nom du favori' })
    fireEvent.change(champ, { target: { value: 'Faute de frappe' } })
    fireEvent.keyDown(champ, { key: 'Escape' })

    expect(screen.getByText(favori.name)).toBeTruthy()
    expect(load().favorites).toHaveLength(0) // rien n'a été écrit
  })

  it('retire un favori après confirmation, et sa carte hors ligne avec', async () => {
    save({ favorites: [favori], offlineMaps: { [keyOf(favori)]: carte } })
    render(<Ecran stored={load()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Plus de gestes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }))
    const question = screen.getByRole('group', { name: 'Retirer le favori' })
    expect(question.textContent).toMatch(/Sa carte hors ligne \(1[.,]2 Mo\) part avec/)
    // Annuler rend la ligne telle quelle.
    fireEvent.click(within(question).getByRole('button', { name: 'Annuler' }))
    expect(load().favorites).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Plus de gestes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }))
    fireEvent.click(within(screen.getByRole('group')).getByRole('button', { name: 'Retirer' }))
    expect(load().favorites).toHaveLength(0)
    expect(screen.getByText(/Aucun favori/)).toBeTruthy()
    await waitFor(() => expect(load().offlineMaps).toEqual({}))
  })

  it('laisse la carte qu’une sortie du même parcours montre encore, et le dit', async () => {
    save({ favorites: [favori], history: [sortie], offlineMaps: { [keyOf(favori)]: carte } })
    render(<Ecran stored={load()} />)
    fireEvent.click(screen.getByRole('button', { name: /Favoris/ }))

    fireEvent.click(screen.getByRole('button', { name: 'Plus de gestes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }))
    const question = screen.getByRole('group', { name: 'Retirer le favori' })
    expect(question.textContent).toMatch(/Sa carte hors ligne reste/)
    fireEvent.click(within(question).getByRole('button', { name: 'Retirer' }))

    expect(load().favorites).toHaveLength(0)
    expect(load().history).toHaveLength(1)
    await new Promise((r) => setTimeout(r, 0))
    expect(Object.keys(load().offlineMaps)).toEqual([keyOf(favori)])
  })

  it('supprime une sortie du même geste', () => {
    render(<Ecran stored={{ favorites: [], history: [sortie, { ...sortie, ranAt: '2026-10-21T17:30:00.000Z' }], places: [] }} />)
    const lignes = screen.getAllByRole('button', { name: 'Supprimer' })
    expect(lignes).toHaveLength(2)

    fireEvent.click(lignes[0])
    const question = screen.getByRole('group', { name: 'Supprimer la sortie' })
    expect(question.textContent).toMatch(/Ses kilomètres quittent les totaux/)
    fireEvent.click(within(question).getByRole('button', { name: 'Supprimer' }))

    expect(load().history.map((s) => s.ranAt)).toEqual(['2026-10-21T17:30:00.000Z'])
    // La confirmation est partie avec sa ligne, pas passée à la suivante.
    expect(screen.queryByRole('group')).toBeNull()
  })
})

/** La semaine en tête, et de quoi retrouver une sortie parmi des centaines. */
describe('la semaine et la recherche', () => {
  afterEach(cleanup)
  const recente = { ...sortie, ranAt: new Date().toISOString() }
  const ecran = (profile, history = [recente]) =>
    render(<Library saved={[]} history={history} profile={profile} onOpen={() => {}} onOpenRun={() => {}} />)

  it('dit ce qu’il reste jusqu’à l’objectif, puis qu’il est atteint', () => {
    ecran({ weekly_km: 20 })
    expect(screen.getByRole('progressbar', { name: 'Objectif de la semaine' }).getAttribute('aria-valuenow')).toBe('10.4')
    expect(screen.getByText('9,6 km')).toBeTruthy()
    cleanup()
    ecran({ weekly_km: 10 })
    expect(screen.getByText('Objectif atteint')).toBeTruthy()
  })

  it('ne parle pas d’objectif à qui n’en a pas', () => {
    ecran({})
    expect(screen.queryByRole('progressbar')).toBeNull()
  })

  it('retrouve une sortie sans ses accents, et rend tout en se refermant', () => {
    const autre = { ...sortie, name: 'Allée des Tilleuls', ranAt: '2026-10-21T17:30:00.000Z' }
    const { container } = ecran({}, [recente, autre])
    fireEvent.click(screen.getByRole('button', { name: 'Retrouver' }))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Retrouver' }), { target: { value: 'allee' } })
    expect([...container.querySelectorAll('.list__name')].map((e) => e.textContent)).toEqual(['Allée des Tilleuls'])
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(container.querySelectorAll('.list__name')).toHaveLength(2)
  })
})

/**
 * L'import d'un GPX, vu depuis « Mes parcours ». On y reste pendant que les
 * rues se reconnaissent, et rien n'y bougeait : l'écran doit dire le fichier,
 * en montrer le dessin et l'étape en cours, puis rendre le bouton.
 */
describe('l’import d’un GPX', () => {
  afterEach(cleanup)

  it('montre le fichier, son tracé et l’étape, le temps de l’import', async () => {
    let finir
    const onImport = (file, onTrace) =>
      new Promise((resolve) => {
        onTrace([[7.21, 47.91], [7.22, 47.91], [7.22, 47.92]], 'Tour du lac')
        finir = resolve
      })
    const { container, rerender } = render(<Library saved={[]} history={[]} initialView="saved" onImport={onImport} />)
    const champ = container.querySelector('input[type="file"]')
    fireEvent.change(champ, { target: { files: [new File(['<gpx/>'], 'tour.gpx')] } })

    const attente = await screen.findByRole('status', { name: /Import de Tour du lac/ })
    expect(attente.textContent).toContain('Reconnaissance des rues')
    expect(attente.querySelector('.import__line')).toBeTruthy()

    // Les étapes du moteur passent jusqu'ici, téléchargement compris.
    rerender(<Library saved={[]} history={[]} initialView="saved" onImport={onImport} importProgress={{ stage: 'download', fraction: 0.42 }} />)
    expect(screen.getByRole('status').textContent).toContain('Téléchargement des rues… 42 %')

    finir()
    expect(await screen.findByRole('button', { name: /Importer un GPX/ })).toBeTruthy()
  })
})

/** L'import en tête : au bout d'une longue liste, il fallait le chercher. */
describe('« Importer un GPX », tout en haut des favoris', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    cleanup()
    delete window.Capacitor
  })
  const ecran = (saved) => <Library saved={saved} history={[]} initialView="saved" onImport={() => {}} onExplore={() => {}} />
  const route = { id: 'a', name: 'Boucle nord', distance_m: 5000, duration_s: 1800, geometry: [[7.2, 47.9], [7.21, 47.91]] }
  const avant = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

  it('passe avant la liste et avant « Trouver une boucle », avec ou sans favori', () => {
    const { rerender, container } = render(ecran([]))
    const ligne = container.querySelector('.import')
    expect(avant(ligne, screen.getByRole('button', { name: 'Trouver une boucle' }))).toBe(true)
    const quatre = ['a', 'b', 'c', 'd'].map((id) => ({ ...route, id, geometry: [[7.2, 47.9], [7.2 + id.charCodeAt(0) / 1e4, 47.91]] }))
    for (const saved of [[route], quatre]) {
      rerender(ecran(saved))
      expect(avant(ligne, container.querySelector('.favs'))).toBe(true)
      // La même ligne, jamais recréée : elle garde l'import qu'elle affichait.
      expect(container.querySelector('.import')).toBe(ligne)
    }
  })

  // Avec l'import et le tri au-dessus, deux rangées de vignettes vont jusqu'en bas : l'invitation n'y montrait qu'un bout de logo.
  it('n’invite à en garder d’autres que s’il reste la place, sous une seule rangée', () => {
    const { rerender } = render(ecran([route, { ...route, id: 'b' }]))
    expect(screen.queryByRole('button', { name: 'Trouver une boucle' })).toBeTruthy()
    rerender(ecran([route, { ...route, id: 'b' }, { ...route, id: 'c' }]))
    expect(screen.queryByRole('button', { name: 'Trouver une boucle' })).toBeNull()
  })

  it('s’efface le temps d’une recherche, clavier ouvert', () => {
    const { container } = render(ecran([route]))
    const ligne = container.querySelector('.import')
    fireEvent.click(screen.getByRole('button', { name: 'Retrouver' }))
    expect(ligne.closest('[hidden]')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(ligne.closest('[hidden]')).toBeNull()
  })

  // Android ne connaît pas l'extension .gpx : filtré par type, le sélecteur grisait tous ces fichiers.
  it('laisse choisir n’importe quel fichier sur Android, un GPX sur iPhone', () => {
    const { container, unmount } = render(ecran([]))
    expect(container.querySelector('input[type="file"]').accept).toContain('.gpx')
    unmount()
    window.Capacitor = { getPlatform: () => 'android' }
    expect(render(ecran([])).container.querySelector('input[type="file"]').accept).toBe('')
  })
})

/** Retrouver son parcours parmi beaucoup : le dernier gardé, le plus proche, la distance, le nom. */
describe('le tri des favoris', () => {
  beforeEach(() => localStorage.clear())
  afterEach(cleanup)
  // Dans l'ordre de la liste : le dernier gardé d'abord.
  const saved = [
    { id: 'c', name: 'Le tour du lac', distance_m: 12000, ascent_m: 40, geometry: [[7.3, 47.9], [7.31, 47.9]] },
    { id: 'a', name: 'Écluse', distance_m: 5000, ascent_m: 10, geometry: [[7.21, 47.9], [7.22, 47.9]] },
    { id: 'b', name: 'Boucle nord', distance_m: 8000, ascent_m: 90, geometry: [[7.2, 47.9], [7.2, 47.91]] },
  ]
  const ecran = (plus) => render(<Library saved={saved} history={[]} initialView="saved" here={[7.2, 47.9]} {...plus} />)
  const noms = (container) => [...container.querySelectorAll('.fav__name')].map((e) => e.textContent)
  const trier = (mot) => fireEvent.click(screen.getByRole('radio', { name: mot }))

  it('range par date, proximité, distance ou nom', () => {
    const { container } = ecran()
    expect(noms(container)).toEqual(['Le tour du lac', 'Écluse', 'Boucle nord'])
    trier('Distance')
    expect(noms(container)).toEqual(['Écluse', 'Boucle nord', 'Le tour du lac'])
    trier('Nom')
    expect(noms(container)).toEqual(['Boucle nord', 'Écluse', 'Le tour du lac'])
    expect(container.textContent).not.toContain('d’ici')
    trier('Proches')
    expect(noms(container)).toEqual(['Boucle nord', 'Écluse', 'Le tour du lac'])
    // L'ordre se lit : chaque vignette dit à combien se trouve son départ.
    expect([...container.querySelectorAll('.fav')].map((e) => e.textContent.match(/à (.+) d’ici/)[1])).toEqual(['0 m', '750 m', '7,5 km'])
    trier('Récents')
    expect(noms(container)).toEqual(['Le tour du lac', 'Écluse', 'Boucle nord'])
  })

  it('retient le tri choisi, d’une visite à l’autre', () => {
    ecran()
    trier('Distance')
    cleanup()
    const { container } = ecran()
    expect(screen.getByRole('radio', { name: 'Distance' }).getAttribute('aria-checked')).toBe('true')
    expect(noms(container)[0]).toBe('Écluse')
  })

  it('n’offre pas « Proches » sans savoir où l’on est, ni de tri pour un seul favori', () => {
    save({ favoriteSort: 'near' })
    const { container, unmount } = ecran({ here: null })
    expect(screen.queryByRole('radio', { name: 'Proches' })).toBeNull()
    expect(screen.getByRole('radio', { name: 'Récents' }).getAttribute('aria-checked')).toBe('true')
    expect(noms(container)[0]).toBe('Le tour du lac')
    unmount()
    ecran({ saved: saved.slice(0, 1) })
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })
})

/** Hors de l'app, aucune sortie ne s'enregistre : « Mes parcours » montre les favoris, sans onglet « Sorties ». */
describe('Mes parcours hors de l’app', () => {
  afterEach(() => cleanup())

  it('ouvre les favoris et cache les sorties', () => {
    const route = { id: 'a', name: 'Boucle nord', distance_m: 5000, duration_s: 1800, geometry: [[7.2, 47.9], [7.21, 47.91]] }
    render(<Library runs={false} saved={[route]} history={[]} onOpen={() => {}} />)
    expect(screen.queryByRole('button', { name: /^Sorties/ })).toBeNull()
    expect(screen.queryByText('Pas encore de sortie')).toBeNull()
    expect(screen.getByText('Boucle nord')).toBeTruthy()
  })
})
