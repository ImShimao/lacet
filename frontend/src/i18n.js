/**
 * La langue de l'app : français, anglais, allemand, espagnol, italien,
 * portugais ou néerlandais — celles du pays de départ et de ses voisins.
 *
 * **Le français est la référence et sert de clé** : `t('Mes parcours')` rend
 * « Mes parcours » en français et « My routes » en anglais. Le texte reste lisible
 * dans le code, une clé qui manque en anglais retombe d'elle-même sur le
 * français, et rien ne s'écrit deux fois. Chaque autre langue est un dictionnaire
 * (`locales/en.js`, `de.js`…) ; `fr` est l'identité. Une variable s'écrit `{nom}` :
 * `t('{n} tours', { n: 3 })`.
 *
 * Par défaut (« Auto »), la première langue d'iOS que l'app parle — sinon
 * l'anglais —, comme le thème suit le sombre ou le clair de l'iPhone. Le
 * choix d'une langue précise est gardé dans le magasin de l'app, avec les autres
 * préférences, et change à chaud : `useLang()` fait re-rendre un composant,
 * `onLang()` prévient le reste (la voix, la carte).
 */

import { useSyncExternalStore } from 'react'
import { load, save } from './storage'
import { wording } from './android'
import en from './locales/en'
import de from './locales/de'
import es from './locales/es'
import it from './locales/it'
import pt from './locales/pt'
import nl from './locales/nl'

export const LANGUAGES = [
  { key: 'fr', label: 'Français' },
  { key: 'en', label: 'English' },
  { key: 'de', label: 'Deutsch' },
  { key: 'es', label: 'Español' },
  { key: 'it', label: 'Italiano' },
  { key: 'pt', label: 'Português' },
  { key: 'nl', label: 'Nederlands' },
]

/** Ce que propose le réglage : « Auto » suit l'iPhone, comme pour le thème. */
export const LANGUAGE_CHOICES = [{ key: 'auto', label: 'Auto', title: "Comme l'iPhone" }, ...LANGUAGES]

export const DICTIONARIES = { fr: {}, en, de, es, it, pt, nl }

const known = (key) => (LANGUAGES.some((l) => l.key === key) ? key : null)

/** La première langue d'iOS que l'app parle (« de-AT » → `de`), sinon l'anglais. */
export const systemLang = () => {
  if (typeof navigator === 'undefined') return 'fr'
  const wanted = (navigator.languages?.length ? navigator.languages : [navigator.language]).filter(Boolean)
  if (!wanted.length) return 'fr'
  for (const raw of wanted) {
    const found = known(String(raw).toLowerCase().slice(0, 2))
    if (found) return found
  }
  return 'en'
}

let current = null
const listeners = new Set()

const resolve = () => known(load().language) ?? systemLang()

function apply(lang) {
  current = lang
  if (typeof document !== 'undefined') document.documentElement.lang = lang
  for (const listener of listeners) listener(lang)
}

/** La langue du moment. */
export function lang() {
  if (!current) current = resolve()
  return current
}

/** Relit le choix gardé : au lancement, et quand le magasin change sous l'app. */
export function startLang() {
  apply(resolve())
}

/** Le choix du réglage : `auto` tant qu'aucune langue n'est imposée. */
export const languageChoice = () => known(load().language) ?? 'auto'

/** Change la langue et la garde ; `auto` rend la main à l'iPhone. */
export function setLang(key) {
  if (key === 'auto') {
    save({ language: null })
    apply(systemLang())
    return
  }
  if (!known(key)) return
  save({ language: key })
  apply(key)
}

// iOS relance d'ordinaire l'app quand on change sa langue ; si la page
// survit, « Auto » suit quand même.
if (typeof window !== 'undefined') {
  window.addEventListener('languagechange', () => {
    if (!known(load().language)) apply(systemLang())
  })
}

/** Être prévenu d'un changement. Rend de quoi se désabonner. */
export function onLang(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** La langue du moment, dans un composant : il se redessine au changement. */
export const useLang = () => useSyncExternalStore(onLang, lang)

/** La locale des dates et des nombres (`toLocaleDateString`). */
const LOCALES = { fr: 'fr-FR', en: 'en-GB', de: 'de-DE', es: 'es-ES', it: 'it-IT', pt: 'pt-PT', nl: 'nl-NL' }
export const locale = () => LOCALES[lang()]

/**
 * Traduit une clé (le texte français). Une variable absente de `vars` reste
 * telle quelle, avec ses accolades : on la voit, donc on la corrige.
 */
export function t(key, vars) {
  const said = wording(key)
  const text = DICTIONARIES[lang()][said] || said
  return vars ? text.replace(/\{(\w+)\}/g, (all, name) => (name in vars ? (vars[name] === false || vars[name] == null ? '' : vars[name]) : all)) : text
}

/** Le pluriel : `tn('{n} tour', '{n} tours', 2)`. Le français compte 0 et 1 au singulier ; les autres langues, 1 seulement. */
export const tn = (one, many, n, vars = {}) => t(n === 1 || (lang() === 'fr' && n === 0) ? one : many, { ...vars, n })

/** Traduit si c'est un texte (une étiquette peut aussi être un morceau de JSX). */
export const tx = (value) => (typeof value === 'string' ? t(value) : value)

/** Le séparateur décimal : « . » en anglais, « , » dans les autres langues. */
export const dec = () => (lang() === 'en' ? '.' : ',')
