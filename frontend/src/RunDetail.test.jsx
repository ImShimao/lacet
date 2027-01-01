/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import RunDetail from './RunDetail.jsx'

/**
 * La page d'une sortie, la même à l'arrivée et des mois après.
 *
 * Elle montre **ce qui a été fait**, pas ce qui avait été prévu, et n'invente
 * rien quand la mesure manque : une sortie sans altitude n'a pas de dénivelé,
 * une sortie d'avant les temps au kilomètre n'en a pas.
 */

const sortie = (extra = {}) => ({
  id: 'x',
  name: 'Boucle des Vignes',
  ranAt: '2026-09-14T17:42:00.000Z',
  distance_m: 10_000,
  ascent_m: 120,
  grade: 'A',
  geometry: [[7.2, 47.9], [7.21, 47.9]],
  actual_distance_m: 10_180,
  actual_duration_s: 3122,
  actual_ascent_m: 137,
  paused_s: 96,
  track: [[7.2, 47.9], [7.21, 47.9]],
  splits: [
    { km: 1, seconds: 312 },
    { km: 2, seconds: 298 },
  ],
  sport: 'run',
  ...extra,
})
// Deux kilomètres en ligne droite, un point tous les vingt mètres.
const trace = Array.from({ length: 101 }, (_, i) => [7.2 + (i * 20) / 74_600, 47.9])
const courte = (extra = {}) =>
  sortie({ ranAt: '2026-10-05T17:42:00.000Z', distance_m: 2000, geometry: trace, track: trace, actual_distance_m: 2010, actual_duration_s: 600, splits: [{ km: 1, seconds: 305 }, { km: 2, seconds: 290 }], ...extra })

const rendre = (entry, props = {}) =>
  render(<RunDetail entry={entry} onReplay={vi.fn()} onDelete={vi.fn()} onClose={vi.fn()} {...props} />)
const ligne = (nom) => screen.getByText(nom).closest('details')

afterEach(cleanup)

describe('le détail d’une sortie', () => {
  it('montre ce qui a été couru, avant ce qui était prévu', () => {
    rendre(sortie())
    expect(screen.getByRole('button', { name: 'Exporter la trace en GPX' })).toBeTruthy()
    expect(screen.getByText('10,18')).toBeTruthy()
    expect(screen.getByText('52:02')).toBeTruthy()
    expect(screen.getByText('+137 m')).toBeTruthy()
    // L'allure : 3122 s pour 10,18 km.
    expect(screen.getByText('5:07')).toBeTruthy()
    // Le prévu est là, mais replié — et l'écart est dit.
    const prevu = ligne('Le parcours prévu')
    expect(within(prevu).getAllByText('10,0 km').length).toBeGreaterThan(0)
    expect(within(prevu).getByText(/180 m/)).toBeTruthy()
  })

  // Descendue, la fiche passe sur les boutons de la carte : le retour la suit.
  it('garde le retour dans son en-tête, sauf à l’arrivée', () => {
    const onClose = vi.fn()
    rendre(sortie(), { onClose })
    fireEvent.click(screen.getByRole('button', { name: 'Retour aux sorties' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    cleanup()
    rendre(sortie(), { ending: true })
    expect(screen.queryByRole('button', { name: 'Retour aux sorties' })).toBeNull()
  })

  // La liste refuse un nom vide ; la page ouverte, elle, l'affichait.
  it('un nom effacé ne remplace pas l’ancien', () => {
    const onRename = vi.fn()
    rendre(sortie(), { onRename })
    const field = screen.getByLabelText('Nom de la sortie')
    fireEvent.change(field, { target: { value: '   ' } })
    fireEvent.blur(field)
    expect(onRename).not.toHaveBeenCalled()
    expect(field.value).toBe('Boucle des Vignes')
  })

  it('dit le temps passé à l’arrêt, qui explique l’allure', () => {
    rendre(sortie())
    expect(within(ligne('Comment c\'est mesuré')).getByText(/Chrono arrêté 1:36/)).toBeTruthy()
  })

  it('n’invente ni dénivelé ni tours quand ils manquent', () => {
    rendre(sortie({ actual_ascent_m: null, splits: null, track: null }))
    expect(screen.getByText(/n'ont donné l'altitude/)).toBeTruthy()
    expect(screen.queryByText('Au fil des kilomètres')).toBeNull()
    expect(screen.queryByText('montée')).toBeNull()
    expect(screen.getByText(/plus gardée/)).toBeTruthy()
    // Sans trace, rien à exporter.
    expect(screen.queryByRole('button', { name: 'Exporter la trace en GPX' })).toBeNull()
  })

  it('dit d’où vient le dénivelé mesuré', () => {
    // Au baromètre, il se compare au prévu ; au GPS, ce n'est qu'un ordre de
    // grandeur — et une sortie d'avant le baromètre n'a pas de source : GPS.
    rendre(sortie({ actual_ascent_m: 162, actual_ascent_source: 'baro', ascent_m: 158.4 }))
    expect(screen.getByText(/mesuré au baromètre du téléphone — 158 m étaient prévus/)).toBeTruthy()
    cleanup()
    rendre(sortie({ actual_ascent_m: 162, ascent_m: 158.4 }))
    expect(screen.getByText(/altitude du GPS/)).toBeTruthy()
  })

  it('garde ce que la voix a dit, pour vérifier une sortie écran verrouillé', () => {
    const spoken = [
      { t: Date.parse('2026-09-14T17:42:03Z'), lon: 7.2, lat: 47.9, m: 0, text: 'Départ — pars vers le nord.' },
      { t: Date.parse('2026-09-14T17:43:41Z'), lon: 7.201, lat: 47.9, m: 312, text: 'Maintenant, tourne à gauche.' },
    ]
    rendre(sortie({ spoken }))
    const voix = ligne('Ce que la voix a dit')
    expect(within(voix).getByText('2 phrases')).toBeTruthy()
    expect(within(voix).getByText('Maintenant, tourne à gauche.')).toBeTruthy()
    expect(within(voix).getByText('0,31 km')).toBeTruthy()
    cleanup()
    // Une sortie sans voix, ou d'avant le journal : rien.
    rendre(sortie())
    expect(screen.queryByText(/Ce que la voix a dit/)).toBeNull()
  })

  it('ne compare pas une sortie libre à un plan qui n’existe pas', () => {
    rendre(sortie({ free: true, distance_m: 0, grade: null, geometry: [] }))
    expect(screen.queryByText('Le parcours prévu')).toBeNull()
    expect(screen.queryByText('Refaire ce parcours')).toBeNull()
  })

  it('demande confirmation avant de supprimer', () => {
    const onDelete = vi.fn()
    rendre(sortie(), { onDelete })
    act(() => screen.getByText('Supprimer cette sortie').click())
    expect(onDelete).not.toHaveBeenCalled()
    act(() => screen.getByText('Supprimer définitivement').click())
    expect(onDelete).toHaveBeenCalledTimes(1)
  })

  it('compte les passages d’avant, pas ceux d’après', () => {
    const avant = courte({ ranAt: '2026-09-01T08:00:00.000Z', actual_duration_s: 640 })
    const apres = courte({ ranAt: '2026-11-01T08:00:00.000Z', actual_duration_s: 500 })
    const celle = courte()
    rendre(celle, { history: [apres, celle, avant] })
    expect(screen.getByText('2ᵉ fois sur ce chemin')).toBeTruthy()
    // Vingt secondes au kilomètre, sur deux kilomètres.
    expect(screen.getByText('40 s de mieux')).toBeTruthy()
  })

  it('la compare aux sorties du mois d’avant, et dit quand c’est la plus grosse', () => {
    const autres = [3, 5, 8, 11].map((j, i) => sortie({ ranAt: `2026-09-${String(j).padStart(2, '0')}T08:00:00.000Z`, actual_distance_m: 4000 + i * 1000, geometry: [], track: null }))
    const celle = sortie()
    rendre(celle, { history: [celle, ...autres] })
    expect(screen.getByText('Ta plus grosse sortie du mois')).toBeTruthy()
    expect(screen.getByText(/^3 km de plus que le 11 sept/)).toBeTruthy()
  })
})

describe('la même page, à l’arrivée', () => {
  const finir = (entry, props) => rendre(entry, { ending: true, ...props })

  it('dit quand on vient de battre son meilleur passage sur ce chemin', () => {
    const avant = courte({ ranAt: '2026-09-28T08:00:00.000Z', actual_duration_s: 660 })
    const maintenant = courte()
    finir(maintenant, { history: [maintenant, avant] })
    expect(screen.getByText('Ton meilleur passage ici, sur 2')).toBeTruthy()
  })

  it('se tait la première fois', () => {
    const maintenant = courte()
    finir(maintenant, { history: [maintenant] })
    expect(screen.queryByText(/passage/)).toBeNull()
    expect(screen.queryByText(/sur ce chemin/)).toBeNull()
  })

  it('fête une boucle bouclée, et la plus longue sortie', () => {
    const avant = courte({ ranAt: '2026-10-01T08:00:00.000Z', actual_distance_m: 1500, geometry: [], track: [] })
    const maintenant = courte({ arrived: true, ranAt: '2026-10-19T08:00:00.000Z', track: [...trace, ...[...trace].reverse()] })
    finir(maintenant, { history: [maintenant, avant] })
    expect(screen.getByText('Boucle bouclée')).toBeTruthy()
    expect(screen.getByText(/Ta plus longue sortie à pied/)).toBeTruthy()
    expect(screen.getByText('2ᵉ du mois')).toBeTruthy()
  })

  it('ne parle pas de boucle quand le parcours finit ailleurs qu’à son départ', () => {
    finir(courte({ arrived: true }))
    expect(screen.getByText('Arrivé à destination')).toBeTruthy()
    cleanup()
    finir(courte())
    expect(screen.getByText('Sortie enregistrée')).toBeTruthy()
  })

  it('dit en une phrase l’écart à la dernière fois sur ce chemin', () => {
    const avant = courte({ ranAt: '2026-09-28T08:00:00.000Z', actual_duration_s: 560 })
    const maintenant = courte()
    finir(maintenant, { history: [maintenant, avant] })
    expect(screen.getByText(/20 s\/km plus lent que la dernière fois ici/)).toBeTruthy()
  })

  it('note le ressenti, et l’efface d’un second appui', () => {
    const onAnnotate = vi.fn()
    finir(courte(), { onAnnotate })
    fireEvent.click(screen.getByRole('radio', { name: 'Dur' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Dur' }))
    expect(onAnnotate.mock.calls).toEqual([[{ feeling: 4 }], [{ feeling: null }]])
  })

  it('demande si le parcours a plu, à l’arrivée seulement, et jamais d’une sortie libre', () => {
    finir(courte())
    expect(screen.getByText('Ce parcours t\'a plu ?')).toBeTruthy()
    cleanup()
    finir(courte({ free: true }))
    expect(screen.queryByText('Ce parcours t\'a plu ?')).toBeNull()
    cleanup()
    rendre(courte())
    expect(screen.queryByText('Ce parcours t\'a plu ?')).toBeNull()
  })

  it('se termine d’un bouton, et garde le parcours ou le retourne', () => {
    const [onClose, onKeep, onReverse] = [vi.fn(), vi.fn(), vi.fn()]
    finir(courte(), { onClose, onKeep, onReverse })
    fireEvent.click(screen.getByRole('button', { name: 'Terminer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Garder ce parcours en favori' }))
    fireEvent.click(screen.getByRole('button', { name: 'Préparer ce parcours dans l\'autre sens' }))
    for (const f of [onClose, onKeep, onReverse]) expect(f).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Refaire ce parcours')).toBeNull()
  })
})
