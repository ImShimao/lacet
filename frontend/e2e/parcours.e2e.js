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

test('un menu de réglage passe devant les lignes qui suivent', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.launch')).toBeHidden({ timeout: LAUNCH_MS })
  await page.getByRole('button', { name: 'Mon compte', exact: true }).first().click()
  // « Voix » n'existe plus hors de l'app : Thème, suivi de l'accent et de la
  // taille du texte, a lui aussi des lignes sous son menu.
  await page.getByRole('button', { name: "L'app", exact: true }).click()
  await page.getByRole('button', { name: /^Apparence/ }).click()
  await page.getByRole('button', { name: /^Thème/ }).click()

  // Le menu ouvert doit être l'élément qu'on touche au centre de sa première option.
  const option = page.getByRole('option', { name: 'Sombre' })
  await expect(option).toBeVisible()
  const box = await option.boundingBox()
  const topmost = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('[role="option"]')?.textContent ?? null,
    { x: box.x + box.width / 2, y: box.y + box.height / 2 },
  )
  expect(topmost).toContain('Sombre')
})

test("les fonds de carte tiennent sur l'écran, sans défilement latéral", async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.launch')).toBeHidden({ timeout: LAUNCH_MS })
  await page.getByRole('button', { name: 'Mon compte', exact: true }).first().click()
  await page.getByRole('button', { name: "L'app", exact: true }).click()
  await page.getByRole('button', { name: /^Apparence/ }).click()
  await page.getByRole('button', { name: /^Style de carte/ }).click()

  // Six fonds toujours là, deux de plus quand une clé Mapbox est posée — la
  // CI n'en a pas : ce qui compte, c'est que tous tiennent à l'écran.
  await expect(page.locator('.mapsheet__tile').first()).toBeVisible()
  expect(await page.locator('.mapsheet__tile').count()).toBeGreaterThanOrEqual(6)
  for (const tile of await page.locator('.mapsheet__tile').all()) {
    await expect(tile).toBeInViewport()
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})

test("la langue se change dans Apparence, et tout l'écran suit sans recharger", async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.launch')).toBeHidden({ timeout: LAUNCH_MS })
  await page.getByRole('button', { name: 'Mon compte', exact: true }).first().click()
  await page.getByRole('button', { name: "L'app", exact: true }).click()
  await page.getByRole('button', { name: /^Apparence/ }).click()
  await page.getByRole('button', { name: /^Langue/ }).click()
  await page.getByRole('option', { name: 'English' }).click()

  await expect(page.getByRole('button', { name: /^Language/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'My routes', exact: true }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Explore', exact: true }).first()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('en')
})
