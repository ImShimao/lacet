/**
 * « Tes anciennes sorties » : les fichiers d'une montre ou d'une autre app, lus
 * d'un coup, montrés, puis ajoutés. Rien n'entre avant le bouton du bas.
 */
import { useRef, useState } from 'react'
import { effortFor, learnedPace } from './effort'
import { km, pace } from './format'
import Icon from './Icon.jsx'
import { bestKms } from './knownRoutes'
import { readRuns } from './oldRuns'
import { LoopShape } from './RouteCards.jsx'
import { unitLabel } from './units'
import useModal from './useModal'
import { t, tn, locale } from './i18n'

const SHOWN = 12

export default function OldRuns({ history, onAdd, onClose }) {
  const panel = useModal(onClose)
  const field = useRef(null)
  // `null` : rien de choisi ; `{ done, total }` : on lit ; `{ runs, … }` : trouvées.
  const [state, setState] = useState(null)

  const read = async (event) => {
    const files = [...(event.target.files ?? [])]
    event.target.value = ''
    if (!files.length) return
    setState({ done: 0, total: 0 })
    setState(await readRuns(files, history, (done, total) => setState({ done, total })))
  }

  const runs = state?.runs
  const reading = state && !runs
  const choose = () => field.current?.click()

  return (
    <div className="modal modal--page">
      <div className="modal__panel oldruns" ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('Tes anciennes sorties')}>
        <div className="modal__head">
          <button onClick={onClose} aria-label={t('Retour')}><Icon name="chevronLeft" size={24} /></button>
          <h2>{t('Tes anciennes sorties')}</h2>
          <span />
        </div>
        {/* Sans filtre de type : iOS grise les fichiers de montre, qu'il ne connaît pas. */}
        <input ref={field} type="file" multiple hidden onChange={read} aria-label={t('Choisir mes fichiers')} />

        <div className="modal__body">
          {runs?.length > 0 ? (
            <Found state={state} history={history} />
          ) : reading ? (
            <div className="oldruns__wait" role="status">
              <Icon name="spinner" size={30} />
              <b>{state.total ? `${state.done} / ${state.total}` : t('Ouverture…')}</b>
            </div>
          ) : (
            <>
              {runs && <div className="notice"><b>{t('Rien de nouveau dans ces fichiers.')}</b><Left state={state} /></div>}
              <ol className="oldruns__how">
                <li><b>{t('Télécharge tes sorties')}</b><span>{t('sur le site de Strava, de Garmin ou de ta montre')}</span></li>
                <li><b>{t('Choisis le fichier ici')}</b><span>{t('un seul ou plusieurs, même un dossier zip')}</span></li>
                <li><b>{t('Lacet te les montre')}</b><span>{t('rien n’est ajouté sans toi')}</span></li>
              </ol>
            </>
          )}
          <p className="oldruns__lock"><Icon name="lock" size={19} />{t('Lues sur ton téléphone, envoyées nulle part.')}</p>
        </div>

        <div className="modal__foot">
          {runs?.length > 0 ? (
            <button className="btn btn--primary btn--big" onClick={() => onAdd(runs)}>{tn('Ajouter {n} sortie', 'Ajouter {n} sorties', runs.length, { n: runs.length })}</button>
          ) : (
            <button className="btn btn--primary btn--big" onClick={choose} disabled={Boolean(reading)}>{t('Choisir mes fichiers')}</button>
          )}
        </div>
      </div>
    </div>
  )
}

const monthOf = (iso, year) => new Date(iso).toLocaleDateString(locale(), { month: 'short', ...(year && { year: 'numeric' }) })

function Found({ state, history }) {
  const { runs } = state
  const metres = runs.reduce((sum, r) => sum + r.actual_distance_m, 0)
  const [last, first] = [runs[0].ranAt, runs.at(-1).ranAt]
  const years = first.slice(0, 4) !== last.slice(0, 4)
  const [a, b] = [monthOf(first, years), monthOf(last, years)]
  const rest = runs.length - (SHOWN - 1)
  const tiles = runs.length > SHOWN ? runs.slice(0, SHOWN - 1) : runs

  const all = [...runs, ...history]
  const flat = learnedPace(all)
  const habit = effortFor({ distance_m: 1 }, all)?.habit
  const bests = bestKms(all)
  const rows = [
    flat && ['clock', t('Ton allure'), t('{v} à plat', { v: pace(flat) })],
    habit && ['mountain', t('Ton effort habituel'), t('{v} à plat', { v: `${km(habit.flat_m, 1)} ${unitLabel()}` })],
    bests.length > 0 && ['medal', t('Tes records'), `${new Intl.ListFormat(locale()).format(bests.map(String))} km`],
  ].filter(Boolean)

  return (
    <>
      <div className="oldruns__sum">
        <p><b>{runs.length}</b><span>{tn('sortie trouvée', 'sorties trouvées', runs.length)}</span></p>
        <p><b>{km(metres, 0)}</b><span>{a === b ? `${unitLabel()}, ${a}` : t('{unit}, de {a} à {b}', { unit: unitLabel(), a, b })}</span></p>
      </div>
      <div className="oldruns__grid" aria-hidden="true">
        {tiles.map((r) => <i key={r.ranAt}><LoopShape geometry={r.track} size={58} /></i>)}
        {runs.length > SHOWN && <i>+{rest}</i>}
      </div>
      <Left state={state} />
      {rows.length > 0 && (
        <section className="oldruns__gives">
          <h3>{t('Lacet en tire')}</h3>
          {rows.map(([icon, name, value]) => <p key={icon}><Icon name={icon} size={21} /><b>{name}</b><span>{value}</span></p>)}
        </section>
      )}
    </>
  )
}

/** Ce qui est resté de côté, et pourquoi : un compte qui ne tombe pas juste inquiète. */
function Left({ state: { same, others, unread } }) {
  const parts = [
    same > 0 && tn('{n} déjà dans Lacet', '{n} déjà dans Lacet', same, { n: same }),
    others > 0 && tn('{n} autre activité', '{n} autres activités', others, { n: others }),
    unread > 0 && tn('{n} illisible ou sans tracé', '{n} illisibles ou sans tracé', unread, { n: unread }),
  ].filter(Boolean)
  return parts.length > 0 && <p className="oldruns__left">{t('Laissées de côté :')} {parts.join(', ')}</p>
}
