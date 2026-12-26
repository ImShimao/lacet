/**
 * Qui publie la photo aérienne de chaque pays, libre et sans clé : son adresse, qui citer,
 * et le contour où la demander (`photoTiles.js` s'en sert).
 *
 * L'ordre compte : la première photo entière gagne. L'IGN d'abord : en France, une seule
 * demande par image, même au bord du Rhin. L'Espagne et la Suisse à la fin : elles débordent
 * chez leurs voisins, en gros carrés ou en flou. Les autres laissent du vide au-delà de chez eux.
 *
 * Les contours suivent les limites de Geofabrik, élargies d'une vingtaine de kilomètres et
 * réduites à quelques points : une image sur trois part à un voisin pour rien, pas plus.
 *
 * Sans photo nette : Andorre, Madère et les Açores n'en publient pas ; le Schleswig-Holstein
 * refuse les demandes venues d'une app ; le Luxembourg ne répondait pas le 26 décembre 2026
 * (`wmts1.geoportail.lu/opendata/wmts`, CC0). La carte dessinée y reste.
 */
import { inside } from './zone'

// Un service sans cases : on lui demande une emprise, en mètres.
const wms = (url, layers) =>
  `${url}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&BBOX={bbox}&FORMAT=image/jpeg&LAYERS=${layers}`

// L'Italie vole ses régions une année sur trois : il faut les trois années pour tout le pays.
const agea = (year, area) => ({
  credit: 'AGEA',
  licence: 'CC BY 4.0',
  maxzoom: 18,
  url: `https://geoportale.agea.gov.it/image/rest/services/AgEA/Ortofoto_AgEA_${year}/ImageServer/tile/{z}/{y}/{x}`,
  area,
})

// `area` : des contours [longitude, latitude]. `white` : la blancheur du vide, si elle n'est pas pure.
export const PHOTO_SERVICES = [
  {
    credit: 'IGN',
    licence: 'Licence Ouverte',
    // La BD ORTHO. La couche générale (`ORTHOIMAGERY.ORTHOPHOTOS`) y mêle, vues de loin, des
    // images du monde entier dont l'IGN ne dit ni l'auteur ni la licence.
    url: 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=HR.ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg',
    area: [[[-2.6, 49.6], [-2.2, 50.2], [2.4, 51.7], [5.6, 49.8], [8.6, 49.1], [8, 47.5], [6.8, 46.7], [7.5, 45.9], [7.3, 44.5], [10.2, 43.2], [10.2, 41.3], [8.7, 41], [-1.8, 42.9], [-7.3, 48.6]]],
  },
  {
    credit: 'GeoBasis-DE/LVGL-SL',
    licence: 'dl-de/by-2-0',
    url: wms('https://geoportal.saarland.de/freewms/truedop', 'sl_dop20_rgb'),
    area: [[[6, 49.5], [7.3, 49.8], [7.7, 49], [6.7, 48.9]]],
  },
  {
    credit: 'Landesamt GeoInformation Bremen',
    licence: 'CC BY 4.0',
    url: wms('https://geodienste.bremen.de/wms_dop_lb', 'dop10_2025_HB'),
    area: [[[8.1, 53.6], [9, 53.7], [9.2, 52.8], [8.5, 52.8]]],
  },
  {
    credit: 'Freie und Hansestadt Hamburg, LGV',
    licence: 'dl-de/by-2-0',
    // L'année est écrite : celle de 2022 vient d'un satellite, sous une autre licence.
    url: `${wms('https://geodienste.hamburg.de/wms_dop_zeitreihe_belaubt', 'dop_zeitreihe_belaubt')}&TIME=2024`,
    area: [[[9.4, 53.5], [10.3, 54], [10.7, 53.4], [9.8, 53.2]]],
  },
  {
    credit: 'Digitaal Vlaanderen',
    licence: 'Modellicentie Gratis Hergebruik',
    url: wms('https://geo.api.vlaanderen.be/OMWRGBMRVL/wms', 'Ortho'),
    area: [[[3.2, 50.3], [1.9, 51.4], [3, 51.9], [3.9, 51.6], [5.4, 51.7], [6.6, 50.7], [6.2, 50.3]]],
  },
  {
    credit: 'SPW',
    licence: 'CC BY 4.0',
    url: wms('https://geoservices.wallonie.be/arcgis/services/IMAGERIE/ORTHO_LAST/MapServer/WmsServer', '0'),
    area: [[[5.3, 49.2], [2.6, 50.5], [2.2, 51], [5.6, 51.1], [6.6, 50.7], [6.1, 49.4]]],
  },
  {
    credit: 'Beeldmateriaal.nl / PDOK',
    licence: 'CC BY 4.0',
    url: 'https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg',
    area: [[[3.3, 51], [2.6, 51.7], [5.2, 54.2], [7.5, 53.5], [7.5, 52.2], [6.6, 51.6], [6.3, 50.6], [5.6, 50.5], [4.8, 51.1]]],
  },
  {
    credit: 'DGT',
    licence: 'open data',
    url: wms('https://cartografia.dgterritorio.gov.pt/wms/ortos2025', 'Ortos2025-RGB'),
    area: [[[-8.5, 42.5], [-6.2, 42.3], [-5.7, 41.4], [-6.6, 39.4], [-6.9, 36.7], [-7.5, 36.4], [-9.7, 36.4], [-10.3, 36.8], [-10.3, 41.8]]],
  },
  agea(2024, [
    [[15.7, 38.9], [15.5, 40.1], [16.9, 40.3], [17.5, 38.7], [16.1, 37.6], [15.4, 37.7]],
    [[15.6, 42], [14.7, 41.1], [13.7, 41.2], [13.6, 41.6], [14.8, 42.3]],
    [[8.1, 46.7], [10.3, 46.9], [11, 46.1], [11.8, 46.9], [13, 46.9], [12.9, 46.2], [13.5, 45.6], [12.8, 45.2], [12.7, 44.6], [9.8, 44.8], [9.5, 44.3], [7.7, 43.8], [6.7, 44], [6.5, 46]],
  ]),
  agea(2023, [
    [[8.9, 44.4], [9, 45.3], [12.6, 45.2], [13.8, 42.1], [17, 40.9], [17.3, 40.3], [16.7, 39.7], [15.3, 39.7], [14.5, 40.3], [12.6, 40.7], [11, 42.4], [11.7, 43.5]],
    [[12.5, 47.3], [14, 46.7], [14.3, 45.4], [13.1, 45.4], [12, 45.9], [11, 45.4], [10.2, 45.6], [10, 46.8]],
  ]),
  // Le reste du pays.
  agea(2022, [[[6.4, 44.9], [6.6, 46.1], [8.3, 46.7], [8.9, 46.4], [10.3, 47.1], [12.4, 47.3], [12.7, 46.9], [14, 46.7], [14.3, 45.6], [13.5, 44.8], [15.9, 42.8], [18.4, 41.5], [19.5, 40.3], [15.8, 36.2], [14.1, 36.1], [13.5, 34.9], [11.6, 35.1], [11.2, 37.6], [9.7, 37.6], [7.4, 38.7], [7.3, 41.3], [9.2, 41.6], [9.4, 42.5], [9, 43.2], [7.3, 43.3]]]),
  {
    credit: 'basemap.at',
    licence: 'CC BY 4.0',
    white: 253,
    url: 'https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg',
    area: [[[9.2, 47.2], [9.3, 47.7], [12.4, 48], [13.5, 48.9], [15, 49.3], [17.2, 48.9], [17.6, 48], [16.3, 46.5], [14.6, 46.1], [11.9, 46.7], [9.9, 46.6]]],
  },
  {
    credit: 'GeoBasis-DE/LGB, Geoportal Berlin',
    licence: 'dl-de/by-2-0',
    url: wms('https://isk.geobasis-bb.de/mapproxy/dop20c/service/wms', 'bebb_dop20c'),
    area: [[[11.3, 53.4], [13.8, 53.8], [14.5, 53.6], [15.1, 51.4], [12.9, 51.2], [11, 52.9]]],
  },
  {
    credit: 'GeoBasis-DE/M-V',
    licence: 'CC BY 4.0',
    url: wms('https://www.geodaten-mv.de/dienste/adv_dop', 'mv_dop'),
    area: [[[10.2, 53.5], [10.8, 54.3], [12.8, 55.1], [14.5, 54.8], [14.8, 53.3], [14.3, 53], [11.2, 52.9]]],
  },
  {
    credit: 'GeoSN',
    licence: 'dl-de/by-2-0',
    url: wms('https://geodienste.sachsen.de/wms_geosn_dop-rgb/guest', 'sn_dop_020'),
    area: [[[11.5, 50.5], [12, 51.8], [15.3, 51.6], [15, 50.6], [12.3, 49.9]]],
  },
  {
    credit: 'GeoBasis-DE/LVermGeo ST',
    licence: 'dl-de/by-2-0',
    url: wms('https://www.geodatenportal.sachsen-anhalt.de/wss/service/ST_LVermGeo_DOP_WMS_OpenData/guest', 'lsa_lvermgeo_dop20_2'),
    area: [[[10.1, 51.9], [10.4, 53], [11.9, 53.3], [13.7, 51.7], [12.3, 50.6], [10.6, 51.2]]],
  },
  {
    credit: 'GDI-Th',
    licence: 'CC BY 4.0',
    url: wms('https://www.geoproxy.geoportal-th.de/geoproxy/services/DOP', 'th_dop'),
    area: [[[9.5, 51.3], [10.9, 51.9], [13, 50.9], [12.1, 50.2], [10.6, 49.9], [9.6, 50.5]]],
  },
  {
    credit: 'HVBG',
    licence: 'open data',
    // Pas `he_dop20_rgb` : elle est vide avant le zoom 16.
    url: wms('https://www.gds-srv.hessen.de/cgi-bin/lika-services/ogc-free-images.ows', 'he_dop_rgb'),
    area: [[[7.4, 50.2], [8.7, 51.8], [9.8, 51.9], [10.7, 51.2], [9.1, 49.2], [8.2, 49.4]]],
  },
  {
    credit: 'GeoBasis-DE/LVermGeoRP',
    licence: 'dl-de/by-2-0',
    url: wms('https://geo4.service24.rlp.de/wms/rp_dop20.fcgi', 'rp_dop20'),
    area: [[[5.7, 50.1], [8, 51.2], [8.8, 49.9], [8.6, 48.8], [6.2, 49.3]]],
  },
  {
    credit: 'Geobasis NRW',
    licence: 'dl-de/zero-2-0',
    url: wms('https://www.wms.nrw.de/geobasis/wms_nw_dop', 'nw_dop_rgb'),
    area: [[[5.5, 51], [5.7, 52], [7.5, 52.7], [9.5, 52.5], [9.8, 51.5], [8.2, 50.4], [6.3, 50.1]]],
  },
  {
    credit: 'LGL-BW',
    licence: 'dl-de/by-2-0',
    url: wms('https://owsproxy.lgl-bw.de/owsproxy/ows/WMS_LGL-BW_ATKIS_DOP_20_C', 'IMAGES_DOP_20_RGB'),
    area: [[[7.1, 47.7], [8.3, 49.8], [9.6, 50.1], [10.4, 49.7], [10.9, 48.7], [10.3, 47.4], [7.6, 47.3]]],
  },
  {
    credit: 'Bayerische Vermessungsverwaltung',
    licence: 'CC BY 4.0',
    url: 'https://wmtsod1.bayernwolke.de/wmts/by_dop/smerc/{z}/{x}/{y}',
    area: [[[8.7, 50.2], [10.1, 50.8], [12.4, 50.5], [14.2, 48.8], [13.3, 48], [13.3, 47.3], [10.3, 47], [9.2, 47.3], [10, 48.9], [9.5, 49.4], [8.8, 49.5]]],
  },
  {
    credit: 'LGLN',
    licence: 'CC BY 4.0',
    url: wms('https://opendata.lgln.niedersachsen.de/doorman/noauth/dop_wms', 'ni_dop20'),
    area: [[[6.3, 52.5], [6.8, 53.1], [5.9, 53.9], [7.6, 54.5], [12, 53.1], [11, 51.5], [9.9, 51.1], [9.3, 51.2], [8.7, 52], [7.8, 51.8]]],
  },
  {
    credit: 'PNOA scne.es',
    licence: 'CC BY 4.0',
    url: 'https://tms-pnoa-ma.idee.es/1.0.0/pnoa-ma/{z}/{x}/{-y}.jpeg',
    area: [
      [[-6.8, 41.5], [-9.9, 41.8], [-10.1, 44.3], [-1.6, 44], [-0.4, 43.1], [4.4, 42.6], [5.5, 39.7], [-3, 35], [-3.4, 35.4], [-7.7, 35.8], [-7.5, 39], [-7.9, 39.6]],
      // Un trou : Andorre, qu'elle montre en carrés de cent mètres.
      [[1.52, 42.43], [1.42, 42.48], [1.46, 42.51], [1.41, 42.54], [1.48, 42.65], [1.74, 42.62], [1.79, 42.57], [1.71, 42.49]],
      // Les Canaries.
      [[-18.3, 27.5], [-18.3, 29.5], [-13.3, 29.5], [-13.3, 27.5]],
    ],
  },
  {
    credit: 'swisstopo',
    licence: 'open data',
    url: 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg',
    area: [[[5.6, 46.1], [6.7, 47.6], [8.6, 48.1], [10.9, 46.9], [10.5, 46.1], [9.5, 46], [9.1, 45.6], [8.4, 45.9], [7.1, 45.6]]],
  },
]

/** Qui citer, chacun une fois. */
export const PHOTO_CREDITS = [...new Set(PHOTO_SERVICES.map(({ credit }) => credit))]

/** Les services qui peuvent avoir la photo de ce point, dans l'ordre où les demander. */
export function servicesAt(lon, lat) {
  // Un contour dans un autre y fait un trou.
  const near = PHOTO_SERVICES.filter(({ area }) => area.filter((ring) => inside(lon, lat, ring)).length % 2)
  // Hors de tout contour, l'IGN : lui seul a l'outre-mer.
  return near.length ? near : PHOTO_SERVICES.slice(0, 1)
}

// La moitié du tour de la Terre, en mètres de la projection des cartes.
const HALF = 20037508.342789244

/** L'adresse d'une image chez ce service. */
export function photoUrl({ url }, z, x, y) {
  const n = 2 ** z
  const side = (2 * HALF) / n
  const [west, north] = [x * side - HALF, HALF - y * side]
  const parts = { z, x, y, '-y': n - 1 - y, bbox: [west, north - side, west + side, north] }
  return url.replace(/\{([^}]+)\}/g, (_, part) => parts[part])
}
