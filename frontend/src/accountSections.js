/**
 * Les pages de « Mon compte », à part : l'en-tête de l'app s'en sert avant que
 * l'écran lui-même soit chargé (`App.jsx`, import à la demande).
 */
import { t } from './i18n'
import { isNative } from './platform'

// Deux sections : « Tes sorties », une page par sujet, et « L'app ». Les cinq
// intitulés d'avant hachaient la liste, et réunir les sujets dans trois pages les
// rendait trop longues (essayé le 14 décembre 2026). Seules la sauvegarde et le
// stockage, qui parlent des mêmes données, partagent la leur.
export const SECTIONS = [
  { key: 'profile', group: null, icon: 'user', title: 'Profil' },
  { key: 'plus', group: null, icon: 'heart', title: 'Lacet+' },
  { key: 'search', group: 'Tes sorties', icon: 'routes', title: 'Itinéraire' },
  { key: 'home', group: 'Tes sorties', icon: 'sliders', title: 'Accueil et filtres' },
  { key: 'voice', group: 'Tes sorties', icon: 'volume', title: 'Voix', native: true },
  { key: 'run', group: 'Tes sorties', icon: 'navigation', title: 'Pendant la sortie', native: true },
  { key: 'safety', group: 'Tes sorties', icon: 'sos', title: 'Contact d\'urgence', native: true },
  { key: 'zones', group: 'Tes sorties', icon: 'zone', title: 'Zones et signalements' },
  { key: 'appearance', group: 'L\'app', icon: 'appearance', title: 'Apparence' },
  { key: 'storage', group: 'L\'app', icon: 'layers', title: 'Données' },
  { key: 'about', group: 'L\'app', icon: 'info', title: 'À propos' },
  // Sans groupe : elles s'ouvrent depuis « À propos », et y ramènent (`parent`).
  { key: 'legal', group: null, parent: 'about', icon: 'file', title: 'Mentions légales' },
  { key: 'terms', group: null, parent: 'about', icon: 'list', title: 'Conditions d\'utilisation' },
  { key: 'privacy', group: null, parent: 'about', icon: 'lock', title: 'Confidentialité' },
  { key: 'sources', group: null, parent: 'about', icon: 'layers', title: 'Sources' },
]

// Les intitulés du sommaire, dans l'ordre.
export const GROUPS = ['Tes sorties', 'L\'app']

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
