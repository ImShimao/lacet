import { expect, test } from '@playwright/test'

/**
 * Ce qu'on voit, à taille d'iPhone. Chaque test reprend un défaut déjà vu sur
 * l'écran (le menu passé sous les lignes, la coupure des vignettes, l'allure
 * repliée) : si l'un revient, il casse ici avant le téléphone.
 */

// Le lancement dure 1,5 s, mais la première page d'un Vite à froid, sur la CI,
// arrive bien plus tard : 4 s y ont déjà manqué.
const LAUNCH_MS = 15_000

// L'accueil de première ouverture couvrirait l'app : ces tests regardent ce
// qui vient après, comme un utilisateur qui l'a déjà vu.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('lacet.accueil', 'oui')
    localStorage.setItem('lacet.visite', 'oui')
  })
})

test('le lancement se joue puis disparaît', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.launch')).toBeVisible()
  await expect(page.locator('.launch')).toBeHidden({ timeout: LAUNCH_MS })
})

test("les filtres s'ouvrent depuis l'accueil, et leurs feuilles passent devant", async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.launch')).toBeHidden({ timeout: LAUNCH_MS })
  await page.getByRole('button', { name: 'Explorer' }).first().click()
  await page.locator('.looks button').last().click()
  await page.getByRole('button', { name: /^Ton rythme/ }).last().click()
  // Un vrai toucher : il échoue si la page des filtres reste par-dessus.
  await page.getByRole('button', { name: 'Moins vite' }).click()
  await page.getByRole('button', { name: 'Valider' }).click()
  await expect(page.getByRole('button', { name: /^Ton rythme/ }).last()).toContainText('6:35')
})

test('un thème choisi sur son image change tout de suite', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.launch')).toBeHidden({ timeout: LAUNCH_MS })
  await page.getByRole('button', { name: 'Mon compte', exact: true }).first().click()
  await page.getByRole('button', { name: /^Apparence/ }).click()
  await page.getByRole('radio', { name: 'Clair' }).first().click()
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('light')
  await page.getByRole('radio', { name: 'Sombre' }).click()
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark')
})

test("les fonds de carte tiennent sur l'écran, sans défilement latéral", async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.launch')).toBeHidden({ timeout: LAUNCH_MS })
  await page.getByRole('button', { name: 'Mon compte', exact: true }).first().click()
  await page.getByRole('button', { name: /^Apparence/ }).click()

  // Six fonds toujours là, deux de plus quand une clé Mapbox est posée — la
  // CI n'en a pas : ce qui compte, c'est que tous tiennent dans la largeur.
  await expect(page.locator('.mapsheet__tile').first()).toBeVisible()
  expect(await page.locator('.mapsheet__tile').count()).toBeGreaterThanOrEqual(6)
  for (const tile of await page.locator('.mapsheet__tile').all()) {
    await tile.scrollIntoViewIfNeeded()
    await expect(tile).toBeInViewport({ ratio: 0.95 })
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})

/** La fiche d'un favori sans relief : tout juste plus haute que sa feuille sur un grand iPhone. */
async function openLoop(page) {
  await page.addInitScript(() => {
    const geometry = Array.from({ length: 120 }, (_, i) => [6.129 + Math.cos(i / 19) * 0.01, 45.899 + Math.sin(i / 19) * 0.01])
    const route = { id: 'e2e', name: 'Boucle du lac', sport: 'run', grade: 'A', distance_m: 9000, duration_s: 3500, ascent_m: 40, laps: 1, geometry, surfaces: { asphalt_m: 9000 }, safety: { grade: 'A', exposed_m: 0, crossings: [], protected_share: 0.98, notes: [] } }
    localStorage.setItem('lacet.v1', JSON.stringify({ favorites: [route] }))
  })
  await page.goto('/')
  await expect(page.locator('.launch')).toBeHidden({ timeout: LAUNCH_MS })
  await page.getByRole('button', { name: 'Mes parcours', exact: true }).first().click()
  await page.getByRole('button', { name: /Boucle du lac/ }).first().click()
  await page.getByRole('button', { name: /À l.écart du trafic/ }).click()
  await expect(page.locator('.shell')).toHaveAttribute('data-sheet', 'full')
}
const sheetBody = (page) => page.locator('.side__body')

test("au bas de la fiche d'une boucle, le retour est toujours là", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await openLoop(page)
  // Descendue, la fiche passe par-dessus les boutons de la carte.
  await sheetBody(page).evaluate((el) => el.scrollTo(0, el.scrollHeight))
  await expect(page.locator('.shell')).toHaveAttribute('data-raised', 'true')
  await page.getByRole('button', { name: 'Revenir aux boucles' }).click()
  await expect(page.locator('.shell')).toHaveAttribute('data-sheet', 'peek')
})

test('une fiche courte se lit jusqu’en bas, sans que la feuille monte et redescende', async ({ page }) => {
  await openLoop(page)
  await sheetBody(page).evaluate((el) => el.scrollTo(0, el.scrollHeight))
  // Montée, elle tiendrait entière : son défilement retomberait à zéro.
  await page.waitForTimeout(600)
  const left = await sheetBody(page).evaluate((el) => [el.scrollTop, el.scrollHeight - el.clientHeight - el.scrollTop])
  expect(left[0]).toBeGreaterThan(50)
  expect(left[1]).toBeLessThan(2)
})

test("la langue se change, et tout l'écran suit sans recharger", async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.launch')).toBeHidden({ timeout: LAUNCH_MS })
  await page.getByRole('button', { name: 'Mon compte', exact: true }).first().click()
  await page.getByRole('button', { name: /^Langue/ }).click()
  await page.getByRole('radio', { name: 'English' }).click()

  await expect(page.getByRole('heading', { name: 'Language and units' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'My routes', exact: true }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Explore', exact: true }).first()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('en')
})
