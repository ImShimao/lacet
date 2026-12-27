import { useState } from 'react'
import Icon from './Icon.jsx'
import Logo from './Logo.jsx'
import { t } from './i18n'
import { isNative } from './platform'
import { isAndroid } from './android'
import { TERMS_URL, sitePage } from './Paywall.jsx'
import { Go } from './AccountParts.jsx'
import { canBuy, usePlus } from './plus'
import { PHOTO_SERVICES } from './photoServices'

/**
 * « À propos » : la version, puis les pages légales qu'Apple et le RGPD
 * demandent, dans l'app même, lisibles sans réseau.
 *
 * Une ligne par engagement plutôt qu'un paragraphe : les conditions et la
 * confidentialité tenaient en quatre blocs de gris serré, qu'on ne lisait pas.
 * L'essentiel (la note n'est pas une garantie, rien ne quitte le téléphone) se
 * lit maintenant d'un coup d'œil, le détail juste dessous.
 */
export default function About({ version = null, diagnostic = null, onPage = () => {}, onReplayTour = null }) {
  // L'avis passe par l'App Store : rien à montrer ailleurs.
  const store = isNative() && !isAndroid()
  const [note, setNote] = useState('')
  return (
    <>
      <div className="about__head">
        <Logo size={76} />
        <b className="about__name">Lacet</b>
        <span className="about__tagline">{t('Des boucles qui reviennent à ta porte')}</span>
      </div>

      <div>
        <div className="about__tiles">
          {store && <button onClick={rate}><Icon name="star" size={26} /><b>{t('Noter')}</b></button>}
          <Contact onNote={setNote} />
          {onReplayTour && <button onClick={onReplayTour}><Icon name="bulb" size={26} /><b>{t('Astuces')}</b></button>}
        </div>
        <p className="about__note" role="status">{note}</p>
      </div>

      {/* La phrase qui compte avant toutes les autres : la note n'est pas une garantie. */}
      <div className="about__callout">
        <span className="about__grades" aria-hidden="true">{['A', 'B', 'C'].map((g) => <i key={g} className={`grade grade--${g}`}>{g}</i>)}</span>
        <p>
          <b>{t('Une estimation, pas une garantie')}</b>{' '}
          {t('Des trottoirs ou des travaux peuvent manquer sur la carte. Regarde la route. En cas d\'urgence, appelle le 112.')}
        </p>
      </div>

      <div>
        <Go icon="shield" label="La note A, B ou C" onClick={() => onPage('grades')} />
        <Go icon="lock" label="Confidentialité" value={t('ni compte, ni pub')} onClick={() => onPage('privacy')} />
        <Go icon="info" label="Conditions d'utilisation" onClick={() => onPage('terms')} />
        <Go icon="layers" label="Sources des cartes" onClick={() => onPage('sources')} />
        <Go icon="user" label="Mentions légales" onClick={() => onPage('legal')} />
      </div>

      {/* La version, lue en cas de souci, et le temps du dernier calcul. */}
      <div className="about__diag">{version}{diagnostic}</div>
    </>
  )
}

/**
 * Qui édite l'app, et qui héberge ce qu'elle télécharge (loi pour la confiance
 * dans l'économie numérique). L'identité complète de l'éditeur y entre avant la
 * vente : voir `docs/publication.md`.
 */
export function Legal() {
  return (
    <section className="prefs" aria-label={t('Mentions légales')}>
      <dl className="menu about__sources">
        <div>
          <dt>{t('Éditeur')}</dt>
          <dd>Lacet · {CONTACT}</dd>
        </div>
        <div>
          <dt>{t('Hébergeur')}</dt>
          <dd>Cloudflare, Inc., 101 Townsend Street, San Francisco, CA 94107, USA</dd>
        </div>
        <div>
          <dt>{t('Cartes et données')}</dt>
          <dd>{t('Elles appartiennent à leurs auteurs, nommés dans Sources.')}</dd>
        </div>
      </dl>
    </section>
  )
}

/** Les conditions : ce que l'app ne garantit pas, puis celles de l'abonnement. */
export function Terms() {
  return (
    <section className="prefs" aria-label={t('Conditions d\'utilisation')}>
      <div className="about__callout">
        <Icon name="shield" size={20} />
        <p>
          <b>{t('La note A, B ou C est une estimation, pas une garantie.')}</b>{' '}
          {t('Regarde la route, respecte le Code de la route et reste seul juge de ton parcours.')}
        </p>
      </div>
      <ul className="menu about__list">
        <Point icon="layers" title={t('Des données ouvertes, parfois incomplètes')}>
          {t('OpenStreetMap peut manquer un trottoir, un chantier ou une rue mal éclairée.')}
        </Point>
        <Point icon="routes" title={t('Fourni tel quel')}>
          {t('Boucles, distances, dénivelé et guidage peuvent être inexacts.')}
        </Point>
        <Point icon="sos" title={t('Le SOS ne remplace pas le 112')}>
          {t('Il prépare un SMS : il n\'appelle pas les secours.')}
        </Point>
      </ul>
      <div className="menu">
        <OnSite name="conditions" />
        {!isAndroid() && <Row icon="heart" label={t('Le contrat d\'Apple, pour l\'app et Lacet+')} onClick={() => openLink(TERMS_URL)} />}
      </div>
    </section>
  )
}

/** La même chose que `cloudflare/public/confidentialite.html` : à changer ensemble. */
export function Privacy() {
  // Installée hors de l'App Store, l'app ne demande rien à RevenueCat (`startPlus`).
  const { channel } = usePlus()
  const sells = canBuy(channel)
  return (
    <section className="prefs" aria-label={t('Confidentialité')}>
      <div className="about__pillars">
        <Pillar icon="user" label={t('Aucun compte')} />
        <Pillar icon="chart" label={t('Aucune mesure d\'usage')} />
        <Pillar icon="ban" label={t('Aucune publicité')} />
      </div>
      <ul className="menu about__list">
        <Point icon="lock" title={t('Reste sur cet appareil')}>
          {t('Favoris, sorties, réglages et contact d\'urgence.')}
        </Point>
        <Point icon="navigation" title={t('Part sur le réseau, sans ton nom ni identifiant')}>
          {t('Pour la carte et la météo : la zone autour du départ. Pour le nom d\'une rue : ton départ, un point touché, ou ta position si tu touches SOS. Pour une recherche : ton texte et ta position.')}
        </Point>
        {sells && (
          <Point icon="heart" title={t('S\'abonner ou offrir un café')}>
            {t('Apple encaisse : Lacet ne voit jamais ta carte bancaire. À chaque ouverture, RevenueCat vérifie si tu as un abonnement, avec un identifiant anonyme, sans ton nom.')}
          </Point>
        )}
        {channel === 'beta' && (
          <Point icon="flag" title={t('La bêta avec TestFlight')}>
            {t('Apple montre à Lacet le modèle de ton iPhone, combien de fois l\'app s\'ouvre et ses pannes, mais ni ton nom ni ton e-mail, sauf si tu les donnes dans un avis.')}
          </Point>
        )}
        <Point icon="share" title={t('Seulement si tu le décides')}>
          {t('Une sortie quitte le téléphone quand tu l\'exportes ou la partages.')}
        </Point>
        <Point icon="archive" title={t('Tout effacer')}>
          {t('Dans Mes données, supprime tout ce que l\'app a gardé.')}
        </Point>
      </ul>
      <div className="menu">
        <OnSite name="confidentialite" />
      </div>
    </section>
  )
}

export function Sources() {
  return (
    <section className="prefs" aria-label={t('Sources')}>
      <dl className="menu about__sources">
        {SOURCES.map(([what, who]) => (
          <div key={what}>
            <dt>{t(what)}</dt>
            <dd>{t(who)}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** La fenêtre d'avis d'iOS. */
const rate = () => import('./native').then((native) => native.askReview()).catch(() => {})

/** L'essentiel se lit ici, sans réseau ; le détail, sur le site. */
const OnSite = ({ name }) => <Row icon="globe" label={t('La version complète, sur le site')} onClick={() => openLink(sitePage(name))} />

/** Une ligne qui mène ailleurs : son icône, son titre, un chevron. */
function Row({ icon, label, onClick }) {
  return (
    <button className="menu__row" onClick={onClick}>
      <span className="menu__icon">
        <Icon name={icon} size={18} />
      </span>
      <span className="menu__text">
        <b>{label}</b>
      </span>
      <Icon name="chevronRight" size={17} className="menu__chev" />
    </button>
  )
}

// L'adresse d'assistance, la même que dans App Store Connect et la page de confidentialité.
const CONTACT = 'contact.lacetapp@gmail.com'

/**
 * Écrire à l'assistance : un vrai lien e-mail, que le système confie à la
 * messagerie par défaut (Mail, Gmail…). Sans aucune messagerie installée, le
 * toucher ne faisait rien : l'adresse se copie alors, et la page le dit.
 */
function Contact({ onNote }) {
  const copy = () => navigator.clipboard.writeText(CONTACT).then(() => onNote(`${CONTACT} · ${t('Adresse copiée.')}`), () => onNote(CONTACT))
  const write = async (event) => {
    // Un navigateur ne dit pas si une messagerie s'est ouverte : on copie toujours.
    if (!isNative()) return copy()
    event.preventDefault()
    const { completed } = await openLink(event.currentTarget.href).catch(() => ({ completed: false }))
    if (!completed) await copy()
  }
  return <a href={`mailto:${CONTACT}`} onClick={write}><Icon name="message" size={26} /><b>{t('M\'écrire')}</b></a>
}

/** Dans l'app, le lien s'ouvre par le lanceur natif : la WebView ne quitte pas l'app sur un simple lien. */
async function openLink(url) {
  if (isNative()) return (await import('./native')).openExternal(url)
  window.location.href = url
}

/** Les données et services dont l'app se sert, avec leur licence quand elle l'exige. */
const SOURCES = [
  ['Rues et chemins', '© contributeurs OpenStreetMap (ODbL)'],
  ['Fonds de carte', '© OpenFreeMap, © OpenMapTiles ; relief et vues de loin © Mapterhorn (mapterhorn.com/attribution) ; en France, Plan IGN © IGN (Licence Ouverte)'],
  ['Photos aériennes', [...new Set(PHOTO_SERVICES.map(({ credit, licence }) => `${credit} (${licence})`))].join(', ')],
  ['Licences des photos', 'creativecommons.org/licenses/by/4.0 et govdata.de/dl-de/by-2-0 ; aux frontières, Lacet assemble les photos de deux pays'],
  ['Altitudes', 'IGN RGE ALTI en France ; Mapzen / Copernicus EU-DEM (AWS Terrain Tiles) ailleurs et hors ligne'],
  ['Recherche de lieux', 'Photon (Komoot) et Nominatim ; en France, Base Adresse Nationale et répertoire Sirene (Insee)'],
  ['Vent', 'MET Norway (CC BY 4.0)'],
]

/** Un engagement : son icône, une phrase qui le dit, une ligne de détail. */
function Point({ icon, title, children }) {
  return (
    <li className="menu__row about__point">
      <span className="menu__icon">
        <Icon name={icon} size={18} />
      </span>
      <span className="menu__text">
        <b>{title}</b>
        <em>{children}</em>
      </span>
    </li>
  )
}

function Pillar({ icon, label }) {
  return (
    <div className="about__pillar">
      <Icon name={icon} size={20} />
      <span>{label}</span>
    </div>
  )
}
