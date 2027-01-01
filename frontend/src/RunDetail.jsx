import { useEffect, useMemo, useRef, useState } from 'react'
import Icon, { SolidIcon } from './Icon.jsx'
import AscentNote from './AscentNote.jsx'
import EffortBars from './EffortBars.jsx'
import OfflineControl from './OfflineControl.jsx'
import RunRhythm from './RunRhythm.jsx'
import ShareSheet from './ShareSheet.jsx'
import { downloadRun, shareRunReport } from './api'
import { announcing, arrivalText, contactOf, textTo } from './contact'
import { effortOf, runEnergy } from './effort'
import { duration, endsElsewhere, km, lapTime, pace, unitWords } from './format'
import { distanceRecords, records, standing } from './knownRoutes'
import { roundedDistance } from './runFormat'
import { batteryUse } from './runLog'
import { climbProfile, paceBySlope } from './runTrace'
import { paceLabel, speedIn, speedLabel, unitLabel } from './units'

import { t, tn, locale, dec, lang } from './i18n'
import { stepText, routeName } from './stepText'
import AfterRun from './AfterRun.jsx'
import LoopOpinion from './LoopOpinion.jsx'
/**
 * La page d'une sortie : la même à l'arrivée (`ending`) et des mois après.
 *
 * Il y en avait deux, qui montraient presque les mêmes chiffres dans deux ordres
 * différents. L'ordre est celui du regard, essoufflé : la distance, le temps, ce
 * qui se fête ; puis les dessins ; et, repliés en bas, le plan, la voix et la
 * façon dont c'est mesuré. La carte, derrière, montre la trace courue.
 *
 * Une sortie ancienne peut n'avoir ni trace, ni altitudes, ni temps au
 * kilomètre : chaque partie s'efface alors, rien ne s'invente.
 *
 * `onKeep` : garder le parcours en favori ; `onReverse` : le préparer dans
 * l'autre sens ; `onAnnotate` : noter le ressenti ; `sharing`, `onSharing` : le
 * partage, que le bouton posé sur la carte ouvre aussi.
 */
export default function RunDetail({
  entry,
  history = [],
  weightKg = 70,
  mapStyle,
  ending = false,
  questions = [],
  onClose,
  onReplay,
  onRename,
  onAnnotate,
  onDelete,
  onKeep,
  kept = false,
  onReverse,
  sharing = false,
  onSharing,
}) {
  const [confirm, setConfirm] = useState(false)
  // Les sorties d'avant celle-ci : relue plus tard, elle reste la « 3ᵉ fois sur
  // ce chemin » qu'elle était ce jour-là. Calculé une fois par sortie : c'est
  // une comparaison de tracés point à point sur tout l'historique.
  const { rang, effort, best, bests } = useMemo(() => {
    const before = history.filter((r) => new Date(r.ranAt) < new Date(entry.ranAt))
    return { rang: standing(entry, before), effort: effortOf(entry, before), best: records(entry, before), bests: distanceRecords(entry, before) }
  }, [entry, history])
  const distance = entry.actual_distance_m || 0
  const seconds = entry.actual_duration_s || 0
  const bike = entry.sport === 'bike'
  const perKm = distance > 100 ? seconds / (distance / 1000) : 0
  const speed = (seconds > 0 ? speedIn((distance / seconds) * 3.6) : 0).toFixed(1).replace('.', dec())
  const planned = entry.free ? null : entry.distance_m || null
  const gap = planned ? distance - planned : null
  const kcal = Math.round(runEnergy(entry, weightKg))
  const shown = useCountUp(distance, ending)
  const verdict = ending ? verdictOf({ rang, bests, best, gap }) : null
  const facts = [
    entry.actual_ascent_m != null && [`+${entry.actual_ascent_m} m`, t('montée')],
    entry.actual_descent_m != null && [`−${entry.actual_descent_m} m`, t('descente')],
    kcal > 0 && [kcal.toLocaleString(locale()), t('kcal, est.')],
    distance > 100 && (bike ? [pace(perKm), paceLabel()] : [speed, speedLabel()]),
  ].filter(Boolean)
  const feeling = onAnnotate && <Feeling key={entry.ranAt} entry={entry} onChange={onAnnotate} />

  return (
    <div className="panel panel--sheet rundet">
      {sharing && <ShareSheet entry={entry} verdict={verdict} mapStyle={mapStyle} onClose={() => onSharing(false)} />}
      <div className="sheet__head rundet__head">
        {!ending && <button className="sheet__back" onClick={onClose} aria-label={t('Retour aux sorties')}><Icon name="chevronLeft" size={22} /></button>}
        {entry.grade && <span className={`grade grade--big grade--${entry.grade}`}>{entry.grade}</span>}
        <div className="rundet__name">
          {ending && (
            <h2>
              {!entry.arrived ? t('Sortie enregistrée') : endsElsewhere(entry.track) ? t('Arrivé à destination') : t('Boucle bouclée')}
              <em>{best.monthCount > 1 ? t('{n}ᵉ du mois', { n: best.monthCount }) : t('1ʳᵉ du mois')}</em>
            </h2>
          )}
          {/* Un champ, pas un bouton « renommer » : le nom se corrige là où on
              le lit. Il reprend sa forme de titre dès qu'on le quitte. */}
          {onRename ? (
            <label>
              <RenameField name={routeName(entry.name)} label={t('Nom de la sortie')} onRename={(nom) => onRename(entry, nom)} />
              <Icon name="pencil" size={18} />
            </label>
          ) : (
            <b>{routeName(entry.name)}</b>
          )}
        </div>
        {/* La fiche montée cache les boutons posés sur la carte. */}
        {!ending && onSharing && (
          <button className="rundet__share" onClick={() => onSharing(true)} aria-label={t('Partager la sortie en image')}><Icon name="share" size={22} /></button>
        )}
      </div>
      <p className="rundet__when">{whenLabel(entry.ranAt)}</p>

      <div className="rundet__top">
        <p className="rundet__big">
          <b>{km(shown)}</b>
          <span>{unitWords()}</span>
        </p>
        <p><b>{duration(seconds)}</b><span>{t('temps')}</span></p>
        {distance > 100 && (
          <p><b>{bike ? speed : pace(perKm)}</b><span>{bike ? speedLabel() : t('par {unit}', { unit: unitLabel() })}</span></p>
        )}
      </div>

      {ending && <Cheers rang={rang} best={best} bests={bests} verdict={verdict} bike={bike} distance={distance} />}
      {ending && questions.length > 0 && <AfterRun questions={questions} />}
      {ending && feeling}
      {ending && !entry.free && <LoopOpinion entry={entry} onKeep={onKeep} kept={kept} />}

      {entry.splits?.length > 0 && <RunRhythm splits={entry.splits} entry={entry} />}

      {facts.length > 0 && (
        <div className="rundet__facts">
          {facts.map(([value, name]) => <p key={name}><b>{value}</b><span>{name}</span></p>)}
        </div>
      )}

      {effort && <EffortBars effort={effort} entry={entry} />}
      <Climb entry={entry} />
      <SlopePace entry={entry} bike={bike} />
      {rang && <Standing entry={entry} rang={rang} />}
      {!ending && feeling}

      <div className="sheetrows">
        {gap !== null && (
          <Row icon="routes" name={t('Le parcours prévu')} value={`${km(planned, 1)} ${unitLabel()}`}>
            <PlanGap entry={entry} planned={planned} gap={gap} />
          </Row>
        )}
        {entry.spoken?.length > 0 && <Spoken spoken={entry.spoken} />}
        <Measured entry={entry} />
        {mapStyle && entry.geometry?.length > 1 && (
          <div className="sheetrow">
            <Icon name="offline" size={20} />
            <b>{t('Garder la carte hors ligne')}</b>
            <OfflineControl route={entry} mapStyle={mapStyle} />
          </div>
        )}
        {/* Le départ a été annoncé : le retour se dit d'un geste, ici, où l'on
            arrive. Pas tout seul — « Terminer » peut venir d'ailleurs que de
            la porte, et un « tout va bien » parti trop tôt rassurerait à tort. */}
        {ending && announcing() && (
          <button className="sheetrow" onClick={() => textTo(contactOf(), arrivalText(entry), t('Lacet — de retour'))}>
            <Icon name="home" size={20} />
            <b>{t('Prévenir que je suis de retour')}</b>
            <Icon name="chevronRight" size={18} />
          </button>
        )}
      </div>

      <div className="loopacts loopacts--row" role="group" aria-label={t('Cette sortie')}>
        {onKeep && (
          <button className={`loopact ${kept ? 'loopact--on' : ''}`} onClick={onKeep} aria-pressed={kept} aria-label={kept ? t('Retirer le parcours des favoris') : t('Garder ce parcours en favori')}>
            {kept ? <SolidIcon name="heart" size={20} /> : <Icon name="heart" size={20} />}
            <span>{t('Favori')}</span>
          </button>
        )}
        {/* La même boucle à l'envers est une autre sortie — les côtes en
            descente, le vent dans le dos : c'est en arrivant qu'on se le dit. */}
        {onReverse && (
          <button className="loopact" onClick={onReverse} aria-label={t('Préparer ce parcours dans l\'autre sens')}>
            <Icon name="uturn" size={20} />
            <span>{t('Autre sens')}</span>
          </button>
        )}
        {entry.track?.length > 1 && (
          <button className="loopact" onClick={() => downloadRun(entry)} aria-label={t('Exporter la trace en GPX')}>
            <Icon name="fileExport" size={20} />
            <span>GPX</span>
          </button>
        )}
        <button className="loopact" onClick={() => shareRunReport(entry)} aria-label={t('Envoyer le rapport de la sortie')}>
          <Icon name="chart" size={20} />
          <span>{t('Rapport')}</span>
        </button>
      </div>

      {/* Une sortie de test, un départ déclenché dans la poche : sans ça, le
          seul moyen de s'en débarrasser était d'effacer tout l'historique. */}
      {onDelete && (
        <div className="rundet__remove">
          {confirm ? (
            <div className="row">
              <button className="btn" onClick={() => setConfirm(false)}>{t('Annuler')}</button>
              <button className="btn btn--primary" onClick={() => onDelete(entry)}>{t('Supprimer définitivement')}</button>
            </div>
          ) : (
            <button onClick={() => setConfirm(true)}>{t('Supprimer cette sortie')}</button>
          )}
        </div>
      )}

      {ending ? (
        <div className="actionbar">
          <button className="btn btn--fit" onClick={() => onSharing?.(true)} aria-label={t('Partager la sortie en image')}>
            <Icon name="share" size={18} />{t('Partager')}</button>
          <button className="btn btn--primary" onClick={onClose}>{t('Terminer')}</button>
        </div>
      ) : (
        !entry.free && entry.geometry?.length > 1 && (
          <div className="actionbar">
            <button className="btn btn--primary" onClick={() => onReplay(entry)}>
              <Icon name="refresh" size={18} />{t('Refaire ce parcours')}</button>
          </div>
        )
      )}
    </div>
  )
}

/** Une ligne de la fiche qui s'ouvre sur son détail. */
function Row({ icon, name, value, children }) {
  return (
    <details className="more">
      <summary>
        <Icon name={icon} size={20} />
        <b>{name}</b>
        {value && <span>{value}</span>}
        <Icon name="chevronDown" size={18} />
      </summary>
      {children}
    </details>
  )
}

/** Comment les chiffres sont mesurés, pour qui se le demande : dit en clair, mais replié. */
function Measured({ entry }) {
  const battery = batteryUse(entry.diag)
  return (
    <Row icon="clock" name={t('Comment c\'est mesuré')} value={entry.paused_s > 0 ? t('pauses {time}', { time: duration(entry.paused_s) }) : null}>
      {entry.paused_s > 0 && (
        <p>{t('Chrono arrêté {v1} — feux, pauses : le temps ci-dessus est celui en mouvement.', { v1: duration(entry.paused_s) })}</p>
      )}
      {battery && (
        <p>
          {t('Batterie : {from} % au départ, {to} % à l\'arrivée.', battery)}
          {battery.charged && ` ${t('Le téléphone a chargé en route.')}`}
        </p>
      )}
      {entry.rerouted && <p>{t('Un nouveau chemin a été calculé en route.')}</p>}
      {entry.actual_ascent_m == null ? (
        <p>{t('Pas de dénivelé mesuré : ni le baromètre ni le GPS du téléphone n\'ont donné l\'altitude pendant cette sortie.')}</p>
      ) : (
        <AscentNote entry={entry} />
      )}
      {!entry.track?.length && <p>{t('La trace de cette sortie n\'est plus gardée. Les chiffres, eux, restent.')}</p>}
    </Row>
  )
}

/** Ce qui mérite d'être fêté à l'arrivée ; à défaut, ce que la sortie vaut, en une phrase. */
function Cheers({ rang, best, bests, verdict, bike, distance }) {
  const won = [
    rang?.record && [t('Ton meilleur passage ici, sur {count}', { count: rang.count }), gainText(rang, distance)],
    best.list.includes('longest') && [t('Ta plus longue sortie {v1}', { v1: bike ? t('à vélo') : t('à pied') })],
    best.list.includes('fastest') && [t('{v1}, sur 3 km ou plus', { v1: bike ? t('Ta vitesse la plus haute') : t('Ton allure la plus rapide') })],
    ...bests.map((b) => [bestLabel(b)]),
  ].filter(Boolean)
  if (!won.length && !verdict) return null
  return (
    <ul className="cheers">
      {(won.length ? won : [[verdict]]).map(([title, more]) => (
        <li key={title}>
          <Icon name={won.length ? 'medal' : 'check'} size={24} />
          <span>
            <b>{title}</b>
            {more && <em>{more}</em>}
          </span>
        </li>
      ))}
    </ul>
  )
}

const bestLabel = ({ km: n, seconds }) =>
  n === 1 ? t('Ton kilomètre le plus rapide : {v1}', { v1: lapTime(seconds) }) : t('Ton meilleur {n} km : {v2}', { n, v2: duration(seconds) })

// L'écart au plan qui se dit comme une réussite : au-delà, c'est un détour ou
// un raccourci, et `PlanGap` le montre sans le fêter.
const ON_PLAN_M = 150

/**
 * Ce que la sortie vaut, en une phrase — ou `null` quand il n'y a rien à dire
 * de vrai. Du plus parlant au moins : se comparer à soi sur ce chemin, un
 * record, la plus longue, puis la distance tenue.
 */
export function verdictOf({ rang, bests, best, gap }) {
  if (rang?.record) return t('Ton meilleur passage ici, sur {count}', { count: rang.count })
  if (rang) {
    const s = Math.abs(rang.vsPrevious)
    if (s < 2) return t('La même allure que la dernière fois ici')
    return t('{s} s/km {v2} que la dernière fois ici', { s, v2: rang.vsPrevious < 0 ? t('plus vite') : t('plus lent') })
  }
  if (bests.length) return bestLabel(bests[bests.length - 1])
  if (best.list.includes('longest')) return t('Ta plus longue sortie')
  if (gap !== null && Math.abs(gap) <= ON_PLAN_M) return t('À {v1} m de la distance prévue', { v1: Math.abs(Math.round(gap)) })
  return null
}

/**
 * Un nom qu'on corrige là où on le lit : ici, et dans la liste de « Mes
 * parcours ». Entrée valide, Échap renonce, quitter le champ garde.
 *
 * Échap gardait pourtant le nom tapé : le champ, quitté aussitôt, enregistrait
 * avec l'état d'avant l'annulation — React n'avait pas encore rendu le `null`.
 * Le renoncement passe donc par une référence, lue sur-le-champ.
 */
export function RenameField({ name, label, onRename, onDone, autoFocus = false }) {
  // Le nom en cours d'édition, ou `null` quand on ne le modifie pas.
  const [nom, setNom] = useState(null)
  const renonce = useRef(false)
  return (
    <input
      value={nom ?? name}
      aria-label={label}
      maxLength={60}
      autoFocus={autoFocus}
      onChange={(e) => setNom(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={() => {
        if (nom?.trim() && !renonce.current) onRename(nom)
        renonce.current = false
        setNom(null)
        onDone?.()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          renonce.current = true
          e.currentTarget.blur()
        }
      }}
    />
  )
}

/** Le prévu en regard du fait : distance, écart, D+ annoncé, note de sécurité. */
export function PlanGap({ entry, planned, gap }) {
  return (
    <div className="rundet__plan">
      <div>
        <span>{t('Prévu')}</span>
        <b>{km(planned, 1)} {unitLabel()}</b>
      </div>
      <div>
        <span>{t('Écart')}</span>
        <b className={Math.abs(gap) > 300 ? 'rundet__off' : ''}>
          {gap >= 0 ? '+' : '−'}
          {roundedDistance(Math.abs(gap))}
        </b>
      </div>
      {entry.ascent_m != null && (
        <div>
          <span>{t('D+ prévu')}</span>
          <b>{Math.round(entry.ascent_m)} m</b>
        </div>
      )}
      {entry.grade && (
        <div>
          <span>{t('Sécurité')}</span>
          <b className={`grade grade--${entry.grade}`}>{entry.grade}</b>
        </div>
      )}
    </div>
  )
}

/**
 * Se comparer à soi-même, sur le même chemin.
 *
 * C'est la seule comparaison qui veut dire quelque chose : ni un classement
 * contre des inconnus, ni un temps sur une distance ronde, mais **cette
 * boucle-là**, celle qu'on refait le dimanche, avec ses côtes et ses feux.
 *
 * L'allure est comparée plutôt que le temps brut : deux passages sur le même
 * chemin diffèrent de quelques centaines de mètres, et un temps brut ferait
 * passer un détour par la boulangerie pour un jour sans. Plus haut, plus vite.
 */
export function Standing({ entry, rang }) {
  const runs = [entry, ...rang.others.slice(0, 3)].reverse()
  const paces = runs.map(paceOf)
  const [low, high] = [Math.min(...paces), Math.max(...paces)]
  const at = (i) => [(100 * (i + 0.5)) / runs.length, high - low < 1 ? 50 : 15 + (70 * (paces[i] - low)) / (high - low)]
  const speedy = (r) => (entry.sport === 'bike' ? `${speedIn(3600 / paceOf(r)).toFixed(1).replace('.', dec())} ${speedLabel()}` : `${pace(paceOf(r))}${paceLabel()}`)
  return (
    <section className="runpart">
      <h3>{t('{count}ᵉ fois sur ce chemin', { count: rang.count })}<em>{gainText(rang, entry.actual_distance_m)}</em></h3>
      <div className="passes">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polyline points={runs.map((_, i) => at(i).join(',')).join(' ')} />
        </svg>
        {runs.map((_, i) => <i key={i} style={{ left: `${at(i)[0]}%`, top: `${at(i)[1]}%` }} />)}
      </div>
      <ol className="passes__names">
        {runs.map((r) => (
          <li key={r.ranAt}>
            <b>{speedy(r)}</b>
            <span>{new Date(r.ranAt).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })}</span>
          </li>
        ))}
      </ol>
      {!rang.record && <p>{t('au mieux {v1}{v2}, le {v3}', { v1: speedy(rang.best), v2: '', v3: jour(rang.best.ranAt) })}</p>}
    </section>
  )
}

/** Le temps gagné sur la dernière fois, ramené à la longueur courue cette fois-ci. */
function gainText(rang, metres) {
  const s = Math.round((rang.vsPrevious * metres) / 1000)
  if (Math.abs(rang.vsPrevious) < 2) return t('comme la dernière fois')
  const time = Math.abs(s) < 60 ? `${Math.abs(s)} s` : minutesSeconds(Math.abs(s))
  return s < 0 ? t('{time} de mieux', { time }) : t('{time} de plus', { time })
}
const minutesSeconds = (s) => `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}`

const paceOf = (r) => (r.actual_duration_s || 0) / ((r.actual_distance_m || 1) / 1000)
const jour = (iso) => new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'long' })

/** Ce qu'on a réellement monté : la côte du troisième kilomètre, celle qui explique sa barre. */
export function Climb({ entry }) {
  const drawn = useMemo(() => climbProfile(entry.track, entry.track_alt, 320, 90, 8), [entry.track, entry.track_alt])
  if (!drawn) return null
  const digits = drawn.lengthM < 6000 ? 1 : 0
  return (
    <section className="runpart">
      <h3>{t('Relief')}<em>{t('de {low} à {high} m', { low: Math.round(drawn.low), high: Math.round(drawn.high) })}</em></h3>
      <div className="relief">
        <svg viewBox="0 0 320 90" preserveAspectRatio="none" aria-hidden="true">
          <path className="relief__area" d={drawn.area} />
          <path className="relief__level" d={`M0 ${drawn.ends[0][1] * 90}H320`} />
          <path className="relief__line" d={drawn.d} />
        </svg>
        {drawn.ends.map(([x, y], i) => <i key={i} style={{ left: `${100 * x}%`, top: `${100 * y}%` }} />)}
      </div>
      <div className="relief__axis">
        <span>{t('départ')}</span>
        {[1 / 3, 2 / 3, 1].map((f) => <span key={f}>{km(drawn.lengthM * f, digits)} {unitLabel()}</span>)}
      </div>
    </section>
  )
}

const FEELINGS = ['Facile', 'Bien', 'Moyen', 'Dur', 'Très dur']
// Cinq visages, du grand sourire à la grimace : la bouche seule change, sauf les
// yeux fermés du dernier.
const MOUTHS = ['M7.5 13.5h9a4.5 4.5 0 0 1-9 0Z', 'M8 14.2a5 5 0 0 0 8 0', 'M8.5 15h7', 'M8 16.4a5 5 0 0 1 8 0', 'M8 17a4.2 4.2 0 0 1 8 0Z']

/**
 * Comment c'était : cinq mots et une ligne libre. Les chiffres disent ce qu'on
 * a fait, pas ce que ça a coûté — et c'est en relisant « Dur » trois dimanches
 * de suite qu'on comprend une allure qui baisse. Noté à chaud sur l'écran de
 * fin, corrigé dans le détail de la sortie.
 */
export function Feeling({ entry, onChange }) {
  const [feeling, setFeeling] = useState(entry.feeling ?? null)
  const [note, setNote] = useState(entry.note ?? '')
  return (
    <section className="runpart">
      <h3>{t('Comment c\'était ?')}</h3>
      <div className="faces" role="radiogroup" aria-label={t('Ressenti')}>
        {FEELINGS.map((label, i) => (
          <button
            key={label}
            role="radio"
            aria-checked={feeling === i + 1}
            onClick={() => {
              // Retoucher le mot choisi l'efface : on n'est pas tenu d'en avoir un.
              const next = feeling === i + 1 ? null : i + 1
              setFeeling(next)
              onChange({ feeling: next })
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9.5" />
              <path d={i === 4 ? 'm7.5 8 2.5 1.5L7.5 11M16.5 8 14 9.5l2.5 1.5' : 'M8.8 9.2v.6M15.2 9.2v.6'} />
              <path d={MOUTHS[i]} />
            </svg>
            <span>{t(label)}</span>
          </button>
        ))}
      </div>
      <label className="runnote">
        <Icon name="pencil" size={18} />
        <input
          value={note}
          aria-label={t('Note sur la sortie')}
          placeholder={t('Ajouter un mot…')}
          maxLength={140}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => note.trim() !== (entry.note ?? '') && onChange({ note: note.trim() })}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      </label>
    </section>
  )
}

/**
 * Ce que la voix a dit, phrase par phrase : l'heure, où l'on en était, les mots.
 *
 * C'est la plainte n° 1 contre les apps de course : une voix qui se tait au
 * bout de quelques virages, écran verrouillé, ou qui annonce un virage déjà
 * passé. `LiveRun.voice.test.jsx` le vérifie sur des sorties simulées ; ce
 * journal le vérifie sur une vraie, téléphone dans la poche — ce qu'on y a
 * entendu ne laissait sinon aucune trace. Replié : on ne l'ouvre que pour ça.
 * La position y est la distance courue ; les coordonnées sont gardées avec.
 */
export function Spoken({ spoken }) {
  return (
    <Row icon="volume" name={t('Ce que la voix a dit')} value={tn('{n} phrase', '{n} phrases', spoken.length, { n: spoken.length })}>
      <ol className="spoken">
        {spoken.map((s, i) => (
          <li key={i}>
            <time>{heure(s.t)}</time>
            <em>{km(s.m, 2)} {unitLabel()}</em>
            <span>{stepText(s.text)}</span>
          </li>
        ))}
      </ol>
    </Row>
  )
}

const heure = (t) => new Date(t).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' })

/** « Mardi 16 septembre, 18 h 42 » */
export function whenLabel(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return t('Date inconnue')
  const jour = d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })
  const heure = d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }).replace(':', lang() === 'fr' ? ' h ' : ':')
  return `${jour.charAt(0).toUpperCase()}${jour.slice(1)}, ${heure}`
}

/**
 * L'allure en montée, sur le plat et en descente. Une sortie qui grimpe ne se
 * juge pas à sa moyenne : cinq minutes au kilomètre en côte, c'est une bonne
 * sortie. Rien à montrer sans heures et altitudes, ou sans assez de chaque pente.
 */
export function SlopePace({ entry, bike = false }) {
  const allure = useMemo(() => paceBySlope(entry.track, entry.track_t, entry.track_alt), [entry.track, entry.track_t, entry.track_alt])
  if (!allure) return null
  const value = (seconds) => {
    if (!Number.isFinite(seconds)) return '—'
    return bike ? `${speedIn(3600 / seconds).toFixed(1).replace('.', dec())} ${speedLabel()}` : `${pace(seconds)} ${paceLabel()}`
  }
  const rows = [
    [t('Montée'), allure.up],
    [t('Plat'), allure.flat],
    [t('Descente'), allure.down],
  ]
  return (
    <section className="runpart">
      <h3>{bike ? t('Vitesse selon la pente') : t('Allure selon la pente')}</h3>
      <div className="slope__rows">
        {rows.map(([label, seconds]) => (
          <div key={label} className="slope__row">
            <span>{label}</span>
            <b>{seconds === null ? '—' : value(seconds)}</b>
          </div>
        ))}
      </div>
    </section>
  )
}

/**
 * Les kilomètres comptent jusqu'au total, une seconde à peine : l'arrivée se
 * fête, et l'œil va droit au chiffre. Sans animation quand le système en
 * demande moins.
 */
function useCountUp(target, on, ms = 900) {
  const still = !on || typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches
  const [value, setValue] = useState(still ? target : 0)
  useEffect(() => {
    if (still) {
      setValue(target)
      return undefined
    }
    let raf = 0
    const t0 = performance.now()
    const frame = (now) => {
      const t = Math.min(1, (now - t0) / ms)
      setValue(target * (1 - (1 - t) ** 3))
      if (t < 1) raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])
  return value
}
