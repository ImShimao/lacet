/**
 * La page d'une boucle reçue par un lien (`loopLink.js`) : la carte, la distance,
 * la note, et le fichier pour sa montre. Elle vit sur le site, pour qui n'a pas
 * l'app ; ses textes sont ici, les dictionnaires de l'app pèseraient plus que la carte.
 */
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { buildGpx } from './engine/gpx'
import { readLoop } from './loopLink'
import { loadOptions, styleByKey } from './mapStyles'
import './loopPage.css'

// Titre, à pied, à vélo, sous la note, bouton, le site, départ caché, la note est
// une estimation, lien coupé : son titre et quoi faire.
const WORDS = {
  fr: ['Un parcours pour toi', 'en courant', 'à vélo', 'sécurité', 'Télécharger pour ma montre', 'Découvrir Lacet', 'Le départ exact est caché.', 'La note est une estimation, tirée de la carte.', 'Ce lien est incomplet', 'Demande à la personne de te le renvoyer.'],
  en: ['A route for you', 'running', 'cycling', 'safety', 'Download for my watch', 'Discover Lacet', 'The exact start is hidden.', 'The grade is an estimate, based on the map.', 'This link is incomplete', 'Ask the person to send it again.'],
  de: ['Eine Strecke für dich', 'laufend', 'mit dem Rad', 'Sicherheit', 'Für meine Uhr laden', 'Lacet entdecken', 'Der genaue Start ist verborgen.', 'Die Note ist eine Schätzung anhand der Karte.', 'Dieser Link ist unvollständig', 'Bitte die Person, ihn noch einmal zu schicken.'],
  es: ['Un recorrido para ti', 'corriendo', 'en bici', 'seguridad', 'Descargar para mi reloj', 'Descubrir Lacet', 'La salida exacta está oculta.', 'La nota es una estimación, según el mapa.', 'Este enlace está incompleto', 'Pide a la persona que te lo envíe otra vez.'],
  it: ['Un percorso per te', 'di corsa', 'in bici', 'sicurezza', 'Scarica per il mio orologio', 'Scopri Lacet', 'La partenza esatta è nascosta.', 'Il voto è una stima, basata sulla mappa.', 'Questo link è incompleto', 'Chiedi alla persona di inviartelo di nuovo.'],
  pt: ['Um percurso para ti', 'a correr', 'de bicicleta', 'segurança', 'Transferir para o meu relógio', 'Descobrir a Lacet', 'A partida exata está escondida.', 'A nota é uma estimativa, com base no mapa.', 'Esta ligação está incompleta', 'Pede à pessoa que a envie outra vez.'],
  nl: ['Een route voor jou', 'hardlopend', 'met de fiets', 'veiligheid', 'Downloaden voor mijn horloge', 'Ontdek Lacet', 'Het precieze startpunt is verborgen.', 'De score is een schatting op basis van de kaart.', 'Deze link is onvolledig', 'Vraag de persoon om hem opnieuw te sturen.'],
}

const locale = navigator.languages?.find((l) => WORDS[l.slice(0, 2)]) ?? 'en'
const lang = locale.slice(0, 2)
const [title, running, cycling, safety, download, discover, hiddenStart, estimate, broken, askAgain] = WORDS[lang]
const miles = /-(US|GB)$/i.test(locale)

const el = (tag, className, ...children) => {
  const node = document.createElement(tag)
  if (className) node.className = className
  node.append(...children)
  return node
}

const minutes = (s) => {
  const m = Math.round(s / 60)
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`
}

/** Le fichier, fabriqué dans la page. */
function save(loop) {
  const link = el('a')
  link.href = URL.createObjectURL(new Blob([buildGpx('Lacet', loop.line, null, loop.sport)], { type: 'application/gpx+xml' }))
  link.download = 'lacet.gpx'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

function more() {
  const link = el('a', 'more', discover)
  link.href = lang === 'fr' ? '/' : `/${lang}/`
  return link
}

function draw(loop) {
  const far = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(loop.distanceM / (miles ? 1609.344 : 1000))
  const figures = el('div', 'figures', el('div', 'big', el('b', '', far), el('span', '', miles ? 'mi' : 'km')))
  if (loop.durationS) figures.append(el('div', '', el('b', '', minutes(loop.durationS)), el('span', '', loop.sport === 'bike' ? cycling : running)))
  if (loop.grade) figures.append(el('div', '', el('b', `grade ${loop.grade}`, loop.grade), el('span', '', safety)))
  const button = el('button', 'go', download)
  button.onclick = () => save(loop)
  const notes = [loop.hidden && hiddenStart, loop.grade && estimate].filter(Boolean).join(' ')
  document.getElementById('panel').replaceChildren(el('h1', '', title), figures, ...(notes ? [el('p', '', notes)] : []), button, more())
}

let map = null
function show(loop) {
  const light = matchMedia('(prefers-color-scheme: light)').matches
  const entry = styleByKey(light ? 'light' : 'dark')
  const { line } = loop
  map?.remove()
  map = new maplibregl.Map({
    container: 'map',
    bounds: line.reduce((b, p) => b.extend(p), new maplibregl.LngLatBounds(line[0], line[0])),
    fitBoundsOptions: { padding: { top: 76, bottom: 62, left: 32, right: 32 }, maxZoom: 16 },
    attributionControl: false,
  })
  map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left')
  map.setStyle(entry.style, loadOptions(entry))
  // Repliés derrière leur « i » : dépliés, les crédits couvraient le parcours sur un petit téléphone.
  map.once('idle', () => document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'))
  map.on('style.load', () => {
    map.addSource('loop', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } } })
    const trace = { type: 'line', source: 'loop', layout: { 'line-cap': 'round', 'line-join': 'round' } }
    map.addLayer({ ...trace, id: 'loop-edge', paint: { 'line-width': 9, 'line-color': light ? '#fff' : '#0b0d10' } })
    map.addLayer({ ...trace, id: 'loop', paint: { 'line-width': 5.5, 'line-color': light ? '#1e63ea' : '#4c86ff' } })
  })
}

function open() {
  const loop = readLoop(location.hash)
  document.documentElement.lang = lang
  document.title = `${title} · Lacet`
  if (!loop) {
    // Un bon lien, puis un lien coupé dans le même onglet : l'ancienne carte restait derrière.
    map?.remove()
    map = null
    document.getElementById('panel').replaceChildren(el('h1', '', broken), el('p', '', askAgain), more())
    return
  }
  draw(loop)
  show(loop)
}

// Un second lien ouvert dans le même onglet ne recharge pas la page.
addEventListener('hashchange', open)
open()
