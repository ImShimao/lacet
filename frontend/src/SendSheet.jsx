/**
 * « Envoyer ce parcours » : où l'envoyer, et comment l'y faire entrer.
 *
 * Le fichier est le même GPX partout ; ce qui manquait, c'était le chemin de
 * chaque app. Garmin Connect, COROS et Suunto le prennent par le partage d'iOS ;
 * Strava et Komoot ne lisent pas le partage : il faut passer par leur site, et
 * l'écran le dit étape par étape (Roovr le fait ainsi, et c'est ce qui manquait
 * à « Partager » seul).
 *
 * **Pas de logos officiels.** Strava et Garmin n'autorisent le leur, dans une
 * autre app, qu'à travers leurs badges « Compatible with… », obtenus par leur
 * programme partenaire ; une app vendue ne prend pas ce risque sans accord écrit.
 * Une pastille à la couleur de l'app, avec son initiale, la fait reconnaître
 * sans reproduire sa marque. Quand un accord sera là, les badges officiels
 * remplaceront ces pastilles ici, et nulle part ailleurs.
 */

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon.jsx'
import { Switch } from './AccountParts.jsx'
import { shareText } from './contact'
import { km } from './format'
import { loopLink, pageOnline } from './loopLink'
import { isNative } from './platform'
import { withoutEnds } from './trail'
import { unitLabel } from './units'
import useModal from './useModal'

import { t } from './i18n'
const BRANDS = {
  garmin: { color: '#007CC3', letter: 'G' },
  strava: { color: '#FC4C02', letter: 'S' },
  komoot: { color: '#4F6F18', letter: 'K' },
  coros: { color: '#E4002B', letter: 'C' },
  suunto: { color: '#1A1A1A', letter: 'S' },
}

/** La pastille d'une app : son initiale en blanc, sur sa couleur. */
export function BrandBadge({ brand }) {
  const b = BRANDS[brand]
  if (!b) return null
  return (
    <span className="brand" style={{ background: b.color }} aria-hidden="true">
      <b>{b.letter}</b>
    </span>
  )
}

const DESTINATIONS = [
  { key: 'garmin', brand: 'garmin', title: 'Garmin', sub: 'direct' },
  { key: 'coros', brand: 'coros', title: 'COROS', sub: 'direct' },
  { key: 'suunto', brand: 'suunto', title: 'Suunto', sub: 'direct' },
  {
    key: 'strava',
    brand: 'strava',
    title: 'Strava',
    sub: 'abonnés',
    guide: {
      warning: 'Strava demande un abonnement payant pour importer un itinéraire.',
      url: 'https://www.strava.com/athlete/routes',
      steps: [
        ['Enregistre le GPX', 'Dans le menu de partage, « Enregistrer dans Fichiers ».'],
        ['Ouvre Strava dans Safari', 'Ta session y est active si tu es déjà connecté.'],
        ['Importe le fichier', 'Mes itinéraires › Importer un GPX › le fichier de Lacet › Enregistrer.'],
        ['Lance ta boucle', "Dans l'app Strava : Enregistrer › Itinéraires › la tienne."],
      ],
    },
  },
  {
    key: 'komoot',
    brand: 'komoot',
    title: 'Komoot',
    sub: '3 étapes',
    guide: {
      url: 'https://www.komoot.com/upload',
      steps: [
        ['Enregistre le GPX', 'Dans le menu de partage, « Enregistrer dans Fichiers ».'],
        ['Ouvre Komoot', 'La page d’import du site, dans Safari.'],
        ['Importe le fichier', "Choisis le fichier de Lacet : il devient un itinéraire, retrouvé dans l'app."],
      ],
    },
  },
  { key: 'file', icon: 'file', title: 'Fichier', sub: 'GPX' },
]

// Hors de l'app, le GPX se télécharge (`saveTextFile`). Le partage de Safari
// existait, mais il présente le fichier sans dire que c'est un GPX : COROS,
// installé, n'y figurait pas, alors que l'app le proposait. Sur un téléphone,
// le chemin passe donc par Fichiers, qui reconnaît l'extension.
const onPhoneWeb = () => !isNative() && Boolean(window.matchMedia?.('(pointer: coarse)')?.matches)
const STEP_DESKTOP = ['Enregistre le GPX', 'Il se télécharge sur cet ordinateur.']
const STEP_FILES = ['Enregistre le GPX', 'Touche le bouton ci-dessous, puis « Télécharger » : il va dans Fichiers › Téléchargements.']
const FILES_GUIDE = {
  steps: [
    STEP_FILES,
    ['Ouvre-le depuis Fichiers', 'Dans Téléchargements, touche le fichier de Lacet, puis le bouton Partager.'],
    ['Choisis l’app de ta montre', 'COROS, Garmin Connect ou Suunto : la boucle y arrive, prête à partir sur la montre.'],
  ],
}

const openSite = async (url) => {
  if (isNative()) return (await import('./native')).openExternal(url)
  window.open(url, '_blank', 'noopener')
}

/** Le lien à envoyer : la carte et la note, à voir sans l'app — `loopLink.js`. */
function FriendLink({ route, sport, onBack }) {
  const [hide, setHide] = useState(true)
  const canHide = Boolean(withoutEnds(route.geometry))
  const grade = route.safety?.grade ?? route.grade
  const send = () => {
    const far = `${km(route.distance_m, 1)} ${unitLabel()}`
    const link = loopLink(route, { sport, hide })
    shareText(grade ? t('Un parcours de {far}, noté {grade} : {link}', { far, grade, link }) : t('Un parcours de {far} : {link}', { far, link }), t('Un parcours Lacet'))
  }
  return (
    <section className="sendsheet" aria-label={t('À un ami')}>
      <header className="sendsheet__head">
        <span>
          <b>{t('À un ami')}</b>
          <em>{t('Il voit la carte et la note, sans installer l’app.')}</em>
        </span>
        <button className="sendsheet__close" onClick={onBack} aria-label={t('Revenir')}>
          <Icon name="close" size={16} />
        </button>
      </header>
      {canHide ? (
        <Switch label="Cacher mon départ" sub="Les 200 premiers et derniers mètres, pour ne pas montrer ta porte." on={hide} onChange={setHide} />
      ) : (
        <p className="sendsheet__warn">
          <Icon name="warning" size={15} />
          {t('Boucle trop courte pour cacher ton départ : le lien le montre.')}
        </p>
      )}
      <button className="btn btn--primary" onClick={send}>
        <Icon name="share" size={18} />{t('Envoyer le lien')}</button>
    </section>
  )
}

export default function SendSheet({ onSend, busy = false, onClose, route = null, sport = 'run' }) {
  const [guide, setGuide] = useState(null)
  const [friend, setFriend] = useState(false)
  const [linkable, setLinkable] = useState(false)
  const drawn = route?.geometry?.length > 1
  const native = isNative()
  const phoneWeb = onPhoneWeb()
  // Le premier pas d'un guide : comment le fichier sort, selon où l'on est.
  const firstStep = native ? null : phoneWeb ? STEP_FILES : STEP_DESKTOP

  // Un lien vers une page absente mènerait l'ami à une erreur : pas de réponse, pas de lien.
  useEffect(() => {
    if (drawn) pageOnline().then(setLinkable)
  }, [drawn])

  if (friend) return <FriendLink route={route} sport={sport} onBack={() => setFriend(false)} />

  if (guide) {
    const { title, brand, guide: g } = guide
    return (
      <section className="sendsheet" aria-label={t('Envoyer sur {title}', { title })}>
        <header className="sendsheet__head">
          <span>
            <em>{title}</em>
            <b>{t('Pousser cette boucle sur {title}', { title })}</b>
          </span>
          <button className="sendsheet__close" onClick={() => setGuide(null)} aria-label={t('Revenir')}>
            <Icon name="close" size={16} />
          </button>
        </header>
        {g.warning && (
          <p className="sendsheet__warn">
            <Icon name="warning" size={15} />
            {t(g.warning)}
          </p>
        )}
        <ol className="sendsheet__steps">
          {(firstStep ? [firstStep, ...g.steps.slice(1)] : g.steps).map(([head, text], i) => (
            <li key={head}>
              <i style={{ background: BRANDS[brand].color }}>{i + 1}</i>
              <span>
                <b>{t(head)}</b>
                <em>{t(text)}</em>
              </span>
            </li>
          ))}
        </ol>
        <div className="sendsheet__actions">
          <button className="btn" onClick={onSend} disabled={busy}>
            <Icon name="download" size={16} />{t('Enregistrer le GPX')}</button>
          {g.url && <button className="btn btn--primary sendsheet__go" style={{ background: BRANDS[brand].color }} onClick={() => openSite(g.url)}>{t('Ouvrir {title}', { title })}</button>}
        </div>
      </section>
    )
  }

  return (
    <section className="sendsheet" aria-label={t('Envoyer ce parcours')}>
      <header className="sendsheet__head">
        <span>
          <b>{t('Envoyer la boucle')}</b>
          <em>{t('vers ta montre ou une autre appli')}</em>
        </span>
        {onClose && (
          <button className="sendsheet__close" onClick={onClose} aria-label={t('Fermer')}>
            <Icon name="close" size={18} />
          </button>
        )}
      </header>
      {linkable && (
        <button className="sendsheet__friend" onClick={() => setFriend(true)}>
          <span className="brand brand--app" aria-hidden="true"><Icon name="share" size={22} /></span>
          <span><b>{t('À un ami')}</b><em>{t('par un lien')}</em></span>
          <Icon name="chevronRight" size={18} />
        </button>
      )}
      <div className="sendsheet__grid">
        {DESTINATIONS.map((d) => ({ ...d, guide: d.guide ?? (phoneWeb && d.brand ? FILES_GUIDE : null) })).map((d) => (
          <button key={d.key} onClick={() => (d.guide ? setGuide(d) : onSend())} disabled={busy && !d.guide}>
            {d.brand ? (
              <BrandBadge brand={d.brand} />
            ) : (
              <span className="brand brand--app" aria-hidden="true">
                <Icon name={d.icon} size={22} />
              </span>
            )}
            <b>{t(d.title)}</b>
            <em>{t(d.sub)}</em>
          </button>
        ))}
      </div>
    </section>
  )
}

/** La même, par-dessus tout. */
export function SendModal({ onSend, busy, onClose, route, sport }) {
  const panel = useModal(onClose)
  return createPortal(
    <div className="modal" onClick={onClose}>
      <div
        className="modal__panel sendpop"
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={t('Envoyer ce parcours')}
        onClick={(e) => e.stopPropagation()}
      >
        <SendSheet onSend={onSend} busy={busy} onClose={onClose} route={route} sport={sport} />
      </div>
    </div>,
    document.getElementById('root') ?? document.body,
  )
}
