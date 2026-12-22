import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  asCoordinates,
  decodePlusCode,
  recoverPlusCode,
  categoryOf,
  fromSirene,
  titleCase,
  expandNicknames,
  fromBan,
  fromMapbox,
  fromApple,
  locality,
  fromPhoton,
  rankPlaces,
  resetProviders,
  reverse,
  search,
  shorten,
  similarity,
} from './geocode'

/**
 * Chercher un lieu comme on le dit : « macdo guebwiller », « one fitness ».
 *
 * Ce qu'on attend : les surnoms compris, le bruit écarté (défibrillateurs,
 * quais de gare), et, entre plusieurs lieux du même nom, le plus proche
 * d'abord.
 */

const GUEBWILLER = { lat: 47.9097, lon: 7.2106 }

// Photon boude une minute après un refus, et le cache garde ce qu'il a trouvé :
// deux états qui survivent à un test et fausseraient le suivant.
beforeEach(resetProviders)

/** Un résultat de Photon, tel qu'il arrive. */
const feature = (name, [lon, lat], props = {}) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [lon, lat] },
  properties: { name, osm_key: 'amenity', osm_value: 'fast_food', city: 'Ville', postcode: '68000', country: 'France', ...props },
})

describe('les surnoms', () => {
  it('traduit « macdo » et ses variantes', () => {
    for (const q of ['macdo guebwiller', 'McDo Guebwiller', 'mac do guebwiller', 'mcdonalds guebwiller']) {
      expect(expandNicknames(q)).toBe("McDonald's guebwiller")
    }
  })

  it('ne touche qu’aux mots entiers', () => {
    expect(expandNicknames('Rue Macdonaldo')).toBe('Rue Macdonaldo')
    expect(expandNicknames('bk colmar')).toBe('Burger King colmar')
  })

  it('laisse une saisie ordinaire telle quelle, accents compris', () => {
    expect(expandNicknames('12 rue de la  République')).toBe('12 rue de la République')
  })
})

describe('des coordonnées collées', () => {
  it('reconnaît les écritures courantes, latitude d’abord', () => {
    for (const texte of ['46.2578, 7.3856', '46.2578 7.3856', '46,2578 ; 7,3856', '  46.2578,7.3856  ']) {
      const point = asCoordinates(texte)
      expect(point.lat).toBeCloseTo(46.2578, 4)
      expect(point.lon).toBeCloseTo(7.3856, 4)
    }
  })

  it('ne pose pas un départ au hasard sur ce qui n’en est pas', () => {
    // Un numéro de rue, un code postal, une année : ce sont des recherches.
    expect(asCoordinates('12 rue de la gare')).toBeNull()
    expect(asCoordinates('68500')).toBeNull()
    expect(asCoordinates('12 14')).toBeNull()
    // Hors du monde.
    expect(asCoordinates('146.25, 7.38')).toBeNull()
    expect(asCoordinates('46.25, 207.38')).toBeNull()
  })

  it('n’interroge personne : le point est déjà là', async () => {
    const jamais = async () => {
      throw new Error('aucune requête ne doit partir')
    }
    const results = await search('46.2578, 7.3856', { fetchImpl: jamais })
    expect(results).toHaveLength(1)
    expect(results[0].kind).toBe('Point')
  })
})

describe('les résultats de Photon', () => {
  it('écarte ce qui n’est pas un lieu de rendez-vous', () => {
    expect(fromPhoton(feature('Fitness One', [8.3, 47.0], { osm_key: 'emergency', osm_value: 'defibrillator' }))).toBeNull()
    expect(fromPhoton(feature('Piscine', [7.2, 47.9], { osm_key: 'highway', osm_value: 'bus_stop' }))).toBeNull()
  })

  it('nomme une adresse par son numéro et sa rue', () => {
    const place = fromPhoton(feature(undefined, [7.215, 47.907], {
      type: 'house', osm_key: 'place', osm_value: 'house', street: 'Rue de la République', housenumber: '12', city: 'Guebwiller', postcode: '68500',
    }))
    expect(place.short).toBe('12 Rue de la République')
    expect(place.label).toBe('68500 Guebwiller')
    // La rue voyage avec le lieu : c'est sur elle que la boucle partira.
    expect(place.street).toBe('Rue de la République')
  })

  it('dit le genre du lieu en mots de tous les jours', () => {
    const gym = fromPhoton(feature('One Fitness Club', [7.37, 48.1], { osm_key: 'leisure', osm_value: 'fitness_centre', street: 'Rue André Kiener', housenumber: '11', city: 'Colmar' }))
    expect(gym.kind).toBe('Salle de sport')
    expect(gym.label).toBe('11 Rue André Kiener, 68000 Colmar')
  })
})

describe('le classement', () => {
  it('met la plus proche d’une même enseigne devant', () => {
    const places = [
      fromPhoton(feature('Burger King', [7.34, 47.748])), // Mulhouse, 20 km
      fromPhoton(feature('Burger King', [7.161, 47.795])), // Cernay, 13 km
    ]
    const ranked = rankPlaces(places, GUEBWILLER)
    expect(ranked.map((p) => Math.round(p.distance_m / 1000))).toEqual([13, 20])
  })

  it('ne compare pas une ville et un commerce qui portent son nom', () => {
    const places = [
      fromPhoton(feature('Paris', [2.348, 48.853], { type: 'city', osm_key: 'place', osm_value: 'city' })),
      fromPhoton(feature('Paris', [7.583, 48.029], { osm_key: 'shop', osm_value: 'hairdresser' })),
    ]
    expect(rankPlaces(places, GUEBWILLER)[0].kind).toBe('Ville')
  })

  it('fusionne les doublons : même nom, à quelques mètres', () => {
    const places = [
      fromPhoton(feature('Gare de Colmar', [7.347, 48.0725], { osm_key: 'railway', osm_value: 'station' })),
      fromPhoton(feature('Gare de Colmar', [7.3472, 48.0726], { osm_key: 'building', osm_value: 'train_station' })),
    ]
    expect(rankPlaces(places, GUEBWILLER)).toHaveLength(1)
  })

  it('ne montre qu’une fois une ville et le canton qui porte son nom', () => {
    // Ce que Photon répond à « Guebwiller » : la ville, puis le canton, dont le
    // point est le centre de la surface, à 1,9 km du bourg. Deux lignes
    // « Guebwiller » se suivaient, et rien ne disait laquelle choisir.
    const lieux = () => [
      fromPhoton(feature('Guebwiller', [7.2113271, 47.9094629], { osm_key: 'place', osm_value: 'town', type: 'city', state: 'Grand Est' })),
      fromPhoton(feature('Guebwiller', [7.1876573, 47.9155244], { osm_key: 'boundary', osm_value: 'political', type: 'other', state: 'Grand Est' })),
    ]
    // Depuis la forêt à l'ouest, le centre du canton est plus proche que la
    // ville : c'est quand même la ville, le point précis, qui reste.
    for (const near of [GUEBWILLER, { lat: 47.92, lon: 7.17 }, null]) {
      const ranked = rankPlaces(lieux(), near, 'Guebwiller')
      expect(ranked).toHaveLength(1)
      expect(ranked[0].kind).toBe('Ville')
      expect(ranked[0].lon).toBeCloseTo(7.2113, 4)
      expect(ranked[0]).not.toHaveProperty('area')
    }
  })

  it('garde deux lieux distincts du même nom', () => {
    // Deux points visés, pas une surface : un village et un lieu-dit homonyme à
    // 15 km sont deux endroits, et l'on doit pouvoir choisir.
    const places = [
      fromPhoton(feature('Buhl', [7.1867, 47.9286], { osm_key: 'place', osm_value: 'village' })),
      fromPhoton(feature('Buhl', [7.39, 47.92], { osm_key: 'place', osm_value: 'locality' })),
    ]
    expect(rankPlaces(places, GUEBWILLER, 'Buhl')).toHaveLength(2)
  })
})

describe('la recherche', () => {
  it('interroge Photon près de la position, avec le surnom traduit', async () => {
    const urls = []
    const fetchImpl = async (url) => {
      urls.push(new URL(url))
      return { ok: true, json: async () => ({ features: [feature("McDonald's", [7.223, 47.9017])] }) }
    }
    const results = await search('macdo guebwiller', { near: GUEBWILLER, fetchImpl })
    expect(urls[0].searchParams.get('q')).toBe("McDonald's guebwiller")
    expect(urls[0].searchParams.get('lat')).toBe(GUEBWILLER.lat.toFixed(2))
    expect(results[0].short).toBe("McDonald's")
    expect(results[0].distance_m).toBeGreaterThan(500)
    expect(results[0].distance_m).toBeLessThan(2000)
  })
})

/**
 * Le renfort de Mapbox : ce qu'OpenStreetMap ne connaît pas encore.
 *
 * Le One Fitness de Kingersheim a ouvert récemment et n'est pas dans
 * OpenStreetMap — celui de Colmar, plus loin, y est. Sans deuxième source, la
 * recherche répondait Colmar et rien d'autre.
 */
const mapboxFeature = (name, [lon, lat], props = {}) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [lon, lat] },
  properties: {
    name,
    feature_type: 'poi',
    poi_category: ['fitness_center'],
    place_formatted: '83 Rue de Guebwiller, 68260 Kingersheim, France',
    ...props,
  },
})

describe('les deux sources', () => {
  const serve = (photonFeatures, mapboxFeatures, { mapboxFails = false } = {}) => async (url) => {
    if (String(url).includes('photon')) return { ok: true, json: async () => ({ features: photonFeatures }) }
    if (mapboxFails) return { ok: false, status: 401, json: async () => ({}) }
    return { ok: true, json: async () => ({ features: mapboxFeatures }) }
  }

  it('fond les deux listes et met le plus proche devant', async () => {
    const fetchImpl = serve(
      [feature('One Fitness Club', [7.3686, 48.1003], { osm_key: 'leisure', osm_value: 'fitness_centre', city: 'Colmar' })],
      [mapboxFeature('One Fitness Club', [7.315, 47.7888])],
    )
    const results = await search('one fitness kingersheim', { near: GUEBWILLER, fetchImpl, token: 'test' })
    expect(results.map((p) => Math.round(p.distance_m / 1000))).toEqual([16, 24])
    expect(results[0].label).toBe('83 Rue de Guebwiller, 68260 Kingersheim')
    expect(results[0].kind).toBe('Salle de sport')
  })

  it('ne montre pas deux fois le même lieu connu des deux côtés', async () => {
    const fetchImpl = serve(
      [feature('One Fitness Club', [7.315, 47.7888], { osm_key: 'leisure', osm_value: 'fitness_centre' })],
      [mapboxFeature('One Fitness Club', [7.3151, 47.7889])],
    )
    expect(await search('one fitness', { near: GUEBWILLER, fetchImpl, token: 'test' })).toHaveLength(1)
  })

  it('un token refusé ne casse rien : Photon suffit', async () => {
    const fetchImpl = serve([feature("McDonald's", [7.223, 47.9017])], [], { mapboxFails: true })
    const results = await search('macdo', { near: GUEBWILLER, fetchImpl, token: 'périmé' })
    expect(results.map((p) => p.short)).toEqual(["McDonald's"])
  })

  it('lit la position et le genre d’un résultat Mapbox', () => {
    const place = fromMapbox(mapboxFeature('One Fitness Club', [7.315, 47.7888]))
    expect([place.lon, place.lat]).toEqual([7.315, 47.7888])
    expect(place.kind).toBe('Salle de sport')
  })
})

/**
 * La ressemblance : ce qui décide du classement.
 *
 * Deux sens, et c'est le second qui manquait. Ce qu'on a tapé doit se retrouver
 * dans le résultat — sinon « stade de france » répond le stade de l'Ill, à vingt
 * kilomètres. Mais le nom ne doit pas dire grand-chose de plus — sinon
 * « Ancienne Gare de Lyon-Saint-Clair » vaut « Gare de Lyon », et l'hôtel devant
 * le parc vaut le parc.
 */
describe('la ressemblance', () => {
  const lieu = (short, label = '') => ({ short, label })

  it('préfère le nom exact à celui qui en dit plus', () => {
    expect(similarity('gare de lyon', lieu('Gare de Lyon', 'Paris'))).toBeGreaterThan(
      similarity('gare de lyon', lieu('Ancienne Gare de Lyon-Saint-Clair', 'Caluire-et-Cuire')),
    )
    expect(similarity('colmar', lieu('Colmar'))).toBeGreaterThan(similarity('colmar', lieu('Colmar-Ribeauvillé')))
  })

  it('pardonne une faute, et d’autant plus que le mot est long', () => {
    expect(similarity('mulouse', lieu('Mulhouse'))).toBeGreaterThan(0.8)
    expect(similarity('guebwiler', lieu('Guebwiller'))).toBeGreaterThan(0.8)
  })

  it('reconnaît un mot commencé, sans le confondre avec un cousin', () => {
    // On tape au fil des touches : « guebwil » doit valoir Guebwiller.
    expect(similarity('guebwil', lieu('Guebwiller'))).toBeGreaterThan(0.7)
    // Mais « versaille » vaut mieux Versailles que Versailleux.
    expect(similarity('chateau de versaille', lieu('Château de Versailles'))).toBeGreaterThan(
      similarity('chateau de versaille', lieu('Château de Versailleux')),
    )
  })

  it('cherche aussi dans l’adresse, pas seulement dans le nom', () => {
    expect(similarity('rue de rivoli paris', lieu('Rue de Rivoli', '75004 Paris'))).toBeGreaterThan(0.9)
  })

  it('un autre numéro est une autre maison', () => {
    const typed = '3 rue lattre tassigny soultz'
    const trois = similarity(typed, lieu('3 Rue du Maréchal de Lattre de Tassigny', '68360 Soultz-Haut-Rhin'))
    const trenteSept = similarity(typed, lieu('37 Rue du Marechal de Lattre de Tassigny', '68360 Soultz-Haut-Rhin'))
    expect(trois - trenteSept).toBeGreaterThan(0.1)
  })
})

/**
 * La seconde chance : Photon cherche par préfixe, donc une faute au milieu d'un
 * mot est fatale — « rivolli » ne trouve rien, « rivol » trouve la rue de
 * Rivoli. Amputer le mot le plus long ramène la faute hors du préfixe.
 */
describe('le mot raccourci', () => {
  it('ampute le mot le plus long de deux lettres', () => {
    expect(shorten('rue de rivolli paris')).toBe('rue de rivol paris')
    expect(shorten('chateau de versaille')).toBe('chateau de versail')
    expect(shorten('stade de franse')).toBe('stade de fran')
  })

  it('laisse tranquilles les mots trop courts pour qu’on les ampute', () => {
    expect(shorten('nice')).toBeNull()
    expect(shorten('rue de la gare')).toBeNull()
    expect(shorten('')).toBeNull()
  })
})

describe('le classement par ressemblance', () => {
  const GUEBWILLER_LOIN = { lat: 47.9097, lon: 7.2106 }

  it('met le lieu connu devant son homonyme du coin', () => {
    // « stade de france » depuis l'Alsace : le stade de l'Ill est à vingt
    // kilomètres, le Stade de France à trois cent soixante-quinze. C'est le
    // second qu'on cherchait.
    const places = [
      fromPhoton(feature('Stade de l’Ill', [7.34, 47.748], { city: 'Mulhouse' })),
      fromPhoton(feature('Stade de France', [2.36, 48.924], { city: 'Saint-Denis' })),
    ]
    const ranked = rankPlaces(places, GUEBWILLER_LOIN, 'stade de france')
    expect(ranked[0].short).toBe('Stade de France')
  })

  it('garde, à noms égaux, la plus proche devant', () => {
    const places = [
      fromPhoton(feature('Burger King', [7.34, 47.748])), // Mulhouse, 20 km
      fromPhoton(feature('Burger King', [7.161, 47.795])), // Cernay, 13 km
    ]
    const ranked = rankPlaces(places, GUEBWILLER_LOIN, 'burger king')
    expect(ranked.map((p) => Math.round(p.distance_m / 1000))).toEqual([13, 20])
  })

  it('met la ville devant le commerce qui porte son nom', () => {
    const places = [
      fromPhoton(feature('Paris', [7.583, 48.029], { osm_key: 'shop', osm_value: 'hairdresser' })),
      fromPhoton(feature('Paris', [2.348, 48.853], { osm_key: 'place', osm_value: 'city', state: 'Île-de-France' })),
    ]
    expect(rankPlaces(places, GUEBWILLER_LOIN, 'paris')[0].kind).toBe('Ville')
  })
})

describe('le nom d’une ville, tapé en entier', () => {
  const ville = (nom, at) => fromPhoton(feature(nom, at, { osm_key: 'place', osm_value: 'town' }))
  const inconnu = (nom, at) => fromPhoton(feature(nom, at, { osm_key: 'office', osm_value: 'company' }))

  it('tait les lieux sans genre qui ne font que porter son nom', () => {
    // La liste du 3 décembre : sous la ville, « Guebwiller », « Nom Guebwiller »,
    // « Noël à Guebwiller », et un « Guebwiller » à 481 km.
    const ranked = rankPlaces(
      [
        inconnu('Guebwiller', [7.22, 47.902]),
        inconnu('Noël à Guebwiller', [7.208, 47.908]),
        inconnu('Guebwiller', [1.1, 49.38]),
        ville('Guebwiller', [7.2113, 47.9095]),
        fromPhoton(feature('Gare de Guebwiller', [7.215, 47.906], { osm_key: 'railway', osm_value: 'station' })),
      ],
      { lat: 47.9, lon: 7.22 },
      'guebwiller',
    )
    expect(ranked.map((p) => p.short)).toEqual(['Guebwiller', 'Gare de Guebwiller'])
    expect(ranked[0].kind).toBe('Ville')
  })

  it('garde la boutique du coin qui s’appelle comme une ville lointaine', () => {
    const ranked = rankPlaces([ville('Orange', [4.81, 44.14]), inconnu('Orange', [7.34, 47.748])], { lat: 47.9, lon: 7.22 }, 'orange')
    expect(ranked).toHaveLength(2)
  })
})

describe('quand rien ne répond', () => {
  it('laisse passer la panne, au lieu de la faire passer pour un lieu introuvable', async () => {
    // Le champ doit pouvoir dire « la recherche n'a pas répondu » plutôt que
    // « aucun lieu de ce nom » : on ne retape pas la même chose dans les deux
    // cas. Tout le reste de l'app marche sans réseau ; pas ceci.
    const fetchImpl = async () => {
      throw new TypeError('Failed to fetch')
    }
    await expect(search('colmar', { near: GUEBWILLER, fetchImpl })).rejects.toThrow()
  })

  it('rend une liste vide quand les serveurs répondent, mais ne connaissent rien', async () => {
    const fetchImpl = async () => ({ ok: true, json: async () => ({ features: [] }) })
    expect(await search('zzzzqxwv', { near: GUEBWILLER, fetchImpl })).toEqual([])
  })
})

/**
 * Un service gratuit qui traîne est plus fréquent qu'un service en panne, et un
 * service fâché plus fréquent encore : Photon ferme la porte quand on tape vite.
 */
describe('quand un fournisseur traîne ou se fâche', () => {
  const nominatimRépond = (url) =>
    String(url).includes('nominatim')
      ? {
          ok: true,
          json: async () => [
            { lat: '47.9097', lon: '7.2106', display_name: 'Guebwiller', name: 'Guebwiller', address: { city: 'Guebwiller' } },
          ],
        }
      : null

  it('ne laisse pas un fournisseur muet retenir le champ', async () => {
    const appels = []
    const fetchImpl = async (url, options = {}) => {
      appels.push(String(url).includes('photon') ? 'photon' : 'nominatim')
      const secours = nominatimRépond(url)
      if (secours) return secours
      // Photon ne répondra jamais : seul le délai peut en sortir.
      return new Promise((_, rejette) => {
        options.signal?.addEventListener('abort', () => rejette(new DOMException('coupé', 'AbortError')))
      })
    }
    const results = await search('guebwiller', { near: GUEBWILLER, fetchImpl, timeoutMs: 20 })
    expect(results[0].short).toBe('Guebwiller')
    expect(appels).toContain('nominatim')
  })

  it('laisse tranquille un fournisseur qui vient de refuser', async () => {
    const appels = []
    const fetchImpl = async (url) => {
      const quoi = String(url).includes('photon') ? 'photon' : 'nominatim'
      appels.push(quoi)
      if (quoi === 'photon') return { ok: false, status: 429, json: async () => ({}) }
      return nominatimRépond(url)
    }
    await search('guebwiller', { near: GUEBWILLER, fetchImpl })
    const première = appels.filter((a) => a === 'photon').length
    expect(première).toBeGreaterThan(0)

    // La frappe suivante ne retourne pas frapper à la porte fermée.
    appels.length = 0
    await search('colmar', { near: GUEBWILLER, fetchImpl })
    expect(appels.filter((a) => a === 'photon')).toHaveLength(0)
    expect(appels).toContain('nominatim')
  })

  it('retoque quand la bouderie est passée', async () => {
    const fetchImpl = async (url) =>
      String(url).includes('photon')
        ? { ok: false, status: 429, json: async () => ({}) }
        : nominatimRépond(url)
    await search('guebwiller', { near: GUEBWILLER, fetchImpl })
    resetProviders()

    const appels = []
    const ensuite = async (url) => {
      appels.push(String(url).includes('photon') ? 'photon' : 'nominatim')
      return String(url).includes('photon')
        ? { ok: true, json: async () => ({ features: [feature('Guebwiller', [7.2106, 47.9097], { osm_key: 'place', osm_value: 'town' })] }) }
        : nominatimRépond(url)
    }
    const results = await search('guebwiller', { near: GUEBWILLER, fetchImpl: ensuite })
    expect(appels).toContain('photon')
    expect(results[0].short).toBe('Guebwiller')
  })
})

describe('le second tour', () => {
  const answering = (byQuery) => {
    const asked = []
    const fetchImpl = async (url) => {
      const q = new URL(url).searchParams.get('q')
      // La Base Adresse part à chaque tour ; c'est Photon qu'on compte ici.
      if (!String(url).includes('photon')) return { ok: true, json: async () => ({ features: [] }) }
      asked.push(q)
      return { ok: true, json: async () => ({ features: byQuery[q] ?? [] }) }
    }
    return { asked, fetchImpl }
  }

  it('n’a pas lieu quand le premier tour répond juste', async () => {
    const { asked, fetchImpl } = answering({
      guebwiller: [feature('Guebwiller', [7.2106, 47.9097], { osm_key: 'place', osm_value: 'town' })],
    })
    const results = await search('guebwiller', { near: GUEBWILLER, fetchImpl })
    expect(results[0].short).toBe('Guebwiller')
    expect(asked).toEqual(['guebwiller'])
  })

  it('repart sans biais et avec le mot raccourci quand rien ne ressemble', async () => {
    const { asked, fetchImpl } = answering({
      'rue de rivolli paris': [feature('Rue de Paris', [7.25, 47.86], { city: 'Ungersheim' })],
      'rue de rivol paris': [feature('Rue de Rivoli', [2.34, 48.856], { city: 'Paris', postcode: '75004' })],
    })
    const results = await search('rue de rivolli paris', { near: GUEBWILLER, fetchImpl })
    // Plus le dernier mot seul, au cas où ce serait une commune commencée.
    expect(asked).toEqual(['rue de rivolli paris', 'rue de rivolli paris', 'rue de rivol paris', 'paris'])
    expect(results[0].short).toBe('Rue de Rivoli')
  })

  it('repart aussi quand le seul nom exact est à l’autre bout du monde', async () => {
    // « tour eifel » : une école de Bingerville porte exactement la faute, à
    // quatre mille huit cents kilomètres. On cherche un départ de course.
    const { asked, fetchImpl } = answering({
      'tour eifel': [feature('Groupe scolaire la tour eifel', [-3.88, 5.35], { city: 'Bingerville', country: "Côte d’Ivoire" })],
      'tour eif': [feature('Tour Eiffel', [7.21, 47.92], { city: 'Buhl' })],
    })
    const results = await search('tour eifel', { near: GUEBWILLER, fetchImpl })
    expect(asked).toHaveLength(4)
    expect(results[0].short).toBe('Tour Eiffel')
  })
})

describe('le nom d’un point posé à la main', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('rend la rue de l’adresse du bâtiment, pas seulement un nom', async () => {
    // Le départ posé sur une maison d'angle : c'est l'adresse qui dit sur
    // quelle rue donne la porte, et la boucle y sortira.
    const urls = []
    vi.stubGlobal('fetch', async (url) => {
      urls.push(String(url))
      return {
        ok: true,
        json: async () => ({
          name: '',
          address: { house_number: '12', road: 'Rue des Tonneliers', town: 'Guebwiller' },
          display_name: '12, Rue des Tonneliers, Guebwiller',
        }),
      }
    })
    expect(await reverse(47.9097, 7.2106)).toEqual({ label: 'Rue des Tonneliers, Guebwiller', street: 'Rue des Tonneliers' })
    expect(urls[0]).toMatch(/zoom=18/)
  })

  it('ne rend rien quand le service ne répond pas', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 503, json: async () => ({}) }))
    expect(await reverse(47.9097, 7.2106)).toBeNull()
  })
})

/**
 * Les adresses françaises : la Base Adresse Nationale connaît les numéros
 * qu'OpenStreetMap n'a pas, et une adresse que personne ne connaît rend au
 * moins sa commune, signalée comme approchée.
 */
const banFeature = (name, [lon, lat], props = {}) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [lon, lat] },
  properties: { name, type: 'housenumber', score: 0.9, postcode: '68500', city: 'Guebwiller', street: 'Rue de la République', ...props },
})

describe('la Base Adresse Nationale', () => {
  it('lit une adresse, une rue et une commune', () => {
    const adresse = fromBan(banFeature('12 Rue de la République', [7.2148, 47.9065]))
    expect(adresse).toMatchObject({ short: '12 Rue de la République', label: '68500 Guebwiller', kind: 'Adresse', street: 'Rue de la République' })
    const commune = fromBan(
      banFeature('Pulversheim', [7.3, 47.837], { type: 'municipality', postcode: '68840', context: '68, Haut-Rhin, Grand Est', street: undefined }),
    )
    expect(commune).toMatchObject({ label: '68840, Haut-Rhin, Grand Est', kind: 'Ville' })
  })

  it('écarte ce qu’elle devine trop large', () => {
    expect(fromBan(banFeature('Les Acacias', [7.3, 47.83], { type: 'street', score: 0.5 }))).toBeNull()
    // Un résultat d'une autre source, passé par erreur : rien.
    expect(fromBan(feature("McDonald's", [7.223, 47.9017]))).toBeNull()
  })

  it('garde le numéro tapé, même au score modeste, si la rue colle', () => {
    const soultz = { postcode: '68360', city: 'Soultz-Haut-Rhin', score: 0.5 }
    const typed = '3 rue lattre tassigny soultz'
    expect(fromBan(banFeature('3 Rue du Maréchal de Lattre de Tassigny', [7.2295, 47.8853], soultz), typed)).not.toBeNull()
    // Un autre numéro, ou une autre rue au même numéro : rien.
    expect(fromBan(banFeature('5 Rue du Maréchal de Lattre de Tassigny', [7.2295, 47.8853], soultz), typed)).toBeNull()
    expect(
      fromBan(banFeature('1 Rue des Mineurs', [7.305, 47.837], { score: 0.52 }), '1 Qua des Entrepreneurs, 68840 Pulversheim'),
    ).toBeNull()
  })

  it('trouve le numéro que Photon ne connaît pas', async () => {
    const fetchImpl = async (url) => ({
      ok: true,
      json: async () => ({
        features: String(url).includes('geopf') ? [banFeature('12 Rue de la République', [7.2148, 47.9065])] : [],
      }),
    })
    const results = await search('12 rue de la republique guebwiller', { near: GUEBWILLER, fetchImpl })
    expect(results[0].short).toBe('12 Rue de la République')
    expect(results[0].approx).toBeUndefined()
  })

  it('ne garde pas les échos lointains d’une même adresse', () => {
    const places = [
      fromBan(banFeature('12 Rue de la République', [7.2148, 47.9065])),
      fromBan(banFeature('12 Rue de la République', [1.444, 43.6], { city: 'Toulouse', postcode: '31300' })),
    ]
    expect(rankPlaces(places, GUEBWILLER, '12 rue de la rep')).toHaveLength(1)
  })
})

describe('une adresse introuvable', () => {
  it('sait où est sa commune', () => {
    expect(locality('1 Qua des Entrepreneurs, 68840 Pulversheim')).toBe('68840 Pulversheim')
    expect(locality('3 rue inconnue 68840 Pulversheim')).toBe('68840 Pulversheim')
    expect(locality('68840 Pulversheim')).toBeNull()
    expect(locality('burger king')).toBeNull()
  })

  it('rend la commune, ville d’abord, marquée comme approchée', async () => {
    const asked = []
    const fetchImpl = async (url) => {
      const q = new URL(url).searchParams.get('q')
      asked.push(q)
      const found =
        q === '68840 Pulversheim' && String(url).includes('photon')
          ? [
              feature('Rue des Mineurs', [7.305, 47.837], { osm_key: 'highway', osm_value: 'residential', city: 'Pulversheim', postcode: '68840' }),
              feature('Pulversheim', [7.3, 47.837], { osm_key: 'place', osm_value: 'village' }),
            ]
          : []
      return { ok: true, json: async () => ({ features: found }) }
    }
    const results = await search('1 Qua des Entrepreneurs, 68840 Pulversheim', { near: GUEBWILLER, fetchImpl })
    expect(results[0].short).toBe('Pulversheim')
    expect(results.every((p) => p.approx)).toBe(true)
  })
})

describe('les corrections du 5 décembre', () => {
  it('met le sommet devant le territoire qui porte son nom', () => {
    const places = [
      fromPhoton(feature('Pays Rhin-Vignoble-Grand Ballon', [7.25, 47.95], { osm_key: 'boundary', osm_value: 'administrative' })),
      fromPhoton(feature('Grand Ballon', [7.098, 47.901], { osm_key: 'natural', osm_value: 'peak' })),
    ]
    expect(rankPlaces(places, GUEBWILLER, 'grand ballon')[0].kind).toBe('Sommet')
  })

  it('ne montre qu’une fois la gare connue sous deux noms', () => {
    const gare = (nom) =>
      fromPhoton(feature(nom, [7.347, 48.073], { osm_key: 'railway', osm_value: 'station', street: 'Place de la Gare', city: 'Colmar' }))
    expect(rankPlaces([gare('Gare de Colmar'), gare('Colmar')], GUEBWILLER, 'gare de colmar')).toHaveLength(1)
  })

  it('garde l’adresse lointaine quand on a tapé sa ville', () => {
    const places = [
      fromBan(banFeature('12 Rue de la République', [7.2148, 47.9065])),
      fromBan(banFeature('12 Rue de la République', [1.444, 43.6], { city: 'Toulouse', postcode: '31300' })),
    ]
    const ranked = rankPlaces(places, GUEBWILLER, '12 rue de la republique toulouse')
    expect(ranked[0].label).toBe('31300 Toulouse')
  })

  it('dit la panne quand Photon se tait, même si la Base Adresse ne trouve rien', async () => {
    const fetchImpl = async (url) =>
      String(url).includes('geopf') ? { ok: true, json: async () => ({ features: [] }) } : { ok: false, status: 503, json: async () => ({}) }
    await expect(search('one fitness', { near: GUEBWILLER, fetchImpl, timeoutMs: 200 })).rejects.toThrow()
  })
})

describe('deux lieux distincts à la même adresse', () => {
  it('garde deux restaurants de la même rue', () => {
    const resto = (nom, lon) =>
      fromPhoton(feature(nom, [lon, 48.0794], { osm_key: 'amenity', osm_value: 'restaurant', street: 'Grand Rue', city: 'Colmar' }))
    expect(rankPlaces([resto('Le Cerf', 7.358), resto('Chez Hansi', 7.3585)], GUEBWILLER, 'restaurant colmar')).toHaveLength(2)
  })
})

describe('les lieux d’un genre autour de soi', () => {
  // « parc » tapé seul veut dire « un parc près d'ici », comme dans Plans :
  // la recherche par nom rendait le parc dont le nom collait le mieux au mot.
  it('reconnaît un genre tapé seul, en français comme en anglais', () => {
    expect(categoryOf('Parcs').key).toBe('parks')
    expect(categoryOf('  point   de VUE ').key).toBe('views')
    expect(categoryOf('Drinking water').key).toBe('water')
    expect(categoryOf('parc de la tête d’or')).toBeNull()
  })

  it('rend les plus proches d’abord, sans passer par la recherche par nom', async () => {
    const asked = []
    const fetchImpl = async (url) => {
      asked.push(String(url))
      return {
        ok: true,
        json: async () => ({
          features: [
            feature('Parc lointain', [7.3, 47.95], { osm_key: 'leisure', osm_value: 'park' }),
            feature('Parc de la Neuenbourg', [7.2144, 47.9044], { osm_key: 'leisure', osm_value: 'park' }),
          ],
        }),
      }
    }
    const found = await search('parcs', { near: GUEBWILLER, fetchImpl })
    expect(found.map((p) => p.short)).toEqual(['Parc de la Neuenbourg', 'Parc lointain'])
    expect(found[0].kind).toBe('Parc')
    expect(asked).toHaveLength(1)
    expect(asked[0]).toContain('/reverse?')
    expect(asked[0]).toContain('osm_tag=leisure%3Apark')
  })

  it('cherche le mot comme un nom quand rien n’est autour', async () => {
    const fetchImpl = async (url) =>
      String(url).includes('/reverse')
        ? { ok: true, json: async () => ({ features: [] }) }
        : String(url).includes('photon')
          ? { ok: true, json: async () => ({ features: [feature('Gare', [7.2, 47.9], { osm_key: 'railway', osm_value: 'station' })] }) }
          : { ok: true, json: async () => ({ features: [] }) }
    const found = await search('gare', { near: GUEBWILLER, fetchImpl })
    expect(found[0].short).toBe('Gare')
  })
})

describe('la position, chez les autres', () => {
  it('ne part qu’arrondie au kilomètre', async () => {
    const asked = []
    const fetchImpl = async (url) => {
      asked.push(decodeURIComponent(String(url)))
      return { ok: true, json: async () => ({ features: [], results: [] }) }
    }
    const ici = { lat: 47.123456, lon: 7.654321 }
    await search('parcs', { near: ici, fetchImpl, token: 'essai' })
    await search('12 rue de la gare', { near: ici, fetchImpl, token: 'essai' })
    expect(asked.some((u) => u.includes('47.12') && u.includes('7.65'))).toBe(true)
    for (const url of asked) {
      expect(url).not.toContain('47.123')
      expect(url).not.toContain('7.654')
    }
  })
})

describe('un mot commencé en dernier', () => {
  it('complète la commune : « ecole gueb » trouve les écoles de Guebwiller', async () => {
    const ecole = (nom, city, at) => feature(nom, at, { osm_key: 'amenity', osm_value: 'school', city })
    const rue = (city, at) => feature('Rue de l’École', at, { osm_key: 'highway', osm_value: 'residential', city })
    const fetchImpl = async (url) => {
      const q = new URL(String(url)).searchParams.get('q')
      if (!String(url).includes('photon')) return { ok: true, json: async () => ({ features: [] }) }
      const features =
        q === 'gueb'
          ? [feature('Guebwiller', [7.21, 47.91], { osm_key: 'place', osm_value: 'town' })]
          : q === 'ecole Guebwiller'
            ? [ecole('École Rebzunft', 'Guebwiller', [7.215, 47.908])]
            : [rue('Buhl', [7.18, 47.93]), rue('Jungholtz', [7.19, 47.88])]
      return { ok: true, json: async () => ({ features }) }
    }
    const found = await search('ecole gueb', { near: GUEBWILLER, fetchImpl })
    expect(found[0].short).toBe('École Rebzunft')
  })
})

describe('le registre des entreprises', () => {
  // « 1 Qua des Entrepreneurs, 68840 Pulversheim » : une zone d'activité que ni
  // OpenStreetMap ni la Base Adresse ne connaissent, mais où des sociétés ont
  // leur siège. Le registre la géocode, à quelques centaines de mètres près.
  const site = (adresse, latitude, longitude) => ({
    adresse,
    code_postal: '68840',
    libelle_commune: 'PULVERSHEIM',
    latitude: String(latitude),
    longitude: String(longitude),
  })
  const QUARTIER = 'QUARTIER DES ENTREPRENEURS RTE DE GUEBWILLER AIRE DE LA THUR 68840 PULVERSHEIM'
  const companies = [
    { siege: site('8 RUE DU VIEIL ARMAND 68840 PULVERSHEIM', 47.836, 7.2978), matching_etablissements: [site(QUARTIER, 47.8428, 7.2839)] },
    { siege: site(QUARTIER, 47.8389, 7.2938), matching_etablissements: [] },
    { siege: site(QUARTIER, 47.8443, 7.2812), matching_etablissements: [] },
    // Une saisie fautive du registre, qui colle à la faute tapée.
    { siege: site('AIRE DE LA THUR QUA DES ENTREPRENEURS 68840 PULVERSHEIM', 47.8427, 7.2824), matching_etablissements: [] },
  ]

  it('rend la zone sous son nom le plus courant, au point de l’adresse qui colle le mieux', () => {
    const [place] = fromSirene(companies, '1 Qua des Entrepreneurs, 68840 Pulversheim')
    expect(place.short).toBe('Quartier des Entrepreneurs Route de Guebwiller Aire de la Thur')
    expect(place.label).toBe('68840 Pulversheim')
    expect(place.rough).toBe(true)
    // Le point de l'adresse tapée — celui que Google montre (R7VM+53) —, pas la
    // moyenne des sociétés voisines, à 50 m de là.
    expect(place.lat).toBeCloseTo(47.8427, 4)
    expect(place.lon).toBeCloseTo(7.2824, 4)
  })

  it('sans adresse qui se détache, prend le centre du groupe le plus fourni', () => {
    const [place] = fromSirene(companies, 'Quartier des Entrepreneurs Route de Guebwiller Aire de la Thur Pulversheim')
    // Au nord de la zone, là où sont les sociétés, pas sur celle géocodée un
    // kilomètre plus loin.
    expect(place.lat).toBeGreaterThan(47.842)
    expect(place.lon).toBeLessThan(7.285)
  })

  it('ne rend rien quand aucune adresse ne ressemble', () => {
    expect(fromSirene(companies, 'rue de rivoli paris')).toEqual([])
  })

  it('remet en clair les adresses du registre', () => {
    expect(titleCase("60 RUE D'HAUTEVILLE")).toBe("60 Rue d'Hauteville")
    expect(titleCase('ZA DU PARC, RTE DE SOULTZ')).toBe('ZA du Parc Route de Soultz')
  })

  it('le consulte au second tour, avec les mots qui portent le sens et le code postal', async () => {
    const asked = []
    const fetchImpl = async (url) => {
      asked.push(String(url))
      if (String(url).includes('recherche-entreprises')) return { ok: true, json: async () => ({ results: companies }) }
      return { ok: true, json: async () => ({ features: [] }) }
    }
    const found = await search('1 Qua des Entrepreneurs, 68840 Pulversheim', { near: GUEBWILLER, fetchImpl })
    expect(found[0].short).toMatch(/^Quartier des Entrepreneurs/)
    expect(found[0].approx).toBeUndefined()
    const call = new URL(asked.find((u) => u.includes('recherche-entreprises')))
    expect(call.searchParams.get('q')).toBe('entrepreneurs pulversheim')
    expect(call.searchParams.get('code_postal')).toBe('68840')
  })
})

describe('les plus codes de Google', () => {
  // « R7VM+8H Pulversheim », copié sous la fiche d'un lieu dans Google Maps :
  // un carré de 14 m, quand l'adresse de la zone n'existe dans aucune base ouverte.
  const LT2S = { lat: 47.84331, lon: 7.28394 }

  it('décode un code complet', () => {
    const at = decodePlusCode('8FV9R7VM+8H')
    expect(at.lat).toBeCloseTo(LT2S.lat, 4)
    expect(at.lon).toBeCloseTo(LT2S.lon, 4)
  })

  it('complète un code court depuis un point voisin, même de l’autre côté d’une maille', () => {
    for (const ref of [{ lat: 47.837, lon: 7.3 }, { lat: 47.9097, lon: 7.2106 }, { lat: 47.6, lon: 7.5 }]) {
      const at = recoverPlusCode('R7VM+8H', ref)
      expect(at.lat).toBeCloseTo(LT2S.lat, 4)
      expect(at.lon).toBeCloseTo(LT2S.lon, 4)
    }
  })

  it('pose le départ sur le code sans interroger la recherche par nom', async () => {
    const asked = []
    const fetchImpl = async (url) => {
      asked.push(String(url))
      return { ok: true, json: async () => ({ features: [] }) }
    }
    const [place] = await search('r7vm+8h', { near: GUEBWILLER, fetchImpl })
    expect(place.short).toBe('R7VM+8H')
    expect(place.lat).toBeCloseTo(LT2S.lat, 4)
    expect(asked).toEqual([])
  })
})

describe('la recherche d’Apple Plans, dans l’app', () => {
  // Ce que rend `PlacesPlugin.swift` pour l'adresse que les bases ouvertes ignorent.
  const LT2S = {
    name: '1 Quai des Entrepreneurs', street: 'Quai des Entrepreneurs', number: '1', postalCode: '68840',
    city: 'Pulversheim', country: 'FR', category: '', address: true, lat: 47.84331, lon: 7.28394,
  }

  it('lit une adresse et un lieu de Plans', () => {
    expect(fromApple(LT2S)).toMatchObject({ short: '1 Quai des Entrepreneurs', label: '68840 Pulversheim', kind: 'Adresse' })
    const cafe = fromApple({ ...LT2S, name: 'Le Café', category: 'MKPOICategoryCafe', address: false })
    expect(cafe).toMatchObject({ short: 'Le Café', label: '1 Quai des Entrepreneurs, 68840 Pulversheim', kind: 'Café' })
    expect(fromApple({ name: 'Sans position' })).toBeNull()
  })

  it('met l’adresse de Plans devant, au bâtiment près', async () => {
    const fetchImpl = async () => ({ ok: true, json: async () => ({ features: [], results: [] }) })
    const asked = []
    const apple = async (query, near, limit) => {
      asked.push([query, near, limit])
      return [LT2S]
    }
    const [first] = await search('1 Qua des Entrepreneurs, 68840 Pulversheim', { near: GUEBWILLER, fetchImpl, apple })
    expect(first.short).toBe('1 Quai des Entrepreneurs')
    expect([first.lat, first.lon]).toEqual([LT2S.lat, LT2S.lon])
    expect(asked[0][0]).toBe('1 Qua des Entrepreneurs, 68840 Pulversheim')
  })

  it('un module absent ou en panne ne casse rien', async () => {
    const fetchImpl = async () => ({ ok: true, json: async () => ({ features: [feature("McDonald's", [7.223, 47.9017])] }) })
    for (const apple of [async () => null, async () => { throw new Error('non') }]) {
      resetProviders()
      const results = await search('macdo', { near: GUEBWILLER, fetchImpl, apple })
      expect(results[0].short).toBe("McDonald's")
    }
  })
})
