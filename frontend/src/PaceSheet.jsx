/**
 * « Ton rythme » : l'allure à plat, d'où elle vient, et ce qu'elle donne sur les
 * trois reliefs. Elle ne change pas le tracé, seulement les temps annoncés — et
 * la distance quand on a demandé une durée.
 */
import { useState } from 'react'
import AskSheet from './AskSheet.jsx'
import { Segmented } from './Controls.jsx'
import { LEARN_RUNS, monthRuns } from './effort'
import { clamp, expectedKm, expectedMinutes, followsRuns, formatDistance, round } from './FiltersSheet.jsx'
import { pace } from './format'
import Icon from './Icon.jsx'
import { ReliefPic } from './Pictos.jsx'
import { minutes } from './runFormat'
import { paceLabel, speedIn, speedLabel, unitLabel } from './units'
import { dec, t } from './i18n'

const RELIEFS = [['flat', 'Plat'], ['rolling', 'Vallonné'], ['hilly', 'Côtes']]

export default function PaceSheet({ params, history, learned, onChange, onClose }) {
  const [draft, setDraft] = useState(params)
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }))
  const bike = draft.sport === 'bike'
  const speed = bike || draft.speedUnit === 'speed'
  const auto = !speed && Boolean(learned) && followsRuns(draft)
  const km = expectedKm(draft)
  const runs = monthRuns(history).length
  const step = (d) =>
    set(speed ? { speed_kmh: round(clamp(draft.speed_kmh + d * 0.5, 5, 60), 0.5) } : { pace_sec_per_km: clamp(draft.pace_sec_per_km + d * 5, 150, 1200), pace_auto: false })
  return (
    <AskSheet
      title={t('Ton rythme')}
      caption={auto ? (runs >= LEARN_RUNS ? t('d’après tes {n} dernières sorties', { n: runs }) : t('d’après tes dernières sorties')) : null}
      onAct={() => onChange({ pace_sec_per_km: draft.pace_sec_per_km, pace_auto: draft.pace_auto, speed_kmh: draft.speed_kmh, speedUnit: draft.speedUnit })}
      onClose={onClose}
    >
      <div className="pacer">
        <button onClick={() => step(-1)} aria-label={speed ? t('Moins vite') : t('Plus vite')}><Icon name="minus" size={22} /></button>
        <p>
          <b>{speed ? String(Math.round(speedIn(draft.speed_kmh) * 10) / 10).replace('.', dec()) : pace(draft.pace_sec_per_km)}</b>
          <span>{bike ? speedLabel() : t('{unit}, à plat', { unit: speed ? speedLabel() : `min${paceLabel()}` })}</span>
        </p>
        <button onClick={() => step(1)} aria-label={speed ? t('Plus vite') : t('Moins vite')}><Icon name="plus" size={22} /></button>
      </div>
      {!bike && (
        <>
          <h3>{t('{n} {unit} te prennent', { n: formatDistance(Math.round(km * 10) / 10), unit: unitLabel() })}</h3>
          <div className="takes">
            {RELIEFS.map(([key, label]) => (
              <p key={key}>
                <ReliefPic relief={key} />
                <b>{minutes(Math.round(expectedMinutes({ ...draft, elevation: key, climb_m: null }, km)))}</b>
                <span>{t(label)}</span>
              </p>
            ))}
          </div>
          {!speed && learned && (
            <Segmented
              options={[
                { key: 'auto', label: t('Suivre mes sorties') },
                { key: 'mine', label: t('La choisir') },
              ]}
              value={auto ? 'auto' : 'mine'}
              onChange={(v) => set(v === 'auto' ? { pace_sec_per_km: learned, pace_auto: true } : { pace_auto: false })}
            />
          )}
          <Segmented
            options={[
              { key: 'pace', label: `min${paceLabel()}` },
              { key: 'speed', label: speedLabel() },
            ]}
            value={speed ? 'speed' : 'pace'}
            onChange={(speedUnit) => set({ speedUnit })}
          />
        </>
      )}
    </AskSheet>
  )
}
