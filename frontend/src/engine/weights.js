// Fonction de poids du routage — portage fidèle de `backend/app/routing/weights.py`.
//
//     poids = longueur × (1 + λ · risque) × facteur_surface × facteur_nuit

import { pyMin } from './py'
import { CYCLE_FACILITY, EXPOSED_RISK, nightFactor } from './safety'

// La préférence « nature » — voir `GREEN_BONUS` en Python : un bonus borné pour
// ce qui longe un parc, un bois ou l'eau, et pour les sentiers balisés, jamais
// pour une voie exposée.
const GREEN_BONUS = 0.25
const MARKED_BONUS = 0.15

const LAMBDA = { strict: 4, safe: 4, standard: 1.5 }

// L'ordre des clés compte : `min(self._factors.values())` les lit dans cet ordre.
const table = (paved, gravel, trail, unknown) =>
  new Map([['paved', paved], ['gravel', gravel], ['trail', trail], ['unknown', unknown]])

const SURFACE_FACTOR = {
  road: table(1, 10, 25, 1.2),
  mixed: table(1, 0.95, 1.15, 1),
  trail: table(1.6, 0.85, 0.7, 1.1),
}
const SURFACE_FACTOR_BIKE = {
  road: table(1, 10, 25, 1.3),
  mixed: table(1, 1, 1.6, 1.05),
  trail: table(1.5, 0.8, 0.85, 1.1),
}

// === évitements ==============================================================
//
// Ce que l'on ne veut pas croiser, coché dans les filtres, et ce qu'on a
// signalé soi-même pendant une sortie. Les deux se règlent au même endroit,
// parce qu'ils posent la même question au routage : « passe ailleurs ».
//
// **Un évitement n'est pas une interdiction.** Multiplier le poids plutôt que
// retirer l'arête garde le réseau connexe : quand un escalier est le seul
// accès à la rive, la boucle passe quand même, et l'on n'affiche pas « aucun
// itinéraire » pour une marche de six marches. Vingt-cinq, c'est vingt-cinq
// fois la longueur : un escalier de trente mètres coûte comme sept cent
// cinquante — tout détour raisonnable le bat.
const AVOID_FACTOR = 25

// Un signalement, lui, pèse bien plus lourd : une route barrée n'est pas une
// préférence, c'est un mur. Quatre cents fois la longueur, c'est un tronçon de
// cinquante mètres qui en coûte vingt mille — il ne reste que le cas où il n'y
// a vraiment pas d'autre chemin, et où prévenir vaut mieux qu'échouer.
export const BLOCKED_FACTOR = 400

/** Ce qu'un évitement reconnaît, arête par arête. */
const AVOIDS = {
  steps: (s) => s.highway === 'steps',
  // Le vrai critère du coureur : la voiture qui passe à cinquante centimètres.
  // C'est celui que la note de sécurité appelle « exposé ».
  busy: (s) => s.risk >= EXPOSED_RISK,
  // `lit` est à `null` quand OpenStreetMap ne dit rien : dans le doute, on ne
  // pénalise pas — la moitié des rues d'un village n'ont simplement pas le tag.
  unlit: (s) => s.lit === false,
}

// Les feux ne se lisent pas sur une arête mais sur un nœud posé sur la chaussée
// (`graph.crossings`). On n'y attend que si on la traverse : le coût va donc aux
// arêtes qui arrivent au feu sans être la chaussée, la voie la plus rapide du
// nœud, et la moitié à chacune, puisqu'une traversée en emprunte deux. Longer
// l'avenue ne coûte rien — à pied : à vélo, on roule dessus, et le feu arrête aussi.
//
// Un coût fixe, pas un facteur : à Lyon, le passage piéton qui mène au feu fait
// 4 m. Multiplié par 25, il coûtait 100 m, et la boucle traversait encore
// 3,3 feux, contre 12,3 sans l'évitement. Le facteur chassait surtout des
// avenues, dont les tronçons font 31 m. Mesuré sur 64 boucles de 3 et 5 km à
// Lyon centre : 1,1 feu traversé par boucle à 150 m, 0,4 à 300 m, 0,16 à 600 m
// (55 boucles sur 64 sans aucun), sans écart de distance ni perte de note.
const LIGHTS_KEY = 'lights'
const LIGHT_COST_M = 600

export const AVOID_KEYS = [...Object.keys(AVOIDS), LIGHTS_KEY]

// === sans voitures ===========================================================
//
// Propre à l'app, comme les évitements : la case « Voies sans voitures
// d'abord » des filtres, cochée par défaut. Une piste, un chemin, une allée
// coûtent alors moins qu'une rue — même calme, même à 30 : la sécurité seule ne
// les départage pas, et le moteur prenait la plus courte. Mesuré à Guebwiller,
// le long de la zone commerciale : il fallait descendre sous 0,68 pour que la
// piste cyclable batte les voies de service et la pénétrante voisines. À 0,6,
// la route ne sert plus que là où il n'y a pas d'autre passage — ou pour
// varier les boucles.
const CAR_FREE_FACTOR = 0.6
// Le bonus ne va qu'aux surfaces que le terrain choisi accepte : un chemin de
// terre sans voitures n'est pas une piste pour un vélo de route. Sans cette
// borne, il rendait la terre moins chère que l'asphalte — mesuré à Meursault,
// 31 % de chemins sur une boucle vélo de 30 km réglée sur « Route ».
const CAR_FREE_SURFACE_MAX = 1.2

const FOOT_ONLY_FACTOR = 4
const FOOT_ONLY_HIGHWAY = new Set(['footway', 'pedestrian'])
const STEPS_FACTOR = 3
const NIGHT_MIN_FACTOR = 0.7 * 0.9
// Une route passante au trottoir non confirmé — voir `UNSURE_FACTOR` en Python.
export const UNSURE_FACTOR = 3
// En plat, une pente de 4 % coûte deux fois sa longueur — voir `CLIMB_WEIGHT`
// en Python. Jamais sous 1 : l'heuristique d'A* reste admissible.
const CLIMB_WEIGHT = 25
// La pente maximale, à vélo : une arête plus raide que le seuil coûte 25 fois
// plus — voir `STEEP_FACTOR` en Python, et la mesure qui le fixe.
const STEEP_FACTOR = 25

/** Vrai si le nœud est une traversée à feux — voir `classifyCrossing` dans `graph.js`. */
const isSignalled = (graph, node) => graph.crossings?.get(node)?.kind === 'traffic_signals'

/** Vrai si l'arête arrive au nœud sans être la chaussée : la plus rapide des voies qui s'y rencontrent. */
function crossesAt(graph, node, e) {
  const speed = (x) => graph.edgeSafety[x].speedKmh ?? 0
  let road = 0
  for (let k = graph.adjOffset[node]; k < graph.adjOffset[node + 1]; k += 1) road = Math.max(road, speed(graph.adjEdges[k]))
  return speed(e) < road
}

export class Profile {
  constructor({
    lam,
    surface,
    night,
    sport = 'run',
    avoid = [],
    blocked = null,
    carfree = false,
    terrain = null,
    flat = false,
    maxGrade = null,
    nature = true,
    side = 'left',
  }) {
    this.lam = lam
    this.surface = surface
    this.night = night
    this.sport = sport
    this.carfree = carfree
    this.nature = nature
    // Le côté où l'on court — voir `keepSide` (`loops.js`). Il ne pèse pas sur
    // les poids : il ne retouche qu'après coup le tour des ronds-points.
    this.side = side
    this.factors = (sport === 'bike' ? SURFACE_FACTOR_BIKE : SURFACE_FACTOR)[surface]
    this.avoid = avoid.filter((key) => key in AVOIDS).map((key) => AVOIDS[key])
    this.lights = avoid.includes(LIGHTS_KEY)
    this.blocked = blocked
    // Le relief de la zone, quand il est connu. Il ne pèse que si l'on demande
    // du plat (`flat`) ou qu'une pente maximale est fixée (`maxGrade`, en
    // fraction : 0,06 pour 6 %).
    this.terrain = terrain
    this.flat = flat
    this.maxGrade = maxGrade
    this.climbWeight = CLIMB_WEIGHT
  }

  /**
   * Le même profil, réglé autrement pour un tirage de plus (`holdWishes`) :
   * `climb` multiplie ce que coûte la pente en « Plat » ; `lean` positif rend le
   * bitume plus cher, négatif les chemins. Propre à l'app.
   */
  tuned({ climb = 1, lean = 0 }) {
    const copy = Object.assign(Object.create(Object.getPrototypeOf(this)), this)
    copy.climbWeight = CLIMB_WEIGHT * climb
    const k = 1.6 ** Math.abs(lean)
    copy.factors = new Map(
      [...this.factors].map(([name, f]) => [name, (name === 'gravel' || name === 'trail') === lean < 0 && lean !== 0 ? f * k : f]),
    )
    return copy
  }

  weight(graph, e) {
    const s = graph.edgeSafety[e]
    let w = graph.edgeLen[e] * (1 + this.lam * s.risk)
    const surface = this.factors.has(s.surface) ? this.factors.get(s.surface) : 1
    w *= surface
    if (this.sport === 'bike') {
      // Seule une voie ouverte aux vélos y échappe — voir `FOOT_ONLY_FACTOR` en Python.
      if (FOOT_ONLY_HIGHWAY.has(s.highway) && s.reason !== CYCLE_FACILITY) w *= FOOT_ONLY_FACTOR
    } else if (s.highway === 'steps') {
      w *= STEPS_FACTOR
    }
    if (this.night) w *= nightFactor(s)
    if (s.unsure) w *= UNSURE_FACTOR
    if (this.terrain !== null && (this.flat || this.maxGrade !== null)) {
      const rise = this.terrain.climb(graph.coordsFrom(e, graph.edgeA[e]))
      if (this.flat) w *= 1 + (this.climbWeight * rise) / Math.max(graph.edgeLen[e], 1)
      if (this.maxGrade !== null && rise > this.maxGrade * graph.edgeLen[e]) w *= STEEP_FACTOR
    }
    if (this.nature && s.risk < EXPOSED_RISK) {
      w *= 1 - GREEN_BONUS * graph.edgeGreen[e] - (graph.edgeMarked[e] ? MARKED_BONUS : 0)
    }
    if (this.carfree && s.carFree && surface <= CAR_FREE_SURFACE_MAX) w *= CAR_FREE_FACTOR
    for (const test of this.avoid) if (test(s)) w *= AVOID_FACTOR
    if (this.lights) {
      for (const node of [graph.edgeA[e], graph.edgeB[e]]) {
        if (isSignalled(graph, node) && (this.sport === 'bike' || crossesAt(graph, node, e))) w += LIGHT_COST_M / 2
      }
    }
    if (this.blocked?.has(e)) w *= BLOCKED_FACTOR
    // Un portail fermé connu d'OpenStreetMap pèse comme un signalement : c'est
    // un mur, sauf s'il n'y a vraiment pas d'autre chemin.
    if (graph.gatedEdges?.has(e)) w *= BLOCKED_FACTOR
    return w
  }

  /** Poids de toutes les arêtes, une fois pour toutes. */
  precompute(graph) {
    const out = new Float64Array(graph.edgeCount)
    for (let e = 0; e < out.length; e += 1) out[e] = this.weight(graph, e)
    return out
  }

  get minFactor() {
    let factor = pyMin(this.factors.values())
    if (this.night) factor *= NIGHT_MIN_FACTOR
    if (this.nature) factor *= 1 - GREEN_BONUS - MARKED_BONUS
    // L'heuristique d'A* reste admissible : une voie sans voitures descend sous
    // le facteur de surface.
    if (this.carfree) factor *= CAR_FREE_FACTOR
    return factor
  }
}

export function buildProfile(
  surface,
  safety,
  night,
  sport = 'run',
  {
    avoid = [],
    blocked = null,
    carfree = false,
    terrain = null,
    flat = false,
    maxGrade = null,
    nature = true,
    side = 'left',
  } = {},
) {
  return new Profile({ lam: LAMBDA[safety], surface, night, sport, avoid, blocked, carfree, terrain, flat, maxGrade, nature, side })
}
