/**
 * Les pages de « Mon compte », à part : l'en-tête de l'app s'en sert avant que
 * l'écran lui-même soit chargé (`App.jsx`, import à la demande).
 */
import { t } from './i18n'
import { isNative } from './platform'

// Deux onglets, « Tes sorties » et « L'app », et un seul sujet par page : réunis,
// les réglages faisaient des pages de deux écrans, où l'on ne trouvait rien
// (essayé le 14 décembre 2026). Les lignes se suivent par petits blocs sans
// titre (`block`), comme les Réglages d'iOS : les rues, l'accueil, la course, les
// secours ; puis l'allure de l'app, ce qu'elle garde, ce qu'elle est.
export const SECTIONS = [
  { key: 'profile', group: null, icon: 'user', title: 'Profil',
    intro: 'Ton poids sert à estimer les calories, ton objectif se suit dans « Mes parcours ».' },
  { key: 'plus', group: null, icon: 'heart', title: 'Lacet+' },
  { key: 'search', group: 'Tes sorties', block: 1, icon: 'routes', title: 'Itinéraire',
    intro: 'Comment Lacet trace tes boucles : leur sécurité, leur direction et leur forme.' },
  { key: 'avoid', group: 'Tes sorties', block: 1, icon: 'ban', title: 'À éviter',
    intro: 'Lacet contourne ce que tu coches, dès qu\'un autre chemin existe.' },
  { key: 'zones', group: 'Tes sorties', block: 1, icon: 'zone', title: 'Zones à éviter',
    intro: 'Les endroits où tu ne veux pas passer : les boucles en font le tour.' },
  { key: 'loops', group: 'Tes sorties', block: 2, icon: 'search', title: 'Recherche',
    intro: 'Ce que Lacet cherche quand tu ouvres l\'app, et combien de boucles il te propose.' },
  { key: 'home', group: 'Tes sorties', block: 2, icon: 'ruler', title: 'Raccourcis de l\'accueil',
    intro: 'Les distances et les durées à choisir d\'un toucher sur l\'accueil.' },
  { key: 'filters', group: 'Tes sorties', block: 2, icon: 'sliders', title: 'Filtres affichés',
    intro: 'Cache ce qui ne te sert pas : l\'accueil et les filtres se simplifient.' },
  { key: 'voice', group: 'Tes sorties', block: 3, icon: 'volume', title: 'Voix',
    intro: 'La voix qui te guide : son volume, sa vitesse, et quand elle prévient.', native: true },
  { key: 'announce', group: 'Tes sorties', block: 3, icon: 'flag', title: 'Annonces',
    intro: 'Ce que la voix te dit en chemin, en plus des virages.', native: true },
  { key: 'screen', group: 'Tes sorties', block: 3, icon: 'gauge', title: 'Écran de course',
    intro: 'Les chiffres montrés pendant la sortie, et l\'écran qui reste allumé ou non.', native: true },
  { key: 'run', group: 'Tes sorties', block: 3, icon: 'navigation', title: 'Pendant la sortie',
    intro: 'Ce que Lacet fait tout seul pendant ta sortie.', native: true },
  { key: 'safety', group: 'Tes sorties', block: 4, icon: 'sos', title: 'Contact d\'urgence',
    intro: 'La personne à prévenir en cas de souci, ou quand tu pars et quand tu rentres.', native: true },
  { key: 'reports', group: 'Tes sorties', block: 4, icon: 'warning', title: 'Signalements',
    intro: 'Les passages que tu as signalés en sortie : les boucles les évitent.', native: true },
  { key: 'appearance', group: 'L\'app', block: 1, icon: 'appearance', title: 'Apparence',
    intro: 'La langue, les couleurs, la taille du texte et les unités de toute l\'app.' },
  { key: 'offline', group: 'L\'app', block: 2, icon: 'download', title: 'Cartes hors ligne',
    intro: 'Des cartes gardées sur le téléphone, pour sortir sans réseau.' },
  { key: 'storage', group: 'L\'app', block: 2, icon: 'layers', title: 'Stockage',
    intro: 'La place que prennent tes sorties et les rues sur ce téléphone.' },
  { key: 'backup', group: 'L\'app', block: 2, icon: 'archive', title: 'Sauvegarde',
    intro: 'Une copie de tes sorties et de tes réglages, à reprendre sur un autre téléphone.' },
  { key: 'about', group: 'L\'app', block: 3, icon: 'info', title: 'À propos' },
  // Sans groupe : elles s'ouvrent depuis « À propos », et y ramènent (`parent`).
  { key: 'legal', group: null, parent: 'about', icon: 'file', title: 'Mentions légales' },
  { key: 'terms', group: null, parent: 'about', icon: 'list', title: 'Conditions d\'utilisation' },
  { key: 'privacy', group: null, parent: 'about', icon: 'lock', title: 'Confidentialité' },
  { key: 'sources', group: null, parent: 'about', icon: 'layers', title: 'Sources' },
]

// Les onglets du sommaire, dans l'ordre.
export const GROUPS = ['Tes sorties', 'L\'app']

/**
 * Les pages que l'on peut ouvrir ici. Hors de l'app, pas de sortie guidée :
 * ce qui se règle pour elle, le contact d'urgence et les signalements (posés en
 * courant) n'y serviraient à rien.
 */
export const availableSections = () => SECTIONS.filter((s) => !s.native || isNative())

/** Où ramène le retour d'une page : celle qui l'a ouverte, ou le sommaire (`null`). */
export const parentOf = (key) => SECTIONS.find((s) => s.key === key)?.parent ?? null

/** Le titre d'une page, pour l'en-tête de l'app. */
export const sectionTitle = (key) => t(SECTIONS.find((s) => s.key === key)?.title ?? 'Mon compte')
