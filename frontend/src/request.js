// Des réglages de l'écran à la demande faite au moteur, et d'une sortie
// terminée à son entrée d'historique. Rien ici ne dépend de React : ce sont des
// traductions, et elles se testent comme telles.

import { RELIEFS, TERRAINS, directionOf, formatDistance, formatKm, raceOf, secondsPerKm } from './FiltersSheet.jsx'
import { haversine } from './format'
import { slim } from './storage'
import { closeClimb, runFactor } from './effort'
import { bestTimes } from './knownRoutes'
import { minutes } from './runFormat'
import { unitLabel } from './units'

import { t } from './i18n'
import { FREE_LOOPS, plusActive } from './plus'
// « Distance exacte » : l'écart toléré entre la boucle et la distance visée.
export const PRECISE_TOLERANCE = 0.025
// L'écart d'une recherche ordinaire (`engine/service.js`) : l'élargir n'a de sens qu'en dessous.
export const LOOSE_TOLERANCE = 0.1
// Les écarts que le moteur accepte (`normalizeRequest`).
const MIN_TOLERANCE = 0.02
const MAX_TOLERANCE = 0.35
// Les allures que le moteur accepte (`normalizeRequest`), en secondes par km.
const MIN_PACE = 150
const MAX_PACE = 1200

/**
 * Le point demandé. Après une recherche, le repère rejoint la rue, là où la
 * boucle commence (voir `engine/door.js`) ; `asked` garde le point choisi —
 * la maison, et la rue de son adresse — d'où les recherches suivantes partent.
 */
export const askedOf = (start) => start.asked ?? start

/** Un lieu choisi (recherche, départ enregistré) comme départ : sa position, et sa rue. */
export const placeOf = (place) => ({ lat: place.lat, lon: place.lon, ...(place.street ? { street: place.street } : {}) })

/** Le nombre de boucles demandé : sans Lacet+, trois (une A, une B, une C au mieux). */
export const loopCount = (p) => (plusActive() ? p.count || 5 : Math.min(p.count || 5, FREE_LOOPS))

/** La demande au moteur, pour ces réglages et ce départ. */
export function toRequest(p, start) {
  const point = askedOf(start)
  const body = {
    lat: point.lat,
    lon: point.lon,
    sport: p.sport,
    surface: p.surface,
    elevation: p.elevation,
    safety: p.safety,
    time_of_day: p.time_of_day,
    limit: loopCount(p),
  }
  // « A » et « A et B » contournent aussi, tronçon par tronçon, ce qui longe le trafic :
  // c'est l'ancienne case « Grands axes », qui disait la même chose qu'eux
  // sans qu'on voie la différence. Mesuré sur vingt-quatre recherches autour de
  // Guebwiller : 22 m exposés en moyenne par boucle avant, 1 m après, même
  // justesse sur la distance. Une case restée cochée dans d'anciens réglages ne
  // compte plus — elle n'a plus d'interrupteur pour la décocher.
  // « Boucles déjà courues » ne part pas en évitement : ce sont les sorties
  // passées, envoyées à part (`familiar`, `App.jsx`).
  const avoid = (p.avoid ?? []).filter((key) => key !== 'busy' && key !== 'known')
  if (p.safety !== 'standard') avoid.push('busy')
  if (avoid.length) body.avoid = avoid
  // Actif par défaut dans le moteur : seul le refus se dit.
  if (p.carfree === false) body.carfree = false
  // La gauche, face aux voitures, est le côté par défaut du moteur : seul
  // l'autre choix se dit.
  if (p.side === 'right' || p.side === 'any') body.side = p.side
  // Un D+ visé remplace Plat, Vallonné, Côtes dans le moteur.
  if (p.climb_m != null) body[p.climb_most ? 'climb_max_m' : 'climb_m'] = p.climb_m
  // La pente maximale, en pour cent dans les réglages, en fraction pour le
  // moteur ; « Libre » (0) ne se dit pas, et à pied elle ne vaut rien.
  if (p.sport === 'bike' && p.max_grade > 0) body.max_grade = p.max_grade / 100
  // « Auto » ne se dit pas : sans cap, la recherche est celle d'avant.
  const direction = directionOf(p.direction)
  if (direction) body.heading = direction.deg
  // « Auto » non plus : c'est la forme que le moteur choisit de lui-même.
  if (p.form && p.form !== 'auto') body.form = p.form
  if (p.form === 'laps') body.laps = p.laps ?? 2
  if (point.street) body.street = point.street
  if (p.mode === 'distance') body.distance_km = p.distance_km
  else body.duration_min = p.duration_min
  // Viser un semi à ±10 %, c'est viser à deux kilomètres près.
  if (p.mode === 'distance' && p.precise) body.tolerance = PRECISE_TOLERANCE
  // « Entre 10 et 12 km » : le moteur vise le milieu (`distance_km`), à la moitié de l'écart près.
  if (p.mode === 'distance' && p.range_km) {
    const [low, high] = p.range_km
    body.tolerance = Math.min(MAX_TOLERANCE, Math.max(MIN_TOLERANCE, (high - low) / (high + low)))
  }
  // Le moteur lit la vitesse d'un cycliste, l'allure d'un coureur : un coureur
  // qui compte en km/h envoie donc l'allure équivalente. Envoyée telle quelle,
  // sa vitesse était ignorée — « 1 h à 12 km/h », annoncé ≈12 km dans les
  // filtres, donnait des boucles de 9 km, comptées à 6:30 du kilomètre.
  if (p.sport === 'bike') body.speed_kmh = p.speed_kmh
  else body.pace_sec_per_km = Math.min(MAX_PACE, Math.max(MIN_PACE, Math.round(secondsPerKm(p))))
  return body
}

/**
 * « Rentrer », en course libre : les rues autour du départ, assez loin pour
 * atteindre l'endroit où l'on est, et un détour s'il le faut. `home`, `here` : `[lon, lat]`.
 */
export function wayBackRequest(p, home, here) {
  // Le moteur charge un disque de six dixièmes de la distance demandée.
  const reach = (haversine(home, here) * 1.3) / 600
  const distance_km = Math.min(p.sport === 'bike' ? 120 : 60, Math.max(3, Math.ceil(reach)))
  return toRequest({ ...p, mode: 'distance', distance_km, range_km: null, climb_m: null }, { lat: home[1], lon: home[0] })
}

// La forme choisie, dite sur la pastille : « Auto » ne se dit pas.
const FORM_WORDS = { loop: 'une boucle', stretched: 'étirée', eight: 'deux boucles', clover: 'trois boucles' }

/** « 10 », ou « 10 à 12 » quand on a donné un écart : la distance demandée, sans son unité. */
export const lengthText = (p) => (p.range_km ? t('{a} à {b}', { a: formatDistance(p.range_km[0]), b: formatDistance(p.range_km[1]) }) : formatDistance(p.distance_km))

/**
 * « 10 km · Mixte · Vallonné » — ce qu'on a demandé, en haut des résultats. Un
 * trajet n'a pas de distance réglée, sauf « plus long » : la dire tromperait.
 */
export function askLine(p, { journey = false, roundtrip = false, stretched = false } = {}) {
  // « Semi » se dit d'une course ; à vélo, 21,0975 km restent des kilomètres.
  const race = p.mode === 'distance' && p.sport !== 'bike' && !p.range_km ? raceOf(p.distance_km) : null
  const length = race?.label ?? (p.mode === 'distance' ? `${lengthText(p)} ${unitLabel()}` : minutes(p.duration_min))
  return [journey && (roundtrip ? t('Aller-retour') : t('Trajet')), (!journey || stretched) && length, filtersLine(p)].filter(Boolean).join(' · ')
}

/** Combien de choix la page des filtres porte en plus du terrain et du relief : le chiffre sur son bouton. */
export const filterCount = (p) =>
  [p.carfree === false, (p.safety ?? 'safe') !== 'safe', Boolean(directionOf(p.direction)), p.form && p.form !== 'auto', p.avoid?.length > 0].filter(Boolean).length

/**
 * « Mixte · Vallonné » — ce que règlent les filtres, sous leur bouton. La
 * longueur est écrite en grand juste au-dessus, et l'allure ne change pas le
 * tracé : ce sont le terrain et le relief qu'on vient y changer.
 */
export function filtersLine(p) {
  const terrain = t((TERRAINS[p.sport] ?? TERRAINS.run).find((x) => x.key === p.surface)?.label ?? '')
  const relief = p.climb_m != null ? (p.climb_most ? t('{n} m au plus', { n: p.climb_m }) : `D+ ${p.climb_m} m`) : t(RELIEFS.find((r) => r.key === p.elevation)?.label ?? '')
  const form = p.form === 'laps' ? t('{n} tours', { n: p.laps ?? 2 }) : t(FORM_WORDS[p.form] ?? '')
  const fresh = (p.avoid ?? []).includes('known') ? t('inédites') : null
  return [terrain, relief, form, fresh].filter(Boolean).join(' · ')
}

/** Entrée d'historique d'une sortie sans itinéraire. */
export function freeRunEntry(params, startedAt = Date.now()) {
  return {
    id: `free-${Date.now()}`,
    name: freeRunName(params.sport, startedAt),
    free: true,
    distance_m: 0,
    duration_s: 0,
    ascent_m: null,
    grade: null,
    safety: null,
    surfaces: null,
    segments: [],
    geometry: [],
  }
}

/**
 * « Course du soir », « Vélo du matin » : vingt lignes « Sortie libre » ne se
 * distinguaient que par leur date. Le moment du départ suffit à les reconnaître,
 * et le nom se corrige toujours dans le détail de la sortie.
 */
export function freeRunName(sport, startedAt) {
  const h = new Date(startedAt).getHours()
  const moment = h < 5 ? t('de nuit') : h < 11 ? t('du matin') : h < 14 ? t('de midi') : h < 18 ? t('de l\'après-midi') : h < 22 ? t('du soir') : t('de nuit')
  return `${sport === 'bike' ? t('Vélo') : t('Course')} ${moment}`
}

/** L'entrée d'historique d'une sortie terminée. */
export function runEntry(stats, { route, free, sport }, params) {
  // L'heure de la fin : maintenant, sauf pour une sortie interrompue qu'on
  // range après coup — gardée le lendemain matin, elle prenait la date du
  // lendemain, et son GPX des heures où l'on dormait.
  const endedAt = stats.endedAt ?? Date.now()
  const base = free ? freeRunEntry({ ...params, sport }, endedAt - (stats.elapsed || 0) * 1000) : slim(route)
  // Ce qui accompagne la trace n'a de sens que rang pour rang avec elle.
  const along = (list) =>
    stats.trail?.length > 1 && list?.length === stats.trail.length && list.some(Number.isFinite) ? list : null
  const [ascent, descent] = stats.ascentSource === 'baro' ? closeClimb(stats.ascent, stats.descent ?? null, stats.trail) : [stats.ascent ?? null, null]
  const entry = {
    ...base,
    ranAt: new Date(endedAt).toISOString(),
    actual_distance_m: Math.round(stats.distance),
    actual_duration_s: Math.round(stats.elapsed),
    actual_ascent_m: ascent,
    actual_descent_m: descent,
    // « baro » ou « gps » : un dénivelé au baromètre se compare au prévu, celui
    // du GPS beaucoup moins — l'écran le dit.
    actual_ascent_source: stats.ascent != null ? (stats.ascentSource ?? 'gps') : null,
    // Ce qu'on a réellement couru, allégé — voir `trail.js`.
    track: stats.trail?.length > 1 ? stats.trail : null,
    // L'heure (secondes depuis le départ) et l'altitude de chacun de ses points.
    track_t: along(stats.trailT),
    track_alt: along(stats.trailAlt),
    // Le temps de chaque kilomètre, et le temps passé à l'arrêt : relevés
    // pendant la sortie, impossibles à retrouver après coup.
    splits: stats.splits?.length ? stats.splits : null,
    paused_s: stats.pausedS || 0,
    // Ce que la voix a dit, phrase par phrase — voir `RunDetail.jsx`.
    spoken: stats.spoken?.length ? stats.spoken : null,
    // Précision du GPS et recalculs — pour le rapport de sortie (`runReport.js`).
    diag: stats.diag ?? null,
    rerouted: Boolean(stats.rerouted),
    // Terminée d'elle-même, en revenant au départ — voir `arrival.js`.
    arrived: Boolean(stats.arrived),
    free: Boolean(free),
    sport,
  }
  // Tirés de la trace, que les sorties anciennes ne gardent pas (`brief`).
  return { ...entry, climb_factor: Math.round(runFactor(entry) * 1000) / 1000, bests: bestTimes(entry) }
}

/**
 * La demande d'où vient un parcours. Celle de la recherche s'il en sort ; pour
 * un parcours rouvert depuis les favoris, on la reconstitue : son départ, sa
 * longueur, les réglages du moment. C'est avec elle qu'un détour se calcule.
 */
export function requestFor(route, result, params) {
  if (!route?.geometry?.length) return null
  if (result?.request && result.routes?.some((r) => r.id === route.id)) return result.request
  const [lon, lat] = route.geometry[0]
  const distanceKm = Math.max(0.5, Math.round((route.distance_m || 0) / 100) / 10)
  // Un trajet gardé en favori finit ailleurs : le recalcul en course doit le savoir.
  const to = route.destination ? { to: { lat: route.destination.lat, lon: route.destination.lon } } : {}
  return { ...toRequest({ ...params, mode: 'distance', distance_km: distanceKm }, { lat, lon }), ...to }
}
