import { expect, test } from '@playwright/test'

/**
 * Ce qu'on voit, à taille d'iPhone. Chaque test reprend un défaut déjà vu sur
 * l'écran (le menu passé sous les lignes, la coupure des vignettes, l'allure
 * repliée) : si l'un revient, il casse ici avant le téléphone.
 */

// Le lancement dure 3 s, mais la première page d'un Vite à froid, sur la CI,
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

  await expect(page.locator('.mapsheet__tile')).toHaveCount(8)
  for (const tile of await page.locator('.mapsheet__tile').all()) {
    await tile.scrollIntoViewIfNeeded()
    await expect(tile).toBeInViewport({ ratio: 0.95 })
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})

test("la phrase d'un fond de carte ne passe pas sous les vignettes, même sur trois lignes", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('lacet.v1', JSON.stringify({ language: 'de', mapStyle: 'plan' })))
  await page.goto('/')
  await expect(page.locator('.launch')).toBeHidden({ timeout: LAUNCH_MS })
  await page.getByRole('button', { name: 'Basiskarte und Ebenen' }).click()
  const { lines, gap } = await page.locator('.mapsheet__desc').evaluate((phrase) => {
    const text = document.createRange()
    text.selectNodeContents(phrase)
    const { height, bottom } = text.getBoundingClientRect()
    return {
      lines: Math.round(height / parseFloat(getComputedStyle(phrase).lineHeight)),
      gap: document.querySelector('.mapsheet__grid').getBoundingClientRect().top - bottom,
    }
  })
  expect(lines).toBe(3)
  expect(gap).toBeGreaterThanOrEqual(0)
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

/** Les couleurs d'une capture, sans doublon. */
const coloursIn = (page, shot) => page.evaluate(async (png) => {
  const image = new Image()
  image.src = `data:image/png;base64,${png}`
  await image.decode()
  const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')
  ctx.drawImage(image, 0, 0)
  const { data } = ctx.getImageData(0, 0, image.width, image.height)
  return [...new Set(Array.from({ length: data.length / 4 }, (_, i) => `rgb(${data.slice(i * 4, i * 4 + 3).join(', ')})`))]
}, shot.toString('base64'))

test("au bas de la fiche d'une boucle, le retour est toujours là", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await openLoop(page)
  // Descendue, la fiche passe par-dessus les boutons de la carte.
  await sheetBody(page).evaluate((el) => el.scrollTo(0, el.scrollHeight))
  await expect(page.locator('.shell')).toHaveAttribute('data-raised', 'true')
  // Elle finit de monter : manqué en route, le bouton serait cherché en défilant, et la fiche redescendrait.
  await page.locator('.side').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)).then(() => {}))
  await page.getByRole('button', { name: 'Revenir aux boucles' }).click()
  await expect(page.locator('.shell')).toHaveAttribute('data-sheet', 'peek')
})

test('une fiche courte se lit jusqu’en bas, sans que la feuille monte et redescende', async ({ page }) => {
  // Écran haut : montée, la fiche y tiendrait entière, et son défilement retomberait à zéro.
  await page.setViewportSize({ width: 390, height: 900 })
  await openLoop(page)
  await sheetBody(page).evaluate((el) => el.scrollTo(0, el.scrollHeight))
  await page.waitForTimeout(600)
  await expect(page.locator('.shell')).not.toHaveAttribute('data-raised')
  const left = await sheetBody(page).evaluate((el) => [el.scrollTop, el.scrollHeight - el.clientHeight - el.scrollTop])
  expect(left[0]).toBeGreaterThan(50)
  expect(left[1]).toBeLessThan(2)
})

test('le doigt sur le relief efface la fiche, et la carte se voit derrière', async ({ page, context }) => {
  // La refonte du 23 décembre 2026 l'avait perdu : le point courait toujours sur le
  // tracé, mais caché sous la fiche. Écran bas, pour que la fiche monte en défilant.
  await page.setViewportSize({ width: 390, height: 600 })
  await openLoop(page)
  // La carte finit de cadrer la boucle ; le repère du départ dit où elle est.
  await page.waitForTimeout(1200)
  const pinY = async () => Math.round((await page.locator('.pin').boundingBox()).y)
  const home = await pinY()
  const chart = page.locator('.strip__svg')
  await chart.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await expect(page.locator('.shell')).toHaveAttribute('data-raised', 'true')
  await page.waitForTimeout(700)
  const box = await chart.boundingBox()
  const cdp = await context.newCDPSession(page)
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + box.width * x, y: box.y + y }] })
  await touch('touchStart', 0.2, 20)
  // Un pouce qui suit une ligne dérive vers le bas : la fiche ne doit pas partir avec lui.
  for (const [x, y] of [[0.3, 30], [0.5, 60], [0.7, 80]]) await touch('touchMove', x, y)
  await expect(page.locator('.side')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(page.locator('.sheet__head')).toHaveCSS('opacity', '0')
  await expect(page.locator('.strip')).toHaveCSS('opacity', '1')
  await expect(page.locator('.shell')).not.toHaveAttribute('data-dragging')

  await touch('touchEnd')
  await expect(page.locator('.sheet__head')).toHaveCSS('opacity', '1')
  await expect(page.locator('.shell')).toHaveAttribute('data-sheet', 'full')

  // Même après trois touchers de suite, la fiche redescendue rend la carte d'avant.
  for (let i = 0; i < 3; i += 1) {
    await touch('touchStart', 0.4, 30)
    await page.waitForTimeout(80)
    await touch('touchEnd')
  }
  await sheetBody(page).evaluate((el) => { el.scrollTop = 0 })
  // Une fois arrêtée : en route, elle passe par la bonne place sans y rester.
  await page.waitForTimeout(1200)
  expect(await pinY()).toBe(home)
})

test('tirée vers le haut, la petite fiche ne laisse pas voir la carte sous elle', async ({ page, context }) => {
  // Filmé sur un iPhone le 26 décembre 2026 : la fiche suivait le doigt, et une bande
  // de carte paraissait entre elle et le bas de l'écran.
  await openLoop(page)
  await page.getByRole('button', { name: 'Revenir aux boucles' }).click()
  await expect(page.locator('.shell')).toHaveAttribute('data-sheet', 'peek')
  // Du rouge à la place de la carte : sans réseau, son fond a la couleur de la fiche.
  await page.addStyleTag({ content: '.stage { background: red } .map { visibility: hidden }' })
  const title = await page.locator('.loop__title').boundingBox()
  const cdp = await context.newCDPSession(page)
  const touch = (type, up) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x: title.x + 30, y: title.y + 10 - up }] })
  await touch('touchStart', 0)
  for (const up of [30, 90, 200]) await touch('touchMove', up)

  for (const theme of ['light', 'dark']) {
    await page.evaluate((name) => { document.documentElement.dataset.theme = name }, theme)
    const strip = await page.screenshot({ clip: { x: 0, y: 824, width: 390, height: 20 } })
    expect(await coloursIn(page, strip)).toEqual([await page.locator('.side').evaluate((el) => getComputedStyle(el).backgroundColor)])
  }
  // Toujours sous le doigt : lâchée, la fiche serait revenue en place toute seule.
  await expect(page.locator('.shell')).toHaveAttribute('data-dragging')
})

test('le doigt qui monte depuis les vignettes ouvre aussi la fiche', async ({ page, context }) => {
  // Vu sur un vrai écran le 26 décembre 2026 : la rangée défile de côté, et le système
  // prenait pour lui le doigt qui montait. La fiche ne suivait pas.
  await openLoop(page)
  await page.getByRole('button', { name: 'Revenir aux boucles' }).click()
  await expect(page.locator('.shell')).toHaveAttribute('data-sheet', 'peek')
  const card = await page.locator('.rcard').first().boundingBox()
  const cdp = await context.newCDPSession(page)
  const touch = (type, up) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: card.x + 40, y: card.y + 30 - up }] })
  await touch('touchStart', 0)
  for (const up of [10, 30, 60, 100, 150]) await touch('touchMove', up)
  await touch('touchEnd')
  await expect(page.locator('.shell')).toHaveAttribute('data-sheet', 'full')
})

test('sur la petite fiche, le relief suit le doigt de côté, et le doigt qui monte ouvre la fiche', async ({ page, context }) => {
  // Un testeur cherchait ce geste ici : il n'existait que dans la fiche complète.
  // Deux gestes de suite : sans carte graphique, GitHub y passait ses trente secondes.
  test.slow()
  await openLoop(page)
  await page.getByRole('button', { name: 'Revenir aux boucles' }).click()
  await expect(page.locator('.shell')).toHaveAttribute('data-sheet', 'peek')
  await page.waitForTimeout(600)
  const strip = await page.locator('.ministrip').boundingBox()
  const cdp = await context.newCDPSession(page)
  const touch = (type, dx, up) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: strip.x + 80 + dx, y: strip.y + 20 - up }] })
  await touch('touchStart', 0, 0)
  // Le pouce dérive vers le haut en route : la fiche ne doit pas s'ouvrir sous lui.
  for (const [dx, up] of [[15, 2], [60, 10], [120, 60], [40, 110]]) await touch('touchMove', dx, up)
  await expect(page.locator('.ministrip p')).toContainText('km')
  await expect(page.locator('.shell')).not.toHaveAttribute('data-dragging')
  await touch('touchEnd')
  await expect(page.locator('.ministrip p')).toHaveCount(0)
  await expect(page.locator('.shell')).toHaveAttribute('data-sheet', 'peek')

  await touch('touchStart', 0, 0)
  for (const up of [10, 30, 60, 100, 150]) await touch('touchMove', 0, up)
  await touch('touchEnd')
  await expect(page.locator('.shell')).toHaveAttribute('data-sheet', 'full')
})

// Une tuile d'altitude, plate, à 500 m.
const FLAT_TILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAQAAAAEAAQMAAABmvDolAAAAA1BMVEWB9AA3XWjUAAAAH0lEQVR42u3BAQ0AAADCoPdPbQ43oAAAAAAAAAAAvg0hAAABYOSdlwAAAABJRU5ErkJggg==', 'base64')

test("le survol 3D n'attend pas la puce graphique à chaque image", async ({ page }) => {
  // MapLibre lui redemandait, image après image et pour chaque repère, si une colline le
  // cachait : 12 images par seconde sur une tablette, contre 32 sans.
  test.slow() // Le relief se dessine sans carte graphique, sur GitHub.
  let tiles = 0
  await page.route(/elevation-tiles/, (route) => {
    tiles += 1
    return route.fulfill({ contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: FLAT_TILE })
  })
  await page.addInitScript(() => {
    window.reads = 0
    const read = WebGL2RenderingContext.prototype.readPixels
    WebGL2RenderingContext.prototype.readPixels = function (...args) {
      window.reads += 1
      return read.apply(this, args)
    }
  })
  await openLoop(page)
  await page.getByRole('button', { name: '3D Survol' }).click()
  await expect(page.locator('.flypin')).toBeVisible()
  // La caméra descend sur le départ, puis suit le point.
  await expect(page.locator('[data-km]')).not.toHaveText('0,0', { timeout: 15_000 })
  expect(tiles).toBeGreaterThan(0)
  const before = await page.evaluate(() => window.reads)
  await page.waitForTimeout(1500)
  expect(await page.evaluate(() => window.reads)).toBe(before)
})

test.describe('en vue « Orbite »', () => {
  // Un pixel par point : sans carte graphique, sur GitHub, la carte se calcule pixel à pixel.
  test.use({ deviceScaleFactor: 1 })

  test('la boucle remplit le cadre du survol', async ({ page }) => {
    // La marge laissée au tableau comptait deux fois : la boucle y tenait dans un timbre-poste, large de 20 px.
    test.slow()
    // Ni relief ni fond de carte, qui ne changent rien au cadrage. Avec eux, quatre mesures
    // dépassaient parfois quarante secondes sur GitHub : la version 1.1.87 y est restée bloquée.
    // Une altitude qui manque, et l'app vole à plat.
    await page.route(/elevation-tiles/, (route) => route.abort())
    await page.route(/openfreemap\.org/, (route) => (route.request().url().includes('/styles/') ? route.fulfill({ json: { version: 8, sources: {}, layers: [] } }) : route.abort()))
    await openLoop(page)
    await page.getByRole('button', { name: '3D Survol' }).click()
    await page.getByRole('button', { name: 'Orbite' }).click()
    await page.getByRole('button', { name: 'Pause' }).click()
    const at = async (share) => {
      await page.locator('[data-seek]').fill(String(share))
      await page.waitForTimeout(300)
      return (await page.locator('.flypin').boundingBox()).x
    }
    await expect(async () => {
      // La caméra a pu tourner avant « Pause » : de deux diamètres en croix, l'un au moins traverse l'écran.
      const [a, b, c, d] = [await at(0), await at(250), await at(500), await at(750)]
      const width = Math.max(Math.abs(a - c), Math.abs(b - d))
      expect(width).toBeGreaterThan(120)
      expect(width).toBeLessThan(330)
    }).toPass({ timeout: 40_000 })
  })
})

/** Une sortie enregistrée, ouverte depuis « Mes parcours ». */
async function openRun(page) {
  await page.addInitScript(() => {
    const track = Array.from({ length: 60 }, (_, i) => [6.129 + Math.cos(i / 9) * 0.01, 45.899 + Math.sin(i / 9) * 0.01])
    localStorage.setItem('lacet.v1', JSON.stringify({ history: [{ ranAt: new Date().toISOString(), name: 'Boucle du lac', sport: 'run', actual_distance_m: 9000, actual_duration_s: 3500, track }] }))
  })
  await page.goto('/')
  const routes = page.getByRole('button', { name: 'Mes parcours', exact: true }).first()
  await expect(routes).toBeVisible({ timeout: LAUNCH_MS })
  // Les sorties ne se listent que dans l'app installée. Dit une fois l'écran là : en se
  // chargeant, Capacitor efface ce qu'on aurait posé avant lui.
  await page.evaluate(() => { window.Capacitor = { ...window.Capacitor, isNativePlatform: () => true } })
  await routes.click()
  await page.getByRole('button', { name: /Boucle du lac/ }).first().click()
  await expect(page.locator('.rundet')).toBeVisible()
}

test("la fiche d'une sortie garde ses coins ronds", async ({ page }) => {
  // Son en-tête, opaque pour rester lisible en défilant, dépassait de l'arrondi.
  await openRun(page)
  // Du rouge derrière la fiche : ce qui dépasse de l'arrondi le cache.
  await page.addStyleTag({ content: '.stage { background: red } .map { visibility: hidden }' })
  await page.waitForTimeout(400)
  const head = await page.locator('.rundet__head').boundingBox()
  const corner = await page.screenshot({ clip: { x: head.x, y: head.y + 1, width: 2, height: 1 } })
  const surface = await page.locator('.side').evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(await coloursIn(page, corner)).not.toContain(surface)
})

// Un ciel tout blanc : la photo sur laquelle des mots blancs se lisent le moins.
const SKY = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mP4//8/AAX+Av4zEpUUAAAAAElFTkSuQmCC', 'base64')

test("une sortie se partage sans carte, ou sur une photo où tout se lit", async ({ page }) => {
  // Un iPhone resté en iOS 15 ne sait pas arrondir un rectangle : aucune image ne s'y faisait.
  await page.addInitScript(() => { delete CanvasRenderingContext2D.prototype.roundRect })
  await page.setViewportSize({ width: 375, height: 667 })
  await openRun(page)
  await page.getByRole('button', { name: /^Partager la sortie/ }).first().click()
  const sheet = page.getByRole('dialog', { name: 'Partager la sortie' })
  await sheet.getByRole('radio', { name: 'Sans carte' }).click()
  // Sur un iPhone SE, le haut de l'image se perdait sous le titre.
  await expect(sheet.getByAltText('Aperçu : Sans carte')).toBeInViewport({ ratio: 0.99 })

  const chooser = page.waitForEvent('filechooser')
  await sheet.getByRole('radio', { name: 'Photo' }).click()
  await (await chooser).setFiles({ name: 'ciel.png', mimeType: 'image/png', buffer: SKY })
  const image = sheet.getByAltText('Aperçu : Photo')
  await expect(image).toBeVisible()
  const grey = await image.evaluate((img) => {
    const ctx = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight }).getContext('2d')
    ctx.drawImage(img, 0, 0)
    const at = (x, y) => Math.max(...ctx.getImageData(x, y, 1, 1).data.slice(0, 3))
    return { sky: at(540, 500), besideLogo: at(320, 98), besideFigures: at(900, 1130) }
  })
  expect(grey.sky).toBe(255)
  // Du blanc sur un gris de 118 au plus : 4,5 pour 1.
  expect(grey.besideLogo).toBeLessThan(118)
  expect(grey.besideFigures).toBeLessThan(118)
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

test('les boutons de la carte ne passent jamais sous le panneau', async ({ page, context }) => {
  // L'encoche descend la colonne, et un panneau haut monte vers elle : sur un
  // iPhone 14 Pro, « 3D » passait dessous devant les boucles (25 décembre 2026).
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 50, bottom: 34 } })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await expect(page.locator('.launch')).toBeHidden({ timeout: LAUNCH_MS })
  await page.getByRole('button', { name: 'Explorer' }).first().click()
  const boxes = (selector) => page.locator(selector).evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON()).filter((r) => r.height))
  // À 700, il ne reste pas la place d'un bouton : la colonne s'efface en entier, au
  // lieu de s'écraser sur le bord du panneau.
  for (const height of [500, 560, 620, 700]) {
    await page.locator('.side').evaluate((el, px) => { el.style.cssText = `height: ${px}px; max-height: none` }, height)
    await expect(async () => {
      const [side] = await boxes('.side')
      const tools = await boxes('.stage__tools .tool')
      expect(tools.length).toBeGreaterThanOrEqual(3)
      for (const tool of tools) expect(tool.bottom).toBeLessThanOrEqual(side.top)
    }).toPass({ timeout: 3000 })
  }
})

test('devant les boucles, les boutons de la carte ne couvrent pas la barre du haut', async ({ page }) => {
  // Un panneau haut les rangeait sur deux colonnes : la seconde cachait l'icône des
  // filtres sur un iPhone SE.
  await page.setViewportSize({ width: 375, height: 667 })
  await openLoop(page)
  await page.getByRole('button', { name: 'Revenir aux boucles' }).click()
  await expect(page.locator('.shell')).toHaveAttribute('data-sheet', 'peek')
  const boxes = (selector) => page.locator(selector).evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON()).filter((r) => r.height && r.width))
  for (const height of [360, 440, 500, 540]) {
    await page.locator('.side').evaluate((el, px) => { el.style.cssText = `height: ${px}px; max-height: none` }, height)
    await expect(async () => {
      const [side] = await boxes('.side')
      const [bar] = await boxes('.stage__top--results')
      const tools = await boxes('.stage__tools .tool')
      const [rail] = await boxes('.stage__tools')
      expect(tools.length).toBeGreaterThanOrEqual(1)
      for (const tool of tools) {
        expect(tool.bottom).toBeLessThanOrEqual(side.top)
        expect(tool.left).toBeGreaterThanOrEqual(bar.right)
        expect(tool.right).toBeLessThanOrEqual(rail.right)
      }
    }).toPass({ timeout: 3000 })
  }
})
