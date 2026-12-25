import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import Icon from './Icon.jsx'
import useModal from './useModal'
import MapTiles, { closeCamera } from './MapTiles.jsx'
import { loadOptions, styleByKey } from './mapStyles'
import { ToggleRow } from './Prefs.jsx'

import { t } from './i18n'
/**
 * Le choix du fond de carte, comme le sélecteur de fonds d'Apple Plans : le
 * fond choisi en grand, tous les fonds en vignettes dessous, d'un seul coup
 * d'œil, et rien ne change sur la grande carte avant « Enregistrer ».
 *
 * Des onglets en une ligne coupaient le cinquième fond au bord de l'écran :
 * on ne savait pas qu'il y en avait d'autres.
 */
export default function MapStyleSheet({ value, cycleways = false, onSave, onClose }) {
  const [choice, setChoice] = useState(value)
  const [cycles, setCycles] = useState(cycleways)
  const panel = useModal(onClose)
  const preview = useRef(null)
  const map = useRef(null)
  const shown = useRef(value)
  const [camera] = useState(closeCamera)

  // On s'y promène du doigt, pour juger le fond ailleurs qu'ici. Sans rotation ni
  // inclinaison : un geste à deux doigts ne doit que zoomer.
  useEffect(() => {
    const entry = styleByKey(value)
    const instance = new maplibregl.Map({
      container: preview.current,
      center: camera.center,
      zoom: camera.zoom,
      dragRotate: false,
      touchPitch: false,
      attributionControl: false,
      fadeDuration: 0,
      locale: { 'Map.Title': t('Style de carte') },
    })
    instance.touchZoomRotate.disableRotation()
    instance.keyboard.disableRotation()
    instance.setStyle(entry.style, loadOptions(entry))
    map.current = instance
    return () => {
      instance.remove()
      map.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!map.current || shown.current === choice) return
    shown.current = choice
    const entry = styleByKey(choice)
    map.current.setStyle(entry.style, loadOptions(entry))
  }, [choice])

  const current = styleByKey(choice)

  return (
    <div className="modal" onClick={onClose}>
      <div
        className="modal__panel mapsheet"
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={t('Style de carte')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mapsheet__head">
          <h2>{t('Style de carte')}</h2>
          <button className="mapsheet__close" onClick={onClose} aria-label={t('Fermer')}>
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="mapsheet__preview" ref={preview}>
          <span className="mapsheet__badge">{t(current.label)}</span>
        </div>
        <p className="mapsheet__desc" aria-live="polite">
          {t(current.description)}
        </p>

        <MapTiles value={choice} onChange={setChoice} />

        <h3 className="mapsheet__section">{t('Calques')}</h3>
        <ToggleRow
          icon="bike"
          label={t('Pistes cyclables')}
          sub={t('Trait épais : piste à part. Trait fin au bord d’une rue : bande peinte. Trait pâle : passage partagé.')}
          on={cycles}
          onChange={setCycles}
        />

        <button className="btn btn--primary mapsheet__save" onClick={() => onSave(choice, cycles)}>{t('Enregistrer')}</button>
      </div>
    </div>
  )
}
