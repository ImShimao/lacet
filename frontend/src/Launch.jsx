/**
 * L'ouverture de l'app : le fil traverse l'écran et fait sa boucle, le nom
 * arrive, puis tout s'efface sur la carte.
 *
 * Elle prend le relais de l'écran de lancement d'iOS, noir uni : iOS le fige à
 * la compilation, et le logo, lui, se choisit (`logos.js`). Un toucher la
 * passe ; l'app tourne déjà dessous.
 */

import { useEffect, useState } from 'react'
import { getLogo, Mark } from './Logo.jsx'

import { t } from './i18n'
// Le fil se dessine en 1,5 s, puis le logo fini reste une seconde. Ramené à 1,1 s en
// tout le 23 décembre 2026, il partait avant qu'on l'ait vu ; à 3,3 s, il durait trop.
const SHOWN_MS = 2600
const FADE_MS = 300

export default function Launch() {
  const [stage, setStage] = useState('wait')
  const [logo] = useState(getLogo)

  // Le dessin attend la première image vraiment affichée : il commençait sous
  // l'écran de lancement d'iOS, qui s'efface encore, pendant que la carte se
  // charge.
  useEffect(() => {
    let id = requestAnimationFrame(() => (id = requestAnimationFrame(() => setStage((s) => (s === 'wait' ? 'in' : s)))))
    return () => cancelAnimationFrame(id)
  }, [])

  useEffect(() => {
    if (stage !== 'in') return undefined
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const out = setTimeout(() => setStage('out'), reduced ? 300 : SHOWN_MS)
    return () => clearTimeout(out)
  }, [stage])

  useEffect(() => {
    if (stage !== 'out') return undefined
    const gone = setTimeout(() => setStage('gone'), FADE_MS)
    return () => clearTimeout(gone)
  }, [stage])

  if (stage === 'gone') return null
  return (
    <div className={`launch launch--${stage}`} onPointerDown={() => setStage('out')} aria-hidden="true" style={{ background: logo.ink, color: logo.text }}>
      <svg className="launch__mark" viewBox="-60 0 184 64">
        <Mark logo={logo} />
      </svg>
      <b className="launch__name">Lacet</b>
      <span className="launch__tag">{t('Des boucles qui reviennent à ta porte')}</span>
    </div>
  )
}
