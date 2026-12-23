// Les moments à photographier, écrits par le vrai `lockScreen.js` : si un nom ne
// colle plus à la structure Swift, la photo échoue au lieu de l'iPhone.
import { setLang } from '../../../src/i18n'
import { finishedState, lockScreenState } from '../../../src/lockScreen'

// Le Mac parle anglais ; les boutons écrits en Swift, eux, restent en français.
setLang('fr')

const now = Date.UTC(2026, 11, 23, 11, 0)
const route = { distance_m: 15_000, duration_s: 6300, segments: [], geometry: { type: 'LineString', coordinates: [] } }
const turn = (kind, remaining, text, over = {}) => ({ step: { turn: kind, text, dist_m: 0, ...over }, remaining, imminent: remaining < 20 })
const run = { route, along: 11_220, travelled: 11_220, elapsedS: 4736, now, step: turn('right', 120, 'Tourne à droite sur Avenue d’Albigny', { road: 'Avenue d’Albigny' }) }
// Deux passages à surveiller, posés à la main : ce qu'on photographie est leur dessin.
const watched = (state) => ({ ...state, watch: [{ from: 0.82, to: 0.86, red: false }, { from: 0.92, to: 0.94, red: true }] })
const turns = Array.from({ length: 60 }, (_, i) => (i / 59) * 2 * Math.PI)
const trail = turns.map((a) => [6.14 + 0.03 * Math.cos(a) * (1 + 0.3 * Math.sin(3 * a)), 45.89 + 0.016 * Math.sin(a)])
const free = { route: null, along: 0, travelled: 7430, elapsedS: 2512, fromStart: 2300, startedAt: now - 2_600_000, now }

console.log(JSON.stringify([
  { name: '1-virage', state: watched(lockScreenState(run)) },
  { name: '2-maintenant', state: watched(lockScreenState({ ...run, step: turn('slight_left', 10, 'Serre à gauche', { road: 'Promenade du Lac' }) })) },
  { name: '3-hors-parcours', state: lockScreenState({ ...run, offRoute: true }) },
  { name: '4-demi-tour', state: lockScreenState({ ...run, offRoute: true, missed: true }) },
  { name: '5-pause', state: lockScreenState({ ...run, paused: 'manual' }) },
  { name: '6-gps', state: lockScreenState({ ...run, gps: 'lost' }) },
  { name: '7-libre', state: lockScreenState(free) },
  { name: '8-arrivee', state: finishedState({ distanceM: 15_130, elapsedS: 6384, climbM: 64, trail }) },
  { name: '9-muet', silent: true, state: lockScreenState(run) },
]))
