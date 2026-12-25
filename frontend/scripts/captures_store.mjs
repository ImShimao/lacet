/**
 * Les visuels de la fiche App Store, en français et en anglais.
 *
 *   (cd frontend && npm run dev)                       # dans un autre terminal
 *   (cd frontend && node scripts/captures_store.mjs)   # ou : … fr, pour une langue
 *   (cd frontend && node scripts/captures_store.mjs site)   # ou : … site de
 *
 * De vrais écrans de l'app (règle 2.3.3 d'Apple), à taille d'iPhone 16 Pro Max,
 * posés dans un cadre sous une phrase. Deux tailles : 1320 × 2868 (6,9 pouces)
 * et 1206 × 2622 (6,3 pouces), que la page d'Apple demande aussi. En JPEG :
 * Apple refuse la transparence.
 *
 * Tout se passe à Annecy, la ville d'essai de l'app. La sortie est jouée : un
 * faux GPS suit la boucle proposée, et l'horloge avance avec lui.
 * Sortie dans `docs/appstore/`, ignoré par git. Avec `site`, les mêmes écrans
 * nus, dans les sept langues, pour `cloudflare/traduire.py --images`.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = join(HERE, '..', '..', 'docs', 'appstore')
const BASE = process.env.LACET_URL ?? 'http://127.0.0.1:5173'
const HOME = { latitude: 45.8985, longitude: 6.1262 }
const RUN_M = 3200
const PACE_S_PER_KM = 325
// Un matin de juin : l'heure de la barre du haut, et ni nuit ni gants dans l'app.
const MORNING = Date.parse('2026-06-13T09:41:00+02:00')
const WEATHER = { speed_kmh: 7, from_deg: 250, temp_c: 17, rain_mm: 0 }

// La séance demande un abonnement : Apple veut que l'image le dise (règle 2.3.2).
const SLIDES = {
  fr: [
    ['boucles', 'Des boucles qui reviennent à ta porte', 'Choisis une distance ou une durée'],
    ['note', 'Chaque boucle est notée A, B ou C', 'Une estimation du trafic, d’après OpenStreetMap'],
    ['course', 'Laisse-toi guider', 'Chaque virage annoncé à voix haute'],
    ['seance', 'Écris ta séance, Lacet trouve où', 'Un endroit calme et plat, avec Lacet+'],
    ['filtres', 'À pied ou à vélo, à ton goût', 'Plat ou vallonné, route ou sentier'],
    ['bilan', 'Tes sorties restent à toi', 'Sans compte, gardées sur ton iPhone'],
  ],
  en: [
    ['boucles', 'Loops that bring you back home', 'Pick a distance or a duration'],
    ['note', 'Every loop is graded A, B or C', 'A traffic estimate based on OpenStreetMap'],
    ['course', 'Just follow the voice', 'Every turn announced out loud'],
    ['seance', 'Write your workout, Lacet finds where', 'A quiet, flat spot, with Lacet+'],
    ['filtres', 'Run or ride, your way', 'Flat or hilly, road or trail'],
    ['bilan', 'Your runs stay yours', 'No account, kept on your iPhone'],
  ],
}
const LOCALES = { fr: 'fr-FR', en: 'en-IE', de: 'de-DE', es: 'es-ES', it: 'it-IT', pt: 'pt-PT', nl: 'nl-NL' }
// Le français sert de clé dans l'app : il n'a pas de dictionnaire (`src/i18n.js`).
const DICTIONARIES = { fr: {} }
for (const lang of Object.keys(LOCALES).slice(1)) DICTIONARIES[lang] = (await import(`../src/locales/${lang}.js`)).default

/** Les boutons et l'annonce d'un virage, tels que l'app les dit dans cette langue. */
const wordsOf = (lang) => {
  const t = (key) => DICTIONARIES[lang][key] ?? key
  // Avec le nom de la rue derrière : « Tourne à droite » tout court montre moins bien l'app.
  return {
    find: t('Trouver ma boucle'),
    workout: t('Séance'),
    where: t('Trouver où'),
    end: t('Terminer'),
    back: t('Revenir au générateur'),
    routes: t('Mes parcours'),
    start: t('Démarrer'),
    leave: t('Partir sans télécharger'),
    why: t('Pourquoi cette note ?'),
    // Le bandeau ne dit plus « Tourne à gauche » : la flèche et la rue suffisent. Une
    // consigne courte : celle d'un rond-point y prend trois lignes, coupée en espagnol.
    turn: /^\D*([5-9]\d|1\d\d) m\s+\S.{0,38}\s*$/,
  }
}

// La carte par la carte graphique, comme dans `ecrans.mjs` : bien plus rapide.
const browser = await chromium.launch({ args: ['--use-angle=d3d11'] })

/** Court la boucle de `from` à `to` mètres : une position toutes les cinq secondes de l'horloge de l'app, toutes les `step` ms pour de vrai. */
const run = (page, from, to, step = 60) =>
  page.evaluate(
    async ({ from, to, pace, step }) => {
      const { geometry: line, elevation_profile: relief } = window.__route
      // L'altitude de la boucle : sans elle, le bilan annonce 0 m de montée.
      const altitudeAt = (m) => relief.find((p) => p.dist_m >= m)?.ele_m ?? relief.at(-1).ele_m
      const end = to ?? Infinity
      let due = from
      let done = 0
      for (let i = 1; i < line.length && done < end; i += 1) {
        const [x0, y0] = line[i - 1]
        const [x1, y1] = line[i]
        const dx = (x1 - x0) * Math.cos((y0 * Math.PI) / 180) * 111320
        const dy = (y1 - y0) * 111320
        const length = Math.hypot(dx, dy)
        const heading = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360
        while (due <= done + length && due < end) {
          const f = length ? (due - done) / length : 0
          // Personne ne court à allure constante.
          const speed = (1000 / pace) * (1 + 0.07 * Math.sin(due / 420) + 0.03 * Math.sin(due / 90))
          window.__shift += 5000 - step
          window.__fix({ longitude: x0 + (x1 - x0) * f, latitude: y0 + (y1 - y0) * f, altitude: altitudeAt(due), altitudeAccuracy: 3, heading, speed })
          await new Promise((r) => setTimeout(r, step))
          due += speed * 5
        }
        done += length
        // Arrivé : quelques mètres de plus, au pas, confirment l'arrivée.
        for (let k = 0; i === line.length - 1 && end === Infinity && k < 8; k += 1) {
          window.__shift += 5000
          window.__fix({ longitude: x1 + k * 5e-5, latitude: y1, altitude: relief.at(-1).ele_m, altitudeAccuracy: 3, heading, speed: 1 })
          await new Promise((r) => setTimeout(r, 200))
        }
      }
    },
    { from, to: Number.isFinite(to) ? to : null, pace: PACE_S_PER_KM, step },
  )

/** Les écrans de l'app dans une langue : `{ nom: PNG }`. */
async function screens(lang, { width = 440, height = 956, insets = { top: 62, bottom: 34 } } = {}) {
  const w = wordsOf(lang)
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    locale: LOCALES[lang],
    timezoneId: 'Europe/Paris',
    colorScheme: 'dark',
  })
  await context.addInitScript(
    ({ home, morning }) => {
      localStorage.setItem('lacet.accueil', 'oui')
      localStorage.setItem('lacet.visite', 'oui')
      // Trois boucles, comme sans abonnement : Apple veut que le payant se voie.
      localStorage.setItem('lacet.v1', JSON.stringify({ params: { count: 3 } }))
      // L'horloge de l'app, qu'on avance avec le faux GPS.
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
      let last = { ...home, accuracy: 5, heading: null, speed: 0 }
      const send = (f) => f({ coords: last, timestamp: Date.now() })
      window.__fix = (coords) => {
        last = { accuracy: 5, ...coords }
        for (const f of watchers.values()) send(f)
      }
      let id = 0
      Object.defineProperty(navigator, 'geolocation', {
        value: {
          watchPosition: (f) => (watchers.set((id += 1), f), setTimeout(() => send(f), 50), id),
          clearWatch: (n) => watchers.delete(n),
          getCurrentPosition: (f) => setTimeout(() => send(f), 50),
        },
      })
    },
    { home: HOME, morning: MORNING },
  )
  const page = await context.newPage()
  // « Démarrer » et la liste des sorties n'existent que dans l'app iPhone : on les rend
  // ici, et on garde la boucle choisie pour que le faux GPS la suive.
  await page.route('**/src/App.jsx*', async (route) => {
    const response = await route.fetch()
    const code = await response.text()
    const opened = code
      .replace('onStart: isNative() ? startRoute : null', 'onStart: ((window.__route = selected), startRoute)')
      .replace('runs: isNative()', 'runs: true')
    if (!opened.includes('window.__route') || !opened.includes('runs: true')) throw new Error('App.jsx a changé : « Démarrer » ou les sorties introuvables')
    await route.fulfill({ response, body: opened })
  })
  await page.route('**/wind?*', (route) => route.fulfill({ json: WEATHER, headers: { 'Access-Control-Allow-Origin': '*' } }))
  // La place de l'îlot et de la barre du bas, qu'un navigateur ne réserve pas.
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets })

  const shots = {}
  const shot = async (name, wait = 3000) => {
    await page.waitForTimeout(wait)
    shots[name] = await page.screenshot()
    console.log(`${lang} · ${name}`)
  }
  const open = async () => {
    await page.goto(BASE)
    await page.locator('.launch').waitFor({ state: 'hidden', timeout: 30_000 })
    await page.waitForTimeout(2500)
  }

  await open()
  await shot('accueil')
  await page.locator('.looks button').last().click()
  await shot('filtres')

  // Le relief arrive parfois trop tard : un visuel sans dénivelé ne vaut rien.
  const search = async (ask) => {
    for (let tries = 0; ; tries += 1) {
      if (tries === 5) throw new Error('le relief ne répond pas : relance plus tard')
      await open()
      await ask()
      await page.getByRole('button', { name: w.start, exact: true }).waitFor({ timeout: 120_000 })
      if (await page.evaluate(() => Boolean(window.__route?.elevation_profile))) break
    }
  }
  if (SLIDES[lang]) {
    await search(async () => {
      await page.locator('.seg button', { hasText: w.workout }).click()
      // Le premier exemple, courir et marcher : la séance que tout le monde peut faire.
      await page.locator('.works button').first().click()
      await page.getByRole('button', { name: w.where }).click()
    })
    await shot('seance', 6000)
  }
  await search(() => page.getByRole('button', { name: w.find }).click())
  await shot('boucles', 6000)
  await page.locator('.rcard--on').click()
  await shot('note')
  // La même fiche, tout en bas : le relief, l'heure du retour, le temps qu'il fait. Elle
  // s'agrandit en défilant, d'où les deux passages. Ce qui précède « Pourquoi cette
  // note ? » est caché, et cette ligne aussi quand le nom de la boucle la couperait.
  const toEnd = (row, visibility) => {
    const body = row.closest('.side__body')
    body.scrollTop = body.scrollHeight
    const cut = row.querySelector('b').getBoundingClientRect().top < body.querySelector('.sheet__head').getBoundingClientRect().bottom
    for (let e = row.parentElement; e; e = e.previousElementSibling) if (cut || e !== row.parentElement) e.style.visibility = visibility
  }
  const why = page.locator('summary', { hasText: w.why })
  await why.evaluate(toEnd, 'hidden')
  await page.waitForTimeout(1000)
  await why.evaluate(toEnd, 'hidden')
  await shot('detail', 1000)
  await why.evaluate(toEnd, '')

  await page.getByRole('button', { name: w.start, exact: true }).click()
  await page.getByRole('button', { name: w.leave, exact: true }).click()
  await page.waitForTimeout(5000)
  // Jusqu'à un vrai virage, annoncé d'assez près pour qu'on le voie sur la carte, et
  // seul : une seconde consigne dessous chargerait le bandeau. La tuile du kilomètre
  // bouclé, bleue huit vraies secondes, ne doit plus y être : on finit plus lentement.
  let metres = RUN_M
  await run(page, 0, metres - 200)
  await run(page, metres - 200, metres, 500)
  while (!w.turn.test(await page.locator('.runbar').innerText()) || (await page.locator('.runbar__then, .figs__lit').count())) {
    if (metres > 8000) throw new Error('aucun virage à montrer sur cette boucle')
    await run(page, metres, metres + 40, 500)
    metres += 40
  }
  // Cinq secondes sans position, et l'app dit « GPS perdu » : la photo part avant.
  await shot('course', 4000)
  await run(page, metres, Infinity)
  // L'arrivée, confirmée, ouvre le bilan toute seule. On le rouvre depuis « Mes
  // parcours » : à l'arrivée, « Pas fini ? Reprendre » cache le haut de la boucle.
  await page.locator('.rundet').waitFor()
  await page.getByRole('button', { name: w.end, exact: true }).click()
  await page.getByRole('button', { name: w.back }).click()
  await page.getByRole('button', { name: w.routes }).last().click()
  await page.locator('.list__row').first().click()
  await page.waitForTimeout(5000)
  // L'étiquette du meilleur kilomètre, tout en haut de la boucle, passerait sous l'îlot.
  await page.locator('.fastpin').evaluateAll((pins, top) => {
    for (const e of pins) if (e.getBoundingClientRect().top < top) e.style.visibility = 'hidden'
  }, insets.top)
  await shot('bilan', 0)
  await context.close()
  return shots
}

const FONT = readFileSync(
  join(HERE, '..', 'node_modules', '@fontsource-variable', 'inter', 'files', 'inter-latin-opsz-normal.woff2'),
).toString('base64')

/** Un visuel : la phrase, puis l'écran dans son cadre, l'heure et l'îlot posés dessus. */
const slide = (title, text, png, zoom) => `<!doctype html><meta charset="utf-8"><style>
  @font-face { font-family: Inter; src: url(data:font/woff2;base64,${FONT}); font-weight: 100 900 }
  * { box-sizing: border-box; margin: 0 }
  html { background: #1d5fe0 }
  body { zoom: ${zoom}; width: 440px; height: 957px; overflow: hidden; font-family: Inter; color: #fff; text-align: center }
  header { height: 178px; padding: 0 26px; display: flex; flex-direction: column; justify-content: center; gap: 9px }
  h1 { font-size: 34px; line-height: 1.1; font-weight: 800; letter-spacing: -0.03em; text-wrap: balance }
  p { font-size: 16.5px; line-height: 1.3; font-weight: 500; text-wrap: balance }
  .phone { position: relative; width: 352px; margin: 0 auto; padding: 8px; border-radius: 56px; background: #05070b }
  .phone img { display: block; width: 100%; border-radius: 48px }
  .island { position: absolute; top: 19px; left: 50%; width: 96px; height: 28px; margin-left: -48px; border-radius: 14px; background: #000 }
  .time { position: absolute; top: 23px; left: 50px; font-size: 14px; font-weight: 650 }
  .battery { position: absolute; top: 26px; right: 46px; width: 22px; height: 11px; border: 1px solid #fff9; border-radius: 3.5px; padding: 1.5px }
  .battery i { display: block; height: 100%; border-radius: 1.5px; background: #fff }
</style>
<header><h1>${title}</h1><p>${text}</p></header>
<div class="phone"><img src="data:image/png;base64,${png.toString('base64')}">
<span class="time">9:41</span><span class="island"></span><span class="battery"><i></i></span></div>`

const SIZES = [
  ['6.9-pouces', 440, 956],
  ['6.3-pouces', 402, 874],
]

if (process.argv[2] === 'site') {
  const dir = join(OUT, 'site')
  mkdirSync(dir, { recursive: true })
  for (const lang of process.argv[3] ? [process.argv[3]] : Object.keys(DICTIONARIES)) {
    const shots = await screens(lang, { width: 390, height: 844, insets: { top: 0, bottom: 0 } })
    for (const [name, png] of Object.entries(shots)) writeFileSync(join(dir, `${lang}-${name}.png`), png)
  }
  await browser.close()
  process.exit()
}

for (const lang of process.argv[2] ? [process.argv[2]] : Object.keys(SLIDES)) {
  const shots = await screens(lang)
  for (const [size, width, height] of SIZES) {
    const dir = join(OUT, lang, size)
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 3 })
    for (const [i, [name, title, text]] of SLIDES[lang].entries()) {
      await page.setContent(slide(title, text, shots[name], width / 440))
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: join(dir, `${i + 1}-${name}.jpg`), type: 'jpeg', quality: 92 })
    }
    await page.close()
  }
}
await browser.close()
