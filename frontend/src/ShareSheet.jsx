import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon.jsx'
import useModal from './useModal'
import { shareText } from './contact'
import { paceBands } from './runTrace'
import { drawRunCard, shareDataUrl, figuresOf, templatesFor } from './shareCard'
import { withoutEnds } from './trail'

import { t } from './i18n'
import { routeName } from './stepText'
/**
 * Partager une sortie : choisir l'image, la voir en grand, puis l'envoyer.
 *
 * Le bouton « Partager » ouvrait directement la feuille d'iOS sur une seule
 * carte. Chacun veut autre chose : la carte, la trace sans dire où l'on a couru,
 * sa photo, ou, pour une story, un autocollant à fond transparent qu'on copie ici
 * et qu'on colle dans Instagram ou Snapchat. D'où plusieurs modèles, un aperçu
 * sur damier pour voir ce qui est transparent, et deux gestes : « Copier » pour
 * coller, « Partager » pour tout le reste — Messages, Enregistrer l'image, les
 * apps de réseau.
 *
 * Les images sont dessinées une à une après l'ouverture : la feuille apparaît
 * tout de suite, et chaque vignette arrive quand elle est prête.
 */
export default function ShareSheet({ entry, verdict = null, mapStyle = null, onClose }) {
  const panel = useModal(onClose)
  const field = useRef(null)
  const all = useMemo(() => templatesFor(entry), [entry])
  // Ce qui se pose sur la carte ; rien sur une sortie trop courte, sans trace, ou sans carte.
  const kept = useMemo(() => (mapStyle ? withoutEnds(entry.track) : null), [entry, mapStyle])
  const [mapless, setMapless] = useState(!kept)
  const templates = mapless ? all.filter((tpl) => tpl.key !== 'card') : all
  const [choice, setChoice] = useState(templates[0].key)
  // Une image absente se prépare, ou attend sa photo ; `null`, elle ne se fera pas.
  const [images, setImages] = useState({})
  const [note, setNote] = useState(null)

  useEffect(() => {
    let alive = true
    ;(async () => {
      for (const t of all) {
        if (!t.draw) continue
        // Rendre la main entre deux dessins : l'animation d'ouverture ne saccade pas.
        await new Promise((resolve) => setTimeout(resolve, 0))
        if (!alive) return
        let url = null
        try {
          url = t.draw(document.createElement('canvas'), entry, verdict).toDataURL('image/png')
        } catch {
          /* pas de canevas (vieux système, test) : la vignette reste vide */
        }
        setImages((shown) => ({ ...shown, [t.key]: url }))
      }
    })()
    return () => {
      alive = false
    }
  }, [all, entry, verdict])

  // La carte arrive quand elle est prête. Sans réseau, elle ne se propose plus :
  // l'image sans carte se partage aussi bien.
  useEffect(() => {
    if (!kept) return undefined
    let alive = true
    ;(async () => {
      try {
        const { mapBehind } = await import('./shareMap')
        const map = await mapBehind(kept.line, mapStyle, 1080, 1350, { top: 60, bottom: 170, left: 30, right: 30 })
        const paces = paceBands(entry.track, entry.track_t)?.slice(kept.from, kept.from + kept.line.length - 1) ?? null
        const url = drawRunCard(document.createElement('canvas'), entry, verdict, { ...map, paces }).toDataURL('image/png')
        if (alive) setImages((shown) => ({ ...shown, card: url }))
      } catch {
        if (alive) setMapless(true)
      }
    })()
    return () => {
      alive = false
    }
  }, [entry, verdict, mapStyle, kept])

  // La carte choisie d'office a pu ne jamais venir : la première image prend sa place.
  const current = templates.find((tpl) => tpl.key === choice) ?? templates[0]
  const image = images[current.key]

  const pick = () => field.current.click()
  const lay = async (file) => {
    const src = URL.createObjectURL(file)
    try {
      const photo = new Image()
      await new Promise((resolve, reject) => Object.assign(photo, { onload: resolve, onerror: reject, src }))
      const url = drawRunCard(document.createElement('canvas'), entry, verdict, { image: photo, dark: true }).toDataURL('image/png')
      setImages((shown) => ({ ...shown, photo: url }))
      setNote(null)
    } catch {
      setNote(t('Cette photo ne s’ouvre pas. Essaies-en une autre.'))
    } finally {
      URL.revokeObjectURL(src)
    }
  }

  const share = async () => {
    try {
      if (!image) throw new Error('image absente')
      await shareDataUrl(image, routeName(entry.name) || t('Ma sortie'))
    } catch (error) {
      // Refermer la feuille d'iOS n'est pas une panne. Une image qui ne se
      // fait pas, si : le texte part à sa place, plutôt que rien.
      if (/cancel/i.test(error?.message || '')) return
      shareText(t('{name} — {v2} — avec Lacet', { name: routeName(entry.name), v2: figuresOf(entry).map(([v]) => v).join(' · ') }), t('Ma sortie'))
    }
  }

  const copy = async () => {
    try {
      // La promesse va dans le `ClipboardItem` plutôt qu'attendue avant : Safari
      // n'accepte d'écrire que pendant le geste, et une attente l'aurait fini.
      const blob = fetch(image).then((r) => r.blob())
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      setNote(current.clear ? t('Copiée. Dans ta story, appuie longuement puis « Coller ».') : t('Image copiée.'))
    } catch {
      setNote(t('La copie n’a pas marché : passe par « Partager », puis « Copier ».'))
    }
  }

  return createPortal(
    <div className="modal" onClick={onClose}>
      <div
        className="modal__panel sharesheet"
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={t('Partager la sortie')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal__head">
          <button className="mapsheet__close" onClick={onClose} aria-label={t('Fermer')}>
            <Icon name="close" size={18} />
          </button>
          <h2>{t('Partager')}</h2>
          <span />
        </div>

        <div className="modal__body">
          <div className="sharesheet__stage" data-clear={current.clear || undefined}>
            {image ? (
              <img src={image} alt={t('Aperçu : {label}', { label: current.label })} />
            ) : current.key === 'photo' ? (
              <button className="btn btn--primary" onClick={pick}>
                <Icon name="camera" size={17} />{t('Ajouter une photo')}</button>
            ) : (
              <span className="sharesheet__wait">{t('Préparation…')}</span>
            )}
          </div>
          <p className="sharesheet__hint" aria-live="polite">
            {note ?? (current.key !== choice ? t('La carte n’a pas pu se charger : voici ta sortie sans elle.') : current.key === 'photo' && image ? <button className="linkbtn" onClick={pick}>{t('Changer de photo')}</button> : current.hint)}
          </p>
          <input ref={field} type="file" accept="image/*" hidden aria-label={t('Ajouter une photo')} onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) lay(file)
            // Rechoisir la même photo doit la reposer.
            e.target.value = ''
          }} />

          <div className="sharesheet__strip" role="radiogroup" aria-label={t('Modèles d\'image')}>
            {templates.map((tpl) => (
              <button
                key={tpl.key}
                role="radio"
                aria-checked={current === tpl}
                className="sharesheet__opt"
                onClick={() => {
                  setChoice(tpl.key)
                  setNote(null)
                  if (tpl.key === 'photo' && !images.photo) pick()
                }}
                data-autofocus={current === tpl || undefined}
              >
                <span className="sharesheet__thumb" data-clear={tpl.clear || undefined}>
                  {images[tpl.key] ? <img src={images[tpl.key]} alt="" /> : tpl.key === 'photo' && <Icon name="camera" size={24} />}
                </span>
                {t(tpl.label)}
              </button>
            ))}
          </div>
        </div>

        <div className="modal__foot">
          <button className="btn" onClick={copy} disabled={!image}>
            <Icon name="copy" size={17} />{t('Copier')}</button>
          <button className="btn btn--primary" onClick={share} disabled={image === undefined}>
            <Icon name="share" size={17} />{t('Partager')}</button>
        </div>
      </div>
    </div>,
    document.getElementById('root') ?? document.body,
  )
}
