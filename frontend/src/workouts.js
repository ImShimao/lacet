/**
 * Les séances, côté écran : les réglages de chacune, leur nom et leur dessin.
 *
 * Une séance réglée : `{ kind, n, fast, slow }`, chaque partie en secondes (`s`)
 * ou en mètres (`m`). Le moteur, lui, ne reçoit que des parties à la file
 * (`engine/workoutParts.js`) : une pyramide se place comme le reste.
 *
 * Écrite à Milo (`milo.js`), elle garde sa phrase (`text`) et ses réponses, son nom,
 * et ses propres `parts` quand elles ne se ressemblent pas ; `warm_s` : l'échauffement demandé.
 */
import { WARM_S, paceOf, partLengths, workoutPaces, workoutParts } from './engine/workoutParts'
import { t } from './i18n'

/** Les trois séances : leur nom, et les mots de leurs deux moitiés. */
export const KINDS = {
  walk: { label: 'Courir, marcher', sub: 'pour commencer', fast: 'en courant', slow: 'en marchant', here: 'Cours ici' },
  fast: { label: 'Vite, doucement', fast: 'vite', slow: 'doucement', here: 'Vite ici' },
  hill: { label: 'En côte', fast: 'en montant', slow: 'redescendre', here: 'Monte ici' },
}

const DEFAULTS = {
  walk: { n: 8, fast: { s: 60 }, slow: { s: 90 } },
  fast: { n: 8, fast: { s: 60 }, slow: { s: 60 } },
  hill: { n: 8, fast: { s: 45 } },
}

// Les crans qui se courent : par quinze secondes au début, par minutes ensuite.
const SECONDS = [15, 20, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360, 480, 600, 720, 900, 1200]
const METRES = [100, 200, 300, 400, 500, 600, 800, 1000, 1200, 1500, 2000, 3000, 4000]
export const TIMES = [2, 30]

const good = (part) => part && (part.s > 0 || part.m > 0)

const whole = (w, kind = w?.kind) => Boolean(w && KINDS[kind] && Number.isInteger(w.n) && good(w.fast) && (kind === 'hill' || good(w.slow)) && (!w.parts || (Array.isArray(w.parts) && w.parts.every((p) => p?.back || good(p)))))

/** Ce que le téléphone a gardé : les derniers réglages, et les séances au cœur. Une séance abîmée est laissée de côté. */
export const keptWorkouts = (stored) => ({
  last: Object.fromEntries(Object.entries(stored?.last ?? {}).filter(([kind, w]) => whole(w, kind === 'mine' ? w?.kind : kind))),
  kept: (stored?.kept ?? []).filter((w) => whole(w)),
})

/** Les réglages d'une séance : les derniers (`kept`, par séance), sinon ceux de départ. */
export function workoutOf(kind, kept = null) {
  const last = kept?.[kind]
  const { n, fast, slow } = whole(last, kind) ? last : DEFAULTS[kind]
  return { kind, n, fast, ...(kind === 'hill' ? {} : { slow }) }
}

/** Le cran d'après, ou d'avant. */
export function step(part, d) {
  const [key, list] = part.m ? ['m', METRES] : ['s', SECONDS]
  const v = part[key]
  const next = d > 0 ? list.find((x) => x > v) : list.filter((x) => x < v).at(-1)
  return { [key]: next ?? v }
}

/** Les parties rapides en mètres, ou en minutes : le cran le plus proche du même effort. */
export function inMetres(w, easy, metres) {
  if (Boolean(w.fast.m) === metres) return w
  const { fast } = workoutPaces(w.kind, easy)
  const [key, list, v] = metres ? ['m', METRES, (w.fast.s / fast) * 1000] : ['s', SECONDS, (w.fast.m / 1000) * fast]
  return { ...w, fast: { [key]: list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)) } }
}

/** Le chiffre et son unité, à part : « 1:30 » et « min », « 400 » et « m ». */
export function partText({ s, m }) {
  if (m) return [String(m), 'm']
  if (s < 60) return [String(s), 's']
  return [s % 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : String(s / 60), 'min']
}

/** « 1 min 30 », « 45 s », « 400 m ». */
export function partWords({ s, m }) {
  if (m) return `${m} m`
  if (s < 60) return `${s} s`
  return `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60}` : ''}`
}

export const workoutName = (w) => w.name ?? `${w.n} × ${partWords(w.fast)}`
export const workoutLine = (w) => `${workoutName(w)} · ${w.text ? t('La mienne') : t(KINDS[w.kind].label)}`
export const workoutAsk = (w) => ({ kind: w.kind, parts: w.parts ?? workoutParts(w), ...(w.warm_s && { warm_s: w.warm_s }) })
export const warmSeconds = (kind) => WARM_S[kind] ?? WARM_S.default
/** Jusqu'où mène l'échauffement, en mètres : c'est là que Lacet cherche le bon chemin. */
export const warmMetres = (kind, easy) => (warmSeconds(kind) / workoutPaces(kind, easy).easy) * 1000

/** Les parties, en barres : haut, c'est vite. */
function bars(kind, parts, paces, before, after) {
  const metres = partLengths(parts, paces)
  return [
    { tone: 'calm', s: before },
    ...parts.map((p, i) => ({ tone: p.ask ? 'ask' : p.fast ? 'fast' : kind === 'walk' ? 'walk' : 'slow', s: p.s ?? (metres[i] / 1000) * paceOf(p, paces) })),
    { tone: 'calm', s: after },
  ]
}

/** Le dessin d'une séance qu'on règle : l'aller et le retour y sont supposés. */
export const friezeOf = (w, easy) => {
  const warm = w.warm_s ?? warmSeconds(w.kind)
  return bars(w.kind, w.parts ?? workoutParts(w), workoutPaces(w.kind, easy), warm, warm)
}

/** Le dessin d'une séance trouvée, avec ses vrais temps d'aller et de retour. */
export const friezeOfRoute = ({ kind, parts, paces, warm_s, home_s }) => bars(kind, parts, paces, warm_s, home_s)

const same = (a, b) => JSON.stringify(workoutAsk(a)) === JSON.stringify(workoutAsk(b)) && a.kind === b.kind
export const isKept = (list, w) => list.some((x) => same(x, w))
export const toggleKept = (list, w) => (isKept(list, w) ? list.filter((x) => !same(x, w)) : [w, ...list])
