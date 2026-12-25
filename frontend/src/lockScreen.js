// Ce que le téléphone montre d'une sortie sans ouvrir l'app : l'écran verrouillé
// et la Dynamic Island d'iOS, la notification d'Android.
//
// Le même bloc qu'en course — un bandeau, les kilomètres, deux chiffres, la ligne
// du parcours —, pour ne rien réapprendre. Tout est écrit ici, dans la langue et
// les unités de l'app ; la partie native (`ios-overlay/live-activity/`,
// `LiveActivityPlugin.java`) ne fait que dessiner.

import { km, pace } from './format'
import { clockTime, minutes, roundedDistance, speed } from './runFormat'
import { asksEnd } from './arrival'
import { liveTile, tileKeys } from './RunPanel.jsx'
import { watchList } from './stretches'
import { simplify } from './trail'
import { paceLabel, speedLabel, unitLabel, unitM } from './units'

import { t, tn } from './i18n'
import { turnPlace } from './stepText'
// En dessous de cette distance parcourue, l'allure réelle ne dit encore rien :
// le premier kilomètre part d'un feu rouge ou d'un lacet à renouer. On se fie à
// l'allure prévue par le parcours jusque-là.
const MEASURED_AFTER_M = 400
const MEASURED_AFTER_S = 120

// Allure par défaut, en secondes par mètre, si le parcours n'en dit rien :
// 6 min 30 au kilomètre.
const DEFAULT_PACE = 0.39

// Sans nouvelles de l'app pendant trois minutes, l'écran verrouillé dit « Guidage
// arrêté » (`LiveActivityPlugin.swift`) : un signe de vie part donc chaque minute,
// même arrêté à un feu où aucun chiffre ne bouge.
const ALIVE_MS = 60_000

// Une route passante ne cache pas un virage plus proche que ça.
const TURN_FIRST_M = 100

// iOS refuse un état de plus de quatre kilo-octets : la boucle de l'arrivée tient
// en soixante points.
const SHAPE_POINTS = 60

/**
 * Les mots que la partie native écrit elle-même : les boutons, et ce qu'elle dit
 * quand l'app s'est tue et ne peut plus rien lui envoyer.
 */
export const lockScreenWords = (guided = true) => ({
  pause: t('Pause'),
  resume: t('Reprendre'),
  stopped: guided ? t('Guidage arrêté') : t('Suivi arrêté'),
  reopen: t('ouvre Lacet pour reprendre'),
})

/**
 * Secondes par mètre pour estimer l'arrivée.
 *
 * L'allure réelle dès qu'elle a un sens, l'allure prévue avant : afficher une
 * arrivée dans quatre heures parce qu'on a attendu au premier passage piéton
 * ferait douter de tout le reste.
 */
export function paceEstimate({ route, travelled, elapsedS }) {
  if (travelled >= MEASURED_AFTER_M && elapsedS >= MEASURED_AFTER_S) return elapsedS / travelled
  if (route?.duration_s > 0 && route?.distance_m > 0) return route.duration_s / route.distance_m
  return DEFAULT_PACE
}

/** Le bandeau : un seul message, le plus urgent, dans l'ordre de `RunBanner.jsx`. */
function banner({ route, step, left, offRoute, missed, coming, rerouting, over, paused, gps, road, drill }) {
  if (rerouting) return { tone: 'dark', glyph: 'reroute', title: t('Nouveau chemin'), line: t('continue, il arrive') }
  if (asksEnd(paused)) return { tone: 'blue', glyph: 'finish', title: t('Tu as fini ?'), line: t('Le chrono est en pause') }
  if (paused) return { tone: 'dark', glyph: 'pause', title: paused === 'auto' ? t('Pause automatique') : t('En pause'), line: '' }
  if (over) return { tone: 'blue', glyph: 'finish', title: over === 'passed' ? t('C’était là') : t('Arrivée'), line: t('Le chrono tourne encore') }
  if (drill?.phase === 'work') {
    return {
      tone: drill.tone === 'fast' ? 'blue' : 'dark',
      glyph: 'free',
      title: [drill.word, drill.what].filter(Boolean).join(', '),
      line: `${t('{i} sur {n}', { i: drill.index, n: drill.count })}, ${drill.next}`,
    }
  }
  if (gps === 'lost') {
    return { tone: 'dark', glyph: 'gps', title: t('GPS perdu'), line: route ? t('le guidage reprendra seul') : t('la distance reprendra seule') }
  }
  if (!route) return { tone: 'none', glyph: 'free', title: '', line: '' }
  if (offRoute && missed) return { tone: 'warn', glyph: 'uturn', title: t('Demi-tour'), line: t('ton virage est juste derrière') }
  if (offRoute) {
    return { tone: 'warn', glyph: 'stray', title: t('Hors parcours'), line: coming ? t('un nouveau chemin arrive') : t('reviens sur la ligne bleue') }
  }
  // Le virage passe devant dès qu'il approche : il faut le prendre.
  if (road && !(step?.imminent || step?.remaining < TURN_FIRST_M)) {
    return { tone: 'warn', glyph: 'stray', title: t('Route passante'), line: t('sur {m}', { m: roundedDistance(road.length_m) }) }
  }
  if (!step) {
    return left < 30
      ? { tone: 'blue', glyph: 'finish', title: t('Arrivée'), line: '' }
      : { tone: 'blue', glyph: 'straight', title: t('Suis la ligne bleue'), line: '' }
  }
  // « Maintenant » en même temps que la voix, quand l'écran de course le sait.
  const now = step.imminent ?? step.remaining < 20
  const distance = `${gps === 'about' ? '≈ ' : ''}${roundedDistance(step.remaining)}`
  return {
    tone: 'blue',
    glyph: step.step.turn || 'straight',
    title: now ? t('Maintenant') : distance,
    now,
    // Deux virages rapprochés se lisent ensemble : le second serait sinon affiché
    // une fois le premier pris, quand il n'est déjà plus temps de se placer.
    line: [turnPlace(step.step), step.then].filter(Boolean).join(', '),
  }
}

const UNITS = { elapsed: () => '', time: () => '', pace: paceLabel, avgPace: paceLabel, speed: speedLabel }

/** Les deux chiffres à droite des kilomètres : ceux choisis dans « Écran de course ». */
function figures({ tiles, sport, travelled, elapsedS, remaining }) {
  const state = { distance: travelled, elapsed: elapsedS }
  const moving = travelled > 50 ? elapsedS / (travelled / 1000) : 0
  return tileKeys(tiles, { bike: sport === 'bike', remaining }).map((key) => {
    const { value, label } = liveTile(key, { state, moving, remaining })
    return { value, unit: UNITS[key]?.() ?? label, ...(key === 'elapsed' && { clock: true }) }
  })
}

// Les passages d'un parcours ne changent pas : relus à chaque relevé du GPS, ils
// coûteraient un parcours de toutes ses rues par seconde.
const passages = new WeakMap()
function passagesOf(route, sport) {
  if (!passages.has(route)) passages.set(route, watchList(route, sport).passages)
  return passages.get(route)
}

const share = (value) => Math.round(Math.min(1, Math.max(0, value)) * 1000) / 1000

/**
 * L'état complet à montrer.
 *
 * `step` est la consigne à venir telle que la rend `nextInstruction` —
 * `{ step, remaining }` —, complétée par l'écran de course de `imminent` (le
 * moment où la voix dit « maintenant ») et de `then` (la manœuvre d'après,
 * quand elle suit de près) ; ou `null` quand il n'y a plus de consigne.
 *
 * `route` : `null` en course libre. `missed`, `coming` : hors du parcours, le
 * virage raté est juste derrière ; un nouveau chemin se prépare. `gps` : `'lost'`,
 * ou `'about'` quand la place est supposée. `drill` : la séance en cours (`workoutRun.js`).
 *
 * Dans `left` et `right`, ce qui est entre étoiles s'écrit en gras.
 */
export function lockScreenState({
  route, sport = 'run', step = null, along, travelled, elapsedS, tiles = null, oneWay = false,
  offRoute = false, missed = false, coming = false, rerouting = false, over = null, paused = null, gps = null, road = null,
  fromStart = null, startedAt = null, drill = null, now = Date.now(),
}) {
  const done = along ?? travelled
  // Une séance passe et repasse au même endroit : elle compte elle-même ce qu'il lui reste.
  const drilling = drill && drill.phase !== 'home'
  const working = drill?.phase === 'work'
  const left = drilling ? drill.leftM : Math.max(0, (route?.distance_m || 0) - done)
  const leftS = drilling ? drill.leftS : left * paceEstimate({ route, travelled, elapsedS })
  // Sur toute la sortie, détours compris : après un recalcul, `along` repart de zéro.
  const total = travelled + left
  const asked = drill?.bars.reduce((sum, b) => sum + b.s, 0)
  const at = (m) => (total > 0 ? share((travelled + m - done) / total) : 0)
  const far = `${km(travelled, 1)} ${unitLabel()}`
  const { now: turning, ...top } = banner({ route, step, left, offRoute, missed, coming, rerouting, over, paused, gps, road, drill })

  return {
    ...top,
    // Dans la Dynamic Island repliée : le virage, l'alerte, sinon les kilomètres.
    // « Maintenant » n'y tient pas : elle n'a que cinquante points de large.
    short: working && !paused && !over ? `${drill.index}/${drill.count}` : top.tone === 'warn' ? '!' : turning ? t('Ici') : top.tone === 'blue' && step && !over ? top.title : far,
    km: km(travelled, travelled >= 100 * unitM() ? 1 : 2),
    unit: unitLabel(),
    figures: figures({ tiles, sport, travelled, elapsedS, remaining: route ? left : null }),
    // Le chrono défile seul sur l'écran verrouillé, depuis ce point de départ.
    since: Math.round(now - elapsedS * 1000),
    left: working
      ? again(drill.again)
      : route
      ? `${t('Encore')} *${km(left, 1)} ${unitLabel()}*, *${minutes(Math.round(leftS / 60))}*`
      : fromStart === null ? '' : t('À {v1} du départ', { v1: `*${km(fromStart, 1)} ${unitLabel()}*` }),
    right: route
      ? `${oneWay ? t('Arrivée') : t('Retour à')} *${clockTime(now + leftS * 1000)}*`
      : startedAt === null ? '' : `${t('Départ')} *${clockTime(startedAt)}*`,
    progress: drill ? share(drill.now / asked) : route ? at(done) : 1,
    watch: route && !drilling
      ? passagesOf(route, sport)
          .filter((p) => p.from_m + p.length_m > done)
          .map((p) => ({ from: at(Math.max(p.from_m, done)), to: at(p.from_m + p.length_m), red: p.kind === 'route' }))
      : [],
    ticks: route ? [] : kmTicks(travelled),
    paused: Boolean(paused),
    done: false,
  }
}

/** « Encore *5 fois* » : ce qu'il reste d'une séance. */
const again = (n) => (n ? `${t('Encore')} *${tn('{n} fois', '{n} fois', n, { n })}*` : t('C’est la dernière'))

/** En course libre, un cran par kilomètre ; au-delà de vingt, un sur cinq, sinon ils se touchent. */
function kmTicks(travelled) {
  const count = Math.floor(travelled / unitM())
  const every = count > 20 ? 5 : 1
  return Array.from({ length: Math.floor(count / every) }, (_, i) => share(((i + 1) * every * unitM()) / travelled))
}

/**
 * La boucle courue, en points `x, y, x, y…` dans un carré de cent, le nord en haut.
 * Le tracé garde ses proportions, et se pose au milieu.
 */
function shapeOf(trail) {
  if (!(trail?.length > 1)) return []
  let points = trail
  for (let tolerance = 10; points.length > SHAPE_POINTS; tolerance *= 1.6) points = simplify(trail, tolerance)
  const shrink = Math.cos((points[0][1] * Math.PI) / 180)
  const flat = points.map(([lon, lat]) => [lon * shrink, -lat])
  const [xs, ys] = [flat.map((p) => p[0]), flat.map((p) => p[1])]
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)]
  const [w, h] = [Math.max(...xs) - x0, Math.max(...ys) - y0]
  const size = Math.max(w, h)
  if (!size) return []
  return flat.flatMap(([x, y]) => [((x - x0 + (size - w) / 2) / size) * 100, ((y - y0 + (size - h) / 2) / size) * 100].map(Math.round))
}

/**
 * Le dernier état : le bilan et la boucle dessinée, laissés un quart d'heure
 * (`LiveActivityPlugin.end`). On range le téléphone en arrivant ; c'est en le
 * rallumant qu'on veut lire son temps.
 */
export function finishedState({ distanceM, elapsedS, climbM = null, trail = null, bike = false }) {
  const perKm = distanceM > 100 ? elapsedS / (distanceM / 1000) : 0
  const { value } = liveTile('elapsed', { state: { elapsed: elapsedS } })
  return {
    tone: 'none',
    glyph: 'finish',
    title: `${km(distanceM, 2)} ${unitLabel()}`,
    line: '',
    short: `${km(distanceM, 1)} ${unitLabel()}`,
    km: km(distanceM, 2),
    unit: unitLabel(),
    figures: [
      { value, unit: t('temps') },
      bike ? { value: speed(distanceM, elapsedS), unit: speedLabel() } : { value: pace(perKm), unit: t('par {unit}', { unit: unitLabel() }) },
      ...(climbM === null ? [] : [{ value: `+${Math.round(climbM)} m`, unit: t('montée') }]),
    ],
    shape: shapeOf(trail),
    progress: 1,
    paused: false,
    done: true,
  }
}

/**
 * Le délai entre deux mises à jour, d'après la distance au virage.
 *
 * Tout près, la distance affichée suit le pas : cinq secondes de retard, c'est
 * quinze mètres à pied, et le virage déjà passé à vélo. Plus loin, chaque mise à
 * jour réveille l'écran verrouillé pour un chiffre que personne ne lit encore :
 * en ville, il y a toujours un virage à moins de 250 m, et l'écran se
 * redessinait presque à chaque relevé du GPS.
 */
export function refreshEvery(remaining) {
  if (remaining < 100) return 1000
  return remaining < 250 ? 4000 : 15_000
}

/** Ce qui ne peut pas attendre : une autre consigne, une pause, un écart, « Maintenant ». */
const urgent = ({ tone, glyph, title, line, paused }) => JSON.stringify([tone, glyph, line, paused, /^\D*\d/.test(title) ? '' : title])

/** Ce qui se lit, sans le chrono : il défile seul. */
const read = ({ since, figures: shown, ...rest }) => JSON.stringify([rest, shown?.filter((f) => !f.clock)])

/**
 * Faut-il mettre l'écran à jour ?
 *
 * Tout de suite quand la consigne change, quand il faut tourner maintenant ou
 * qu'on sort du tracé — c'est ce qu'on vient y lire. Sinon au plus toutes les
 * `minMs` : la distance au virage bouge à chaque relevé, et réveiller
 * l'affichage à chaque seconde coûterait de la batterie pour un chiffre que
 * personne ne regarde. L'écran de course raccourcit ce délai à l'approche d'un
 * virage, là où le chiffre compte.
 */
export function shouldRefresh(previous, next, elapsedMs, minMs = 5000) {
  if (!previous || urgent(previous) !== urgent(next) || elapsedMs >= ALIVE_MS) return true
  return elapsedMs >= minMs && read(previous) !== read(next)
}
