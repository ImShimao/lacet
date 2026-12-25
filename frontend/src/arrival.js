// Savoir qu'on est arrivé.
//
// Jusqu'ici, une sortie se terminait d'un appui sur « Terminer ». Sur une
// boucle, c'est étrange : on revient exactement là d'où l'on est parti, le
// parcours le sait, et c'est quand même à nous de le dire — souvent trente
// secondes plus tard, le temps de sortir le téléphone. Ces secondes-là entrent
// dans le temps et l'allure de la sortie.
//
// **Le problème, c'est la précision du GPS, pas le seuil.** Un téléphone donne
// la position à cinq mètres près en terrain dégagé, à quinze entre deux
// immeubles. Terminer dès que la distance mesurée passe sous un seuil, c'est
// donc terminer n'importe où dans cette marge — parfois avant d'y être.
//
// On fait l'inverse : on **arme** l'arrivée en approchant, puis on suit la
// distance relevé après relevé, et l'on termine au **point le plus proche** —
// une fois qu'on s'en éloigne à nouveau, ou qu'on s'y est arrêté. Le minimum
// d'une courbe est bien mieux localisé que le bruit de chacun de ses points :
// l'instant de l'arrivée est alors juste à une seconde près, et sa position à
// la précision du GPS du moment, pas à celle du seuil.
//
// Trois gardes, parce qu'une boucle repasse parfois près de son départ :
// il faut avoir presque fini la distance prévue, être presque au bout du tracé,
// et être vraiment passé près — sinon, c'est le bouton qui décide, comme avant.

// Distance à l'arrivée à partir de laquelle on surveille.
const ARM_M = 70

// Le plus près qu'il faut être passé pour qu'on parle d'arrivée. Au-delà, on
// est passé dans la rue d'à côté, et terminer serait une erreur.
const NEAR_M = 14

// S'éloigner d'autant après le point le plus proche : c'est qu'on l'a dépassé.
// Six mètres, c'est deux relevés en courant — assez pour ne pas confondre avec
// le tremblement du GPS à l'arrêt.
const AWAY_M = 6

// À l'arrêt sur la ligne, la distance cesse de décroître sans jamais croître.
// Au bout de ce temps-là, le point le plus proche ne sera pas battu.
const HOLD_MS = 5000

// Le GPS du moment élargit le cercle d'arrivée, jusqu'à ce plafond : entre deux
// immeubles, à quinze ou vingt mètres près, le point le plus proche peut tomber
// à dix-huit mètres d'une ligne qu'on a pourtant franchie — et la sortie ne se
// terminait pas.
const MAX_NEAR_M = 25

// **On s'arrête un peu avant.** La boucle part de la rue, devant la porte : on
// finit souvent à la porte elle-même, vingt ou trente mètres plus loin que le
// tracé, ou sur le trottoir d'en face. Arrêté là dix secondes, tout au bout
// du parcours, on est arrivé — un quart de minute d'abord, mais la pause
// automatique tombait à huit, et l'on attendait le bilan devant un chrono figé.
const STOP_NEAR_M = 35
const STOPPED_MS = 10_000

// Sans relevé depuis ce temps-là, le GPS se tait : l'arrivée se juge à l'horloge.
const SILENT_MS = 3000

// Il faut avoir fait la boucle. Trois conditions, et chacune répond à un cas
// précis :
//
// **Être au bout du tracé** écarte le passage près du départ à mi-parcours.
//
// **Être passé loin de l'arrivée au moins une fois** écarte le piège du
// démarrage : sur une boucle, le premier relevé peut se projeter à la fin du
// tracé — départ et arrivée sont le même point — et l'on « arriverait » avant
// d'avoir couru un mètre.
//
// **Avoir couru une part de la distance prévue** reste un garde-fou, mais à
// moitié seulement : la distance cumulée sous-compte dès que le GPS saute de
// plus de cent mètres — un tunnel, un immeuble, une reprise de signal — et une
// exigence trop haute empêchait alors l'arrivée de se déclencher du tout.
const DONE_SHARE = 0.5
const LEFT_M = 120
const nearlyDone = ({ remaining, covered, planned }) => remaining <= LEFT_M && (!planned || covered >= planned * DONE_SHARE)

// Arrêté plus loin que `STOP_NEAR_M`, on ne sait pas : c'est à demander. Jusqu'à cent
// mètres de la fin, au bout du parcours ; jusqu'à deux cent cinquante une fois l'arrivée
// dépassée — le 2 décembre 2026, la vraie porte était deux cents mètres plus loin ;
// ailleurs, à soixante mètres de sa porte, après un kilomètre au moins.
const ASK_M = 100
const ASK_PAST_M = 250
const HOME_M = 60
const HOME_MIN_M = 1000

/**
 * On vient de s'arrêter : est-ce la fin ? `'end'`, au bout du parcours ; `'home'`, à sa
 * porte sans l'avoir fini, ou en course libre ; `null`, un feu rouge.
 *
 * `away` : la distance à l'arrivée, ou à sa porte. `over` : l'arrivée est derrière,
 * `'passed'` ou `'arrived'` — dite, celle-là, et l'on a voulu continuer : jamais `'end'`,
 * qui termine la sortie si personne ne répond.
 */
export function stoppedAt({ away, over = null, ...run }) {
  if (over === 'passed' ? away <= ASK_PAST_M : !over && away <= ASK_M && nearlyDone(run)) return 'end'
  return away <= HOME_M && run.covered >= HOME_MIN_M ? 'home' : null
}

/** Une pause qui pose la question : « Tu as fini ? » */
export const asksEnd = (paused) => paused === 'end' || paused === 'home'

/**
 * Suit l'approche de l'arrivée.
 *
 * `push` rend `'arrived'` une seule fois, au relevé qui marque l'arrivée ; et
 * `null` le reste du temps. Les distances sont en mètres.
 *
 * `wait` se demande chaque seconde quand le GPS se tait : rentré dans l'immeuble, le
 * dernier relevé compte, et le temps passe.
 */
export function arrivalWatcher({ armM = ARM_M, nearM = NEAR_M, awayM = AWAY_M, holdMs = HOLD_MS } = {}) {
  let armed = false
  let everFar = false
  let closest = Infinity
  let closestAt = 0
  // Ce que l'appelant voulait retenir au point le plus proche — sa distance
  // courue, son chrono : c'est là qu'on est arrivé, pas au relevé qui le prouve.
  let mark = null
  let done = false
  let last = null

  function verdict(now) {
    const near = Math.max(nearM, Math.min(MAX_NEAR_M, last.accuracy ?? 0))
    const passed = closest <= near && (last.toFinish > closest + awayM || now - closestAt >= holdMs)
    const stopped = closest <= STOP_NEAR_M && last.toFinish <= STOP_NEAR_M + awayM && now - closestAt >= STOPPED_MS
    if (!passed && !stopped) return null
    done = true
    return 'arrived'
  }

  return {
    wait: (now = Date.now()) => (armed && !done && now - last.at >= SILENT_MS ? verdict(now) : null),
    /** Assez près : l'arrivée se dira d'elle-même dans un instant. */
    get close() {
      return armed && last.toFinish <= STOP_NEAR_M
    },
    get armed() {
      return armed
    },
    get closest() {
      return closest
    },
    get mark() {
      return mark
    },
    /**
     * @param toFinish  distance à vol d'oiseau jusqu'au dernier point du tracé
     * @param remaining ce qu'il reste à parcourir sur le tracé
     * @param covered   ce qu'on a réellement parcouru
     * @param planned   la distance prévue pour la sortie
     * @param accuracy  la précision du relevé, si le GPS la donne
     * @param at        ce qu'il faut retenir si ce relevé est le plus proche
     */
    push({ toFinish, remaining, covered, planned, accuracy = null, at = null, now = Date.now() }) {
      if (done || !Number.isFinite(toFinish)) return null
      // On s'éloigne avant de revenir : tant que ce n'est pas arrivé, il n'y a
      // pas d'arrivée possible.
      if (toFinish > armM) everFar = true
      if (!everFar || !nearlyDone({ remaining, covered, planned })) {
        // Reparti pour un tour, ou simple passage près du départ : on oublie
        // l'approche précédente plutôt que de garder un minimum d'il y a dix
        // minutes, qui déclencherait l'arrivée au prochain relevé proche.
        armed = false
        closest = Infinity
        mark = null
        return null
      }
      if (!armed && toFinish > armM) return null
      last = { toFinish, accuracy, at: now }
      if (!armed || toFinish < closest) {
        armed = true
        closest = toFinish
        closestAt = now
        mark = at
        return null
      }
      return verdict(now)
    },
  }
}
