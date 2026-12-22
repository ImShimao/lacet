// Les rues gardées sur l'appareil : ce qu'on garde, et ce qu'on jette.
//
// Le cache des tuiles OpenStreetMap n'avait ni forme ni limite : chaque tuile
// était rangée telle quelle par IndexedDB — des objets JavaScript, un
// dictionnaire d'étiquettes par voie —, et rien n'était jamais effacé. Deux
// ennuis, et le second est le pire. Une tuile de ville pèse alors une dizaine
// de mégaoctets là où son texte serré en pèse trois. Et un cache sans plafond
// grossit jusqu'à ce que le système décide, un jour, de le vider **en entier** :
// on revient d'un voyage, on rouvre l'app chez soi, et tout est à retélécharger.
//
// D'où ces deux règles, qui tiennent lieu de gestion — rien à choisir, sauf les
// zones qu'on télécharge exprès (voir la fin) :
//
// **Le même format que les tuiles livrées** (`region.js`) : un texte, trois fois
// plus léger, relu en 44 ms au lieu de 100 sur une tuile de 4 Mo, et dont on
// connaît la taille exacte — sans quoi aucun budget n'est possible.
//
// **Un budget, et le plus ancien s'en va.** Deux cent cinquante mégaoctets, soit
// environ trois fois l'Alsace : de quoi garder son coin, celui du travail, et
// deux ou trois endroits de vacances. Au-delà, ce sont les tuiles dont on ne
// s'est pas servi depuis le plus longtemps qui partent — celles d'un séjour
// d'il y a six mois avant celles d'hier.
//
// **Une zone téléchargée exprès ne part pas.** Celui qui prépare un voyage dans
// « Télécharger une zone » s'attend à la trouver là-bas, sans réseau : ses tuiles
// sont épinglées, et le ménage passe à côté jusqu'à ce qu'on la supprime.

import { fromRegionTile, toRegionTile } from './region'
import { store } from './store'

const tiles = store('osm')

export const BUDGET_BYTES = 250_000_000
// Jamais plus du quart de ce que le navigateur accorde : sur un téléphone
// presque plein, garder deux cent cinquante mégaoctets de rues, c'est se faire
// vider par le système — et perdre du même coup les cartes hors ligne, qui
// vivent dans le même quota.
const QUOTA_SHARE = 0.25
const USAGE_KEY = 'meta:usage'

let budget = null

async function allowance() {
  if (budget !== null) return budget
  budget = BUDGET_BYTES
  try {
    const { quota } = (await navigator.storage.estimate()) ?? {}
    if (quota) budget = Math.min(BUDGET_BYTES, Math.round(quota * QUOTA_SHARE))
  } catch {
    /* pas d'estimation : le plafond fixe suffit */
  }
  return budget
}

/** Pour les tests, et pour le jour où l'on voudra le régler à la main. */
export const setBudget = (bytes) => {
  budget = bytes
}

/**
 * Le journal du cache : une entrée par tuile, son poids et son dernier usage.
 *
 * Gardé dans le même magasin, sous une clé à part. Il est **autorisé à se
 * tromper** : une entrée sans tuile se jette, une tuile sans entrée se
 * retrouvera à la prochaine écriture. Ce qui compte, c'est qu'il permette de
 * décider quoi effacer sans relire deux cents mégaoctets pour le savoir.
 */
let usage = null

async function journal() {
  if (!usage) usage = (await tiles.get(USAGE_KEY)) ?? { total: 0, tiles: {} }
  return usage
}

// Les écritures du journal se suivent : deux recherches à la fois lisaient la
// même version et la réécrivaient chacune, perdant les comptes de l'autre.
let queue = Promise.resolve()
const enqueue = (task) => {
  queue = queue.then(task, task)
  return queue
}

/** La tuile gardée, décodée — ou `null`. */
export async function readTile(key) {
  const copy = await tiles.get(key)
  if (!copy) return null
  // Les caches d'avant gardaient l'extrait tel quel : ils restent lisibles, et
  // se réécrivent au format serré au premier rafraîchissement.
  if (copy.extract) return { at: copy.at, extract: copy.extract }
  try {
    return { at: copy.at, length: copy.length, extract: fromRegionTile(JSON.parse(copy.data)) }
  } catch {
    return null
  }
}

/**
 * Range une tuile, et fait de la place si le budget est dépassé.
 *
 * `at` date les rues, `used` l'usage : les deux se confondent pour une tuile
 * qui arrive d'Overpass, pas pour une tuile des archives, dont les rues datent
 * du dernier découpage mensuel. Rangée avec cette date-là comme dernier usage,
 * elle passait pour la plus vieille du cache, et c'est elle — la ville qu'on
 * venait d'ouvrir — que le ménage jetait en premier.
 *
 * `length` : son poids dans l'archive d'où elle vient, qui dira si elle a changé
 * depuis (`fetchArchived`). Absent quand elle vient d'Overpass.
 */
export async function writeTile(key, at, extract, used = at, pin = false, length = undefined) {
  const data = JSON.stringify(toRegionTile(extract))
  await tiles.set(key, { at, data, length })
  await enqueue(async () => {
    const book = await journal()
    const previous = book.tiles[key]
    book.total += data.length - (previous?.bytes ?? 0)
    // Une tuile épinglée le reste quand Overpass ou les archives la rafraîchissent.
    const pinned = pin || previous?.pinned
    book.tiles[key] = { bytes: data.length, used, ...(pinned && { pinned: true }) }
    await evict(book, await allowance())
    await tiles.set(USAGE_KEY, book)
  })
  return data.length
}

/** Rend au ménage ordinaire les tuiles dont la clé satisfait `match`. */
export async function unpinTiles(match) {
  await enqueue(async () => {
    const book = await journal()
    let changed = false
    for (const [key, entry] of Object.entries(book.tiles)) {
      if (entry.pinned && match(key)) {
        delete entry.pinned
        changed = true
      }
    }
    if (changed) await tiles.set(USAGE_KEY, book)
  })
}

/** Note que ces tuiles viennent de servir : ce sont les dernières à jeter. */
export async function touchTiles(keys, at = Date.now()) {
  if (!keys.length) return
  await enqueue(async () => {
    const book = await journal()
    let changed = false
    for (const key of keys) {
      if (book.tiles[key] && book.tiles[key].used !== at) {
        book.tiles[key].used = at
        changed = true
      }
    }
    if (changed) await tiles.set(USAGE_KEY, book)
  })
}

async function evict(book, limit) {
  // Le budget ne compte que ce que le ménage peut jeter. Les tuiles épinglées
  // (les zones téléchargées exprès) sont un choix de l'utilisateur : comptées
  // dedans, quatre carrés de Paris dépassaient à eux seuls les 250 Mo, et chaque
  // tuile écrite ensuite était effacée aussitôt — la recherche suivante
  // retéléchargeait tout, à chaque fois.
  let loose = book.total
  for (const entry of Object.values(book.tiles)) if (entry.pinned) loose -= entry.bytes
  if (loose <= limit) return
  // Du plus ancien usage au plus récent, jusqu'à repasser sous neuf dixièmes du
  // budget : se contenter de revenir pile dessous ferait recommencer le ménage
  // à chaque tuile écrite.
  const ordered = Object.entries(book.tiles)
    .filter(([, entry]) => !entry.pinned)
    .sort((a, b) => a[1].used - b[1].used)
  for (const [key, entry] of ordered) {
    if (loose <= limit * 0.9) break
    await tiles.delete(key)
    delete book.tiles[key]
    book.total -= entry.bytes
    loose -= entry.bytes
  }
}

/**
 * Ce que pèsent les rues gardées, pour l'écran « Mon compte ».
 *
 * Relu depuis le magasin, sans passer par la copie en mémoire : les tuiles
 * s'écrivent dans le worker, qui a son propre exemplaire de ce module. L'écran,
 * lui, a lu le journal en arrivant — souvent avant la première recherche. S'il
 * s'en contentait, il annoncerait « 0 o » sur un cache de cinquante mégaoctets,
 * et le dirait encore après dix sorties.
 */
export async function tileUsage() {
  const book = (await tiles.get(USAGE_KEY)) ?? { total: 0, tiles: {} }
  let pinned = 0
  for (const entry of Object.values(book.tiles)) if (entry.pinned) pinned += entry.bytes
  // `pinned` à part : les zones téléchargées ne comptent pas dans le plafond, et
  // sans le dire, un total au-dessus du plafond avait l'air d'un bug.
  return { bytes: Math.max(0, book.total), pinned, count: Object.keys(book.tiles).length, budget: await allowance() }
}

/** Oublie tout ce qui est gardé. */
export async function clearTiles() {
  usage = { total: 0, tiles: {} }
  await tiles.clear()
}

/** Pour les tests : relit le journal depuis le magasin. */
export const resetUsage = () => {
  usage = null
}
