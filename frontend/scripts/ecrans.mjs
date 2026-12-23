/**
 * Une photo de chaque écran, en clair et en sombre, pour comparer avant et après.
 *
 *   (cd frontend && node scripts/ecrans.mjs avant)   # dans `ecrans/avant/clair` et `ecrans/avant/sombre`
 *
 * L'app photographiée est celle qu'on livre : compilée, puis servie dans un faux
 * iPhone — le pont natif de Capacitor, un faux GPS, une horloge un matin de juin.
 * Aucun fichier n'est retouché au vol. Le serveur est à lui : lancé sur le 5173
 * d'une autre copie du dépôt, on photographierait l'autre copie sans le savoir.
 *
 * Tout se passe à Annecy, la ville d'essai de l'app, jamais chez quelqu'un. Les
 * rues, le relief et la carte viennent du réseau, comme dans l'app. Les photos
 * restent sur ce PC (`ecrans/` est ignoré par git).
 */
import { existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { build, preview } from 'vite'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const nom = process.argv[2]
if (!nom) throw new Error('un nom pour ces photos : node scripts/ecrans.mjs avant')
// Une fois l'app changée, les photos d'avant ne se refont plus : jamais par-dessus.
if (existsSync(join(ROOT, 'ecrans', nom))) throw new Error(`ecrans/${nom} existe déjà : prends un autre nom, ou efface ce dossier`)

const HOME = { latitude: 45.8985, longitude: 6.1262 }
const MORNING = Date.parse('2026-06-13T09:41:00+02:00')
const WEATHER = { speed_kmh: 7, from_deg: 250, temp_c: 17, rain_mm: 0 }
const PACE_S_PER_KM = 325

/** Le faux iPhone : ce que `native-bridge.js` pose dans l'app, avant tout script de la page. */
const iphone = ({ home, morning, channel }) => {
  const RealDate = Date
  window.__shift = morning - RealDate.now()
  window.Date = class extends RealDate {
    constructor(...args) {
      if (args.length) super(...args)
      else super(RealDate.now() + window.__shift)
    }
    static now() {
      return RealDate.now() + window.__shift
    }
  }

  const watchers = new Map()
  let last = { ...home, altitude: 450, speed: 0, bearing: null }
  const send = (f) => f({ accuracy: 5, altitudeAccuracy: 3, ...last, time: Date.now() })
  window.__fix = (fix) => {
    window.__here = last = fix
    watchers.forEach(send)
  }
  let id = 0
  const answers = {
    BackgroundGeolocation: {
      addWatcher: (_, f) => (watchers.set(String((id += 1)), f), setTimeout(() => send(f), 50), String(id)),
      removeWatcher: (options) => void watchers.delete(options.id),
    },
    App: { getInfo: () => ({ version: '1.1.66', build: '206' }) },
    Store: { channel: () => ({ channel }) },
    Voice: {
      voices: () => ({ voices: [{ id: 'thomas', name: 'Thomas', enhanced: true }, { id: 'amelie', name: 'Amélie', enhanced: false }] }),
      speak: () => ({}),
      stop: () => ({}),
    },
    LiveActivity: {
      status: () => ({ supported: true, enabled: true, extension: true, nested: true, signedExtension: true }),
      available: () => ({ available: true }),
      start: () => ({ started: true, count: 1 }),
      update: () => ({}),
      end: () => ({}),
    },
    Phone: { status: () => ({ battery: 0.82, charging: false, lowPower: false, thermal: 'nominal', brightness: 0.6, model: 'iPhone', ios: '26.4' }) },
  }
  window.CapacitorCustomPlatform = { name: 'ios' }
  window.Capacitor = {
    getPlatform: () => 'ios',
    isNativePlatform: () => true,
    PluginHeaders: Object.entries(answers).map(([name, methods]) => ({
      name,
      methods: Object.keys(methods).map((method) => ({ name: method, rtype: method === 'addWatcher' ? 'callback' : 'promise' })),
    })),
    nativePromise: async (plugin, method, options) => answers[plugin][method](options),
    nativeCallback: (plugin, method, options, callback) => answers[plugin][method](options, callback),
  }
}

/** Court la boucle de `from` à `to` mètres : une position toutes les cinq secondes de l'horloge de l'app. */
const run = (page, line, relief, from, to = Infinity) =>
  page.evaluate(
    async ({ line, relief, from, to, pace }) => {
      const altitudeAt = (m) => relief?.find((p) => p.dist_m >= m)?.ele_m ?? relief?.at(-1)?.ele_m ?? 450
      const end = to ?? Infinity
      const wait = (ms) => new Promise((r) => setTimeout(r, ms))
      let due = from
      let done = 0
      for (let i = 1; i < line.length && done < end; i += 1) {
        const [x0, y0] = line[i - 1]
        const [x1, y1] = line[i]
        const dx = (x1 - x0) * Math.cos((y0 * Math.PI) / 180) * 111320
        const dy = (y1 - y0) * 111320
        const length = Math.hypot(dx, dy)
        const bearing = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360
        while (due <= done + length && due < end) {
          const f = length ? (due - done) / length : 0
          // Personne ne court à allure constante.
          const speed = (1000 / pace) * (1 + 0.07 * Math.sin(due / 420) + 0.03 * Math.sin(due / 90))
          window.__shift += 5000 - 25
          window.__fix({ longitude: x0 + (x1 - x0) * f, latitude: y0 + (y1 - y0) * f, altitude: altitudeAt(due), bearing, speed })
          await wait(25)
          due += speed * 5
        }
        done += length
      }
      if (to) return
      // Arrivé : quelques mètres de plus, au pas, confirment l'arrivée.
      const [x, y] = line.at(-1)
      for (let k = 0; k < 8; k += 1) {
        window.__shift += 5000
        window.__fix({ longitude: x + k * 5e-5, latitude: y, altitude: altitudeAt(done), bearing: 90, speed: 1 })
        await wait(200)
      }
    },
    { line, relief, from, to: Number.isFinite(to) ? to : null, pace: PACE_S_PER_KM },
  )

/** Quelques pas à côté du tracé, sans attendre assez pour que l'app recalcule. */
const stray = (page) =>
  page.evaluate(async () => {
    const from = window.__here
    for (let k = 1; k <= 4; k += 1) {
      window.__shift += 700
      window.__fix({ ...from, latitude: from.latitude + k * 0.0003 })
      await new Promise((r) => setTimeout(r, 300))
    }
  })

/**
 * Dix semaines de sorties, tirées de celle qui vient d'être courue : mêmes rues,
 * d'autres chiffres. La dernière date d'hier : à l'heure où elle vient de finir,
 * elle serait en avance sur l'horloge de l'ouverture suivante, et ne compterait pas.
 */
const history = (first) =>
  Array.from({ length: 24 }, (_, i) => {
    const factor = [1, 0.72, 1.35, 0.9, 1.6, 0.8][i % 6]
    const bike = i % 9 === 5
    return {
      ...first,
      ranAt: new Date(Date.parse(first.ranAt) - (1 + i * 2.9) * 86_400_000).toISOString(),
      sport: bike ? 'bike' : 'run',
      name: ['Boucle du lac', 'Le tour du parc', 'Sortie longue', 'Boucle est'][i % 4],
      grade: 'AABAC'[i % 5],
      actual_distance_m: first.actual_distance_m * factor * (bike ? 3 : 1),
      actual_duration_s: first.actual_duration_s * factor * (1 + 0.04 * Math.sin(i)),
      actual_ascent_m: Math.round((first.actual_ascent_m ?? 60) * factor),
    }
  })

const slug = (text) => text.normalize('NFD').replace(/[^\w ]/g, '').trim().toLowerCase().replace(/ +/g, '-')

await build({ root: ROOT, logLevel: 'error' })
const server = await preview({ root: ROOT, logLevel: 'error', preview: { port: 4180, host: '127.0.0.1' } })
const BASE = server.resolvedUrls.local[0]
// La carte par la carte graphique (Windows) : dessinée par le processeur, la sortie
// seule prenait 2 min 16 s au lieu de 1 min 44 s.
const browser = await chromium.launch({ args: ['--use-angle=d3d11'] })
const missing = []

async function photograph(theme, colorScheme) {
  const out = join(ROOT, 'ecrans', nom, theme)
  mkdirSync(out, { recursive: true })

  /** Une ouverture de l'app, dans un contexte neuf : `kept` est ce que le téléphone avait gardé. */
  async function open({ channel = 'other', first = false, gps = true, kept = {}, interrupted = null }) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      locale: 'fr-FR',
      timezoneId: 'Europe/Paris',
      colorScheme,
    })
    await context.addInitScript(iphone, { home: HOME, morning: MORNING, channel })
    if (!first)
      await context.addInitScript(
        ({ kept, gps, interrupted }) => {
          localStorage.setItem('lacet.accueil', 'oui')
          localStorage.setItem('lacet.visite', 'oui')
          localStorage.setItem('lacet.v1', JSON.stringify(kept))
          if (interrupted) localStorage.setItem('lacet.run.v1', JSON.stringify({ ...interrupted, at: Date.now() - 25 * 60_000 }))
          if (!gps) window.Capacitor.nativeCallback = (p, m, o, f) => (setTimeout(() => f(null, { code: 'NOT_AUTHORIZED' }), 50), '1')
        },
        { kept: { params: { count: 5, distance_km: 6 }, ...kept }, gps, interrupted },
      )
    // Un fond payant n'est jamais demandé : ces photos ne comptent pas dans le quota.
    await context.route(/mapbox\.com/, (route) => route.abort())
    await context.route('**/wind?*', (route) => route.fulfill({ json: WEATHER, headers: { 'Access-Control-Allow-Origin': '*' } }))
    const page = await context.newPage()
    // La place de l'îlot et de la barre du bas, qu'un navigateur ne réserve pas.
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, bottom: 34 } })
    await page.goto(BASE)
    if (!first) {
      await page.locator('.launch').waitFor({ state: 'hidden', timeout: 30_000 })
      await page.waitForTimeout(1500)
    }
    return page
  }

  /** Un écran manqué n'arrête pas les suivants : il est nommé à la fin. Rend ce que l'app a gardé. */
  async function part(name, options, visit) {
    const page = await open(options)
    page.setDefaultTimeout(8000)
    const shot = async (file, ms = 400) => {
      await page.waitForTimeout(ms)
      await page.screenshot({ path: join(out, `${file}.jpg`), type: 'jpeg', quality: 88 })
    }
    const app = {
      page,
      shot,
      // Envoyé à l'élément, sans viser : la barre du bas en recouvre la moitié.
      tap: (label) => page.getByRole('button', { name: label }).first().dispatchEvent('click'),
      tab: (label) => page.locator('.side__tabs').getByRole('button', { name: label }).click(),
      /** La feuille du bas, de haut en bas. */
      scroll: async (file, max = 6) => {
        for (let i = 0; i < max; i += 1) {
          const end = await page.locator('.side__body').evaluate((el, i) => {
            el.scrollTop = i * (el.clientHeight - 80)
            return el.scrollTop + el.clientHeight >= el.scrollHeight - 4
          }, i)
          await shot(i ? `${file}-${i + 1}` : file)
          if (end) return
        }
      },
    }
    try {
      await visit(app)
    } catch (error) {
      missing.push(`${theme} · ${name} : ${error.message.replace(/\s+/g, ' ').slice(0, 200)}`)
      await shot(`x-${name}-arret`, 0)
    }
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('lacet.v1') ?? '{}'))
    await page.context().close()
    return kept
  }

  /** L'app neuve, puis l'accueil et ce qui s'ouvre depuis lui. */
  const home = async () => {
    await part('ouverture', { first: true, channel: 'store' }, async ({ page, shot }) => {
      await page.locator('.launch').waitFor()
      await shot('1-ouverture-1-lancement', 1900)
      await page.locator('.launch').waitFor({ state: 'hidden' })
      for (let i = 1; i <= 4; i += 1) {
        await shot(`1-ouverture-2-accueil-${i}`, 900)
        await page.locator('.welcome__next').click()
      }
      await page.locator('.tour').waitFor()
      for (let i = 1; i <= 6; i += 1) {
        await shot(`1-ouverture-3-visite-${i}`, 900)
        await page.locator('.tour__next').click()
      }
    })

    await part('accueil', {}, async ({ page, shot, tap, tab }) => {
      await shot('2-accueil', 3000)
      await tap(/^Taper la distance/)
      await shot('2-accueil-clavier')
      await page.keyboard.press('Escape')
      await tap(/^Ton rythme/)
      await shot('2-accueil-rythme')
      await page.keyboard.press('Escape')
      await tap('Choisir une durée')
      await shot('2-accueil-duree')
      await tap('Choisir une distance')
      await tap(/^Aller à/)
      await shot('2-accueil-aller-a', 1500)
      await tap('Libre')
      await shot('2-accueil-libre')
      await tap('Boucle')
      await page.locator('.looks button').last().click()
      // L'essai rapide a rendu son compte.
      await shot('2-filtres', 4000)
      await page.locator('.modal__body').evaluate((el) => (el.scrollTop = el.scrollHeight))
      await shot('2-filtres-bas')
      await page.locator('.modal__body').evaluate((el) => (el.scrollTop = 0))
      await page.locator('.modal__body').getByText('Vélo', { exact: true }).click()
      await shot('2-filtres-velo')
      await page.locator('.modal__body').getByText('Course', { exact: true }).click()
      await page.locator('.filters__switch').click()
      await shot('2-filtres-montee')
      await tap(/^Forme/)
      await shot('2-filtres-forme')
      await page.keyboard.press('Escape')
      await tap(/^À éviter/)
      await shot('2-filtres-eviter')
      await page.keyboard.press('Escape')
      await tap(/^Direction/)
      await shot('2-filtres-direction', 1500)
      await tap('Valider')
      await tap('Fond de carte et calques')
      await shot('2-fonds-de-carte', 4000)
      await tap('Fermer')
      await tap('Personnaliser le parcours')
      await shot('2-personnaliser')
      await page.locator('.startmenu').getByText('Éviter une zone').click()
      await page.mouse.click(195, 230)
      await shot('2-zone-a-eviter', 1500)
      await tap('Annuler')
      await page.locator('.from').click()
      await shot('2-recherche', 2500)
      await page.getByRole('combobox').fill('Annecy')
      await shot('2-recherche-resultats', 3000)
      await page.getByRole('combobox').fill('15 km vallonné sur chemins')
      await shot('2-recherche-demande')
      await tap('Fermer la recherche')
      // Le lacet s'y dessine : la photo attend qu'il ait fini.
      await tab('Mes parcours')
      await shot('7-parcours-vide', 2500)
      await tap('Favoris')
      await shot('7-favoris-vide', 2500)
    })
  }

  /** Une course sans tracé, les messages, et l'app sans abonnement. */
  const others = async () => {
    await part('course libre', {}, async ({ page, shot, tap }) => {
      await tap('Libre')
      await tap('Démarrer')
      await page.locator('.live').waitFor()
      const [x, y] = [HOME.longitude, HOME.latitude]
      await run(page, [[x, y], [x - 0.001, y + 0.003], [x + 0.001, y + 0.006]], null, 0, 500)
      await shot('5-course-libre', 1500)
    })

    await part('trajet', {}, async ({ page, shot, tap }) => {
      await tap(/^Aller à/)
      await page.locator('.ends__to > button').first().click()
      await page.getByRole('combobox').fill('Annecy-le-Vieux')
      await page.locator('.search__item').first().getByRole('option').click()
      await shot('2-accueil-trajet', 2000)
      await tap('Trouver mon trajet')
      await page.getByRole('button', { name: 'Démarrer' }).waitFor({ timeout: 60_000 })
      await shot('3-trajets', 3000)
    })

    await part('sortie interrompue', { interrupted: { covered: 1240, elapsed: 415, trail: [], splits: [] } }, ({ shot }) =>
      shot('8-sortie-interrompue', 2500),
    )

    await part('sans gps, puis sans réseau', { gps: false }, async ({ page, shot, tap }) => {
      await shot('8-sans-gps', 3000)
      await page.context().setOffline(true)
      await tap('Trouver ma boucle')
      await page.locator('.notice--error').waitFor({ timeout: 60_000 })
      await shot('8-sans-reseau')
    })

    // Ce que verra une personne sans abonnement, une fois l'app sur l'App Store.
    await part('lacet+', { channel: 'store' }, async ({ page, shot, tap, tab, scroll }) => {
      await shot('9-accueil-sans-abonnement', 2500)
      await tap(/^Aller à/)
      await shot('9-offre', 2500)
      await tap('Fermer')
      await tab('Mon compte')
      await page.locator('.acct__plus').click()
      await scroll('9-lacetplus')
    })
  }

  /** « Mon compte », page par page. */
  const account = () =>
    part('mon compte', {}, async ({ page, shot, tap, tab, scroll }) => {
      await tab('Mon compte')
      const back = () => page.locator('.side__back').click()
      await scroll('8-compte')
      await page.locator('.acct__who').click()
      await scroll('8-compte-profil')
      await back()
      await page.locator('.acct__plus').click()
      await scroll('8-compte-lacetplus')
      await back()
      for (const group of ['Tes sorties', "L'app"]) {
        await tap(group)
        if (group !== 'Tes sorties') await scroll('8-compte-app')
        const titles = await page.locator('.menu__row b').allInnerTexts()
        for (const title of titles) {
          // Celui-là n'ouvre pas une page : il rejoue la visite, déjà photographiée.
          if (title === 'Revoir la visite') continue
          await page.locator('.menu__row', { has: page.getByText(title, { exact: true }) }).click()
          await scroll(`8-compte-${slug(title)}`)
          if (title === 'Cartes hors ligne') {
            await tap(/^Zones téléchargées/)
            await shot('8-telecharger-une-zone', 3000)
            await tap('Fermer')
          }
          if (title === 'À propos')
            for (const page_ of ['Mentions légales', "Conditions d'utilisation", 'Confidentialité', 'Sources']) {
              await tap(page_)
              await scroll(`8-compte-${slug(page_)}`)
              await back()
            }
          await back()
        }
      }
    })

  /** La recherche, la course, puis tout ce que l'app garde d'une sortie. */
  const outing = async () => {
    const kept = await part('course', {}, async ({ page, shot, tap, scroll }) => {
      await tap('Trouver ma boucle')
      await shot('3-attente', 350)
      await page.getByRole('button', { name: 'Démarrer' }).waitFor({ timeout: 120_000 })
      await shot('3-boucles', 3000)
      await tap('Enregistrer en favori')
      const [route] = await page.evaluate(() => JSON.parse(localStorage.getItem('lacet.v1')).favorites)

      await page.locator('.rcard--on').click()
      await scroll('4-fiche', 9)
      await page.locator('.side__body').evaluate((el) => (el.scrollTop = 0))
      await tap('Envoyer ce parcours')
      await shot('4-envoyer')
      await page.keyboard.press('Escape')
      await tap('Revenir aux boucles')
      await page.locator('.rcard--compare').click()
      await shot('4-comparer', 1200)
      await tap('Revenir aux boucles')
      await tap('Survoler la boucle en 3D')
      await shot('4-survol', 3000)
      await tap("Fermer l'aperçu 3D")

      await tap('Démarrer')
      await page.locator('.zonesheet').waitFor()
      await shot('5-garder-la-zone', 2500)
      await tap('Partir sans télécharger')
      await shot('5-decompte', 400)
      await page.locator('.live').waitFor()
      const go = (from, to) => run(page, route.geometry, route.elevation_profile, from, to)
      await go(0, 900)
      await shot('5-course', 1500)
      await tap('Voir le dénivelé prévu')
      await shot('5-denivele')
      await tap('Fermer')
      await tap('Signaler un problème ici')
      await shot('5-signaler')
      await tap('Annuler')
      await page.locator('.runctl__sos').click({ delay: 1200 })
      await shot('5-sos')
      await tap('Annuler')
      await tap('Mettre en pause')
      await shot('5-pause')
      await tap('Reprendre')
      await go(900, 1500)
      await stray(page)
      await shot('5-hors-parcours', 300)
      await go(1500)
      await page.locator('.summary').waitFor()
      await scroll('6-bilan')
      await tap('Partager la sortie en image')
      await shot('6-partager', 3000)
    })
    if (!kept.history?.length) return
    const seed = {
      ...kept,
      params: { ...kept.params, weekly_km: 25, monthly_km: 100 },
      history: history(kept.history[0]),
      favorites: ['Le tour du matin', 'Boucle nord-ouest', 'Par les bois', 'Grande boucle'].map((name, i) => ({ ...kept.favorites[0], name, id: `f${i}`, key: `f${i}` })),
    }

    await part('mes parcours', { kept: seed }, async ({ page, shot, tap, tab, scroll }) => {
      await tab('Mes parcours')
      await scroll('7-parcours', 2)
      await page.locator('.side__body').evaluate((el) => (el.scrollTop = 0))
      for (const [i, card] of ['semaines', 'defis'].entries()) {
        await page.locator('.statstrip').evaluate((el, i) => (el.scrollLeft = (i + 1) * el.clientWidth), i)
        await shot(`7-parcours-${card}`)
      }
      await tap(/^Favoris/)
      await shot('7-favoris')
      await tap(/^Sorties/)
      await page.locator('.monthhead__report').first().click()
      await scroll('7-bilan-du-mois')
      await tap('Retour')
      await page.locator('.list__row').first().click()
      // La carte se cadre et le tracé s'y dessine.
      await page.waitForTimeout(2500)
      await scroll('7-sortie')
    })
  }

  await Promise.all([home(), others(), account(), outing()])
}

await Promise.all([photograph('clair', 'light'), photograph('sombre', 'dark')])
await browser.close()
await server.close()
if (missing.length) {
  console.log(`Écrans manqués :\n  ${missing.join('\n  ')}`)
  process.exitCode = 1
} else console.log(`Photos dans frontend/ecrans/${nom}/`)
