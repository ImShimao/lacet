/**
 * Les icônes de l'app et son écran de lancement, tirés du dessin même de l'app
 * (`src/Logo.jsx`, `src/logos.js`) : une seule marque, jamais deux tracés à
 * tenir d'accord.
 *
 * L'icône remplit son carré : iOS arrondit lui-même les coins. L'écran de
 * lancement est noir uni — iOS le fige à la compilation, alors que le logo se
 * choisit ; l'ouverture (`src/Launch.jsx`) le trace juste après.
 *
 *     npm run icons
 */

import { mkdirSync, rmSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const { default: Logo } = await vite.ssrLoadModule('/src/Logo.jsx')
const { INK, LOGOS } = await vite.ssrLoadModule('/src/logos.js')
const browser = await chromium.launch()

async function draw(path, size, html) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<style>body{margin:0;background:${INK}}svg{display:block}</style>${html}`)
  await page.screenshot({ path })
  await page.close()
  console.log(`  ${path}  (${size}×${size})`)
}
const logo = (logo, size) => renderToStaticMarkup(createElement(Logo, { logo, size }))

rmSync('resources/logos', { recursive: true, force: true })
mkdirSync('resources/logos', { recursive: true })
await draw('resources/icon.png', 1024, logo(LOGOS[0], 1024))
await draw('resources/icon-192.png', 192, logo(LOGOS[0], 192)) // la source SideStore
await draw('../docs/images/icone.png', 208, logo(LOGOS[0], 208)) // le README
for (const choice of LOGOS.slice(1)) await draw(`resources/logos/${choice.key}.png`, 1024, logo(choice, 1024))
for (const name of ['splash', 'splash-dark']) await draw(`resources/${name}.png`, 2732, '')

await browser.close()
await vite.close()
