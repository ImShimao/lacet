import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { duration, km } from './format'
import { load, save } from './storage'
import { mapLink, shareText, textTo } from './contact'
import Icon from './Icon.jsx'
import useModal from './useModal'
import { unitLabel } from './units'

import { t } from './i18n'
// Appui long, en millisecondes, avant que le SOS ne s'arme. Un bouton d'alerte
// posé à côté de « Terminer », sur un écran qu'on touche en courant, part tout
// seul au premier frôlement. L'appui maintenu est la seule protection qui ne
// demande pas de lire quoi que ce soit.
const HOLD_MS = 900

/**
 * Alerte un proche : position, distance parcourue, temps écoulé.
 *
 * **L'app n'envoie rien elle-même.** Elle prépare le message et ouvre l'appli
 * de messagerie du téléphone ; c'est la personne qui appuie sur « envoyer ».
 * C'est délibéré : un message parti tout seul serait à la fois techniquement
 * fragile — iOS ne le permet pas sans serveur d'envoi — et fâcheux le jour où
 * le bouton est touché par erreur.
 *
 * Le contact est gardé sur l'appareil, jamais transmis.
 */
export default function SosButton({ position, distance, elapsed }) {
  const [held, setHeld] = useState(0)
  const [asking, setAsking] = useState(false)
  const timer = useRef(null)
  const raf = useRef(null)

  useEffect(() => () => {
    clearTimeout(timer.current)
    cancelAnimationFrame(raf.current)
  }, [])

  const begin = () => {
    // Un second doigt sur le bouton relançait un minuteur sans arrêter le
    // premier : lever la main n'annulait que le dernier, et l'alerte partait
    // quand même. Un appui à la fois.
    cancel()
    const startedAt = Date.now()
    const step = () => {
      const ratio = Math.min(1, (Date.now() - startedAt) / HOLD_MS)
      setHeld(ratio)
      if (ratio < 1) raf.current = requestAnimationFrame(step)
    }
    raf.current = requestAnimationFrame(step)
    timer.current = setTimeout(fire, HOLD_MS)
  }

  const cancel = () => {
    clearTimeout(timer.current)
    cancelAnimationFrame(raf.current)
    setHeld(0)
  }

  function fire() {
    cancel()
    const contact = load().emergencyContact
    if (!contact) {
      setAsking(true)
      return
    }
    sendTo(contact)
  }

  function message() {
    const point = position?.current
    return (
      t('J\'ai besoin d\'aide pendant ma sortie. ') +
      t('Je suis ici : {v1}. ', { v1: point ? mapLink(point) : t('position inconnue') }) +
      t('Parcouru {v1} {v2} en {v3}.', { v1: km(distance, 1), v2: unitLabel(), v3: duration(elapsed) })
    )
  }

  const sendTo = (contact) => textTo(contact, message(), t('Lacet — besoin d’aide'))

  async function shareInstead() {
    await shareText(message(), t('Lacet — besoin d’aide'))
    setAsking(false)
  }

  return (
    <>
      <button
        className="runctl__side runctl__sos"
        onPointerDown={begin}
        onPointerUp={cancel}
        onPointerLeave={cancel}
        onPointerCancel={cancel}
        onContextMenu={(e) => e.preventDefault()}
        title={t('Alerter un proche — maintiens appuyé')}
        aria-label={t('Alerter un proche (maintiens appuyé)')}
      >
        {/* En toutes lettres : un « ! » cerclé se lit comme un avertissement de
            plus, pas comme le bouton qui prévient quelqu'un. */}
        <b>SOS</b>
        <span>{t('maintenir')}</span>
      </button>
      {/* L'appui se voit sur toute la rangée : le doigt couvre le bouton. */}
      {held > 0 && (
        <div className="sos" role="status">
          <i style={{ transform: `scaleX(${held})` }} />
          <p>
            <b>{t('Garde appuyé')}</b>
            <span>{t('lâche pour annuler')}</span>
          </p>
          <b>SOS</b>
        </div>
      )}

      {asking && (
        <ContactSheet
          text={message()}
          onClose={() => setAsking(false)}
          onSave={(number) => {
            save({ emergencyContact: number })
            setAsking(false)
            sendTo(number)
          }}
          onShare={shareInstead}
        />
      )}
    </>
  )
}

const call112 = () => import('./native').then((native) => native.openExternal('tel:112'))

/**
 * Rendue dans `document.body`, pas à sa place dans l'arbre.
 *
 * `position: fixed` se cale sur la fenêtre — sauf si un ancêtre porte une
 * transformation, un filtre ou un `contain`, ce qui en fait un bloc conteneur.
 * Le panneau latéral en est un : la feuille s'y retrouvait enfermée, alignée en
 * bas d'une zone qui défile, donc hors de l'écran. Un portail la sort de cet
 * arbre-là sans rien changer à sa logique.
 */
function ContactSheet({ text, onClose, onSave, onShare }) {
  const [number, setNumber] = useState('')
  const panel = useModal(onClose)

  return createPortal(
    <div className="asksheet" onClick={onClose}>
      <div className="asksheet__panel" ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('Contact d’urgence')} onClick={(e) => e.stopPropagation()}>
        <header className="runsheet__head">
          <p><b>{t('Prévenir qui ?')}</b></p>
          <button onClick={onClose} aria-label={t('Annuler')}><Icon name="close" size={22} /></button>
        </header>
        <p className="sosbubble">{text}</p>
        <input
          className="field sosfield"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          aria-label={t('Numéro à prévenir')}
          placeholder="06 12 34 56 78"
          value={number}
          onChange={(e) => setNumber(e.target.value)}
        />
        <button className="wide wide--sos" disabled={number.replace(/\D/g, '').length < 6} onClick={() => onSave(number)}>{t('Préparer le message')}</button>
        <div className="sostwo">
          <button className="wide" onClick={onShare}><Icon name="share" size={20} />{t('Autre appli')}</button>
          {/* Le numéro d'urgence de toute l'Europe ; le téléphone demande avant d'appeler. */}
          <button className="wide" onClick={call112}><Icon name="phone" size={20} />{t('Appeler le 112')}</button>
        </div>
        <p className="muted small">{t('Le numéro reste sur ce téléphone, et c’est toi qui envoies le message.')}</p>
      </div>
    </div>,
    document.body,
  )
}
