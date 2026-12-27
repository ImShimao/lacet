import { describe, expect, it } from 'vitest'
import { DEMO_START, inLaunchZone } from './zone'

/**
 * La zone de lancement : les villes des pays couverts y sont, celles d'à côté
 * n'y sont pas. Un contour trop serré refuserait un départ légitime ; trop
 * large, il promettrait une note calée sur les règles d'un autre pays.
 */
describe('la zone de lancement', () => {
  it.each([
    ['Paris', 48.857, 2.352],
    ['Guebwiller', 47.909, 7.21],
    ['Brest', 48.39, -4.486],
    ['Ajaccio', 41.919, 8.738],
    ['Bruxelles', 50.847, 4.357],
    ['Luxembourg', 49.611, 6.13],
    ['Amsterdam', 52.37, 4.895],
    ['Zurich', 47.377, 8.54],
    ['Berlin', 52.52, 13.405],
    ['Munich', 48.137, 11.575],
    ['Dresde', 51.05, 13.738],
    ['Flensburg', 54.79, 9.43],
    ['Vienne', 48.208, 16.373],
    ['Innsbruck', 47.269, 11.404],
    ['Rome', 41.902, 12.496],
    ['Trieste', 45.649, 13.777],
    ['Bari', 41.117, 16.871],
    ['Lecce', 40.352, 18.17],
    ['Palerme', 38.116, 13.361],
    ['Cagliari', 39.223, 9.121],
    ['Madrid', 40.417, -3.704],
    ['Séville', 37.389, -5.984],
    ['Palma', 39.57, 2.65],
    ['Las Palmas', 28.124, -15.436],
    ['Lisbonne', 38.722, -9.139],
    ['Porto', 41.157, -8.629],
    ['Funchal', 32.65, -16.908],
    ['Ponta Delgada', 37.742, -25.676],
    ['Monaco', 43.738, 7.425],
    ['Andorre', 42.507, 1.522],
    ['Pointe-à-Pitre', 16.241, -61.533],
    ['Grand-Bourg de Marie-Galante', 15.883, -61.315],
    ['Fort-de-France', 14.603, -61.068],
    ['Cayenne', 4.937, -52.326],
    ['Saint-Laurent-du-Maroni', 5.503, -54.029],
    ['Saint-Georges de l’Oyapock', 3.891, -51.805],
    ['Maripasoula', 3.644, -54.033],
    ['Saint-Denis de La Réunion', -20.88, 55.448],
    ['Saint-Pierre de La Réunion', -21.34, 55.478],
    ['Mamoudzou', -12.78, 45.228],
  ])('%s y est', (_, lat, lon) => {
    expect(inLaunchZone(lat, lon)).toBe(true)
  })

  it.each([
    ['Cupertino', 37.323, -122.032],
    ['New York', 40.713, -74.006],
    ['Londres', 51.507, -0.128],
    ['Copenhague', 55.676, 12.568],
    ['Varsovie', 52.23, 21.012],
    ['Prague', 50.075, 14.438],
    ['Ljubljana', 46.056, 14.506],
    ['Zagreb', 45.815, 15.982],
    ['Split', 43.508, 16.44],
    ['Budapest', 47.498, 19.04],
    ['La Valette', 35.899, 14.514],
    ['Tunis', 36.806, 10.181],
    ['Tanger', 35.759, -5.834],
    ['Alger', 36.754, 3.059],
    ['Paramaribo', 5.852, -55.203],
    ['Roseau, à la Dominique', 15.301, -61.388],
    ['Castries, à Sainte-Lucie', 14.01, -60.99],
    ['Port-Louis, à Maurice', -20.162, 57.503],
    ['Moroni, aux Comores', -11.702, 43.255],
  ])('%s n’y est pas', (_, lat, lon) => {
    expect(inLaunchZone(lat, lon)).toBe(false)
  })

  it('refuse un point mal formé', () => {
    expect(inLaunchZone(NaN, 2)).toBe(false)
    expect(inLaunchZone(undefined, undefined)).toBe(false)
  })

  it('propose un départ de démonstration dans la zone', () => {
    expect(inLaunchZone(DEMO_START.lat, DEMO_START.lon)).toBe(true)
  })
})
