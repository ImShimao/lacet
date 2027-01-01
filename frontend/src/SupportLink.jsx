import { isNative } from './platform'
import { t } from './i18n'

// L'adresse d'assistance, la même que dans App Store Connect et la page de confidentialité.
export const CONTACT = 'contact.lacetapp@gmail.com'

/**
 * Écrire à l'assistance : un vrai lien e-mail, que le système confie à la
 * messagerie par défaut (Mail, Gmail…). Sans aucune messagerie installée, le
 * toucher ne faisait rien : l'adresse se copie alors, et `onNote` le dit.
 * `subject` et `body` préparent le message ; la personne l'envoie elle-même.
 */
export default function SupportLink({ subject, body, onNote, className, children }) {
  const href = `mailto:${CONTACT}${subject ? `?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` : ''}`
  const copy = () => navigator.clipboard.writeText(CONTACT).then(() => onNote(`${CONTACT} · ${t('Adresse copiée.')}`), () => onNote(CONTACT))
  const write = async (event) => {
    // Un navigateur ne dit pas si une messagerie s'est ouverte : on copie toujours.
    if (!isNative()) return copy()
    event.preventDefault()
    const { completed } = await import('./native').then((n) => n.openExternal(href)).catch(() => ({ completed: false }))
    if (!completed) await copy()
  }
  return <a href={href} className={className} onClick={write}>{children}</a>
}
