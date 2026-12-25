/**
 * L'écriture courte d'une lecture de Milo, pour les essais : A échauffement,
 * 5x60s répétitions, ? effort sans durée, ^ côte, @ allure au kilomètre, r et R
 * récupérations (w : en marchant), ~ une récupération propre à son effort, Z retour,
 * T durée totale, F fractionné sans chiffre, D débutant, C côtes, NON : pas une séance.
 */
const q = (v, unit = '') => (v.x ? '?' : v.s != null ? `${v.s}${unit}` : `${v.m}m`)

export function short(r) {
  if (!r) return 'NON'
  if (r.beginner) return 'D'
  if (r.hills) return 'C'
  if (r.intervals) return [r.total && `T${q(r.total)}`, 'F'].filter(Boolean).join(' ')
  const series = r.series.map((x) => `${x.n}x${x.efforts.map((e) => `${q(e, 's')}${e.rest ? `~${q(e.rest)}` : ''}`).join('-')}${x.hill ? '^' : ''}${x.pace ? `@${x.pace}` : ''}`)
  return [r.total && `T${q(r.total)}`, r.before && `A${q(r.before)}`, ...series, r.rest && `${r.walk ? 'w' : 'r'}${q(r.rest)}`, r.between && `R${q(r.between)}`, r.after && `Z${q(r.after)}`].filter(Boolean).join(' ')
}
