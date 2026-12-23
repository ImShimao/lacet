// Ce que l'écran de course écrit et ce que la voix dit : des chiffres mis en
// forme pour être lus d'un coup d'œil, ou entendus en courant.

import { km, unitWords } from './format'
import { MILE_M, perUnit, speedIn, units } from './units'

import { t, locale, dec, lang } from './i18n'
/** L'allure demandée au moteur, en secondes par kilomètre. */
export function plannedPerKm(request, bike) {
  if (!request) return 0
  if (bike || request.speed_kmh) return request.speed_kmh ? 3600 / request.speed_kmh : 0
  return request.pace_sec_per_km || 0
}

/** « 42 min », « 1 h 05 » — jamais « 1:05:00 », qu'on lit comme un chrono. */
export function minutes(total) {
  const h = Math.floor(total / 60)
  const m = total % 60
  if (!h) return `${m} min`
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`
}

/** L'heure qu'il sera, dans l'écriture du téléphone. */
export const clockTime = (at) =>
  new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })

/** « 120 m », « 1,4 km » : la distance du prochain virage, arrondie pour l'œil. */
export function roundedDistance(metres) {
  // En miles, les courtes distances se disent en pieds, comme sur une route anglaise.
  if (units() === 'mi') {
    if (metres >= MILE_M / 10) return `${(metres / MILE_M).toFixed(1).replace('.', dec())} mi`
    return `${Math.round(metres / 0.3048 / 50) * 50} ft`
  }
  // Dès 995 m, l'arrondi à dix mètres écrirait « 1000 m ».
  if (metres >= 995) return `${(metres / 1000).toFixed(1).replace('.', dec())} km`
  return `${Math.round(metres / 10) * 10} m`
}

/** Le pictogramme d'une manœuvre. */
export function turnIcon(turn) {
  if (turn === 'finish') return 'flag'
  if (turn === 'lap') return 'refresh'
  if (turn === 'start') return 'navigation'
  if (turn === 'uturn') return 'uturn'
  if (turn.includes('left')) return 'turnLeft'
  if (turn.includes('right')) return 'turnRight'
  return 'straight'
}

/** « 00:12:07 » : le chrono de course, comme sur une montre. */
export function clock(seconds) {
  const total = Math.floor(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':')
}

/** « 11,4 » km/h. */
export function speed(metres, seconds) {
  if (metres < 50 || seconds <= 0) return '—'
  return speedIn((metres / seconds) * 3.6).toFixed(1).replace('.', dec())
}

/** « 5 minutes 30 » — la synthèse vocale lit « 5:30 » comme une heure. */
export function spoken(secondsPerKm) {
  if (!Number.isFinite(secondsPerKm) || secondsPerKm <= 0) return t('inconnue')
  secondsPerKm = perUnit(secondsPerKm)
  // Arrondi d'abord, découpage ensuite : sinon on annonce « 4 minutes 60 ».
  const total = Math.round(secondsPerKm)
  const m = Math.floor(total / 60)
  const s = total % 60
  if (!m) return t('{s} secondes', { s })
  const whole = m > 1 ? t('{m} minutes', { m }) : t('1 minute')
  return s ? `${whole} ${s}` : whole
}

const UNITS = ['', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize']
const TENS = ['', 'dix', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante']

/** Un nombre de 1 à 999 en toutes lettres, à l'ancienne : « vingt et un », « quatre-vingts ». */
function cardinal(n) {
  if (n >= 100) {
    const hundreds = Math.floor(n / 100)
    const rest = n % 100
    const head = hundreds > 1 ? `${UNITS[hundreds]} cent${rest ? '' : 's'}` : 'cent'
    return rest ? `${head} ${cardinal(rest)}` : head
  }
  if (n <= 16) return UNITS[n]
  if (n < 20) return `dix-${UNITS[n - 10]}`
  // Soixante-dix et quatre-vingt-dix se comptent sur la dizaine d'avant.
  const ten = n < 70 ? Math.floor(n / 10) : n < 80 ? 6 : 8
  const unit = n - (ten === 8 ? 80 : ten * 10)
  const word = ten === 8 ? 'quatre-vingt' : TENS[ten]
  if (!unit) return ten === 8 ? 'quatre-vingts' : word
  if ((unit === 1 || unit === 11) && ten < 8) return `${word} et ${cardinal(unit)}`
  return `${word}-${cardinal(unit)}`
}

/** « 1st », « 22nd », « 13th » : la synthèse anglaise lit très bien les chiffres. */
const englishOrdinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10 > 3 ? 0 : n % 10]}`

// Les rangs des autres langues, en toutes lettres : au masculin et, pour un nom
// féminin (« Meile », « milla »), au féminin. Au-delà, le chiffre suivi de la
// marque d'ordinal — que la synthèse sait lire.
const GERMAN_STEMS = ['erst', 'zweit', 'dritt', 'viert', 'fünft', 'sechst', 'siebt', 'acht', 'neunt', 'zehnt', 'elft', 'zwölft', 'dreizehnt', 'vierzehnt', 'fünfzehnt', 'sechzehnt', 'siebzehnt', 'achtzehnt', 'neunzehnt']
const DUTCH = ['eerste', 'tweede', 'derde', 'vierde', 'vijfde', 'zesde', 'zevende', 'achtste', 'negende', 'tiende', 'elfde', 'twaalfde', 'dertiende', 'veertiende', 'vijftiende', 'zestiende', 'zeventiende', 'achttiende', 'negentiende']
const ORDINALS = {
  es: [['primer', 'segundo', 'tercer', 'cuarto', 'quinto', 'sexto', 'séptimo', 'octavo', 'noveno', 'décimo'], ['primera', 'segunda', 'tercera', 'cuarta', 'quinta', 'sexta', 'séptima', 'octava', 'novena', 'décima']],
  it: [['primo', 'secondo', 'terzo', 'quarto', 'quinto', 'sesto', 'settimo', 'ottavo', 'nono', 'decimo'], ['prima', 'seconda', 'terza', 'quarta', 'quinta', 'sesta', 'settima', 'ottava', 'nona', 'decima']],
  pt: [['primeiro', 'segundo', 'terceiro', 'quarto', 'quinto', 'sexto', 'sétimo', 'oitavo', 'nono', 'décimo'], ['primeira', 'segunda', 'terceira', 'quarta', 'quinta', 'sexta', 'sétima', 'oitava', 'nona', 'décima']],
}
const MARKS = { es: ['º', 'ª'], it: ['º', 'ª'], pt: ['.º', '.ª'] }

function otherOrdinal(n, feminine) {
  const l = lang()
  if (!Number.isInteger(n) || n < 1) return `${n}`
  if (l === 'de') return n <= GERMAN_STEMS.length ? `${GERMAN_STEMS[n - 1]}${feminine ? 'e' : 'er'}` : `${n}.`
  if (l === 'nl') return DUTCH[n - 1] ?? `${n}e`
  const [masculine, feminineWords] = ORDINALS[l]
  return (feminine ? feminineWords : masculine)[n - 1] ?? `${n}${MARKS[l][feminine ? 1 : 0]}`
}

/**
 * « premier », « troisième », « vingt et unième » — un rang dit en toutes
 * lettres. `feminine` accorde le rang avec un nom féminin dans les langues qui
 * l'accordent (la « Meile » allemande, la « milla » espagnole).
 *
 * La synthèse vocale lit « 3e » comme « trois e » selon la voix choisie : les
 * mots, eux, se prononcent toujours.
 */
export function ordinal(n, feminine = false) {
  if (lang() === 'en') return englishOrdinal(n)
  if (lang() !== 'fr') return otherOrdinal(n, feminine)
  if (!Number.isInteger(n) || n < 1 || n > 999) return `${n}e`
  if (n === 1) return 'premier'
  // « quatre-vingts » et « deux cents » perdent leur s : « quatre-vingtième ».
  const word = cardinal(n).replace(/(vingt|cent)s$/, '$1')
  if (word.endsWith('cinq')) return `${word}uième`
  if (word.endsWith('neuf')) return `${word.slice(0, -1)}vième`
  if (word.endsWith('e')) return `${word.slice(0, -1)}ième`
  return `${word}ième`
}

/** « 58 minutes », « 1 heure 12 » — pour la voix, qui lit « 1 h 12 » de travers. */
export function spokenDuration(seconds) {
  const total = Math.round((seconds || 0) / 60)
  const h = Math.floor(total / 60)
  const m = total % 60
  if (!h) return total > 1 ? t('{total} minutes', { total }) : t('1 minute')
  const hours = h > 1 ? t('{h} heures', { h }) : t('1 heure')
  return m ? `${hours} ${m}` : hours
}

/**
 * Ce que la voix dit à l'arrivée : « Arrivée. Sortie terminée : 10,2
 * kilomètres en 58 minutes, allure moyenne 5 minutes 41. »
 */
export function arrivalSpeech(metres, seconds, bike = false) {
  const head = t('Arrivée. Sortie terminée')
  if (!(metres > 100) || !(seconds > 0)) return `${head}.`
  const distance = `${km(metres, 1)} ${unitWords()}`
  const average = bike
    ? t('moyenne {v1}', { v1: spokenSpeed(metres / 1000 / (seconds / 3600)) })
    : t('allure moyenne {v1}', { v1: spoken(seconds / (metres / 1000)) })
  return t('{head} : {distance} en {v3}, {average}.', { head, distance, v3: spokenDuration(seconds), average })
}

/**
 * L'écart à l'allure demandée, dit à la voix, ou '' s'il n'y a rien à dire.
 *
 * Moins de dix secondes ne s'entend pas en courant : on ne dit rien plutôt que
 * de répéter « trop lent » à chaque kilomètre. `planned` vaut 0 en course libre.
 */
export function targetSpeech(secondsPerKm, planned) {
  if (!(planned > 0) || !(secondsPerKm > 0)) return ''
  const diff = Math.round(secondsPerKm - planned)
  if (Math.abs(diff) < 10) return ''
  // « 5 minutes 1 », pas « 301 secondes » — et au mile quand l'app y est.
  const ecart = spoken(Math.abs(diff))
  return diff > 0 ? t('Trop lent de {ecart}.', { ecart }) : t('En avance de {ecart}.', { ecart })
}

/**
 * Ce que la voix sait dire à une borne — kilomètre ou mile —, morceau par
 * morceau. « Mon compte › Voix » montre ces morceaux et en fait le réglage : la
 * phrase affichée et la phrase dite sortent donc du même endroit.
 *
 * « Troisième kilomètre », et non « ce kilomètre » : en courant, on ne compte
 * pas les annonces, et la borne dite par son rang répond d'un coup aux deux
 * questions — où en suis-je, et à quelle allure.
 */
export function milestoneParts({ done, gap = 1, each, elapsed, travelled, planned = 0 }) {
  const mile = units() === 'mi'
  const which = `${capitalize(ordinal(done, mile && ['de', 'es', 'pt'].includes(lang())))} ${mile ? t('mile') : t('kilomètre')}`
  return {
    done,
    which,
    // Deux bornes franchies d'un coup n'ont pas de temps propre à dire.
    lap: gap === 1 && each > 0 ? t('{which} à {v2}.', { which, v2: spoken(each) }) : '',
    pace: t(' Allure moyenne {v1}.', { v1: spoken(elapsed / (travelled / 1000)) }).trim(),
    // L'écart à l'allure visée : la course libre n'en a pas.
    target: gap === 1 ? targetSpeech(each, planned) : '',
    total: t(' {v1} de course.', { v1: capitalize(spokenDuration(elapsed)) }).trim(),
  }
}

/**
 * La phrase entière, selon les réglages. `crossed` : la borne fait partie de
 * celles qu'on veut entendre. L'écart à l'allure visée se dit à chaque borne,
 * même bornes tues : c'est un réglage à part.
 */
export function milestoneSpeech(parts, { lap, pace: average, total, target }, crossed = true) {
  const own = lap && parts.lap
  return [
    crossed && (own || `${parts.which}.`),
    // À la première borne, la moyenne répéterait le temps qu'on vient d'entendre.
    crossed && average && !(own && parts.done === 1) && parts.pace,
    target && parts.target,
    crossed && total && parts.total,
  ].filter(Boolean).join(' ')
}

/** « 24,5 kilomètres-heure ». */
export function spokenSpeed(kmh) {
  if (!Number.isFinite(kmh) || kmh <= 0) return t('inconnue')
  return `${String(Math.round(speedIn(kmh) * 10) / 10).replace('.', dec())} ${units() === 'mi' ? t('miles à l’heure') : t('kilomètres-heure')}`
}

export const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1)

/**
 * Le tour en cours, à `along` mètres du départ sur le parcours prévu.
 *
 * À parts égales pour une boucle répétée ; à la fin de sa première boucle pour
 * un « 8 », dont les deux boucles diffèrent (`lap_distances_m`). Une sortie
 * gardée avant les « 8 » n'a que la longueur moyenne, et se compte comme avant.
 */
export function lapAt(route, along) {
  const laps = route?.laps || 1
  const lengths =
    route?.lap_distances_m?.length === laps
      ? route.lap_distances_m
      : Array(laps).fill(route?.lap_distance_m || route?.distance_m || 1)
  let lap = 1
  let end = 0
  for (let k = 0; k < laps - 1; k += 1) {
    end += lengths[k]
    if (along >= end) lap += 1
  }
  return lap
}
