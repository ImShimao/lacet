/**
 * « La mienne » : on écrit sa séance, Milo répond et la dessine à mesure.
 *
 * Il ne sait que le français (`milo.js`), et l'accueil n'ouvre cette page que dans
 * cette langue : ses phrases ne passent donc pas par les dictionnaires. S'il manque
 * un chiffre, il le demande, et rien ne se cherche avant la réponse.
 */
import { useRef, useState } from 'react'
import Frieze from './Frieze.jsx'
import Icon, { SolidIcon } from './Icon.jsx'
import Logo from './Logo.jsx'
import { CHOICES, EXAMPLES, asWritten, readWorkout, understood } from './milo'
import { readPhrase } from './phrase'
import { minutes } from './runFormat'
import useAboveKeyboard from './useAboveKeyboard'
import useModal from './useModal'
import { friezeOf, isKept, partWords } from './workouts'
import { t } from './i18n'

/** Une boucle demandée ici par erreur : le dire vaut mieux que « pas compris ». */
const isLoop = (text) => {
  const read = readPhrase(text)
  return ['km', 'kmMin', 'kmMax', 'min'].some((k) => read[k] != null)
}

/** Ce que Milo répond, en une phrase. */
function says(text, got, total) {
  if (!text.trim()) return <>Écris ta séance, <b>comme tu la dirais.</b></>
  if (got?.problem) return got.problem
  if (!got) return isLoop(text) ? <>Ça, c’est <b>une boucle</b> : elle se demande sur l’accueil.</> : <>Dis-moi <b>combien de fois</b>, et combien de temps.</>
  if (got.ask === 'effort') return <>{got.about} : <b>combien de temps ?</b></>
  if (got.ask === 'rest') return <>Entre deux : <b>combien de temps doucement ?</b></>
  if (got.offered) return <>Je te propose <b>{got.titles[0]}</b>, environ {total} en tout.</>
  return <><b>Compris !</b> Environ {total} en tout.</>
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
  const total = bars && <span className="milo__time">{minutes(Math.round(bars.reduce((sum, b) => sum + b.s, 0) / 60))}</span>
  const ready = draft && !got.ask ? { ...draft, text, answers, name: got.titles.join(' + ') } : null
  const mine = Boolean(ready) && isKept(kept, ready)
  const find = () => ready && onFind(ready)
  return (
    <div className="search milo" ref={panel} role="dialog" aria-modal="true" aria-label="Ta séance, à Milo">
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
          placeholder="8 fois 1 min vite…"
          onChange={(e) => {
            setText(e.target.value)
            if (!e.target.value.trim()) setAnswers({})
          }}
          aria-label="Ta séance"
        />
        {text && (
          <button type="button" className="search__clear" onMouseDown={(e) => e.preventDefault()} onClick={() => { setText(''); setAnswers({}) }} aria-label={t('Effacer')}><Icon name="close" size={15} /></button>
        )}
      </form>
      <div className="search__body" ref={body}>
        <div className="milo__says">
          <Logo size={38} />
          <p aria-live="polite"><small>Milo</small>{says(text, got, total)}</p>
          {ready && (
            <button className={`heart ${mine ? 'heart--on' : ''}`} onClick={() => onKeep(ready)} aria-pressed={mine} aria-label={mine ? t('Ne plus garder cette séance') : t('Garder cette séance')}>
              {mine ? <SolidIcon name="heart" size={25} /> : <Icon name="heart" size={25} />}
            </button>
          )}
        </div>
        {!text.trim() && (
          <div className="milo__examples">
            {EXAMPLES.map((x) => <button key={x} onClick={() => setText(x)}>« {x} »</button>)}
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
            <p><span>{minutes(Math.round(bars[0].s / 60))}</span><span>{got.titles.join(' + ')}</span><span>{t('retour')}</span></p>
          </div>
        )}
        {ready && <button className="btn btn--primary btn--big" onClick={find}><Icon name="search" size={20} />{t('Trouver où')}</button>}
        {got?.unknown.length > 0 && <p className="milo__lost"><b>{got.unknown.map((w) => `« ${asWritten(text, w)} »`).join(', ')}</b> : pas compris, je fais sans.</p>}
        {got?.notes?.map((note) => <p key={note} className="milo__note">{note}</p>)}
      </div>
    </div>
  )
}
