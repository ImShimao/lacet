/**
 * La frise d'une séance : haut, c'est vite ; bas, c'est doucement ; la largeur,
 * c'est le temps. La même du choix jusqu'à la course, où elle se remplit.
 *
 * `now` : les secondes de séance déjà faites. Décorative pour un lecteur
 * d'écran : les chiffres à côté disent la même chose.
 */
export default function Frieze({ bars, now = null, size = '' }) {
  let start = 0
  return (
    <div className={`frieze ${size && `frieze--${size}`}`} data-many={bars.length > 24 || undefined} data-live={now !== null || undefined} aria-hidden="true">
      {bars.map((b, i) => {
        const done = now === null ? null : Math.max(0, Math.min(1, (now - start) / b.s))
        start += b.s
        // L'aller et le retour, plus longs que tout le reste, se tassent : c'est la séance qu'on lit.
        const width = b.tone === 'calm' ? b.s * 0.62 : b.s
        return (
          <i key={i} data-tone={b.tone} data-done={done === 1 || undefined} style={{ flexGrow: width }}>
            {done > 0 && done < 1 && <u style={{ width: `${done * 100}%` }} />}
          </i>
        )
      })}
    </div>
  )
}
