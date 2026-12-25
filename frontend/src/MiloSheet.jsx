/**
 * On écrit sa séance, Milo répond et la dessine à mesure, dans la langue de l'app.
 *
 * S'il manque un chiffre, il le demande, et rien ne se cherche avant la réponse. Ce
 * qu'il a compris se relit sous le dessin, la pause comprise : c'est là qu'on voit une
 * faute de frappe.
 */
import { useRef, useState } from 'react'
import Frieze from './Frieze.jsx'
import Icon, { SolidIcon } from './Icon.jsx'
import Logo from './Logo.jsx'
import { CHOICES, asWritten, asksLoop, examples, readWorkout, understood } from './milo'
import { minutes } from './runFormat'
import useAboveKeyboard from './useAboveKeyboard'
import useModal from './useModal'
import { KINDS, friezeOf, isKept, partWords } from './workouts'
import { t } from './i18n'

/** Ce que Milo répond : le principal en gras, puis le temps que ça prend. */
function says(text, got, total) {
  if (!text.trim()) return [t('Écris ta séance'), t('comme tu la dirais')]
  if (got?.problem) return [got.problem]
  // Une boucle demandée ici par erreur : le dire vaut mieux que « pas compris ».
  if (!got) return asksLoop(text) ? [t('Ça, c’est une boucle.'), t('Elle se demande sur l’accueil.')] : [t('Combien de fois, et combien de temps ?')]
  if (got.ask === 'effort') return [t('{v} : combien de temps ?', { v: got.about })]
  if (got.ask === 'rest') return [t('Entre deux : combien de temps doucement ?')]
  return [got.offered ? t('Je te propose {v}.', { v: got.titles[0] }) : t('Compris !'), t('Environ {v} en tout.', { v: total })]
}

/** La pause retenue, quand c'est partout la même : « 1 min 30 doucement ». */
function restOf({ kind, slow, parts }) {
  const rests = new Set(parts ? parts.filter((p) => !p.fast && !p.back).map(partWords) : slow ? [partWords(slow)] : [])
  return rests.size === 1 ? `${[...rests][0]} ${t(KINDS[kind].slow)}` : null
}

export default function MiloSheet({ workout = null, easy, kept = [], onKeep, onFind, onClose }) {
  const [text, setText] = useState(workout?.text ?? '')
  const [answers, setAnswers] = useState(workout?.answers ?? {})
  const panel = useModal(onClose)
  const body = useRef(null)
  useAboveKeyboard(body)

  const got = understood(readWorkout(text), answers, easy)
  const draft = got?.workout
  const bars = draft && friezeOf(draft, easy)
  // Un temps coupé en deux, « 1 h » puis « 05 » à la ligne, se lisait mal.
  const total = bars && minutes(Math.round(bars.reduce((sum, b) => sum + b.s, 0) / 60)).replace(/ /g, '\u00a0')
  const ready = draft && !got.ask ? { ...draft, text, answers, name: got.titles.join(' + ') } : null
  const rest = ready && restOf(ready)
  const mine = Boolean(ready) && isKept(kept, ready)
  const [lead, more] = says(text, got, total)
  const find = () => ready && onFind(ready)
  return (
    <div className="search milo" ref={panel} role="dialog" aria-modal="true" aria-label={t('Écris ta séance')}>
      <form
        className="search__field"
        onSubmit={(e) => {
          e.preventDefault()
          find()
        }}
      >
        <button type="button" className="search__back" onClick={onClose} aria-label={t('Retour')}><Icon name="chevronLeft" size={24} /></button>
        <input
          type="search"
          data-autofocus
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          enterKeyHint="search"
          value={text}
          placeholder={`${t('{n} fois {v}', { n: 8, v: '1 min' })}…`}
          onChange={(e) => {
            setText(e.target.value)
            if (!e.target.value.trim()) setAnswers({})
          }}
          aria-label={t('Ta séance')}
        />
        {text && (
          <button type="button" className="search__clear" onMouseDown={(e) => e.preventDefault()} onClick={() => { setText(''); setAnswers({}) }} aria-label={t('Effacer')}><Icon name="close" size={15} /></button>
        )}
      </form>
      <div className="search__body" ref={body}>
        <div className="milo__says">
          <Logo size={38} />
          <p aria-live="polite"><small>Milo</small><b>{lead}</b>{more && <> <span>{more}</span></>}</p>
          {ready && (
            <button className={`heart ${mine ? 'heart--on' : ''}`} onClick={() => onKeep(ready)} aria-pressed={mine} aria-label={mine ? t('Ne plus garder cette séance') : t('Garder cette séance')}>
              {mine ? <SolidIcon name="heart" size={25} /> : <Icon name="heart" size={25} />}
            </button>
          )}
        </div>
        {!text.trim() && (
          <div className="milo__examples">
            {examples().map((x) => <button key={x.text} onClick={() => setText(x.text)}>{x.text}</button>)}
          </div>
        )}
        {got?.ask && (
          <div className="milo__choices">
            {CHOICES[got.ask].map((part) => <button key={partWords(part)} onClick={() => setAnswers({ ...answers, [got.ask]: part })}>{partWords(part)}</button>)}
          </div>
        )}
        {bars && (
          <div className="milo__read">
            <Frieze bars={bars} size="mid" />
            <p>
              <span>{minutes(Math.round(bars[0].s / 60))}</span>
              <span><b>{got.titles.join(' + ')}</b>{rest && <small>{rest}</small>}</span>
              <span>{t('retour')}</span>
            </p>
          </div>
        )}
        {ready && <button className="btn btn--primary btn--big" onClick={find}><Icon name="search" size={20} />{t('Trouver où')}</button>}
        {got?.unknown.length > 0 && <p className="milo__lost">{t('Pas compris, je fais sans :')} <b>{got.unknown.map((w) => asWritten(text, w)).join(', ')}</b></p>}
        {got?.notes?.map((note) => <p key={note} className="milo__note">{note}</p>)}
      </div>
    </div>
  )
}
