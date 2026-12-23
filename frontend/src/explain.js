// Ce que veut dire chaque réglage, en clair.
//
// « Vallonné », « Mixte » : des mots qu'on comprend chacun à sa façon.
// Le moteur, lui, leur donne un sens précis — un facteur de préférence, une
// cible de dénivelé par kilomètre. Ces textes
// disent ce sens-là, avec ses chiffres, pour qu'on sache ce qu'on choisit.
//
// Les chiffres viennent du moteur : `engine/weights.js` (terrain),
// `engine/service.js` (dénivelé). S'ils
// changent là-bas, ils doivent changer ici.

import { isNight } from './engine/environment'
import { km, unitWords } from './format'
import { unitLabel } from './units'

import { t } from './i18n'
import { routeName } from './stepText'
const TERRAIN_RUN = {
  title: 'Types de terrain',
  items: [
    {
      icon: 'road',
      label: 'Route',
      text: "Sols durs d'abord : trottoirs, bitume, pistes. Un chemin de terre n'est pris que s'il évite un vrai détour, et les boucles à plus de 10 % de chemins passent derrière les autres.",
    },
    {
      icon: 'forest',
      label: 'Mixte',
      text: "Un mélange : entre 15 et 85 % de chemins et sentiers passent devant le tout-bitume. Le bon choix par défaut — en ville, sans chemins, rien ne change.",
    },
    {
      icon: 'mountain',
      label: 'Sentier',
      text: "Chemins et sentiers d'abord, y compris ceux des bois et des champs, que la recherche va chercher en plus. Au moins la moitié de la boucle hors bitume passe devant ; le bitume ne sert qu'à relier.",
    },
  ],
}

const TERRAIN_BIKE = {
  title: 'Types de terrain',
  items: [
    {
      icon: 'road',
      label: 'Route',
      text: 'Bitume et pistes cyclables. Les chemins de gravier sont évités, les sentiers presque toujours.',
    },
    {
      icon: 'forest',
      label: 'Mixte',
      text: "Bitume et chemins stabilisés se valent : pour un vélo polyvalent ou un gravel. Les sentiers étroits restent évités.",
    },
    {
      icon: 'mountain',
      label: 'VTT',
      text: 'Chemins et sentiers en priorité, bitume seulement pour les relier.',
    },
  ],
}

const RELIEF = {
  title: 'Comprendre le relief',
  intro:
    "Le dénivelé positif (D+) est le total des montées sur la boucle. Les seuils, en mètres de montée par kilomètre : plat vers 3, vallonné vers 10, côtes à partir de 22. Le badge de chaque réglage dit si le terrain autour du départ le permet : Probable, Possible ou Peu probable, d'après les altitudes déjà sur ton téléphone. Celles qui tiennent le réglage passent devant les autres ; en plaine, « Côtes » ne peut pas inventer de colline.",
  items: [
    {
      icon: 'flat',
      label: 'Plat',
      text: 'Le moins de montée possible : vers 3 m par kilomètre, soit une trentaine de mètres pour 10 km. Pour une sortie facile ou une récupération.',
    },
    {
      icon: 'rolling',
      label: 'Vallonné',
      text: 'Un peu de relief sans chercher la côte : vers 10 m par kilomètre, une centaine de mètres pour 10 km.',
    },
    {
      icon: 'hilly',
      label: 'Côtes',
      text: 'Les montées sont recherchées : 20 m par kilomètre et plus, 200 m et au-delà pour 10 km. Pour travailler la force et le souffle.',
    },
    {
      icon: 'mountain',
      label: 'D+ précis',
      text: "« Environ 150 m » plutôt qu'un des trois réglages. Les boucles à 20 % près passent devant — jamais moins de 20 m de marge pour 10 km —, et entre elles, la sécurité décide.",
    },
  ],
}

// Les bandes de `ELEVATION_BAND_PER_KM`, dans `engine/service.js` : hors de sa
// bande, une boucle est pénalisée au classement — mais proposée quand même, s'il
// n'y a rien d'autre.
const RELIEF_BAND_PER_KM = { flat: [0, 10], hilly: [12, Infinity] }
/** Ce qu'un relief accepte de montée, en m/km — « Vallonné » compris. */
export const reliefBand = (key) => RELIEF_BAND_PER_KM[key] ?? [3, 20]

/**
 * Le badge d'un relief avant de chercher, d'après le D+ possible près du départ
 * (`reliefHint`, en m/km). « Plat » veut peu de montée, « Côtes » beaucoup,
 * « Vallonné » entre les deux ; un D+ précis tient si sa cible est sous ce qui
 * se trouve autour, ou à peine au-dessus. Rend `Probable`, `Possible`,
 * `Peu probable`, ou `null` quand le terrain n'est pas gardé.
 */
//
// Seuils calés le 21 novembre 2026 (`measure_loops.mjs --hint`, 7 départs de
// Lautenbach à Ensisheim, 5, 10 et 15 km) : `reachable` mesure le relief du
// terrain, et une boucle n'en ramasse que 20 à 60 %. Avec les anciens seuils,
// « Plat » était « Peu probable » à Soultz (relief 27 à 40, boucles plates à
// 3-5 m/km), et 90 m/km de D+ « Probable » à Lautenbach, qui plafonne à 50.
export function reliefBadge(key, reachable, climbPerKm = null) {
  if (reachable == null) return null
  const e = reachable
  // Plat tient jusqu'à Guebwiller (relief 54 à 65, boucles à 6-10 m/km), pas à Buhl (75 et plus).
  const flat = e <= 45 ? 2 : e <= 70 ? 1 : 0
  let level = 0
  if (key === 'flat') level = flat
  // Vallonné manque en pleine plaine (Ensisheim, 5,5 : 1 à 3 m/km) et au fond des vallées.
  else if (key === 'rolling') level = e >= 10 && e <= 65 ? 2 : e >= 6 && e <= 80 ? 1 : 0
  // Côtes vient dès Rouffach (15, boucles à 14-27 m/km), jamais à Ensisheim.
  else if (key === 'hilly') level = e >= 20 ? 2 : e >= 12 ? 1 : 0
  // Un D+ précis : les meilleures boucles montent à la moitié du relief, rarement aux quatre cinquièmes.
  else if (key === 'climb') {
    level = climbPerKm <= 0.5 * e ? 2 : climbPerKm <= 0.8 * e ? 1 : 0
    // Peu de D+ en montagne, c'est du plat : il en prend la limite.
    if (climbPerKm < 10) level = Math.min(level, flat)
  }
  return [t('Peu probable'), t('Possible'), t('Probable')][level]
}

/**
 * La météo du départ, et ce qu'elle change à la tenue. Rend `{ icon, text }`,
 * ou `null` sans température. Les seuils sont ceux des guides de tenue de
 * course : sous 4 °C les extrémités gèlent, au-dessus de 26 °C la chaleur
 * coûte de l'allure, et 0,2 mm dans l'heure suffit à tremper un t-shirt.
 */
export function weatherAdvice(weather) {
  if (!Number.isFinite(weather?.temp_c)) return null
  const temp = `${Math.round(weather.temp_c)} °C`
  // `short` tient dans une pastille ; `advice` dit que la phrase change la tenue.
  if (weather.rain_mm >= 0.2) {
    return { icon: 'rain', short: t('{temp} · pluie', { temp }), advice: true, text: t('{temp}, pluie annoncée dans l\'heure : une veste imperméable, et prudence sur les pavés et les feuilles.', { temp }) }
  }
  if (weather.temp_c < 4) return { icon: 'moon', short: temp, advice: true, text: t('{temp} au départ : gants, bonnet et une couche de plus — tu l\'enlèveras après l\'échauffement.', { temp }) }
  if (weather.temp_c > 26) return { icon: 'sun', short: temp, advice: true, text: t('{temp} au départ : emporte de l\'eau, et ralentis l\'allure plutôt que de la tenir.', { temp }) }
  return { icon: 'sun', short: t('{temp} · sec', { temp }), advice: false, text: t('{temp} et sec au départ.', { temp }) }
}

/**
 * Le caractère d'une boucle, dans les mots des réglages : `Plat`, `Vallonné` ou
 * `Côtes`, ou `null` sans altitude. « Côtes » commence là où la bande de
 * `RELIEF_BAND_PER_KM.hilly` commence : une boucle rendue pour « Côtes » sans
 * avertissement se lit toujours « Côtes ». « Plat » s'arrête à 6 m/km, entre
 * le plat (3) et le vallonné (10) des textes.
 */
export function reliefOf(route) {
  if (route?.ascent_m == null || !(route.distance_m > 0)) return null
  const perKm = route.ascent_m / (route.distance_m / 1000)
  return perKm < 6 ? t('Plat') : perKm < RELIEF_BAND_PER_KM.hilly[0] ? t('Vallonné') : t('Côtes')
}

/**
 * Le relief demandé que le terrain n'a pas pu donner : « Côtes » en plaine,
 * « Plat » en montagne. Rend `{ kind, ascent }` — la boucle qui s'en approche
 * le plus, et son D+ — ou `null` quand au moins une boucle tient la bande.
 *
 * Le moteur choisit au plus près de la cible sans pouvoir inventer de colline :
 * à Colmar, « Côtes » rendait cinq boucles de 8 à 23 m de D+ sur 10 km, sans un
 * mot. On demandait des côtes ; on croyait les avoir.
 */
export function reliefMismatch(elevation, routes) {
  const band = RELIEF_BAND_PER_KM[elevation]
  const measured = (routes ?? []).filter((r) => r.ascent_m != null && r.distance_m > 0)
  if (!band || !measured.length) return null
  const perKm = (r) => r.ascent_m / (r.distance_m / 1000)
  if (elevation === 'hilly') {
    const best = measured.reduce((a, b) => (perKm(b) > perKm(a) ? b : a))
    return perKm(best) < band[0] ? { kind: 'hilly', ascent: Math.round(best.ascent_m) } : null
  }
  const best = measured.reduce((a, b) => (perKm(b) < perKm(a) ? b : a))
  return perKm(best) > band[1] ? { kind: 'flat', ascent: Math.round(best.ascent_m) } : null
}

/**
 * La fourchette d'un D+ visé, en mètres — celle de `elevationGoal`, dans
 * `engine/service.js` : 20 % de part et d'autre, jamais moins de 2 m/km.
 * « Au plus » n'a pas de bas : une boucle plus plate que demandé convient.
 */
export function climbBand(climb, km, most = false) {
  if (most) return [0, climb]
  const half = Math.max(0.2 * climb, 2 * km)
  return [Math.max(0, climb - half), climb + half]
}

/**
 * Le D+ visé qu'aucune boucle ne tient : 400 m demandés en plaine. Rend
 * `{ kind: 'climb', ascent }` — la boucle la plus proche, et son D+ — ou `null`
 * dès qu'une boucle tombe dans la fourchette.
 */
export function climbMismatch(climb, routes, most = false) {
  const measured = (routes ?? []).filter((r) => r.ascent_m != null && r.distance_m > 0)
  if (climb == null || !measured.length) return null
  const best = measured.reduce((a, b) => (Math.abs(b.ascent_m - climb) < Math.abs(a.ascent_m - climb) ? b : a))
  const [low, high] = climbBand(climb, best.distance_m / 1000, most)
  return best.ascent_m < low || best.ascent_m > high ? { kind: 'climb', ascent: Math.round(best.ascent_m) } : null
}

// Les fourchettes de `SURFACE_BAND`, dans `engine/service.js` : la part du
// tracé hors bitume. « Mixte » n'y est pas : réglé par défaut, il se dirait en
// permanence en ville, où il n'y a simplement pas de chemins.
const SURFACE_BAND = { road: [0, 0.1], trail: [0.5, 1] }
/** La part de chemins qu'un terrain accepte, « Mixte » compris. */
export const surfaceBand = (key) => SURFACE_BAND[key] ?? [0.15, 0.85]

/**
 * Le terrain demandé que le coin n'a pas : « Sentier » en ville, « Route »
 * entre les vignes. Rend `{ kind, share }` — la part hors bitume, en pour cent,
 * de la boucle qui s'en approche le plus — ou `null` dès qu'une boucle tient la
 * fourchette.
 */
export function surfaceMismatch(surface, routes) {
  const band = SURFACE_BAND[surface]
  const measured = (routes ?? []).filter((r) => r.surfaces && r.distance_m > 0)
  if (!band || !measured.length) return null
  const share = (r) => (r.surfaces.gravel_m + r.surfaces.trail_m) / r.distance_m
  const gap = (r) => Math.max(band[0] - share(r), share(r) - band[1], 0)
  const best = measured.reduce((a, b) => (gap(b) < gap(a) ? b : a))
  return gap(best) > 0 ? { kind: surface, share: Math.round(share(best) * 100) } : null
}

const SPORT = {
  title: 'Activité',
  items: [
    {
      icon: 'run',
      label: 'Course',
      text: "Trottoirs, allées et chemins piétons. Les escaliers sont évités sans être interdits. Jusqu'à 60 km.",
    },
    {
      icon: 'bike',
      label: 'Vélo',
      text: "Pistes et bandes cyclables, routes calmes. Les voies réservées aux piétons sont fortement évitées. Jusqu'à 250 km.",
    },
  ],
}

/** L'explication d'un réglage, dans le vocabulaire du sport choisi. */
export function explain(topic, sport = 'run') {
  if (topic === 'terrain') return sport === 'bike' ? TERRAIN_BIKE : TERRAIN_RUN
  return { relief: RELIEF, sport: SPORT }[topic] ?? null
}

/**
 * La nuit qui tombe pendant la boucle : l'heure où elle tombe, si l'on part
 * maintenant et que la boucle dure `durationS` — `null` s'il fait encore jour
 * à l'arrivée, ou déjà nuit au départ (le moteur a alors choisi des rues
 * éclairées, et l'écran le sait).
 *
 * Cherchée à la minute près entre le départ et l'arrivée, avec le calcul du
 * moteur (`isNight`) : c'est lui qui décide quand les rues non éclairées
 * comptent.
 */
export function nightfall(lat, lon, durationS, now = Date.now()) {
  const end = now + durationS * 1000
  if (isNight(lat, lon, new Date(now)) || !isNight(lat, lon, new Date(end))) return null
  let lo = now
  let hi = end
  while (hi - lo > 60_000) {
    const mid = (lo + hi) / 2
    if (isNight(lat, lon, new Date(mid))) hi = mid
    else lo = mid
  }
  return hi
}

/** Ce qu'un lecteur d'écran entend quand les boucles arrivent : combien, puis la première. */
export function routesSpeech(routes) {
  if (!routes.length) return t('Aucun itinéraire ne convient depuis ce point.')
  const { name, distance_m, safety } = routes[0]
  const first = { name: routeName(name), km: km(distance_m, 1), unit: unitWords(), grade: safety?.grade }
  return `${t(routes.length > 1 ? '{n} itinéraires proposés.' : '{n} itinéraire proposé.', { n: routes.length })} ${
    safety ? t('Le premier : {name}, {km} {unit}, note {grade}.', first) : t('Le premier : {name}, {km} {unit}, sécurité non évaluée.', first)
  }`
}
