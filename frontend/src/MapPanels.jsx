/**
 * Les panneaux qui se règlent sur la carte, à la place de l'accueil : un lieu
 * qu'on vient de toucher, les étapes de la boucle, et le côté où elle part.
 */
import { useEffect, useState } from 'react'
import { leastThroughOnDevice } from './engine/client'
import { haversineM } from './engine/geo'
import { MAX_STOPS } from './engine/stops'
import { directionOf, expectedKm, formatDistance } from './FiltersSheet.jsx'
import Icon from './Icon.jsx'
import PlusTag from './PlusTag.jsx'
import { distanceText } from './SearchBar.jsx'
import { unitLabel } from './units'
import { t } from './i18n'

const away = (a, b) => distanceText(haversineM([a.lon, a.lat], [b.lon, b.lat]))

/** Un doigt resté sur la carte : le nom du lieu, et ce qu'on peut en faire. */
export function SpotPanel({ spot, start, onStart, onThrough = null, onGo, onAvoid, onKeep, onClose }) {
  const uses = [
    ['pin', 'Partir d’ici', onStart, false],
    onThrough && ['via', 'Passer par là', onThrough, true],
    ['flag', 'Y aller', onGo, true],
    ['zone', 'Éviter ce coin', onAvoid, true],
  ].filter(Boolean)
  return (
    <div className="panel panel--spot">
      <header className="spot__head">
        <div>
          <b>{spot.label || t('Ce point')}</b>
          {start && <span>{t('à {d} de ton départ', { d: away(start, spot) })}</span>}
        </div>
        <button onClick={onKeep} aria-label={t('Enregistrer ce lieu')}><Icon name="heart" size={22} /></button>
        <button onClick={onClose} aria-label={t('Fermer')}><Icon name="close" size={23} /></button>
      </header>
      <div className="uses">
        {uses.map(([icon, label, act, plus]) => (
          <button key={icon} onClick={act}><Icon name={icon} size={26} /><b>{t(label)}</b>{plus && <PlusTag />}</button>
        ))}
      </div>
    </div>
  )
}

/**
 * Une à trois étapes. Le chemin le plus court qui les relie se calcule tout de
 * suite : trop long pour la boucle demandée, on le dit avant de chercher.
 */
export function StopsPanel({ stops, start, params, request, onRemove, onAdd, onLength, onDone }) {
  const [least, setLeast] = useState(null)
  const key = JSON.stringify([stops, request && [request.lat, request.lon, request.sport]])
  useEffect(() => {
    setLeast(null)
    if (!stops.length || !request) return undefined
    let live = true
    const points = stops.map(({ lat, lon }) => ({ lat, lon }))
    // Une seule étape serait lue comme un simple point de passage : doublée, elle se mesure aussi.
    leastThroughOnDevice({ ...request, stops: points.length > 1 ? points : [points[0], points[0]] })
      .then((m) => live && setLeast(Number.isFinite(m) ? m / 1000 : null))
      .catch(() => {})
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const km = expectedKm(params)
  const over = least !== null && least > km * 1.1
  const full = Math.max(least ?? 0, km)
  const enough = Math.ceil(least ?? 0)
  return (
    <div className="panel panel--steps">
      <header className="asksheet__head">
        <h2>{t('Étapes')}</h2>
        <span>{t('Lacet choisit le meilleur ordre')}</span>
      </header>
      <ol className="stages">
        {stops.map((s, i) => (
          <li key={`${s.lat},${s.lon}`}>
            <i className="stages__pin">{i + 1}</i>
            <span><b>{s.label || t('Ce point')}</b>{start && <small>{t('à {d}', { d: away(start, s) })}</small>}</span>
            <button onClick={() => onRemove(i)} aria-label={t('Retirer {name}', { name: s.label || t('Ce point') })}><Icon name="close" size={20} /></button>
          </li>
        ))}
        {stops.length < MAX_STOPS && (
          <li>
            <button className="stages__add" onClick={onAdd}>
              <i><Icon name="search" size={20} /></i>
              <span><b>{t('Ajouter un lieu')}</b><small>{t('ou touche la carte')}</small></span>
            </button>
          </li>
        )}
      </ol>
      {least !== null && (
        <div className="least" data-over={over || undefined}>
          <p><b>{formatDistance(Math.round(least * 10) / 10)} {unitLabel()}</b><span>{t('pour les relier')}</span><em>{t('Ta boucle : {n} {unit}', { n: formatDistance(Math.round(km * 10) / 10), unit: unitLabel() })}</em></p>
          <div className="least__bar" aria-hidden="true"><i style={{ width: `${(100 * least) / full}%` }} />{over && <b style={{ left: `${(100 * km) / full}%` }} />}</div>
        </div>
      )}
      <button className="btn btn--primary btn--big" onClick={over ? () => onLength(enough) : onDone}>
        {over ? t('Passer à {n} {unit}', { n: formatDistance(enough), unit: unitLabel() }) : t('Valider')}
      </button>
    </div>
  )
}

/** Le côté où part la boucle : les huit lettres sont sur la carte, autour du départ. */
export function SidePanel({ value, onEverywhere, onDone }) {
  const side = directionOf(value)
  return (
    <div className="panel panel--side">
      <p><b>{side ? t(side.title) : t('Partout')}</b><span>{side ? t('La boucle part de ce côté') : t('Touche une lettre sur la carte')}</span></p>
      <div className="side__two">
        <button className="btn" onClick={onEverywhere}>{t('Partout')}</button>
        <button className="btn btn--primary" onClick={onDone}>{t('Valider')}</button>
      </div>
    </div>
  )
}
