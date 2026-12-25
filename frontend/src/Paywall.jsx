import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon.jsx'
import Logo from './Logo.jsx'
import { GainPic } from './AccountPics.jsx'
import { lang, t } from './i18n'
import { isNative } from './platform'
import { buy, closePaywall, packages, restore, usePlus, yearlySaving } from './plus'
import useModal from './useModal'

/**
 * La page d'offre de Lacet+.
 *
 * Ce qu'Apple vérifie sur une page d'abonnement (règle 3.1.2) : le prix et la
 * durée écrits en clair, ce que devient l'essai gratuit, « Restaurer mes
 * achats », et un lien vers les conditions d'utilisation et la confidentialité.
 * Les prix viennent de l'App Store, dans la monnaie de la personne : jamais
 * écrits en dur.
 */

// Le contrat de licence standard d'Apple : c'est lui qui s'applique, faute d'un
// contrat propre déclaré dans App Store Connect.
export const TERMS_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/'
// Servie par le relais (`cloudflare/public/`) et non par GitHub Pages, qui
// s'éteint quand le dépôt devient privé : Apple exige qu'elle reste en ligne.
// Dans la langue de l'app ; la page française est à la racine du site.
export const sitePage = (name) => `https://lacet.lacet.workers.dev/${lang() === 'fr' ? '' : `${lang()}/`}${name}.html`
export const privacyUrl = () => sitePage('confidentialite')

// Ce que Lacet+ ajoute — la même liste que `docs/publication.md`.
export const GAINS = [
  ['count', '20 boucles', 'au lieu de 3'],
  ['workout', 'Séances', 'vite, doucement'],
  ['journey', 'Aller à…', 'de A à B'],
  ['via', 'Passer par là', 'un lieu choisi'],
  ['zones', 'Zones à éviter', 'contournées'],
  ['offline', 'Hors ligne', 'zones entières'],
  ['flyover', 'Survol 3D', 'avant de partir'],
  ['compare', 'Comparer', 'côte à côte'],
  ['styles', 'Satellite', 'et carte Nature'],
  ['logos', '12 logos', 'pour l’app'],
]

// Le titre selon la fonction qui a ouvert la page : on sait ce qu'on voulait.
const HEADLINES = {
  count: 'Plus de boucles à chaque recherche',
  workout: 'Des séances sur le bon chemin',
  journey: 'Aller d’un point à un autre',
  via: 'Passer par un point choisi',
  zones: 'Éviter une zone',
  offline: 'Les cartes hors ligne',
  flyover: 'Le survol 3D',
  compare: 'Comparer les boucles',
  styles: 'Les fonds Satellite et Nature',
  logos: 'Choisir le logo de l’app',
}

const PERIODS = { ANNUAL: 'par an', MONTHLY: 'par mois' }
const NAMES = { ANNUAL: 'Annuel', MONTHLY: 'Mensuel' }
const TRIAL_UNITS = { DAY: 'jours', WEEK: 'semaines', MONTH: 'mois' }

async function openLink(url) {
  if (isNative()) return (await import('./native')).openExternal(url)
  window.open(url, '_blank', 'noopener')
}

/** Les dix fonctions en images : on reconnaît celle qu'on voulait sans lire la liste. */
export const Gains = () => (
  <ul className="gains">
    {GAINS.map(([name, label, sub]) => (
      <li key={name}>
        <GainPic name={name} />
        <b>{t(label)}</b>
        <small>{t(sub)}</small>
      </li>
    ))}
  </ul>
)

export default function Paywall() {
  const { paywall, channel } = usePlus()
  const panel = useModal(closePaywall)
  const [offers, setOffers] = useState(null)
  const [chosen, setChosen] = useState(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  useEffect(() => {
    if (!paywall) return
    setNote('')
    packages()
      .then(setOffers)
      .catch(() => setOffers([]))
  }, [paywall])

  if (!paywall) return null

  // L'annuelle, en tête de liste, tant qu'on n'a rien touché.
  const pick = offers?.find((o) => o.id === chosen) ?? offers?.[0]
  const saving = yearlySaving(offers ?? [])

  const act = async (work, failed) => {
    setBusy(true)
    setNote('')
    try {
      if (!(await work())) setNote(failed)
    } catch {
      setNote(t('L’App Store n’a pas répondu. Réessaie dans un instant.'))
    } finally {
      setBusy(false)
    }
  }

  return createPortal(
    <div className="sheet" role="dialog" aria-modal="true" aria-label="Lacet+" onClick={(e) => e.target === e.currentTarget && closePaywall()}>
      <div className="sheet__panel paywall" ref={panel} tabIndex={-1}>
        <button className="paywall__close" onClick={closePaywall} aria-label={t('Fermer')}>
          <Icon name="close" size={18} />
        </button>
        <div className="paywall__head">
          <Logo size={76} />
          <h3>Lacet+</h3>
          <p>{t(HEADLINES[paywall] ?? 'Plus de boucles, plus de cartes.')}</p>
        </div>
        <Gains />
        <p className="paywall__free"><Icon name="check" size={17} />{t('Note A B C, voix et SOS : toujours gratuits')}</p>

        {offers === null ? (
          <p className="muted">{t('Chargement des offres…')}</p>
        ) : offers.length === 0 ? (
          <p className="notice">{t('Les offres ne sont pas disponibles pour l’instant.')}</p>
        ) : (
          <>
            <div className="paywall__offers" role="radiogroup" aria-label={t('Formule')}>
              {offers.map((offer) => (
                <button
                  key={offer.id}
                  className="offer"
                  role="radio"
                  aria-checked={offer === pick}
                  disabled={busy}
                  onClick={() => setChosen(offer.id)}
                >
                  <span className="offer__name">
                    {t(NAMES[offer.period] ?? 'Lacet+')}
                    {offer.period === 'ANNUAL' && saving > 0 && <em>−{saving} %</em>}
                  </span>
                  <b>{offer.price}</b>
                  <small>{t(PERIODS[offer.period] ?? '')}</small>
                </button>
              ))}
            </div>
            <button className="btn btn--solid btn--big" disabled={busy} onClick={() => act(() => buy(pick), '')}>
              {pick.trial ? t('Essayer {n} {unit} gratuits', { n: pick.trial.count, unit: t(TRIAL_UNITS[pick.trial.unit] ?? '') }) : t('S’abonner')}
            </button>
            {/* Ce qui sera débité, et quand, au pied du bouton : Apple le veut
                lisible avant l'achat, pas dans le paragraphe du bas. */}
            <p className="paywall__due">
              {pick.trial &&
                `${t('{n} {unit} gratuits, puis', { n: pick.trial.count, unit: t(TRIAL_UNITS[pick.trial.unit] ?? '') })} `}
              {pick.price} {t(PERIODS[pick.period] ?? '')}{t(', sauf si tu arrêtes.')}
            </p>
          </>
        )}

        {channel === 'beta' && <p className="notice">{t('Version bêta : un achat est un essai, rien n’est débité.')}</p>}
        {note && <p className="notice notice--warn">{note}</p>}

        <p className="muted small">
          {t('L’abonnement se renouvelle automatiquement, sauf résiliation au moins 24 heures avant la fin de la période, dans les réglages de ton identifiant Apple. Le paiement est débité sur ton compte Apple.')}
        </p>
        <div className="paywall__links">
          <button className="linkbtn" disabled={busy} onClick={() => act(restore, t('Aucun abonnement trouvé sur cet identifiant Apple.'))}>
            {t('Restaurer mes achats')}
          </button>
          <button className="linkbtn" onClick={() => openLink(TERMS_URL)}>{t('Conditions d’utilisation')}</button>
          <button className="linkbtn" onClick={() => openLink(privacyUrl())}>{t('Confidentialité')}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
