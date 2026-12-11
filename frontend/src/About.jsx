import { useState } from 'react'
import Icon from './Icon.jsx'
import Logo from './Logo.jsx'
import { t } from './i18n'
import { isNative } from './platform'
import { tip } from './plus'

/**
 * « À propos » : la version, puis les pages légales qu'Apple et le RGPD
 * demandent, dans l'app même — sans compte ni serveur, il n'y a rien d'autre à
 * consulter ailleurs.
 *
 * Une ligne par engagement plutôt qu'un paragraphe : les conditions et la
 * confidentialité tenaient en quatre blocs de gris serré, qu'on ne lisait pas.
 * L'essentiel (la note n'est pas une garantie, rien ne quitte le téléphone) se
 * lit maintenant d'un coup d'œil, le détail juste dessous.
 */
export default function About({ version = null, diagnostic = null }) {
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

      <section className="prefs" aria-label={t('Conditions d\'utilisation')}>
        <h3 className="acct__label">{t('Conditions d\'utilisation')}</h3>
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
      </section>

      <section className="prefs" aria-label={t('Confidentialité')}>
        <h3 className="acct__label">{t('Confidentialité')}</h3>
        <div className="about__pillars">
          <Pillar icon="user" label={t('Aucun compte')} />
          <Pillar icon="chart" label={t('Aucune mesure d\'usage')} />
          <Pillar icon="ban" label={t('Aucune publicité')} />
        </div>
        <ul className="menu about__list">
          <Point icon="lock" title={t('Reste sur cet appareil')}>
            {t('Favoris, sorties, réglages et contact d\'urgence.')}
          </Point>
          <Point icon="navigation" title={t('Part sur le réseau, sans rien qui t\'identifie')}>
            {t('La zone autour du départ (rues, altitudes, vent, fond de carte) et le lieu cherché par son nom.')}
          </Point>
          <Point icon="share" title={t('Seulement si tu le décides')}>
            {t('Une sortie quitte le téléphone quand tu l\'exportes ou la partages.')}
          </Point>
          <Point icon="archive" title={t('Tout effacer')}>
            {t('Dans Sauvegarde, supprime tout ce que l\'app a gardé.')}
          </Point>
        </ul>
      </section>

      <section className="prefs" aria-label={t('Sources')}>
        <h3 className="acct__label">{t('Sources')}</h3>
        <dl className="menu about__sources">
          {SOURCES.map(([what, who]) => (
            <div key={what}>
              <dt>{t(what)}</dt>
              <dd>{t(who)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="menu">
        <button className="menu__row" onClick={() => openLink(`mailto:${CONTACT}`)}>
          <span className="menu__icon">
            <Icon name="info" size={18} />
          </span>
          <span className="menu__text">
            <b>{t('Une question, un souci ? Écris-moi')}</b>
            <em>{CONTACT}</em>
          </span>
          <Icon name="chevronRight" size={17} className="menu__chev" />
        </button>
      </div>

      {/* Un don, sans rien débloquer : Lacet+ reste l'abonnement. */}
      {isNative() && <Coffee />}

      {/* Le temps du dernier calcul : utile quand une recherche traîne, mais
          technique — en pied de page, pas sous le nom de l'app. */}
      <div className="about__diag">{diagnostic}</div>
    </>
  )
}

// L'adresse d'assistance, la même que dans App Store Connect et la page de confidentialité.
const CONTACT = 'contact.lacetapp@gmail.com'

/** Dans l'app, le lien s'ouvre par le lanceur natif : la WebView ne quitte pas l'app sur un simple lien. */
async function openLink(url) {
  if (isNative()) return (await import('./native')).openExternal(url)
  window.location.href = url
}

/** « M'offrir un café » : un achat dans l'app, et un merci. */
function Coffee() {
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
    <div className="menu">
      <button className="menu__row" onClick={offer} disabled={busy}>
        <span className="menu__icon">
          <Icon name="heart" size={18} />
        </span>
        <span className="menu__text">
          <b>{t('M\'offrir un café')}</b>
          <em>{note || t('Un don pour soutenir Lacet, sans rien débloquer.')}</em>
        </span>
        <Icon name="chevronRight" size={17} className="menu__chev" />
      </button>
    </div>
  )
}

/** Les données et services dont l'app se sert, avec leur licence quand elle l'exige. */
const SOURCES = [
  ['Rues et chemins', '© contributeurs OpenStreetMap (ODbL)'],
  ['Fonds de carte', '© OpenFreeMap, © OpenMapTiles, © OpenTopoMap (CC-BY-SA), © Mapbox'],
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
