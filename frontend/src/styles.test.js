import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Les bases communes à tous les écrans : neuf tailles de texte, des arrondis
 * comptés, et des couleurs qui se lisent.
 *
 * L'app en était à 46 tailles de texte, dont une sur trois sous 13 px, et 34
 * arrondis (audit du 22 décembre 2026) : chaque écran ajoutait la sienne. Ce
 * test refuse la quarante-septième.
 */

const dir = new URL('./styles/', import.meta.url)
const sheets = readdirSync(dir)
  .filter((name) => /^\d\d-.*\.css$/.test(name))
  .map((name) => [name, readFileSync(new URL(name, dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')])
const base = sheets.find(([name]) => name === '01-base.css')[1]

/** Les règles d'une feuille, à plat : `[sélecteur, corps]`. */
const rules = (css) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => [selector.trim(), body])
// La première règle l'emporte : les suivantes sont celles d'« Augmenter le contraste ».
const tokens = (match) =>
  Object.assign({}, ...rules(base).filter(([s]) => match(s)).map(([, body]) =>
    Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, k, v]) => [k, v.trim()]))).reverse())

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('les bases', () => {
  it('n’écrit le texte qu’aux tailles de l’échelle', () => {
    const stray = sheets.flatMap(([name, css]) =>
      rules(css)
        // Le texte d'un dessin se mesure dans les unités du dessin.
        .filter(([, body]) => !/\bfill:/.test(body))
        .flatMap(([selector, body]) => [...body.matchAll(/font-size:\s*([^;]+)/g)].map(([, size]) => [name, selector, size.trim()]))
        .filter(([, , size]) => !/^var\(--t(13|15|17|20|24|30|38|52|78)\)$|em$|^inherit$/.test(size)),
    )
    expect(stray).toEqual([])
  })

  it('n’arrondit que de cinq façons', () => {
    const stray = sheets.flatMap(([name, css]) =>
      rules(css).flatMap(([selector, body]) =>
        [...body.matchAll(/border-radius:\s*([^;]+)/g)]
          .flatMap(([, v]) => v.split(/\s+/))
          .filter((v) => !/^(var\(--r(-6|-14|-18|-28)?\)|999px|50%|0|inherit|[1-4]px|[\d.]+%)$/.test(v))
          .map((v) => [name, selector, v])),
    )
    expect(stray).toEqual([])
  })

  // En « Framboise », une case choisie avait un fond bleu et un cadre rose : le
  // bleu des dessins et la couleur de l'app dans la même case.
  it('marque ce qui est choisi à la couleur de l’app, jamais au bleu des dessins', () => {
    const mixed = sheets.flatMap(([name, css]) =>
      rules(css)
        .filter(([selector, body]) => /aria-(checked|pressed)='true'\](::after)?(,|$)/m.test(selector) && /--(pic-(on|lace)|k-sure)/.test(body))
        .map(([selector]) => `${name} ${selector}`),
    )
    expect(mixed).toEqual([])
  })

  // iOS 15 ne connaît pas `cqh` et saute la ligne : sans hauteur, « Mon compte » et
  // « Mes parcours » n'y défilaient plus.
  it('donne à chaque hauteur en cqh son repli en vh, pour iOS 15', () => {
    const alone = sheets.flatMap(([name, css]) =>
      rules(css).flatMap(([selector, body]) => {
        const lines = body.split(';').map((line) => line.trim())
        return lines
          .filter((line, i) => /^[a-z].*cqh/.test(line) && lines[i - 1] !== line.replaceAll('cqh', 'vh'))
          .map((line) => `${name} ${selector} ${line}`)
      }),
    )
    expect(alone).toEqual([])
  })

  // Avec `env()` ou `var()` dans la même ligne, iOS 15 ne la saute plus : il la garde, et
  // perd la hauteur. La fiche d'une boucle prenait celle de son contenu : elle ne défilait pas.
  it('ne met jamais cqh dans la même ligne que env() ou var()', () => {
    const lost = sheets.flatMap(([name, css]) =>
      rules(css).flatMap(([selector, body]) =>
        body.split(';').filter((line) => /^\s*[a-z][\w-]*:.*\dcq[hw]/s.test(line) && /(env|var)\(/.test(line)).map((line) => `${name} ${selector} ${line.trim()}`),
      ),
    )
    expect(lost).toEqual([])
  })

  // Avant iOS 16.2, un fond en `color-mix` disparaît, mais un dessin, lui, devient noir.
  it('ne remplit aucun dessin avec color-mix', () => {
    const black = sheets.flatMap(([name, css]) => rules(css).filter(([, body]) => /(^|[\s;])(fill|stroke):\s*color-mix/.test(body)).map(([selector]) => `${name} ${selector}`))
    expect(black).toEqual([])
  })

  // Glissée vers le bord, une vignette dépassait du coin arrondi, sur la carte.
  it('garde les vignettes de boucles dans l’arrondi du panneau', () => {
    const all = sheets.flatMap(([, css]) => rules(css))
    const of = (selector) => all.filter(([s]) => s === selector).map(([, body]) => body).join('')
    expect(of('.shell[data-results] .side')).toMatch(/overflow:\s*hidden/)
    expect(of('.cards')).toMatch(/[^-]mask-image:/)
  })

  // « Pause » et le SOS descendaient là où un doigt qui glisse quitte l'app.
  it('tient les boutons de course au-dessus de la barre du bas de l’iPhone', () => {
    const paddings = sheets.flatMap(([, css]) => rules(css).filter(([s]) => s === '.live').map(([, body]) => /padding:([^;]+)/.exec(body)[1]))
    expect(paddings).toHaveLength(2)
    for (const padding of paddings) expect(padding).toContain('env(safe-area-inset-bottom)')
  })

  const dark = tokens((s) => s === ':root')
  const themes = { sombre: dark, clair: { ...dark, ...tokens((s) => s === ":root[data-theme='light']") } }
  for (const [name, theme] of Object.entries(themes)) {
    it(`se lit en ${name} : 4,5 de contraste au moins sur chaque surface`, () => {
      for (const surface of ['--surface', '--surface-2', '--surface-3'])
        for (const ink of ['--text', '--text-2', '--text-3', '--safe', '--caution', '--risk'])
          expect(contrast(theme[ink], theme[surface]), `${ink} sur ${surface}`).toBeGreaterThanOrEqual(4.5)
    })

    it(`garde ses boutons lisibles en ${name}, dans les quatre couleurs`, () => {
      for (const accent of ['blue', 'violet', 'rose', 'green']) {
        const own = tokens((s) => s.split(',').some((part) => part.trim() === `[data-accent='${accent}']`))
        const light = tokens((s) => s.includes(`[data-theme='light'][data-accent='${accent}']`))
        const fill = (name === 'clair' ? { ...own, ...light } : own)['--accent']
        expect(contrast('#ffffff', fill), accent).toBeGreaterThanOrEqual(4.5)
        const ink = own[name === 'clair' ? '--accent-deep' : '--accent-light']
        expect(contrast(ink, theme['--surface-2']), `${accent} en texte`).toBeGreaterThanOrEqual(4.5)
      }
    })
  }
})
