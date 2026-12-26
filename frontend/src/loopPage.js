/**
 * La page d'une boucle reçue par un lien (`loopLink.js`) : la carte, la distance,
 * l'allure, la note, et le fichier pour sa montre. Elle vit sur le site, pour qui
 * n'a pas l'app ; ses textes sont ici, les dictionnaires de l'app pèseraient plus
 * que la carte.
 */
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { buildGpx } from './engine/gpx'
import { readLoop } from './loopLink'
import { loadOptions, styleByKey } from './mapStyles'
import './loopPage.css'

// Titre, à pied, à vélo, sous l'allure (en km, en miles), bouton, le site, à côté de
// la note, départ caché, lien coupé : son titre et quoi faire ; pour qui a l'app.
const WORDS = {
  fr: ['Un parcours pour toi', 'en courant', 'à vélo', 'par km', 'par mile', 'Télécharger pour ma montre', 'Découvrir Lacet', 'Sécurité estimée d’après la carte.', 'Le départ exact est caché.', 'Ce lien est incomplet', 'Demande à la personne de te le renvoyer.', 'J’ai l’app : ouvrir dans Lacet'],
  en: ['A route for you', 'running', 'cycling', 'per km', 'per mile', 'Download for my watch', 'Discover Lacet', 'Safety estimated from the map.', 'The exact start is hidden.', 'This link is incomplete', 'Ask the person to send it again.', 'I have the app: open in Lacet'],
  de: ['Eine Strecke für dich', 'laufend', 'mit dem Rad', 'pro km', 'pro Meile', 'Für meine Uhr laden', 'Lacet entdecken', 'Sicherheit anhand der Karte geschätzt.', 'Der genaue Start ist verborgen.', 'Dieser Link ist unvollständig', 'Bitte die Person, ihn noch einmal zu schicken.', 'Ich habe die App: in Lacet öffnen'],
  es: ['Un recorrido para ti', 'corriendo', 'en bici', 'por km', 'por milla', 'Descargar para mi reloj', 'Descubrir Lacet', 'Seguridad estimada según el mapa.', 'La salida exacta está oculta.', 'Este enlace está incompleto', 'Pide a la persona que te lo envíe otra vez.', 'Tengo la app: abrir en Lacet'],
  it: ['Un percorso per te', 'di corsa', 'in bici', 'al km', 'per miglio', 'Scarica per il mio orologio', 'Scopri Lacet', 'Sicurezza stimata in base alla mappa.', 'La partenza esatta è nascosta.', 'Questo link è incompleto', 'Chiedi alla persona di inviartelo di nuovo.', 'Ho l’app: apri in Lacet'],
  pt: ['Um percurso para ti', 'a correr', 'de bicicleta', 'por km', 'por milha', 'Transferir para o meu relógio', 'Descobrir a Lacet', 'Segurança estimada com base no mapa.', 'A partida exata está escondida.', 'Esta ligação está incompleta', 'Pede à pessoa que a envie outra vez.', 'Tenho a app: abrir na Lacet'],
  nl: ['Een route voor jou', 'hardlopend', 'met de fiets', 'per km', 'per mijl', 'Downloaden voor mijn horloge', 'Ontdek Lacet', 'Veiligheid geschat op basis van de kaart.', 'Het precieze startpunt is verborgen.', 'Deze link is onvolledig', 'Vraag de persoon om hem opnieuw te sturen.', 'Ik heb de app: openen in Lacet'],
}

const locale = navigator.languages?.find((l) => WORDS[l.slice(0, 2)]) ?? 'en'
const lang = locale.slice(0, 2)
const [title, running, cycling, perKm, perMile, download, discover, estimate, hiddenStart, broken, askAgain, haveApp] = WORDS[lang]
const miles = /-(US|GB)$/i.test(locale)
const oneDecimal = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })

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

/** « 4:48 ». Arrondi avant d'être découpé, sinon il écrirait « 4:60 ». */
const pace = (s) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`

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

/** Sur un téléphone, la même boucle dans l'app (`shortcut.js`) ; ailleurs, rien ne répond à cette adresse. */
function toApp() {
  if (!/iPhone|Android/.test(navigator.userAgent)) return []
  const link = el('a', 'go go--second', haveApp)
  link.href = `lacet://loop?${location.hash.slice(1)}`
  return [link]
}

function draw(loop) {
  const far = loop.distanceM / (miles ? 1609.344 : 1000)
  const bike = loop.sport === 'bike'
  const figures = el('div', 'figures', el('div', 'big', el('b', '', oneDecimal.format(far)), el('span', '', miles ? 'mi' : 'km')))
  if (loop.durationS) {
    figures.append(el('div', '', el('b', '', minutes(loop.durationS)), el('span', '', bike ? cycling : running)))
    // Sans elle, l'ami prenait ce temps pour le sien : c'est celui de qui envoie.
    figures.append(bike
      ? el('div', '', el('b', '', oneDecimal.format((far * 3600) / loop.durationS)), el('span', '', miles ? 'mph' : 'km/h'))
      : el('div', '', el('b', '', pace(loop.durationS / far)), el('span', '', miles ? perMile : perKm)))
  }
  const button = el('button', 'go', download)
  button.onclick = () => save(loop)
  const notes = [loop.grade && estimate, loop.hidden && hiddenStart].filter(Boolean).join('\n')
  const note = el('p', 'note', ...(loop.grade ? [el('b', `grade ${loop.grade}`, loop.grade)] : []), el('span', '', notes))
  document.getElementById('panel').replaceChildren(el('h1', '', title), figures, ...(notes ? [note] : []), button, ...toApp(), more())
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
    fitBoundsOptions: { padding: { top: 68, bottom: 46, left: 40, right: 40 }, maxZoom: 16 },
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
