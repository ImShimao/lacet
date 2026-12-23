import { useState } from 'react'
import { t } from './i18n'
import { RunSign, WalkSign } from './Pictos.jsx'
import { addReport, removeReport } from './reports'
import { metres } from './SafetyPanel.jsx'

/** Ce que veut dire chaque réponse : le genre à garder, ou rien à noter. */
const ASKS = {
  walk: { title: 'Y avait-il un trottoir ?', yes: 'walk', no: 'nowalk' },
  avoid: { title: 'Éviter cette rue la prochaine fois ?', yes: 'avoid', no: null },
}

/**
 * Les questions du retour, une à la fois (`questions.js`).
 *
 * Un doigt fatigué se trompe : la dernière réponse reste à l'écran avec
 * « Annuler », et tout se relit ensuite dans « Passages signalés ».
 */
export default function AfterRun({ questions }) {
  const [at, setAt] = useState(0)
  const [last, setLast] = useState(null)
  const q = questions[at]
  if (!q && !last) return null

  const answer = (kind) => {
    setLast(kind ? { id: addReport({ lon: q.mid[0], lat: q.mid[1], kind, line: q.line, name: q.name || null })[0].id, kind, name: q.name, at } : null)
    setAt(at + 1)
  }
  const undo = () => {
    removeReport(last.id)
    setAt(last.at)
    setLast(null)
  }

  return (
    <section className="afterrun" aria-live="polite">
      {last && (
        <div className="afterrun__noted">
          {last.kind === 'walk' ? <WalkSign size={36} /> : <RunSign name={last.kind} size={36} />}
          <p>
            <b>{t('Noté')}</b>
            <span>{last.kind === 'walk' ? t('trottoir confirmé') : t('évité la prochaine fois')}</span>
          </p>
          <button className="btn btn--fit" onClick={undo}>{t('Annuler')}</button>
        </div>
      )}
      {q && (
        <>
          <div className="afterrun__ask">
            <RunSign name="road" size={48} />
            <p>
              <b>{t(ASKS[q.kind].title)}</b>
              <span>{q.name || t('Route sans nom')} · <i>{metres(q.length_m)}</i></span>
            </p>
          </div>
          <div className="afterrun__two">
            <button className="btn" onClick={() => answer(ASKS[q.kind].no)}>{t('Non')}</button>
            <button className="btn" onClick={() => answer(ASKS[q.kind].yes)}>{t('Oui')}</button>
          </div>
          <button className="afterrun__skip" onClick={() => answer(null)}>{t('Je ne sais pas')}</button>
        </>
      )}
    </section>
  )
}
