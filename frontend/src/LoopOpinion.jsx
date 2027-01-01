import { useEffect, useState } from 'react'
import Icon from './Icon.jsx'
import { km } from './format'
import { isNative } from './platform'
import SupportLink from './SupportLink.jsx'
import { unitLabel } from './units'

import { t } from './i18n'
/**
 * « Ce parcours t'a plu ? », à l'arrivée. Le ressenti (`Feeling`) parle de
 * l'effort ; ceci parle du tracé, ce que Lacet choisit et peut améliorer.
 *
 * Sans compte ni mesure d'usage, rien ne part tout seul : un avis négatif prépare
 * un e-mail, avec la note, la longueur et la version. Ni nom de parcours, ni
 * position : l'endroit se dit à la main, si l'on veut.
 */
export default function LoopOpinion({ entry, onKeep, kept = false }) {
  const [liked, setLiked] = useState(null)
  const [app, setApp] = useState(null)
  const [note, setNote] = useState(null)

  useEffect(() => {
    if (isNative()) import('./native').then((n) => n.appVersion()).then(setApp)
  }, [])

  if (liked === null) {
    return (
      <section className="afterrun">
        <p><b>{t('Ce parcours t\'a plu ?')}</b></p>
        <div className="afterrun__two">
          <button className="btn" onClick={() => setLiked(true)}>{t('Bien')}</button>
          <button className="btn" onClick={() => setLiked(false)}>{t('Pas terrible')}</button>
        </div>
      </section>
    )
  }

  const facts = [
    entry.grade && t('Note {grade}', { grade: entry.grade }),
    entry.distance_m && `${km(entry.distance_m, 1)} ${unitLabel()}`,
    app && t('app {version} (build {build})', { version: app.version, build: app.build }),
  ].filter(Boolean).join(' · ')

  return (
    <section className="afterrun" aria-live="polite">
      <div className="afterrun__noted">
        <p>
          <b>{liked ? t('Tant mieux !') : t('Dis-moi ce qui n\'allait pas')}</b>
          {!liked && <span>{note ?? t('Tu relis l\'e-mail avant de l\'envoyer. Ta position n\'y est pas.')}</span>}
        </p>
        <button className="btn btn--fit" onClick={() => setLiked(null)}>{t('Annuler')}</button>
      </div>
      {liked && onKeep && !kept && (
        <button className="btn" onClick={onKeep}><Icon name="heart" size={20} />{t('Enregistrer en favori')}</button>
      )}
      {!liked && (
        <SupportLink
          className="btn"
          subject={t('Lacet : un parcours pas terrible')}
          body={`${t('Ce qui n\'allait pas :')}\n\n\n${t('Où, si tu veux le dire :')}\n\n\n${facts}`}
          onNote={setNote}
        >
          <Icon name="message" size={20} />{t('M\'écrire')}
        </SupportLink>
      )}
    </section>
  )
}
