// La séance pendant qu'on la court : quand changer, quand se retourner, quand
// rentrer.
//
// Trois temps. L'aller : le guidage ordinaire. La séance : on va et vient sur le
// bon chemin, et le guidage ordinaire n'y comprendrait rien — « Tu reviens sur
// tes pas » —, alors c'est ce module qui parle. Le retour : le tracé repart de là
// où l'on est (`homeRoute`), et le guidage ordinaire reprend.
//
// Ce module ne connaît ni la voix ni l'écran : `step` rend des phrases à dire,
// `view` de quoi dessiner. Le temps est celui du chrono, pauses déduites.

import { layOut, paceOf, partLengths } from './engine/workoutParts'
import { spliceRoute } from './detour'
import { distanceWords } from './guidance'
import { buildTrack, locate } from './routeTracker'
import { duration } from './format'
import { lineBetween } from './stretches'
import { spoken } from './runFormat'
import { friezeOfRoute, partWords } from './workouts'
import { t, tn } from './i18n'

const WORDS = {
  walk: { fast: 'Cours', slow: 'Marche' },
  fast: { fast: 'Vite', slow: 'Doucement' },
  hill: { fast: 'Monte', slow: 'Redescends' },
}
// La séance commence à ce point du bon chemin : le GPS n'est pas au mètre.
const BEGIN_M = 5
const SOON_M = 100
// Prévenu dix secondes avant d'accélérer, si l'on souffle assez longtemps pour ça.
const READY_S = 10
const READY_FROM_S = 30
// Au bout du chemin en pleine partie rapide : se retourner avant la rue.
const EDGE_M = 6
// Au pied de la côte. Et si le GPS ne le voit pas, une fois et demie la montée suffit.
const FOOT_M = 8
// Reculer d'autant sur le chemin, c'est s'être retourné ; en deçà, le GPS tremble.
const BACK_M = 12
// D'un relevé à l'autre, on ne cherche pas plus loin : le chemin peut serpenter.
const REACH_M = 60
// Une partie plus courte n'apprend rien sur l'allure.
const LEARN_S = 15
// La place qu'on laisse aux parties rapides en les replaçant.
const ROOM = 1.05

/** « 1 minute 30 », « 45 secondes », « 400 mètres » : une partie, dite, avec l'allure qu'on s'est donnée. */
const partSpeech = (p) => (p.pace ? `${sizeSpeech(p)}, ${t('allure {v1}', { v1: spoken(p.pace) })}` : sizeSpeech(p))
function sizeSpeech({ s, m }) {
  if (m) return t('{v1} mètres', { v1: m })
  if (s < 60) return t('{n} secondes', { n: s })
  const min = Math.floor(s / 60)
  const text = tn('{n} minute', '{n} minutes', min, { n: min })
  return s % 60 ? `${text} ${s % 60}` : text
}

/**
 * @param route  un parcours dont `workout` dit la séance (`engine/workout.js`)
 * @param saved  ce que `save()` avait rendu, pour une sortie reprise
 */
export function workoutRun(route, saved = null) {
  const w = route?.workout
  if (!w) return null
  const { kind, parts, far, from_m: from, to_m: to, end_m: end } = w
  const hill = kind === 'hill'
  const words = WORDS[kind]
  const stretch = buildTrack(lineBetween(route.geometry, from, to))
  const length = stretch.total
  const bars = friezeOfRoute(w)
  const homeM = w.path_m - (far ? end : 2 * end - from)

  // `at` : le chrono et la distance au début de la partie ; `p` : où l'on est sur
  // le chemin, `edge` : le plus loin atteint dans ce sens.
  const s = saved ?? { phase: 'warm', part: 0, at: null, p: 0, edge: 0, dir: 1, top: 0, paces: { ...w.paces }, turn: null, said: {} }
  let lengths = partLengths(parts, s.paces)
  let offset = Infinity

  const part = () => parts[s.part]
  const indexOf = (i) => Math.floor(i / 2) + 1
  const homeAlong = () => (far ? from + s.p : 2 * end - from - s.p)
  const exitDir = far ? 1 : -1

  /** Où se retourner pendant la partie douce qui commence, à l'allure qu'on tient vraiment. */
  function planTurn() {
    const rest = lengths.slice(s.part)
    const fits = (k) => layOut(length, rest.map((m, i) => (parts[s.part + i].fast ? m * k : m)), { at: s.p, dir: s.dir, fast: false, far, bounce: Boolean(w.bounce) })
    const laid = fits(ROOM) ?? fits(1)
    if (laid) {
      const turn = laid.turns.find((x) => x.part === 0)
      return turn ? Math.abs(turn.at - s.p) : null
    }
    // Rien ne tient plus — bien plus vite que prévu : se retourner s'il manque de la place
    // devant, et à chaque bout ensuite.
    s.loose = true
    const ahead = s.dir > 0 ? length - s.p : s.p
    return ahead - rest[0] < (rest[1] ?? 0) ? 0 : null
  }

  function learn(now) {
    const seconds = now.seconds - s.at.seconds
    const metres = now.covered - s.at.covered
    if (seconds < LEARN_S || metres < 20 || part().back) return
    const real = (seconds / metres) * 1000
    const key = part().fast ? 'fast' : 'slow'
    if (part().pace) s.paces.drift = ((s.paces.drift ?? 1) + real / part().pace) / 2
    else s.paces[key] = (s.paces[key] + real) / 2
    lengths = partLengths(parts, s.paces)
  }

  /** La phrase qui ouvre une partie, et son demi-tour s'il y en a un. */
  function open() {
    const { fast, back } = part()
    s.said = {}
    s.turn = null
    s.loose = false
    s.edge = s.p
    // En côte, « Monte » se comprend seul : on est au pied, on repart vers le haut.
    if (fast && hill) s.dir = 1
    if (fast) return { text: t('{word}, {what}. {i} sur {n}.', { word: t(words.fast), what: partSpeech(part()), i: indexOf(s.part), n: w.count }) }
    if (back) {
      s.top = s.p
      s.dir = -1
      return { text: t('Demi-tour. Redescends tranquillement.'), uturn: true }
    }
    const head = t('{word}, {what}.', { word: t(words.slow), what: partSpeech(part()) })
    const turnIn = planTurn()
    if (turnIn === null) return { text: head }
    if (turnIn < 15) {
      s.dir = -s.dir
      return { text: `${head} ${t('Demi-tour.')}`, uturn: true }
    }
    s.turn = s.at.covered + turnIn
    return { text: `${head} ${t('Demi-tour dans {v1}.', { v1: distanceWords(turnIn) })}`, turnIn }
  }

  const over = (now) => {
    const { s: seconds, m, back } = part()
    if (back) return s.p <= FOOT_M || now.covered - s.at.covered >= Math.max(30, s.top * 1.5)
    return m ? now.covered - s.at.covered >= m : now.seconds - s.at.seconds >= seconds
  }

  /** Les mètres et les secondes de la séance encore à faire, partie en cours comprise. */
  function ahead(now) {
    let [metres, seconds] = [0, 0]
    for (let i = s.part; i < parts.length; i += 1) {
      metres += lengths[i]
      seconds += parts[i].s ?? (lengths[i] / 1000) * paceOf(parts[i], s.paces)
    }
    if (!s.at) return [metres, seconds]
    const k = 1 - share(now)
    const own = parts[s.part].s ?? (lengths[s.part] / 1000) * paceOf(part(), s.paces)
    return [metres - lengths[s.part] * (1 - k), seconds - own * (1 - k)]
  }

  /** La part faite de la partie en cours, de 0 à 1. */
  function share(now) {
    const { s: seconds, m, back } = part()
    const value = back ? (s.top > 0 ? 1 - s.p / s.top : 1) : m ? (now.covered - s.at.covered) / m : (now.seconds - s.at.seconds) / seconds
    return Math.min(1, Math.max(0, value))
  }

  return {
    get phase() {
      return s.phase
    },
    /** Où reprendre le tracé pour rentrer, en mètres depuis son début. */
    get homeAlong() {
      return s.phase === 'home' ? homeAlong() : null
    },
    /** Où commence la séance sur le tracé, où l'on y est, dans quel sens, et à quel écart. */
    from,
    get along() {
      return from + s.p
    },
    get dir() {
      return s.dir
    },
    get offset() {
      return offset
    },
    /** Où se retourner, sur le tracé ; `null` quand ce n'est pas pour cette partie. */
    turnAlong: (covered) => (s.turn === null ? null : from + s.p + s.dir * Math.max(0, s.turn - covered)),
    save: () => ({ ...s, paces: { ...s.paces }, said: { ...s.said } }),

    /**
     * Un relevé du GPS (`point`, `along`), ou une seconde de plus au chrono.
     * Rend les phrases à dire : `{ text, turnIn?, uturn?, quiet? }`.
     */
    step({ point = null, along = null, covered, seconds }) {
      const now = { covered, seconds }
      const cues = []
      if (s.phase === 'home') return cues
      if (s.phase === 'warm') {
        if (along === null) return cues
        const left = from - along
        // Au-delà du chemin : le guidage s'est accroché au retour, on n'y est pas.
        if (-left > length + BEGIN_M) return cues
        if (left > BEGIN_M) {
          if (!s.said.start) {
            s.said.start = true
            // À deux pas, la phrase d'après suffit.
            if (left > SOON_M * 1.5) cues.push({ text: t('Échauffe-toi. La séance commence dans {v1}.', { v1: distanceWords(left) }), quiet: true })
          } else if (left <= SOON_M && !s.said.soon) {
            s.said.soon = true
            cues.push({ text: t('La séance commence dans {v1}.', { v1: distanceWords(left) }), quiet: true })
          }
          return cues
        }
        s.phase = 'work'
        s.at = now
        s.p = Math.max(0, Math.min(length, -left))
        cues.push(open())
        return cues
      }

      if (point) {
        const found = locate(stretch, point, { along: s.p }, { reach: REACH_M }) ?? null
        if (found) s.p = found.along
        offset = found?.offset ?? Infinity
        // Dans l'autre sens depuis douze mètres : on s'est retourné, dit ou pas dit.
        if ((s.p - s.edge) * s.dir > 0) s.edge = s.p
        else if (s.turn === null && Math.abs(s.p - s.edge) > BACK_M) {
          s.dir = -s.dir
          s.edge = s.p
        }
      }
      if (s.turn !== null && covered >= s.turn) {
        s.turn = null
        s.dir = -s.dir
        s.edge = s.p
        cues.push({ text: t('Demi-tour.') })
      }

      if (over(now)) {
        learn(now)
        const lasts = part().s
        // Le temps se compte de proche en proche : en retard d'un relevé, on ne décale pas la suite.
        const late = lasts ? seconds - s.at.seconds - lasts : 0
        s.at = { covered, seconds: late < 3 ? seconds - late : seconds }
        s.part += 1
        if (s.part < parts.length) {
          // Le demi-tour prévu tout au bout de la partie finie : il se dit avec la suivante,
          // sinon on partirait vite du mauvais côté.
          const missed = s.turn !== null || cues.length > 0
          if (s.turn !== null) s.dir = -s.dir
          const cue = open()
          return [missed ? { ...cue, text: `${t('Demi-tour.')} ${cue.text}`, uturn: true } : cue]
        }
        s.phase = 'home'
        s.part = parts.length - 1
        s.turn = null
        const back = s.dir !== exitDir && (far ? length - s.p : s.p) > EDGE_M
        return [{ text: `${t('C’est fini, bravo. Rentre tranquillement.')}${back ? ` ${t('Demi-tour.')}` : ''}`, uturn: back, home: true }]
      }

      const lasts = part().s
      if (!part().fast && lasts >= READY_FROM_S && !s.said.ready && lasts - (seconds - s.at.seconds) <= READY_S) {
        s.said.ready = true
        cues.push({ text: t('{word} dans dix secondes.', { word: t(words.fast) }) })
      }
      const room = s.dir > 0 ? length - s.p : s.p
      // Bien plus rapide que prévu, on touche le bout plusieurs fois dans la même partie.
      if ((part().fast || s.loose) && !hill && s.turn === null && room < EDGE_M && now.covered - s.at.covered > EDGE_M * 2) {
        s.dir = -s.dir
        s.edge = s.p
        cues.push({ text: t('Demi-tour.'), uturn: true })
      }
      return cues
    },

    /** De quoi dessiner le bandeau, la frise et ce qu'il reste. */
    view({ covered, seconds, along = 0, homeLeft = 0 }) {
      const now = { covered, seconds }
      const all = (n) => bars.slice(0, n).reduce((sum, b) => sum + b.s, 0)
      if (s.phase === 'warm') {
        const [m, sec] = ahead(now)
        const startsIn = Math.max(0, from - along)
        const k = from > 0 ? startsIn / from : 0
        return { phase: 'warm', startsIn, count: w.count, again: w.count, bars, now: w.warm_s * (1 - k), leftM: startsIn + m + homeM, leftS: w.warm_s * k + sec + w.home_s }
      }
      if (s.phase === 'home') {
        const k = homeM > 0 ? Math.min(1, homeLeft / Math.max(homeM, homeLeft)) : 0
        return { phase: 'home', count: w.count, again: 0, bars, now: all(bars.length - 1) + w.home_s * (1 - k) }
      }
      const { fast, m, back } = part()
      const [restM, restS] = ahead(now)
      const exit = far ? length - s.p : s.p
      const index = indexOf(s.part)
      const done = share(now)
      const left = m ? m - (covered - s.at.covered) : back ? s.p : part().s - (seconds - s.at.seconds)
      return {
        phase: 'work',
        tone: fast ? 'fast' : 'slow',
        word: t(fast ? words.fast : words.slow),
        what: back ? '' : partWords(part()),
        next: s.part === parts.length - 1 ? t('puis c’est fini') : t('puis {word}', { word: t(fast ? words.slow : words.fast).toLowerCase() }),
        // Entre deux, la rapide qu'on vient de finir compte comme faite.
        index,
        count: w.count,
        again: w.count - index,
        timer: m || back ? `${Math.max(0, Math.round(left / 10) * 10)} m` : duration(Math.max(0, Math.ceil(left))),
        share: done,
        turnIn: s.turn === null ? null : Math.max(0, s.turn - covered),
        bars,
        now: all(s.part + 1) + done * bars[s.part + 1].s,
        leftM: restM + exit + homeM,
        leftS: restS + w.home_s,
      }
    },
  }
}

/** Le tracé pour rentrer, depuis `along` : la fin du parcours, sans la séance. */
export function homeRoute(route, along) {
  const { points, cumulative } = buildTrack(route.geometry)
  let i = 0
  while (i < points.length - 2 && cumulative[i + 1] <= along) i += 1
  const here = lineBetween(route.geometry, along, along + 1)[0]
  const next = spliceRoute(route, { coords: [here], connectM: 0, joinIndex: i, steps: [], segments: [], crossings: [] }, along)
  return { ...next, workout: undefined, drilled: true, rerouted: route.rerouted, detour_m: 0 }
}
