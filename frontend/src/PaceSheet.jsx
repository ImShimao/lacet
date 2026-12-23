/**
 * « Ton rythme » : l'allure à plat, d'où elle vient, et ce qu'elle donne sur les
 * trois reliefs. Elle ne change pas le tracé, seulement les temps annoncés — et
 * la distance quand on a demandé une durée.
 *
 * La règle va loin d'un geste, les deux boutons ajustent : par cinq secondes
 * seulement, passer de 7:15 à 4:00 demandait trente-neuf touchers.
 */
import { useState } from 'react'
import AskSheet from './AskSheet.jsx'
import { Ruler, Segmented } from './Controls.jsx'
import { LEARN_RUNS, monthRuns } from './effort'
import { DEFAULTS, KMH, clamp, expectedKm, expectedMinutes, followsRuns, formatDistance, formatKm } from './FiltersSheet.jsx'
import { lapTime } from './format'
import Icon from './Icon.jsx'
import { ReliefPic } from './Pictos.jsx'
import { minutes } from './runFormat'
import { paceLabel, perUnit, speedIn, speedLabel, toKm, unitLabel } from './units'
import { t } from './i18n'

const RELIEFS = [['flat', 'Plat'], ['rolling', 'Vallonné'], ['hilly', 'Côtes']]

export default function PaceSheet({ params, history, learned, onChange, onClose }) {
  const bike = params.sport === 'bike'
  // À pied, l'allure fait foi, qu'on l'écrive en min/km ou en km/h : `speed_kmh` y
  // est la vitesse du vélo, et passer en km/h montrait ses 20 km/h.
  const [draft, setDraft] = useState(() =>
    !bike && params.speedUnit === 'speed' ? { ...params, pace_sec_per_km: 3600 / params.speed_kmh, speed_kmh: DEFAULTS.speed_kmh } : params)
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }))
  const speed = bike || draft.speedUnit === 'speed'
  const kmh = bike ? draft.speed_kmh : 3600 / draft.pace_sec_per_km
  const asked = speed ? { ...draft, speed_kmh: kmh } : draft
  const auto = !speed && Boolean(learned) && followsRuns(draft)
  const km = expectedKm(asked)
  const runs = monthRuns(history).length

  // Dans l'unité affichée : dix secondes par graduation, ou un demi à l'heure.
  const [slow, fast] = KMH[params.sport].map(speedIn)
  const rule = speed
    ? { min: Math.ceil(slow * 2) / 2, max: Math.floor(fast * 2) / 2, step: 0.5, major: bike ? 10 : 4 }
    : { min: Math.ceil(perUnit(3600 / KMH.run[1]) / 10) * 10, max: Math.floor(perUnit(3600 / KMH.run[0]) / 10) * 10, step: 5, per: 2, major: 12 }
  const at = speed ? speedIn(kmh) : perUnit(draft.pace_sec_per_km)
  const shown = speed ? formatKm(Math.round(at * 10) / 10) : lapTime(at)
  const unit = speed ? speedLabel() : `min${paceLabel()}`
  const put = (v) => set(bike ? { speed_kmh: toKm(v) } : { pace_sec_per_km: speed ? 3600 / toKm(v) : v / perUnit(1), pace_auto: false })
  // Le cran d'après retombe sur un compte rond : 6:32, puis 6:35.
  const step = (d) => put(clamp((d > 0 ? Math.floor(at / rule.step + 1e-6) + 1 : Math.ceil(at / rule.step - 1e-6) - 1) * rule.step, rule.min, rule.max))
  return (
    <AskSheet
      title={t('Ton rythme')}
      caption={auto ? (runs >= LEARN_RUNS ? t('d’après tes {n} dernières sorties', { n: runs }) : t('d’après tes dernières sorties')) : null}
      onAct={() => onChange({ pace_sec_per_km: asked.pace_sec_per_km, pace_auto: asked.pace_auto, speed_kmh: asked.speed_kmh, speedUnit: asked.speedUnit })}
      onClose={onClose}
    >
      <div className="pacer">
        <button onClick={() => step(-1)}><i><Icon name="minus" size={22} /></i>{speed ? t('Moins vite') : t('Plus vite')}</button>
        <p>
          <b>{shown}</b>
          <span>{bike ? unit : t('{unit}, à plat', { unit })}</span>
        </p>
        <button onClick={() => step(1)}><i><Icon name="plus" size={22} /></i>{speed ? t('Plus vite') : t('Moins vite')}</button>
      </div>
      <Ruler key={unit} value={at} cfg={rule} label={t('Ton rythme')} text={`${shown} ${unit}`} mark={speed ? String : lapTime} onSet={put} />
      {!bike && (
        <>
          <h3>{t('{n} {unit} te prennent', { n: formatDistance(Math.round(km * 10) / 10), unit: unitLabel() })}</h3>
          <div className="takes">
            {RELIEFS.map(([key, label]) => (
              <p key={key}>
                <ReliefPic relief={key} />
                <b>{minutes(Math.round(expectedMinutes({ ...asked, elevation: key, climb_m: null }, km)))}</b>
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
