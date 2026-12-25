/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { setLang } from './i18n'

/**
 * Le champ de recherche d'un départ.
 *
 * Ce qui compte ici n'est pas de trouver — c'est le travail du géocodeur, testé
 * ailleurs — mais de **dire la vérité sur ce qui s'est passé**. « Aucun lieu de
 * ce nom » et « la recherche n'a pas répondu » demandent deux gestes
 * différents : retaper autrement, ou se passer du réseau. Longtemps, les deux
 * se ressemblaient : rien ne s'affichait.
 *
 * Et le champ vide n'est pas vide : il porte les derniers départs, qui sont sur
 * l'appareil et marchent sans réseau.
 *
 * Les minuteries restent vraies : la frappe attend trois cent cinquante
 * millisecondes avant de partir sur le réseau, et `findBy…` sait patienter. Des
 * minuteries truquées obligeraient à les avancer à la main **à l'intérieur** de
 * chaque attente de la bibliothèque, qui, elle, s'en remet à l'horloge réelle.
 */

const cherche = vi.fn()
vi.mock('./api', () => ({ searchPlaces: (...args) => cherche(...args) }))

let SearchBar
beforeEach(async () => {
  localStorage.clear()
  cherche.mockReset()
  SearchBar = (await import('./SearchBar.jsx')).default
})
afterEach(() => {
  cleanup()
  setLang('fr')
})

function taper(texte) {
  const champ = screen.getByRole('combobox')
  fireEvent.focus(champ)
  fireEvent.change(champ, { target: { value: texte } })
}

/** Le temps qu'il faut pour être sûr que rien ne s'affichera. */
const patienter = () => new Promise((r) => setTimeout(r, 600))

const lieu = (short, extra = {}) => ({
  short,
  label: '68500 Guebwiller',
  kind: 'Ville',
  lat: 47.9,
  lon: 7.2,
  ...extra,
})

describe('la recherche d’un départ', () => {
  it('propose ce qu’elle a trouvé, le choisit, et range le clavier', async () => {
    cherche.mockResolvedValue([lieu('Guebwiller')])
    const onPick = vi.fn()
    render(<SearchBar onPick={onPick} />)

    screen.getByRole('combobox').focus()
    taper('guebwiller')
    fireEvent.click(await screen.findByRole('option', { name: /Guebwiller/ }))
    expect(onPick).toHaveBeenCalledWith({ lat: 47.9, lon: 7.2, label: 'Guebwiller' })
    // Le champ resté actif gardait le clavier de l'iPhone ouvert par-dessus
    // « Trouver ma boucle ».
    expect(document.activeElement).not.toBe(screen.getByRole('combobox'))
  })

  it('dit quand elle n’a trouvé que la commune d’une adresse', async () => {
    cherche.mockResolvedValue([lieu('Pulversheim', { approx: true })])
    render(<SearchBar onPick={() => {}} />)
    taper('1 Qua des Entrepreneurs, 68840 Pulversheim')
    expect(await screen.findByText(/Adresse introuvable telle quelle/)).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Pulversheim/ })).toBeInTheDocument()
  })

  it('signale une position approchée', async () => {
    cherche.mockResolvedValue([lieu('Quartier des Entrepreneurs', { rough: true })])
    render(<SearchBar onPick={() => {}} />)
    taper('quartier des entrepreneurs')
    expect(await screen.findByText(/position approchée/)).toBeInTheDocument()
  })

  it('dit qu’elle n’a rien trouvé, sans faire croire à une panne', async () => {
    cherche.mockResolvedValue([])
    render(<SearchBar onPick={() => {}} />)

    taper('qzxwvbnmklj')
    expect(await screen.findByText(/Aucun lieu trouvé pour « qzxwvbnmklj »/)).toBeInTheDocument()
  })

  it('distingue la panne du lieu introuvable', async () => {
    cherche.mockRejectedValue(new TypeError('Failed to fetch'))
    render(<SearchBar onPick={() => {}} />)

    taper('colmar')
    expect(await screen.findByText(/n’a pas répondu/)).toBeInTheDocument()
    expect(screen.queryByText(/Aucun lieu trouvé/)).not.toBeInTheDocument()
  })

  it('ne crie pas à la panne quand c’est la frappe qui a annulé', async () => {
    cherche.mockRejectedValue(new DOMException('annulé', 'AbortError'))
    render(<SearchBar onPick={() => {}} />)

    taper('col')
    await patienter()
    expect(screen.queryByText(/n’a pas répondu/)).not.toBeInTheDocument()
  })

  it('s’arrête au-dessus du clavier de l’iPhone', async () => {
    // Le clavier ne réduit que `visualViewport` : 852 px d'écran, 490 visibles.
    const view = Object.assign(new EventTarget(), { height: 852, offsetTop: 0 })
    vi.stubGlobal('visualViewport', view)
    try {
      cherche.mockResolvedValue([lieu('Guebwiller')])
      render(<SearchBar onPick={() => {}} />)
      taper('guebwiller')
      const liste = (await screen.findByRole('listbox')).parentElement
      expect(liste.style.maxHeight).toBe('840px')
      view.height = 490
      view.dispatchEvent(new Event('resize'))
      expect(liste.style.maxHeight).toBe('478px')
    } finally {
      cleanup()
      vi.unstubAllGlobals()
    }
  })

  it('propose les derniers départs quand le champ est vide', async () => {
    cherche.mockResolvedValue([lieu('Colmar', { lat: 48.08, lon: 7.36 })])
    const onPick = vi.fn()
    render(<SearchBar onPick={onPick} />)

    taper('colmar')
    fireEvent.click(await screen.findByRole('option', { name: /Colmar/ }))

    // Le champ s'est vidé en choisissant : on le rouvre, et le départ est là.
    fireEvent.click(screen.getByRole('combobox'))
    await waitFor(() => expect(screen.getByText('Départs récents')).toBeInTheDocument())

    cherche.mockClear()
    fireEvent.click(screen.getByRole('option', { name: /Colmar/ }))
    expect(onPick).toHaveBeenLastCalledWith({ lat: 48.08, lon: 7.36, label: 'Colmar' })
    // Rien n'est reparti sur le réseau : c'est tout l'intérêt de cette liste.
    expect(cherche).not.toHaveBeenCalled()
  })

  it('garde la rue d’une adresse, jusque dans les départs récents', async () => {
    // C'est sur la rue de l'adresse que la boucle partira, même si une autre
    // voie passe plus près des murs.
    const adresse = lieu('12 Rue des Tonneliers', { kind: 'Adresse', street: 'Rue des Tonneliers' })
    cherche.mockResolvedValue([adresse])
    const onPick = vi.fn()
    render(<SearchBar onPick={onPick} />)

    taper('12 rue des tonneliers')
    fireEvent.click(await screen.findByRole('option', { name: /Tonneliers/ }))
    expect(onPick).toHaveBeenLastCalledWith({ lat: 47.9, lon: 7.2, label: '12 Rue des Tonneliers', street: 'Rue des Tonneliers' })

    fireEvent.click(screen.getByRole('combobox'))
    await waitFor(() => expect(screen.getByText('Départs récents')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('option', { name: /Tonneliers/ }))
    expect(onPick).toHaveBeenLastCalledWith({ lat: 47.9, lon: 7.2, label: '12 Rue des Tonneliers', street: 'Rue des Tonneliers' })
  })
})

describe('l’autre bout du trajet', () => {
  // Un lieu trouvé peut devenir l'arrivée d'un toucher, sans repasser par
  // « Aller à… » puis chercher à nouveau.
  it('fait d’un lieu l’arrivée par le bouton de sa ligne, sans le prendre pour départ', async () => {
    cherche.mockResolvedValue([lieu('Guebwiller')])
    const onPick = vi.fn()
    const onPickOther = vi.fn()
    render(
      <SearchBar
        onPick={onPick}
        onPickOther={onPickOther}
        other={{ icon: 'flag', label: 'Arrivée', aria: 'Arriver à {name}' }}
      />,
    )
    taper('guebwiller')
    fireEvent.click(await screen.findByRole('button', { name: 'Arriver à Guebwiller' }))
    expect(onPickOther).toHaveBeenCalledWith(expect.objectContaining({ lat: 47.9, lon: 7.2, label: 'Guebwiller' }))
    expect(onPick).not.toHaveBeenCalled()
  })
})

describe('comme dans Plans', () => {
  const recent = (label, lat, lon) => ({ label, sub: 'Ville', lat, lon, at: 1 })
  const garder = (...places) => localStorage.setItem('lacet.v1', JSON.stringify({ recentPlaces: places }))

  it('retrouve un départ récent en tapant, avant le réseau et sans lui', async () => {
    garder(recent('Colmar', 48.08, 7.36), recent('Mulhouse', 47.75, 7.34))
    cherche.mockRejectedValue(new Error('hors ligne'))
    render(<SearchBar onPick={() => {}} />)
    taper('col')
    expect(await screen.findByRole('option', { name: /Colmar/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /Mulhouse/ })).not.toBeInTheDocument()
  })

  it('ne montre pas deux fois un lieu déjà dans l’historique', async () => {
    garder(recent('Colmar', 48.08, 7.36))
    cherche.mockResolvedValue([lieu('Colmar', { lat: 48.0801, lon: 7.3601 })])
    render(<SearchBar onPick={() => {}} />)
    taper('colmar')
    await waitFor(() => expect(cherche).toHaveBeenCalled())
    await patienter()
    expect(screen.getAllByRole('option', { name: /Colmar/ })).toHaveLength(1)
  })

  it('oublie un départ récent, ou tous', async () => {
    garder(recent('Colmar', 48.08, 7.36), recent('Mulhouse', 47.75, 7.34))
    render(<SearchBar onPick={() => {}} />)
    fireEvent.click(screen.getByRole('combobox'))
    fireEvent.click(await screen.findByRole('button', { name: 'Oublier Colmar' }))
    expect(screen.queryByRole('option', { name: /Colmar/ })).not.toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('lacet.v1')).recentPlaces).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Tout effacer' }))
    expect(screen.queryByRole('option', { name: /Mulhouse/ })).not.toBeInTheDocument()
  })

  it('propose les départs nommés et « Ma position »', async () => {
    const onPick = vi.fn()
    const onHere = vi.fn()
    render(<SearchBar onPick={onPick} onHere={onHere} places={[{ id: 'p1', name: 'Le club', lat: 47.9, lon: 7.2 }]} />)
    fireEvent.click(screen.getByRole('combobox'))
    fireEvent.click(await screen.findByRole('option', { name: /Le club/ }))
    expect(onPick).toHaveBeenCalledWith({ lat: 47.9, lon: 7.2, label: 'Le club' })
    // Un départ nommé n'est pas recopié dans l'historique.
    expect(JSON.parse(localStorage.getItem('lacet.v1') ?? '{}').recentPlaces ?? []).toHaveLength(0)
    fireEvent.click(screen.getByRole('combobox'))
    fireEvent.click(await screen.findByRole('button', { name: 'Ma position' }))
    expect(onHere).toHaveBeenCalled()
  })

  it('cherche un genre de lieu d’un toucher, autour de soi', async () => {
    cherche.mockResolvedValue([lieu('Parc de la Neuenbourg', { kind: 'Parc' })])
    render(<SearchBar onPick={() => {}} near={{ lat: 47.9, lon: 7.2 }} />)
    fireEvent.click(screen.getByRole('combobox'))
    fireEvent.click(await screen.findByRole('button', { name: 'Parcs' }))
    expect(screen.getByRole('combobox')).toHaveValue('Parcs')
    expect(await screen.findByRole('option', { name: /Neuenbourg/ })).toBeInTheDocument()
    expect(cherche).toHaveBeenCalledWith('Parcs', expect.anything(), { lat: 47.9, lon: 7.2 })
  })

  it('dit le genre d’un lieu dans la langue de l’app, jusque dans les départs récents', async () => {
    setLang('en')
    cherche.mockResolvedValue([lieu('Du Florival', { kind: 'Pharmacie' })])
    const { unmount } = render(<SearchBar onPick={() => {}} />)
    taper('florival')
    const row = await screen.findByRole('option', { name: 'Du Florival, Pharmacy, 68500 Guebwiller' })
    expect(row).toHaveTextContent('Pharmacy · 68500 Guebwiller')
    fireEvent.click(row)
    unmount()

    render(<SearchBar onPick={() => {}} />)
    expect(screen.getByRole('option', { name: /Du Florival/ })).toHaveTextContent('Pharmacy')
  })

  it('met en gras ce qui répond à la frappe, accents ignorés', async () => {
    const { highlight } = await import('./SearchBar.jsx')
    expect(highlight('École du Centre', 'ecole cent')).toEqual([['École', true], [' du ', false], ['Cent', true], ['re', false]])
    // Au début d'un mot seulement.
    expect(highlight('Colmar', 'ma')).toEqual([['Colmar', false]])
  })
})

describe('la demande écrite', () => {
  const ecrire = async (texte, props = {}) => {
    const onAsk = vi.fn().mockResolvedValue()
    render(<SearchBar onPick={() => {}} onAsk={onAsk} {...props} />)
    taper(texte)
    await screen.findByText('Ta demande')
    return onAsk
  }

  it('montre une vignette par chose comprise, et lance la recherche', async () => {
    const onAsk = await ecrire('15 km vallonné sur chemins')
    expect(screen.getByRole('button', { name: 'Retirer 15 km Distance' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Trouver ma boucle' }))
    await waitFor(() => expect(onAsk).toHaveBeenCalled())
    expect(onAsk.mock.calls[0][0]).toMatchObject({ km: 15, relief: 'rolling', sol: 'trail' })
    // Ce n'est pas un lieu : rien ne part vers le service d'adresses.
    expect(cherche).not.toHaveBeenCalled()
  })

  it('retire une vignette, et dit tel qu’écrit le mot qu’elle n’a pas compris', async () => {
    const onAsk = await ecrire('15 km ombragé')
    expect(screen.getByText('« ombragé » : pas compris. La recherche se fait sans.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Retirer ombragé/ }))
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })
    await waitFor(() => expect(onAsk).toHaveBeenCalled())
    expect(onAsk.mock.calls[0][0].pasCompris).toBeUndefined()
  })

  // Le bouton se grise pendant la recherche, et quand il ne reste rien à demander ;
  // la touche « Rechercher » du clavier passait outre.
  it('la touche du clavier ne fait pas plus que le bouton', async () => {
    let finir
    const onAsk = vi.fn(() => new Promise((resolve) => (finir = resolve)))
    await ecrire('15 km', { onAsk })
    const champ = screen.getByRole('combobox')
    fireEvent.keyDown(champ, { key: 'Enter' })
    fireEvent.keyDown(champ, { key: 'Enter' })
    expect(onAsk).toHaveBeenCalledTimes(1)
    await act(async () => finir())
    fireEvent.click(screen.getByRole('button', { name: /^Retirer 15 km/ }))
    fireEvent.keyDown(champ, { key: 'Enter' })
    expect(onAsk).toHaveBeenCalledTimes(1)
  })

  it('dit le lieu introuvable au lieu de partir d’ailleurs', async () => {
    const onAsk = vi.fn().mockRejectedValue(new Error('« Nullepart » reste introuvable.'))
    await ecrire('10 km', { onAsk })
    fireEvent.click(screen.getByRole('button', { name: 'Trouver ma boucle' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('introuvable')
  })

  it('laisse un nom de lieu à la recherche de lieux', async () => {
    cherche.mockResolvedValue([lieu('Annecy')])
    render(<SearchBar onPick={() => {}} onAsk={() => {}} />)
    taper('annecy')
    expect(await screen.findByRole('option', { name: /Annecy/ })).toBeInTheDocument()
    expect(screen.queryByText('Ta demande')).not.toBeInTheDocument()
  })
})

it('rend une recherche gardée d’un toucher', () => {
  const onSearch = vi.fn()
  const gardee = { id: 's1', name: 'Le midi', params: { sport: 'run', mode: 'distance', distance_km: 8, surface: 'mixed', elevation: 'flat' } }
  render(<SearchBar onPick={() => {}} searches={[gardee]} onSearch={onSearch} onForgetSearch={() => {}} />)
  fireEvent.click(screen.getByText('Le midi'))
  expect(onSearch).toHaveBeenCalledWith(gardee)
})
