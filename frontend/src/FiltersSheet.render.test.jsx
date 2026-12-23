/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import FiltersSheet, { DEFAULTS } from './FiltersSheet.jsx'

/**
 * La page des filtres, telle qu'on s'en sert.
 *
 * Trois choses à tenir. **Ce qu'on choisit se lit sans ouvrir** : les images
 * portent leur nom, et chaque porte dit sa valeur. **Rien ne part avant le
 * bouton** : on ouvre souvent la page pour regarder, et une recherche déclenchée
 * par un réglage effleuré coûterait dix secondes et des données. Et **la croix
 * renonce vraiment** — les réglages touchés ne doivent pas rester.
 */

afterEach(cleanup)

const ouvrir = (value = DEFAULTS, props = {}) => {
  const onApply = vi.fn()
  const onClose = vi.fn()
  render(<FiltersSheet value={value} onApply={onApply} onClose={onClose} {...props} />)
  return { onApply, onClose }
}
const bouton = (name) => screen.getByRole('button', { name })
const toucher = (name) => fireEvent.click(bouton(name))
const chercher = () => toucher(/^(Trouver ma boucle|Voir)/)

describe('la page des filtres', () => {
  it('ne lance rien tant qu’on n’a pas demandé', () => {
    const { onApply } = ouvrir()
    fireEvent.click(screen.getByRole('radio', { name: /Sentier/ }))
    toucher('Vélo')
    // Le terrain change de nom avec l'activité — « Sentier » à pied, « VTT » à vélo.
    expect(screen.getByRole('radio', { name: /^VTT/ })).toHaveAttribute('aria-checked', 'true')
    expect(onApply).not.toHaveBeenCalled()
  })

  it('applique tout d’un coup, et seulement à la demande', () => {
    const { onApply } = ouvrir()
    toucher('Vélo')
    chercher()
    expect(onApply).toHaveBeenCalledTimes(1)
    expect(onApply.mock.calls[0][0]).toMatchObject({ sport: 'bike', speedUnit: 'speed' })
  })

  it('oublie ce qu’on a touché si l’on renonce', () => {
    const { onApply, onClose } = ouvrir()
    toucher('Vélo')
    toucher('Fermer les filtres')
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onApply).not.toHaveBeenCalled()
  })

  it('compte la montée de chaque relief pour la distance demandée', () => {
    ouvrir({ ...DEFAULTS, distance_km: 15 })
    expect(screen.getByRole('radio', { name: /Vallonné/ })).toHaveTextContent('≈ 150 m')
    expect(screen.getByRole('radio', { name: /Côtes/ })).toHaveTextContent('300 m et +')
  })

  it('demande une montée précise, à peu près ou au plus', () => {
    // « On ne peut pas demander un D+ en particulier », reprochait-on à RunnrZ.
    const { onApply } = ouvrir({ ...DEFAULTS, distance_km: 10 })
    toucher('D+ précis')
    // On part de 10 m par kilomètre, la cible de Vallonné.
    const champ = screen.getByRole('textbox', { name: 'm de D+' })
    expect(champ).toHaveValue('100')
    expect(screen.getByText('entre 80 et 120 m')).toBeInTheDocument()
    fireEvent.change(champ, { target: { value: '150' } })
    toucher('Augmenter')
    expect(champ).toHaveValue('160')
    toucher('Au plus')
    expect(screen.getByText('160 m, pas plus')).toBeInTheDocument()
    chercher()
    expect(onApply.mock.calls[0][0]).toMatchObject({ climb_m: 160, climb_most: true })
  })

  it('revient aux trois reliefs en oubliant la montée précise', () => {
    const { onApply } = ouvrir({ ...DEFAULTS, climb_m: 150, climb_most: true })
    toucher('À peu près')
    fireEvent.click(screen.getByRole('radio', { name: /Plat/ }))
    chercher()
    expect(onApply.mock.calls[0][0]).toMatchObject({ elevation: 'flat', climb_m: null, climb_most: false })
  })

  it('choisit les notes, la forme et ce qu’on évite', () => {
    const { onApply } = ouvrir()
    toucher('Seulement les A')
    toucher(/^Forme/)
    const forme = within(screen.getByRole('dialog', { name: 'Forme' }))
    fireEvent.click(forme.getByRole('radio', { name: /Des tours/ }))
    fireEvent.click(forme.getByRole('button', { name: 'Un tour de plus' }))
    fireEvent.click(forme.getByRole('button', { name: 'Valider' }))
    expect(bouton(/^Forme/)).toHaveTextContent('3 tours')
    toucher(/^À éviter/)
    const eviter = within(screen.getByRole('dialog', { name: 'À éviter' }))
    fireEvent.click(eviter.getByRole('button', { name: 'Escaliers' }))
    fireEvent.click(eviter.getByRole('button', { name: 'Valider' }))
    chercher()
    expect(onApply.mock.calls[0][0]).toMatchObject({ safety: 'strict', form: 'laps', laps: 3, avoid: ['steps'] })
  })

  it('emporte les réglages en cours quand on va choisir le côté sur la carte', () => {
    const onSide = vi.fn()
    ouvrir(DEFAULTS, { onSide })
    fireEvent.click(screen.getByRole('radio', { name: /Route/ }))
    toucher(/^Direction/)
    expect(onSide.mock.calls[0][0]).toMatchObject({ surface: 'road' })
  })

  it('garde la longueur et l’allure à un toucher', () => {
    const { onApply } = ouvrir({ ...DEFAULTS, pace_sec_per_km: 390 })
    expect(bouton(/^Distance/)).toHaveTextContent('10 km')
    toucher(/^Ton rythme/)
    const rythme = within(screen.getByRole('dialog', { name: 'Ton rythme' }))
    fireEvent.click(rythme.getByRole('button', { name: 'Moins vite' }))
    fireEvent.click(rythme.getByRole('button', { name: 'Valider' }))
    expect(bouton(/^Ton rythme/)).toHaveTextContent('6:35 /km')
    chercher()
    expect(onApply.mock.calls[0][0]).toMatchObject({ pace_sec_per_km: 395, pace_auto: false })
  })

  it('ne garde pas à vélo la vitesse d’une course réglée en km/h', () => {
    const { onApply } = ouvrir({ ...DEFAULTS, speedUnit: 'speed', speed_kmh: 9 })
    fireEvent.click(screen.getByRole('button', { name: 'Vélo' }))
    chercher()
    expect(onApply.mock.calls[0][0]).toMatchObject({ sport: 'bike', speed_kmh: DEFAULTS.speed_kmh })
  })

  it('n’affiche pas un filtre masqué dans les réglages, mais garde la longueur', () => {
    ouvrir({ ...DEFAULTS, hiddenFilters: ['terrain'] })
    expect(screen.queryByRole('radiogroup', { name: 'Terrain' })).not.toBeInTheDocument()
    expect(screen.getByRole('radiogroup', { name: 'Relief' })).toBeInTheDocument()
    expect(bouton(/^Distance/)).toBeInTheDocument()
  })

  it('réinitialise ce que montre la page, et rien d’autre', () => {
    const { onApply } = ouvrir({ ...DEFAULTS, hiddenFilters: ['relief'], count: 12, distance_km: 15, surface: 'trail', direction: 'O', safety: 'standard', form: 'laps', avoid: ['known'] })
    toucher('Réinitialiser')
    chercher()
    expect(onApply.mock.calls[0][0]).toMatchObject({ hiddenFilters: ['relief'], count: 12, distance_km: 15, surface: 'mixed', direction: 'auto', safety: 'safe', form: 'auto', avoid: [] })
  })
})

describe('l’essai rapide', () => {
  afterEach(() => vi.useRealTimers())
  const essayer = async (réponse) => {
    vi.useFakeTimers()
    const onTry = vi.fn().mockResolvedValue(réponse)
    const rendu = ouvrir({ ...DEFAULTS, elevation: 'hilly' }, { onTry })
    await act(async () => vi.advanceTimersByTime(700))
    return { ...rendu, onTry }
  }

  it('dit combien de boucles attendent, sans dépasser le nombre demandé', async () => {
    await essayer({ count: 9, closest: { climb_m: 180 }, nearby: [] })
    expect(bouton('Voir 5 boucles')).toBeInTheDocument()
  })

  it('prévient quand rien ne tient, et propose ce qui marche', async () => {
    const { onApply } = await essayer({
      count: 0,
      closest: { climb_m: 50, unpaved: 0.4 },
      nearby: [{ surface: 'mixed', elevation: 'rolling', climb_m: null, climb_max_m: null, count: 2 }],
    })
    expect(screen.getByText('Peu probable ici')).toBeInTheDocument()
    expect(screen.getByText('au mieux +50 m')).toBeInTheDocument()
    // On peut insister : la recherche rend alors les plus proches.
    toucher('Voir les plus proches')
    expect(onApply.mock.calls[0][0]).toMatchObject({ elevation: 'hilly' })
    toucher(/Vallonné/)
    expect(screen.getByRole('radio', { name: /Vallonné/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByText('Peu probable ici')).not.toBeInTheDocument()
  })
})
