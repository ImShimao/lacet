/**
 * Les captures du README (`docs/images/`), refaites d'un coup après une refonte.
 *
 * À taille d'iPhone (390 × 844, 3×), thème sombre, depuis Annecy : les rues
 * viennent des archives en ligne. L'app se croit sur l'iPhone, pour montrer les
 * réglages de la voix et l'écran de course ; la sortie est simulée, au pas d'un
 * coureur (compter de deux à dix minutes). « Le survol 3D » reste une capture du téléphone.
 *
 *   (cd frontend && npm run dev)            # dans un autre terminal
 *   (cd frontend && node scripts/captures.mjs)
 *
 * Les PNG sortent en 1170 px de large ; `scripts/captures.py` les réduit à
 * 780 px et 256 couleurs, comme le veut `CLAUDE.md`.
 */
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'images', 'raw')
const BASE = process.env.LACET_URL ?? 'http://localhost:5173'
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch()
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  locale: 'fr-FR',
  colorScheme: 'dark',
})
// Les captures montrent l'app, pas l'accueil de première ouverture ni la
// proposition de télécharger la zone.
await context.addInitScript(() => {
  localStorage.setItem('lacet.accueil', 'oui')
  localStorage.setItem('lacet.visite', 'oui')
  if (!localStorage.getItem('lacet.v1')) localStorage.setItem('lacet.v1', JSON.stringify({ zonePrompt: false }))
})

/** Sert un fichier de l'app retouché ; s'arrête si la retouche ne s'applique plus. */
const patch = (file, from, to) =>
  context.route(`**/src/${file}*`, async (route) => {
    const response = await route.fetch()
    const body = await response.text()
    if (!from.test(body)) throw new Error(`${file} : retouche des captures à revoir`)
    await route.fulfill({ response, body: body.replace(from, to) })
  })
await patch('platform.js', /window\.Capacitor\?\.isNativePlatform\?\.\(\) === true/, 'true')
await patch('App.jsx', /demo: !freeRun && [^\n]*/, 'demo: true,')
await patch('position.js', /speed = 12/, 'speed = 2.95')

const page = await context.newPage()
const button = (name) => page.getByRole('button', { name }).first()
const shot = async (name) => {
  // Le temps que les tuiles de la carte finissent d'arriver et les animations de s'arrêter.
  await page.waitForTimeout(3000)
  await page.screenshot({ path: join(OUT, `${name}.png`) })
  console.log(`${name}.png`)
}
const open = async () => {
  await page.goto(BASE)
  await page.locator('.launch').waitFor({ state: 'hidden', timeout: 15_000 })
}

// Les filtres, avant d'avoir cherché.
await open()
await page.locator('.sportpill').click()
await shot('5-filtres')

// Les réglages : le profil, puis les deux onglets ; et les fonds de carte.
await open()
await page.getByRole('button', { name: 'Mon compte', exact: true }).first().click()
await button(/^Itinéraire/).waitFor()
await shot('6-reglages')
await page.getByRole('button', { name: "L'app", exact: true }).click()
await button(/^Apparence/).click()
await button(/^Style de carte/).click()
await page.waitForTimeout(8000)
await shot('7-fonds')

// Le départ, les boucles, le détail.
await open()
await page.getByPlaceholder(/Chercher un lieu/).click()
await page.getByPlaceholder(/Chercher un lieu/).fill('Annecy')
await page.getByText('Annecy', { exact: true }).first().click()
await page.getByRole('button', { name: 'Trouver', exact: true }).click()
await button(/Démarrer/).waitFor({ timeout: 120_000 })
await page.waitForTimeout(4000)
// L'altitude ne répond pas toujours du premier coup : sans elle, ni profil ni D+.
for (let i = 0; i < 4 && (await button('Relancer').isVisible()); i++) {
  await button('Relancer').click()
  await page.waitForTimeout(25_000)
}
if (await button('Relancer').isVisible()) throw new Error('relief indisponible : à relancer plus tard')
await shot('1-boucles')
await page.locator('.rcard--on').click()
await shot('3-detail')

// La sortie : après deux minutes, dès qu'un virage approche — c'est là que le
// bandeau dit quelque chose. La ligne « Sortie simulée » n'existe pas en vrai.
await button(/Démarrer/).click()
await page.waitForTimeout(120_000)
await page.waitForFunction(
  () => [...document.querySelectorAll('b')].some((b) => /^([6-9]\d|1[01]\d) m$/.test(b.textContent.trim())),
  null,
  { timeout: 400_000, polling: 500 },
)
await page.getByText(/^Sortie simulée/).evaluate((el) => { el.style.visibility = 'hidden' })
await page.screenshot({ path: join(OUT, '2-course.png') })
console.log('2-course.png')

await browser.close()
