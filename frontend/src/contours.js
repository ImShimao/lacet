/**
 * Le relief de « Nature » : son ombrage, et les courbes de niveau, que le téléphone trace
 * lui-même d'après les altitudes de Mapterhorn. Aucun service libre n'en donne pour les
 * treize pays ; celles-ci sont les mêmes partout, et tombent sur celles de l'IGN au Grand
 * Ballon comme au Brévent (comparées le 26 décembre 2026). Tracées sur le relief à trente
 * mètres des autres fonds (`DEM`), elles s'en écartaient à l'œil nu.
 */

// Les adresses de maplibre-contour, telles que ses protocoles les lisent.
export const SHADE_TILES = 'dem-shared://{z}/{x}/{y}'
// Par zoom, en mètres : une courbe tous les…, et une plus épaisse, avec son altitude, tous les….
export const CONTOUR_TILES = 'dem-contour://{z}/{x}/{y}?thresholds=11*100*500~12*40*200~13*20*100'

let dem = null

/** Chargé au premier regard sur « Nature », pas avant : il ouvre un worker, où se font les calculs. */
export const terrain = () =>
  (dem ??= import('maplibre-contour').then(
    ({ default: { DemSource } }) =>
      new DemSource({
        url: 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp',
        maxzoom: 13,
        // Aux Açores, le relief s'arrête au zoom 12 : les courbes se tracent alors sur celui-là.
        minzoom: 8,
        sparse: true,
      }),
  ))
