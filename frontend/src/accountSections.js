/**
 * Les pages de « Mon compte », à part : l'en-tête de l'app s'en sert avant que
 * l'écran lui-même soit chargé (`App.jsx`, import à la demande).
 */
import { t } from './i18n'
import { isNative } from './platform'

// Onze pages, plus le profil et Lacet+ : il y en avait dix-sept, sous deux
// onglets, et la voix, l'accueil ou le stockage en occupaient deux chacun.
// `native` : ce qui ne se règle que pour la sortie guidée, donc dans l'app.
export const SECTIONS = [
  { key: 'profile', title: 'Profil' },
  { key: 'plus', title: 'Lacet+' },
  { key: 'voice', title: 'Voix', native: true },
  { key: 'screen', title: 'Écran de course', native: true },
  { key: 'run', title: 'Automatique', native: true },
  { key: 'safety', title: 'Contact d\'urgence', native: true },
  { key: 'search', title: 'Recherche' },
  { key: 'home', title: 'Accueil' },
  { key: 'appearance', title: 'Apparence' },
  { key: 'language', title: 'Langue et unités' },
  { key: 'offline', title: 'Cartes hors ligne' },
  { key: 'data', title: 'Mes données' },
  { key: 'about', title: 'À propos' },
  // Elles s'ouvrent depuis une autre page, et y ramènent (`parent`).
  { key: 'reports', parent: 'data', title: 'Passages signalés', native: true },
  { key: 'zones', parent: 'data', title: 'Zones à éviter' },
  { key: 'privacy', parent: 'about', title: 'Confidentialité' },
  { key: 'terms', parent: 'about', title: 'Conditions d\'utilisation' },
  { key: 'sources', parent: 'about', title: 'Sources des cartes' },
  { key: 'grades', parent: 'about', title: 'La note A, B ou C' },
  { key: 'legal', parent: 'about', title: 'Mentions légales' },
]

/** La page peut-elle s'ouvrir ici ? Hors de l'app, pas de sortie guidée à régler. */
export const isAvailable = (key) => SECTIONS.some((s) => s.key === key && (!s.native || isNative()))

/** Où ramène le retour d'une page : celle qui l'a ouverte, ou le sommaire (`null`). */
export const parentOf = (key) => SECTIONS.find((s) => s.key === key)?.parent ?? null

/** Le titre d'une page, pour l'en-tête de l'app. */
export const sectionTitle = (key) => t(SECTIONS.find((s) => s.key === key)?.title ?? 'Mon compte')
