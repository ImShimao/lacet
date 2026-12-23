/**
 * Le grand rangement : les sorties et les favoris, un fichier chacun.
 *
 * Tout tenait dans le petit stockage de la page, cinq mégaoctets pour toute
 * l'app : quarante favoris, vingt-cinq sorties complètes, et les plus vieilles
 * partaient. Ici, seule la place du téléphone compte.
 *
 * **Les fichiers sont la vérité, la liste n'en est qu'un résumé.** `liste.json`
 * porte de chaque sortie ses chiffres et un dessin léger, de quoi ouvrir l'app
 * d'une seule lecture. Abîmée — l'app coupée au milieu d'une écriture —, elle a
 * un double, et se refait sinon depuis les fichiers. On écrit donc toujours les
 * fichiers d'abord, la liste ensuite, et l'on supprime en dernier : coupée entre
 * deux, l'app garde une sortie de trop, jamais une de moins.
 *
 * Un fichier ne se réécrit pas : un nom, une note changés vivent dans la liste.
 * Le réécrire risquait la trace entière pour un mot.
 *
 * `disk` : `{ list(), read(nom), write(nom, texte), remove(nom) }` — des
 * fichiers dans l'app (`native.js`), IndexedDB dans l'aperçu.
 */

import { store } from './engine/store'
import { bestTimes } from './knownRoutes'
import { keyOf } from './offlineMaps'
import { brief } from './storage'
import { simplify } from './trail'

const INDEX = 'liste.json'
// Son double, écrit après elle : coupées toutes les deux au même instant, jamais.
const SPARE = 'liste-2.json'
// L'ancien rangement, tel qu'il était au moment du passage : le filet.
const BEFORE = 'avant.json'
const PREFIX = { favorites: 'fav-', history: 'run-' }
const KINDS = Object.keys(PREFIX)
// La sortie qui vient de finir, écrite d'un coup dans le petit stockage en
// attendant que son fichier le soit : l'app peut être coupée entre les deux.
const JUST_RUN = 'lacet.derniere'
// Le dessin de la liste : au-delà, une vignette n'y gagne rien.
const DRAWN_M = 8
const AT_ONCE = 8

let disk = null
let lists = null
let queue = Promise.resolve()
let round = 0
let failedAt = null
// Les fichiers pas encore écrits : on les lit ici, et on les retente.
const unwritten = new Map()

export const vaultLists = () => lists
export const vaultFailure = () => failedAt
/** Tout ce qui devait être écrit l'est, ou a échoué. */
export const settled = () => queue

const sameAs = { favorites: keyOf, history: (r) => r.ranAt || `${r.id}|${r.name}` }
let serial = 0
const newName = (kind) => `${PREFIX[kind]}${Date.now().toString(36)}-${(serial += 1).toString(36)}${Math.random().toString(36).slice(2, 6)}.json`

const parse = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** L'entrée telle qu'elle va dans son fichier, sans ce que la liste y ajoute. */
const bare = ({ file, bytes, light, traced, ...entry }) => entry

/** Ce que la liste garde d'une entrée : tout, sauf ce qui pèse. */
function lighten(kind, entry, file, bytes) {
  const traced = entry.track?.length > 1
  const line = traced ? entry.track : entry.geometry
  const { geometry, elevation_profile, instructions, segments, crossings, ...rest } = entry
  const kept = kind === 'history' ? { ...brief(entry), bests: entry.bests ?? bestTimes(entry) ?? undefined } : rest
  return { ...bare(kept), ...(line?.length > 1 && { geometry: simplify(line, DRAWN_M) }), ...(traced && { traced }), light: true, file, bytes }
}

// Le dessin s'écrit en écarts, au mètre près : quatre fois moins de texte.
const pack = (line) => {
  let [x, y] = [0, 0]
  return line.flatMap(([lon, lat]) => {
    const [a, b] = [Math.round(lon * 1e5), Math.round(lat * 1e5)]
    const step = [a - x, b - y]
    ;[x, y] = [a, b]
    return step
  })
}
const unpack = (steps) => {
  let [x, y] = [0, 0]
  const line = []
  for (let i = 0; i < steps.length; i += 2) {
    x += steps[i]
    y += steps[i + 1]
    line.push([x / 1e5, y / 1e5])
  }
  return line
}
const eachGeometry = (all, change) =>
  Object.fromEntries(KINDS.map((k) => [k, (all[k] ?? []).map((e) => (e.geometry ? { ...e, geometry: change(e.geometry) } : e))]))
async function writeIndex(on) {
  const text = JSON.stringify(eachGeometry(lists, pack))
  await on.write(INDEX, text)
  await on.write(SPARE, text)
}

const inBatches = async (items, work) => {
  for (let i = 0; i < items.length; i += AT_ONCE) await Promise.all(items.slice(i, i + AT_ONCE).map(work))
}

/**
 * Ouvre le rangement, et y fait entrer ce que l'ancien portait encore (`old`,
 * son texte `raw`). Rend `false` si quoi que ce soit a échoué : l'ancien reste
 * alors en service, intact, et le passage se retente au lancement suivant.
 */
export async function openVault(on, old = {}, raw = '') {
  try {
    const names = await on.list()
    let index = null
    for (const name of [INDEX, SPARE]) if (!index && names.includes(name)) index = parse(await on.read(name))
    const found = eachGeometry(index ?? {}, unpack)
    const listed = new Set(KINDS.flatMap((k) => found[k].map((e) => e.file)))
    const doubles = []
    let changed = !index

    for (const kind of KINDS) {
      // Un fichier que la liste ignore : l'app a été coupée avant de l'y noter.
      const strays = []
      await inBatches(names.filter((n) => n.startsWith(PREFIX[kind]) && !listed.has(n)).sort(), async (file) => {
        const text = await on.read(file).catch(() => null)
        const entry = parse(text)
        if (entry) strays.push({ file, text, entry })
      })
      for (const { file, text, entry } of strays.sort((a, b) => a.file.localeCompare(b.file))) {
        const at = found[kind].findIndex((e) => sameAs[kind](e) === sameAs[kind](entry))
        const listedOne = found[kind][at]
        if (!listedOne) found[kind].push(lighten(kind, entry, file, text.length))
        // Coupée juste avant de supprimer l'ancien fichier : il resterait là pour toujours.
        else if (parse(await on.read(listedOne.file).catch(() => null))) doubles.push(file)
        // Celui de la liste n'est jamais arrivé sur le disque : l'ancien le remplace.
        else found[kind][at] = { ...listedOne, file, bytes: text.length }
      }

      const known = new Set(found[kind].map(sameAs[kind]))
      const missing = (old[kind] ?? []).filter((e) => !known.has(sameAs[kind](e)))
      if (missing.length && !names.includes(BEFORE) && raw) {
        await on.write(BEFORE, raw)
        names.push(BEFORE)
      }
      const moved = missing.map((entry) => ({ entry, file: newName(kind), text: JSON.stringify(entry) }))
      await inBatches(moved, async ({ file, text }) => {
        await on.write(file, text)
        // Relu, sortie par sortie : on ne vide l'ancien qu'à cette condition.
        if ((await on.read(file)) !== text) throw new Error(file)
        names.push(file)
      })
      found[kind].push(...moved.map(({ entry, file, text }) => lighten(kind, entry, file, text.length)))
      changed ||= strays.length > 0 || moved.length > 0
    }
    found.history.sort((a, b) => String(b.ranAt || '').localeCompare(String(a.ranAt || '')))

    lists = found
    disk = on
    // La liste se refait depuis les fichiers : ne pas pouvoir l'écrire n'empêche rien.
    if (changed) await writeIndex(on).catch(() => {})
    for (const file of doubles) await on.remove(file).catch(() => {})
    recoverLast(names)
  } catch {
    lists = null
    // Gardé pour « Tout effacer », qui doit vider aussi ce qui ne s'ouvre pas.
    disk = on
    return false
  }
  return true
}

function recoverLast(names) {
  try {
    const last = parse(localStorage.getItem(JUST_RUN))
    if (!last) return
    const listed = lists.history.find((r) => r.ranAt === last.ranAt)
    if (!listed) keepList('history', [last, ...lists.history])
    // Téléphone plein ce jour-là : la liste est passée, la sortie non.
    else if (!names.includes(listed.file)) keepList('history', lists.history.map((r) => (r === listed ? dress(last, r) : r)))
    else localStorage.removeItem(JUST_RUN)
  } catch {
    /* stockage refusé : rien n'y attend */
  }
}

/**
 * Pose une liste. Ce qui a changé d'objet est réécrit, ce qui n'y est plus est
 * supprimé ; le reste n'est pas touché. Rend la liste telle qu'elle est gardée.
 */
export function keepList(kind, next) {
  const before = lists[kind]
  const known = new Set(before)
  const fresh = []
  const out = next.map((entry) => {
    if (known.has(entry)) return entry
    if (entry.light && entry.file) return entry
    const full = bare(entry)
    const text = JSON.stringify(full)
    const file = newName(kind)
    unwritten.set(file, text)
    fresh.push(text)
    return lighten(kind, full, file, text.length)
  })
  lists = { ...lists, [kind]: out }
  const stay = new Set(out.map((e) => e.file))
  const gone = before.filter((e) => !stay.has(e.file)).map((e) => e.file)

  if (kind === 'history' && fresh.length === 1) {
    try {
      localStorage.setItem(JUST_RUN, fresh[0])
    } catch {
      /* le petit stockage est plein : le fichier suivra, un instant plus tard */
    }
  }
  flush(gone)
  return out
}

function flush(gone) {
  const mine = (round += 1)
  const on = disk
  queue = queue.then(async () => {
    let failed = false
    const attempt = (work) => work().catch(() => (failed = true))
    for (const file of gone) unwritten.delete(file)
    await inBatches([...unwritten], ([file, text]) =>
      attempt(async () => {
        await on.write(file, text)
        if (unwritten.get(file) === text) unwritten.delete(file)
      }),
    )
    // Plusieurs gestes de suite : seule la dernière liste vaut d'être écrite.
    const last = () => mine === round && lists
    let listed = !last()
    const list = async () => {
      if (!listed && last()) listed = await writeIndex(on).then(() => true, () => false)
    }
    await list()
    for (const file of gone) await attempt(() => on.remove(file))
    // Téléphone plein : la place vient peut-être de se faire.
    await list()
    failed ||= !listed && Boolean(last())
    if (last()) {
      if (!failed) {
        try {
          localStorage.removeItem(JUST_RUN)
        } catch {
          /* rien n'y était */
        }
      }
    }
    failedAt = failed ? Date.now() : null
  })
}

/** `full`, avec ce que la liste a de plus récent : un nom, une note. */
function dress(full, entry) {
  const { geometry, bests, ...mine } = bare(entry)
  for (const key of ['feeling', 'note']) if (mine[key] === undefined) delete full[key]
  return { ...full, ...mine }
}

/** L'entrée complète — trace, consignes, voix —, relue depuis son fichier. */
export async function whole(entry) {
  if (!entry?.light) return entry
  const full = parse(unwritten.get(entry.file) ?? (await disk?.read(entry.file).catch(() => null)))
  return full ? { ...dress(full, entry), file: entry.file, bytes: entry.bytes } : entry
}

/** Tout, en entier : pour la sauvegarde. */
// shortcut: tout passe en mémoire d'un coup, 30 Mo pour mille sorties ; à écrire morceau par morceau au-delà.
export async function wholeLists() {
  const out = {}
  for (const kind of KINDS) {
    out[kind] = []
    for (const entry of lists[kind]) out[kind].push(bare(await whole(entry)))
  }
  return out
}

/** La copie de l'ancien rangement : son poids, ou 0. */
export const oldCopyBytes = async () => (await disk?.read(BEFORE).catch(() => null))?.length ?? 0
export const dropOldCopy = () => disk?.remove(BEFORE)

/** Tout supprimer, copie comprise. */
export function clearVault() {
  if (!disk) return
  if (lists) lists = { favorites: [], history: [] }
  unwritten.clear()
  round += 1
  const on = disk
  try {
    localStorage.removeItem(JUST_RUN)
  } catch {
    /* stockage refusé */
  }
  queue = queue.then(async () => {
    for (const name of await on.list().catch(() => [])) await on.remove(name).catch(() => {})
  })
}

/** Le rangement de l'aperçu, dans IndexedDB : l'app, elle, a de vrais fichiers (`native.js`). */
export function webDisk() {
  const kept = store('vault')
  return {
    list: () => kept.keys(),
    read: async (name) => (await kept.get(name)) ?? null,
    async write(name, text) {
      await kept.set(name, text)
      // `store` tait ses refus : pour des sorties, il faut le savoir.
      if ((await kept.get(name)) !== text) throw new Error(name)
    },
    remove: (name) => kept.delete(name),
  }
}
