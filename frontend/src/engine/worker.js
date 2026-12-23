// Le moteur, dans un fil à part.
//
// Construire un graphe prend quelques secondes sur une grande ville, et la
// génération est un calcul d'un seul tenant. Fait sur le fil principal, l'écran
// se figerait pendant tout ce temps — plus d'animation, plus de réponse au
// toucher, et iOS finit par croire l'app plantée.
//
// Les graphes déjà construits restent en mémoire ici, d'une recherche à
// l'autre : changer la distance ou le terrain ne refait ni le téléchargement ni
// la construction. Un graphe couvrant **au moins** le disque demandé suffit —
// raccourcir la distance réutilise celui de la recherche précédente.
//
// **Et ils se préparent d'avance.** Le téléchargement des rues faisait l'essentiel
// de l'attente d'une première recherche — vingt secondes, parfois plus, quand
// les serveurs d'OpenStreetMap sont chargés. Or l'app connaît le point de départ
// bien avant qu'on appuie sur « Trouver ma boucle » : dès l'ouverture, ou dès
// qu'on choisit une adresse. Le message `prefetch` lance alors le chargement en
// fond, pendant qu'on règle ses filtres ; la recherche qui suit le trouve prêt,
// ou le rejoint en cours de route au lieu de le recommencer.

import { withAnswers } from './blocked'
import { buildGraph } from './graph'
import { cycleFeatures } from './cycles'
import { haversineM, resample } from './geo'
import { matchTrace } from './matcher'
import { clearTiles, detailLevel, fetchArea, keepTiles, releaseTiles, tilesFor } from './overpass'
import { ELEVATION_STEP_M, currentWind, fetchMany, reliefHint, shapeRelief } from './environment'
import { journeyRequest, planJourney } from './journey'
import { planWorkout } from './workout'
import { loadServices } from './services'
import { openDoor } from './door'
import { Candidate, measure } from './loops'
import { avoidRoad, describeRoute, fetchTerrain, graphRequest, leastThrough, matchedRoute, normalizeRequest, planDetour, planLoops, pointKey, reverseRoute, tryWishes } from './service'

// Plafond de nœuds gardés en mémoire, toutes zones confondues. Mesuré : le pire
// extrait parisien compte 352 000 nœuds et occupe 260 Mo. Au-delà d'une grande
// ville, on reconstruit plutôt que de risquer qu'iOS ferme l'app.
const MAX_NODES = 400_000
// Le quartier chargé pour dessiner les pistes là où aucune recherche n'a encore
// eu lieu : de quoi couvrir l'écran à partir du zoom 14.
const CYCLE_RADIUS_M = 2500
const graphs = []

/**
 * Un graphe déjà construit qui couvre la zone demandée.
 *
 * Sur le **disque** couvert, et non sur les tuiles : le graphe est ramené au
 * rayon utile de sa recherche (`clipToDisk`), et deux recherches peuvent
 * demander les mêmes tuiles sans que la seconde tienne dans la première —
 * raccourcir la distance réutilise, s'éloigner du point de départ reconstruit.
 */
function findGraph(level, sport, allowTrail, { lat, lon, radiusM }) {
  const index = graphs.findIndex(
    (g) =>
      g.level === level &&
      g.sport === sport &&
      g.allowTrail === allowTrail &&
      haversineM([g.lon, g.lat], [lon, lat]) + radiusM <= g.radiusM,
  )
  if (index < 0) return null
  const [entry] = graphs.splice(index, 1)
  graphs.unshift(entry)
  return entry.graph
}

function remember(entry) {
  graphs.unshift(entry)
  let total = graphs.reduce((sum, g) => sum + g.graph.nodeCount, 0)
  while (graphs.length > 1 && total > MAX_NODES) {
    total -= graphs.pop().graph.nodeCount
  }
}

// Les chargements en cours : leur zone, qui attend de leurs nouvelles, et ce
// qu'ils ont mesuré.
const loads = []

/**
 * Ce qu'un chargement dit de lui-même, rempli dans `info` :
 *
 * - `fetch`, `graph` : son temps, en deux parts — les rues, puis le graphe.
 *   `planLoops` ne voit qu'un `loadGraph` opaque et compte tout comme du
 *   téléchargement ; sans ce partage, impossible de savoir, téléphone en main, si
 *   une recherche lente attend le réseau ou calcule ;
 * - `partial` : une bordure manque, restée chez Overpass, qui tardait trop pour
 *   qu'on l'attende — l'écran le dit ;
 * - `sources` : d'où venaient les rues — « livrée », « archives », « Overpass »,
 *   « appareil ».
 *
 * Propre à chaque demande, et non gardé « pour le dernier chargement » : une
 * préparation d'avance qui finissait pendant une recherche lui prêtait sa
 * bordure manquante, et l'écran annonçait des rues absentes qui étaient là.
 */
async function loadGraph({ lat, lon, radiusM, targetM, sport, allowTrail }, progress, info = {}) {
  const level = detailLevel(targetM)
  const area = { lat, lon, radiusM }
  const needed = tilesFor(lat, lon, radiusM).map(([ix, iy]) => `${ix}:${iy}`)
  const cached = findGraph(level, sport, allowTrail, area)
  if (cached) return cached

  // Un chargement déjà en cours sur ces rues — celui lancé d'avance, le plus
  // souvent : on le rejoint, et sa progression devient la nôtre. Le relancer en
  // parallèle retéléchargeait les mêmes tuiles, et doublait l'attente sur des
  // serveurs qui n'accordent que deux requêtes à la fois.
  const overlapping = loads.filter((l) => l.level === level && needed.some((k) => l.tiles.has(k)))
  if (overlapping.length) {
    // À l'étape où il en est : rejoint en plein téléchargement, l'écran doit
    // le dire, pas « lecture des rues » jusqu'à la fin.
    progress(overlapping[0].stage, 0)
    for (const l of overlapping) l.listeners.add(progress)
    await Promise.allSettled(overlapping.map((l) => l.promise))
    for (const l of overlapping) l.listeners.delete(progress)
    const ready = findGraph(level, sport, allowTrail, area)
    if (ready) {
      // Le chargement rejoint est le nôtre : ses mesures aussi.
      Object.assign(info, ...overlapping.map((l) => l.info))
      return ready
    }
    // Pas tout à fait la même zone, ou un autre sport : on construit le nôtre,
    // mais les tuiles communes sont désormais sur l'appareil.
  }

  const entry = { level, tiles: new Set(needed), listeners: new Set([progress]), promise: null, info: {}, stage: 'data' }
  const notify = (stage, fraction) => {
    entry.stage = stage
    for (const listener of entry.listeners) listener(stage, fraction)
  }
  entry.promise = (async () => {
    notify('data', 0)
    const startedAt = performance.now()
    const extract = await fetchArea({
      lat, lon, radiusM, targetM,
      onProgress: (fraction) => notify(entry.stage, fraction),
      // `data` lit l'appareil, `download` attend le réseau : seul le second
      // mérite le mot « téléchargement ».
      onDownload: () => {
        if (entry.stage !== 'download') notify('download', 0)
      },
    })
    notify('graph', 0)
    const fetched = performance.now()
    const graph = buildGraph(extract, { allowTrail, sport })
    entry.info = {
      fetch: (fetched - startedAt) / 1000,
      graph: (performance.now() - fetched) / 1000,
      partial: Boolean(extract.partial),
      sources: extract.sources ?? null,
    }
    // Un graphe à qui il manque une bordure n'est pas gardé : les tuiles qui
    // tardaient finissent d'arriver en fond, et la recherche suivante doit en
    // profiter plutôt que de réutiliser un réseau tronqué.
    if (!extract.partial) remember({ level, sport, allowTrail, ...area, graph })
    return graph
  })()
  loads.push(entry)
  try {
    const graph = await entry.promise
    Object.assign(info, entry.info)
    return graph
  } finally {
    loads.splice(loads.indexOf(entry), 1)
  }
}

// De quoi retourner la boucle qu'on vient de proposer : le graphe est déjà
// gardé pour la recherche suivante, on lui adjoint les candidats et leur
// relief. Remplacé à chaque recherche — on ne retourne que ce qui est à
// l'écran, et une boucle d'hier n'a plus de graphe sous elle.
let lastReversible = null

// Les boucles montrées depuis la dernière recherche ordinaire, en ensembles de
// points : « Régénérer » les fait passer après les neuves (`freshFirst`). Trois
// écrans au plus — au-delà, mieux vaut revoir une boucle qu'en manquer.
const MAX_SHOWN = 15
let shown = []
// Le numéro de la dernière recherche lancée : seule elle garde ses boucles.
let latestPlan = 0

// Une boucle, pas `Math.min(...trace)` : une trace importée compte jusqu'à
// soixante mille points, et WebKit refuse un appel à plus de 65 536 arguments —
// bien avant, parfois, faute de pile dans un worker.
function bbox(trace) {
  const min = [Infinity, Infinity]
  const max = [-Infinity, -Infinity]
  for (const [lon, lat] of trace) {
    if (lon < min[0]) min[0] = lon
    if (lat < min[1]) min[1] = lat
    if (lon > max[0]) max[0] = lon
    if (lat > max[1]) max[1] = lat
  }
  return { min, max }
}

const traceLength = (trace) => {
  let total = 0
  for (let i = 1; i < trace.length; i += 1) total += haversineM(trace[i - 1], trace[i])
  return total
}

/** Les rues sous un tracé : le disque qui le contient tout entier. */
async function graphUnder(trace, sport, progress) {
  const box = bbox(trace)
  const longueur = traceLength(trace)
  const graph = await loadGraph(
    {
      lat: (box.min[1] + box.max[1]) / 2,
      lon: (box.min[0] + box.max[0]) / 2,
      radiusM: Math.max(1200, haversineM(box.min, box.max) / 2 + 400),
      targetM: longueur,
      sport: sport ?? 'run',
      allowTrail: true,
    },
    progress,
  )
  return { graph, longueur }
}

/** La ligne que dessinent ces arêtes, parcourues depuis `start`. */
function lineOf(graph, start, edges) {
  const geometry = []
  let cur = start
  for (const e of edges) {
    const coords = graph.coordsFrom(e, cur)
    for (const c of geometry.length ? coords.slice(1) : coords) geometry.push(c)
    cur = graph.other(e, cur)
  }
  return geometry
}

/** Son relief, sous la forme qu'attend `matchedRoute` ; `null` s'il manque : le parcours reste juste. */
async function reliefOf(geometry) {
  try {
    const [relief] = await fetchMany([resample(geometry, ELEVATION_STEP_M).map(([, c]) => c)])
    if (!relief?.values?.length) return null
    const { values, threshold } = shapeRelief(relief, ELEVATION_STEP_M)
    return [values, null, threshold, ELEVATION_STEP_M]
  } catch {
    return null
  }
}

// Reconnues à moins que ça, les rues d'un favori ne sont peut-être pas les siennes.
const SURE_SHARE = 0.95

/** Un parcours que le moteur n'a pas en mémoire, remis sur ses rues ; ou `null`. */
async function recognised(shown, request) {
  const trace = shown.geometry
  const { graph: known } = await graphUnder(trace, request.sport, () => {})
  const area = withAnswers(known, request.streets, request.sport)
  // La boucle part du seuil d'une porte, au milieu d'une rue : sans lui, elle
  // partirait et finirait au carrefour d'à côté.
  const graph = openDoor(area, ...trace[0], { connect: false, sport: request.sport })?.graph ?? area
  const matched = matchTrace(graph, trace)
  if (!matched || matched.share < SURE_SHARE) return null
  const start = matched.nodes[0]
  const cand = new Candidate(matched.edges, matched.nodes)
  measure(graph, start, cand, { night: false })
  return { graph, start, cand, req: normalizeRequest(request), night: false }
}

self.onmessage = async ({ data }) => {
  const { id, type, payload } = data
  const progress = (stage, fraction) => self.postMessage({ id, type: 'progress', stage, fraction })
  loadServices() // sans attendre : une recherche ne dépend jamais de lui

  // De A à B, ou une séance : la même réponse qu'une recherche de boucles, pour que
  // l'écran, l'enregistrement et le guidage n'aient rien à apprendre.
  if (type === 'plan' && (payload?.to || payload?.workout)) {
    try {
      lastReversible = null
      const load = {}
      const plan = payload.workout ? planWorkout : planJourney
      const result = await plan(payload, { loadGraph: (args) => loadGraph(args, progress, load), onProgress: progress })
      if (load.partial) result.meta.partial = true
      self.postMessage({ id, type: 'result', result })
    } catch (error) {
      self.postMessage({ id, type: 'error', error: { name: error.name, message: error.message } })
    }
    return
  }

  if (type === 'plan') {
    // Plus de calculateur public en secours : Valhalla (FOSSGIS) n'est pas offert
    // à un usage commercial, et son tracé sans note contredisait la promesse de
    // l'app. Sans rues, on le dit plutôt que de proposer un parcours non jugé.
    try {
      const load = { fetch: 0, graph: 0, partial: false, sources: null }
      // Ce qu'on gardait pour retourner les boucles d'avant tient un graphe
      // dérivé — celui du départ devant la porte (`door.js`). Lâché dès
      // maintenant, il ne coexiste pas avec celui de la recherche qui commence.
      lastReversible = null
      if (!payload.variation) shown = []
      const mine = ++latestPlan
      let reversible = null
      const result = await planLoops(payload, {
        loadGraph: (args) => loadGraph(args, progress, load),
        onProgress: progress,
        onReversible: (r) => {
          reversible = r
        },
        shown,
      })
      // Une recherche remplacée en cours de calcul — les filtres changés entre-
      // temps — peut finir après celle qui l'a remplacée. Ce qu'elle garderait
      // ne serait pas ce qui est à l'écran : « autre sens » échouait alors sur
      // les boucles affichées.
      if (mine === latestPlan && reversible) {
        lastReversible = reversible
        for (const kept of reversible.routes) shown.push(new Set(kept.cand.geometry.map(pointKey)))
        shown = shown.slice(-MAX_SHOWN)
      }
      // `planLoops` a compté tout le chargement comme du téléchargement : on lui
      // rend le détail, arrondi comme le reste de ses mesures.
      const timings = result?.meta?.timings_s
      if (timings) {
        timings.graph = Math.round(load.graph * 100) / 100
        timings.fetch = Math.max(0, Math.round((timings.fetch - timings.graph) * 100) / 100)
      }
      if (result?.meta && load.partial) result.meta.partial = true
      if (result?.meta && load.sources) result.meta.sources = load.sources
      // À vélo, une boucle qui emprunte un sens unique ne se parcourt que dans
      // son sens : retournée, elle le remonterait. L'écran n'offre alors pas
      // l'autre sens — voir `reverse`. Ajouté ici, hors de `planLoops`, dont la
      // réponse reste celle du moteur Python.
      const sens = reversible?.graph.edgeOneway
      if (sens && result?.routes) {
        for (const kept of reversible.routes) {
          if (!kept.cand.edges.some((e) => sens[e])) continue
          const route = result.routes.find((r) => r.id === kept.id)
          if (route) route.oneway = true
        }
      }
      self.postMessage({ id, type: 'result', result })
    } catch (error) {
      self.postMessage({ id, type: 'error', error: { name: error.name, message: error.message } })
    }
    return
  }

  // Reconnaître les rues d'un parcours importé. Sans ça, un GPX n'est qu'une
  // suite de points : ni nom de rue, ni traversée, ni note, ni consigne.
  if (type === 'match') {
    try {
      const { trace, sport, name, secondsPerKm, relief: wantRelief = true } = payload
      const { graph, longueur } = await graphUnder(trace, sport, progress)
      progress('routing', 0)
      const matched = matchTrace(graph, trace)
      if (!matched) {
        self.postMessage({ id, type: 'result', result: { route: null } })
        return
      }
      const start = matched.nodes[0]
      // Le relief du chemin reconnu, pas celui du fichier : la géométrie a
      // changé en rejoignant les rues, et mélanger les deux mentirait.
      progress('elevation', 0)
      const geometry = lineOf(graph, start, matched.edges)
      // Un favori qu'on renote garde le relief qu'il a déjà.
      const elev = wantRelief ? await reliefOf(geometry) : null
      // L'allure réglée, dans les bornes du moteur : sans elle, la durée d'un
      // fichier importé serait celle de l'allure de départ, 6:30 au kilomètre.
      const pace = !secondsPerKm
        ? {}
        : sport === 'bike'
          ? { speed_kmh: 3600 / secondsPerKm }
          : { pace_sec_per_km: Math.min(1200, Math.max(150, Math.round(secondsPerKm))) }
      const route = matchedRoute(graph, start, matched, {
        req: normalizeRequest({ lat: geometry[0][1], lon: geometry[0][0], sport: sport ?? 'run', distance_km: longueur / 1000, ...pace }),
        name,
        elev,
      })
      self.postMessage({ id, type: 'result', result: { route, share: matched.share } })
    } catch (error) {
      self.postMessage({ id, type: 'error', error: { name: error.name, message: error.message } })
    }
    return
  }

  // « Contourner » un passage depuis la fiche. La boucle qu'on vient de calculer
  // est encore là, arête par arête ; un favori, un trajet ou un fichier importé
  // se reconnaît d'abord sur les rues, comme à l'import.
  if (type === 'avoid') {
    try {
      const { passage, route: shown, request } = payload
      const known = lastReversible?.routes.find((r) => r.id === shown.id)
      const base = known ? { ...lastReversible, cand: known.cand } : await recognised(shown, request)
      const cand = base && avoidRoad(base.graph, base.start, base.cand, passage, base)
      if (!cand) {
        self.postMessage({ id, type: 'result', result: { route: null } })
        return
      }
      const elev = await reliefOf(cand.geometry)
      // Un rang à elle : le même numéro à la même longueur près la confondrait
      // avec celle d'avant, que « Reprendre » peut ramener.
      const rank = 100 + (known ? lastReversible.routes.length : 0)
      const route = describeRoute(base.graph, base.start, cand, { req: base.req, elev, rank, ...(!known && { name: shown.name }) })
      if (cand.edges.some((e) => base.graph.edgeOneway?.[e])) route.oneway = true
      if (known) {
        if (cand.reversed) route.reversed = true
        lastReversible.routes.push({ id: route.id, cand, elev: elev && [elev[0], route.elevation_profile, elev[2], elev[3]], score: 0, rank })
      }
      self.postMessage({ id, type: 'result', result: { route } })
    } catch (error) {
      self.postMessage({ id, type: 'error', error: { name: error.name, message: error.message } })
    }
    return
  }

  // La même boucle, dans l'autre sens. Pas une nouvelle recherche : le même
  // chemin, les mêmes rues, la même note — d'autres côtes et d'autres virages.
  if (type === 'reverse') {
    const gardé = lastReversible?.routes?.find((r) => r.id === payload.id)
    if (!gardé) {
      // Le graphe a été remplacé depuis : il faudrait tout retélécharger pour
      // retourner une boucle, ce qui n'en vaut pas la peine. L'écran le dira.
      self.postMessage({ id, type: 'error', error: { name: 'StaleRoute', message: 'À refaire : cette boucle n’est plus en mémoire.' } })
      return
    }
    if (gardé.cand.edges.some((e) => lastReversible.graph.edgeOneway?.[e])) {
      self.postMessage({ id, type: 'error', error: { name: 'OneWay', message: 'Cette boucle emprunte des sens uniques : à vélo, elle ne se parcourt que dans ce sens.' } })
      return
    }
    try {
      const { route, cand } = reverseRoute(lastReversible.graph, lastReversible.start, gardé.cand, {
        req: lastReversible.req,
        elev: gardé.elev,
        score: gardé.score,
        rank: gardé.rank,
        night: lastReversible.night,
      })
      // Le sens retenu devient celui qu'on garde : presser une seconde fois
      // ramène au sens d'origine, au lieu de refaire le même demi-tour.
      gardé.cand = cand
      if (gardé.elev) gardé.elev = [[...gardé.elev[0]].reverse(), gardé.elev[1], gardé.elev[2], gardé.elev[3]]
      self.postMessage({ id, type: 'result', result: { route } })
    } catch (error) {
      self.postMessage({ id, type: 'error', error: { name: error.name, message: error.message } })
    }
    return
  }

  // Le D+ possible près du départ, pour les badges du filtre : lu sur les tuiles
  // gardées, sans réseau. Rien à dire si elles manquent : pas de badge.
  if (type === 'reliefHint') {
    try {
      const { lat, lon, distance_km: km } = payload
      const result = await reliefHint(lat, lon, km)
      self.postMessage({ id, type: 'result', result })
    } catch {
      self.postMessage({ id, type: 'result', result: null })
    }
    return
  }

  // L'essai rapide des filtres : « Peu probable ici ». Il ne touche ni aux
  // boucles à l'écran ni à celles déjà montrées, et se tait s'il échoue.
  // De même, la distance minimale pour passer par les étapes choisies.
  if (type === 'tryWishes' || type === 'leastThrough') {
    const ask = type === 'tryWishes' ? tryWishes : leastThrough
    try {
      self.postMessage({ id, type: 'result', result: await ask(payload, { loadGraph: (args) => loadGraph(args, () => {}) }) })
    } catch {
      self.postMessage({ id, type: 'result', result: null })
    }
    return
  }

  // La préparation d'avance : silencieuse, et sans conséquence si elle échoue —
  // la recherche, elle, dira ce qui ne va pas.
  if (type === 'prefetch') {
    try {
      const args = graphRequest(payload)
      // Le vent aussi : une requête de rien, gardée une heure, qu'on n'aura
      // plus à attendre.
      currentWind(args.lat, args.lon).catch(() => {})
      // Et le relief, qui reste sur l'appareil comme les rues.
      await Promise.all([loadGraph(args, () => {}), fetchTerrain(args.lat, args.lon, args.radiusM)])
      self.postMessage({ id, type: 'result', result: { ready: true } })
    } catch {
      self.postMessage({ id, type: 'result', result: { ready: false } })
    }
    return
  }

  // Le recalcul en course : le graphe de la recherche est presque toujours
  // encore en mémoire, et sinon ses rues sont sur l'appareil.
  if (type === 'detour') {
    try {
      // Un trajet de A à B a chargé un disque qui contient B : le recalcul doit
      // redemander le même, pas celui de la distance réglée dans les filtres.
      const asked = payload.request?.to
        ? { ...payload, request: { ...payload.request, distance_km: journeyRequest(payload.request).req.distance_km, duration_min: null } }
        : payload
      const result = await planDetour(asked, { loadGraph: (args) => loadGraph(args, () => {}) })
      self.postMessage({ id, type: 'result', result })
    } catch (error) {
      self.postMessage({ id, type: 'error', error: { name: error.name, message: error.message } })
    }
    return
  }

  // Dans le worker et pas sur le fil principal : le journal des rues vit en
  // mémoire ici (`tilestore.js`), et l'écrire ailleurs le ferait réécraser.
  if (type === 'keepZone') {
    try {
      const result = await keepTiles(payload.tiles, { onProgress: (f) => progress('zone', f) })
      self.postMessage({ id, type: 'result', result })
    } catch (error) {
      self.postMessage({ id, type: 'error', error: { name: error.name, message: error.message } })
    }
    return
  }

  // Les aménagements cyclables à l'écran, tirés des rues gardées en mémoire.
  // Là où aucune n'est encore chargée, on charge le quartier au centre de la
  // carte : les rues viennent de l'appareil, ou des archives, comme pour une
  // recherche — et la recherche suivante y trouvera son graphe prêt.
  if (type === 'cycleways') {
    try {
      const { bbox: box, load } = payload
      const lon = (box[0] + box[2]) / 2
      const lat = (box[1] + box[3]) / 2
      const covered = graphs.some((g) => haversineM([g.lon, g.lat], [lon, lat]) <= g.radiusM)
      // Jamais pendant un autre chargement : celui d'une recherche de boucle
      // passerait derrière les rues d'un quartier qu'on ne fait que survoler.
      if (load && !covered && !loads.length) {
        await loadGraph({ lat, lon, radiusM: CYCLE_RADIUS_M, targetM: CYCLE_RADIUS_M * 2, sport: 'bike', allowTrail: true }, () => {})
      }
      self.postMessage({ id, type: 'result', result: cycleFeatures(graphs.map((g) => g.graph), box) })
    } catch {
      self.postMessage({ id, type: 'result', result: [] })
    }
    return
  }

  if (type === 'dropZone') {
    await releaseTiles(payload.tiles).catch(() => {})
    self.postMessage({ id, type: 'result', result: null })
    return
  }

  if (type === 'clear') {
    graphs.length = 0
    await clearTiles()
    self.postMessage({ id, type: 'result', result: null })
  }
}
