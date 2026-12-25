/**
 * Milo : la séance écrite avec des mots — « 8 fois 1 min vite, 1 min doucement ».
 *
 * Des règles, sur le téléphone, sans réseau ni IA. La grammaire est ici, la même
 * dans toutes les langues ; les mots de chacune sont dans `miloWords.js`. Elle lit en
 * trois temps : ce qui se compte (`tidy`), à quel chiffre va chaque mot (`share`),
 * puis la séance (`read`). `understood` en fait de quoi courir.
 *
 * Milo ne devine jamais un chiffre : il manque, il le demande ; un mot lui échappe,
 * il le dit.
 */
import { WARM_S, workoutPaces, workoutSeconds } from './engine/workoutParts'
import { lang, t, tn } from './i18n'
import { WORDS } from './miloWords'
import { partWords, workoutOf, workoutName } from './workouts'

const fold = (text) => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`´′]/g, "'").replace(/[″“”]|''/g, '"').replace(/[×✕✖]/g, 'x').replace(/[–—]/g, '-').replace(/œ/g, 'oe').replace(/ß/g, 'ss')

const MILE_KM = 1.609344
const clock = (m) => +m[1] * 60 + +(m[2] ?? 0)
const num = (text) => +text.replace(',', '.')
/** Les longs d'abord : « deux cents » avant « deux ». */
const longest = (names) => names.sort((a, b) => b.length - a.length).join('|')
const either = (...list) => list.map((re) => re.source).join('|')
// Là où finit un mot.
const END = '(?![a-z])'
// Les sigles des plans d'entraînement, les mêmes partout : ils ne changent rien à la séance.
const SIGLES = ['vma', 'vam', 'vo2max', 'vo2', 'pma', 'fcm', 'fcmax', 'fc', 'hf', 'hfmax', 'hr', 'hrmax', 'rpe', 'max']

/*
 * Les mots d'une séance, le premier qui convient l'emporte. T : une durée, D : une
 * distance, P : une allure au kilomètre, E : un temps visé (« en 1'30 »), Q : une
 * allure sans unité (« à 4'30 »), X : fois, N : un nombre nu, W : un mot connu.
 */
function learn(w) {
  const [H, MIN, SEC, M, KM, AT, IN, PACE, AND] = [w.hour, w.minute, w.second, w.metre, w.km, w.at, w.in, w.pace, w.and].map((re) => `(?:${re.source})${END}`)
  const MI = `(?:miles?|mi)${END}`
  const counted = either(w.times, w.reps, w.sets, w.many)
  // Les secondes de « 1 min 30 » et de « 1 min 30 en côte », pas le nombre qui suit :
  // « 10 min 12 côtes », « 5 min 10 x 1 min », « 3 min 90 s de repos ».
  const REST = (units) => `([0-5]\\d(?!\\d|\\s*(?:(?:${units}|${counted})${END}|x\\s*\\d|\\*|'(?!'))))?`
  const rule = (kind, source, value) => [kind, new RegExp(`^(?:${source})`), value]
  const word = (name) => rule('W', `(?:${w[name].source})${END}`, () => name)
  return [
    // « 100 % VMA », « zone 2 » : rien que Milo sache régler, mais ni cent mètres ni deux fois.
    rule('W', `(?:${AT}\\s*)?\\d{2,3}(?:\\s*-\\s*\\d{2,3})?\\s*%|(?:zone|z) ?\\d${END}`, () => 'type'),
    rule('P', `(?:${AT}\\s*)?(\\d{1,2}(?:[.,]\\d+)?)\\s*(?:km\\s*\\/?\\s*[hu]|kph)${END}`, (m) => Math.round(3600 / num(m[1]))),
    rule('P', `(?:${AT}\\s*)?(\\d{1,2}(?:[.,]\\d+)?)\\s*mph${END}`, (m) => Math.round(3600 / num(m[1]) / MILE_KM)),
    rule('T', `(\\d{1,3}[.,]\\d+)\\s*(?:(${H})|${MIN})(?!\\d)`, (m) => Math.round(num(m[1]) * (m[2] ? 3600 : 60))),
    rule('T', `(\\d{1,2}):(\\d{2})\\s*${H}`, (m) => clock(m) * 60),
    rule('T', `(\\d{1,2})\\s*${H}\\s*${REST(either(w.metre, w.km))}(?:\\s*${MIN})?`, (m) => +m[1] * 3600 + +(m[2] ?? 0) * 60),
    rule('P', `(?:@|${AT}|${IN}|${PACE})?\\s*(\\d{1,2})\\s*(?:'|:|${MIN})\\s*(\\d{2})?\\s*"?\\s*(?:min)?\\s*(?:\\/|(?:${w.per.source})\\s)\\s*(?:${KM}|(${MI}))`, (m) => Math.round(clock(m) / (m[3] ? MILE_KM : 1))),
    rule('P', `@\\s*(\\d{1,2})\\s*(?:'|:)\\s*(\\d{2})?"?`, clock),
    rule('E', `${IN}\\s*(\\d{1,2})\\s*(?:'|:|${MIN})\\s*(\\d{2})?"?`, clock),
    rule('E', `${IN}\\s*(\\d{2,3})\\s*(?:"|${SEC})`, (m) => +m[1]),
    rule('Q', `(?:${AT}|${PACE})\\s*(\\d)\\s*(?:'|:)\\s*(\\d{2})"?`, clock),
    // « 1 min et 30 » ; « 1 minute et 30 secondes » attend de voir la suite (`tidy`).
    rule('T', `(\\d{1,3})\\s*(?:${MIN}|')\\s*(?:${AND}\\s*(?=\\d{2}(?!\\s*(?:"|${SEC}|\\d))))?${REST(either(w.minute, w.hour, w.metre, w.km))}(?:\\s*(?:"|${SEC}))?(?![a-z\\d])`, clock),
    rule('T', `(\\d{1,2}):(\\d{2})\\b(?:\\s*${MIN})?`, clock),
    rule('T', `(\\d{1,3})\\s*(?:"|${SEC})`, (m) => +m[1]),
    rule('W', `(?:${w.race.source})${END}`, () => 'type'),
    rule('D', `(\\d+(?:[.,]\\d+)?)\\s*(?:${KM}|(${MI}))`, (m) => Math.round(num(m[1]) * 1000 * (m[2] ? MILE_KM : 1))),
    rule('D', `(\\d{2,5})\\s*${M}`, (m) => +m[1]),
    rule('X', `(?:x|\\*|${w.times.source})(?=[\\s\\d(,;:.]|$)`, () => 1),
    rule('(', `\\(`, () => 0),
    rule(')', `\\)`, () => 0),
    rule('+', `\\+|,|;|\\.|(?:${w.then.source})${END}`, (m) => m[0]),
    rule(':', `:`, () => 0),
    rule('-', `-`, () => 0),
    rule('/', `\\/`, () => 0),
    rule('W', `r\\s*[=:]?\\s*(?=\\d)`, () => 'rest'),
    rule('W', `R\\s*[=:]?\\s*(?=\\d)`, () => 'R'),
    rule('N', `(\\d+)`, (m) => +m[1]),
    rule('&', AND, () => 0),
    // « 10 min de course lente 3 min vite » : la course lente ne se partage pas.
    rule('W', `(?:${w.run.source})\\s+(?:${w.easy.source})${END}`, () => 'easy'),
    ...['end', 'warm', 'between', 'sets', 'every', 'during', 'rest', 'walk', 'easy', 'burst', 'fast', 'hill', 'down', 'line', 'pyramid', 'intervals', 'reps', 'beginner', 'alternate'].map(word),
  ]
}

/** Tout ce qu'il faut pour lire une langue, préparé à la première phrase. */
const ready = {}
function reader(language) {
  if (ready[language]) return ready[language]
  const w = WORDS[language]
  const names = longest(Object.keys(w.numbers))
  const units = either(w.hour, w.minute, w.second, w.metre, w.km, /miles?|mi/)
  const counted = `${units}|${either(w.times, w.reps, w.sets, w.hill, w.burst, w.line, w.intervals)}`
  const number = (name) => String(w.numbers[name])
  return (ready[language] = {
    rules: learn(w),
    filler: new Set([...SIGLES, ...w.filler.split(' ')]),
    session: new RegExp(`(?:${w.session.source})`),
    rewrite: [
      // « 5-minute », « 1.5-mile » ; « de 6 à 8 x 400 m ».
      [new RegExp(`(\\d)-(?=(?:${units})${END})`, 'g'), '$1 '],
      [new RegExp(`\\b(\\d{1,2}) (?:${w.to.source}) (?=\\d{1,2}\\s*(?:x|(?:${either(w.times, w.minute, w.second)})${END}))`, 'g'), '$1-'],
      // « six fois », « une minute », « zehnmal » : un nombre en lettres ne se lit que devant ce qui se compte.
      ...(w.glued ? [[new RegExp(`\\b(${names})(?=${w.glued}\\b)`, 'g'), (m) => `${number(m)} `]] : []),
      [new RegExp(`\\b(${names})\\b(?=\\s+(?:${counted})${END})`, 'g'), number],
      ...w.rewrite,
      // « une minute trente ».
      [new RegExp(`(\\d+)\\s*(?:${w.minute.source})\\s+(?:(?:${w.and.source})\\s+)?(${names})\\b(?!\\s*(?:${counted})${END})`, 'g'), (all, a, b) => (w.numbers[b] > 9 && w.numbers[b] < 60 ? `${a} min ${number(b)}` : all)],
      [/(\d)x(?=[\d(])/g, '$1 x '],
      [/\)\s*x/g, ') x '],
      // « 1 min. vite », « 1 Min. 30 Sek. » : un point d'abréviation ne sépare rien, ni celui
      // de la fin. « 3 min. 90 s de repos » : celui-là sépare.
      [new RegExp(`\\b(${units}|rec|recup)\\.(?!\\s*(?![0-5]?\\d\\s*(?:${w.second.source})${END})\\d+\\s*(?:${units})${END})`, 'g'), '$1'],
      [/[\s.,;:!]+$/, ''],
    ],
  })
}

function tokens(phrase, language) {
  const { rules, filler, rewrite } = reader(language)
  // « R » et « r » n'ont pas le même sens dans une séance — entre deux séries, entre
  // deux parties : la majuscule compte, sauf si toute la phrase est en majuscules.
  const shouted = phrase === phrase.toUpperCase() && /[A-Z]{3}/.test(phrase)
  // Un plan collé, une étape par ligne : la fin de ligne sépare.
  let s = fold(shouted ? phrase : phrase.replace(/\bR(?=\s*[=:]?\s*\d)/g, '\u0001')).replace(/\u0001/g, 'R').replace(/\s*\n\s*/g, ', ')
  for (const [from, to] of rewrite) s = s.replace(from, to)
  const list = []
  const unknown = []
  let tied = false
  while ((s = s.trimStart())) {
    const hit = rules.find(([, re]) => re.test(s))
    if (hit) {
      const m = s.match(hit[1])
      s = s.slice(m[0].length)
      if (hit[0] === '&') tied = true
      else {
        list.push({ k: hit[0], v: hit[2](m), tied })
        tied = false
      }
      continue
    }
    const w = s.match(/^[a-z\d/+]+|^./)[0]
    if (/[a-z\d]/.test(w) && !filler.has(w)) unknown.push(w)
    s = s.slice(w.length)
  }
  return { list, unknown }
}

/* ══ un : ce qui se compte ═════════════════════════════════════════════════ */

const EFFORT = ['hill', 'burst', 'fast']
const CALM = ['walk', 'rest', 'easy', 'down']
// Le plus parlant des mots d'un même chiffre : « récup 1 min en marchant », « 10 min de footing d'échauffement ».
const RANK = ['every', 'R', 'between', 'warm', 'end', ...CALM, ...EFFORT, 'during']
const names = (t, ...list) => t?.k === 'W' && list.includes(t.v)
const counts = (t) => t?.k === 'X' || names(t, 'sets', 'reps', 'intervals', 'hill', 'burst', 'line')
/** Un nombre sans unité, dans un carnet : « r2 » et « 3/2 », des minutes ; « r90 » et « 30/30 », des secondes ; « 200/200 », des mètres. */
const bare = (v) => (v < 10 ? { s: v * 60 } : v < 100 || v % 50 ? { s: v } : { m: v })
const PAIR = (t) => t?.k === 'N' && (t.v < 10 || [15, 20, 30, 40, 45, 60].includes(t.v) || t.v >= 100)
/** Une durée ou une distance ; un nombre nu d'au moins cinquante est une distance (« 10 x 400 »). */
const amount = (t) => (t?.k === 'T' ? { s: t.v } : t?.k === 'D' || (t?.k === 'N' && t.v >= 50) ? { m: t.v } : null)
const digit = (t) => ['T', 'D', 'N', 'A'].includes(t?.k)

/**
 * Range les mots lus : A, un chiffre qui se court ; X, « 8 fois » ; S, « 2 séries » ;
 * une parenthèse ne reste que si elle suit un compte ; « - » ne lie que deux chiffres.
 */
function tidy(T) {
  const L = []
  const groups = []
  // Un « - » ou une virgule entre deux chiffres, le second n'étant ni un compte, ni une pause.
  const joins = (i) => digit(T[i - 1]) && digit(T[i + 1]) && !(T[i + 1].k === 'N' && counts(T[i + 2])) && !(names(T[i + 2], ...CALM, 'warm', 'end', 'between') && !digit(T[i + 3]))
  const listed = (i) => T[i]?.v === ',' && joins(i) && T[i - 2]?.k !== 'X' && !names(T[i - 2], ...CALM, 'warm', 'end')
  const push = (size, more) => L.push({ k: 'A', ...size, bound: ['X', 'S', '('].includes(L.at(-1)?.k), first: !L.some((t) => t.k === 'A' || t.k === 'X'), ...more })
  for (let i = 0; i < T.length; i += 1) {
    const [token, next, after, last] = [T[i], T[i + 1], T[i + 2], L.at(-1)]
    const { k, v } = token
    if (k === 'N' && counts(next)) {
      // « 8 x », « 6 répétitions », « 2 séries », « 5 côtes », « 10 hill sprints ».
      const what = names(next, 'hill', 'burst', 'line') ? next.v : null
      i += 1
      while (what && names(T[i + 1], 'hill', 'burst', 'fast', 'reps')) i += 1
      if (last?.k === 'X' && v === 1 && what) last.what = what
      // « 1 min 30 dans une côte » : un endroit, rien à compter.
      else if (last?.k === 'A' && v === 1 && what && !digit(T[i + 1])) L.push({ k: 'W', v: what })
      else {
        // « 2 x 10 x 30/30 » : deux séries de dix.
        if (last?.k === 'X') last.k = 'S'
        L.push({ k: names(next, 'sets') ? 'S' : 'X', n: v, what })
      }
    } else if (k === 'N' && next?.k === '-' && after?.k === 'N' && counts(T[i + 3])) {
      // « 6-8 x 400 m » : le plus petit des deux.
      after.v = v
      i += 1
    } else if (k === 'N' && next?.k === '-' && after?.k === 'T' && T[i - 1]?.k !== '-' && v * 60 < after.v && (names(T[i - 1], ...CALM, 'warm', 'end') || (names(T[i + 3], ...CALM, 'warm', 'end') && !digit(T[i + 4])))) {
      // « 1-2 min de repos » : le plus long des deux.
      i += 1
    } else if (k === 'N' && ['/', '-'].includes(next?.k) && PAIR(token) && PAIR(after) && (next.k === '/' || (v < 100 && v >= 10)) && ![T[i - 1]?.k, T[i + 3]?.k].some((x) => x === '-' || x === '/')) {
      // « 30/30 », « 3/2 ».
      push(bare(v))
      L.push({ k: '/' })
      push(bare(after.v))
      i += 2
    } else if (k === 'X') {
      if (next?.k === 'N') {
        // « 1 min vite x 8 ».
        L.push({ k: 'X', n: next.v, late: true })
        i += 1
      }
    } else if (k === '(') {
      const nested = T[i + 1]?.k === 'N' && counts(T[i + 2])
      const group = ['X', 'S'].includes(last?.k)
      if (group) last.k = nested ? 'S' : 'X'
      if (group && !nested) L.push({ k: '(' })
      groups.push(group)
    } else if (k === ')') {
      if (groups.pop()) L.push({ k: ')' })
    } else if (k === ':') {
      // « 30 min : 2 min vite, 1 min doux » : la durée de tout.
      if (last?.k === 'A' && L.length === 1) last.role = 'during'
    } else if (k === '-' || k === '/') {
      // « 400-300-200 » et « 3/2/1 » s'enchaînent ; « 400 m - 1 min de récup » sépare.
      const chained = k === '-' || T[i - 2]?.k === '/' || T[i + 2]?.k === '/'
      L.push(!chained ? { k: '/' } : joins(i) ? { k: '-' } : { k: '+', v: ',' })
    } else if (k === '+') {
      // « 1 min, 2 min, 3 min, 2 min, 1 min » : trois chiffres à la suite, c'est une pyramide.
      if (listed(i) && (listed(i - 2) || listed(i + 2))) L.push({ k: '-' })
      else if (last?.k !== '+') L.push({ k, v })
      else if (v === '+') last.v = v
    } else if (k === 'T' && token.tied && last?.k === 'A' && last.s && !(last.bound && names(next, ...CALM)) && last.s % (last.s % 3600 ? 60 : 3600) === 0 && v < (last.s % 3600 ? 60 : 3600)) {
      // « 1 minute et 30 secondes ». « 10 fois 1 minute et 30 secondes de repos » : l'effort, puis la pause.
      last.s += v
    } else if (k === 'N' && names(last, 'rest', 'R', 'between')) push(bare(v))
    else if (amount(token)) push(amount(token))
    else if (k !== 'W' || RANK.includes(v)) L.push(token)
  }
  return L
}

/* ══ deux : à quel chiffre va chaque mot ═══════════════════════════════════ */

/**
 * Ce que coûte un chiffre avec ces mots-là. Un chiffre peut rester sans mot s'il est
 * compté (« 8 x 400 m »), un peu moins s'il ouvre la phrase ; ailleurs, il en manque un.
 */
function cost({ bound, first }, words) {
  if (!words.length) return bound ? 0 : first ? 0.5 : 1
  const calms = new Set(words.filter((w) => !EFFORT.includes(w) && w !== 'during'))
  const calm = calms.size > 0
  // « course lente », « marche rapide ».
  if (calm && words.some((w) => EFFORT.includes(w))) return 0.75
  // « 8 x 1 min lent 1 min vite », « 400 m récup 1 min en trottinant, 10 fois ».
  if (calm && (bound || (first && words.includes('rest')))) return 0.5
  // « récup 1 min en marchant 10 min tranquille » : marcher va avec la récup.
  return (calms.has('rest') || !calm ? 0 : (calms.size - 1) / 10) + (calm && first ? 0.25 : 0)
}

/**
 * On dit « 1 min vite » comme « vite 1 min », « récup 1 min en trottinant » comme
 * « 1 min de récup ». Entre deux chiffres, les premiers mots vont à celui d'avant, les
 * autres à celui d'après : on garde le partage qui laisse le moins de chiffres seuls.
 */
function deal(amounts, gaps) {
  // Chaque partage déjà compté se garde : une longue phrase prenait trois secondes.
  const seen = {}
  const from = (k, lead) => (seen[`${k} ${lead.length}`] ??= cheapest(k, lead))
  const cheapest = (k, lead) => {
    const [a, gap] = [amounts[k], gaps[k + 1]]
    if (k === amounts.length - 1) return { price: cost(a, [...lead, ...gap]), words: [[...lead, ...gap]] }
    let best = null
    // « 8 x 1 min vite 1 min » : le mot d'effort est au chiffre qu'il suit.
    const least = !lead.length && (EFFORT.includes(gap[0]) || (!a.bound && ['warm', 'end'].includes(gap[0]))) ? 1 : 0
    for (let cut = least; cut <= gap.length; cut += 1) {
      const own = [...lead, ...gap.slice(0, cut)]
      const others = from(k + 1, gap.slice(cut))
      const price = cost(a, own) + others.price
      if (!best || price < best.price) best = { price, words: [own, ...others.words] }
    }
    return best
  }
  from(0, gaps[0]).words.forEach((words, k) => {
    const a = amounts[k]
    a.role = RANK.find((w) => words.includes(w) && !(a.bound && words.some((x) => EFFORT.includes(x)) && !EFFORT.includes(w)))
  })
}

/** Donne à chaque chiffre son rôle, et retire les mots : il ne reste que des chiffres et des comptes. */
function share(L) {
  let [amounts, gaps] = [[], [[]]]
  for (const token of [...L, { k: 'fin' }]) {
    if (token.k === 'A' && !token.role) {
      amounts.push(token)
      gaps.push([])
    } else if (token.k === 'W') gaps.at(-1).push(token.v)
    else {
      if (amounts.length) deal(amounts, gaps)
      ;[amounts, gaps] = [[], [[]]]
    }
  }
  const list = L.filter((token) => token.k !== 'W')
  // Qui débute trottine : sans rien de plus vite, « 1 min de footing, 1 min de marche,
  // 10 fois », c'est là l'effort. Dix minutes de footing devant restent l'échauffement.
  const all = list.filter((token) => token.k === 'A')
  const easy = all.filter((a) => a.role === 'easy')
  const plain = all.some((a) => EFFORT.includes(a.role) || (a.bound && !a.role)) || list.some((token) => token.what)
  if (!plain && all.some((a) => a.role === 'walk' || a.role === 'rest') && (list.some((token) => token.k === 'X') || all.some((a) => a.role === 'during'))) {
    const [bound, short] = [easy.filter((a) => a.bound), easy.filter((a) => !long(a))]
    for (const a of bound.length ? bound : short.length ? short : easy) a.role = 'fast'
  }
  return list
}

/* ══ trois : la séance ═════════════════════════════════════════════════════ */

const SIGNS = ['warm', 'sets', 'reps', 'rest', 'R', 'burst', 'line', 'pyramid', 'intervals', 'beginner', 'alternate', 'every']
/** Est-ce une séance ? « 15 km plat » est une boucle, « Côte Pavée » un quartier. */
const looksLikeWorkout = (L, has, phrase, session) =>
  L.some(({ k }, i) => ['X', 'S', 'E'].includes(k) || (['/', '-'].includes(k) && (L[i + 2]?.k === '-' || (L[i - 1]?.k === 'A' && L[i + 1]?.k === 'A')))) ||
  SIGNS.some(has) ||
  (has('fast') && (has('easy') || has('walk'))) ||
  session.test(fold(phrase))

// En dessous, ce n'est ni un échauffement ni un retour au calme, mais une pause.
const long = (q) => q.s >= WARM_MIN_S || q.m >= 1000
const same = (a, b) => a?.s === b?.s && a?.m === b?.m

/**
 * Lit la phrase. `null` si ce n'est pas une séance, sinon l'un de :
 * `{ beginner }`, `{ hills }`, `{ intervals, total }` — demandé sans un chiffre —, ou
 * `{ before, series: [{ n, efforts, hill, pace }], after, rest, between, walk, total, unknown }`.
 * Un effort sans durée ni distance vaut `{ x: 1 }` : c'est ce qu'il faudra demander.
 * Une récupération qui n'est pas celle de toute la séance est sur son effort (`rest`).
 */
function read(phrase, language) {
  const { list, unknown } = tokens(phrase, language)
  const has = (v) => list.some((t) => names(t, v))
  const tidied = tidy(list)
  if (!looksLikeWorkout(tidied, has, phrase, reader(language).session)) return null
  const L = share(tidied)

  const r = { before: null, series: [], after: null, rest: null, between: null, walk: false, total: null, unknown }
  const { series } = r
  // Des efforts lus : sans compte encore, en train de s'enchaîner, et ceux dont on
  // n'a pas lu la récupération.
  let open = []
  let chain = []
  let fresh = []
  let times = null
  let what = null
  let sets = null
  let from = 0
  let every = null
  let group = false

  const close = (n, items, more = {}) => {
    if (!items.length) return
    const efforts = items.map((o) => o.e)
    // « pyramide 1 2 3 2 1 minutes » : l'unité, dite une fois, vaut pour tous ; jamais
    // dite, ce sont des minutes.
    const inMetres = efforts.findLast((e) => e.s || e.m)?.m
    for (const e of efforts) {
      if (e.n === undefined) continue
      if (inMetres) e.m = e.n
      else e.s = e.n * 60
      delete e.n
    }
    series.push({ n, efforts, ...(items.some((o) => o.hill) && { hill: true }), ...more })
  }
  const closeChain = () => {
    close(times ?? 1, chain, what ? { what } : {})
    ;[chain, times, what] = [[], null, null]
  }
  // « 5 min vite, 4 x 400 m » : les cinq minutes viennent d'abord.
  const flush = () => {
    close(1, open.filter((o) => o.named))
    open = open.filter((o) => !o.named)
  }
  const repeat = () => {
    const once = series.slice(from)
    // « 1000 séries » se refuse plus loin : inutile de les écrire une à une.
    if (sets > MAX_FAST && once.length) once[0].n *= sets
    else for (let k = 1; k < sets; k += 1) series.push(...once)
    sets = null
  }
  const recover = (q, walk = false) => {
    for (const e of fresh) e.rest = q
    fresh = []
    r.rest ??= q
    r.walk ||= walk
  }
  // « 10 min d'échauffement, 5 min de footing, 8 x 400 m » : quinze minutes en tout.
  const warmUp = (q) => (r.before = r.before?.s && q.s ? { s: r.before.s + q.s } : q)
  const begun = () => series.length > 0 || open.length > 0 || chain.length > 0

  for (let i = 0; i < L.length; i += 1) {
    const token = L[i]
    const { k, role } = token
    const [prev, next] = [L[i - 1], L[i + 1]]
    const calm = CALM.includes(role)
    const nothingLeft = !L.slice(i + 1).some((t) => ['A', 'X', 'S', 'N'].includes(t.k))
    const runs = next?.k === 'A' && (!next.role || EFFORT.includes(next.role))

    if (k === 'S') {
      // « 2 séries de 8 x 200 m » : la série se répète. « 5 séries de 400 m » : cinq
      // fois, tout simplement.
      flush()
      const stop = L.findIndex((t, j) => j > i && t.v === '+')
      const inside = L.slice(i + 1, stop < 0 ? undefined : stop).filter((t) => t.k === 'N' || (t.k === 'A' && (!t.role || EFFORT.includes(t.role))))
      if (next?.k === 'X' || next?.k === 'S' || inside.length > 1) [sets, from] = [token.n * (sets ?? 1), series.length]
      else times = token.n
    } else if (k === 'X' && !runs && next?.k !== '(' && next?.k !== 'N' && !token.what && begun()) {
      // « 400 m vite, 200 m lent, 8 fois », « (10 x 30/30) x 2 » : le compte vient à la fin.
      // Pendant qu'on tape, une parenthèse peut être encore ouverte : il la referme.
      closeChain()
      group = false
      const named = open.filter((o) => o.named)
      const bare = open.filter((o) => !o.named && !long(o.e))
      const taken = named.length ? named : bare.length ? bare.splice(0, 1) : open.slice(-1)
      if (taken.length) close(token.n, taken)
      else if (series.at(-1).n === 1) series.at(-1).n = token.n
      else {
        ;[sets, from] = [token.n, series.length - 1]
        repeat()
      }
      // « 1 min vite, 2 min, 8 fois » : le second chiffre, sans un mot, est la pause.
      if (bare.length === 1 && !r.rest) {
        fresh = taken.map((o) => o.e)
        recover(bare[0].e)
      }
      open = open.filter((o) => !taken.includes(o) && o.e !== r.rest)
    } else if (k === 'X') {
      flush()
      ;[times, what] = [token.n, token.what]
      // « 5 côtes », sans dire de combien.
      if (what && !runs && next?.k !== '(' && next?.k !== 'N') {
        chain = [{ e: { x: 1 }, hill: what === 'hill' }]
        fresh.push(chain[0].e)
        closeChain()
      }
    } else if (k === '(') group = true
    else if (k === ')') {
      group = false
      closeChain()
      repeat()
    } else if (k === 'P' || k === 'Q' || k === 'E') {
      // « 8 x 400 m en 1'30 » : un temps de passage ; au-dessus de 2'30, une allure au kilomètre,
      // sauf sur les longues (« 3 km en 12 min ») : la plus rapide des deux qui se court.
      const waiting = open.length && fresh.at(-1) === open.at(-1).e
      const m = k === 'E' && (prev?.k === 'A' ? prev.m : series.at(-1)?.efforts[0].m)
      if (k === 'E' && !m && token.v > 600) {
        // « 6 x 1 min vite en 45 min » : la durée de la sortie.
        r.total = { s: token.v }
        continue
      }
      const pass = m ? Math.round(token.v / (m / 1000)) : token.v
      const pace = token.v < 150 || (pass >= 150 && pass < token.v) ? pass : token.v
      const alike = m ? series.filter((x) => x.efforts[0].m === m) : []
      if (waiting) close(1, [open.pop()], { pace })
      else if (alike.length) for (const x of alike) x.pace = pace
      else for (const x of series) x.pace ??= pace
    } else if (k === 'N') {
      const o = { e: { n: token.v } }
      const listed = has('pyramid') || [prev?.k, next?.k].some((x) => x === '-' || x === 'N')
      if (listed && (group || prev?.k === '-' || next?.k === '-')) {
        chain.push(o)
        fresh.push(o.e)
        if (!group && next?.k !== '-') closeChain()
      } else if (listed || (has('intervals') && !begun())) {
        open.push(o)
        fresh.push(o.e)
      } else {
        // « 6 x 45 » : quarante-cinq quoi ? Un chiffre sans unité se dit, il ne se devine pas.
        unknown.push(String(token.v))
        if (times !== null) {
          chain = [{ e: { x: 1 } }]
          fresh.push(chain[0].e)
          closeChain()
        }
      }
    } else if (k === 'A') {
      const q = token.m === undefined ? { s: token.s } : { m: token.m }
      // Un chiffre compté est l'effort, même lent, à moins que l'effort ne vienne après :
      // « 8 x 1 min lent, 1 min vite ».
      const ahead = L.slice(i + 1).find((t) => ['A', 'X', 'S'].includes(t.k))
      if (role === 'during') r.total = q
      else if (role === 'every') every = q
      else if (role === 'between') r.between = q
      else if (role === 'warm') warmUp(q)
      else if (role === 'end') r.after = q
      else if (role === 'R') {
        if (series.length > 1 || sets || series.some((x) => x.efforts.length > 1)) r.between = q
        else recover(q)
      } else if (calm && !(token.bound && times !== null && !EFFORT.includes(ahead?.role))) {
        const later = L.slice(i + 1)
        const warms = long(q) || (later.find((t) => t.k !== '+')?.k ?? '').match(/[XS]/) || (!r.before && later.some((t) => CALM.includes(t.role)))
        if (!begun() && times === null && role !== 'rest' && warms) warmUp(q)
        else if (begun() && !fresh.length) r.after = q
        else if (nothingLeft && long(q) && ((r.before && (open.length || series.at(-1)?.n === 1 || same(q, r.before))) || (role === 'rest' && prev?.v === '+'))) r.after = q
        else recover(q, role === 'walk')
      } else {
        const o = { e: q, named: EFFORT.includes(role), hill: role === 'hill' || (what === 'hill' && times !== null) }
        const unsaid = !role && !token.bound
        const asked = series.at(-1)?.efforts[0].x && series.at(-1)
        // « allure : 400 m en 3'05 » : la distance dit de quelle série on parle.
        if (next?.k === 'E' && times === null && series.some((x) => x.efforts[0].m === q.m)) continue
        if (unsaid && fresh.length && (prev?.k === '/' || (q.s < WARM_MIN_S && !asked && prev?.k !== '-' && next?.k !== '-' && (series.length || fresh.at(-1).m)))) recover(q)
        else if (unsaid && !begun() && next?.k === '+' && L.slice(i + 1).some((t) => t.what || t.bound || ['-', 'N'].includes(t.k) || EFFORT.includes(t.role))) r.before = q
        else if (unsaid && asked && !long(q) && prev?.k !== '-' && next?.k !== '-') asked.efforts = [q]
        else if (unsaid && series.length && !group && q.s && nothingLeft && prev?.k === '+') r.after = q
        else {
          fresh.push(q)
          if (group || times !== null || prev?.k === '-' || next?.k === '-') {
            chain.push(o)
            if (!group && next?.k !== '-') closeChain()
          } else if (unsaid && series.length && q.m && prev?.k === '+') close(1, [o])
          else open.push(o)
        }
      }
    }
  }
  closeChain()
  const loose = open.filter((o) => !o.named)
  // « 45 min avec 5 accélérations » : ce qui reste seul dit la durée de tout.
  if (loose.length === 1 && (series.length || open.length > 1) && !has('pyramid')) {
    r.total ??= loose[0].e
    open = open.filter((o) => o.named)
  }
  close(1, open)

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
  if (series.length === 1 && has('hill')) first.hill = true
  repeat()
  for (const { efforts } of series) for (const e of efforts) if (same(e.rest, r.rest)) delete e.rest

  const lone = series.length === 1 && first.n === 1 && first.efforts.length === 1 && !r.before && !r.rest
  if (series.length && !lone) return r
  if (has('beginner') || (has('alternate') && has('walk'))) return { beginner: true, unknown }
  if (has('hill') && !series.length) return { hills: true, unknown }
  if (has('intervals')) return { intervals: true, total: first?.efforts[0] ?? r.total, unknown }
  return null
}

/**
 * Lit la phrase, dans la langue de l'app. Une séance gardée avant d'en changer, ou
 * écrite dans une autre, se comprend quand même : la langue où il se perd le moins
 * de mots l'emporte, celle de l'app en cas d'égalité.
 */
export function readWorkout(phrase, language = lang()) {
  const lost = (r) => (r ? r.unknown.length : 1)
  let best = read(phrase, language)
  for (const other of Object.keys(WORDS)) {
    if (!lost(best)) break
    const r = other === language ? null : read(phrase, other)
    if (r && lost(r) < lost(best)) best = r
  }
  return best
}

/** Un temps ou une distance de sortie, et rien d'autre : c'est une boucle, pas une séance. */
export const asksLoop = (phrase, language = lang()) => tokens(phrase, language).list.some((t) => (t.k === 'T' && t.v >= 1200) || (t.k === 'D' && t.v >= 2000))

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

// Une séance simple, écrite comme on la dirait : Milo sait relire ce qu'il écrit.
const SAID = { walk: '{n} fois {a} de course, {b} de marche', fast: '{n} fois {a} vite, {b} doucement', hill: '{n} côtes de {a}' }
export const phraseOf = ({ kind, n, fast, slow }) => t(SAID[kind], { n, a: partWords(fast), b: slow && partWords(slow) })
/** De quoi commencer sans écrire : un mot court pour l'accueil, et la phrase entière. */
export const examples = () => [
  { label: t('Courir, marcher'), text: phraseOf(workoutOf('walk')) },
  { label: t('{n} fois {v}', { n: 5, v: '400 m' }), text: phraseOf({ kind: 'fast', n: 5, fast: { m: 400 }, slow: { s: 90 } }) },
  { label: t('En côte'), text: phraseOf(workoutOf('hill')) },
]

/** « 5 côtes », « 10 accélérations » : ce qu'on fait, combien de fois. */
const many = (n, what) =>
  what === 'hill' ? tn('{n} côte', '{n} côtes', n) : what === 'burst' ? tn('{n} accélération', '{n} accélérations', n) : what === 'line' ? tn('{n} ligne droite', '{n} lignes droites', n) : `${n} ${t('fois')}`
const key = (p) => JSON.stringify([p.s ?? null, p.m ?? null])
/** « 15, 10, 5 min », « 600, 400, 300 m » ; les unités se mêlent rarement, alors on les répète. */
function listed(efforts) {
  if (efforts.length > 1 && efforts.every((e) => e.m)) return `${efforts.map((e) => e.m).join(', ')} m`
  if (efforts.length > 1 && efforts.every((e) => e.s && e.s % 60 === 0)) return `${efforts.map((e) => e.s / 60).join(', ')} min`
  return efforts.map(partWords).join(', ')
}
/** Ce qu'on lit sous la frise : « 4 × 1200 m », « 15, 10, 5 min », « 5 côtes ». */
function titleOf({ n, efforts, what }) {
  if (efforts[0].x) return many(n, what)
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
  if (!hill && series.some((x) => x.hill)) notes.push(t('Les côtes se feront sur du plat, en forçant pareil.'))
  const rest = read.rest ?? answers.rest ?? null
  const needsRest = !hill && count > 1 && !rest
  const ask = asked ? 'effort' : needsRest ? 'rest' : null
  const efforts = series.flatMap((x) => x.efforts)
  const everyPart = [...efforts, ...efforts.map((e) => e.rest), rest, read.between].filter(Boolean)
  if ([count, ...series.map((x) => x.n), ...everyPart.map((p) => p.s ?? p.m ?? p.x)].some((v) => !(v > 0 && v < Infinity))) {
    return { problem: t('Un chiffre ne va pas : écris par exemple « {x} ».', { x: t('{n} fois {v}', { n: 8, v: '1 min' }) }), unknown }
  }
  if (count > MAX_FAST) return { problem: t('{n} fois, c’est trop pour une sortie.', { n: count }), unknown }
  if (everyPart.some((p) => p.s > TOO_LONG.s || p.m > TOO_LONG.m)) return { problem: t('Une partie dure trop longtemps pour une séance.'), unknown }

  const parts = []
  series.forEach((x, k) => {
    for (let n = 0; n < x.n; n += 1) {
      x.efforts.forEach((e, j) => {
        const { x: missing, rest: ownRest, ...own } = e
        parts.push({ fast: true, ...(missing ? { s: 60, ask: true } : own), ...(x.pace && { pace: x.pace }) })
        // Entre deux séries, on souffle plus longtemps, si c'est écrit.
        const over = j === x.efforts.length - 1 && (n === x.n - 1 ? k < series.length : x.efforts.length > 1)
        parts.push(hill ? { back: true } : { ...((over && read.between) || ownRest || rest || { s: 60 }) })
      })
    }
  })
  parts.pop()

  const kind = hill ? 'hill' : read.walk ? 'walk' : 'fast'
  const paces = workoutPaces(kind, easy)
  if (workoutSeconds(parts, paces) > MAX_WORK_S) return { problem: t('Plus de quatre heures en tout : c’est trop pour une séance.'), unknown }
  const wish = read.before ?? null
  let warm = wish ? (wish.s ?? (wish.m / 1000) * paces.easy) : null
  if (!warm && read.total) {
    const whole = read.total.s ?? (read.total.m / 1000) * paces.easy
    warm = Math.max(WARM_MIN_S, (whole - workoutSeconds(parts, paces)) / 2)
  }
  if (warm > WARM_MAX_S) {
    notes.push(t('L’aller sert d’échauffement : vingt minutes au plus.'))
    warm = WARM_MAX_S
  }
  const { fast, ...effort } = parts[0]
  const slow = parts[1] ?? { s: 60 }
  const plain = alike && !read.between && series.every((x) => !x.pace) && !efforts.some((e) => e.rest)
  return {
    ask,
    about: asked ? many(asked.n, asked.what) : null,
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
  // `fold` écrit « œ » et « ß » en deux lettres : sans ça, la coupe se décalait d'autant.
  const text = phrase.replace(/œ/g, 'oe').replace(/ß/g, 'ss').replace(/''/g, '"')
  const at = fold(text).indexOf(word)
  return at < 0 ? word : text.slice(at, at + word.length)
}
