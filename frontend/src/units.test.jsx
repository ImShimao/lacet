/** @vitest-environment jsdom */
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import Library from './Library.jsx'
import MonthReport from './MonthReport.jsx'
import RouteStrip from './RouteStrip.jsx'
import RunDetail, { Climb, Standing } from './RunDetail.jsx'
import RunSummary from './RunSummary.jsx'
import { StopsList } from './Stops.jsx'
import { routesSpeech } from './explain'
import { drawMonthCard, templatesFor } from './shareCard'
import { setUnits } from './units'

/**
 * Un nombre et son unité vont ensemble, en kilomètres comme en miles.
 *
 * Réglée en miles, l'app écrivait « 6,43 kilomètres parcourus » pour 6,43
 * miles : `km()` et `pace()` convertissent le nombre, l'étiquette d'à côté
 * était écrite en dur. Dix écrans et images l'avaient, chacun à sa façon.
 *
 * Les temps au kilomètre, eux, restent au kilomètre dans les deux réglages :
 * c'est ainsi qu'une sortie les garde. Leur temps ne se convertit donc pas.
 */

const MILE = 1609.344
// Dix miles tout rond à 5:00 du kilomètre, soit 8:03 du mile.
const sortie = {
  name: 'Boucle des Vignes',
  ranAt: '2026-09-14T17:42:00.000Z',
  sport: 'run',
  actual_distance_m: 10 * MILE,
  actual_duration_s: 4828,
  geometry: [],
  track: [],
}
const bornes = [{ km: 1, seconds: 305 }, { km: 2, seconds: 290 }]
const plusLentes = [{ km: 1, seconds: 320 }, { km: 2, seconds: 310 }]
const rien = () => {}

// Un point tous les cent mètres, le sommet au quatre-vingtième : 8 km, 4,97 miles.
const pas = 100 / (111_320 * Math.cos((47.9 * Math.PI) / 180))
const cote = Array.from({ length: 101 }, (_, i) => [7.2 + i * pas, 47.9])

const ECRANS = [
  [
    'le détail d’une sortie',
    () => <RunDetail entry={sortie} onReplay={rien} onDelete={rien} onClose={rien} />,
    { km: ['16,09KILOMÈTRES PARCOURUS'], mi: ['10,00MILES PARCOURUS'] },
  ],
  [
    'les temps au kilomètre et l’allure visée',
    () => <RunDetail entry={{ ...sortie, splits: bornes, distance_m: 10_000, duration_s: 3000 }} onReplay={rien} onDelete={rien} onClose={rien} />,
    Object.fromEntries(
      ['km', 'mi'].map((unit) => [
        unit,
        ['Allure au kilomètreau plus vite 4:50 · au plus lent 5:05', 'Allure visée 5:00/km : 1 kilomètre sur 2 dans les temps.'],
      ]),
    ),
  ],
  [
    'le sommet du profil',
    () => <Climb entry={{ track: cote, track_alt: cote.map((_, i) => 250 + (i <= 80 ? i : 160 - i)) }} />,
    { km: ['sommet au km 8,0 · +80 m sur le départ'], mi: ['sommet au mi 5,0 · +80 m sur le départ'] },
  ],
  [
    'le meilleur passage sur ce chemin',
    () => <Standing rang={{ record: false, count: 3, best: { ...sortie, ranAt: '2026-09-07T08:00:00.000Z' }, vsPrevious: 10, vsBest: 10 }} />,
    { km: ['au mieux 5:00/km, le 7 septembre'], mi: ['au mieux 8:03/mi, le 7 septembre'] },
  ],
  [
    'le kilomètre le plus rapide, à l’arrivée',
    () => {
      const maintenant = { ...sortie, splits: bornes }
      return <RunSummary entry={maintenant} history={[maintenant, { ...sortie, ranAt: '2026-09-07T08:00:00.000Z', splits: plusLentes }]} onClose={rien} />
    },
    { km: ['Ton kilomètre le plus rapide : 4:50'], mi: ['Ton kilomètre le plus rapide : 4:50'] },
  ],
  [
    'le bilan du mois',
    () => <MonthReport history={[sortie]} month="2026-09" onClose={rien} />,
    { km: ['16,09KILOMÈTRES', '16,1km, plus longue'], mi: ['10,00MILES', '10,0mi, plus longue'] },
  ],
  [
    // 16 km par semaine font 10 miles, 80 km par mois en font 50.
    '« Mes parcours » : objectifs, totaux et volume',
    () => (
      <Library
        saved={[]}
        history={[{ ...sortie, ranAt: new Date().toISOString(), actual_distance_m: 5 * MILE }]}
        profile={{ weekly_km: 16, monthly_km: 80 }}
        onOpen={rien}
        onOpenRun={rien}
      />
    ),
    {
      km: ['Cette semaine8 / 16 km', 'Ce mois-ci8 / 80 km', '8km au total', '8km en 7 jours', '1 km en moyenne · objectif 16', 'pour un objectif de 16 km'],
      mi: ['Cette semaine5 / 10 mi', 'Ce mois-ci5 / 50 mi', '5mi au total', '5mi en 7 jours', '0 mi en moyenne · objectif 10', 'pour un objectif de 10 mi'],
    },
  ],
  [
    'les points d’eau',
    () => <StopsList stops={[{ kind: 'water', along: MILE }, { kind: 'water', along: 2.5 * MILE }]} complete prefs={{ water: true }} distance={5000} />,
    { km: ["2 points d'eau — km 1,6 · 4,0"], mi: ["2 points d'eau — mi 1,0 · 2,5"] },
  ],
]

/** Un canevas qui garde ce qu'on y écrit : jsdom n'en dessine aucun. */
function canevas() {
  const words = []
  const pen = {
    fillText: (text) => words.push(text),
    measureText: (text) => ({ width: text.length * 10 }),
    createRadialGradient: () => ({ addColorStop: rien }),
  }
  const ctx = new Proxy(pen, { get: (target, key) => target[key] ?? rien })
  return { canvas: { getContext: () => ctx }, words }
}

describe.each(['km', 'mi'])('réglé en « %s »', (unit) => {
  beforeEach(() => setUnits(unit))
  afterEach(() => {
    cleanup()
    setUnits('km')
  })

  it.each(ECRANS)('%s', (_, ecran, attendu) => {
    const { container } = render(ecran())
    for (const texte of attendu[unit]) expect(container.textContent).toContain(texte)
  })

  it('le profil, pour qui l’écoute', () => {
    const { container } = render(<RouteStrip route={{ geometry: [[7.2, 47.9]], distance_m: 10 * MILE }} />)
    expect(container.querySelector('.strip__svg').getAttribute('aria-label')).toBe(
      { km: 'Profil du parcours sur 16,1 kilomètres', mi: 'Profil du parcours sur 10,0 miles' }[unit],
    )
  })

  it('l’annonce des boucles trouvées, pour qui l’écoute', () => {
    const boucle = { name: 'Boucle nord', distance_m: 10 * MILE, safety: { grade: 'A' } }
    const distance = { km: '16,1 kilomètres', mi: '10,0 miles' }[unit]
    expect(routesSpeech([boucle])).toBe(`1 itinéraire proposé. Le premier : Boucle nord, ${distance}, note A.`)
    expect(routesSpeech([{ ...boucle, safety: null }, boucle])).toBe(`2 itinéraires proposés. Le premier : Boucle nord, ${distance}, sécurité non évaluée.`)
    expect(routesSpeech([])).toBe('Aucun itinéraire ne convient depuis ce point.')
  })

  it('l’image du mois', () => {
    const { canvas, words } = canevas()
    const bilan = { count: 1, distance_m: 10 * MILE, ascent_m: 120, longest: sortie, weeks: { active: 1, total: 5 } }
    drawMonthCard(canvas, bilan, 'septembre 2026')
    const nombre = words.indexOf({ km: '16,09', mi: '10,00' }[unit])
    expect(nombre).toBeGreaterThan(-1)
    expect(words[nombre + 1]).toBe(unit)
  })

  it('l’image des temps au kilomètre', () => {
    const { canvas, words } = canevas()
    const entry = { ...sortie, splits: bornes }
    templatesFor(entry).find((m) => m.key === 'splits').draw(canvas, entry)
    expect(words).toEqual(['Allure au kilomètre', '1', '5:05', '2', '4:50', 'Lacet'])
  })
})
