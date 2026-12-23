/**
 * La demande écrite dans la barre de recherche : « 15 km vallonné sur chemins ».
 * Des règles, sans réseau ni IA, et en français seulement. `readPhrase` rend ce
 * qui a été compris, `patchOf` en fait des réglages, `heardOf` des vignettes.
 *
 * Le doute profite au lieu : « Bois-Colombes » et « route de Colmar » restent des
 * adresses. Un mot qui n'est pas compris n'est jamais deviné : il est rendu dans
 * `pasCompris`, et l'écran le montre.
 */
import { fold } from './engine/geocode'
import { DIRECTIONS, KMH, MAX_CLIMB, MAX_KM, MAX_LAPS, MAX_MIN, MIN_KM, MIN_MIN, RELIEFS, TERRAINS, asSport, clamp, formatDistance } from './FiltersSheet.jsx'
import { minutes } from './runFormat'
import { paceLabel, speedIn, speedLabel, unitLabel } from './units'
import { pace } from './format'
import { t } from './i18n'

const plain = (text) => fold(text).replace(/´/g, "'").replace(/œ/g, 'oe')

const ONES = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, cent: 100 }
const NUMBER_WORDS = Object.keys(ONES).sort((a, b) => b.length - a.length).join('|')
// « vingt-cinq km » → « 25 km » : seulement devant une unité, sinon « rue des Deux-Ponts » perdrait son nom.
const digits = (s) => s.replace(new RegExp(`\\b((?:${NUMBER_WORDS})(?:(?:-| et |-et-| )(?:${NUMBER_WORDS}))*)(?=\\s*(?:km\\b|kilom|bornes?\\b|min\\b|minutes?\\b|h\\b|heures?\\b|tours?\\b|m\\b|metres?\\b))`, 'g'),
  (_, w) => String(w.split(/-et-| et |-| /).reduce((t, x) => t + (ONES[x] ?? 0), 0)))

const STREET = "(?:rue|avenue|av|bd|boulevard|place|chemin|route|allee|impasse|quai|cours|square|sentier|faubourg|passage|voie|foret|parc|bois|lac|etang|col|mont)"
const N = '(\\d+(?:[.,]\\d+)?)', KM = '(?:km|kms|kilometres?|bornes?|k)\\b', DP = "(?:d ?\\+|deniveles?(?: positif)?|montees?|d plus|grimpe\\b)"
const num = (x) => Number(String(x).replace(',', '.'))
const HEADINGS = { nord: 0, 'nord-est': 45, est: 90, 'sud-est': 135, sud: 180, 'sud-ouest': 225, ouest: 270, 'nord-ouest': 315 }
const FILLER = new Set("je j' tu on me m' moi un une des de du d' la le les l' et ou a au aux en sur dans pour par avec sans qui que qu' est c' ce cette ces mon ma mes ton ta veux voudrais aimerais cherche chercher trouve trouver faire fais courir cours boucle boucles parcours itineraire itineraires trajet trajets trace traces tour sortie sorties course courses footing jogging run running petit petite petits grande grand longue long belle beau beaux jolie joli bonne bon environ peu pres plus moins max maximum minimum min stp svp s'il te plait plait aujourd'hui demain matin midi apres-midi soir maintenant autour vers depuis depart partir partant bien tres assez plutot trop pas ne n' ni allure rythme vitesse distance duree temps terrain tout toute tous toutes proche ici chose quelque m km h rien entre y il faut soit propose donne-moi donne montre montre-moi puis passant autre d'une d'un l'heure circuit possible pendant durant".split(' '))

export function readPhrase(phrase) {
  const raw = plain(phrase).trim()
  if (!raw) return { lieuSeul: true }
  // Des coordonnées, une adresse, un nom de voie : c'est un lieu, comme aujourd'hui.
  if (/^-?\d+[.,]\d{3,}\s*[,; ]\s*-?\d+[.,]\d{3,}$/.test(raw)) return { lieuSeul: true }
  if (new RegExp(`^\\d+\\s*(?:bis|ter)?\\s*,?\\s*${STREET}\\b`).test(raw) || new RegExp(`^(?:la |le |l')?${STREET}\\s+(?:d'|de |du |des )`).test(raw)) return { lieuSeul: true }

  let s = ` ${digits(raw)} `
  const r = {}, take = (re, fn) => { let hit = false; s = s.replace(re, (...m) => { const keep = fn(...m); if (keep === false) return m[0]; hit = true; return ' | ' }); return hit }
  const avoid = (k) => { r.eviter = [...new Set([...(r.eviter ?? []), k])] }

  // Une séance : elle se lit à part.
  if (/\d+\s*[x*×]\s*[\d(]|\b\d{2}\s*\/\s*\d{2}\b(?!\s*(?:km|min))|fractionne|\bseance|\bvma\b|echauffement|fartlek|\d+\s*fois\s*\d|\d\s*(?:sec|secondes?)\b|pyramide|\bseuil\b|\br\s*=?\s*\d+\s*'/.test(s)) return { seance: true }

  // Allure et vitesse, avant les distances : « 5 min/km » contient « km ».
  take(/(?:@|allure (?:de )?|a )?\s*(\d{1,2})\s*(?::|'|min|mn)\s*(\d{2})?\s*(?:''|")?\s*(?:min)?\s*(?:\/|au |par |le )\s*(?:km|kilometre)\b/g, (_, m, x) => { r.allure = +m * 60 + +(x ?? 0) })
  take(/(?:@|allure (?:de )?)\s*(\d{1,2})\s*(?::|'|min|mn)\s*(\d{2})?\s*(?:''|")?/g, (_, m, x) => { r.allure = +m * 60 + +(x ?? 0) })
  take(new RegExp(`${N}\\s*km\\s*\\/?\\s*h\\b`, 'g'), (_, v) => { r.vitesse = num(v) })

  // Une allure écrite toute seule : « 5'00 », « à 4:30 ». Entre 2:30 et 9:59 au kilomètre, sinon ce n'en est pas une.
  take(/(?:\ba )?\b(\d)\s*[:']\s*(\d{2})\b(?!\s*(?:h|km))/g, (_, m, x) => { const v = +m * 60 + +x; if (v < 150 || +x > 59) return false; r.allure ??= v })

  // Une route précise à éviter : l'app ne sait pas faire, elle le dira.
  take(new RegExp(`(?:sans|evite[rz]?|en evitant|pas)\\s+(?:passer\\s+)?(?:par\\s+)?(?:la |le |les |l')?${STREET}\\s+(?:de |du |des |d')\\s*[^|,]+`, 'g'), (m) => { r.pasCompris = [m.trim()] })
  // Aller-retour, huit.
  take(/\baller[- ]retour\b/g, () => { r.forme = 'ar' })
  take(/\ben (?:huit|8)\b/g, () => { r.forme = 'huit' })

  // Un rayon de recherche n'est pas une distance à courir.
  take(new RegExp(`(?:dans )?(?:un |le )?(?:perimetre|rayon) (?:de )?${N}\\s*${KM}`, 'g'), (_, v) => { r.rayon = num(v) })

  // Montée chiffrée.
  take(new RegExp(`(?:entre |de )?(\\d+)\\s*m?\\s*(?:et|a|-)\\s*(\\d+)\\s*(?:m|metres?)?\\s*(?:de |d')?${DP}`, 'g'), (_, a, b) => { r.dplusMin = +a; r.dplusMax = +b })
  take(new RegExp(`\\b(?:max(?:imum)?|moins de|pas plus de|jusqu'a)\\s*(\\d+)\\s*(?:m|metres?)?\\s*(?:de |d')?${DP}(?:\\s*max(?:imum)?)?`, 'g'), (_, a) => { r.dplusMax = +a })
  take(new RegExp(`\\b(?:au moins|min(?:imum)?|plus de)\\s*(\\d+)\\s*(?:m|metres?)?\\s*(?:de |d')?${DP}`, 'g'), (_, a) => { r.dplusMin = +a })
  take(new RegExp(`(\\d+)\\s*(?:m|metres?)?\\s*(?:de |d')?${DP}`, 'g'), (_, a) => { r.dplus = +a })
  take(/(?:d ?\+|denivele)\s*(?:de |:|=)?\s*(\d+)\s*(?:m\b|metres?)?/g, (_, a) => { r.dplus = +a })

  // Une heure de départ n'est pas une durée : « à 7h ».
  take(/(?:demain |ce |le )?(?:matin |soir )?\b(?:a|vers) (\d{1,2})\s*h(?:eures?)?\s*(\d{2})?(?![a-z\d])/g, (m) => { (r.pasCompris ??= []).push(m.trim()) })

  // Tours, puis distances.
  take(/(\d+(?:[.,]\d+)?)\s*miles?\b/g, (_, v) => { r.km = Math.round(num(v) * 16093.44) / 10000 })
  take(new RegExp(`(\\d+)\\s*tours? de\\s*${N}\\s*${KM}`, 'g'), (_, n, v) => { r.tours = +n; r.km = +n * num(v) })
  take(/(\d+)\s*tours?\b/g, (_, n) => { r.tours = +n })
  take(new RegExp(`(?:entre |de )?${N}\\s*(?:km)?\\s*(?:et|a|-|\\/)\\s*${N}\\s*${KM}`, 'g'), (_, a, b) => { r.kmMin = num(a); r.kmMax = num(b) })
  take(new RegExp(`\\b(?:max(?:imum)?|moins de|pas plus de)\\s*${N}\\s*${KM}|${N}\\s*${KM}\\s*max(?:imum)?`, 'g'), (_, a, b) => { r.kmMax = num(a ?? b) })
  take(new RegExp(`\\b(?:au moins|min(?:imum)?|plus de)\\s*${N}\\s*${KM}`, 'g'), (_, a) => { r.kmMin = num(a) })
  take(new RegExp(`${N}\\s*${KM}\\s*et demie?\\b`, 'g'), (_, a) => { r.km ??= num(a) + 0.5 })
  take(new RegExp(`${N}\\s*${KM}`, 'g'), (_, a) => { r.km ??= num(a) })
  take(/\bsemi(?:-| )?(?:marathon)?\b/g, () => { r.km ??= 21.0975 })
  take(/\bmarathon\b/g, () => { r.km ??= 42.195 })
  if (r.km) take(/(?:avec |et |\+ ?)(\d{2,4})\s*(?:m|metres?)\b/g, (_, a) => { r.dplus ??= +a })

  // Durées.
  take(/(\d+)\s*h(?:eures?)?\s*et demie\b/g, (_, h) => { r.min = +h * 60 + 30 })
  take(/(\d+)\s*h(?:eures?)?\s*et quart\b/g, (_, h) => { r.min = +h * 60 + 15 })
  take(/(\d+)\s*h(?:eures?)?\s*(\d{1,2})?(?:\s*(?:min(?:utes?)?|mn))?(?![a-z])/g, (_, h, m) => { r.min = +h * 60 + +(m ?? 0) })
  take(/(?:trois|3)\s*quarts? d'heure/g, () => { r.min = 45 })
  take(/(?:une )?demi(?:e)?[- ]heure/g, () => { r.min = 30 })
  take(/(\d+)\s*(?:min(?:utes?)?|mn|')(?![a-z])/g, (_, m) => { r.min = +m })

  // Relief en said : la négation d'abord.
  const COTE = "(?:deniveles?|d ?\\+|cotes?|montees?|relief|bosses?|grimpettes?)"
  take(new RegExp(`(?:legerement |un peu |assez )?vallonnee?s?|un peu de ${COTE}`, 'g'), () => { r.relief = 'rolling' })
  take(/\b(?:ni|pas) (?:trop )?(?:plate?s?|dure?s?|difficiles?|faciles?)\b/g, (m) => { (r.pasCompris ??= []).push(m.trim()) })
  take(new RegExp(`(?:tres peu|peu|pas trop|pas|sans|aucune?|zero|le moins|moins|minimum)\\s+(?:trop\\s+)?(?:de |d')?${COTE}\\b`, 'g'), () => { r.relief = 'flat' })
  take(/(?:tout |bien |tres |plutot |a )?\bplate?s?\b|sans monter|qui ne monte pas/g, () => { r.relief = 'flat' })
  take(new RegExp(`(?:beaucoup|plein|maximum|max|un max|gros|grosses?) (?:de |d')?(?:cotes|montees?|denivele)|(?:avec |en )?(?:des |du |de la )(?:cotes|montees?|denivele)\\b|\\bcotes\\b|(?:qui|ca) (?:monte|grimpe)(?: bien| fort)?|montagneu(?:x|se)`, 'g'), () => { r.relief ??= 'hilly' })

  // Sol : la négation d'abord.
  const ROUTE = '(?:routes?|goudron(?:nee?s?)?|bitume|asphalte|macadam)', CHEMIN = '(?:chemins?|sentiers?|trail|sous-bois|forets?|bois|nature|terre)'
  take(/(?:sans|pas de|evite[rz]?|loin d|hors d)(?:es)?\s+(?:la |les |des |de )?(?:(?:grande?s?|grosses?) (?:routes?|axes?)|routes? (?:rapides?|nationales?|departementales?|frequentees?)|nationales?|departementales?)/g, () => { r.sur = true })
  take(/moitie (?:route|goudron|bitume)s?,? (?:et )?moitie (?:chemin|sentier|foret)s?|moitie (?:chemin|sentier|foret)s?,? (?:et )?moitie (?:route|goudron|bitume)s?|(?:route|goudron|bitume)s? (?:et|\+) (?:chemin|sentier)s?|(?:chemin|sentier)s? (?:et|\+) (?:route|goudron|bitume)s?/g, () => { r.sol = 'mixed' })
  take(new RegExp(`(?:sans|pas de|evite[rz]?|hors|minimum de|min de|peu de|moins de|le moins de)\\s+(?:la |les |des |de )?${ROUTE}`, 'g'), () => { r.sol = 'trail' })
  take(new RegExp(`(?:sans|pas de|evite[rz]?)\\s+(?:la |les |des |de )?(?:${CHEMIN}|boue|cailloux)`, 'g'), () => { r.sol = 'road' })
  take(/\bmixte\b/g, () => { r.sol = 'mixed' })
  take(new RegExp(`(?:(?:maximum|max|beaucoup|plein|surtout|uniquement|que) )?(?:de |des |du )?(?:sur |en |dans |par )?(?:la |les |des |du |le )?\\b${CHEMIN}\\b`, 'g'), () => { r.sol ??= 'trail' })
  take(new RegExp(`(?:sur |en |du |tout )?(?:la |le |les )?\\b${ROUTE}\\b|en ville`, 'g'), () => { r.sol ??= 'road' })

  // Sécurité, évitements, moment, sport, direction.
  take(/(?:note[e]? |que des |uniquement )a\b(?! )|\bnotee?s? a\b/g, () => { r.note = 'A' })
  take(/securisee?s?|(?:en )?securite|\bsure?s?\b|(?:sans|loin des|pas de|peu de) (?:voitures?|circulation|trafic)|loin du trafic|tranquilles?|\bcalmes?\b/g, () => { r.sur = true })
  take(/(?:sans|pas d'|ni|evite[rz]?)\s*(?:les |d')?escaliers?/g, () => avoid('steps'))
  take(/(?:sans|pas de|ni|evite[rz]?)\s*(?:les )?feux?(?: rouges?| tricolores?)?/g, () => avoid('lights'))
  take(/(?:bien )?eclairee?s?|(?:avec )?(?:des |de l')?(?:lampadaires?|eclairage|reverberes?)/g, () => avoid('unlit'))
  take(/ce soir|(?:de|la) nuit|nocturne/g, () => { r.nuit = true })
  take(/(?:que je n'ai )?jamais (?:courue?s?|faite?s?|vue?s?)|\bnouve(?:au|lle)s?\b|inedite?s?|que je ne connais pas/g, () => avoid('known'))
  take(/(?:a |en |du )?(?:velo|vtt|cyclo|gravel)\b/g, () => { r.sport = 'bike' })
  take(/(?:vers|au|cote|plein|direction)\s+(?:le |l')?(nord-est|nord-ouest|sud-est|sud-ouest|nord|sud|est|ouest)\b/g, (_, c) => { r.cap = HEADINGS[c] })
  take(/(?:autour de |pres de |depuis |de |a partir de |au depart de )?(?:chez moi|ma position|la maison|mon domicile|\bici\b)|autour de moi/g, () => { r.ici = true })

  // Ce qui left : un lieu annoncé par une préposition, ou des said que personne n'a compris.
  const measured = ['km', 'kmMin', 'kmMax', 'min', 'dplus', 'dplusMin', 'dplusMax', 'allure', 'vitesse', 'tours'].some((k) => k in r)
  const said = Object.keys(r).length > 0, asks = /\b(?:boucle|parcours|itineraire|trajet|sortie|footing|jogging|course|courir)\b/.test(raw)
  const tidy = (x) => x.replace(/\|/g, ' ').replace(/[,;.!?]/g, ' ').replace(/\s+/g, ' ').trim()
  const named = (x) => tidy(x).split(/\s+(?:et|puis)\s+|\s*,\s*/).map((y) => y.replace(/^(?:l'|la |le |les )/, '').trim()).filter((y) => y && !y.split(' ').every((w) => FILLER.has(w)))
  if (measured || said || asks || /\b(?:aller|rejoindre)\s+(?:a|au|aux|jusqu)|\bjusqu'|^ (?:aller |courir )?(?:de|depuis) \D+ (?:a|au|aux|jusqu'\S+) /.test(s)) {
    take(/^ (?:aller |courir )?(?:de |depuis )(?:la |le |l'|les )?([^|\d]+?) (?:a|au|aux|jusqu'(?:a|au|aux)) ([^|]+)/g, (_, a, b) => { const x = named(a), y = named(b); if (!x.length || !y.length) return false; r.lieu = x[0]; r.vers = y[0] })
    take(/(?:en passant par|qui passe par|passant par|passer par|\bvia)\s+([^|]+)/g, (_, x) => { const l = named(x); if (!l.length) return false; r.par = l })
    take(/\bentre (?:la |le |l'|les )?([^|\d]+? et [^|]+)/g, (_, x) => { const l = named(x); if (l.length < 2) return false; r.par = l })
    take(/(?:jusqu'(?:a|au|aux)|(?:pour )?(?:aller|rejoindre)(?: a| au| aux)?)\s+([^|]+)/g, (_, x) => { const l = named(x); if (!l.length) return false; r.vers = l[0] })
    take(/(?:(?:autour|pres|au depart|a partir|partir|partant) d(?:e |u |')|\bdepuis |\b(?:a|au|aux) (?!bord\b|milieu\b|calme\b|pied\b|frais\b|soleil\b|bout\b|fil\b|coeur\b))\s*([^|]+)/g, (_, x) => { const l = named(x); if (!l.length || !(measured || asks)) return false; r.lieu = l[0] })
  }
  const left = tidy(s).split(' ').map((w) => w.replace(/^(?:l'|d'|j'|n'|m'|s'|qu')/, '')).filter((w) => w && w.length > 1 && !FILLER.has(w) && !/^[-+/]+$/.test(w))
  // Rien d'exploitable, ou un seul mot du dictionnaire dans un nom tidy (« Bois-Colombes ») : c'est un lieu.
  if (!Object.keys(r).length || (left.length && !measured && !asks && !r.vers)) return { lieuSeul: true }
  if (left.length) r.pasCompris = [...(r.pasCompris ?? []), ...left]
  return r
}

// « 12 km maximum » ne veut pas dire 2 km : l'écart cherché va jusqu'à un cinquième en dessous, ou au-dessus.
const SPREAD = 0.2

/** « 10 km en 50 minutes » : le temps au kilomètre que ça donne, ou `null` si personne ne court ainsi. */
function paceOf({ km, min, allure, vitesse }, sport = 'run') {
  if (!km || !min || allure || vitesse) return null
  const speed = (km * 60) / min
  return speed >= KMH[sport][0] && speed <= KMH[sport][1] ? Math.round((min * 60) / km) : null
}

/** Les réglages que la phrase change, et eux seuls. */
export function patchOf(read, params) {
  const out = {}
  const sport = read.sport ?? params.sport
  if (read.sport) Object.assign(out, asSport(params, read.sport))
  const km = (v) => clamp(v, MIN_KM, MAX_KM[sport])
  if (read.km != null) {
    Object.assign(out, { mode: 'distance', distance_km: km(read.km), precise: read.km === 21.0975 || read.km === 42.195, range_km: null })
  } else if (read.kmMin != null || read.kmMax != null) {
    const low = km(read.kmMin ?? read.kmMax * (1 - SPREAD))
    const high = km(read.kmMax ?? read.kmMin * (1 + SPREAD))
    Object.assign(out, { mode: 'distance', distance_km: (low + high) / 2, precise: false, range_km: [low, high] })
  } else if (read.min != null) {
    Object.assign(out, { mode: 'duration', duration_min: clamp(read.min, MIN_MIN, MAX_MIN) })
  }
  if (read.relief) Object.assign(out, { elevation: read.relief, climb_m: null, climb_most: false })
  const climb = read.dplus ?? (read.dplusMin != null && read.dplusMax != null ? (read.dplusMin + read.dplusMax) / 2 : read.dplusMin)
  if (climb != null) Object.assign(out, { climb_m: Math.min(MAX_CLIMB, Math.round(climb)), climb_most: false })
  else if (read.dplusMax != null) Object.assign(out, { climb_m: Math.min(MAX_CLIMB, read.dplusMax), climb_most: true })
  if (read.sol) out.surface = read.sol
  const held = paceOf(read, sport)
  const allure = read.allure ?? (sport === 'run' ? held : null)
  const vitesse = read.vitesse ? clamp(read.vitesse, ...KMH[sport]) : sport === 'bike' && held ? 3600 / held : null
  if (allure) Object.assign(out, { pace_sec_per_km: allure, speedUnit: 'pace', pace_auto: false })
  if (vitesse) Object.assign(out, { speed_kmh: vitesse, speedUnit: 'speed', ...(sport === 'run' ? { pace_auto: false } : {}) })
  if (read.tours) Object.assign(out, { form: 'laps', laps: clamp(read.tours, 2, MAX_LAPS) })
  if (read.forme === 'huit') out.form = 'eight'
  if (read.sur) Object.assign(out, { safety: params.safety === 'strict' ? 'strict' : 'safe', carfree: true })
  if (read.note === 'A') out.safety = 'strict'
  if (read.eviter) out.avoid = [...new Set([...(params.avoid ?? []), ...read.eviter])]
  if (read.nuit) out.time_of_day = 'night'
  if (read.cap != null) out.direction = DIRECTIONS.find((d) => d.deg === read.cap)?.key ?? 'auto'
  return out
}

const REFUSED = { steps: ['stairs', 'Sans escaliers'], lights: ['lights', 'Sans feux'], unlit: ['moon', 'Rues éclairées'], known: ['history', 'Jamais courues'] }

/**
 * Une vignette par idée : `{ kind, keys, … }`. `keys` sont les champs de la
 * lecture qu'elle porte, ceux que sa croix enlève (`without`). `sport` : celui
 * de l'accueil, quand la phrase n'en dit rien.
 */
export function heardOf(read, sport = 'run') {
  const out = []
  const doing = read.sport ?? sport
  const add = (kind, keys, rest) => out.push({ kind, keys, ...rest })
  if (read.sport) add('sport', ['sport'], { icon: 'bike', label: t('Vélo') })
  const lengths = ['km', 'kmMin', 'kmMax']
  const asked = patchOf(read, { sport, avoid: [] })
  const held = paceOf(read, doing)
  if (lengths.some((k) => read[k] != null)) {
    const value = asked.range_km ? asked.range_km.map(formatDistance).join('–') : formatDistance(asked.distance_km)
    add('length', lengths, { value, unit: unitLabel(), label: t('Distance') })
  } else if (read.min != null) add('length', ['min'], { value: minutes(asked.duration_min), label: t('Durée') })
  if (read.sol) add('ground', ['sol'], { value: read.sol, label: t(TERRAINS[doing].find((x) => x.key === read.sol).label) })
  if (asked.climb_m != null) add('climb', ['dplus', 'dplusMin', 'dplusMax', 'relief'], { value: asked.climb_m, unit: 'm', label: asked.climb_most ? t('de montée au plus') : t('de montée') })
  else if (read.relief) add('relief', ['relief'], { value: read.relief, label: t(RELIEFS.find((x) => x.key === read.relief).label) })
  if (read.allure) add('pace', ['allure'], { value: pace(read.allure), label: paceLabel() })
  if (read.vitesse || (held && doing === 'bike')) add('pace', [read.vitesse ? 'vitesse' : 'min'], { value: Math.round(speedIn(asked.speed_kmh) * 10) / 10, label: speedLabel() })
  else if (held) add('pace', ['min'], { value: pace(held), label: paceLabel() })
  if (read.tours) add('form', ['tours'], { icon: 'repeat', label: t('{n} tours', { n: asked.laps }) })
  if (read.forme === 'huit') add('form', ['forme'], { icon: 'repeat', label: t('Deux boucles') })
  if (read.note) add('safety', ['note'], { icon: 'shield', label: t('Note A') })
  if (read.sur) add('safety', ['sur'], { icon: 'shield', label: t('Loin des voitures') })
  for (const key of read.eviter ?? []) add('avoid', ['eviter'], { value: key, icon: REFUSED[key][0], label: t(REFUSED[key][1]) })
  if (read.nuit) add('night', ['nuit'], { icon: 'moon', label: t('De nuit') })
  if (read.cap != null) add('direction', ['cap'], { icon: 'compass', label: t(DIRECTIONS.find((d) => d.deg === read.cap)?.title ?? '') })
  if (read.ici) add('place', ['ici'], { icon: 'locate', label: t('Ma position') })
  if (read.lieu) add('place', ['lieu'], { icon: 'pin', label: capital(read.lieu) })
  for (const name of read.par ?? []) add('stop', ['par'], { icon: 'via', value: name, label: capital(name) })
  if (read.vers) add('goal', ['vers', ...(read.forme === 'ar' ? ['forme'] : [])], { icon: 'flag', label: capital(read.vers) })
  // Un aller-retour demande une arrivée, et l'app ne cherche pas dans un rayon : dit, pas oublié.
  if (read.forme === 'ar' && !read.vers) add('lost', ['forme'], { label: t('aller-retour') })
  if (read.rayon) add('lost', ['rayon'], { label: t('à moins de {n} km', { n: read.rayon }) })
  if (read.min != null && !held && lengths.some((k) => read[k] != null)) add('lost', ['min'], { label: minutes(read.min) })
  for (const word of read.pasCompris ?? []) add('lost', ['pasCompris'], { value: word, label: word })
  return out
}

const capital = (name) => name.replace(/(^|[\s-])(?!(?:de|du|des|la|le|les|en|sur|et)\b)(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase()).replace(/^\p{L}/u, (c) => c.toUpperCase())

/** La lecture sans cette vignette. Dans une liste, seul son mot s'en va. */
export function without(read, heard) {
  const out = { ...read }
  for (const key of heard.keys) {
    const rest = Array.isArray(out[key]) ? out[key].filter((v) => v !== heard.value) : []
    if (rest.length) out[key] = rest
    else delete out[key]
  }
  return out
}
