/**
 * Régler une séance, en pleine page : son dessin, trois compteurs, et le temps
 * qu'elle prendra en tout. Le reste — où la courir — est l'affaire de Lacet.
 */
import { useState } from 'react'
import { Segmented } from './Controls.jsx'
import Frieze from './Frieze.jsx'
import Icon, { SolidIcon } from './Icon.jsx'
import { haptic } from './platform'
import { minutes } from './runFormat'
import useModal from './useModal'
import { KINDS, TIMES, friezeOf, inMetres, isKept, partText, step, warmSeconds } from './workouts'
import { t } from './i18n'

function Counter({ value, unit = null, word, tone, onStep, low = false, high = false }) {
  const turn = (d) => {
    haptic('tickHaptic')
    onStep(d)
  }
  return (
    <div className={`counter counter--${tone}`}>
      <p aria-live="polite"><b data-long={value.length > 2 || undefined}>{value}</b>{unit && <small>{unit}</small>}</p>
      <span>{word}</span>
      <div>
        <button onClick={() => turn(-1)} disabled={low} aria-label={t('Moins, {word}', { word })}><Icon name="minus" size={22} /></button>
        <button onClick={() => turn(1)} disabled={high} aria-label={t('Plus, {word}', { word })}><Icon name="plus" size={22} /></button>
      </div>
    </div>
  )
}

/** Un compteur de temps ou de mètres : ses deux bouts se grisent. */
const PartCounter = ({ part, word, tone, onChange }) => {
  const [value, unit] = partText(part)
  const at = JSON.stringify(part)
  return (
    <Counter
      {...{ value, unit, word, tone }}
      low={JSON.stringify(step(part, -1)) === at}
      high={JSON.stringify(step(part, 1)) === at}
      onStep={(d) => onChange(step(part, d))}
    />
  )
}

export default function WorkoutSheet({ workout, easy, kept = [], onKeep, onFind, onClose }) {
  const [w, setW] = useState(workout)
  const panel = useModal(onClose)
  const set = (patch) => setW((x) => ({ ...x, ...patch }))
  const kind = KINDS[w.kind]
  const hill = w.kind === 'hill'
  const bars = friezeOf(w, easy)
  const total = bars.reduce((sum, b) => sum + b.s, 0)
  const mine = isKept(kept, w)
  return (
    <div className="modal modal--page">
      <div className="modal__panel workout" ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t(kind.label)}>
        <div className="modal__head">
          <button onClick={onClose} aria-label={t('Retour')}><Icon name="chevronLeft" size={24} /></button>
          <h2>{t(kind.label)}</h2>
          <button className={`heart ${mine ? 'heart--on' : ''}`} onClick={() => onKeep(w)} aria-pressed={mine} aria-label={mine ? t('Ne plus garder cette séance') : t('Garder cette séance')}>
            {mine ? <SolidIcon name="heart" size={25} /> : <Icon name="heart" size={25} />}
          </button>
        </div>
        <div className="modal__body">
          <div className="workout__pic">
            <Frieze bars={bars} size="big" />
            <p><span>{t('{n} min pour chauffer', { n: warmSeconds(w.kind) / 60 })}</span><span>{t('retour tranquille')}</span></p>
          </div>
          {!hill && (
            <Segmented
              options={[{ key: 's', label: t('En minutes') }, { key: 'm', label: t('En mètres') }]}
              value={w.fast.m ? 'm' : 's'}
              onChange={(key) => setW(inMetres(w, easy, key === 'm'))}
            />
          )}
          <div className="counters">
            <Counter value={String(w.n)} word={t('fois')} tone="times" low={w.n <= TIMES[0]} high={w.n >= TIMES[1]} onStep={(d) => set({ n: w.n + d })} />
            <PartCounter part={w.fast} word={t(kind.fast)} tone="fast" onChange={(fast) => set({ fast })} />
            {!hill && <PartCounter part={w.slow} word={t(kind.slow)} tone="slow" onChange={(slow) => set({ slow })} />}
          </div>
          <p className="workout__voice">
            <Icon name="volume" size={24} />
            <span><b>{t('La voix te dit quand changer')}</b><small>{hill ? t('et tu redescends tranquillement') : t('écran verrouillé aussi')}</small></span>
          </p>
        </div>
        <div className="modal__foot workout__foot">
          <p><b>{minutes(Math.round(total / 60))}</b><span>{t('en tout, environ')}</span></p>
          <button className="btn btn--primary btn--big" onClick={() => onFind(w)}><Icon name="search" size={20} />{t('Trouver où')}</button>
        </div>
      </div>
    </div>
  )
}
