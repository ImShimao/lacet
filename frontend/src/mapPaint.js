/**
 * Les fonds dessinés par Lacet, sur des tuiles vectorielles gratuites : gardables
 * hors ligne, et nettes à tous les zooms. « Nuit » repeint le style « Dark »
 * d'OpenFreeMap (`paintNight`).
 *
 * « Fjord », « Rues », « Forêt » et « Papier » partent du style « Liberty », qu'on
 * repeint une fois téléchargé. Tel quel, il cernait les rues d'orange, hachurait
 * les bâtiments et posait un arrêt de bus à chaque coin : le tracé s'y perdait
 * (capture du 12 décembre 2026, l'île Saint-Louis). Une carte pour courir montre
 * les rues, les chemins, le vert et l'eau ; le reste se tait.
 */

const PALETTES = {
  fiord: {
    land: '#2f4a63',
    industry: '#3a4f6e',
    school: '#42566a',
    wood: '#2c5a63',
    grass: '#33666b',
    water: '#6fb0d6',
    sand: '#4d6070',
    building: '#39566f',
    road: '#1c2c3f',
    major: '#14212f',
    casing: '#1c2c3f',
    path: '#8fb4cc',
    rail: '#4d6a83',
    text: '#f0f6fa',
    halo: '#203449',
    waterText: '#c9e8fa',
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
  forest: {
    land: '#24382f',
    industry: '#2e3f3d',
    school: '#3b4436',
    wood: '#1a5237',
    grass: '#2c6042',
    water: '#4f9c9a',
    sand: '#4d4f38',
    building: '#2f463b',
    road: '#5d7568',
    major: '#80988a',
    casing: '#1a2a23',
    path: '#f0c987',
    pathEdge: '#8f6a30',
    rail: '#4a5f54',
    text: '#f3f1e4',
    halo: '#17261f',
    waterText: '#d5f0ec',
  },
  paper: {
    land: '#f4e8cf',
    industry: '#e6d8c4',
    school: '#eccfa9',
    wood: '#c3c792',
    grass: '#d5d5a3',
    water: '#8dbab5',
    sand: '#f0dca8',
    building: '#e5d3b2',
    road: '#d99a76',
    major: '#bd6440',
    casing: '#c98461',
    path: '#7a5238',
    rail: '#a8998a',
    text: '#4a2f20',
    halo: '#f9f1df',
    waterText: '#2c605e',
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

const ROAD = /^(road|tunnel|bridge|highway)_/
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

/** Le style « Liberty » repeint avec la palette `fiord`, `streets`, `forest` ou `paper`. Rend une copie. */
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

// Le relief du survol, de « Forêt » et de « Nuit » : les Terrain Tiles d'AWS (Mapzen), libres et sans clé.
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

const FOREST_SHADE = {
  'hillshade-exaggeration': 0.5,
  'hillshade-shadow-color': '#0c1a13',
  'hillshade-highlight-color': '#7fa98c',
  'hillshade-accent-color': '#14261c',
}

/** Le relief ombré sous les routes, pour « Forêt » et « Nuit ». */
export function shadeRelief(style, paint = FOREST_SHADE) {
  const at = style.layers.findIndex((layer) => ROAD.test(layer.id))
  return {
    ...style,
    sources: { ...style.sources, relief: DEM },
    layers: [...style.layers.slice(0, at), { id: 'relief', type: 'hillshade', source: 'relief', paint }, ...style.layers.slice(at)],
  }
}

// « Nuit », couche par couche : celles du style « Dark » d'OpenFreeMap. Tel quel,
// ses rues ne se détachaient presque pas du noir, et les bois pas du tout.
const NIGHT_LAND = '#151b20'
const NIGHT_RUNWAY = '#2a343d'
const NIGHT_HALO = 'rgba(13, 17, 21, 0.85)'
const NIGHT = {
  background: { 'background-color': NIGHT_LAND },
  landcover_wood: { 'fill-color': '#1c3429', 'fill-opacity': 0.85 },
  landuse_park: { 'fill-color': '#1c3a29' },
  landuse_residential: { 'fill-color': '#232c35', 'fill-opacity': 0.75 },
  water: { 'fill-color': '#1b3d5a' },
  waterway: { 'line-color': '#28587f' },
  building: { 'fill-color': '#20282f', 'fill-outline-color': '#20282f' },
  // Le style d'origine les peint d'un noir pur, plus sombre que la carte elle-même.
  'aeroway-taxiway': { 'line-color': NIGHT_RUNWAY },
  'aeroway-runway-casing': { 'line-color': NIGHT_RUNWAY },
  'aeroway-area': { 'fill-color': NIGHT_RUNWAY },
  'aeroway-runway': { 'line-color': NIGHT_RUNWAY },
  road_area_pier: { 'fill-color': NIGHT_LAND },
  road_pier: { 'line-color': NIGHT_LAND },
  highway_path: { 'line-color': '#3a4853' },
  highway_minor: { 'line-color': '#36424d', 'line-opacity': 1 },
  highway_major_casing: { 'line-color': NIGHT_LAND },
  highway_major_inner: { 'line-color': '#55636f' },
  highway_major_subtle: { 'line-color': '#4a5762' },
  highway_motorway_casing: { 'line-color': NIGHT_LAND },
  highway_motorway_inner: { 'line-color': '#6b7a88' },
  highway_motorway_subtle: { 'line-color': '#55636f' },
  highway_name_other: { 'text-color': '#b9c4ce', 'text-halo-color': NIGHT_LAND, 'text-halo-width': 1.8 },
  highway_name_motorway: { 'text-color': '#8f9ca9' },
  water_name: { 'text-color': '#8fb8da', 'text-halo-color': NIGHT_LAND },
}
const NIGHT_SHADE = {
  'hillshade-exaggeration': 0.62,
  'hillshade-shadow-color': '#05080b',
  'hillshade-highlight-color': '#4b6170',
  'hillshade-accent-color': '#0b1115',
}

/** Le style « Dark » repeint pour « Nuit » : plus clair, avec les bois et le relief. Rend une copie. */
export function paintNight(style) {
  const layers = []
  for (const layer of style.layers) {
    const { id } = layer
    // Les flèches de sens unique et les limites de communes : du bruit pour qui court.
    if (/oneway|^boundary_state/.test(id)) continue
    const paint = { ...layer.paint, ...NIGHT[id] }
    if (id === 'landcover_wood') delete paint['fill-pattern']
    const painted = { ...layer, paint }
    // Les quartiers bâtis à tous les zooms : sans eux, un village ne se voyait qu'à ses rues.
    if (id === 'landuse_residential') delete painted.maxzoom
    if (id === 'highway_name_other') painted.layout = { ...layer.layout, 'text-size': 13, 'text-transform': 'none', 'symbol-spacing': 260 }
    if (/^place_(village|town|city|suburb|other)/.test(id)) {
      const town = /town|city/.test(id)
      painted.layout = { ...layer.layout, 'text-transform': 'none', 'text-font': [town ? 'Noto Sans Bold' : 'Noto Sans Regular'], 'text-size': town ? 14 : 13 }
      painted.paint = { ...paint, 'text-color': town ? '#eef2f6' : '#c6d0d9', 'text-halo-color': NIGHT_HALO, 'text-halo-width': 1.7, 'text-halo-blur': 0.3 }
    }
    layers.push(painted)
  }
  return shadeRelief({ ...style, layers }, NIGHT_SHADE)
}
