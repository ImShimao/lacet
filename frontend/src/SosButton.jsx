import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { describePlace } from './api'
import { load, save } from './storage'
import { helpText, shareText, textTo } from './contact'
import Icon from './Icon.jsx'
import useModal from './useModal'

import { t } from './i18n'
// Appui long, en millisecondes, avant que le SOS ne s'arme. Un bouton d'alerte
// posé à côté de « Terminer », sur un écran qu'on touche en courant, part tout
// seul au premier frôlement. L'appui maintenu est la seule protection qui ne
// demande pas de lire quoi que ce soit.
const HOLD_MS = 900
// Ce qu'on laisse à l'adresse pour arriver, compté depuis le début de l'appui :
// elle vient d'internet, et un appel à l'aide n'attend pas le réseau.
const ADDRESS_MS = 2400

/**
 * Alerte un proche : adresse, position, distance parcourue, temps écoulé.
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
  const [preparing, setPreparing] = useState(false)
  // Le message, quand il attend un numéro : celui qu'on lit est celui qui part.
  const [asking, setAsking] = useState(null)
  const place = useRef(null)
  const timer = useRef(null)
  const raf = useRef(null)

  useEffect(() => () => {
    clearTimeout(timer.current)
    cancelAnimationFrame(raf.current)
  }, [])

  const begin = () => {
    if (preparing) return
    // Un second doigt sur le bouton relançait un minuteur sans arrêter le
    // premier : lever la main n'annulait que le dernier, et l'alerte partait
    // quand même. Un appui à la fois.
    cancel()
    const [lon, lat] = position?.current ?? []
    place.current = lat == null ? null : Promise.race([describePlace(lat, lon), new Promise((late) => setTimeout(late, ADDRESS_MS))])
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

  async function fire() {
    cancel()
    setPreparing(true)
    const near = await place.current
    setPreparing(false)
    const text = helpText({ point: position?.current, place: near?.label, distance, elapsed })
    const contact = load().emergencyContact
    if (contact) sendTo(contact, text)
    else setAsking(text)
  }

  const sendTo = (contact, text) => textTo(contact, text, t('Lacet — besoin d’aide'))

  async function shareInstead() {
    await shareText(asking, t('Lacet — besoin d’aide'))
    setAsking(null)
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
      {(held > 0 || preparing) && (
        <div className="sos" role="status">
          <i style={{ transform: `scaleX(${preparing ? 1 : held})` }} />
          <p>
            <b>{preparing ? t('Je prépare le message') : t('Garde appuyé')}</b>
            {!preparing && <span>{t('lâche pour annuler')}</span>}
          </p>
          <b>SOS</b>
        </div>
      )}

      {asking && (
        <ContactSheet
          text={asking}
          onClose={() => setAsking(null)}
          onSave={(number) => {
            save({ emergencyContact: number })
            setAsking(null)
            sendTo(number, asking)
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
