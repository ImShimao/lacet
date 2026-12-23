/**
 * La demande écrite : « 15 km vallonné sur chemins » remplit les réglages, et
 * un nom de lieu reste un nom de lieu. Une phrase lue de travers est pire
 * qu'une phrase non lue : chaque phrase d'essai doit donner exactement ce qui
 * est attendu, rien de plus, et ce qui n'est pas compris se dit.
 */
import { describe, expect, it } from 'vitest'
import phrases from './__fixtures__/phrases.json'
import { DEFAULTS } from './FiltersSheet.jsx'
import { heardOf, patchOf, readPhrase, without } from './phrase'

const sorted = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Array.isArray(v) ? [...v].sort() : v]))
const patch = (text, params = {}) => patchOf(readPhrase(text), { ...DEFAULTS, ...params })

describe('readPhrase', () => {
  it.each(phrases.map(({ t, ...want }) => [t, want]))('« %s »', (text, want) => {
    expect(sorted(readPhrase(text))).toEqual(sorted(want))
  })
})

describe('de la phrase aux réglages', () => {
  it('ne touche qu’à ce qui est dit', () => {
    expect(patch('15 km vallonné sur chemins')).toEqual({ mode: 'distance', distance_km: 15, precise: false, range_km: null, elevation: 'rolling', climb_m: null, climb_most: false, surface: 'trail' })
    expect(patch('1 h tranquille')).toEqual({ mode: 'duration', duration_min: 60, safety: 'safe', carfree: true })
  })

  it('un semi se demande au mètre près, un écart garde ses deux bouts', () => {
    expect(patch('semi-marathon plat')).toMatchObject({ distance_km: 21.0975, precise: true })
    expect(patch('entre 10 et 12 km')).toMatchObject({ distance_km: 11, range_km: [10, 12], precise: false })
    expect(patch('10 km maximum')).toMatchObject({ distance_km: 9, range_km: [8, 10] })
    expect(patch('au moins 10 km')).toMatchObject({ distance_km: 11, range_km: [10, 12] })
  })

  it('la montée est visée, ou limitée', () => {
    expect(patch('20 km avec 300 m de D+')).toMatchObject({ climb_m: 300, climb_most: false })
    expect(patch('15 km, max 40 de D+')).toMatchObject({ climb_m: 40, climb_most: true })
  })

  it('allure, vitesse, tours, forme, direction, nuit et refus trouvent leur réglage', () => {
    expect(patch('allure 5 min/km')).toMatchObject({ pace_sec_per_km: 300, speedUnit: 'pace', pace_auto: false })
    expect(patch('2 tours de 5 km')).toMatchObject({ distance_km: 10, form: 'laps', laps: 2 })
    expect(patch('10 km en huit')).toMatchObject({ form: 'eight' })
    expect(patch('12 km vers le nord')).toMatchObject({ direction: 'N' })
    expect(patch('5 km ce soir bien éclairé', { avoid: ['steps'] })).toMatchObject({ time_of_day: 'night', avoid: ['steps', 'unlit'] })
  })

  it('« sûr » ne desserre pas un réglage plus strict', () => {
    expect(patch('10 km tranquille', { safety: 'strict' })).toMatchObject({ safety: 'strict' })
    expect(patch('10 km noté A')).toMatchObject({ safety: 'strict' })
  })

  it('les bornes de l’app tiennent', () => {
    expect(patch('300 km')).toMatchObject({ distance_km: 60 })
    expect(patch('300 km à vélo')).toMatchObject({ sport: 'bike', distance_km: 250 })
    // Au-delà, le moteur refusait la recherche, avec un message pour développeurs.
    expect(patch('40 km à vélo à 90 km/h')).toMatchObject({ speed_kmh: 60 })
    expect(patch('10 km avec 9000 m de D+')).toMatchObject({ climb_m: 5000 })
    // À pied, quatre kilomètres à l'heure se marchent.
    expect(patch('5 km à 4 km/h')).toMatchObject({ speed_kmh: 4 })
  })

  // « 10 km en 50 minutes » : le temps se perdait sans un mot.
  it('une longueur et un temps donnent l’allure, ou la vitesse à vélo', () => {
    expect(patch('10 km en 50 minutes')).toMatchObject({ mode: 'distance', distance_km: 10, pace_sec_per_km: 300, speedUnit: 'pace', pace_auto: false })
    expect(patch('60 km en 2 h', { sport: 'bike' })).toMatchObject({ mode: 'distance', distance_km: 60, speed_kmh: 30, speedUnit: 'speed' })
    // Une allure écrite l'emporte, et cinq minutes pour dix kilomètres n'en sont pas une.
    expect(patch('10 km en 50 minutes à 5:30/km')).toMatchObject({ pace_sec_per_km: 330 })
    expect(patch('10 km en 5 minutes')).not.toHaveProperty('pace_sec_per_km')
  })
})

describe('ce que l’app a compris, en vignettes', () => {
  it('une vignette par idée, et ce qui est perdu se voit', () => {
    const heard = heardOf(readPhrase('15 km avec une boulangerie'))
    expect(heard.map((h) => h.kind)).toEqual(['length', 'lost'])
    expect(heard[1].label).toBe('boulangerie')
  })

  it('le temps donné avec une longueur a sa vignette, et sa croix', () => {
    const read = readPhrase('10 km en 50 minutes')
    const heard = heardOf(read)
    expect(heard.map((h) => [h.kind, h.value])).toEqual([['length', '10'], ['pace', '5:00']])
    expect(without(read, heard[1])).toEqual({ km: 10 })
    expect(without(read, heard[0])).toEqual({ min: 50 })
    expect(heardOf(readPhrase('60 km en 2 h'), 'bike').map((h) => h.value)).toEqual(['60', 30])
  })

  it.each(['10 km en 5 minutes', 'entre 10 et 12 km en 1 h', '10 km en 50 minutes à 5:30/km'])('« %s » : un temps qui ne sert pas est dit perdu', (text) => {
    expect(heardOf(readPhrase(text)).at(-1)).toMatchObject({ kind: 'lost', keys: ['min'] })
  })

  it('un rayon de recherche et un aller-retour sans arrivée sont dits perdus', () => {
    expect(heardOf(readPhrase('15 km, max 40 de D+, dans un périmètre de 20 km')).at(-1)).toMatchObject({ kind: 'lost' })
    expect(heardOf(readPhrase('aller-retour de 10 km')).at(-1)).toMatchObject({ kind: 'lost' })
  })

  it('la croix enlève l’idée entière', () => {
    const read = readPhrase('entre 10 et 12 km plat')
    const [length] = heardOf(read)
    expect(without(read, length)).toEqual({ relief: 'flat' })
  })

  it('une croix sur un mot perdu n’enlève que lui', () => {
    const read = readPhrase("une belle sortie de 10 km au bord de l'eau")
    const lost = heardOf(read).filter((h) => h.kind === 'lost')
    expect(without(read, lost[0]).pasCompris).toHaveLength(1)
  })
})
