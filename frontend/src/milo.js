/**
 * Milo : la séance écrite avec des mots — « 8 fois 1 min vite, 1 min doucement ».
 *
 * Des règles, sur le téléphone, sans réseau ni IA, et en français seulement.
 * `readWorkout` lit la phrase, `understood` en fait une séance. Milo ne devine
 * jamais un chiffre : il manque, il le demande ; un mot lui échappe, il le dit.
 */
import { WARM_S, workoutPaces, workoutSeconds } from './engine/workoutParts'
import { partWords, workoutOf, workoutName } from './workouts'

const fold = (text) => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`´′]/g, "'").replace(/[″“”]|''/g, '"').replace(/œ/g, 'oe')

const SPELLED = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, quinze: 15, vingt: 20, trente: 30, quarante: 40, 'quarante-cinq': 45, cinquante: 50, cent: 100, 'deux cents': 200, 'trois cents': 300, 'quatre cents': 400, 'cinq cents': 500, 'huit cents': 800, mille: 1000 }
// « six fois », « une minute » : seulement devant ce qui se compte.
const SPELLED_RE = new RegExp(`\\b(${Object.keys(SPELLED).sort((a, b) => b.length - a.length).join('|')})\\b(?=\\s+(?:fois|min|minutes?|sec|secondes?|metres?|m\\b|km|kilometres?|heures?|cotes?|montees?|series?|accelerations?|sprints?|repetitions?|trente|quinze|quarante))`, 'g')

const clock = (m) => +m[1] * 60 + +(m[2] ?? 0)
const word = (re, name) => ['W', re, () => name]
/*
 * Les mots d'une séance, le premier qui convient l'emporte. T : une durée, D : une
 * distance, P : une allure au kilomètre, E : un temps visé (« en 1'30 »), Q : une
 * allure sans unité (« à 4'30 »), X : fois, N : un nombre nu, W : un mot connu.
 */
const TOKENS = [
  ['T', /^(\d{1,3}[.,]\d+)\s*(h(?:eures?)?|min(?:utes?)?|mn)(?![a-z\d])/, (m) => Math.round(+m[1].replace(',', '.') * (m[2][0] === 'h' ? 3600 : 60))],
  ['T', /^(\d{1,2})\s*h(?:eures?)?\s*(\d{2})?\b/, (m) => +m[1] * 3600 + +(m[2] ?? 0) * 60],
  ['P', /^(?:@|a|en|allure(?: cible)?(?: de)?)?\s*(\d)\s*(?:'|:|min|mn)\s*(\d{2})?\s*"?\s*(?:min)?\s*(?:\/|au |par )\s*(?:km|kilometre)\b/, clock],
  ['P', /^@\s*(\d)\s*(?:'|:)\s*(\d{2})?"?/, clock],
  ['E', /^en\s+(\d{1,2})\s*(?:'|:|min)\s*(\d{2})?"?/, clock],
  ['Q', /^a\s+(\d)\s*(?:'|:)\s*(\d{2})"?/, clock],
  ['T', /^(\d{1,3})\s*(?:min(?:utes?)?|mn|')\s*(\d{2}(?!\s*(?:min|mn|m\b|km|metres?|h\b|x\s*\d|\*|fois|cotes?|'(?!'))))?(?:\s*(?:"|s|sec|secondes?)(?![a-z]))?(?![a-z\d])/, clock],
  ['T', /^(\d):(\d{2})\b/, clock],
  ['T', /^(\d{1,3})\s*(?:"|s|sec|secondes?)(?![a-z])/, (m) => +m[1]],
  word(/^allure (?:de |du )?(?:marathon|semi|course|cible|5 ?k(?:m)?|10 ?k(?:m)?|\d+ ?km)(?: 5 ?k)?/, 'type'),
  ['D', /^(\d+(?:[.,]\d+)?)\s*(?:km|kilometres?|k)\b/, (m) => Math.round(+m[1].replace(',', '.') * 1000)],
  ['D', /^(\d{2,5})\s*(?:metres?|m)(?![a-z])/, (m) => +m[1]],
  ['X', /^(?:x|\*|fois)(?=[\s\d(]|$)/, () => 1],
  ['(', /^\(/, () => 0],
  [')', /^\)/, () => 0],
  ['+', /^(?:\+|,|;|\bpuis\b|\bensuite\b|\bapres\b)/, (m) => m[0]],
  [':', /^:/, () => 0],
  ['-', /^-/, () => 0],
  ['/', /^\//, () => 0],
  ['r', /^r(?==|\s*\d)=?/, () => 0],
  ['R', /^R(?==|\s*\d)=?/, () => 0],
  ['N', /^(\d+)/, (m) => +m[1]],
  word(/^(?:retour au calme|retour)\b/, 'end'),
  word(/^(?:echauffement|echauffe\w*)\b/, 'warm'),
  word(/^(?:entre (?:les |chaque )?series?)\b/, 'between'),
  word(/^(?:series?)\b/, 'sets'),
  word(/^(?:toutes les)\b/, 'every'),
  word(/^(?:pendant|durant|sur|en tout|au total)\b/, 'during'),
  word(/^(?:recup(?:eration|ere|erer)?|repos|pause|souffler?)\b/, 'rest'),
  word(/^(?:march\w*)\b/, 'walk'),
  word(/^(?:doux|doucement|lent\w*|tranquil\w*|calme\w*|cool|trot\w*|footing|jogging|facile\w*)\b/, 'easy'),
  word(/^(?:accelerations?|sprints?)\b/, 'burst'),
  word(/^(?:vite|rapide\w*|a fond|fort|acceler\w*|cours\w*|courir|un peu plus vite)\b/, 'fast'),
  word(/^(?:(?:en )?cotes?|montees?|monter|monte|bosses?)\b/, 'hill'),
  word(/^(?:en )?(?:descen\w*|redescen\w*)\b/, 'down'),
  word(/^lignes? droites?\b/, 'line'),
  word(/^pyramide\b/, 'pyramid'),
  word(/^(?:fractionne\w*|fartlek|interval\w*)\b/, 'intervals'),
  word(/^(?:je )?(?:debut\w*|reprends?|reprise)\b/, 'beginner'),
  word(/^alterner?\b/, 'alternate'),
]
// Des mots qui ne changent rien à la séance.
const FILLER = /^(?:de|du|des|d|la|le|les|l|et|a|au|avec|en|une?|mon|ma|je|veux|voudrais|faire|sortie|seance|piste|plus|peu|dont|par|chaque|allure|repetitions?|pour|min|minutes|m|metres|cible|entre)$/

function tokens(phrase) {
  // « R » et « r » n'ont pas le même sens dans une séance — entre deux séries, entre
  // deux parties : la majuscule compte, sauf si toute la phrase est en majuscules.
  const shouted = phrase === phrase.toUpperCase() && /[A-Z]{3}/.test(phrase)
  let s = fold(shouted ? phrase : phrase.replace(/\bR(?=\s*=?\s*\d)/g, '\u0001'))
    .replace(/\u0001/g, 'R')
    .replace(SPELLED_RE, (m) => String(SPELLED[m]))
    .replace(/(\d+)\s*min(?:utes?)?\s+(trente|quinze|quarante)\b/g, (_, a, b) => `${a} min ${SPELLED[b]}`)
    .replace(/(\d)x(?=[\d(])/g, '$1 x ')
    .replace(/\)\s*x/g, ') x ')
  const list = []
  const unknown = []
  while ((s = s.trimStart())) {
    const hit = TOKENS.find(([, re]) => re.test(s))
    if (hit) {
      const m = s.match(hit[1])
      list.push({ k: hit[0], v: hit[2](m) })
      s = s.slice(m[0].length)
      continue
    }
    const w = s.match(/^[a-z\d/+]+|^./)[0]
    if (/[a-z\d]/.test(w) && !FILLER.test(w)) {
      unknown.push(w)
      list.push({ k: '?' })
    }
    s = s.slice(w.length)
  }
  return { list, unknown }
}

/** Une durée ou une distance ; un nombre nu d'au moins cinquante est une distance (« 10 x 400 »). */
const amount = (t) => (t?.k === 'T' ? { s: t.v } : t?.k === 'D' || (t?.k === 'N' && t.v >= 50) ? { m: t.v } : null)
const SIGNS = ['sets', 'rest', 'burst', 'line', 'pyramid', 'intervals', 'beginner', 'alternate', 'every']
const SHORT = [15, 20, 30, 40, 45, 60]

/** Est-ce une séance ? « 15 km plat » est une boucle, « Côte Pavée » un quartier. */
function looksLikeWorkout(list, has, phrase) {
  return (
    list.some((t) => ['X', 'r', 'R', 'E'].includes(t.k) || (t.k === 'W' && SIGNS.includes(t.v))) ||
    (has('fast') && (has('easy') || has('walk'))) ||
    list.some((t, k) => {
      const [next, after] = [list[k + 1], list[k + 2]]
      if (t.k === 'N' && next?.k === 'W' && next.v === 'hill') return true
      if (amount(t) && ['/', '-'].includes(next?.k) && amount(after)) return true
      return t.k === 'N' && SHORT.includes(t.v) && next?.k === '/' && after?.k === 'N'
    }) ||
    /\bseance/.test(fold(phrase))
  )
}

/**
 * Lit la phrase. `null` si ce n'est pas une séance, sinon l'un de :
 * `{ beginner }`, `{ hills }`, `{ intervals, total }` — demandé sans un chiffre —, ou
 * `{ before, series: [{ n, efforts, hill, pace }], after, rest, between, walk, total, unknown }`.
 * Un effort sans durée ni distance vaut `{ x: 1 }` : c'est ce qu'il faudra demander.
 */
export function readWorkout(phrase) {
  const { list: L, unknown } = tokens(phrase)
  const has = (v) => L.some((t) => t.k === 'W' && t.v === v)
  const is = (i, ...names) => L[i]?.k === 'W' && names.includes(L[i].v)
  if (!looksLikeWorkout(L, has, phrase)) return null

  const r = { before: null, series: [], after: null, rest: null, between: null, walk: false, total: null, unknown }
  const { series } = r
  // Des efforts lus, pas encore rangés dans une série.
  const open = []
  let i = 0
  let times = null
  let sets = null
  let every = null
  // « pyramide 1 2 3 2 1 minutes » : l'unité, dite une fois, vaut pour tous ; jamais
  // dite, ce sont des minutes.
  const united = (efforts) => {
    const inMetres = efforts.findLast((e) => e.s || e.m)?.m
    return efforts.map((e) => (e.n === undefined ? e : inMetres ? { m: e.n } : { s: e.n * 60 }))
  }
  const add = (n, efforts, more = {}) => series.push({ n, efforts: united(efforts), ...more })
  const only = (from, ...kinds) => L.slice(from).every((t) => kinds.includes(t.k))
  // « vite 2 min, marche 1 min » : le mot est devant son chiffre.
  const wordFirst = (() => {
    const a = L.findIndex((t) => t.k === 'W' && ['fast', 'easy', 'walk'].includes(t.v))
    const b = L.findIndex((t) => amount(t))
    return a >= 0 && a < b && Boolean(amount(L[a + 1]))
  })()
  const restFollows = (j) => is(j, 'rest', 'easy', 'walk') && !((is(j, 'rest') || wordFirst) && amount(L[j + 1]))

  while (i < L.length) {
    const t = L[i]
    const q = amount(t)
    // « 2 séries de 8 x 200 m », « 3 x (5 x 300) » : la série se répète.
    if (t.k === 'N' && is(i + 1, 'sets')) {
      sets = t.v
      i += 2
      continue
    }
    if (t.k === 'N' && L[i + 1]?.k === 'X' && L[i + 2]?.k === '(' && L[i + 3]?.k === 'N' && L[i + 4]?.k === 'X') {
      sets = t.v
      i += 3
      continue
    }
    if (t.k === 'N' && L[i + 1]?.k === 'X') {
      // « 400 m vite, 200 m lent, 8 fois » : le nombre vient à la fin.
      if (only(i + 2, '+') && (open.length || series.at(-1)?.n === 1)) {
        if (open.length) add(t.v, [open.pop()])
        else series.at(-1).n = t.v
      } else times = t.v
      i += 2
      continue
    }
    if (times && t.k === 'N' && t.v === 1 && is(i + 1, 'hill')) {
      i += 2
      continue
    }
    if (t.k === 'X' && L[i + 1]?.k === 'N') {
      times = L[i + 1].v
      i += 2
      if (open.length) add(times, [open.pop()])
      else if (series.at(-1)?.n === 1) series.at(-1).n = times
      else continue
      times = null
      continue
    }
    // « 5 côtes », « 10 accélérations de 20 s », « 6 lignes droites ».
    if (t.k === 'N' && is(i + 1, 'hill', 'burst', 'line')) {
      const m = amount(L[i + 2])
      add(t.v, [m ?? { x: 1 }], { hill: is(i + 1, 'hill'), what: L[i + 1].v })
      times = null
      i += m ? 3 : 2
      continue
    }
    if (t.k === 'r') {
      r.rest = amount(L[i + 1])
      i += 2
      continue
    }
    if (t.k === 'R') {
      const several = series.length > 1 || sets || series.some((x) => x.efforts.length > 1)
      r[several ? 'between' : 'rest'] = amount(L[i + 1])
      i += 2
      continue
    }
    if (t.k === 'P' || t.k === 'Q') {
      for (const x of series) x.pace ??= t.v
      i += 1
      continue
    }
    if (t.k === 'E') {
      // « 8 x 400 m en 1'30 » : un temps de passage ; au-dessus de 2'30, une allure au kilomètre.
      const last = series.at(-1)
      const m = L[i - 1]?.k === 'D' ? L[i - 1].v : last?.efforts[0].m
      const pace = t.v < 150 && m ? Math.round(t.v / (m / 1000)) : t.v
      const same = series.filter((y) => y.efforts[0].m === m)
      for (const y of same.length ? same : [last].filter(Boolean)) y.pace = pace
      if (open.length && series.length) open.pop()
      i += 1
      continue
    }
    if (t.k === '(') {
      i += 1
      continue
    }
    if (t.k === ')') {
      if (open.length) {
        add(times ?? 1, open.splice(0))
        times = null
      }
      i += 1
      continue
    }
    if (is(i, 'rest') && amount(L[i + 1])) {
      if (series.length || open.length) r.rest = amount(L[i + 1])
      i += 2
      continue
    }
    const slot = is(i, 'warm') ? 'before' : is(i, 'end') ? 'after' : null
    if (slot) {
      const m = amount(L[i + 1])
      if (m) r[slot] = m
      i += m ? 2 : 1
      continue
    }
    if (is(i, 'during') && amount(L[i + 1])) {
      r.total = amount(L[i + 1])
      i += 2
      continue
    }
    if (is(i, 'every') && amount(L[i + 1])) {
      every = amount(L[i + 1])
      i += 2
      continue
    }
    if (wordFirst && is(i, 'fast', 'easy', 'walk') && amount(L[i + 1])) {
      const v = amount(L[i + 1])
      if (is(i, 'fast')) {
        if (times) {
          add(times, [v])
          times = null
        } else open.push(v)
      } else if (is(i, 'easy') && !series.length && !open.length && !r.before) r.before = v
      else if (is(i, 'easy') && r.rest) r.after = v
      else {
        r.rest = v
        r.walk ||= is(i, 'walk')
      }
      i += 2
      continue
    }
    if (q) {
      const next = L[i + 1]
      const after = L[i - 1]?.v === '+'
      if (next?.k === ':' && !series.length) {
        r.total = q
        i += 2
        continue
      }
      if (series.length && after && is(i + 1, 'rest') && i + 2 >= L.length) {
        r.after = q
        i += 2
        continue
      }
      const named = is(i + 1, 'between') ? 'between' : is(i + 1, 'warm') ? 'before' : is(i + 1, 'end') ? 'after' : null
      if (named) {
        r[named] = q
        i += 2
        continue
      }
      if (restFollows(i + 1)) {
        const easy = is(i + 1, 'easy')
        const last = only(i + 2, '+', ')', '?')
        const begun = series.length > 0 || open.length > 0
        if (!begun && !times && !r.rest && easy) r.before = q
        else if (r.rest || (last && begun && L[i - 1]?.k === '+' && !times && easy && r.before && open.length)) r.after = q
        else {
          r.rest = q
          r.walk ||= is(i + 1, 'walk')
        }
        i += 2
        continue
      }
      if (next?.k === '/' && amount(L[i + 2])) {
        add(times ?? 1, [q])
        r.rest = amount(L[i + 2])
        times = null
        i += 3
        continue
      }
      if (next?.k === '-' || L[i - 1]?.k === '-') {
        open.push(q)
        i += next?.k === '-' ? 2 : 1
        if (next?.k !== '-') {
          add(times ?? 1, open.splice(0))
          times = null
        }
        continue
      }
      if (times) {
        add(times, [q])
        times = null
      } else if (!series.length && !open.length && next?.k === '+') r.before = q
      else if (series.length && L[i - 1]?.k === '+' && ((q.m && next?.k !== 'E') || i === L.length - 1)) {
        if (q.s) r.after = q
        else add(1, [q])
      } else open.push(q)
      i += 1
      continue
    }
    if (t.k === 'N') {
      // « 30/30 » : des secondes, sans le dire.
      if (L[i + 1]?.k === '/' && L[i + 2]?.k === 'N') {
        add(times ?? 1, [{ s: t.v }])
        r.rest = { s: L[i + 2].v }
        times = null
        i += 3
        continue
      }
      open.push({ n: t.v })
    }
    i += 1
  }

  if (open.length) {
    const efforts = united(open)
    if (series.length && efforts.length === 1 && !has('intervals') && !has('pyramid')) r.total ??= efforts[0]
    else add(1, efforts)
  }
  const [first] = series
  if (every?.s && first) {
    // « accélère 1 minute toutes les 5 minutes pendant 40 minutes ».
    const left = every.s - (first.efforts[0].s ?? 0)
    r.rest = left > 0 ? { s: left } : null
  }
  if (r.total && r.rest && series.length === 1 && first.n === 1) {
    // « 1 min vite 2 min doux pendant 45 min » : on compte les tours. Des minutes et
    // des kilomètres mêlés attendent de connaître l'allure (`understood`).
    const key = first.efforts[0].s ? 's' : 'm'
    if (r.total[key] && r.rest[key]) first.n = Math.max(1, Math.round(r.total[key] / (first.efforts[0][key] + r.rest[key])))
    else r.during = r.total
    r.total = null
  }
  if (series.length === 1 && has('hill') && first.hill === undefined) first.hill = true
  if (sets) r.series = Array.from({ length: sets }, () => series).flat()

  const lone = series.length === 1 && first.n === 1 && first.efforts.length === 1 && !r.before && !r.rest
  if (series.length && !lone) return r
  if (has('beginner') || (has('alternate') && has('walk'))) return { beginner: true, unknown }
  if (has('hill') && !series.length) return { hills: true, unknown }
  if (has('intervals')) return { intervals: true, total: first?.efforts[0] ?? r.total, unknown }
  return null
}

/* ══ de la lecture à la séance ═════════════════════════════════════════════ */

// L'aller sert d'échauffement : au-delà de vingt minutes, il sortirait des rues chargées.
export const WARM_MAX_S = 1200
const WARM_MIN_S = 300
// Au-delà, ce n'est plus une séance mais une faute de frappe.
const MAX_FAST = 40
const TOO_LONG = { s: 3600, m: 10_000 }
const MAX_WORK_S = 4 * 3600
/** Ce que Milo propose en réponse : assez pour toucher, le reste s'écrit. */
export const CHOICES = {
  effort: [{ s: 30 }, { s: 45 }, { s: 60 }, { s: 120 }],
  rest: [{ s: 30 }, { s: 60 }, { s: 90 }, { s: 120 }],
}
export const EXAMPLES = ['8 fois 1 min vite, 1 min doucement', '5 fois 400 m, 1 min 30 de pause', '6 côtes de 45 s']

const WHAT = { hill: 'côtes', burst: 'accélérations', line: 'lignes droites' }
const key = (p) => JSON.stringify([p.s ?? null, p.m ?? null])
/** « 15, 10, 5 min », « 600, 400, 300 m » ; les unités se mêlent rarement, alors on les répète. */
function listed(efforts) {
  if (efforts.length > 1 && efforts.every((e) => e.m)) return `${efforts.map((e) => e.m).join(', ')} m`
  if (efforts.length > 1 && efforts.every((e) => e.s && e.s % 60 === 0)) return `${efforts.map((e) => e.s / 60).join(', ')} min`
  return efforts.map(partWords).join(', ')
}
/** Ce qu'on lit sous la frise : « 4 × 1200 m », « 15, 10, 5 min », « 5 côtes ». */
function titleOf({ n, efforts, what }) {
  if (efforts[0].x) return `${n} ${WHAT[what] ?? 'fois'}`
  const text = listed(efforts)
  return n === 1 ? text : `${n} × ${efforts.length > 1 ? `(${text})` : text}`
}

/**
 * La séance d'une lecture, ou ce qu'il manque pour la faire.
 *
 * @param answers  ce qu'on a répondu : `{ effort, rest }`, chacun `{ s }` ou `{ m }`
 * @returns `{ workout, ask, titles, notes, unknown, offered }`. `ask` : 'effort',
 *   'rest', ou `null` ; la séance rendue est alors un brouillon, à dessiner seulement.
 *   `null` si la lecture ne donne pas de séance.
 */
export function understood(read, answers = {}, easy = 390) {
  if (!read) return null
  const unknown = read.unknown ?? []
  const offer = (w) => ({ workout: w, ask: null, titles: [workoutName(w)], notes: [], unknown, offered: true })
  if (read.beginner) return offer(workoutOf('walk'))
  if (read.hills) return offer(workoutOf('hill'))
  if (read.intervals) {
    const w = workoutOf('fast')
    const spare = (read.total?.s ?? 0) - 2 * WARM_S.default
    return offer(spare > 0 ? { ...w, n: Math.min(30, Math.max(3, Math.round(spare / (w.fast.s + w.slow.s)))) } : w)
  }

  const notes = []
  const series = read.series.map((x) => ({ ...x, ...(x.efforts[0].x && answers.effort && { efforts: [answers.effort] }) }))
  const [lead] = series
  if (read.during) {
    const pace = workoutPaces(read.walk ? 'walk' : 'fast', easy)
    const seconds = (p, key) => (p.x ? 0 : (p.s ?? (p.m / 1000) * pace[key]))
    lead.n = Math.max(1, Math.round(seconds(read.during, 'easy') / (seconds(lead.efforts[0], 'fast') + seconds(read.rest, 'slow'))))
  }
  const asked = series.find((x) => x.efforts[0].x)
  const count = series.reduce((sum, x) => sum + x.n * x.efforts.length, 0)
  const alike = series.every((x) => x.efforts.every((e) => key(e) === key(lead.efforts[0])))
  // Une vraie côte ne sert qu'aux séances de côtes : mêlées au reste, elles se font à plat.
  const hill = alike && series.every((x) => x.hill)
  if (!hill && series.some((x) => x.hill)) notes.push('Les côtes se feront sur du plat, en forçant pareil.')
  const rest = read.rest ?? answers.rest ?? null
  const needsRest = !hill && count > 1 && !rest
  const ask = asked ? 'effort' : needsRest ? 'rest' : null
  const everyPart = [...series.flatMap((x) => x.efforts), rest, read.between].filter(Boolean)
  if ([count, ...series.map((x) => x.n), ...everyPart.map((p) => p.s ?? p.m ?? p.x)].some((v) => !(v > 0 && v < Infinity))) {
    return { problem: 'Un chiffre ne va pas : écris par exemple « 8 fois 1 min ».', unknown }
  }
  if (count > MAX_FAST) return { problem: `${count} fois, c’est trop pour une sortie.`, unknown }
  if (everyPart.some((p) => p.s > TOO_LONG.s || p.m > TOO_LONG.m)) return { problem: 'Une partie dure trop longtemps pour une séance.', unknown }

  const parts = []
  series.forEach((x, k) => {
    for (let n = 0; n < x.n; n += 1) {
      x.efforts.forEach((e, j) => {
        const { x: missing, ...own } = e
        parts.push({ fast: true, ...(missing ? { s: 60, ask: true } : own), ...(x.pace && { pace: x.pace }) })
        // Entre deux séries, on souffle plus longtemps, si c'est écrit.
        const over = j === x.efforts.length - 1 && (n === x.n - 1 ? k < series.length : x.efforts.length > 1)
        parts.push(hill ? { back: true } : { ...((over && read.between) || rest || { s: 60 }) })
      })
    }
  })
  parts.pop()

  const kind = hill ? 'hill' : read.walk ? 'walk' : 'fast'
  const paces = workoutPaces(kind, easy)
  if (workoutSeconds(parts, paces) > MAX_WORK_S) return { problem: 'Plus de quatre heures en tout : c’est trop pour une séance.', unknown }
  const wish = read.before ?? null
  let warm = wish ? (wish.s ?? (wish.m / 1000) * paces.easy) : null
  if (!warm && read.total) {
    const whole = read.total.s ?? (read.total.m / 1000) * paces.easy
    warm = Math.max(WARM_MIN_S, (whole - workoutSeconds(parts, paces)) / 2)
  }
  if (warm > WARM_MAX_S) {
    notes.push('L’aller sert d’échauffement : vingt minutes au plus.')
    warm = WARM_MAX_S
  }
  const { fast, ...effort } = parts[0]
  const slow = parts[1] ?? { s: 60 }
  const plain = alike && !read.between && series.every((x) => !x.pace)
  return {
    ask,
    about: asked ? `${asked.n} ${WHAT[asked.what] ?? 'fois'}` : null,
    titles: hill || plain ? [`${count} × ${asked ? '?' : partWords(lead.efforts[0])}`] : series.map(titleOf),
    notes,
    unknown,
    workout: {
      kind,
      n: count,
      fast: { ...(effort.m ? { m: effort.m } : { s: effort.s }) },
      ...(hill ? {} : { slow }),
      ...(plain && !asked ? {} : { parts }),
      ...(warm && { warm_s: Math.round(warm) }),
    },
  }
}

/** Les mots pas compris, tels qu'on les a écrits. */
export function asWritten(phrase, word) {
  // `fold` écrit « œ » en deux lettres : sans ça, la coupe se décalait d'autant.
  const text = phrase.replace(/œ/g, 'oe').replace(/''/g, '"')
  const at = fold(text).indexOf(word)
  return at < 0 ? word : text.slice(at, at + word.length)
}
