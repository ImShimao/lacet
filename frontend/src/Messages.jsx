import { useState } from 'react'
import Icon from './Icon.jsx'
import { t } from './i18n'

/**
 * Un message à la fois : le premier de la liste (`messages.js`), les autres à un
 * toucher. Les points disent combien attendent.
 */
export default function Messages({ list }) {
  const [shown, setShown] = useState(null)
  if (!list.length) return null
  // Tenu par sa clé et non par son rang : la liste change dès qu'on en règle un.
  const i = Math.max(0, list.findIndex((m) => m.key === shown))
  const { key, icon, title, sub, warn, action, onAct, onClose } = list[i]
  const many = list.length > 1
  const Text = many ? 'button' : 'div'
  return (
    <div className={warn ? 'msg msg--warn' : 'msg'}>
      <Text
        className="msg__text"
        {...(many && {
          onClick: () => setShown(list[(i + 1) % list.length].key),
          'aria-label': t('{title}, {sub}. Message suivant ({n} sur {total})', { title, sub, n: i + 1, total: list.length }),
        })}
      >
        <i><Icon name={icon} size={23} strokeWidth={2} /></i>
        <span key={key} role={many ? undefined : 'status'}>
          <b>{title}</b>
          <small>{sub}</small>
          {many && <em aria-hidden="true">{list.map((m, n) => <u key={m.key} className={n === i ? 'on' : undefined} />)}</em>}
        </span>
      </Text>
      {action && onAct && <button className="msg__act" onClick={onAct}>{action}</button>}
      {!(action && onAct) && onClose && (
        <button className="msg__close" onClick={onClose} aria-label={t('Masquer')}><Icon name="close" size={18} /></button>
      )}
    </div>
  )
}
