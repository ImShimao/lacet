/**
 * Trois fonds dessinés par Lacet sur les mêmes tuiles : « Fjord », « Rues » et
 * « Nature ».
 *
 * Ils partent tous du style « Liberty » d'OpenFreeMap, qu'on repeint une fois
 * téléchargé. Tel quel, il cernait les rues d'orange, hachurait les bâtiments et
 * posait un arrêt de bus à chaque coin : le tracé s'y perdait (capture du
 * 12 décembre 2026, l'île Saint-Louis). Une carte pour courir montre les rues,
 * les chemins, le vert et l'eau ; le reste se tait.
 *
 * Des tuiles vectorielles gratuites plutôt que des images Mapbox : les mêmes
 * pour les trois, gardables hors ligne, et nettes à tous les zooms.
 */

const PALETTES = {
  fiord: {
    land: '#3d545b',
    industry: '#4a5663',
    school: '#4d5a5c',
    wood: '#3f6457',
    grass: '#436a5b',
    water: '#6f8f9c',
    sand: '#55635f',
    building: '#465d64',
    road: '#2b303b',
    major: '#262a35',
    casing: '#2b303b',
    path: '#34434b',
    rail: '#566a71',
    text: '#eef3f4',
    halo: '#2c3d43',
    waterText: '#c4dbe4',
  },
  streets: {
    land: '#e4ebde',
    industry: '#e5e6ee',
    school: '#f3e0c6',
    wood: '#b0e2a6',
    grass: '#bfe8b5',
    water: '#8ecdfa',
    sand: '#f3ecd0',
    building: '#d9e0d3',
    road: '#bcc3dc',
    major: '#a9b2d2',
    casing: '#b3bbd7',
    path: '#ffffff',
    pathEdge: '#c5d3bd',
    rail: '#c3c8cf',
    text: '#26303a',
    halo: '#f4f8f1',
    waterText: '#2178ae',
  },
  nature: {
    land: '#d9dcca',
    industry: '#cdd2df',
    school: '#e5cfae',
    wood: '#94cf7e',
    grass: '#b5df96',
    water: '#73bbf2',
    sand: '#efe3b8',
    building: '#cccfbe',
    road: '#ffffff',
    major: '#ffffff',
    casing: '#b9bcae',
    path: '#fffaf0',
    pathEdge: '#df9a3c',
    rail: '#a9aca3',
    text: '#23281f',
    halo: '#f3f5ea',
    waterText: '#1d6ba3',
  },
}

// Ce qui n'aide pas à courir : les commerces et arrêts de bus, les murs en
// relief, les hachures des places. `park` : les parcs naturels régionaux, qui
// verdissaient toute une ville (Guebwiller) ; les jardins publics sont dans
// `landcover_grass`. Il reste les grands lieux (`poi_r1`).
const DROPPED = new Set(['park', 'poi_r20', 'poi_r7', 'poi_transit', 'building-3d', 'road_area_pattern', 'park_outline', 'natural_earth', 'landcover_wetland'])

const FILLS = {
  landcover_wood: 'wood',
  landcover_grass: 'grass',
  landcover_sand: 'sand',
  landuse_pitch: 'grass',
  landuse_track: 'grass',
  landuse_cemetery: 'grass',
  landuse_hospital: 'school',
  landuse_school: 'school',
  landuse_residential: 'land',
  aeroway_fill: 'industry',
  water: 'water',
  building: 'building',
}

const ROAD = /^(road|tunnel|bridge)_/
const MAJOR = /(motorway|trunk|primary|secondary|tertiary)/

function roadColor(id, p) {
  if (id.includes('rail')) return p.rail
  if (id.includes('path')) return id.includes('casing') ? (p.pathEdge ?? p.casing) : p.path
  if (id.includes('casing')) return p.casing
  return MAJOR.test(id) ? p.major : p.road
}

// Un trait plus large que le chemin, glissé dessous : c'est lui qu'on voit de
// loin, quand le chemin ne fait plus qu'un cheveu.
const pathEdge = (layer, color) => ({
  ...layer,
  id: `${layer.id}_edge`,
  paint: { 'line-color': color, 'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 13, 1.6, 16, 4, 20, 14] },
})

/** Le style « Liberty » repeint avec la palette `fiord`, `streets` ou `nature`. Rend une copie. */
export function paintMap(style, name) {
  const p = PALETTES[name]
  const layers = []
  for (const layer of style.layers) {
    const { id, type } = layer
    if (DROPPED.has(id)) continue
    const paint = { ...layer.paint }
    if (type === 'background') paint['background-color'] = p.land
    else if (type === 'fill' && FILLS[id]) {
      paint['fill-color'] = p[FILLS[id]]
      paint['fill-opacity'] = 1
      delete paint['fill-outline-color']
    } else if (type === 'line' && ROAD.test(id)) paint['line-color'] = roadColor(id, p)
    else if (type === 'line' && id.startsWith('waterway')) paint['line-color'] = p.water
    else if (type === 'symbol' && layer.layout?.['text-field'] && !id.includes('shield')) {
      paint['text-color'] = id.startsWith('water') ? p.waterText : p.text
      paint['text-halo-color'] = p.halo
      paint['text-halo-width'] = 1.4
    }
    const painted = { ...layer, paint }
    // Liberty passe aux murs en relief au zoom 14 : sans eux, les bâtiments à
    // plat doivent continuer. Au-dessous de 15, ils ne font que salir le fond.
    if (id === 'building') {
      delete painted.maxzoom
      painted.minzoom = 15
    }
    // Les noms des petites rues un cran plus tôt : c'est là qu'on court.
    if (id === 'highway-name-minor') painted.minzoom = 14
    if (/path_pedestrian$/.test(id)) {
      delete paint['line-dasharray']
      if (p.pathEdge) layers.push(pathEdge(painted, p.pathEdge))
    }
    layers.push(painted)
    // Les zones d'activité, que Liberty ne dessine pas : les reconnaître aide à
    // les éviter, et à se situer.
    if (id === 'landuse_residential') {
      layers.push({
        id: 'landuse_industry',
        type: 'fill',
        source: layer.source,
        'source-layer': 'landuse',
        filter: ['match', ['get', 'class'], ['industrial', 'commercial', 'retail'], true, false],
        paint: { 'fill-color': p.industry },
      })
    }
  }
  return { ...style, layers }
}

// Le relief du survol et de « Nature » : les Terrain Tiles d'AWS (Mapzen), libres et sans clé.
// Au-delà du zoom 12, elles n'apportent rien en France (mesuré le 19 octobre
// 2026 : les zooms 13 et 14 ne font qu'agrandir les mêmes données).
export const DEM = {
  type: 'raster-dem',
  tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
  encoding: 'terrarium',
  tileSize: 256,
  maxzoom: 12,
  attribution: 'Relief : Mapzen / Copernicus EU-DEM',
}

/** Le relief ombré sous les routes, pour « Nature ». */
export function shadeRelief(style) {
  const at = style.layers.findIndex((layer) => ROAD.test(layer.id))
  const shade = {
    id: 'relief',
    type: 'hillshade',
    source: 'relief',
    paint: {
      'hillshade-exaggeration': 0.45,
      'hillshade-shadow-color': '#5b6b45',
      'hillshade-highlight-color': '#ffffff',
      'hillshade-accent-color': '#7c8a5f',
    },
  }
  return {
    ...style,
    sources: { ...style.sources, relief: DEM },
    layers: [...style.layers.slice(0, at), shade, ...style.layers.slice(at)],
  }
}
