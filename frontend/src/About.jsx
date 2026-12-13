import { useState } from 'react'
import Icon from './Icon.jsx'
import Logo from './Logo.jsx'
import { t } from './i18n'
import { isNative } from './platform'
import { TERMS_URL } from './Paywall.jsx'
import { SECTIONS } from './accountSections.js'
import { tip } from './plus'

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
  return (
    <>
      {/* La marque d'abord, centrée comme l'écran « À propos » d'iOS : le nom,
          ce que fait l'app, puis la version, lue en cas de souci. */}
      <div className="about__head">
        <span className="about__mark">
          <Logo size={48} />
        </span>
        <b className="about__name">Lacet</b>
        <span className="about__tagline">{t('Des boucles qui reviennent à ta porte')}</span>
        <div className="about__id">{version}</div>
      </div>

      {/* Une ligne par page, comme les Réglages d'iOS : tout tenait sur un seul
          écran qu'on faisait défiler sans le lire. */}
      <div className="menu">
        {onReplayTour && <Row icon="play" label={t('Revoir la visite')} onClick={onReplayTour} />}
        {/* iOS décide de montrer ou non sa fenêtre d'avis, hors de l'app il n'y en a pas. */}
        {isNative() && <Row icon="star" label={t('Noter l\'application')} onClick={rate} />}
        {SECTIONS.filter((s) => s.parent === 'about').map((s) => (
          <Row key={s.key} icon={s.icon} label={t(s.title)} onClick={() => onPage(s.key)} />
        ))}
      </div>

      <div className="menu">
        <Contact />
      </div>

      {/* Le temps du dernier calcul : utile quand une recherche traîne, mais
          technique — en pied de page, pas sous le nom de l'app. */}
      <div className="about__diag">{diagnostic}</div>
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
        <Row icon="heart" label={t('Le contrat d\'Apple, pour l\'app et Lacet+')} onClick={() => openLink(TERMS_URL)} />
      </div>
    </section>
  )
}

/** La même chose que `cloudflare/public/confidentialite.html` : à changer ensemble. */
export function Privacy() {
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
          {t('La zone autour du départ (rues, altitudes, vent, fond de carte), le point de départ pour trouver sa rue, et ta position avec le lieu que tu cherches.')}
        </Point>
        <Point icon="share" title={t('Seulement si tu le décides')}>
          {t('Une sortie quitte le téléphone quand tu l\'exportes ou la partages.')}
        </Point>
        <Point icon="archive" title={t('Tout effacer')}>
          {t('Dans Données, supprime tout ce que l\'app a gardé.')}
        </Point>
      </ul>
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
 * toucher ne faisait rien : l'adresse se copie alors, et la ligne le dit.
 */
function Contact() {
  const [note, setNote] = useState('')
  const copy = () => navigator.clipboard.writeText(CONTACT).then(() => setNote(t('Adresse copiée.')), () => {})
  const write = async (event) => {
    // Un navigateur ne dit pas si une messagerie s'est ouverte : on copie toujours.
    if (!isNative()) return copy()
    event.preventDefault()
    const { completed } = await openLink(event.currentTarget.href).catch(() => ({ completed: false }))
    if (!completed) await copy()
  }
  return (
    <a className="menu__row about__mail" href={`mailto:${CONTACT}`} onClick={write}>
      <span className="menu__icon">
        <Icon name="info" size={18} />
      </span>
      <span className="menu__text">
        <b>{t('Une question, un souci ? Écris-moi')}</b>
        <em>{note ? `${CONTACT} · ${note}` : CONTACT}</em>
      </span>
      <Icon name="chevronRight" size={17} className="menu__chev" />
    </a>
  )
}

/** Dans l'app, le lien s'ouvre par le lanceur natif : la WebView ne quitte pas l'app sur un simple lien. */
async function openLink(url) {
  if (isNative()) return (await import('./native')).openExternal(url)
  window.location.href = url
}

/** « M'offrir un café » : un don par achat dans l'app, qui ne débloque rien ; Lacet+ reste l'abonnement. */
export function Coffee() {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const offer = async () => {
    setBusy(true)
    try {
      const result = await tip()
      if (result === 'paid') setNote(t('Merci, vraiment. Ça aide Lacet à continuer.'))
      else if (result === 'unavailable') setNote(t('Le café n\'est pas encore disponible.'))
      else setNote('')
    } catch {
      setNote(t('L’App Store n’a pas répondu. Réessaie dans un instant.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <button className="coffee" onClick={offer} disabled={busy}>
      <svg className="coffee__cup" width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
        <path className="coffee__steam" d="M20 17c-3-3 3-5 0-9M28 17c-3-3 3-5 0-9M36 17c-3-3 3-5 0-9" />
        <path className="coffee__handle" d="M41 27h3.5a5.5 5.5 0 0 1 0 11H40" />
        <path className="coffee__body" d="M12 22h31v12a11 11 0 0 1-11 11h-9a11 11 0 0 1-11-11z" />
        <path className="coffee__steam" d="M10 50h35" />
      </svg>
      <span className="coffee__text">
        <b>{t('M\'offrir un café')}</b>
        <em role="status">{note || t('Un don pour soutenir Lacet, sans rien débloquer.')}</em>
      </span>
      <span className="coffee__cta">{t('Offrir')}</span>
    </button>
  )
}

/** Les données et services dont l'app se sert, avec leur licence quand elle l'exige. */
const SOURCES = [
  ['Rues et chemins', '© contributeurs OpenStreetMap (ODbL)'],
  ['Fonds de carte', '© OpenFreeMap, © OpenMapTiles, © Mapbox'],
  ['Altitudes', 'IGN RGE ALTI en France ; Mapzen / Copernicus EU-DEM (AWS Terrain Tiles) ailleurs et hors ligne'],
  ['Recherche de lieux', 'Photon (Komoot) et Nominatim'],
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
