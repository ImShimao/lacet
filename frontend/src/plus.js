// Lacet+ : l'abonnement, en un seul endroit.
//
// Chaque écran qui offre une fonction Lacet+ demande `requirePlus(feature)` :
// oui, il continue ; non, la page d'offre s'ouvre à sa place. Rien d'autre ne
// connaît RevenueCat ni le canal d'installation.
//
// **Qui a Lacet+ :**
// - la bêta de TestFlight, gratuitement et en entier — la promesse faite aux
//   testeurs ;
// - une app installée hors App Store (SideStore, Xcode) : celle du développeur ;
// - l'aperçu de développement et les tests ;
// - dans l'app de l'App Store, qui s'est abonné.
// Ceux qui l'ont sans payer le voient « Activé », sans offre mise en avant.
//
// **La bêta garde quand même l'offre, en simple ligne.** Le relecteur d'Apple reçoit un reçu
// « bac à sable », comme un testeur : l'app se croit en bêta chez lui. Sans
// offre à ouvrir, il chercherait l'abonnement en vain et refuserait l'app
// (règle 2.1). Un achat y est un essai, jamais débité.
//
// **Ce qui reste gratuit, toujours :** tout ce qui protège — la note A, B, C,
// le SOS, la nuit qui tombe, le guidage vocal. Voir `docs/publication.md`.
//
// L'abonnement est gardé sur le téléphone : en pleine sortie sans réseau, il
// reste valable, et se revérifie au lancement suivant.

import { useSyncExternalStore } from 'react'
import { isNative } from './platform'
import { load, save } from './storage'

// L'identifiant du droit d'accès dans RevenueCat (« Lacet Pro » à l'écran).
export const ENTITLEMENT = 'lacet'
// Les boucles par recherche sans abonnement ; Lacet+ va jusqu'à vingt.
export const FREE_LOOPS = 3
// Seule une clé App Store (`appl_…`) est retenue : avec une clé du « Test
// Store » (`test_…`), RevenueCat fait planter exprès toute version compilée
// pour la publication, TestFlight compris.
const API_KEY = keyFor(import.meta.env?.VITE_REVENUECAT_KEY)

/** La clé RevenueCat utilisable par l'app, ou rien. */
export function keyFor(key) {
  return typeof key === 'string' && key.startsWith('appl_') ? key : ''
}

// `channel` : null tant que l'iPhone n'a pas répondu, puis `store`, `beta`,
// `other` — l'aperçu de développement compris.
let state = { channel: null, subscribed: Boolean(load().plus), paywall: null }
const listeners = new Set()

function set(patch) {
  state = { ...state, ...patch }
  listeners.forEach((listener) => listener())
}

/** Là où l'App Store répond aux achats : l'app publiée, et la bêta (achats d'essai). */
export const canBuy = (channel) => channel === 'store' || channel === 'beta'

/** La règle, à part pour être testée : qui a Lacet+ dans cet état. */
export function hasPlus({ channel, subscribed }, dev = Boolean(import.meta.env?.DEV)) {
  if (dev) return true
  if (channel === 'beta' || channel === 'other') return true
  return Boolean(subscribed)
}

export const plusActive = () => hasPlus(state)
export const plusState = () => state

/** Au lancement : d'où vient l'app, et, depuis l'App Store, l'abonnement. */
export async function startPlus() {
  if (!isNative()) return set({ channel: 'other' })
  const native = await import('./native')
  const channel = await native.storeChannel()
  set({ channel })
  if (!canBuy(channel) || !API_KEY) return
  try {
    await native.configurePurchases(API_KEY)
    applyInfo(await native.customerInfo())
  } catch {
    // Sans réseau, l'abonnement gardé vaut jusqu'au prochain lancement.
  }
}

function applyInfo(info) {
  const subscribed = Boolean(info?.entitlements?.active?.[ENTITLEMENT])
  save({ plus: subscribed })
  set({ subscribed })
}

/** Oui si Lacet+ est là ; sinon ouvre la page d'offre, sur cette fonction. */
export function requirePlus(feature) {
  if (plusActive()) return true
  set({ paywall: feature })
  return false
}

export const openPaywall = (feature = null) => set({ paywall: feature ?? 'plus' })
export const closePaywall = () => set({ paywall: null })

// RevenueCat ramène sept jours à « 1 WEEK » et douze mois à « 1 YEAR ».
const IN_SMALLER = { WEEK: [7, 'DAY'], YEAR: [12, 'MONTH'] }

/**
 * L'essai gratuit d'une formule, `{ count, unit }`, ou rien. RevenueCat range sous le même
 * nom un prix de lancement réduit : payant, il s'annonçait « 3 mois gratuits ».
 */
export function trialOf(intro) {
  if (!intro || intro.price !== 0) return null
  const [times, unit] = IN_SMALLER[intro.periodUnit] ?? [1, intro.periodUnit]
  return { count: intro.periodNumberOfUnits * times, unit }
}

/** Les formules à vendre : `{ id, period, price, amount, trial, raw }`, l'annuelle d'abord. */
export async function packages() {
  if (!canBuy(state.channel) || !API_KEY) return []
  const native = await import('./native')
  const list = await native.currentPackages()
  const order = { ANNUAL: 0, MONTHLY: 1 }
  return list
    .map((p) => ({
      id: p.identifier,
      period: p.packageType,
      price: p.product?.priceString ?? '',
      amount: p.product?.price ?? 0,
      trial: trialOf(p.product?.introPrice),
      raw: p,
    }))
    .sort((a, b) => (order[a.period] ?? 9) - (order[b.period] ?? 9))
}

/** Ce que l'annuelle fait gagner sur douze mois, en pour cent entiers ; 0 sans les deux prix. */
export function yearlySaving(offers) {
  const amount = (period) => offers.find((o) => o.period === period)?.amount
  const [year, month] = [amount('ANNUAL'), amount('MONTHLY')]
  // Arrondi vers le bas : une économie ne s'annonce jamais plus grande qu'elle n'est.
  return year && month ? Math.max(0, Math.floor((1 - year / (12 * month)) * 100)) : 0
}

/** Achète une formule. Rend vrai si l'abonnement est là — en bêta, tout est actif sans lui. */
export async function buy(pack) {
  const native = await import('./native')
  const info = await native.purchase(pack.raw)
  if (info) applyInfo(info)
  if (state.subscribed) closePaywall()
  return state.subscribed
}

/**
 * Offrir un café : un don, sans contrepartie. Apple veut qu'un pourboire au
 * développeur passe par un achat dans l'app (règle 3.1.1) : un lien vers un
 * site de dons ferait refuser l'app. Rend `paid`, `cancelled` ou `unavailable`.
 */
export async function tip() {
  if (!canBuy(state.channel)) return 'unavailable'
  if (!API_KEY) return 'unavailable'
  const native = await import('./native')
  const [pack] = await native.tipPackages()
  if (!pack) return 'unavailable'
  return (await native.purchase(pack)) ? 'paid' : 'cancelled'
}

/** « Restaurer mes achats » : rend vrai si un abonnement a été retrouvé. */
export async function restore() {
  const native = await import('./native')
  applyInfo(await native.restorePurchases())
  if (state.subscribed) closePaywall()
  return state.subscribed
}

const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const snapshot = () => state

/** Dans un composant : `{ active, channel, subscribed, paywall }`, à jour. */
export function usePlus() {
  const current = useSyncExternalStore(subscribe, snapshot)
  return { ...current, active: hasPlus(current) }
}

/** Pour les tests : un état donné. */
export const setPlusState = (patch) => set(patch)
