/**
 * Les pages de « Mon compte », à part : l'en-tête de l'app s'en sert avant que
 * l'écran lui-même soit chargé (`App.jsx`, import à la demande).
 */
import { t } from './i18n'
import { isNative } from './platform'

// Huit pages de réglages plutôt que quatre fourre-tout : « Guidage et voix »
// mêlait voix et comportement en course, « Parcours »
// cachait les raccourcis de l'accueil sous trois cartes d'itinéraire. Le
// groupe donne l'intitulé sous lequel la ligne se range dans le sommaire.
export const SECTIONS = [
  { key: 'profile', group: null, icon: 'user', title: 'Profil' },
  { key: 'plus', group: null, icon: 'heart', title: 'Lacet+' },
  { key: 'search', group: 'Recherche', icon: 'routes', title: 'Itinéraire' },
  { key: 'home', group: 'Recherche', icon: 'sliders', title: 'Accueil et filtres' },
  { key: 'voice', group: 'Course', icon: 'volume', title: 'Voix', native: true },
  { key: 'run', group: 'Course', icon: 'navigation', title: 'Pendant la sortie', native: true },
  { key: 'safety', group: 'Sécurité', icon: 'sos', title: 'Contact d\'urgence', native: true },
  { key: 'zones', group: 'Sécurité', icon: 'zone', title: 'Zones et signalements' },
  { key: 'appearance', group: 'L\'app', icon: 'appearance', title: 'Apparence' },
  { key: 'storage', group: 'L\'app', icon: 'layers', title: 'Stockage' },
  { key: 'backup', group: 'L\'app', icon: 'archive', title: 'Sauvegarde' },
  { key: 'about', group: 'Infos', icon: 'info', title: 'À propos' },
  // Sans groupe : elles s'ouvrent depuis « À propos », et y ramènent (`parent`).
  { key: 'legal', group: null, parent: 'about', icon: 'file', title: 'Mentions légales' },
  { key: 'terms', group: null, parent: 'about', icon: 'list', title: 'Conditions d\'utilisation' },
  { key: 'privacy', group: null, parent: 'about', icon: 'lock', title: 'Confidentialité' },
  { key: 'sources', group: null, parent: 'about', icon: 'layers', title: 'Sources' },
]

// Les intitulés du sommaire, dans l'ordre. Cinq blocs plutôt que six : une
// carte d'une seule ligne sous son propre titre (« Affichage ») hachait la page.
export const GROUPS = ['Recherche', 'Course', 'Sécurité', 'L\'app', 'Infos']

/**
 * Les pages que l'on peut ouvrir ici. Hors de l'app, pas de sortie guidée :
 * la voix, le comportement en course et le contact d'urgence
 * (prévenu pendant la sortie) n'y régleraient rien.
 */
export const availableSections = () => SECTIONS.filter((s) => !s.native || isNative())

/** Où ramène le retour d'une page : celle qui l'a ouverte, ou le sommaire (`null`). */
export const parentOf = (key) => SECTIONS.find((s) => s.key === key)?.parent ?? null

/** Le titre d'une page, pour l'en-tête de l'app. */
export const sectionTitle = (key) => t(SECTIONS.find((s) => s.key === key)?.title ?? 'Mon compte')
