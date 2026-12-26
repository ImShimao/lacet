import { describe, expect, it } from 'vitest'
import { PHOTO_SERVICES, photoUrl, servicesAt } from './photoServices'

/** Qui demander où : une image demandée au mauvais pays revient blanche, une image oubliée laisse un trou. */

const asked = (lon, lat) => servicesAt(lon, lat).map((service) => service.credit)

describe('les photos de chaque pays', () => {
  it('chaque région de la zone a son service', () => {
    const CITIES = [
      ['Paris', 2.35, 48.86, 'IGN'], ['Bastia', 9.45, 42.7, 'IGN'], ['Monaco', 7.42, 43.74, 'IGN'],
      ['Amsterdam', 4.9, 52.37, 'Beeldmateriaal.nl / PDOK'], ['Maastricht', 5.69, 50.85, 'Beeldmateriaal.nl / PDOK'],
      ['Anvers', 4.4, 51.22, 'Digitaal Vlaanderen'], ['Bruxelles', 4.35, 50.85, 'Digitaal Vlaanderen'], ['Liège', 5.57, 50.63, 'SPW'],
      ['Berne', 7.45, 46.95, 'swisstopo'], ['Vaduz', 9.52, 47.14, 'swisstopo'], ['Vienne', 16.37, 48.21, 'basemap.at'], ['Bregenz', 9.75, 47.5, 'basemap.at'],
      ['Madrid', -3.7, 40.42, 'PNOA scne.es'], ['Palma', 2.65, 39.57, 'PNOA scne.es'], ['Las Palmas', -15.42, 28.1, 'PNOA scne.es'],
      ['Lisbonne', -9.14, 38.72, 'DGT'], ['Faro', -7.93, 37.02, 'DGT'],
      ['Milan', 9.19, 45.46, 'AGEA'], ['Rome', 12.5, 41.9, 'AGEA'], ['Palerme', 13.36, 38.12, 'AGEA'], ['Cagliari', 9.12, 39.22, 'AGEA'],
      ['Stuttgart', 9.18, 48.78, 'LGL-BW'], ['Munich', 11.57, 48.14, 'Bayerische Vermessungsverwaltung'], ['Berlin', 13.4, 52.52, 'GeoBasis-DE/LGB, Geoportal Berlin'],
      ['Brême', 8.81, 53.08, 'Landesamt GeoInformation Bremen'], ['Hambourg', 9.99, 53.55, 'Freie und Hansestadt Hamburg, LGV'], ['Francfort', 8.68, 50.11, 'HVBG'],
      ['Rostock', 12.1, 54.09, 'GeoBasis-DE/M-V'], ['Hanovre', 9.73, 52.37, 'LGLN'], ['Cologne', 6.96, 50.94, 'Geobasis NRW'], ['Mayence', 8.27, 50, 'GeoBasis-DE/LVermGeoRP'],
      ['Sarrebruck', 6.99, 49.24, 'GeoBasis-DE/LVGL-SL'], ['Dresde', 13.74, 51.05, 'GeoSN'], ['Magdebourg', 11.63, 52.13, 'GeoBasis-DE/LVermGeo ST'], ['Erfurt', 11.03, 50.98, 'GDI-Th'],
    ]
    expect(CITIES.filter(([, lon, lat, credit]) => !asked(lon, lat).includes(credit)).map(([name]) => name)).toEqual([])
  })

  it('en France, l’IGN répond le premier, jusqu’aux villes des frontières', () => {
    for (const [lon, lat] of [[7.75, 48.58], [7.34, 47.75], [6.23, 46.19], [3.06, 50.63], [-1.77, 43.36], [7.5, 43.78], [9.1, 42.3]]) {
      expect(asked(lon, lat)[0]).toBe('IGN')
    }
  })

  it('l’Espagne et la Suisse, qui débordent chez leurs voisins en gros carrés ou en flou, passent après eux', () => {
    // Valença, au Portugal ; Lörrach, en Allemagne.
    expect(asked(-8.64, 42.03)).toEqual(['DGT', 'PNOA scne.es'])
    expect(asked(7.66, 47.61).indexOf('LGL-BW')).toBeLessThan(asked(7.66, 47.61).indexOf('swisstopo'))
  })

  it('Andorre n’est pas demandée à l’Espagne, qui la montre en carrés de cent mètres', () => {
    expect(asked(1.52, 42.51)).toEqual(['IGN'])
    expect(asked(1.46, 42.36)).toContain('PNOA scne.es')
  })

  it('hors de tout contour, l’IGN : l’outre-mer est à lui', () => {
    expect(asked(55.45, -20.88)).toEqual(['IGN'])
  })

  it('une seule demande presque partout : jamais plus de cinq au pire endroit', () => {
    const counts = []
    for (let lon = -9; lon < 17; lon += 0.25) for (let lat = 37; lat < 54; lat += 0.25) counts.push(asked(lon, lat).length)
    expect(Math.max(...counts)).toBeLessThanOrEqual(5)
    expect(counts.reduce((a, b) => a + b) / counts.length).toBeLessThan(1.6)
  })
})

describe('l’adresse d’une photo', () => {
  const url = (credit, z, x, y) => photoUrl(PHOTO_SERVICES.find((service) => service.credit === credit), z, x, y)

  it('écrit la case, à l’endroit ou à l’envers', () => {
    expect(url('swisstopo', 14, 8530, 5765)).toMatch(/\/3857\/14\/8530\/5765\.jpeg$/)
    // L'Espagne compte ses lignes depuis le sud.
    expect(url('PNOA scne.es', 14, 8023, 6170)).toMatch(/\/14\/8023\/10213\.jpeg$/)
  })

  it('écrit l’emprise en mètres, pour les services qui n’ont pas de cases', () => {
    const box = new URL(url('SPW', 1, 1, 0)).searchParams.get('BBOX').split(',').map(Number)
    const half = 20037508.342789244
    expect(box).toEqual([0, 0, half, half])
  })

  it('ne laisse aucun trou à remplir, et dit de chacun qui citer et sous quelle licence', () => {
    for (const service of PHOTO_SERVICES) {
      expect(photoUrl(service, 14, 8500, 5700)).toMatch(/^https:\/\/[^{}]+$/)
      expect(service.licence).toBeTruthy()
    }
  })
})
