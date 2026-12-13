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
  { key: 'profile', group: null, icon: 'user', title: 'Profil' },
  { key: 'plus', group: null, icon: 'heart', title: 'Lacet+' },
  { key: 'search', group: 'Tes sorties', block: 1, icon: 'routes', title: 'Itinéraire' },
  { key: 'avoid', group: 'Tes sorties', block: 1, icon: 'ban', title: 'À éviter' },
  { key: 'zones', group: 'Tes sorties', block: 1, icon: 'zone', title: 'Zones à éviter' },
  { key: 'loops', group: 'Tes sorties', block: 2, icon: 'search', title: 'Recherche' },
  { key: 'home', group: 'Tes sorties', block: 2, icon: 'ruler', title: 'Raccourcis de l\'accueil' },
  { key: 'filters', group: 'Tes sorties', block: 2, icon: 'sliders', title: 'Filtres affichés' },
  { key: 'voice', group: 'Tes sorties', block: 3, icon: 'volume', title: 'Voix', native: true },
  { key: 'announce', group: 'Tes sorties', block: 3, icon: 'flag', title: 'Annonces', native: true },
  { key: 'screen', group: 'Tes sorties', block: 3, icon: 'gauge', title: 'Écran de course', native: true },
  { key: 'run', group: 'Tes sorties', block: 3, icon: 'navigation', title: 'Pendant la sortie', native: true },
  { key: 'safety', group: 'Tes sorties', block: 4, icon: 'sos', title: 'Contact d\'urgence', native: true },
  { key: 'reports', group: 'Tes sorties', block: 4, icon: 'warning', title: 'Signalements', native: true },
  { key: 'appearance', group: 'L\'app', block: 1, icon: 'appearance', title: 'Apparence' },
  { key: 'offline', group: 'L\'app', block: 2, icon: 'download', title: 'Cartes hors ligne' },
  { key: 'storage', group: 'L\'app', block: 2, icon: 'layers', title: 'Stockage' },
  { key: 'backup', group: 'L\'app', block: 2, icon: 'archive', title: 'Sauvegarde' },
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
