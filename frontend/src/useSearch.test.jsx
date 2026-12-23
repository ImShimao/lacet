/** @vitest-environment jsdom */
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * Les trois règles de la recherche.
 *
 * Elles vivaient au milieu d'App.jsx et n'avaient aucun test — alors que
 * chacune vient d'un défaut observé : des boucles affichées pour un réglage
 * qu'on venait de changer, un écran vide à ±2,5 %, et un repère qui semblait
 * finir à côté de sa propre boucle.
 */

let repondre = null
vi.mock('./api', () => ({
  generateLoops: (request, onProgress) => repondre(request, onProgress),
}))
vi.mock('./engine/client', () => ({ prefetchOnDevice: vi.fn() }))

const useSearch = (await import('./useSearch')).default

let api = null
function Sonde() {
  api = useSearch()
  return null
}

const boucle = (id, geometry = [[7.2, 47.9]]) => ({ id, name: 'Boucle ' + id, bearing: 90, geometry })
const reponse = (routes, meta = {}) => ({ routes, rejected: [], meta })

describe('la recherche', () => {
  afterEach(cleanup)

  it('n’affiche que la dernière demande, pas la plus lente', async () => {
    // Deux recherches se chevauchent, la première met plus longtemps : c'est la
    // seconde qui doit gagner, sinon l'écran montre les boucles d'un réglage
    // qu'on a déjà changé.
    render(<Sonde />)
    const attentes = []
    repondre = () => new Promise((resolve) => attentes.push(resolve))

    let lente
    let rapide
    await act(async () => {
      lente = api.run({ distance_km: 5 })
      rapide = api.run({ distance_km: 10 })
    })
    await act(async () => {
      attentes[1](reponse([boucle('rapide')]))
      await rapide
      attentes[0](reponse([boucle('lente')]))
      await lente
    })
    expect(api.result.routes[0].id).toBe('rapide')
    expect(api.busy).toBe(false)
  })

  // « Contourner » et « Autre sens » répondent après coup : revenu à l'accueil
  // entre-temps, on y retrouvait une boucle dessinée sans son panneau.
  it('ne choisit pas à notre place le parcours qui change après coup', async () => {
    render(<Sonde />)
    repondre = async () => reponse([boucle('a'), boucle('b')])
    await act(async () => api.run({ distance_km: 5 }))
    act(() => api.setSelected(api.result.routes[1]))
    act(() => api.swap('a', boucle('a2')))
    expect(api.result.routes.map((r) => r.id)).toEqual(['a2', 'b'])
    expect(api.selected.id).toBe('b')
    act(() => api.forget())
    act(() => api.swap('b', boucle('b2')))
    expect(api.selected).toBeNull()
  })

  it('élargit plutôt que de rendre un écran vide', async () => {
    render(<Sonde />)
    const vues = []
    repondre = async (request) => {
      vues.push(request.tolerance)
      return reponse(request.tolerance ? [] : [boucle('large')])
    }
    await act(async () => {
      await api.run({ distance_km: 20, tolerance: 0.025 })
    })
    // La seconde demande est faite sans tolérance, et le dit.
    expect(vues).toEqual([0.025, undefined])
    expect(api.result.routes[0].id).toBe('large')
    expect(api.result.meta.relaxed).toBe(true)
    expect(api.result.meta.message).toContain('±10')
  })

  it('« entre 10 et 12 km » s’élargit aussi, et le dit sans parler de ±2,5 %', async () => {
    render(<Sonde />)
    repondre = async (request) => reponse(request.tolerance ? [] : [boucle('large')])
    await act(async () => {
      await api.run({ distance_km: 11, tolerance: 1 / 11 })
    })
    expect(api.result.meta.message).toContain('dans l’écart demandé')
  })

  it('un écart plus large que ±10 % ne se resserre pas quand il ne donne rien', async () => {
    render(<Sonde />)
    const vues = []
    repondre = async (request) => {
      vues.push(request.tolerance)
      return reponse([])
    }
    await act(async () => {
      await api.run({ distance_km: 10, tolerance: 0.3 })
    })
    expect(vues).toEqual([0.3])
  })

  it('fait rejoindre la rue au repère, et ne le dit que si ça se voit', async () => {
    render(<Sonde />)
    // La boucle commence à cent vingt mètres du point posé : sur la chaussée.
    repondre = async () => reponse([boucle('a', [[7.2016, 47.9]])])
    const poses = []
    await act(async () => {
      await api.run({ distance_km: 5 }, { from: { lat: 47.9, lon: 7.2 }, onStart: (p) => poses.push(p) })
    })
    expect(poses).toHaveLength(1)
    expect(poses[0].lon).toBeCloseTo(7.2016, 4)
    expect(api.snapped).toBeGreaterThan(50)

    // Trois mètres : le repère bouge de l'épaisseur d'un doigt, on se tait.
    await act(async () => {
      repondre = async () => reponse([boucle('b', [[7.20004, 47.9]])])
      await api.run({ distance_km: 5 }, { from: { lat: 47.9, lon: 7.2 }, onStart: (p) => poses.push(p) })
    })
    expect(api.snapped).toBeNull()
  })

  it('garde la demande avec le résultat, pour le recalcul en course', async () => {
    render(<Sonde />)
    repondre = async () => reponse([boucle('a')])
    await act(async () => {
      await api.run({ distance_km: 5, sport: 'run' })
    })
    expect(api.result.request).toMatchObject({ distance_km: 5, sport: 'run' })
  })

  it('rend l’erreur telle quelle, hors ligne compris', async () => {
    render(<Sonde />)
    repondre = async () => {
      const err = new Error('Pas de réseau')
      err.offline = true
      throw err
    }
    await act(async () => {
      await api.run({ distance_km: 5 })
    })
    expect(api.error).toEqual({ message: 'Pas de réseau', offline: true, outsideZone: false })
    expect(api.busy).toBe(false)
  })

  it('l’échec s’efface dès qu’on ouvre un parcours gardé, ou qu’on change de départ', async () => {
    // Hors ligne, l'écran d'échec propose lui-même « Voir mes parcours
    // enregistrés » : le favori ouvert, l'échec restait affiché à sa place.
    render(<Sonde />)
    repondre = async () => {
      throw new Error('Pas de réseau')
    }
    await act(async () => {
      await api.run({ distance_km: 5 })
    })
    act(() => api.show(boucle('favori')))
    expect(api.error).toBeNull()
    expect(api.selected.id).toBe('favori')

    await act(async () => {
      await api.run({ distance_km: 5 })
    })
    expect(api.error).not.toBeNull()
    act(() => api.forget())
    expect(api.error).toBeNull()
  })

  it('s’abandonne, et sa réponse tardive ne s’affiche jamais', async () => {
    // Hors des archives, l'attente peut durer une minute. « Annuler » revient à
    // l'accueil tout de suite ; le calcul, lui, finit dans le worker, et ni sa
    // progression ni sa réponse ne doivent ressurgir à l'écran.
    render(<Sonde />)
    let finir
    let avancer
    repondre = (request, onProgress) => {
      avancer = onProgress
      return new Promise((resolve) => (finir = resolve))
    }
    let abandonnee
    await act(async () => {
      abandonnee = api.run({ distance_km: 10 }, { onStart: () => { throw new Error('le repère ne doit pas bouger') } })
    })
    expect(api.busy).toBe('search')
    act(() => api.cancel())
    expect(api.busy).toBe(false)
    expect(api.cancel).toBeNull()

    await act(async () => {
      avancer('download', 0.5)
      finir(reponse([boucle('tardive', [[7.21, 47.9]])]))
      expect(await abandonnee).toBeNull()
    })
    expect(api.result).toBeNull()
    expect(api.selected).toBeNull()
    expect(api.progress).toBeNull()
    expect(api.error).toBeNull()
    expect(api.busy).toBe(false)
  })

  it('laisse la recherche suivante en paix quand l’abandonnée finit', async () => {
    render(<Sonde />)
    const attentes = []
    repondre = () => new Promise((resolve, reject) => attentes.push({ resolve, reject }))
    let suivante
    await act(async () => {
      api.run({ distance_km: 10 })
    })
    act(() => api.cancel())
    await act(async () => {
      suivante = api.run({ distance_km: 12 })
    })
    // L'abandonnée échoue pendant que la suivante calcule : ni erreur, ni fin
    // d'attente — c'est la suivante qui décide.
    await act(async () => {
      attentes[0].reject(new Error('Overpass sature'))
    })
    expect(api.busy).toBe('search')
    expect(api.error).toBeNull()

    await act(async () => {
      attentes[1].resolve(reponse([boucle('suivante')]))
      await suivante
    })
    expect(api.result.routes[0].id).toBe('suivante')
    expect(api.busy).toBe(false)
  })

  it('ne propose pas d’abandonner la reconnaissance d’un fichier', async () => {
    render(<Sonde />)
    let finir
    let travail
    await act(async () => {
      travail = api.working(() => new Promise((resolve) => (finir = resolve)))
    })
    expect(api.busy).toBeTruthy()
    expect(api.cancel).toBeNull()
    await act(async () => {
      finir()
      await travail
    })
    expect(api.busy).toBe(false)
  })

  it('oublie les propositions quand le départ bouge', async () => {
    render(<Sonde />)
    repondre = async () => reponse([boucle('a')])
    await act(async () => {
      await api.run({ distance_km: 5 })
    })
    act(() => api.forget())
    expect(api.result).toBeNull()
    expect(api.selected).toBeNull()
  })
})
