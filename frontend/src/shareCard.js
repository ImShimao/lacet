// La sortie en image, pour la partager.
//
// Le partage n'envoyait qu'une ligne de texte — « 8,3 km en 48:10 » —, que
// personne ne regarde dans une conversation. Une sortie se montre : sa trace,
// coloriée par allure, et ses trois chiffres. L'image est dessinée ici, sur
// l'appareil, aux couleurs de l'apparence choisie ; rien ne part ailleurs que
// là où la feuille de partage d'iOS l'envoie.

import { duration, km, lapTime, pace } from './format'
import { IN, LOOP, OUT, getLogo } from './Logo.jsx'
import { bandPaths, sketch } from './routeDraw'
import { paceBands } from './runTrace'
import { paceLabel, speedIn, speedLabel, unitLabel } from './units'

import { t, tn, locale, dec } from './i18n'
import { routeName } from './stepText'
// Le format portrait des réseaux et des messageries : il occupe l'écran d'un
// téléphone sans être rogné.
const W = 1080
const H = 1350

// Les cinq bleus de l'allure, du rapide au lent, et celui du trait : ceux de la
// carte de nuit. Vert, jaune et rouge disent autre chose dans l'app.
const BLUE = '#4c87ff'
const PACES = ['#dbe7ff', '#a4c1ff', BLUE, '#3768cf', '#2a4f9e']
// Le bord de la trace, qui la détache d'une carte ou d'une photo.
const EDGE = '#0a0d11'

/**
 * Le canevas au format voulu (la carte par défaut), ses couleurs (celles de
 * l'apparence choisie) et l'écriture de ses textes : commun à toutes les images.
 */
function painter(canvas, w = W, h = H) {
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  const css = getComputedStyle(document.documentElement)
  const color = (name, fallback) => css.getPropertyValue(name).trim() || fallback
  const family = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif'
  const write = (words, x, y, size, fill, { weight = 600, align = 'left', wide } = {}) => {
    ctx.font = `${weight} ${size}px ${family}`
    ctx.fillStyle = fill
    ctx.textAlign = align
    ctx.fillText(words, x, y, wide)
  }
  return {
    ctx,
    write,
    bg: color('--bg', '#0b0d10'),
    text: color('--text', '#f3f5f7'),
    muted: color('--text-3', '#8b949e'),
    accent: color('--accent', '#2f6bff'),
    line: color('--line', '#2a323b'),
    route: color('--k-sure', BLUE),
  }
}

/**
 * La carte de la sortie : la trace en grand, la distance, trois chiffres.
 * `behind` est ce qui passe derrière : un fond de carte et la trace qui s'y pose
 * (`shareMap.js`), ou une photo, sans `points`, où la trace se fait petite pour la
 * laisser voir. Sans lui, la trace est dessinée seule. `credit` : à qui sont les photos
 * ou le relief du fond, s'il en a. `verdict` : la phrase de l'arrivée, s'il y en a une.
 */
export function drawRunCard(canvas, entry, verdict = null, behind = null) {
  const p = painter(canvas)
  const { ctx, write, route } = p
  const [bg, text, muted] = behind ? (behind.dark ? ['#0e1216', '#ffffff', '#c8d0d9'] : ['#ffffff', '#0e1216', '#45515e']) : [p.bg, p.text, p.muted]
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  if (behind) {
    // L'image couvre tout le cadre, centrée : une photo couchée perd ses côtés, jamais ses proportions.
    const { image, points } = behind
    const [w, h] = [image.naturalWidth ?? image.width, image.naturalHeight ?? image.height]
    const scale = Math.max(W / w, H / h)
    ctx.drawImage(image, (W - w * scale) / 2, (H - h * scale) / 2, w * scale, h * scale)
    // Deux voiles, sous « Lacet » et sous les chiffres : il y passe des noms de rues, ou un ciel blanc.
    // Ils montent en courbe : en ligne droite, une photo claire les montrait comme deux barres noires.
    const veil = (clear, full, y, height) => {
      const fade = ctx.createLinearGradient(0, clear, 0, full)
      for (let s = 0; s <= 1; s += 0.125) fade.addColorStop(s, bg + Math.round(242 * s * s * (3 - 2 * s)).toString(16).padStart(2, '0'))
      ctx.fillStyle = fade
      ctx.fillRect(0, y, W, height)
    }
    veil(320, 40, 0, 320)
    veil(740, 1000, 740, H - 740)
    if (points) {
      paintTrace(ctx, points, behind.paces, 15, route, PACES, true)
      write([behind.credit, '© OpenMapTiles © OpenStreetMap'].filter(Boolean).join(' '), W - 40, H - 28, 22, muted, { weight: 500, align: 'right', wide: W - 80 })
    } else drawTrace(ctx, entry, { x: 712, y: 610, w: 300, h: 300, width: 10, base: route, dot: text, shades: PACES, edge: true })
  } else {
    drawTrace(ctx, entry, { x: 80, y: 150, w: 920, h: 640, width: 14, base: route, dot: text, shades: PACES })
  }
  mark(ctx, 64, 60, 76)
  write('Lacet', 160, 114, 50, text, { weight: 800 })
  const day = new Date(entry.ranAt).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })
  if (!behind) write(day, W - 80, 110, 34, muted, { align: 'right' })

  const distance = entry.actual_distance_m || 0
  const seconds = entry.actual_duration_s || 0
  const bike = entry.sport === 'bike'
  write(km(distance), 72, 1040, 190, text, { weight: 800 })
  const wide = ctx.measureText(km(distance)).width
  write(unitLabel(), 72 + wide + 20, 1040, 72, text, { weight: 700 })

  const figures = [
    [duration(seconds), t('temps')],
    bike
      ? [speedIn(seconds > 0 ? (distance / seconds) * 3.6 : 0).toFixed(1).replace('.', dec()), speedLabel()]
      : [distance > 100 ? pace(seconds / (distance / 1000)) : '—', paceLabel()],
    entry.actual_ascent_m != null && [`+${entry.actual_ascent_m} m`, t('montée')],
  ].filter(Boolean)
  figures.forEach(([value, label], i) => {
    write(value, 80 + i * 320, 1140, 68, text, { weight: 700 })
    write(label, 80 + i * 320, 1186, 34, muted, { weight: 500 })
  })

  write(String(routeName(entry.name) || t('Sortie')).slice(0, 44), 80, 1256, 38, text)
  if (verdict || behind) write((verdict || day).slice(0, behind ? 34 : 52), 80, 1308, 34, muted, { weight: 500 })
  return canvas
}

/** Le fil de Lacet dans son carré, comme l'icône de l'app. */
function mark(ctx, x, y, size) {
  const { ink, line, mark: kind } = getLogo()
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 64, size / 64)
  roundBox(ctx, 0, 0, 64, 64, 15)
  ctx.fillStyle = ink
  ctx.fill()
  ctx.clip()
  ctx.lineCap = 'butt'
  if (kind === 'boucle') stroke(ctx, LOOP, 7.4, line)
  else {
    stroke(ctx, IN, 10.4, line)
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 38.5, 64, 25.5)
    ctx.clip()
    stroke(ctx, OUT, 16, ink)
    ctx.restore()
    stroke(ctx, OUT, 10.4, line)
  }
  ctx.restore()
}

/** Le contour d'un rectangle aux coins ronds. `roundRect` n'existe pas en iOS 15 : aucune image ne s'y faisait. */
function roundBox(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function stroke(ctx, d, width, color) {
  ctx.lineWidth = width
  ctx.strokeStyle = color
  ctx.stroke(new Path2D(d))
}

/**
 * La trace de `entry` dans le cadre `x, y, w, h` : un trait de fond, les
 * tronçons par allure par-dessus quand la trace a ses heures, un point au départ.
 * Rien sans trace.
 */
function drawTrace(ctx, entry, { x, y, w, h, width, base, dot, shades, edge }) {
  const drawn = sketch(entry.track, w, h, width * 2)
  if (!drawn) return
  ctx.save()
  ctx.translate(x, y)
  paintTrace(ctx, drawn.points, paceBands(entry.track, entry.track_t), width, base, shades, edge)
  ctx.fillStyle = dot
  ctx.beginPath()
  ctx.arc(drawn.start[0], drawn.start[1], width * 1.15, 0, 2 * Math.PI)
  ctx.fill()
  if (edge) {
    ctx.lineWidth = width * 0.4
    ctx.strokeStyle = EDGE
    ctx.stroke()
  }
  ctx.restore()
}

/** Un trait de fond, puis chaque tronçon à la couleur de son allure ; sous eux, avec `edge`, un bord sombre. */
function paintTrace(ctx, points, bands, width, base, shades, edge = false) {
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const line = `M${points.map((q) => q.join(' ')).join('L')}`
  if (edge) stroke(ctx, line, width * 1.6, EDGE)
  stroke(ctx, line, width, base)
  for (const part of bands ? bandPaths(points, bands) : []) stroke(ctx, part.d, width, shades[part.band])
}

/** Les chiffres d'une sortie, `[valeur, libellé]`, dans l'ordre où on les lit. */
export function figuresOf(entry) {
  const distance = entry.actual_distance_m || 0
  const seconds = entry.actual_duration_s || 0
  const bike = entry.sport === 'bike'
  return [
    [`${km(distance)} ${unitLabel()}`, t('Distance')],
    bike
      ? [`${speedIn(seconds > 0 ? (distance / seconds) * 3.6 : 0).toFixed(1).replace('.', dec())} ${speedLabel()}`, t('Vitesse')]
      : [distance > 100 ? `${pace(seconds / (distance / 1000))} ${paceLabel()}` : '—', t('Allure')],
    [duration(seconds), t('Temps')],
    ...(entry.actual_ascent_m != null ? [[`${entry.actual_ascent_m} m`, t('Dénivelé +')]] : []),
  ]
}

// Les autocollants : fond transparent, à poser sur une photo dans une story.
// Écrits en blanc avec une ombre douce — on ne sait pas sur quoi ils tomberont,
// et un texte clair sans ombre disparaît sur un ciel. Chacun est rogné à son
// contenu : collé dans Instagram, un grand cadre vide se placerait mal.
const WHITE = '#ffffff'
const SOFT = 'rgba(255, 255, 255, 0.78)'

function sticker(canvas, w, h) {
  const p = painter(canvas, w, h)
  p.ctx.clearRect(0, 0, w, h)
  p.ctx.shadowColor = 'rgba(0, 0, 0, 0.35)'
  p.ctx.shadowBlur = 16
  p.ctx.shadowOffsetY = 2
  return p
}

/** La trace en grand, la distance dessous, puis allure, temps et dénivelé. */
function drawTraceSticker(canvas, entry) {
  const S = 1080
  const { ctx, write } = sticker(canvas, S, 1460)
  drawTrace(ctx, entry, { x: 60, y: 20, w: 960, h: 960, width: 18, base: BLUE, dot: WHITE, shades: PACES })
  const [first, ...rest] = figuresOf(entry)
  write(first[0], S / 2, 1170, 160, WHITE, { weight: 800, align: 'center' })
  write(rest.map(([v]) => v).join('   ·   '), S / 2, 1280, 50, WHITE, { weight: 600, align: 'center' })
  write('Lacet', S / 2, 1400, 44, WHITE, { weight: 800, align: 'center' })
  return canvas
}

/** Les chiffres empilés, libellé au-dessus de chaque valeur. */
function drawFiguresSticker(canvas, entry) {
  const figures = figuresOf(entry)
  const S = 900
  const step = 250
  const { write } = sticker(canvas, S, 120 + figures.length * step + 60)
  figures.forEach(([value, label], i) => {
    const top = 60 + i * step
    write(label, S / 2, top + 50, 40, SOFT, { weight: 600, align: 'center' })
    write(value, S / 2, top + 160, 108, WHITE, { weight: 800, align: 'center' })
  })
  write('Lacet', S / 2, 60 + figures.length * step + 60, 44, WHITE, { weight: 800, align: 'center' })
  return canvas
}

/** Un bandeau sombre, à glisser en bas d'une photo : la trace, la distance, le reste dessous. */
function drawBandSticker(canvas, entry) {
  const [first, ...rest] = figuresOf(entry)
  const S = 1080
  const { ctx, write } = sticker(canvas, S, 320)
  ctx.fillStyle = 'rgba(14, 18, 22, 0.92)'
  roundBox(ctx, 20, 20, S - 40, 280, 56)
  ctx.fill()
  ctx.shadowColor = 'transparent'
  const left = entry.track?.length > 1 ? 330 : 80
  if (left > 80) drawTrace(ctx, entry, { x: 60, y: 45, w: 230, h: 230, width: 10, base: BLUE, dot: WHITE, shades: PACES })
  write(first[0], left, 160, 104, WHITE, { weight: 800 })
  write('Lacet', S - 70, 100, 40, SOFT, { weight: 800, align: 'right' })
  // La plus grande taille qui tient sur la ligne : « 1:46:24 » est plus long que « 48:10 ».
  const words = rest.map(([v]) => v).join('  ·  ')
  write('', 0, 0, 100, SOFT)
  const size = Math.min(48, Math.floor((100 * (S - 70 - left)) / ctx.measureText(words).width))
  write(words, left, 240, size, SOFT)
  return canvas
}

/** Une barre par kilomètre, plus haute quand il a été plus rapide ; la meilleure en blanc, avec son temps. */
function drawSplitsSticker(canvas, entry) {
  const splits = entry.splits
  const S = 1080
  const floor = 760
  const { ctx, write } = sticker(canvas, S, 940)
  write(entry.sport === 'bike' ? t('Temps au kilomètre') : t('Allure au kilomètre'), 50, 90, 56, WHITE, { weight: 800 })
  const times = splits.map((s) => s.seconds)
  const [lo, hi] = [Math.min(...times), Math.max(...times)]
  const step = (S - 100) / splits.length
  const every = splits.length > 24 ? 10 : splits.length > 10 ? 5 : 1
  let best = null
  splits.forEach((s, i) => {
    const high = 480 * (0.35 + 0.65 * ((hi - s.seconds) / (hi - lo || 1)))
    const x = 50 + i * step
    ctx.fillStyle = s.seconds === lo ? WHITE : BLUE
    roundBox(ctx, x + step * 0.12, floor - high, step * 0.76, high, Math.min(18, step * 0.3))
    ctx.fill()
    if (i === 0 || s.km % every === 0) write(String(s.km), x + step / 2, floor + 52, 36, SOFT, { align: 'center' })
    if (s.seconds === lo) best ??= [lapTime(s.seconds), Math.min(S - 110, Math.max(110, x + step / 2)), floor - high - 22]
  })
  write(best[0], best[1], best[2], 52, WHITE, { weight: 800, align: 'center' })
  write('Lacet', 50, 900, 44, WHITE, { weight: 800 })
  return canvas
}

/**
 * Les images qu'on peut partager pour cette sortie. Trois complètes d'abord, qui
 * se lisent seules dans une conversation : avec la carte, sans elle, sur une
 * photo. Puis les autocollants. Ce qui demande la trace ou les temps au kilomètre
 * n'est offert que si la sortie les a gardés. Sans `draw`, l'image attend autre
 * chose que la sortie : `ShareSheet.jsx` la fait quand la carte ou la photo est là.
 */
export function templatesFor(entry) {
  const track = entry.track?.length > 1
  const splits = entry.splits?.length > 1
  return [
    track && { key: 'card', label: t('Carte'), clear: false, hint: t('Les 200 premiers et derniers mètres sont cachés, pour ne pas montrer ta porte.') },
    { key: 'plain', label: t('Sans carte'), clear: false, hint: t('Une image complète, à envoyer telle quelle.'), draw: drawRunCard },
    { key: 'photo', label: t('Photo'), clear: false, hint: t('Ta photo en fond, avec tes chiffres. Elle reste sur ton téléphone.') },
    track && { key: 'trace', label: t('Trace'), clear: true, hint: t('Fond transparent : copie-la, puis colle-la sur une photo de ta story.'), draw: drawTraceSticker },
    { key: 'figures', label: t('Chiffres'), clear: true, hint: t('Fond transparent : tes chiffres, à poser sur une photo.'), draw: drawFiguresSticker },
    { key: 'band', label: t('Bandeau'), clear: true, hint: t('Fond transparent : une ligne à glisser en bas d’une photo.'), draw: drawBandSticker },
    splits && { key: 'splits', label: t('Par km'), clear: true, hint: t('Fond transparent : ton allure à chaque kilomètre.'), draw: drawSplitsSticker },
  ].filter(Boolean)
}

/** Ouvre la feuille de partage d'iOS sur une image `data:image/png`. */
export async function shareDataUrl(url, title) {
  const { shareImage } = await import('./native')
  await shareImage('lacet-sortie.png', url.split(',')[1], title)
}

/** Le bilan d'un mois sur `canvas` : ses boucles, jour par jour, et ses chiffres. `summary` : `monthSummary` ; `cells` : `calendarOf`. */
export function drawMonthCard(canvas, summary, label, cells = []) {
  const { ctx, write, bg, text, muted, route } = painter(canvas)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  mark(ctx, 64, 60, 76)
  write('Lacet', 160, 114, 50, text, { weight: 800 })
  write(label, W - 72, 112, 44, text, { weight: 700, align: 'right' })

  const side = 132
  cells.forEach(({ day, run }, i) => {
    const [x, y] = [78 + (i % 7) * side, 190 + Math.floor(i / 7) * (cells.length > 35 ? 108 : 124)]
    const line = run && (run.track ?? run.geometry)
    if (line?.length > 1) drawTrace(ctx, { track: line }, { x: x + 8, y, w: 116, h: 104, width: 5, base: route, dot: text, shades: [] })
    else if (day) write(String(day), x + side / 2, y + 66, 36, run ? text : muted, { weight: run ? 800 : 500, align: 'center' })
  })

  write(km(summary.distance_m), 72, 1050, 190, text, { weight: 800 })
  const wide = ctx.measureText(km(summary.distance_m)).width
  write(unitLabel(), 72 + wide + 20, 1050, 72, text, { weight: 700 })
  const { active, total } = summary.weeks
  const figures = [
    [String(summary.count), summary.count > 1 ? t('sorties') : t('sortie')],
    summary.ascent_m != null && [`+${Math.round(summary.ascent_m)} m`, t('de montée')],
    summary.longest && [`${km(summary.longest.actual_distance_m, 1)} ${unitLabel()}`, t('la plus longue')],
  ].filter(Boolean)
  figures.forEach(([value, lib], i) => {
    write(value, 80 + i * 320, 1160, 68, text, { weight: 700 })
    write(lib, 80 + i * 320, 1208, 34, muted, { weight: 500 })
  })
  write(tn('{active} semaine sur {total} avec une sortie', '{active} semaines sur {total} avec une sortie', active, { active, total }), 80, 1300, 36, muted, { weight: 500 })
  return canvas
}

/** Dessine le bilan et ouvre la feuille de partage d'iOS. Lève si l'image ne se fait pas. */
export async function shareMonthCard(summary, label, cells) {
  const canvas = drawMonthCard(document.createElement('canvas'), summary, label, cells)
  const base64 = canvas.toDataURL('image/png').split(',')[1]
  const { shareImage } = await import('./native')
  await shareImage('lacet-bilan.png', base64, t('Bilan {label}', { label }))
}
