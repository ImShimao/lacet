/**
 * Les consignes du moteur (`engine/navigation.js`, `restart.js`, `detour.js`) sont
 * écrites en français et gardées ainsi dans les parcours : on ne les réécrit pas,
 * on les traduit **à l'affichage et à la voix**. Elles viennent d'une grammaire
 * fermée — une dizaine de phrases et le nom de la rue —, que ce tableau couvre ;
 * les noms de rues restent tels quels, comme sur la carte.
 *
 * Chaque règle reconnaît une phrase française et la rend par `t()` : le modèle
 * de la phrase (« Tourne à {side} ») est une clé des dictionnaires, si bien que
 * chaque langue place les mots où sa grammaire les veut. Les mots captés
 * (gauche, droite, un point cardinal, un rang) sont traduits à leur tour.
 *
 * Une phrase que le tableau ne connaît pas reste en français : mieux vaut une
 * consigne dans l'autre langue que pas de consigne.
 */

import { lang, t } from './i18n'
import { on } from './engine/navigation'

/** Un mot capté : un nombre reste tel quel, un rang au-delà de « sixième » se dit « {n}e », le reste est une clé. */
const word = (w) => {
  const rank = /^(\d+)[eᵉ]$/.exec(w)
  if (rank) return t('{n}e', { n: rank[1] })
  return /^\d+$/.test(w) ? w : t(w)
}

const CARDINALS = ['le nord-est', 'le nord-ouest', 'le sud-est', 'le sud-ouest', 'le nord', 'le sud', "l'est", "l'ouest"]

// [ce que le moteur écrit, le modèle de la phrase]. Dans un modèle, `{1}`, `{2}`…
// sont les groupes captés, traduits par `word`. L'ordre compte : le plus précis d'abord.
const RULES = [
  [/Tourne franchement à (gauche|droite)/g, 'Tourne franchement à {1}'],
  [/Tourne à (gauche|droite)/g, 'Tourne à {1}'],
  [/Serre à (gauche|droite)/g, 'Serre à {1}'],
  [/Fais demi-tour/g, 'Fais demi-tour'],
  [/Continue tout droit/g, 'Continue tout droit'],
  [/Tu retrouves le parcours\./g, 'Tu retrouves le parcours.'],
  [/ : tu retrouves le parcours/g, ' : tu retrouves le parcours'],
  [/ pour rejoindre le parcours/g, ' pour rejoindre le parcours'],
  [/ pour rentrer\./g, ' pour rentrer.'],
  [/Tu es arrivé à destination\./g, 'Tu es arrivé à destination.'],
  [/Te voilà rentré au départ\./g, 'Te voilà rentré au départ.'],
  [/Tu es revenu au point de départ\. Boucle terminée\./g, 'Tu es revenu au point de départ. Boucle terminée.'],
  [/Dernier tour bouclé\. Les (\d+) tours sont terminés\./g, 'Dernier tour bouclé. Les {1} tours sont terminés.'],
  [/Fin du (\S+) tour\./g, 'Fin du {1} tour.'],
  [/Dernier tour\./g, 'Dernier tour.'],
  [/Encore (\d+) tours\./g, 'Encore {1} tours.'],
  [/Repars vers /g, 'Repars vers '],
  [/Départ — en sortant, pars (à gauche|à droite|tout droit)/g, 'Départ — en sortant, pars {1}'],
  [/Départ — pars vers /g, 'Départ — pars vers '],
  [/Au rond-point, prends la (\S+) sortie/g, 'Au rond-point, prends la {1} sortie'],
  [/Au rond-point, /g, 'Au rond-point, '],
  [/continue en face/g, 'continue en face'],
  [/fais demi-tour/g, 'fais demi-tour'],
  [/prends légèrement à (gauche|droite)/g, 'prends légèrement à {1}'],
  [/prends franchement à (gauche|droite)/g, 'prends franchement à {1}'],
  [/prends à (gauche|droite)/g, 'prends à {1}'],
  [/prends tout droit/g, 'prends tout droit'],
  [/ en restant à (gauche|droite)/g, ' en restant à {1}'],
  [/ en faisant le tour par la (gauche|droite)/g, ' en faisant le tour par la {1}'],
  [/ puis tout de suite /g, ' puis tout de suite '],
  ...CARDINALS.map((c) => [new RegExp(c, 'g'), c]),
  [/légèrement à (gauche|droite)/g, 'légèrement à {1}'],
  [/franchement à (gauche|droite)/g, 'franchement à {1}'],
  [/ à (gauche|droite)/g, ' à {1}'],
  [/ demi-tour/g, ' demi-tour'],
  [/ tout droit/g, ' tout droit'],
  // Le nom de la rue : « dans la rue X », « sur la route X », « sur X ».
  [/ (?:dans|sur) (?:la |le |l'|les )?/g, ' sur '],
]

/** La phrase d'une consigne dans la langue du moment. */
export function stepText(text) {
  if (lang() === 'fr' || !text) return text
  let out = text
  for (const [from, model] of RULES) {
    out = out.replace(from, (...m) => {
      const groups = m.slice(1, m.findIndex((g) => typeof g === 'number'))
      return t(model, Object.fromEntries(groups.map((g, i) => [i + 1, word(g)])))
    })
  }
  return out
}

// Les voies sans nom, en mots de tous les jours — voir `engine/landmarks.js`.
const WAYS = {
  track: ' sur le chemin',
  path: ' sur le sentier',
  cycleway: ' sur la piste cyclable',
  footway: ' dans l’allée piétonne',
  pedestrian: ' dans la rue piétonne',
  service: ' sur la petite route',
  steps: ' par les escaliers',
}

/** « le long de la rue Pfleck », « le long du quai Neuf ». */
const alongRoad = (road) => (lang() === 'fr' ? ` le long de ${on(road).replace(/^ (?:dans|sur) /, '')}`.replace(' de le ', ' du ').replace(/^( le long) de (?=[AEIOUÉÈÊ])/, "$1 d'") : t(' le long de {road}', { road }))

/** Où mène une consigne : sa rue, sinon son repère ; vide quand on n'en sait rien. */
export function whereTo({ road, mark }) {
  if (road || !mark) return onRoad(road)
  if (mark.street) return mark.along ? alongRoad(mark.street) : onRoad(mark.street)
  return mark.way ? t(WAYS[mark.way]) : ''
}

/** La phrase d'une consigne, repère compris : « Au feu, tourne à gauche sur le sentier ». */
export function stepWords(step) {
  const text = stepText(step?.text)
  if (!step?.mark) return text
  const full = step.road ? text : `${text}${whereTo(step)}`
  return step.mark.light ? t('Au feu, {step}', { step: full.charAt(0).toLowerCase() + full.slice(1) }) : full
}

// Une consigne simple se dit par sa flèche et le nom de la rue. Un rond-point,
// deux virages de suite : la phrase entière, la rue seule y perdrait la sortie à
// prendre. Le but d'un recalcul, « pour rejoindre le parcours », la voix le dit.
const GOAL = / pour (rejoindre le parcours|rentrer)\.?$/
const SIMPLE = /^(Tourne|Serre|Continue)\b(?!.*( puis | pour | : ))/

/** Ce qu'on écrit à côté de la flèche et de sa distance : la rue, le plus souvent. */
export function turnPlace(step) {
  const { turn, text, road, mark } = step
  if (turn === 'finish') return t('Arrivée')
  const street = road || mark?.street
  // La phrase entière, sinon ; sans « Au feu » : son dessin le dit déjà.
  if (!SIMPLE.test(street ? text.replace(GOAL, '') : text)) return stepWords({ ...step, mark: { ...mark, light: false } })
  return street || whereTo(step).trim() || stepWords({ ...step, mark: null })
}

/** « sur rue Pasteur » : la rue, après un virage, dans la langue du moment. */
export const onRoad = (road) => (lang() === 'fr' ? on(road) : road ? t(' sur {road}', { road }) : '')

const COMPASS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest']

/** « Boucle nord · Rue La Fayette » → « North loop · Rue La Fayette » : le nom que le moteur donne à une proposition. */
export function routeName(name) {
  if (lang() === 'fr' || typeof name !== 'string') return name
  if (name === 'Chemin sans nom') return t('Chemin sans nom')
  return name.replace(/^Boucle ([a-zé-]+)/i, (m, dir) => {
    if (!COMPASS.includes(dir.toLowerCase())) return m
    const named = t('Boucle {dir}', { dir: t(dir.toLowerCase()) })
    return named.charAt(0).toUpperCase() + named.slice(1)
  })
}

/** « sud-ouest » → « southwest » : un point cardinal dit par le moteur, dans la langue du moment. */
export const compass = (dir) => (lang() === 'fr' || !COMPASS.includes(String(dir).toLowerCase()) ? dir : t(String(dir).toLowerCase()))

// [ce que le moteur de sécurité écrit, le modèle qui le dit]. Les groupes captés
// sont les variables `{1}`, `{2}`… du modèle, qui est le texte français lui-même.
const ENGINE = [
  [/^Presque intégralement sur trottoir ou voie propre\.$/, 'Presque intégralement sur trottoir ou voie propre.'],
  [/^(\d+) % sur trottoir ou voie propre\.$/, '{1} % sur trottoir ou voie propre.'],
  [/^(\d+) m au contact du trafic, dont (\d+) m d'un seul tenant\.$/, "{1} m au contact du trafic, dont {2} m d'un seul tenant."],
  [/^(\d+) m sur une route à 70 km\/h sans trottoir connu\.$/, '{1} m sur une route à 70 km/h sans trottoir connu.'],
  [/^(\d+) m au bord de routes passantes, trottoir non confirmé, dont (\d+) m d'affilée\.$/, "{1} m au bord de routes passantes, trottoir non confirmé, dont {2} m d'affilée."],
  [/^Aucune portion au contact direct du trafic\.$/, 'Aucune portion au contact direct du trafic.'],
  [/^(\d+) traversée\(s\) sans passage protégé — l'app te préviendra 120 m avant\.$/, "{1} traversée(s) sans passage protégé — l'app te préviendra 120 m avant."],
  [/^(\d+) traversée\(s\) protégée\(s\)\.$/, '{1} traversée(s) protégée(s).'],
  [/^Attention : sur (\d+) % du tracé, la présence d'un trottoir est estimée et non confirmée par OpenStreetMap\.$/, "Attention : sur {1} % du tracé, la présence d'un trottoir est estimée et non confirmée par OpenStreetMap."],
  [/^(\d+) % du parcours exposé au trafic \(maximum (\d+) %\)$/, '{1} % du parcours exposé au trafic (maximum {2} %)'],
  [/^(\d+) m d'affilée sans trottoir \(maximum (\d+) m\)$/, "{1} m d'affilée sans trottoir (maximum {2} m)"],
  [/^(\d+) traversées non protégées \(maximum (.+)\)$/, '{1} traversées non protégées (maximum {2})'],
  [/^(\d+) m de tunnel sans trottoir$/, '{1} m de tunnel sans trottoir'],
  [/^la boucle ne se referme pas \((\d+) m d'écart\)$/, "la boucle ne se referme pas ({1} m d'écart)"],
  [/^(\d+) % du tracé parcouru deux fois$/, '{1} % du tracé parcouru deux fois'],
]

/** Une note ou un motif de rejet du moteur de sécurité (`engine/safety.js`), dans la langue du moment. */
export function engineText(text) {
  if (lang() === 'fr' || typeof text !== 'string') return text
  for (const [from, model] of ENGINE) {
    const m = from.exec(text)
    if (m) return t(model, Object.fromEntries(m.slice(1).map((g, i) => [i + 1, g])))
  }
  return text
}
