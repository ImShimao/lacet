import { describe, expect, it } from 'vitest'
import { short } from './__fixtures__/short'
import { CHOICES, asWritten, examples, readWorkout, understood } from './milo'
import { workoutSeconds } from './engine/workoutParts'
import { friezeOf, isKept, toggleKept, workoutAsk, workoutName } from './workouts'

/**
 * Milo lit une séance écrite avec des mots, sans IA : tout ce qu'il sait lire tient
 * dans cette liste, dont les neuf vraies séances d'un coureur. S'il manque un
 * chiffre il le demande, et un mot qui lui échappe est dit, jamais avalé. Les six
 * autres langues ont les leurs dans `miloWords.test.js`.
 */
const PHRASES = [
  ['4X4´ R=3’ Allure 3’20’’/km', '4x240s@200 r180'],
  ['25’+ ETA/G+ 15’-10’-5’+ 5 côtes+ 5’ de récup', 'A1500 1x900s-600s-300s 5x?^ Z300'],
  ['20’+ ETA/G+ 3*(600-400-300) R2’+ 5’ de récup', 'A1200 3x600m-400m-300m R120 Z300'],
  ['2X4000m allure marathon 4’00/km', '2x4000m@240'],
  ['20’+ ETA/G+ (4’-3’-2’-2’-2’)+ (2’-2’-2’-3’-3’-4’) r1’ R3’+ 5’ de récup', 'A1200 1x240s-180s-120s-120s-120s 1x120s-120s-120s-180s-180s-240s r60 R180 Z300'],
  ['45’+ 4*50m r2’30', 'A2700 4x50m r150'],
  ['25’+ ETA/G+ 4*1200+ 800 allure cible 5k @3’15', 'A1500 4x1200m@195 1x800m@195'],
  ['5X400m + 5X200m + 5X400m, allure : 400m en 3’05 et les 200m en 2’50', '5x400m@185 5x200m@170 5x400m@185'],
  ['40min @5’50', 'NON'],
  ['6 fois 1 minute vite et 1 minute 30 doucement', '6x60s r90'],
  ['10 x 30/30', '10x30s r30'],
  ['30/30 pendant 10 minutes', '10x30s r30'],
  ['8 x 400 m récup 1 min 30', '8x400m r90'],
  ['5 fois 1 km avec 2 min de repos', '5x1000m r120'],
  ['15 min tranquille puis 6 x 1 min vite 1 min lent puis 10 min calme', 'A900 6x60s r60 Z600'],
  ['alterner 2 min de course et 1 min de marche pendant 30 min', '10x120s w60'],
  ['1 min de course 1 min de marche 10 fois', '10x60s w60'],
  ['10 x 30 secondes en côte', '10x30s^'],
  ['8 montées de 45 secondes', '8x45s^'],
  ['3 x 10 minutes un peu plus vite, 3 minutes de repos', '3x600s r180'],
  ['pyramide 1 2 3 2 1 minutes', '1x60s-120s-180s-120s-60s'],
  ['échauffement 10 min, 4 x 800 m à 4\'30, récup 2 min, retour au calme 10 min', 'A600 4x800m@270 r120 Z600'],
  ['2 séries de 8 x 200 m, récup 45 s, 3 min entre les séries', '8x200m 8x200m r45 R180'],
  ['6x1000 à 4:10 r 1:30', '6x1000m@250 r90'],
  ['10 fois 100 mètres à fond', '10x100m'],
  ['12 x 200 récup 200', '12x200m r200m'],
  ['20 min de footing + 5 x 2 min + 10 min', 'A1200 5x120s Z600'],
  ['5 x 3\' r 1\'30', '5x180s r90'],
  ['3 fois 2 km à allure semi', '3x2000m'],
  ['sortie avec 10 accélérations de 20 secondes', '10x20s'],
  ['vite 2 min doux 2 min 6 fois', '6x120s r120'],
  ['400 m vite, 200 m lent, 8 fois', '8x400m r200m'],
  ['400 m, 1 min, 6 fois', '6x400m r60'],
  ['1 min vite, 2 min, 8 fois', '8x60s r120'],
  ['1 min, 2 min, 8 fois', '8x60s r120'],
  ['1 min, 2 min, 3 min, 2 min, 1 min, récup 1 min', '1x60s-120s-180s-120s-60s r60'],
  ['10 min échauffement, 5 min de footing, 8 x 400 m', 'A900 8x400m'],
  ['10 min de footing puis 1 min de footing, 2 min de marche, 8 fois', 'A600 8x60s w120'],
  // Pendant qu'on tape, la parenthèse n'est pas encore refermée.
  ['6 x (1 min vite 1 min doux', '6x60s r60'],
  ['10 x (30/30', '10x30s r30'],
  ['7 x 3 min avec 1 min trot', '7x180s r60'],
  ['4 x (1 min vite 1 min doux)', '4x60s r60'],
  ['2 x 15 min à 5\'15 récupération 4 minutes', '2x900s@315 r240'],
  ['5 côtes de 200 m', '5x200m^'],
  ['6 x 1 min en côte récup en descendant', '6x60s^'],
  ['monter 10 fois une côte de 30 secondes', '10x30s^'],
  ['séance piste 10 x 400', '10x400m'],
  ['10*400 r=1\'', '10x400m r60'],
  ['8x(200 vite 200 lent)', '8x200m r200m'],
  ['3x(5x300) r1\' R4\'', '5x300m 5x300m 5x300m r60 R240'],
  ['3 séries de 5 fois 300 m', '5x300m 5x300m 5x300m'],
  ['300 400 500 400 300 récup 1 min 30', '1x300m-400m-500m-400m-300m r90'],
  ['30 min de footing puis 6 lignes droites', 'A1800 6x?'],
  ['6 x 400m recup 1min30', '6x400m r90'],
  ['6 X 400 M RECUP 1\'30\'\'', '6x400m r90'],
  ['six fois une minute vite une minute doucement', '6x60s r60'],
  ['dix fois trente secondes vite trente secondes lentement', '10x30s r30'],
  ['5 x 1000 m en 4\'00 récup 2\'30', '5x1000m@240 r150'],
  ['8 x 400 m en 1\'30', '8x400m@225'],
  ['10 min échauffement 8x1min/1min 5 min retour au calme', 'A600 8x60s r60 Z300'],
  ['15\' + 3x8\' r2\' + 10\'', 'A900 3x480s r120 Z600'],
  ['4x5min récup 2min30', '4x300s r150'],
  ['1 heure avec 3 fois 10 min à 5 min/km', 'T3600 3x600s@300'],
  ['fartlek 40 min', 'T2400 F'],
  ['fractionné 45 minutes', 'T2700 F'],
  ['fractionné', 'F'],
  ['je débute, alterner marche et course', 'D'],
  ['courir 3 min marcher 1 min, 6 fois', '6x180s w60'],
  ['marche 2 min course 1 min x 8', '8x60s w120'],
  ['5 x (400 m rapide + 100 m marche)', '5x400m w100m'],
  ['2x(6x1\') r30\'\' R3\'', '6x60s 6x60s r30 R180'],
  ['12 x 45/15', '12x45s r15'],
  ['20 x 15/15', '20x15s r15'],
  ['30\'\'/30\'\' x 12', '12x30s r30'],
  ['échauffement 2 km, 5 x 1 km à 4\'45, retour au calme 2 km', 'A2000m 5x1000m@285 Z2000m'],
  ['3 km tranquille puis 4 km vite puis 1 km tranquille', 'A3000m 1x4000m Z1000m'],
  ['10 min doucement, 20 min vite, 10 min doucement', 'A600 1x1200s Z600'],
  ['côtes 8 x 30\'\' descente tranquille', '8x30s^'],
  ['10 sprints de 100 m, 1 min de pause', '10x100m r60'],
  ['6 x 500 m, une minute trente de récup', '6x500m r90'],
  ['5 x 2000 à 4\'15/km r=2\'', '5x2000m@255 r120'],
  ['3 x 3000 allure 10 km récup 3 min', '3x3000m r180'],
  ['1 min vite 2 min doux pendant 45 min', '15x60s r120'],
  ['200 m vite 300 m doux sur 5 km', '10x200m r300m'],
  ['8 fois 1 minute', '8x60s'],
  ['accélère 1 minute toutes les 5 minutes pendant 40 minutes', '8x60s r240'],
  ['échauffement 20 minutes éducatifs 10x400 r1\' 10 minutes de retour au calme', 'A1200 10x400m r60 Z600'],
  ['6x300 m en côte, repos 2 min', '6x300m^ r120'],
  ['4 fois 3 minutes à 4\'45 avec 1 minute 30 de trot', '4x180s@285 r90'],
  ['je veux faire 8 x 300 m avec 1 min de pause', '8x300m r60'],
  ['10\' + 10x30\'\'/30\'\' + 5\'', 'A600 10x30s r30 Z300'],
  ['footing 20 min, 3 x 5 min vite r 2 min, footing 10 min', 'A1200 3x300s r120 Z600'],
  ['6 côtes de 45 s', '6x45s^'],
  ['5 x 800 m à 4\'10/km, 2 min de récupération', '5x800m@250 r120'],
  ['trois fois dix minutes, repos trois minutes', '3x600s r180'],
  ['courir 1 minute, marcher 2 minutes, 10 fois', '10x60s w120'],
  ['30 min : 2 min vite, 1 min doux', '10x120s r60'],
  ['12 fois 200 m récup 45 s', '12x200m r45'],
  ['échauffement 15 min puis 4x1000m r2\' puis 5 min tranquille', 'A900 4x1000m r120 Z300'],
  ['5 x 1 min 30 vite, 1 min doux', '5x90s r60'],
  ['10 x 1 min de course / 1 min de marche', '10x60s w60'],
  ['2 x 3 km à 4\'50 récup 3 min', '2x3000m@290 r180'],
  ['séance de côtes', 'C'],
  ['8 x 1 min en côte, redescendre en marchant', '8x60s^'],
  ['6 fois 2 minutes rapide 1 minute lente', '6x120s r60'],
  ['20 fois 100 m, 30 secondes de repos', '20x100m r30'],
  ['1000-800-600-400 r 1\'30', '1x1000m-800m-600m-400m r90'],
  ['fractionné court', 'F'],
  ['reprise : 1 min course 1 min marche pendant 20 min', '10x60s w60'],
  ['3 séries de 6 x 30 s vite 30 s doux, 2 min entre les séries', '6x30s 6x30s 6x30s r30 R120'],
  ['45 min avec 5 accélérations de 30 secondes', 'T2700 5x30s'],
  ['échauffement 10 min 5 x 3 min vite 2 min doux retour au calme 5 min', 'A600 5x180s r120 Z300'],
  ['6 x 2,5 min, 1 min de pause', '6x150s r60'],
  ['8 fois 1.5 min vite 1 min lent', '8x90s r60'],
  ['1,5 h avec 3 x 10 min', 'T5400 3x600s'],
  ['3 x (3-2-1 min) r1\'', '3x180s-120s-60s r60'],
  ['3 x (3 2 1) r 1 min', '3x180s-120s-60s r60'],
  ['2 x 10-12 min r 3 min', '2x600s-720s r180'],
  ['10 x 1 min toutes les 30 s', '10x60s'],
  // Mal lues jusqu'au 25 décembre 2026 : une pause prise pour la durée de la sortie,
  // « 5 répétitions » pour cinq mètres, un pourcentage pour une distance.
  ['5 séries de 400 m, récup 1 min', '5x400m r60'],
  ['2 séries de 10 min vite, 3 min lent', '2x600s r180'],
  ['5 répétitions de 400 m, 1 min de repos', '5x400m r60'],
  ['8 x 400 m, récup : 1 min 30', '8x400m r90'],
  ['échauffement : 10 min, 6 x 1 min, r : 1 min', 'A600 6x60s r60'],
  ['5 × 400 m, r = 1 min', '5x400m r60'],
  ['8x400 r90', '8x400m r90'],
  ['6x1000 r2', '6x1000m r120'],
  ['6 x 400 m, récup 1 minute et 30 secondes', '6x400m r90'],
  ['6 fois 1 minute et demie vite, 1 min lent', '6x90s r60'],
  ['demi-minute vite, une minute lent, 10 fois', '10x30s r60'],
  ['8 x 400 m en 90 s', '8x400m@225'],
  ['6 x 1 min vite en 45 min, 1 min lent', 'T2700 6x60s r60'],
  ['footing 20 min, 3 x 5 min vite avec 2 min doux, footing 10 min', 'A1200 3x300s r120 Z600'],
  ['courir pendant 1 min, marcher pendant 2 min, 10 fois', '10x60s w120'],
  ['je cours 5 minutes et je marche 1 minute pendant 30 minutes', '5x300s w60'],
  ['2 x (4 x 200 m) r 1 min, entre les séries 3 min', '4x200m 4x200m r60 R180'],
  ['5 x 400 m, 1 min entre chaque', '5x400m r60'],
  ['sprint 30 s, marche 1 min, 10 fois', '10x30s w60'],
  ['8 x 400 m à 100 % VMA, récup 1 min', '8x400m r60'],
  ['5 x 3 min à 15 km/h, 2 min de trot', '5x180s@240 r120'],
  ['10 min échauffement. 6 x 1 min vite. Récup 1 min.', 'A600 6x60s r60'],
  ["20' EF + 10 x 30/30 + 10' RAC", 'A1200 10x30s r30 Z600'],
  ["EF 20' + 3x10' seuil r3' + EF 10'", 'A1200 3x600s r180 Z600'],
  ["2x10x30/30 R3'", '10x30s 10x30s r30 R180'],
  ['2 x 6 x 400 m, r 1 min, R 3 min', '6x400m 6x400m r60 R180'],
  ["(10x30/30) x 2 R3'", '10x30s 10x30s r30 R180'],
  // Qui débute trottine : sans rien de plus vite, c'est là l'effort.
  ['1 min de footing, 1 min de marche, 10 fois', '10x60s w60'],
  ['trottiner 2 min, marcher 1 min, 8 fois', '8x120s w60'],
  ['5 min de marche, puis 8 x 1 min de course et 1 min 30 de marche, puis 5 min de marche', 'A300 8x60s w90 Z300'],
  ['8 x 1 min vite, marche 1 min', '8x60s w60'],
  ['10 min de course lente, 5 x 3 min vite, 2 min de course lente', 'A600 5x180s r120'],
  ['6 x 800 m @ 3\'45/km, récup 400 m trot', '6x800m@225 r400m'],
  ['8 x 400 m – 1 min de récup', '8x400m r60'],
  ['6 x 400 m, 10 min de footing tranquille de retour au calme', '6x400m Z600'],
  ['3 x 2 km en 8 min, récup 3 min', '3x2000m@240 r180'],
]
describe('lire une séance', () => {
  it.each(PHRASES)('%s', (phrase, want) => {
    expect(short(readWorkout(phrase))).toBe(want)
  })

  it('une boucle ou un lieu n’est pas une séance', () => {
    for (const phrase of ['', '10 km plat', '15 km vallonné sur chemins', 'Côte Pavée', 'rue de la Marne', '1h30 tranquille']) expect(readWorkout(phrase)).toBeNull()
  })
})

const milo = (phrase, answers) => understood(readWorkout(phrase), answers)

describe('en faire une séance', () => {
  it('huit fois une minute : la même qu’à la main', () => {
    const { workout, ask, titles } = milo('8 fois 1 min vite, 1 min doucement')
    expect(ask).toBeNull()
    expect(workout).toEqual({ kind: 'fast', n: 8, fast: { s: 60 }, slow: { s: 60 } })
    expect(titles).toEqual(['8 × 1 min'])
  })

  it('en marchant, en côte', () => {
    expect(milo('1 min de course 2 min de marche 10 fois').workout).toMatchObject({ kind: 'walk', n: 10, slow: { s: 120 } })
    expect(milo('8 montées de 45 secondes').workout).toEqual({ kind: 'hill', n: 8, fast: { s: 45 } })
  })

  it('demande la durée des côtes, puis la pause, et ne devine ni l’une ni l’autre', () => {
    const phrase = '25’+ ETA/G+ 15’-10’-5’+ 5 côtes'
    const un = milo(phrase)
    expect(un).toMatchObject({ ask: 'effort', about: '5 côtes', unknown: ['eta/g+'], titles: ['15, 10, 5 min', '5 côtes'] })
    expect(un.workout.parts.filter((p) => p.ask)).toHaveLength(5)
    const deux = milo(phrase, { effort: { s: 45 } })
    expect(deux.ask).toBe('rest')
    const trois = milo(phrase, { effort: { s: 45 }, rest: { s: 90 } })
    expect(trois.ask).toBeNull()
    expect(trois.titles).toEqual(['15, 10, 5 min', '5 × 45 s'])
    expect(trois.workout.parts).toHaveLength(15)
    expect(trois.workout.parts.some((p) => p.ask)).toBe(false)
    // 25 minutes d'échauffement mèneraient trop loin : dit, pas caché.
    expect(trois.workout.warm_s).toBe(1200)
    expect(trois.notes.join(' ')).toMatch(/vingt minutes au plus.*|du plat/)
    expect(trois.notes).toHaveLength(2)
  })

  it('souffle plus longtemps entre deux séries, et garde l’allure visée', () => {
    const { workout } = milo("20'+ (4'-3'-2') + (2'-3') r1' R3'")
    expect(workout.parts.filter((p) => !p.fast).map((p) => p.s)).toEqual([60, 60, 180, 60])
    const vise = milo("4x4' R=3' allure 3'20/km").workout
    expect(vise.parts[0]).toEqual({ fast: true, s: 240, pace: 200 })
    // Le temps vient de là : 800 m à 4:00, pas à l'allure supposée.
    expect(workoutSeconds([{ fast: true, m: 800, pace: 240 }], { fast: 300, slow: 500 })).toBe(192)
  })

  it('« 1 heure avec 3 fois 10 min » : l’aller et le retour prennent le reste', () => {
    const { workout } = milo('1 heure avec 3 fois 10 min à 5 min/km', { rest: { s: 120 } })
    expect(workout.warm_s).toBe((3600 - 1800 - 240) / 2)
  })

  it('sans un chiffre, propose et le dit', () => {
    expect(milo('je débute, alterner marche et course')).toMatchObject({ offered: true, workout: { kind: 'walk' } })
    expect(milo('séance de côtes')).toMatchObject({ offered: true, workout: { kind: 'hill' } })
    expect(milo('fractionné 45 minutes')).toMatchObject({ offered: true, workout: { kind: 'fast', n: 13 } })
  })

  // Une distance en tout et des parties en minutes : l'allure fait le lien. La
  // première phrase faisait planter l'écran, à la dernière lettre.
  it('compte les tours même quand les unités se mêlent', () => {
    expect(milo('accélère 1 minute toutes les 5 minutes pendant 10 km').workout).toMatchObject({ n: 13, slow: { s: 240 } })
    expect(milo('1 min vite 2 min doux pendant 10 km').workout.n).toBe(22)
    expect(milo('200 m vite 200 m doux pendant 30 min').workout.n).toBe(11)
    expect(milo('1 côte toutes les 5 minutes pendant 40 minutes')).toMatchObject({ ask: 'effort', workout: { n: 8 } })
  })

  it('un zéro se dit, au lieu de se dessiner', () => {
    for (const phrase of ['0 côtes de 45 s', '8 fois 0 min vite 1 min lent', '8 fois 1 min, 0 s de repos']) expect(milo(phrase).problem, phrase).toMatch(/^Un chiffre ne va pas/)
  })

  it('refuse ce qu’aucune sortie ne tient', () => {
    expect(milo('80 fois 1 min, 1 min doucement').problem).toMatch(/trop/)
    expect(milo('3 fois 90 min, 5 min de pause').problem).toMatch(/trop longtemps/)
    expect(milo('12 fois 10 km, 2 min de pause').problem).toMatch(/quatre heures/)
    expect(milo('3 fois 1 h, 10 min de pause').problem).toBeUndefined()
  })

  it('les exemples montrés à l’écran, et toutes les réponses proposées, se lisent', () => {
    for (const { text } of examples()) expect(milo(text)).toMatchObject({ ask: null, unknown: [] })
    for (const effort of CHOICES.effort) for (const rest of CHOICES.rest) expect(milo('10 accélérations', { effort, rest }).ask).toBeNull()
  })

  // « 8 x 400 m 3 » : trois quoi ? Un chiffre sans unité ne devient jamais des minutes.
  it('un chiffre qui ne se rattache à rien est dit, pas deviné', () => {
    const got = milo('6 x 400 m, 1 min de repos, 3')
    expect(got.unknown).toEqual(['3'])
    expect(got.workout.warm_s).toBeUndefined()
  })

  it('rend le mot inconnu tel qu’écrit', () => {
    expect(asWritten('25’+ ETA/G+ 5 côtes', 'eta/g+')).toBe('ETA/G+')
    expect(asWritten('8 fois 1 min, cœur, gare', 'gare')).toBe('gare')
  })
})

describe('une séance écrite, comme les autres', () => {
  const w = { ...milo("4*1200+ 800 r 1'30 @3'15").workout, text: "4*1200+ 800 r 1'30 @3'15", name: '4 × 1200 m + 800 m' }

  it('se dessine, s’envoie au moteur et se garde', () => {
    expect(friezeOf(w, 390).filter((b) => b.tone === 'fast')).toHaveLength(5)
    expect(workoutAsk(w).parts).toEqual(w.parts)
    expect(workoutName(w)).toBe('4 × 1200 m + 800 m')
    expect(isKept(toggleKept([], w), w)).toBe(true)
  })

  it('ce qu’on n’a pas encore répondu se dessine à part', () => {
    expect(friezeOf(milo('5 côtes + 10 min - 5 min').workout, 390).filter((b) => b.tone === 'ask')).toHaveLength(5)
  })
})
