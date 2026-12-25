// Fonds de carte disponibles. Ceux sans clé viennent d'OpenFreeMap (usage
// commercial autorisé, sans quota) ; quatre sont repeints par `mapPaint.js`. Ceux de
// Mapbox, satellite compris, s'ajoutent si VITE_MAPBOX_TOKEN est présent — dans
// frontend/.env pour le site, en secret du dépôt GitHub pour l'app iPhone.
//
// CARTO (clé obligatoire en usage commercial), Esri (compte ArcGIS) et les
// tuiles d'openstreetmap.org (réservées à un usage léger) ont été retirés avant
// la mise en vente : l'app les appelait sans clé ni accord.
//
// `contrast` indique sur quel fond le tracé se détache : les couleurs du
// parcours et des libellés s'y adaptent, sinon un tracé vert sur imagerie
// satellite devient illisible.
//
// `description` est la phrase que montre le sélecteur : un nom seul (« Plan »,
// « Clair ») ne dit pas à quoi sert un fond, ni pourquoi en changer.
//
// `transform`, facultatif, retouche la feuille de style une fois téléchargée
// et avant qu'elle ne s'affiche.
//
// `offline: false` : ce fond ne se garde pas hors ligne. C'est le cas des
// tuiles de Mapbox, dont les conditions d'usage le réservent à leurs propres
// kits — sans compter qu'une carte gardée consommerait d'un coup des centaines de tuiles du quota gratuit. Les cartes
// hors ligne prennent alors le fond par défaut, et le disent.

import { paintMap, paintNight, shadeRelief } from './mapPaint'

const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN

// Les fonds d'OpenFreeMap : des cartes OpenStreetMap vectorielles, gratuites et
// sans clé, usage commercial autorisé. Hors ligne, leur règle est d'au plus
// 3 000 tuiles ou 50 Mo par zone : le plafond de 40 Mo par parcours la tient.
const OPENFREEMAP = 'https://tiles.openfreemap.org/styles'

/**
 * Les pistes cyclables, par-dessus n'importe quel fond : les tuiles d'OpenFreeMap
 * portent pour chaque voie son genre (`subclass` cycleway), l'accès vélo
 * (`bicycle`) et le revêtement — de quoi les dessiner même sur une photo aérienne.
 *
 * Trois traits. **Piste à part** (piste, voie verte) : plein et franc, au milieu
 * de sa voie. **Bande peinte** : fin, au bord de la rue qui la porte — au milieu,
 * elle se prenait pour une piste. **Passage partagé** (chemin goudronné où les
 * vélos sont admis, vélorue) : pâle ; sans lui, un itinéraire cyclable s'arrêtait
 * net là où il emprunte un chemin partagé, et la piste semblait coupée (capture
 * du 5 décembre, Guebwiller).
 *
 * Une rue piétonne ou un trottoir où les vélos sont seulement admis n'est rien de
 * tout cela : le cœur de Nantes et de Strasbourg en était bleu d'un bout à l'autre.
 *
 * Les bandes peintes sur la chaussée (cycleway=lane), les voies de bus ouvertes
 * aux vélos et les vélorues ne sont pas dans ces tuiles : elles viennent des rues
 * du moteur, qui gardent toutes leurs étiquettes OpenStreetMap (`CYCLE_OSM`,
 * voir `engine/cycles.js`).
 */
export const CYCLE_SOURCE = 'cycle-ofm'
export const CYCLE_LAYER = 'cycleways'
export const CYCLE_CASING = 'cycleways-casing'
export const CYCLE_LINKS = 'cycleways-links'
export const CYCLE_OSM = 'cycleways-osm'
// Les couches du calque, que `MapView` montre et cache ensemble.
export const CYCLE_LAYERS = [
  CYCLE_CASING, `${CYCLE_LINKS}-casing`, `${CYCLE_OSM}-casing`, CYCLE_LAYER, CYCLE_LINKS, CYCLE_OSM,
]

const PLANET = 'https://tiles.openfreemap.org/planet'

const PATH = ['match', ['get', 'class'], ['path', 'track'], true, false]
const NO_TRACK = ['match', ['get', 'subclass'], ['pedestrian', 'steps'], true, false]
const DESIGNATED = ['==', ['get', 'bicycle'], 'designated']
const RESERVED = ['any', ['==', ['get', 'subclass'], 'cycleway'], ['all', PATH, DESIGNATED, ['!', NO_TRACK]]]
const ALLOWED = [
  'any',
  ['all', ['!', PATH], DESIGNATED],
  [
    'all',
    PATH,
    ['!', NO_TRACK],
    ['!=', ['get', 'subclass'], 'footway'],
    ['==', ['get', 'bicycle'], 'yes'],
    ['==', ['get', 'surface'], 'paved'],
  ],
]
// La largeur selon le zoom ; un chemin où les vélos sont admis, aux six dixièmes.
// MapLibre veut le zoom tout en haut de l'expression : le genre se décide à
// chaque palier.
const byZoom = (stops) =>
  ['interpolate', ['linear'], ['zoom'], ...stops.flatMap(([zoom, w]) => [zoom, ['case', RESERVED, w, w * 0.6]])]

/** Le filtre du calque, en JavaScript : une voie que le calque dessine. */
export const cycleShown = (p) =>
  p.subclass === 'cycleway' ||
  (p.subclass !== 'pedestrian' &&
    p.subclass !== 'steps' &&
    (p.bicycle === 'designated' ||
      (p.bicycle === 'yes' && (p.class === 'path' || p.class === 'track') && p.subclass !== 'footway' && p.surface === 'paved')))

// Une piste qui s'arrête pour reprendre un peu plus loin emprunte entre-temps une
// rue, un passage piéton ou une passerelle, que les tuiles ne marquent pas
// cyclables (capture du 5 décembre, la Thur sous la D 429). Au-dessous de cette
// longueur, le bout de voie qui relie deux pistes est dessiné comme un passage
// partagé ; au-delà, ce serait inventer un itinéraire.
// shortcut: deux pistes sans lien qui finissent sur la même rue à moins de 100 m
// se raccordent aussi ; il faudrait les relations d'itinéraires vélo (absentes
// de ces tuiles) pour trancher.
const LINK_M = 100
// Ce qui ne relie jamais deux pistes à vélo.
const NO_LINK = new Set(['motorway', 'trunk', 'rail', 'transit', 'ferry', 'aerialway'])

const metresBetween = ([lon1, lat1], [lon2, lat2]) => {
  const k = Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180)) * 111_320
  return Math.hypot((lon2 - lon1) * k, (lat2 - lat1) * 110_540)
}

// Une piste qui « touche » une voie à moins de ça : les tuiles simplifient les
// lignes, et le point où la piste rejoint la route disparaît souvent de la route.
const TOUCH_M = 4
// Deux bouts de pistes qui ne mènent nulle part, à moins de ça l'un de l'autre :
// un raccord que les tuiles ont perdu (un passage piéton, un bout de trottoir
// trop court pour le zoom 14). Sous la D 429, la piste de la Thur s'arrêtait à
// 15 m de sa suite.
const GAP_M = 25

/**
 * Les bouts de voie qui raccordent deux pistes : sur une voie non cyclable, le
 * tronçon entre les bouts de deux pistes différentes qui s'y arrêtent, s'il est
 * court. `features` : ce que rend `querySourceFeatures` (lon, lat). Rend des
 * lignes.
 *
 * Seuls les **bouts en l'air** comptent : une piste qui ne fait que croiser une
 * route, ou que longer un sentier, ne s'arrête pas là et n'a rien à raccorder ;
 * une piste que continue une autre non plus. Les tuiles coupent chaque piste en
 * morceaux : à chaque coupure, la rue d'à côté passait pour un raccord.
 */
export function cycleLinks(features) {
  const lines = []
  // Près d'un bord, deux tuiles voisines rendent chacune la même voie : gardée une
  // fois, sinon chaque copie passerait pour la suite de l'autre.
  const seen = new Set()
  for (const f of features) {
    const g = f.geometry
    const parts = g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : []
    for (const coords of parts) {
      const key = String(coords)
      if (coords.length < 2 || seen.has(key)) continue
      seen.add(key)
      lines.push({ p: f.properties ?? {}, coords, box: boxOf(coords) })
    }
  }
  const cycles = lines.filter((line) => cycleShown(line.p))
  const ends = []
  for (const line of cycles) {
    for (const pt of [line.coords[0], line.coords[line.coords.length - 1]]) {
      if (!cycles.some((other) => other !== line && inBox(pt, other.box) && touchesLine(pt, other.coords))) ends.push({ pt, line })
    }
  }
  const links = []
  for (const { p, coords, box } of lines) {
    if (cycleShown(p) || NO_LINK.has(p.class) || p.subclass === 'steps' || p.access === 'no') continue
    const around = ends.filter((end) => inBox(end.pt, box))
    if (around.length < 2) continue
    // Chaque bout de piste posé sur la voie, repéré par sa distance depuis le début.
    const touches = []
    let along = 0
    for (let i = 1; i < coords.length; i += 1) {
      const [a, b] = [coords[i - 1], coords[i]]
      const length = metresBetween(a, b)
      for (const end of around) {
        const t = project(end.pt, a, b)
        const at = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
        if (metresBetween(at, end.pt) <= TOUCH_M) touches.push({ along: along + t * length, at, index: i, end })
      }
      along += length
    }
    touches.sort((x, y) => x.along - y.along)
    for (let k = 1; k < touches.length; k += 1) {
      const [from, to] = [touches[k - 1], touches[k]]
      const gap = to.along - from.along
      if (from.end.line === to.end.line || gap < 2 || gap > LINK_M) continue
      links.push([from.at, ...coords.slice(from.index, to.index), to.at])
      from.end.linked = to.end.linked = true
    }
  }
  // Ceux qu'aucune voie n'a raccordés.
  const dangling = ends.filter((end) => !end.linked)
  const used = new Set()
  for (const end of dangling) {
    if (used.has(end)) continue
    let best = null
    for (const other of dangling) {
      if (other === end || other.line === end.line || used.has(other)) continue
      const d = metresBetween(end.pt, other.pt)
      if (d <= GAP_M && (!best || d < best.d)) best = { other, d }
    }
    if (!best) continue
    used.add(end).add(best.other)
    links.push([end.pt, best.other.pt])
  }
  return links
}

/**
 * Le cadre d'une ligne, élargi de plus de `TOUCH_M`. Écarter d'un coup d'œil ce qui
 * est ailleurs : mesurer chaque bout à toutes les rues de l'écran figeait la carte
 * cinq secondes à Strasbourg.
 */
function boxOf(coords) {
  const [xs, ys] = [coords.map((c) => c[0]), coords.map((c) => c[1])]
  const m = 0.0003
  return [Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) + m, Math.max(...ys) + m]
}
const inBox = (pt, box) => pt[0] >= box[0] && pt[0] <= box[2] && pt[1] >= box[1] && pt[1] <= box[3]

/** Le point est-il sur la ligne, à `TOUCH_M` près ? */
function touchesLine(pt, coords) {
  for (let i = 1; i < coords.length; i += 1) {
    const [a, b] = [coords[i - 1], coords[i]]
    const t = project(pt, a, b)
    if (metresBetween([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], pt) <= TOUCH_M) return true
  }
  return false
}

/** La place, de 0 à 1, du point de `[a, b]` le plus proche de `pt` (repère plan local). */
function project(pt, a, b) {
  const k = Math.cos(a[1] * (Math.PI / 180))
  const [dx, dy] = [(b[0] - a[0]) * k, b[1] - a[1]]
  const len = dx * dx + dy * dy
  if (!len) return 0
  return Math.max(0, Math.min(1, (((pt[0] - a[0]) * k) * dx + (pt[1] - a[1]) * dy) / len))
}

/** Recalcule les raccords sur ce que montre la carte (appelé à chaque arrêt). */
export function refreshCycleLinks(m) {
  const target = m.getSource(CYCLE_LINKS)
  if (!target || m.getLayoutProperty(CYCLE_LINKS, 'visibility') === 'none') return
  const source = m.getLayer(CYCLE_LAYER)?.source
  const features = m.getZoom() >= 13 ? m.querySourceFeatures(source, { sourceLayer: 'transportation' }) : []
  const data = {
    type: 'FeatureCollection',
    features: cycleLinks(features).map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })),
  }
  // `setData` redessine la carte, qui redevient « idle » : sans cette garde, le
  // calcul repartirait en boucle. Retenu par source : un autre fond en pose une vide.
  const text = JSON.stringify(data)
  if (written.get(target) === text) return
  written.set(target, text)
  target.setData(data)
}
const written = new WeakMap()

/** Pose les aménagements tirés des rues du moteur (`cyclewaysOnDevice`). */
export function setEngineCycles(m, features) {
  m.getSource(CYCLE_OSM)?.setData({ type: 'FeatureCollection', features })
}

export function addCycleLayer(m, visible, dark = false) {
  if (m.getLayer(CYCLE_LAYER)) return
  // Le bleu des cartes vélo (CyclOSM) — le vert est celui de la note « sûre » —,
  // plus clair sur un fond sombre, et bordé pour se détacher d'une route, d'un toit
  // ou d'une photo.
  const [ink, edge] = dark ? ['#6b9ff2', '#0a0d11'] : ['#2f6fd6', '#ffffff']
  // Les fonds d'OpenFreeMap lisent déjà ces tuiles : on reprend leur source, sans
  // les télécharger deux fois. C'est aussi la même adresse que celle des cartes
  // gardées hors ligne : les pistes s'y dessinent sans réseau.
  const shared = m.getSource('openmaptiles')?.url === PLANET
  const source = shared ? 'openmaptiles' : CYCLE_SOURCE
  if (!shared && !m.getSource(CYCLE_SOURCE)) {
    m.addSource(CYCLE_SOURCE, {
      type: 'vector',
      url: PLANET,
      // Sur un fond d'une autre origine (Mapbox), la source se cite.
      attribution: '© OpenFreeMap © OpenMapTiles © contributeurs OpenStreetMap',
    })
  }
  const reserved = ['case', RESERVED, 1, 0.6]
  const common = {
    type: 'line',
    source,
    'source-layer': 'transportation',
    minzoom: 11,
    filter: ['any', RESERVED, ALLOWED],
    layout: { 'line-cap': 'round', 'line-join': 'round', visibility: visible ? 'visible' : 'none' },
  }
  // Sous les noms de rues du fond, et sous tout ce que l'app ajoute ensuite : la
  // piste ne doit ni barrer un libellé, ni passer sur le tracé. Mais au-dessus des
  // rues : la carte « Nuit » nomme l'eau avant de les tracer, et les pistes, posées
  // sous ce premier libellé, y disparaissaient sous la chaussée.
  const layers = m.getStyle()?.layers ?? []
  const roads = layers.findLastIndex((layer) => layer.type === 'line' && layer['source-layer'] === 'transportation')
  const labels = layers.slice(roads + 1).find((layer) => layer.type === 'symbol')?.id
  m.addLayer({
    ...common,
    id: CYCLE_CASING,
    paint: {
      'line-color': edge,
      'line-opacity': ['*', 0.85, reserved],
      'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.6, 14, 4.6, 17, 7.5],
    },
  }, labels)
  // Les raccords, comme un chemin où les vélos sont admis : plus fins, plus pâles.
  if (!m.getSource(CYCLE_LINKS)) m.addSource(CYCLE_LINKS, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
  const link = { type: 'line', source: CYCLE_LINKS, minzoom: 13, layout: common.layout }
  m.addLayer({
    ...link,
    id: `${CYCLE_LINKS}-casing`,
    paint: {
      'line-color': edge,
      'line-opacity': 0.5,
      'line-width': ['interpolate', ['linear'], ['zoom'], 13, 2.4, 17, 5],
    },
  }, labels)
  // Les rues du moteur : la piste comme celle du fond, qu'elle complète là où
  // les tuiles l'ont coupée ; la bande, ou la piste qui longe la chaussée, au bord
  // de la rue ; le passage partagé plus pâle.
  if (!m.getSource(CYCLE_OSM)) m.addSource(CYCLE_OSM, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
  const side = ['get', 'side']
  // `[piste à part, piste au bord d'une rue, bande peinte, passage partagé]`.
  const each = ([track, beside, lane, shared]) =>
    ['match', ['get', 'kind'], 2, ['case', ['==', side, 0], track, beside], 1, lane, shared]
  const osm = { type: 'line', source: CYCLE_OSM, minzoom: 13, layout: common.layout }
  // Au bord de la chaussée, dont la largeur à l'écran suit à peu près ces paliers.
  const offset = ['interpolate', ['linear'], ['zoom'], ...[[13, 1.6], [15, 2.8], [17, 5], [20, 12]].flatMap(([zoom, px]) => [zoom, ['*', side, px]])]
  m.addLayer({
    ...osm,
    id: `${CYCLE_OSM}-casing`,
    paint: {
      'line-color': edge,
      'line-opacity': each([0.85, 0.85, 0.7, 0.5]),
      'line-width': ['interpolate', ['linear'], ['zoom'], 13, each([3.6, 2.6, 2, 2.4]), 17, each([7.5, 5.6, 4, 5])],
      'line-offset': offset,
    },
  }, labels)
  m.addLayer({
    ...common,
    id: CYCLE_LAYER,
    paint: {
      // Un trait plein : les pointillés d'avant se lisaient comme une piste
      // coupée, d'autant que leur motif repart à chaque bord de tuile.
      'line-color': ink,
      'line-opacity': ['case', RESERVED, 0.95, 0.65],
      'line-width': byZoom([[11, 1.4], [14, 2.6], [17, 4.5]]),
    },
  }, labels)
  m.addLayer({
    ...link,
    id: CYCLE_LINKS,
    paint: {
      'line-color': ink,
      'line-opacity': 0.65,
      'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1.4, 17, 2.7],
    },
  }, labels)
  m.addLayer({
    ...osm,
    id: CYCLE_OSM,
    paint: {
      'line-color': ink,
      'line-opacity': each([0.95, 0.95, 0.95, 0.6]),
      'line-width': ['interpolate', ['linear'], ['zoom'], 13, each([2.2, 1.6, 1, 1.4]), 17, each([4.5, 3.4, 2, 2.7])],
      'line-offset': offset,
    },
  }, labels)
}

/**
 * Les fonds Mapbox, en tuiles image.
 *
 * Pas leur feuille de style vectorielle : elle désigne ses données par des
 * adresses `mapbox://…` que seul le moteur de Mapbox sait résoudre, et
 * MapLibre s'arrêtait dessus — le fond restait noir. Mapbox fournit pour cet
 * usage le rendu de ses styles en images (« Static Tiles »), prévu pour les
 * bibliothèques tierces. En 512 px et double densité, le texte reste net sur
 * un écran de téléphone.
 *
 * `land` : la couleur sous les images. Sans réseau, la carte et sa vignette
 * restaient noires, comme cassées (capture du 12 décembre 2026).
 */
const mapboxRaster = (id, land) => ({
  version: 8,
  sources: {
    mapbox: {
      type: 'raster',
      tiles: [
        `https://api.mapbox.com/styles/v1/mapbox/${id}/tiles/512/{z}/{x}/{y}@2x?access_token=${MAPBOX_TOKEN}`,
      ],
      tileSize: 512,
      maxzoom: 22,
      attribution: '© Mapbox © contributeurs OpenStreetMap',
    },
  },
  layers: [
    { id: 'land', type: 'background', paint: { 'background-color': land } },
    { id: 'mapbox', type: 'raster', source: 'mapbox' },
  ],
})

// --- les couleurs de la carte, lues dans les jetons de l'interface -----------

/**
 * Un jeton de `styles/01-base.css`, tel que le thème et l'accent l'ont résolu.
 * MapLibre ne lit pas le CSS : la carte passe par ici pour prendre les mêmes
 * couleurs que le reste de l'app, et les reprendre quand elles changent.
 */
export const mapToken = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

/**
 * Les couleurs du tracé sur un fond `dark` ou `light`. Le fond décide, pas le
 * thème de l'app : un fond clair reste clair sous un thème sombre. `unknown`,
 * un tracé que Lacet n'a pas pu juger, prend l'accent — ni jaune ni rouge, les
 * autres couleurs sont un avis et il n'y en a pas ici.
 */
export function traceColors(contrast) {
  const on = (key) => mapToken(`--map-${contrast}-${key}`)
  return {
    safe: on('safe'),
    caution: on('caution'),
    risk: on('risk'),
    ghost: on('ghost'),
    done: on('done'),
    halo: on('halo'),
    // Le même liseré sombre partout : clair, il faisait du tracé trois traits.
    edge: on('halo'),
    // Une sortie courue : cinq bleus, du kilomètre rapide au kilomètre lent.
    paces: [0, 1, 2, 3, 4].map((i) => on(`pace-${i}`)),
    unknown: mapToken(contrast === 'dark' ? '--accent-light' : '--accent-deep'),
  }
}

// --- les libellés en français ------------------------------------------------

// Le nom français quand OpenStreetMap le connaît, le nom local sinon — en
// France, c'est le même.
const FRENCH_NAME = ['coalesce', ['get', 'name:fr'], ['get', 'name']]

// Un libellé fait uniquement du nom (`{name}`, `{name_en}`, ou des paliers de
// ces deux-là). Les autres — numéros de rue, noms suivis d'une altitude — sont
// laissés tels quels : les remplacer en perdrait une partie.
const onlyName = (v) =>
  typeof v === 'string'
    ? /^\{name(_en)?\}$/.test(v)
    : Array.isArray(v)
      ? isNameExpression(v) || v.every((x) => typeof x === 'number' || onlyName(x))
      : v && typeof v === 'object'
        ? Object.values(v).every(onlyName)
        : false

// Les styles d'OpenFreeMap écrivent le nom en expression (`name:latin`, puis
// `name_en`) : on la reconnaît à ce qu'elle ne lit que des champs de nom.
const NAME_FIELD = /^name(:latin|:nonlatin|_en|_int)?$/
function fieldsRead(expr, out = []) {
  if (!Array.isArray(expr)) return out
  if (expr[0] === 'get' || expr[0] === 'has') out.push(expr[1])
  else expr.forEach((x) => fieldsRead(x, out))
  return out
}
function isNameExpression(expr) {
  const fields = fieldsRead(expr)
  return fields.length > 0 && fields.every((f) => NAME_FIELD.test(f))
}

/**
 * Certains styles nomment les lieux en anglais (`{name_en}`) : « Latin
 * Quarter » en pleine carte de Paris. Leurs tuiles portent pourtant le nom
 * français (`name:fr`) ; on le leur fait lire.
 */
export function frenchLabels(style) {
  const layers = style.layers.map((layer) => {
    const field = layer.layout?.['text-field']
    if (field === undefined || !onlyName(field)) return layer
    return { ...layer, layout: { ...layer.layout, 'text-field': FRENCH_NAME } }
  })
  return { ...style, layers }
}

// -----------------------------------------------------------------------------

// Huit fonds dans l'app, deux rangées pleines de quatre dans le sélecteur : les
// sombres, puis les clairs. Chacun a sa couleur dominante, pour se reconnaître à sa
// vignette : deux fonds voisins ne sont pas un choix. Les clés, elles, ne changent
// jamais : les réglages et les cartes gardées hors ligne les ont mémorisées.
// `plus` : un fond Lacet+ (`plus.js`) ; ceux de Mapbox se paient à la tuile.
export const MAP_STYLES = [
  {
    key: 'dark',
    label: 'Nuit',
    swatch: '#151b20',
    contrast: 'dark',
    description: "Sombre, aux couleurs de l'app : le tracé ressort, et l'écran éblouit moins le soir.",
    // Gardé hors ligne sans ses ombres, comme « Forêt ».
    style: `${OPENFREEMAP}/dark`,
    transform: (style) => paintNight(frenchLabels(style)),
  },
  {
    key: 'fiord',
    label: 'Fjord',
    swatch: '#2f4a63',
    contrast: 'dark',
    description: 'Sombre et bleuté, parcs et eau bien distincts : lisible de jour comme de nuit.',
    style: `${OPENFREEMAP}/liberty`,
    transform: (style) => paintMap(frenchLabels(style), 'fiord'),
  },
  {
    key: 'topo',
    label: 'Forêt',
    swatch: '#24382f',
    contrast: 'dark',
    description: 'Vert profond, relief ombré, sentiers en ambre : pour les bois et la montagne, le soir aussi.',
    // Gardé hors ligne sans ses ombres : `offlineMaps` lit le style d'origine.
    style: `${OPENFREEMAP}/liberty`,
    transform: (style) => shadeRelief(paintMap(frenchLabels(style), 'forest')),
  },
  ...(MAPBOX_TOKEN
    ? [
        {
          key: 'satellite',
          plus: true,
          label: 'Satellite',
          swatch: '#3d4a35',
          contrast: 'dark',
          description: "Photo aérienne avec le nom des rues : pour voir l'ombre d'une allée, un parc, un chemin de terre.",
          style: mapboxRaster('satellite-streets-v12', '#3d4a35'),
          offline: false,
        },
      ]
    : []),
  {
    key: 'streets',
    label: 'Rues',
    swatch: '#e4ebde',
    contrast: 'light',
    description: 'Rues et chemins bien dessinés, parcs et eau en couleur : idéal pour courir en ville.',
    style: `${OPENFREEMAP}/liberty`,
    transform: (style) => paintMap(frenchLabels(style), 'streets'),
  },
  {
    key: 'light',
    label: 'Clair',
    swatch: '#e8eaed',
    contrast: 'light',
    description: 'Clair et épuré, presque sans couleur : le plus lisible en plein soleil.',
    style: `${OPENFREEMAP}/positron`,
    transform: frenchLabels,
  },
  {
    key: 'plan',
    label: 'Papier',
    swatch: '#f4e8cf',
    contrast: 'light',
    description: "Une carte à l'ancienne, crème et terracotta : douce pour les yeux, les grands axes bien visibles.",
    style: `${OPENFREEMAP}/liberty`,
    transform: (style) => paintMap(frenchLabels(style), 'paper'),
  },
  ...(MAPBOX_TOKEN
    ? [
        {
          key: 'mapbox-outdoors',
          plus: true,
          label: 'Nature',
          swatch: '#d7e2c6',
          contrast: 'light',
          description: 'Relief ombré, sentiers de randonnée et courbes de niveau, par Mapbox.',
          style: mapboxRaster('outdoors-v12', '#d7e2c6'),
          offline: false,
        },
      ]
    : []),
]

export const DEFAULT_STYLE = 'dark'
// Le fond par défaut du thème clair : le plus lisible en plein soleil.
export const LIGHT_STYLE = 'light'

export function styleByKey(key) {
  return MAP_STYLES.find((s) => s.key === key) || MAP_STYLES[0]
}

/** Options de chargement d'un fond : sa retouche éventuelle, faite avant
 *  affichage. MapLibre n'accepte de retoucher un style que par `setStyle`. */
export function loadOptions(entry) {
  return entry.transform ? { transformStyle: (_previous, next) => entry.transform(next) } : {}
}

/** Le fond à garder hors ligne quand on regarde celui-ci : lui-même s'il le
 *  permet, le fond par défaut sinon. */
export function offlineStyleFor(key) {
  const style = styleByKey(key)
  return style.offline === false ? styleByKey(DEFAULT_STYLE) : style
}
