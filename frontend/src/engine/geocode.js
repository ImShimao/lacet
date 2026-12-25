// Recherche de lieu : adresses, mais aussi commerces, salles, gares, parcs.
//
// **Photon d'abord.** Nominatim, le géocodeur historique d'OpenStreetMap, sait
// trouver une adresse, mais pas « one fitness » : il cherche des mots exacts,
// n'importe où dans le monde, et répond une salle de Lucerne avant celle de
// Colmar. Photon (Komoot, sur les mêmes données) est fait pour la saisie au fil
// des touches : il tolère les fautes, indexe chaque commerce par son nom et
// son genre, et **classe par proximité** quand on lui donne une position —
// « burger king » depuis Guebwiller répond Cernay, puis Kingersheim, puis
// Mulhouse. Pas de compte, pas de clé, et pas de limite d'une requête par
// seconde : la frappe n'attend plus.
//
// **Mapbox en renfort**, quand l'app a un token (le même que les fonds de
// carte). Les deux premiers ne connaissent que ce qu'OpenStreetMap contient ;
// un commerce ouvert cette année peut n'y être pas encore — le One Fitness de
// Kingersheim, par exemple, n'y figure pas, alors que son adresse, elle, y est.
// Mapbox tient sa propre base de commerces, plus fraîche sur ce point. Les deux
// listes sont fondues : à nom égal, le lieu n'apparaît qu'une fois, et c'est le
// plus proche qui passe devant. Sans token, rien ne change.
//
// **La Base Adresse Nationale, pour les adresses françaises**, interrogée en
// même temps (géocodeur de l'IGN, sans clé). C'est la base officielle des
// numéros : OpenStreetMap ignore beaucoup de numéros de maison, surtout hors
// des villes, et elle les tient à jour commune par commune. Elle ne
// sait rien des commerces ni de l'étranger, et devine large : sous 0,6 de son
// propre score, ce qu'elle répond n'est qu'une rue au nom voisin.
//
// **Nominatim en secours**, si Photon ne répond pas — et pour l'inverse (d'un
// point au nom de sa rue), où il reste le meilleur. Sa charte demande une
// requête par seconde au plus : la cadence est tenue ici.
//
// **Aucun fournisseur ne retient le champ.** Chaque appel a trois secondes,
// pas plus : au-delà, on se passe de lui. Un service gratuit qui traîne est
// plus fréquent qu'un service en panne, et sans cette limite la recherche
// attendait le temps que le navigateur voulait bien — trente secondes, parfois.
//
// **Et un fournisseur qui refuse est laissé tranquille une minute.** Photon
// ferme la porte quand on tape trop vite ; sans cette pause, chaque frappe
// suivante recommençait à toquer, perdait son délai, et retombait sur Nominatim
// de toute façon. Une minute plus tard, on retoque. Un délai dépassé n'est pas un
// refus : on ne l'écarte alors que quelques secondes.
//
// **Un genre de lieu n'est pas un nom.** « boulangerie » rendait celle qui
// s'appelle exactement « Boulangerie », à 51 km d'Annecy ; « stade de Gerland », la
// station de métro. Comparé à Google Maps le 25 décembre 2026 : voir `CATEGORIES`
// et `kindAndRest`.
//
// **Et les surnoms.** Personne ne tape « McDonald's » : on tape « macdo ». Aucun
// géocodeur ne le devine ; une petite table les traduit avant d'interroger.
//
// **Deux nombres collés sont un point**, pas une recherche : ils ne partent pas
// sur le réseau.
//
// **Un second tour, quand le premier ne ressemble à rien.** La question posée
// d'abord est « près d'ici » : neuf recherches sur dix visent le coin, et une
// seule requête suffit. Mais quand rien de ce qui revient ne ressemble à ce qui
// a été tapé, deux autres partent ensemble :
//
// - *sans biais de proximité* — depuis l'Alsace, « stade de france » répondait
//   le stade de l'Ill à Mulhouse, et « gare de lyon » la route de Lyon à
//   Erstein : classés par distance, les lieux connus n'avaient aucune chance ;
// - *avec le mot le plus long raccourci de deux lettres* — Photon cherche par
//   préfixe, donc une faute en fin de mot se pardonne, mais pas au milieu :
//   « rivolli » ne trouve pas la rue de Rivoli, « rivol » oui.
//
// **Et une adresse introuvable rend sa commune.** « 1 Qua des Entrepreneurs,
// 68840 Pulversheim » : aucune base ne connaît cette rue, et la recherche ne
// rendait rien du tout. Ce qui suit la dernière virgule (ou le code postal) est
// alors cherché seul, et ses résultats portent `approx` : le champ dit qu'il
// n'a pas trouvé la rue, plutôt que de faire passer la mairie pour l'adresse.
//
// Les listes sont fondues, puis **classées par ressemblance avec ce qui a été
// tapé**, la distance n'intervenant qu'entre résultats comparables. C'est ce
// classement qui rend la seconde chance inoffensive : ses résultats, plus
// lâches, ne remontent que là où rien de mieux n'existe. Et attendre d'en avoir
// besoin garde la main légère sur un service gratuit — une requête par
// recherche dans le cas courant, trois seulement quand ça coince.

import { lang } from '../i18n'
import { serviceUrl } from './services'

// Deux portes : `/api/` cherche un nom, `/reverse` les lieux d'un genre autour
// d'un point, du plus proche au plus loin — « parc » par la première rendait les
// parcs dont le nom ressemble le plus au mot, pas celui du coin.
const PHOTON_URL = 'https://photon.komoot.io'
// Trente kilomètres, du plus proche au plus loin : à la campagne, la plage ou
// l'hôpital du coin sont au-delà de dix.
const NEARBY_KM = 30
const MAPBOX_URL = 'https://api.mapbox.com/search/searchbox/v1/forward'
// `import.meta.env` n'existe pas partout (tests hors Vite) : on se garde.
const MAPBOX_TOKEN = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_MAPBOX_TOKEN) || ''
// L'ancienne adresse, api-adresse.data.gouv.fr, est reprise ici par l'IGN.
const BAN_URL = 'https://data.geopf.fr/geocodage/search'
// Mesuré le 5 décembre : « VV221, 68840 Pulversheim » rend Pulversheim à 0,65
// puis des rues prises au hasard dans la commune à 0,5 ; « gare de mulhouse »,
// l'allée de la Gare à 0,59. Une vraie adresse, même tapée à moitié, dépasse 0,8.
const BAN_MIN_SCORE = 0.6
// Sauf quand le numéro est celui qu'on a tapé et que le reste colle : « 3 rue
// lattre tassigny soultz » trouve bien le 3 rue du Maréchal-de-Lattre-de-
// Tassigny, à 0,5 seulement — les mots omis comptent contre lui. Sans lui,
// c'est le 37 d'OpenStreetMap qui sortait, à 140 m.
const BAN_SAME_NUMBER_SCORE = 0.4
const BAN_SAME_NUMBER_MATCH = 0.85
// Le registre des entreprises (SIRENE), géocodé par l'État : il connaît les
// adresses de zones d'activité que ni OpenStreetMap ni la Base Adresse n'ont,
// parce que des sociétés y ont leur siège — « Quartier des Entrepreneurs, Aire
// de la Thur, Pulversheim » n'existe nulle part ailleurs. Ouvert, sans clé,
// sept requêtes par seconde : on ne l'appelle qu'au second tour.
const SIRENE_URL = 'https://recherche-entreprises.api.gouv.fr/search'
// En dessous, l'adresse d'une société ne ressemble pas assez à ce qu'on a tapé.
const SIRENE_MIN_MATCH = 0.7
// Les sociétés d'une même zone sont géocodées à quelques centaines de mètres
// les unes des autres : au-delà, ce n'est plus le même lieu.
const SIRENE_SPREAD_M = 1500
// Le rayon d'un groupe de sociétés : le point rendu est le centre du groupe le
// plus fourni. La médiane de toute la zone tombait au rond-point de l'Aire de la
// Thur, à 150 m du bâtiment que Google montre (registre géocodé à la louche,
// sur deux kilomètres de route de Guebwiller).
const SIRENE_CLUSTER_M = 200
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org'
const CACHE_MAX = 500
// Deux résultats du même nom à moins de ça sont le même lieu : la gare et son
// quai, le bâtiment et le commerce qu'il abrite.
const SAME_PLACE_M = 150
// Une frontière — canton, arrondissement — porte le nom de sa ville, mais son
// point est le centre d'une surface, loin du bourg : « Guebwiller » sortait deux
// fois, la ville et son canton à 1,9 km ; Cernay, son canton à 14 km. À moins
// de ça d'un lieu du même nom, elle n'est qu'une autre façon de le nommer.
const SAME_AREA_M = 20_000
// Un lieu du même nom que le plus proche, mais plus loin que lui de ça, n'est
// pas celui qu'on cherche pour partir courir : il quitte la liste.
const ECHO_M = 50_000

// Trois secondes, comme pour tous les services : c'est déjà très long quand on
// tape un nom de rue, et plus que Photon n'en met d'ordinaire (120 à 900 ms).
const CALL_TIMEOUT_MS = 3000
// Le temps qu'on laisse à un fournisseur fâché pour se calmer.
const SULK_MS = 60_000
// Et à celui qui n'a pas répondu à temps : assez pour ne pas l'attendre deux fois
// dans la même recherche, pas plus — une zone sans réseau est vite traversée.
const SLOW_MS = 5_000

// Les annuaires n'ont besoin que du quartier pour mettre le coin devant : la
// position part arrondie au centième de degré, un kilomètre. Les distances
// affichées, elles, se calculent sur le téléphone, avec la vraie.
const rounded = (degrees) => degrees.toFixed(2)
const at = ({ lat, lon }) => ({ lat: rounded(lat), lon: rounded(lon) })

const cache = new Map()
let lastCall = 0
let chain = Promise.resolve()
let sulkUntil = 0

/** Pour les tests : le fournisseur n'est plus fâché, et le cache est vide. */
export function resetProviders() {
  sulkUntil = 0
  cache.clear()
}

/**
 * Ce qu'on tape, et ce que les cartes écrivent. Clés en minuscules et sans
 * accents ; remplacées seulement comme mots entiers.
 */
const NICKNAMES = [
  [/\b(?:macdo|mcdo|mac ?do|mc ?do|mac ?donald'?s?|mc ?donald'?s?)\b/g, "McDonald's"],
  [/\bbk\b/g, 'Burger King'],
  [/\bdecat\b/g, 'Decathlon'],
  [/\bcarrouf\b/g, 'Carrefour'],
]

/**
 * « macdo guebwiller » → « McDonald's guebwiller ». Sans surnom, la saisie
 * part telle quelle, accents et majuscules compris.
 */
export function expandNicknames(query) {
  const folded = fold(query)
  let text = folded
  for (const [pattern, name] of NICKNAMES) text = text.replace(pattern, name)
  return (text === folded ? query : text).replace(/\s+/g, ' ').trim()
}

/** Minuscules, sans accents, apostrophes droites. */
export const fold = (text) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’`]/g, "'")
    .replace(/ß/g, 'ss')

/**
 * Ce qui, dans un résultat, ressemble à ce qu'on a tapé — de 0 à 1.
 *
 * Deux questions, pas une. **Ce qu'on a tapé s'y retrouve-t-il ?** Mot à mot :
 * chaque mot cherche son meilleur correspondant dans le nom et l'adresse du
 * lieu, et pèse selon sa longueur — « paris » compte plus que « de », une faute
 * sur un mot long coûte moins qu'une faute sur un mot court. **Et le nom
 * dit-il autre chose ?** Sans cette seconde question, « Ancienne Gare de
 * Lyon-Saint-Clair » collait aussi bien que « Gare de Lyon » à qui tapait
 * « gare de lyon », « Colmar-Ribeauvillé » aussi bien que Colmar, et l'hôtel
 * devant le parc de la Tête d'Or aussi bien que le parc. Ce qui déborde du nom
 * compte donc contre lui — sans l'écraser : on cherche souvent un lieu par un
 * bout de son nom.
 */
export function similarity(query, place) {
  const asked = meaningful(words(query))
  const name = meaningful(words(place.alias ?? place.short ?? ''))
  const haystack = [...name, ...words(place.label ?? '')]
  if (!asked.length || !haystack.length) return 0
  const retrouvé = coverage(asked, haystack)
  const expliqué = name.length ? coverage(name, asked) : 1
  // Un autre numéro, c'est une autre maison : « 3 » contre « 37 » ne coûtait
  // qu'une lettre sur vingt-quatre, et le 37 passait devant le 3.
  const typed = houseNumber(query)
  const shown = houseNumber(place.short ?? '')
  const door = typed && shown && typed !== shown ? WRONG_NUMBER : 1
  return retrouvé * (0.8 + 0.2 * expliqué) * door
}

// Assez pour qu'une adresse au bon numéro passe devant, pas assez pour écarter
// un lieu qu'on aurait cherché par son nom.
const WRONG_NUMBER = 0.8

/**
 * Le numéro de maison : « 12 » pour « 12 bis rue… », `null` sans numéro. En tête, ou
 * juste devant la voie — le registre écrit « Annecy le Vieux 55 Avenue du Petit Port ».
 */
export const houseNumber = (text) =>
  text.match(/^\s*0*(\d+)(?![\d.,])/)?.[1] ??
  words(text).join(' ').match(DOOR)?.[1] ??
  null

/** La part de `mots` qui se retrouve dans `parmi`, au poids des lettres. */
function coverage(mots, parmi) {
  let total = 0
  let weight = 0
  for (const mot of mots) {
    let best = 0
    for (const candidat of parmi) {
      best = Math.max(best, closeness(mot, candidat))
      if (best === 1) break
    }
    total += best * mot.length
    weight += mot.length
  }
  return weight ? total / weight : 0
}

const words = (text) => fold(text).split(/[^a-z0-9]+/).filter(Boolean)

/** Les mêmes mots sans les petits, qui ne disent rien d'un lieu : « Les Machines de l'Île ». */
const meaningful = (list) => {
  const kept = list.filter((w) => !LITTLE.has(w))
  return kept.length ? kept : list
}

/** Tous les mots de l'un des deux noms se retrouvent dans l'autre. */
function nested(a, b) {
  const [x, y] = [words(a), words(b)]
  const within = (small, big) => small.length > 0 && small.every((w) => big.includes(w))
  return within(x, y) || within(y, x)
}

/** Deux mots : 1 s'ils sont le même, 0 s'ils n'ont rien à voir. */
function closeness(asked, found) {
  if (asked === found) return 1
  // Un mot commencé, pas encore fini : « guebwil » vaut Guebwiller — mais moins
  // qu'un mot entier, et d'autant moins qu'il en reste. C'est ce qui sépare
  // Versailles de Versailleux quand on tape « versaille ».
  if (found.startsWith(asked)) return 0.5 + (0.5 * asked.length) / found.length
  const longest = Math.max(asked.length, found.length)
  return Math.max(0, 1 - editDistance(asked, found) / longest)
}

/** Levenshtein, sur deux lignes : les mots comparés ici font dix lettres. */
function editDistance(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i]
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    }
    previous = current
  }
  return previous[b.length]
}

/**
 * La seconde chance : le mot le plus long, amputé de deux lettres.
 *
 * Photon cherche par préfixe, donc une faute en fin de mot se pardonne d'elle-
 * même — mais pas une faute au milieu. Amputer ramène la faute hors du préfixe :
 * « rivolli » → « rivol » retrouve la rue de Rivoli, « franse » → « fran » le
 * Stade de France. Le mot le plus long est le plus distinctif, et c'est aussi
 * celui qu'on écorche. Rend `null` quand il n'y a rien à raccourcir.
 */
export function shorten(query) {
  const parts = query.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return null
  let index = -1
  for (let i = 0; i < parts.length; i += 1) {
    if (fold(parts[i]).replace(/[^a-z0-9]/g, '').length < 5) continue
    if (index === -1 || parts[i].length > parts[index].length) index = i
  }
  if (index === -1) return null
  const cut = parts[index].slice(0, -2)
  const shortened = [...parts.slice(0, index), cut, ...parts.slice(index + 1)].join(' ')
  return shortened === query.trim() ? null : shortened
}

/**
 * Deux nombres collés dans le champ : un point, pas une recherche.
 *
 * « 46.2578, 7.3856 » — c'est ce qu'on reçoit d'un ami, d'une capture d'écran,
 * d'une trace GPX ouverte ailleurs. Aucun géocodeur n'en fait rien : Photon
 * répondait « FUEL MAXX 46 ». On les reconnaît donc avant de partir sur le
 * réseau, dans l'ordre des cartes — latitude d'abord —, virgule décimale
 * comprise quand le séparateur lève l'ambiguïté (« 46,2578 ; 7,3856 »).
 *
 * Rend `null` dès que ce n'est pas exactement ça : mieux vaut chercher un nom
 * que poser un départ au milieu de nulle part.
 */
export function asCoordinates(text) {
  const parts = separate(text.trim())
  if (!parts) return null
  const [lat, lon] = parts.map((part) => Number(part.replace(',', '.')))
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
  // Deux entiers, ce n'est pas une position : c'est un numéro de rue, une année,
  // un code postal. On exige au moins une décimale quelque part.
  if (!/[.,]/.test(parts[0]) && !/[.,]/.test(parts[1])) return null
  return {
    // Au dix-millième de degré près, soit une dizaine de mètres : au-delà, les
    // zéros de `toFixed` donnaient « 46,25780 », qui se lit mal et promet une
    // précision que personne n'a tapée.
    short: `${degré(lat)} · ${degré(lon)}`,
    label: '',
    kind: 'Point',
    lat,
    lon,
    distance_m: null,
  }
}

const degré = (v) => String(Number(v.toFixed(5))).replace('.', ',')

/** Les deux nombres, sans confondre la virgule décimale et le séparateur. */
function separate(text) {
  const nombre = /^-?\d{1,3}(?:[.,]\d+)?$/
  // « 46,2578 ; 7,3856 » ou « 46.2578 ; 7.3856 » : le point-virgule tranche.
  for (const sep of [';', /\s+/]) {
    const parts = text.split(sep).map((part) => part.trim()).filter(Boolean)
    if (parts.length === 2 && parts.every((part) => nombre.test(part))) return parts
  }
  // « 46.2578, 7.3856 » : la virgule sépare, donc le point décime.
  const parts = text.split(',').map((part) => part.trim())
  if (parts.length === 2 && parts.every((part) => /^-?\d{1,3}(?:\.\d+)?$/.test(part))) return parts
  return null
}

/**
 * Une requête par seconde au plus vers Nominatim, tous appels confondus.
 *
 * Le délai maximum ne couvre que la requête, jamais l'attente : cette seconde
 * est notre politesse envers un service gratuit, pas un serveur qui traîne. La
 * compter dans le budget revenait à abandonner Nominatim avant de l'avoir
 * appelé — et c'est justement le secours.
 */
function throttled(path, params, signal, fetchImpl = fetch, timeoutMs = CALL_TIMEOUT_MS) {
  const run = chain.then(async () => {
    const wait = 1050 - (Date.now() - lastCall)
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
    if (signal?.aborted) throw new DOMException('annulé', 'AbortError')
    lastCall = Date.now()
    const response = await withDeadline(timeoutMs, signal, (inner) =>
      fetchImpl(`${serviceUrl('nominatim', NOMINATIM_URL)}${path}?${new URLSearchParams(params)}`, {
        headers: { 'Accept-Language': lang() },
        signal: inner,
      }),
    )
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return response.json()
  })
  chain = run.catch(() => undefined)
  return run
}

/**
 * Cherche un lieu. `near` ({lat, lon}) : là où l'on est — les lieux proches
 * passent devant, et chaque résultat porte sa distance.
 */
export async function search(
  query,
  { limit = 7, near = null, signal, fetchImpl = fetch, token = MAPBOX_TOKEN, timeoutMs = CALL_TIMEOUT_MS, apple = null } = {},
) {
  const text = query.trim()
  if (text.length < 2) return []
  const point = asCoordinates(text)
  if (point) return [point]
  const plus = await fromPlusCode(text, { near, signal, fetchImpl, token, timeoutMs })
  if (plus) return [plus]
  // « parc », « gare » : ceux d'à côté, comme dans Plans, et non ceux dont le
  // nom colle le mieux au mot. Sans réponse, on cherche le mot comme un nom.
  const around = (wanted, near) => nearby(wanted, near, { limit: 10, signal, fetchImpl, timeoutMs, apple })
  if (near && categoryOf(text)) {
    const found = await around(kindAndRest(text), near)
    if (found.length) return found
  }
  // La position entre dans la clé, arrondie au kilomètre : la même recherche
  // faite ailleurs ne rend pas les mêmes « plus proches ». La langue aussi : elle se
  // change sans relancer l'app.
  const key = `${lang()}|${fold(text)}|${near ? `${near.lat.toFixed(2)},${near.lon.toFixed(2)}` : ''}`
  if (cache.has(key)) {
    const hit = cache.get(key)
    cache.delete(key)
    cache.set(key, hit)
    return hit
  }

  const asked = expandNicknames(text)
  // On en demande plus qu'on n'en montre : les doublons partent au tri. S'il ne
  // répond pas, Nominatim prend la relève plus bas.
  const ask = (texte, autour, tags) =>
    attempt(
      () => photon('/api/', { q: texte.slice(0, 120), limit: String(limit * 2), ...(autour && at(autour)) }, tags, { signal, fetchImpl, timeoutMs }),
      signal,
    )

  // Les sources partent ensemble : l'attente est celle de la plus lente, pas
  // leur somme. Celle qui échoue ne fait pas échouer la recherche.
  const found = await Promise.all([
    // Plans d'abord : à égalité, le premier arrivé reste, et c'est lui qui
    // place le mieux les adresses (voir `fromApple`).
    apple
      ? attempt(
          () =>
            withDeadline(timeoutMs, signal, () =>
              apple(text, near, limit).then((list) => (list ? list.map(fromApple).filter(Boolean) : null)),
            ),
          signal,
        )
      : Promise.resolve(null),
    ask(asked, near),
    token
      ? attempt(
          () =>
            withDeadline(timeoutMs, signal, (inner) =>
              mapbox(asked, { limit, near, signal: inner, fetchImpl, token }),
            ),
          signal,
        )
      : Promise.resolve(null),
    attempt(() => withDeadline(timeoutMs, signal, (inner) => ban(asked, { limit, near, signal: inner, fetchImpl })), signal),
  ])
  if (signal?.aborted) throw new DOMException('annulé', 'AbortError')

  // Photon connaît les villes sous tous leurs noms : « Mulhouse », tapé en allemand, lui rend
  // d'abord « Mülhausen ». C'est elle qu'on cherche, et non la mairie ou la rue de ce nom.
  const first = found[1]?.[0]
  if (first?.kind === 'Ville' && /^[^\s\d]+$/.test(asked) && !fold(first.short).startsWith(fold(asked))) first.alias = asked

  const lists = [...found]
  // Photon est l'annuaire des lieux ; la Base Adresse ne connaît que des rues.
  // Elle seule à répondre « rien », ce n'est pas « aucun lieu de ce nom ».
  let photonAnswered = found[1] !== null
  let results = merge(lists, near, asked, limit)
  if (!good(results, asked)) {
    const retry = shorten(asked)
    // Un genre et un nom : le nom seul, parmi les lieux de ce genre.
    const wanted = kindAndRest(asked)
    const second = await Promise.all([
      near ? ask(asked, null) : Promise.resolve(null),
      wanted?.rest.length >= 3 ? ask(wanted.rest, near, wanted.category.tags) : retry ? ask(retry, near) : Promise.resolve(null),
      completeTown(asked, (texte) => ask(texte, near), around),
      attempt(() => withDeadline(timeoutMs, signal, (inner) => sirene(asked, { signal: inner, fetchImpl })), signal),
    ])
    if (signal?.aborted) throw new DOMException('annulé', 'AbortError')
    const [, , completed, registered] = second
    lists.push(...second.slice(0, 2), completed?.list ?? null, registered)
    photonAnswered ||= second.slice(0, 3).some((list) => list !== null)
    // La commune complétée est ce qu'on voulait dire : on classe sur elle.
    results = merge(lists, near, completed?.query ?? asked, limit)
  }
  if (!results.length) {
    // Personne n'a répondu, ou personne n'a rien trouvé : Nominatim, sur les
    // mêmes données mais un autre index — il lui arrive de trouver seul.
    try {
      results = await nominatim(asked, { limit, near, signal, fetchImpl, timeoutMs })
    } catch (error) {
      if (error.name === 'AbortError') throw error
      // Si personne n'a répondu, ce n'est pas « aucun lieu de ce nom » : c'est
      // une panne, et le champ doit pouvoir le dire plutôt que d'envoyer
      // chercher ailleurs un nom qui existe peut-être.
      if (!photonAnswered && lists.every((list) => !list?.length)) throw error
      results = []
    }
  }
  const area = !results.length && locality(text)
  if (area) {
    const wider = await search(area, { limit, near, signal, fetchImpl, token, timeoutMs, apple })
    // La commune d'abord : c'est elle qu'on a reconnue, ses rues ne sont que
    // des voisines de l'adresse cherchée.
    const town = (place) => (TOWN_KINDS.has(place.kind) ? 0 : 1)
    results = [...wider].sort((a, b) => town(a) - town(b)).map((place) => ({ ...place, approx: true }))
  }

  // Sans Photon, la liste n'est qu'un pis-aller : on ne la garde pas.
  if (photonAnswered) cache.set(key, results)
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value)
  return results
}

/**
 * « ecole gueb » → « ecole Guebwiller », comme la saisie de Plans.
 *
 * Photon complète un mot commencé, mais pas quand il suit d'autres mots :
 * « ecole gueb » rendait les rues de l'École des villages voisins, et aucune
 * école de Guebwiller. Le dernier mot, cherché seul, désigne souvent une
 * commune proche ; on refait alors la recherche avec son nom entier.
 *
 * Et quand le reste est un genre, « piscine guebwiller », ce sont les piscines
 * autour de Guebwiller : par le nom, on n'avait que la rue de la Piscine.
 * Rend `{ query, list }`, ou `null`.
 */
async function completeTown(text, ask, around) {
  const wanted = kindAndRest(text)
  const parts = text.trim().split(/\s+/)
  const last = wanted ? wanted.rest : fold(parts[parts.length - 1]).replace(/[^a-z0-9-]/g, '')
  if (parts.length < 2 || last.length < 3) return null
  const towns = await ask(last)
  const town = towns?.find((p) => TOWN_KINDS.has(p.kind) && plain(p.short).startsWith(plain(last)))
  if (!town) return null
  const query = [...(wanted ? [wanted.typed] : parts.slice(0, -1)), town.short].join(' ')
  const places = wanted && (await around(wanted, town))
  if (places?.length) return { query, list: places }
  if (plain(town.short) === plain(last)) return null
  const list = await ask(query)
  return list ? { query, list } : null
}

// --- Plus codes ---------------------------------------------------------------
// Ce que Google Maps affiche sous chaque lieu (« R7VM+8H Pulversheim ») : un
// carré de 14 m, là où une adresse de zone d'activité, absente des bases
// ouvertes, ne se place qu'à cent mètres près. Le copier suffit à poser le départ
// au bon bâtiment. Algorithme ouvert « Open Location Code ».
const OLC = '23456789CFGHJMPQRVWX'
const PLUS = /^([23456789CFGHJMPQRVWX]{4,8})\+([23456789CFGHJMPQRVWX]{0,3})(?:[\s,]+(.*))?$/i

/** Le centre du carré d'un code complet (huit signes avant le « + »). */
export function decodePlusCode(code) {
  const digits = code.toUpperCase().replace('+', '').slice(0, 10)
  if (digits.length < 8 || digits.length % 2) return null
  let lat = 0
  let lon = 0
  for (let i = 0; i < digits.length; i += 2) {
    lat = lat * 20 + OLC.indexOf(digits[i])
    lon = lon * 20 + OLC.indexOf(digits[i + 1])
  }
  const cell = 400 / 20 ** (digits.length / 2)
  return { lat: lat * cell - 90 + cell / 2, lon: lon * cell - 180 + cell / 2 }
}

/** Les dix signes du carré de 14 m qui contient ce point. */
function encodePlusCode(lat, lon) {
  let y = Math.floor((Math.min(89.9999, Math.max(-90, lat)) + 90) * 8000)
  let x = Math.floor((((lon + 180) % 360 + 360) % 360) * 8000)
  const pairs = []
  for (let i = 0; i < 5; i += 1) {
    pairs.unshift(OLC[y % 20] + OLC[x % 20])
    y = Math.floor(y / 20)
    x = Math.floor(x / 20)
  }
  return pairs.join('')
}

/**
 * Un code court (« R7VM+8H ») complété par le point de référence le plus proche,
 * comme le fait Google : les signes manquants sont ceux de la référence, puis on
 * corrige d'une maille si le carré trouvé est plus loin qu'une demi-maille.
 */
export function recoverPlusCode(short, ref) {
  const [head, tail = ''] = short.toUpperCase().split('+')
  const missing = 8 - head.length
  const decoded = decodePlusCode(encodePlusCode(ref.lat, ref.lon).slice(0, missing) + head + tail.slice(0, 2))
  if (!decoded) return null
  const res = 20 ** (2 - missing / 2)
  let { lat, lon } = decoded
  if (ref.lat + res / 2 < lat && lat - res >= -90) lat -= res
  else if (ref.lat - res / 2 > lat && lat + res <= 90) lat += res
  if (ref.lon + res / 2 < lon) lon -= res
  else if (ref.lon - res / 2 > lon) lon += res
  return { lat, lon }
}

/** Le lieu d'un plus code tapé ou collé, ou `null` si ce n'en est pas un. */
async function fromPlusCode(text, { near, ...options }) {
  const m = text.trim().match(PLUS)
  if (!m) return null
  const [, head, tail, rest = ''] = m
  const code = `${head}+${tail}`.toUpperCase()
  let at = null
  if (head.length === 8) {
    at = decodePlusCode(code)
  } else if (head.length % 2 === 0) {
    // Code court : la commune qui suit sert de référence, sinon là où l'on est.
    const towns = rest.trim() ? await search(rest.trim(), { ...options, near }) : []
    const ref = towns.find((p) => TOWN_KINDS.has(p.kind)) ?? towns[0] ?? near
    if (ref) at = recoverPlusCode(code, ref)
  }
  if (!at) return null
  return {
    short: code,
    label: rest.trim(),
    kind: 'Point',
    ...at,
    distance_m: near ? metres(near, at) : null,
  }
}

/**
 * Une adresse cherchée dans le registre des entreprises : `[lieu]`, ou `[]`.
 *
 * Le registre cherche par mots entiers : « 1 qua des entrepreneurs 68840
 * pulversheim » n'y donne rien, « entrepreneurs pulversheim » dans le 68840
 * trouve la zone. On garde donc les mots qui portent le sens, le code postal
 * devient un filtre, puis on relit chaque adresse trouvée contre ce qui a été
 * tapé. Le point rendu est la médiane des sociétés de la meilleure adresse :
 * chacune est géocodée à sa porte, la médiane tombe au milieu de la zone.
 */
async function sirene(text, { signal, fetchImpl = fetch }) {
  const postcode = text.match(/\b\d{5}\b/)?.[0]
  // Le genre de voie part aussi : le registre exige chaque mot, et l'écrit à sa
  // façon (« QUA », « QUART », « QUARTIER ») — « 1 quai des entrepreneurs
  // pulversheim » n'y trouvait rien.
  const meaning = words(text).filter((w) => w.length >= 4 && !/^\d+$/.test(w) && !STREET_TYPES.has(w))
  if (!meaning.length) return []
  const params = new URLSearchParams({ q: meaning.join(' '), per_page: '25' })
  if (postcode) params.set('code_postal', postcode)
  const response = await fetchImpl(`${serviceUrl('entreprises', SIRENE_URL)}?${params}`, { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const data = await response.json()
  return fromSirene(data.results ?? [], text)
}

/** Les adresses des établissements trouvés, ramenées à un lieu. Exportée pour les tests. */
export function fromSirene(companies, query) {
  const found = []
  for (const company of companies) {
    for (const site of [company.siege, ...(company.matching_etablissements ?? [])]) {
      const lat = Number(site?.latitude)
      const lon = Number(site?.longitude)
      if (!site?.adresse || !Number.isFinite(lat) || !Number.isFinite(lon) || !site.code_postal) continue
      const town = titleCase(site.libelle_commune ?? '')
      const where = `${site.code_postal} ${town}`.trim()
      // L'adresse sans sa commune : « QUARTIER DES ENTREPRENEURS RTE DE GUEBWILLER ».
      const cut = site.adresse.toUpperCase().lastIndexOf(site.code_postal)
      const short = titleCase(cut > 0 ? site.adresse.slice(0, cut) : site.adresse)
      if (!short) continue
      const place = { short, label: where, lat, lon }
      const match = similarity(query, place)
      if (match >= SIRENE_MIN_MATCH) found.push({ ...place, match })
    }
  }
  if (!found.length) return []
  found.sort((a, b) => b.match - a.match)
  const best = found[0]
  const zone = found.filter((p) => p.label === best.label && metres(p, best) <= SIRENE_SPREAD_M)
  // Le nom affiché : l'écriture la plus courante parmi les adresses qui collent
  // presque autant. La meilleure est parfois une saisie fautive du registre
  // (« AIRE DE LA THUR QUA DES ENTREPRENEURS »), qui ressemble justement à la
  // faute qu'on vient de taper.
  const close = zone.filter((p) => p.match >= best.match - 0.1)
  const count = (name) => close.filter((p) => p.short === name).length
  const name = close.map((p) => p.short).sort((a, b) => count(b) - count(a) || a.length - b.length)[0]
  // La position, elle, vient des adresses qui collent le mieux à ce qui a été
  // tapé : « 1 Qua des Entrepreneurs » est géocodée par le registre au point
  // même que Google montre (R7VM+53), et la moyenne de la zone tombait à 50 m,
  // sur le bâtiment d'à côté. Parmi elles, le groupe le plus fourni : chaque
  // point compte ses voisins, le mieux entouré l'emporte, et l'on prend la
  // moyenne de son entourage.
  const closest = zone.filter((p) => p.match >= best.match - 0.02)
  const around = (p) => closest.filter((q) => metres(p, q) <= SIRENE_CLUSTER_M)
  const core = closest.map(around).reduce((a, b) => (b.length > a.length ? b : a))
  const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length
  return [
    {
      short: name,
      label: best.label,
      kind: 'Adresse',
      lat: mean(core.map((p) => p.lat)),
      lon: mean(core.map((p) => p.lon)),
      street: null,
      // Géocodé par l'État à partir d'adresses saisies par les sociétés : le
      // bon quartier, pas toujours le bon bâtiment (voir `SearchBar`).
      rough: true,
    },
  ]
}

// Les genres de voie, tels qu'on les tape.
const STREET_TYPES = new Set([
  'rue', 'route', 'quai', 'quartier', 'avenue', 'boulevard', 'chemin', 'impasse', 'allee', 'place', 'zone',
  'square', 'cours', 'faubourg', 'lotissement', 'sentier', 'passage', 'ruelle',
])

// Les abréviations du registre, et les petits mots qu'on laisse en minuscules.
const ABBREVIATIONS = {
  rte: 'route', av: 'avenue', ave: 'avenue', bd: 'boulevard', bld: 'boulevard', che: 'chemin', chem: 'chemin',
  imp: 'impasse', pl: 'place', all: 'allée', quart: 'quartier', fg: 'faubourg', sq: 'square', crs: 'cours',
}
const SMALL = new Set(['de', 'des', 'du', 'la', 'le', 'les', 'et', 'aux', 'au', 'sur', 'en'])
// Les mêmes, coupés à l'apostrophe, et ceux des pays voisins.
const LITTLE = new Set([...SMALL, 'd', 'l', 'a', 'un', 'une', 'the', 'of', 'der', 'das', 'el', 'los', 'las', 'del', 'il', 'di', 'della', 'do', 'da', 'het', 'van'])
const DOOR = new RegExp(`\\b0*(\\d+)(?: (?:bis|ter|quater))? (?:${[...STREET_TYPES].join('|')})\\b`)
const KEEP_UPPER = new Set(['za', 'zi', 'zac', 'zae', 'zone'])

/** « QUARTIER DES ENTREPRENEURS RTE DE GUEBWILLER » → « Quartier des Entrepreneurs Route de Guebwiller ». */
export function titleCase(text) {
  return text
    .replace(/,/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((raw, i) => {
      const lower = raw.toLowerCase()
      const word = ABBREVIATIONS[lower] ?? lower
      if (KEEP_UPPER.has(word) && word !== 'zone') return word.toUpperCase()
      if (i > 0 && SMALL.has(word)) return word
      // « D'HAUTEVILLE » → « d'Hauteville », « SAINT-LOUIS » → « Saint-Louis ».
      return word.replace(/(^|[-'’])([a-zà-ÿ])/g, (m, sep, c) => sep + c.toUpperCase()).replace(/^D'/, i > 0 ? "d'" : "D'")
    })
    .join(' ')
}

/**
 * La commune d'une adresse, pour s'y replier : ce qui suit la dernière virgule,
 * sinon le code postal et ce qui le suit. `null` s'il n'y a rien de plus
 * large que ce qui a été tapé.
 */
export function locality(text) {
  const comma = text.lastIndexOf(',')
  const tail = comma >= 0 ? text.slice(comma + 1) : (text.match(/\b\d{5}\b.*$/)?.[0] ?? '')
  const area = tail.trim()
  return area.length >= 2 && area !== text.trim() ? area : null
}

/**
 * Les genres de lieux qu'on cherche autour de soi. Ceux qui ont une icône sont les
 * pastilles du champ ; les autres se tapent. Par le nom, « boulangerie » rendait
 * celle qui s'appelle « Boulangerie », à 51 km d'Annecy, et « camping » un arrêt de bus.
 *
 * `words` : ce qu'on tape pour les demander, dans les sept langues de l'app — une
 * pastille tape son nom traduit. `named` : le genre des lieux que leur nom trouve
 * mieux que leur étiquette. Bien des piscines sont notées « centre sportif », des
 * châteaux « bâtiment », une église se range avec tous les lieux de culte, et un lac
 * avec les bassins et les fontaines.
 */
export const CATEGORIES = [
  { key: 'parks', label: 'Parcs', icon: 'forest', tags: ['leisure:park', 'leisure:garden'], words: 'parc, parcs, jardin, jardins, park, parks, garden, gardens, parken, garten, parque, parques, parco, parchi, giardino, giardini, jardim, jardins, tuin' },
  { key: 'sports', label: 'Stades', icon: 'run', tags: ['leisure:stadium', 'leisure:track', 'leisure:sports_centre'], words: "stade, stades, piste, pistes, piste d'athletisme, stadium, stadiums, stadion, stadien, stadions, sportplatz, estadio, estadios, stadio, stadi" },
  { key: 'water', label: 'Points d’eau', icon: 'water', tags: ['amenity:drinking_water', 'amenity:fountain'], words: "point d'eau, points d'eau, fontaine, fontaines, eau potable, drinking water, fountain, trinkwasser, trinkwasserstelle, trinkwasserstellen, brunnen, punto de agua, puntos de agua, fuente, fuentes, fontanella, fontanelle, ponto de agua, pontos de agua, fonte, fontes, drinkwater, drinkwaterpunt, drinkwaterpunten, fontein" },
  { key: 'peaks', label: 'Sommets', icon: 'mountain', tags: ['natural:peak'], words: 'sommet, sommets, peak, peaks, summit, gipfel, cumbre, cumbres, cima, cime, cume, cumes, toppen' },
  { key: 'views', label: 'Points de vue', icon: 'view', tags: ['tourism:viewpoint'], words: 'point de vue, points de vue, belvedere, viewpoint, viewpoints, aussichtspunkt, aussichtspunkte, mirador, miradores, punto panoramico, punti panoramici, miradouro, miradouros, uitzichtpunt, uitzichtpunten' },
  { key: 'parking', label: 'Parkings', icon: 'parking', tags: ['amenity:parking'], words: 'parking, parkings, car park, parkplatz, parkplatze, aparcamiento, aparcamientos, parcheggio, parcheggi, estacionamento, parque de estacionamento, parques de estacionamento, parkeerplaats, parkeerplaatsen' },
  { key: 'stations', label: 'Gares', icon: 'train', tags: ['railway:station', 'railway:halt'], words: 'gare, gares, station, stations, train station, bahnhof, bahnhofe, estacion, estaciones, stazione, stazioni, estacao, estacoes' },
  { key: 'bakery', tags: ['shop:bakery'], words: 'boulangerie, boulangeries, bakery, bakeries, backerei, backereien, panaderia, panaderias, panetteria, panificio, padaria, padarias, bakkerij' },
  { key: 'pharmacy', tags: ['amenity:pharmacy'], words: 'pharmacie, pharmacies, pharmacy, apotheke, apotheken, farmacia, farmacias, farmacie, apotheek' },
  { key: 'supermarket', tags: ['shop:supermarket'], words: 'supermarche, supermarches, supermarket, supermarkets, supermarkt, supermarkte, supermercado, supermercados, supermercato, supermercati' },
  { key: 'cafe', tags: ['amenity:cafe'], words: 'cafe, cafes, coffee shop, cafeteria, caffe, koffie' },
  { key: 'bar', tags: ['amenity:bar', 'amenity:pub'], words: 'bar, bars, pub, pubs, kneipe, kroeg' },
  { key: 'restaurant', tags: ['amenity:restaurant'], words: 'restaurant, restaurants, resto, restaurante, restaurantes, ristorante, ristoranti' },
  { key: 'gym', tags: ['leisure:fitness_centre'], words: 'salle de sport, salles de sport, gym, fitnessstudio, gimnasio, palestra, ginasio, sportschool' },
  { key: 'pool', named: 'Piscine', tags: ['leisure:sports_centre', 'leisure:swimming_pool', 'leisure:water_park'], words: 'piscine, piscines, swimming pool, schwimmbad, hallenbad, freibad, piscina, piscinas, zwembad' },
  { key: 'townhall', tags: ['amenity:townhall'], words: 'mairie, mairies, hotel de ville, town hall, rathaus, ayuntamiento, municipio, camara municipal, gemeentehuis, stadhuis' },
  { key: 'hospital', tags: ['amenity:hospital'], words: 'hopital, hopitaux, chu, centre hospitalier, clinique, cliniques, hospital, hospitales, hospitais, krankenhaus, klinik, clinica, ospedale, ospedali, ziekenhuis' },
  { key: 'school', tags: ['amenity:school'], words: 'ecole, ecoles, college, colleges, lycee, lycees, school, schools, schule, schulen, escuela, escuelas, colegio, colegios, scuola, scuole, liceo, escola, escolas' },
  { key: 'church', named: 'Lieu de culte', tags: ['amenity:place_of_worship'], words: 'eglise, eglises, cathedrale, chapelle, basilique, church, kirche, iglesia, chiesa, igreja, kerk' },
  { key: 'castle', named: 'Château', tags: ['historic', 'building', 'tourism:attraction'], words: 'chateau, chateaux, castle, schloss, castillo, castello, castelo, kasteel' },
  { key: 'museum', tags: ['tourism:museum'], words: 'musee, musees, museum, museums, museen, museo, museos, musei, museu, museus' },
  { key: 'beach', tags: ['natural:beach'], words: 'plage, plages, beach, beaches, strand, playa, playas, spiaggia, spiagge, praia, praias' },
  { key: 'lake', named: 'Lac', tags: ['natural:water', 'water:lake'], words: 'lac, lacs, etang, etangs, lake, lakes, see, lago, lagos, laghi, meer' },
  { key: 'forest', tags: ['landuse:forest', 'natural:wood'], words: 'foret, forets, bois, forest, wald, bosque, bosques, bosco, floresta, bos' },
  { key: 'camping', tags: ['tourism:camp_site'], words: 'camping, campings, campsite, campingplatz, campeggio' },
  { key: 'hotel', tags: ['tourism:hotel'], words: 'hotel, hotels, hoteles, albergo, alberghi, hoteis' },
]

const plain = (text) => words(text).join(' ')
const BY_WORD = new Map(CATEGORIES.flatMap((c) => c.words.split(', ').map((w) => [plain(w), c])))

/**
 * Le genre qu'on a tapé, et ce qui l'accompagne : « stade de Gerland », « colmar
 * gare ». Rend `{ category, typed, rest }`, ou `null` — toujours `null` avec une rue :
 * « place de la Gare » n'est pas une gare.
 */
function kindAndRest(text) {
  const asked = words(text)
  if (houseNumber(text) || asked.some((w) => STREET_TYPES.has(w))) return null
  for (let n = Math.min(3, asked.length); n > 0; n -= 1) {
    for (const [kind, rest] of [
      [asked.slice(0, n), asked.slice(n)],
      [asked.slice(-n), asked.slice(0, -n)],
    ]) {
      const category = BY_WORD.get(kind.join(' '))
      if (!category) continue
      while (LITTLE.has(rest[0])) rest.shift()
      return { category, typed: kind.join(' '), rest: rest.join(' ') }
    }
  }
  return null
}

/** Le genre demandé par ce qu'on a tapé, s'il n'y a que lui : « parcs », pas « parc de la tête d'or ». */
export function categoryOf(text) {
  const wanted = kindAndRest(text)
  return wanted && !wanted.rest ? wanted.category : null
}

const kindsOf = (category) => (category.named ? [category.named] : category.tags.map((tag) => KINDS[tag.split(':')[1]]))

/** Le lieu est-il du genre demandé ? Un genre inconnu se lit dans son nom : « Mairie de… ». */
const isWanted = (wanted, place) =>
  kindsOf(wanted.category).includes(place.kind) ||
  ((wanted.category.named ? place.kind !== 'Rue' : !place.kind) && plain(place.short).startsWith(wanted.typed))

/** Les lieux d'un genre autour de `near`, du plus proche au plus loin. */
async function nearby(wanted, near, { limit, signal, fetchImpl, timeoutMs, apple }) {
  const { category, typed } = wanted
  const box = [near.lon - 0.4, near.lat - 0.27, near.lon + 0.4, near.lat + 0.27].map(rounded).join(',')
  const [open, plans] = await Promise.all([
    attempt(
      () =>
        category.named
          ? photon('/api/', { ...at(near), q: typed, bbox: box, limit: '20' }, category.tags, { signal, fetchImpl, timeoutMs })
          : photon('/reverse', { ...at(near), radius: String(NEARBY_KM), limit: '20' }, category.tags, { signal, fetchImpl, timeoutMs }),
      signal,
    ),
    // Plans connaît des commerces qu'OpenStreetMap n'a pas encore. Il répond large :
    // seuls les lieux du genre demandé, et du coin, sont gardés.
    apple &&
      attempt(() => withDeadline(timeoutMs, signal, () => apple(typed, near, 20).then((list) => (list ?? []).map(fromApple).filter(Boolean))), signal),
  ])
  // `rankPlaces` pour fondre les doublons (un parking en deux morceaux), puis
  // la distance seule : ici, aucun nom n'a été tapé.
  return rankPlaces([...(open ?? []), ...(plans ?? [])].filter((p) => isWanted(wanted, p)), near)
    .filter((p) => p.distance_m <= NEARBY_KM * 1000 * 1.2)
    .sort((a, b) => a.distance_m - b.distance_m)
    .slice(0, limit)
}

const merge = (lists, near, query, limit) =>
  rankPlaces(lists.filter(Boolean).flat(), near, query).slice(0, limit)

// En dessous, le meilleur résultat ne ressemble pas assez à ce qui a été tapé
// pour qu'on s'en contente : un mot entier de travers, ou un nom qui déborde
// largement. Au-dessus, poser deux questions de plus ne changerait que l'ordre.
const GOOD_ENOUGH = 0.9

// Et un lieu à l'autre bout du monde ne clôt pas la question, même s'il porte
// exactement ce qu'on a tapé : « tour eifel » répondait une école de Bingerville
// — qui s'appelle bel et bien ainsi, faute comprise — à quatre mille huit cents
// kilomètres, pendant qu'un « Tour Eiffel » dort à trois kilomètres d'ici. On
// cherche un départ de course, pas une destination de voyage.
const FAR_M = 1_000_000

function good(results, query) {
  const best = results[0]
  if (!best || (best.distance_m != null && best.distance_m > FAR_M)) return false
  // Un genre demandé attend un lieu de ce genre : « Gare de Merxheim » est aussi le
  // nom d'un parking. Sauf si c'est celui d'une ville : « Bar-le-Duc ».
  const wanted = kindAndRest(query)
  if (!wanted || (isTown(best) && plain(best.short) === plain(query))) return similarity(query, best) >= GOOD_ENOUGH
  return isWanted(wanted, best) && matchOf(query, best, wanted) >= 0.8
}

/** La ressemblance, où le genre tapé se lit aussi dans le genre du lieu : un « centre hospitalier » est un hôpital. */
const matchOf = (query, place, wanted) =>
  similarity(query, wanted && isWanted(wanted, place) ? { ...place, label: `${place.label ?? ''} ${wanted.typed}` } : place)

/**
 * Rend `null` plutôt que d'échouer — sauf si la frappe a continué.
 *
 * La distinction se lit sur le signal extérieur, et non sur le nom de
 * l'erreur : un appel abandonné pour dépassement de délai lève lui aussi un
 * `AbortError`, et le prendre pour une frappe annulée ferait échouer toute la
 * recherche au lieu de passer au fournisseur suivant.
 */
async function attempt(task, signal) {
  try {
    return await task()
  } catch (error) {
    if (error.name === 'AbortError' && signal?.aborted) throw error
    return null
  }
}

/**
 * Le même appel, avec une limite de temps.
 *
 * Le signal intérieur suit celui de l'appelant — une frappe qui continue coupe
 * tout — et s'y ajoute un réveil : passé `ms`, l'appel est abandonné et le
 * fournisseur suivant prend la main.
 */
function withDeadline(ms, signal, task) {
  const stop = new AbortController()
  const relay = () => stop.abort()
  signal?.addEventListener('abort', relay)
  const timer = setTimeout(relay, ms)
  return task(stop.signal).finally(() => {
    clearTimeout(timer)
    signal?.removeEventListener('abort', relay)
  })
}

/** Le nom d'un pays dans la langue de l'app, d'après son code. */
const countryName = (code) => code && new Intl.DisplayNames([lang()], { type: 'region' }).of(code)

// Les langues que parle Photon : il refuse les autres. `default` donne les noms du pays,
// « Milano », ceux qu'attend quelqu'un qui cherche chez lui.
const PHOTON_LANGS = ['fr', 'en', 'de']

/**
 * Photon, par une de ses deux portes. Sans genre demandé, le bruit est tu à la
 * source : « gare de nantes » rendait quatorze quais de bus.
 */
async function photon(path, params, tags = NOISE_FILTERS, { signal, fetchImpl, timeoutMs }) {
  // S'il boude, on ne perd pas le délai à frapper une porte fermée.
  if (Date.now() < sulkUntil) throw new Error('Photon boude')
  const asked = new URLSearchParams({ ...params, lang: PHOTON_LANGS.includes(lang()) ? lang() : 'default' })
  for (const tag of tags) asked.append('osm_tag', tag)
  let pause = SLOW_MS
  try {
    const features = await withDeadline(timeoutMs, signal, async (inner) => {
      const response = await fetchImpl(`${serviceUrl('photon', PHOTON_URL)}${path}?${asked}`, { signal: inner })
      if (!response.ok) {
        pause = SULK_MS
        throw new Error(`HTTP ${response.status}`)
      }
      return (await response.json()).features ?? []
    })
    sulkUntil = 0
    return features.map(fromPhoton).filter(Boolean)
  } catch (error) {
    // Une frappe qui continue n'est pas sa faute.
    if (!signal?.aborted) sulkUntil = Date.now() + pause
    throw error
  }
}

async function mapbox(text, { limit, near, signal, fetchImpl, token }) {
  const params = new URLSearchParams({
    q: text.slice(0, 120),
    access_token: token,
    language: lang(),
    limit: String(Math.min(10, limit)),
  })
  if (near) params.set('proximity', `${rounded(near.lon)},${rounded(near.lat)}`)
  const response = await fetchImpl(`${serviceUrl('mapbox', MAPBOX_URL)}?${params}`, { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const data = await response.json()
  return (data.features ?? []).map(fromMapbox).filter(Boolean)
}

/** Un résultat de Mapbox, au format de l'app. */
export function fromMapbox(feature) {
  const p = feature?.properties ?? {}
  // La position arrive deux fois, en géométrie GeoJSON et dans les propriétés.
  const coords = feature?.geometry?.coordinates
  const lon = Array.isArray(coords) ? coords[0] : p.coordinates?.longitude
  const lat = Array.isArray(coords) ? coords[1] : p.coordinates?.latitude
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null

  const short = p.name_preferred || p.name
  if (!short) return null
  const place = p.feature_type === 'place' || p.feature_type === 'locality' || p.feature_type === 'region' || p.feature_type === 'country'
  // `place_formatted` est l'adresse sans le nom : « 83 Rue de Guebwiller,
  // 68260 Kingersheim, France » — exactement ce qu'on veut en dessous.
  const label = (p.place_formatted || p.full_address || '')
    .split(', ')
    .filter((part) => part && part !== short && part !== countryName('FR'))
    .join(', ')
  return {
    short,
    label,
    kind: MAPBOX_KINDS[p.poi_category?.[0]] ?? (p.feature_type === 'address' ? 'Adresse' : place ? 'Ville' : null),
    lat,
    lon,
    street: p.context?.street?.name || null,
    group: `${fold(short)}|${place ? 'lieu' : 'poi'}`,
  }
}

// Les catégories de Plans (`MKPOICategory…`), dans les mots de l'app.
const APPLE_KINDS = {
  Bakery: 'Boulangerie', Cafe: 'Café', Restaurant: 'Restaurant', Nightlife: 'Bar',
  FitnessCenter: 'Salle de sport', Stadium: 'Stade', Park: 'Parc', NationalPark: 'Parc',
  Beach: 'Plage', Hiking: 'Sentier', Store: 'Magasin', FoodMarket: 'Supermarché',
  PublicTransport: 'Gare', Parking: 'Parking', School: 'École', University: 'Université',
  Hospital: 'Hôpital', Pharmacy: 'Pharmacie', Museum: 'Musée', Hotel: 'Hôtel',
  Library: 'Bibliothèque', PostOffice: 'Poste', Police: 'Police', TownHall: 'Mairie',
  Campground: 'Camping', Swimming: 'Piscine', Castle: 'Château', Landmark: 'Monument',
}

/**
 * Un lieu de Plans (`PlacesPlugin.swift`), au format de l'app — ou `null`.
 * Une adresse s'appelle son numéro et sa rue ; un lieu, son nom.
 */
export function fromApple(item) {
  const { name, street, number, postalCode, city, country, category, address, lat, lon } = item ?? {}
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  const road = [number, street].filter(Boolean).join(' ')
  const short = name || road || city
  if (!short) return null
  const town = [postalCode, city].filter(Boolean).join(' ')
  const label = [road && fold(road) !== fold(short) ? road : '', town && fold(town) !== fold(short) ? town : '', country !== 'FR' && countryName(country)]
    .filter(Boolean)
    .join(', ')
  const isTown = address && !street && city && fold(short) === fold(city)
  return {
    short,
    label,
    kind: isTown ? 'Ville' : address ? (number ? 'Adresse' : street ? 'Rue' : null) : (APPLE_KINDS[String(category).replace('MKPOICategory', '')] ?? null),
    lat,
    lon,
    street: street || null,
    group: `${fold(short)}|${isTown ? 'lieu' : 'poi'}`,
  }
}

async function ban(text, { limit, near, signal, fetchImpl }) {
  // L'IGN refuse une question de moins de trois lettres.
  if (text.length < 3) return []
  const params = new URLSearchParams({ q: text.slice(0, 200), limit: String(limit) })
  if (near) {
    params.set('lat', rounded(near.lat))
    params.set('lon', rounded(near.lon))
  }
  const response = await fetchImpl(`${serviceUrl('adresses', BAN_URL)}?${params}`, { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const data = await response.json()
  return (data.features ?? []).map((feature) => fromBan(feature, text)).filter(Boolean)
}

const BAN_KINDS = { housenumber: 'Adresse', street: 'Rue', locality: 'Lieu-dit', municipality: 'Ville' }

/**
 * Un résultat de la Base Adresse Nationale, au format de l'app — ou `null`.
 * `query` : ce qui a été tapé, pour garder un numéro exact au score modeste.
 */
export function fromBan(feature, query = null) {
  const p = feature?.properties ?? {}
  const [lon, lat] = feature?.geometry?.coordinates ?? []
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null
  if (!BAN_KINDS[p.type] || !p.name || !(p.score >= BAN_SAME_NUMBER_SCORE)) return null
  const exactDoor = query && p.type === 'housenumber' && houseNumber(query) === houseNumber(p.name)
  if (p.score < BAN_MIN_SCORE && !exactDoor) return null
  const town = p.type === 'municipality'
  // « 68, Haut-Rhin, Grand Est » : le numéro du département n'apprend rien.
  const region = (p.context ?? '').split(', ').slice(1).join(', ')
  const label = town ? [p.postcode, region].filter(Boolean).join(', ') : [p.postcode, p.city].filter(Boolean).join(' ')
  const place = {
    short: p.name,
    label,
    kind: BAN_KINDS[p.type],
    lat,
    lon,
    street: p.street || (p.type === 'street' ? p.name : null),
    group: `${fold(p.name)}|${town ? 'lieu' : 'poi'}`,
    // Le centre d'une commune n'est pas un point qu'on vise : la ville vue par
    // Photon, si elle est là, passe devant.
    area: town,
  }
  // Au bon numéro mais sous le seuil : seulement si la rue et la commune collent
  // aussi — « 1 Rue des Mineurs » répondait 0,52 à « 1 Qua des Entrepreneurs ».
  if (p.score < BAN_MIN_SCORE && similarity(query, place) < BAN_SAME_NUMBER_MATCH) return null
  return place
}

// Les catégories Mapbox qui reviennent dans une recherche de point de départ.
const MAPBOX_KINDS = {
  fitness_center: 'Salle de sport',
  gym: 'Salle de sport',
  sports_club: 'Club de sport',
  stadium: 'Stade',
  park: 'Parc',
  trail: 'Sentier',
  restaurant: 'Restaurant',
  fast_food: 'Restauration rapide',
  cafe: 'Café',
  bakery: 'Boulangerie',
  grocery: 'Supermarché',
  supermarket: 'Supermarché',
  shopping_mall: 'Centre commercial',
  train_station: 'Gare',
  bus_station: 'Gare routière',
  parking_lot: 'Parking',
  school: 'École',
  university: 'Université',
  hospital: 'Hôpital',
  pharmacy: 'Pharmacie',
  swimming_pool: 'Piscine',
  lake: 'Lac',
  mountain: 'Sommet',
}

async function nominatim(text, { limit, near, signal, fetchImpl = fetch, timeoutMs = CALL_TIMEOUT_MS }) {
  const params = { q: text.slice(0, 120), format: 'jsonv2', limit: String(limit), addressdetails: '1' }
  // Une préférence, pas une frontière : `bounded` à 0 laisse passer Paris
  // quand on cherche Paris depuis Colmar.
  if (near) {
    params.viewbox = [near.lon - 0.5, near.lat + 0.3, near.lon + 0.5, near.lat - 0.3].map(rounded).join(',')
    params.bounded = '0'
  }
  const raw = await throttled('/search', params, signal, fetchImpl, timeoutMs)
  const places = raw
    .filter((item) => item.lat && item.lon)
    .map((item) => ({
      label: item.display_name ?? '',
      short: shortLabel(item),
      kind: null,
      lat: Number(item.lat),
      lon: Number(item.lon),
      street: item.address?.road || item.address?.pedestrian || null,
    }))
  return rankPlaces(places, near)
}

// Ce qui n'est pas un lieu où l'on donne rendez-vous pour courir.
const NOISE = new Set([
  'emergency',
  'information',
  'tourism:information',
  'highway:bus_stop',
  'highway:platform',
  'highway:elevator',
  // « Annecy Nord, Sortie 17 », et les cantons électoraux (« Annecy-2 »).
  'highway:motorway',
  'highway:motorway_link',
  'highway:motorway_junction',
  'boundary:political',
  'public_transport:platform',
  'public_transport:stop_position',
  'railway:platform',
  'railway:platform_edge',
  'railway:stop',
  'railway:tram_stop',
  'railway:subway_entrance',
  'amenity:bicycle_parking',
  'amenity:bicycle_rental',
  'amenity:shelter',
  'amenity:vending_machine',
  'amenity:waste_basket',
  'amenity:bench',
])
const NOISE_FILTERS = [...NOISE].map((tag) => `!${tag}`)

/** Un résultat de Photon, au format de l'app — ou `null` s'il n'est que du bruit. */
export function fromPhoton(feature) {
  const p = feature?.properties ?? {}
  const [lon, lat] = feature?.geometry?.coordinates ?? []
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null
  if (NOISE.has(`${p.osm_key}:${p.osm_value}`) || NOISE.has(p.osm_key)) return null

  const city = p.city || p.town || p.village || p.locality || p.district || p.county
  const street = p.street ? [p.housenumber, p.street].filter(Boolean).join(' ') : null
  // Une ville, une région : on la situe par sa région, pas par une rue. Une
  // adresse, elle, arrive aussi comme `place` — mais `place=house`.
  const place = p.osm_key === 'boundary' || (p.osm_key === 'place' && p.osm_value !== 'house')
  // Une adresse n'a pas de nom : c'est son numéro et sa rue qui la désignent.
  const short = p.name || street || city || ''
  if (!short) return null
  // OpenStreetMap traduit le Grand Est mot à mot, et personne ne l'appelle ainsi.
  const state = ['Great East', 'Groß-Osten'].includes(p.state) ? 'Grand Est' : p.state
  const abroad = p.countrycode !== 'FR'
  const parts = place
    ? [state, (abroad || !state) && countryName(p.countrycode)]
    : [p.name ? street : null, [p.postcode, city].filter(Boolean).join(' '), abroad && countryName(p.countrycode)]
  return {
    short,
    label: [...new Set(parts.filter(Boolean))].filter((part) => part !== short).join(', '),
    kind: kindOf(p),
    lat,
    lon,
    // La rue de l'adresse : c'est sur elle que la boucle part, même quand une
    // autre voie passe plus près des murs (voir `engine/door.js`).
    street: p.street || null,
    // Le genre, en deux familles seulement — une ville ou le reste. Plus fin,
    // le même lieu vu par deux sources ne se reconnaîtrait pas : « salle de
    // sport » d'un côté, « bâtiment » de l'autre.
    group: `${fold(short)}|${place ? 'lieu' : 'poi'}`,
    // Le centre d'une surface, et non un point qu'on vise : le moins précis
    // des doublons (voir `SAME_AREA_M`).
    area: p.osm_key === 'boundary',
  }
}

/**
 * L'éloignement, en douceur : de 1 sur place à 0,82 à l'autre bout du monde.
 *
 * Un seuil aurait tranché au mauvais endroit — « la boulangerie à 9 km bat
 * celle à 11 km » est vrai, « le Stade de France à 375 km perd contre le stade
 * de l'Ill à 20 km » ne l'est pas. En multipliant la ressemblance par ce
 * facteur, la distance ne départage que ce qui se ressemble déjà : il faut à
 * peu près quatre cents kilomètres pour rattraper un nom qui colle un peu mieux.
 */
const nearness = (metres) => 1 - 0.18 * (1 - Math.exp(-metres / 600_000))

// Une ville ou un village passe devant le commerce qui en porte le nom : c'est
// le lieu qu'on cherchait dans neuf cas sur dix. Le bonus vaut environ cinq
// cents kilomètres — au-delà, le commerce d'à côté repasse devant, et c'est
// juste : on ne part pas courir à l'autre bout du monde. Un lieu-dit n'y a pas
// droit : « Parc de la Petite-Orangerie » passait devant le parc de l'Orangerie.
// Un lieu du genre qu'on a tapé, si, dans le coin (`ECHO_M`) : c'est un stade qu'on
// veut, pas son métro — ni la salle de sport d'un autre pays.
const PLACE_BONUS = 1.12
// À nom égal, un lieu passe devant la rue qui porte son nom, sauf si c'est une rue
// qu'on a tapée : « Machines de l'île » est aussi une rue de Nantes.
const STREET_MALUS = 0.97
// Et une position approchée cède la place à la vraie rue du même nom.
const ROUGH_MALUS = 0.98

/**
 * Le classement final : ce qui ressemble le plus, puis ce qui est le plus près.
 *
 * Les listes arrivent de trois questions différentes et leurs ordres ne se
 * comparent pas ; c'est ici qu'on décide. Un seul nombre, et pas de tranches :
 * la ressemblance avec ce qui a été tapé, amortie par l'éloignement, majorée
 * pour une ville. Le Stade de France passe devant le stade de l'Ill, « Paris »
 * la capitale devant « Paris » le coiffeur — mais le Burger King de Cernay
 * reste devant celui de Mulhouse.
 *
 * Sans `query`, l'ordre reçu est gardé — seules la distance, à nom et genre
 * égaux, et la fusion des doublons s'appliquent.
 *
 * Et les doublons partent : même nom, à moins de 150 m — à moins de 20 km pour
 * une frontière, qui cède toujours la place au lieu précis.
 */
export function rankPlaces(places, near, query = null) {
  // « Bar-le-Duc » est une ville, pas un bar.
  const wanted = query && !places.some((p) => isTown(p) && plain(p.short) === plain(query)) && kindAndRest(query)
  const street = query && (houseNumber(query) || words(query).some((w) => STREET_TYPES.has(w)))
  const scored = places.map((place, index) => ({
    ...place,
    distance_m: near ? metres(near, place) : null,
    index,
    match: query ? matchOf(query, place, wanted) : 0,
  }))
  const groups = new Map()
  for (const place of scored) {
    const key = place.group ?? `${fold(place.short)}|`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(place)
  }
  let kept = []
  for (const members of groups.values()) {
    // Les frontières en dernier : c'est le lieu précis qui reste.
    members.sort((a, b) => (a.area ? 1 : 0) - (b.area ? 1 : 0) || (near ? a.distance_m - b.distance_m : 0))
    for (const place of members) {
      const reach = place.area ? SAME_AREA_M : SAME_PLACE_M
      const twin = kept.some(
        (other) =>
          metres(other, place) < reach &&
          (fold(other.short) === fold(place.short) ||
            // Le même lieu sous deux noms : « Gare de Colmar » et « Colmar »,
            // gare toutes deux, à la même adresse. L'un des noms doit contenir
            // l'autre : deux restaurants de la même rue ont la même adresse
            // affichée (sans numéro) et le même genre, et restent deux.
            (place.kind &&
              other.kind === place.kind &&
              other.label &&
              other.label === place.label &&
              nested(other.short, place.short))),
      )
      // Le même nom, bien plus loin qu'un autre déjà retenu : un écho. « 12 rue
      // de la rep » rendait le 12 de Guebwiller, puis ceux de Drancy, Nîmes,
      // Toulouse et Brest. Deux Burger King à 13 et 20 km, eux, restent.
      // Sauf s'il ressemble mieux à ce qui a été tapé : « 12 rue de la république
      // toulouse », tapé depuis l'Alsace, veut bien celui de Toulouse.
      const echo = near && place.distance_m - members[0].distance_m > ECHO_M && place.match <= members[0].match
      if (!twin && !echo) kept.push(place)
    }
  }
  if (query) {
    // Le nom d'une ville, en entier : c'est elle qu'on cherche. Un lieu sans genre
    // connu qui porte aussi ce nom — une association, une enseigne — n'ajoute que
    // des lignes « Guebwiller » impossibles à départager. Plus près que la ville
    // et loin d'elle, en revanche, c'est autre chose : la boutique Orange du coin.
    // Ses rues non plus, tant qu'aucune n'est demandée : la base d'adresses en
    // rendait trois au hasard sous « Annecy ».
    const name = fold(query.trim())
    const towns = kept.filter((p) => p.group?.endsWith('|lieu') && fold(p.alias ?? p.short) === name)
    kept = kept.filter((p) => {
      if (p.kind === 'Rue' || p.kind === 'Adresse') return !towns.length || fold(p.short).includes(name)
      return p.kind || p.group?.endsWith('|lieu') || !towns.some((town) => metres(town, p) < SAME_AREA_M || p.distance_m > town.distance_m)
    })
    for (const place of kept) {
      place.score =
        place.match *
        (place.distance_m == null ? 1 : nearness(place.distance_m)) *
        // Une commune, pas un territoire : « Pays Rhin-Vignoble-Grand Ballon »
        // passait devant le sommet du Grand Ballon.
        (isTown(place) || (wanted && !(place.distance_m > ECHO_M) && isWanted(wanted, place)) ? PLACE_BONUS : 1) *
        (place.kind === 'Rue' && !street ? STREET_MALUS : 1) *
        (place.rough ? ROUGH_MALUS : 1)
    }
    // À égalité parfaite — deux fois le même lieu, vu par deux sources —,
    // l'ordre d'arrivée tranche : il est stable d'une frappe à l'autre.
    kept.sort((a, b) => b.score - a.score || a.index - b.index)
    // À l'autre bout du monde, seul ce qui ressemble mieux que le meilleur lieu
    // proche reste : « 68500 » listait aussi l'Ukraine, la Finlande et le
    // Mexique sous Guebwiller.
    const local = near && kept.find((p) => p.distance_m <= FAR_M)
    if (local) kept = kept.filter((p) => p.distance_m <= FAR_M || p.score > local.score)
  }
  return kept.map(({ group, area, index, match, score, ...place }) => place)
}

// Le genre d'un lieu, en mots de tous les jours. Ce qui manque ici reste sans
// étiquette : mieux vaut rien qu'un « amenity=fast_food ».
const KINDS = {
  fast_food: 'Restauration rapide',
  restaurant: 'Restaurant',
  cafe: 'Café',
  bar: 'Bar',
  pub: 'Bar',
  bakery: 'Boulangerie',
  fitness_centre: 'Salle de sport',
  sports_centre: 'Centre sportif',
  stadium: 'Stade',
  pitch: 'Terrain de sport',
  track: 'Piste',
  swimming_pool: 'Piscine',
  water_park: 'Piscine',
  park: 'Parc',
  garden: 'Jardin',
  nature_reserve: 'Réserve naturelle',
  forest: 'Forêt',
  wood: 'Bois',
  peak: 'Sommet',
  viewpoint: 'Point de vue',
  lake: 'Lac',
  water: 'Plan d’eau',
  beach: 'Plage',
  camp_site: 'Camping',
  station: 'Gare',
  halt: 'Gare',
  train_station: 'Gare',
  supermarket: 'Supermarché',
  sports: 'Magasin de sport',
  mall: 'Centre commercial',
  pharmacy: 'Pharmacie',
  hospital: 'Hôpital',
  school: 'École',
  university: 'Université',
  college: 'Lycée',
  townhall: 'Mairie',
  place_of_worship: 'Lieu de culte',
  church: 'Église',
  castle: 'Château',
  museum: 'Musée',
  parking: 'Parking',
  drinking_water: 'Point d’eau',
  fountain: 'Fontaine',
  hotel: 'Hôtel',
  city: 'Ville',
  town: 'Ville',
  village: 'Village',
  hamlet: 'Hameau',
  suburb: 'Quartier',
  neighbourhood: 'Quartier',
  house: 'Adresse',
}

const TOWN_KINDS = new Set(['Ville', 'Village', 'Hameau', 'Quartier', 'Lieu-dit'])
const isTown = (place) => TOWN_KINDS.has(place.kind) && place.kind !== 'Lieu-dit'

function kindOf(p) {
  if (p.type === 'street' || p.osm_key === 'highway') return 'Rue'
  if (p.type === 'house' && !p.name) return 'Adresse'
  return KINDS[p.osm_value] ?? null
}

function metres(a, b) {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLon = (b.lon - a.lon) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)))
}

/**
 * Le nom d'un point, et la rue de son adresse : `{ label, street }`, ou `null`.
 *
 * Au niveau du **bâtiment** (zoom 18), et non de la rue la plus proche : posé
 * sur une maison — le GPS de quelqu'un qui part de chez lui, un repère placé à
 * la main —, le point rend l'adresse de la maison, donc la rue où donne sa
 * porte. C'est elle que la boucle rejoint (voir `door.js`), même quand une
 * autre voie passe plus près des murs. Le nom affiché, lui, reste celui de la
 * rue et de la commune.
 */
export async function reverse(lat, lon) {
  try {
    const raw = await throttled('/reverse', { lat: String(lat), lon: String(lon), format: 'jsonv2', zoom: '18' })
    if (!raw) return null
    return { label: shortLabel(raw), street: raw.address?.road || raw.address?.pedestrian || null }
  } catch {
    return null
  }
}

/** « Rue de Rivoli, Paris » plutôt que l'adresse administrative complète. */
export function shortLabel(item) {
  const address = item.address ?? {}
  const street = address.road || address.pedestrian || address.footway || item.name
  const city = address.city || address.town || address.village || address.municipality || address.county
  const unique = [...new Set([street, city].filter(Boolean))]
  if (unique.length) return unique.join(', ')
  return (item.display_name || '').split(',')[0]
}
