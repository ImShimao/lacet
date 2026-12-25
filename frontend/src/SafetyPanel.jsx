import Icon from './Icon.jsx'
import { km } from './format'
import { KINDS, streetTotals, watchList } from './stretches'
import { unitLabel } from './units'

import { t } from './i18n'
import { engineText } from './stepText'

/** « 290 m », « 1,5 km » : à dix mètres près, la carte n'en sait pas plus. */
export const metres = (m) => (m < 995 ? `${Math.round(m / 10) * 10} m` : `${km(m, 1)} ${unitLabel()}`)

const VERDICTS = {
  A: 'À l’écart du trafic',
  B: 'Quelques passages à surveiller',
  C: 'Longs passages en bord de route',
}

/** La note en quelques mots : ce qui la baisse vraiment, routes ou traversées. */
export function verdictOf({ safety, distance_m }, watchedM) {
  if (!safety) return t('Pas de note')
  if (safety.grade !== 'A' && safety.unprotected_crossings > 0 && watchedM <= 0.05 * distance_m) return t('Des traversées sans passage piéton')
  return t(VERDICTS[safety.grade] ?? VERDICTS.C)
}

export function Grade({ grade, className = '' }) {
  // Sans analyse — un tracé de secours, un fichier —, un tiret dit « on ne sait
  // pas », là où un « A » mentirait.
  return (
    <span className={`grade grade--${grade ?? 'unknown'} ${className}`} title={grade ? undefined : t('Sécurité non évaluée')}>
      {grade ?? '—'}
    </span>
  )
}

/** Sous les vignettes : la note, et ce qu'il faut savoir avant d'ouvrir la fiche. */
export function SafetyRow({ route, sport = 'run', onOpen }) {
  const { total_m } = watchList(route, sport)
  const { safety } = route
  return (
    <button className="saferow" onClick={onOpen}>
      <Grade grade={safety?.grade} className="grade--big" />
      <span>
        <b>{verdictOf(route, total_m)}</b>
        <em>
          {!safety
            ? t('trajet sans rues reconnues')
            : [
                `${Math.round(carfreeShare(route, sport) * 100)} % ${sport === 'bike' ? t('aménagé') : t('sans voitures')}`,
                total_m >= 5 ? t('{m} à surveiller', { m: metres(total_m) }) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
        </em>
      </span>
      <Icon name="chevronRight" size={20} />
    </button>
  )
}

/** La part sans voitures : mesurée sur les rues, ou celle du moteur à défaut. */
export function carfreeShare(route, sport = 'run') {
  const totals = streetTotals(route, sport)
  return totals ? totals.sure / Object.values(totals).reduce((a, b) => a + b) : (route.safety?.protected_share ?? 0)
}

const STREETS = {
  run: {
    sure: ['Sans voitures', 'noté sur la carte'],
    calme: ['Rues calmes', 'trottoir probable'],
    axe: ['Routes passantes', 'trottoir à confirmer'],
    route: ['Autres routes', 'aucun trottoir connu'],
  },
  // Ce qui protège un cycliste n'est pas ce qui protège un coureur.
  bike: {
    sure: ['Voies cyclables', 'notées sur la carte'],
    calme: ['Rues calmes', 'peu de voitures'],
    axe: ['Routes passantes', 'on roule avec les voitures'],
    route: ['Routes rapides', 'à éviter si tu peux'],
  },
}

/**
 * Sur quoi repose la note. C'est l'écran qui porte la promesse du produit : il
 * ne suffit pas d'écrire « A », il faut montrer les rues, et dire où regarder.
 * Ce que Lacet suppose (« probable », « à confirmer ») se distingue de ce que
 * la carte dit.
 */
export default function SafetyPanel({ route, sport = 'run', onShow, detour = null }) {
  const { safety, distance_m } = route
  const totals = streetTotals(route, sport)
  const { passages, total_m, rest_m } = watchList(route, sport)

  if (!safety) {
    return (
      <div className="verdict">
        <Grade className="grade--huge" />
        <span>
          <b>{t('Pas de note')}</b>
          {/* Deux raisons possibles, et elles n'appellent pas le même geste :
              réessayer plus tard, ou accepter que ce tracé ne sera jamais noté. */}
          <em>
            {route.imported
              ? t('Ce parcours ne suit aucune rue connue d\'ici : pas de note ni de virages dictés. Lacet le suit, le mesure et prévient si tu t\'en écartes.')
              : t('Tracé par un calculateur public, faute des rues de ce coin : pas de note. Relance plus tard pour en avoir une.')}
          </em>
        </span>
      </div>
    )
  }

  // « 10 m sur 5,7 km » : l'unité se répète quand elle change.
  const near = { a: metres(total_m), b: total_m < 995 ? metres(distance_m) : km(distance_m, 1) }
  return (
    <section className="safety">
      <div className="verdict">
        <Grade grade={safety.grade} className="grade--huge" />
        <span>
          <b>{verdictOf(route, total_m)}</b>
          <em>
            {total_m < 5
              ? t('aucune route passante sur la carte')
              : sport === 'bike'
                ? t('{a} sur {b} avec les voitures', near)
                : t('{a} sur {b} sans trottoir confirmé', near)}
          </em>
        </span>
      </div>
      {totals && (
        <>
          <StreetsBar totals={totals} />
          <ul className="streets__legend">
            {KINDS.filter((k) => totals[k] >= 5).map((k) => (
              <li key={k}>
                <i className={`k-${k}`} />
                <b>{t(STREETS[sport][k][0])}</b>
                <span>{t(STREETS[sport][k][1])}</span>
                <em>{metres(totals[k])}</em>
              </li>
            ))}
          </ul>
        </>
      )}
      {passages.length > 0 && (
        <>
          <h3 className="sheet__h">{t('À surveiller')}</h3>
          <ol className="watch">
            {passages.map((p, i) => (
              <li key={p.from_m}>
                <button onClick={() => p.mid && onShow?.(p.mid)}>
                  <i className={`k-${p.kind}`}>{i + 1}</i>
                  <span>
                    <b>{p.name || t('Route sans nom')}</b>
                    <em>{t('au {unit} {at} · {length}', { unit: unitLabel(), at: km(p.from_m, 1), length: metres(p.length_m) })}</em>
                  </span>
                  {!detour && <Icon name="locate" size={18} />}
                </button>
                {detour &&
                  (detour.stuck.includes(p.from_m) ? (
                    <em className="watch__none">{t('Pas de chemin plus calme')}</em>
                  ) : (
                    <button className="watch__avoid" disabled={detour.busy !== null} aria-busy={detour.busy === p.from_m} onClick={() => detour.dodge(p)}>
                      {detour.busy === p.from_m ? <Icon name="spinner" size={20} /> : t('Contourner')}
                    </button>
                  ))}
              </li>
            ))}
          </ol>
          {rest_m >= 15 && <p className="watch__rest">{t('et {m} en petits bouts, en couleur sur la carte', { m: metres(rest_m) })}</p>}
        </>
      )}
      <Why safety={safety} />
    </section>
  )
}

const StreetsBar = ({ totals }) =>
  totals && (
    <div className="streets" aria-hidden="true">
      {KINDS.filter((k) => totals[k] > 0).map((k) => (
        <i key={k} className={`k-${k}`} style={{ flexGrow: totals[k] }} />
      ))}
    </div>
  )

/** Après « Contourner » : la boucle d'avant et celle d'à présent, et de quoi revenir. */
export function Dodged({ before, route, sport = 'run', onUndo }) {
  const side = (r, label) => (
    <span className="dodged__side">
      <em>{label}</em>
      <Grade grade={r.safety?.grade ?? r.grade} className="grade--big" />
      <b>{km(r.distance_m, 1)} <small>{unitLabel()}</small></b>
      {/* Même note, même distance : c'est la couleur des rues qui a changé. */}
      <StreetsBar totals={streetTotals(r, sport)} />
      <span>{t('{m} à surveiller', { m: metres(watchList(r, sport).total_m) })}</span>
    </span>
  )
  return (
    <section className="dodged" role="status">
      <h3>
        <Icon name="check" size={18} />
        {t('Route évitée')}
      </h3>
      <div className="dodged__sides">
        {side(before, t('Avant'))}
        <Icon name="chevronRight" size={20} />
        {side(route, t('Maintenant'))}
      </div>
      <button className="btn" onClick={onUndo}>{t('Reprendre la boucle d’avant')}</button>
    </section>
  )
}

/** Le reste de ce qui compte dans la note, pour qui veut comprendre. */
function Why({ safety }) {
  const lines = [
    safety.unprotected_crossings > 0 &&
      t('Traversées non protégées : {n}. Des ronds cerclés de rouge sur la carte, de près.', { n: safety.unprotected_crossings }),
    safety.protected_crossings > 0 &&
      t('Traversées protégées : {n}. Des ronds cerclés de jaune.', { n: safety.protected_crossings }),
    safety.exposed_m > 0 &&
      t('Route à 80 km/h ou plus, sans trottoir ni accotement : {m}, dont {longest} d’affilée.', { m: metres(safety.exposed_m), longest: metres(safety.longest_exposed_m) }),
    safety.unlit_m > 0 && t('Non éclairé : {m}.', { m: metres(safety.unlit_m) }),
    ...safety.notes.map(engineText),
    t('Note tirée d\'OpenStreetMap, parfois incomplet ou dépassé : reste attentif sur le terrain.'),
  ].filter(Boolean)
  return (
    <details className="more">
      <summary>
        <Icon name="shield" size={20} />
        <b>{t('Pourquoi cette note ?')}</b>
        <Icon name="chevronDown" size={18} />
      </summary>
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </details>
  )
}
