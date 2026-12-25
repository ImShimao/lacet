/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from 'vitest'
import { LANGUAGES, setLang } from './i18n'
import { short } from './__fixtures__/short'
import { asksLoop, examples, phraseOf, readWorkout, understood } from './milo'
import { WORDS } from './miloWords'

/**
 * Milo lit une séance dans les sept langues de l'app, avec les mots de chacune.
 * Le français a ses propres essais (`milo.test.js`) ; ici, les six autres, écrites
 * comme on les écrirait vraiment, et sans qu'un seul mot lui échappe.
 *
 * L'écriture courte est expliquée dans `__fixtures__/short.js`.
 */
const PHRASES = {
  en: [
    ['8 times 1 min fast, 1 min easy', '8x60s r60'],
    ['8 x 400 m, rest 1 min 30', '8x400m r90'],
    ['8x400m r90', '8x400m r90'],
    ['5 times 1 km with 2 min rest', '5x1000m r120'],
    ['5x1k @ 4:00, 2 min recovery', '5x1000m@240 r120'],
    ['10 min easy then 6 x 1 min hard 1 min easy then 10 min easy', 'A600 6x60s r60 Z600'],
    ['warm up 10 min, 4 x 800 m at 4:30, rest 2 min, cool down 10 min', 'A600 4x800m@270 r120 Z600'],
    ['10 min warm-up, 5 x 3 min hard, 2 min easy, 5 min cool-down', 'A600 5x180s r120 Z300'],
    ['WU 10 min, 6x800m, 90s jog, CD 10 min', 'A600 6x800m r90 Z600'],
    ['run 1 min, walk 2 min, 10 times', '10x60s w120'],
    ['1 min running 1 min walking 10 times', '10x60s w60'],
    ['run for 3 minutes, walk for 1 minute, 6 times', '6x180s w60'],
    ['alternate 2 min running and 1 min walking for 30 min', '10x120s w60'],
    ['1 min on, 1 min off x 10', '10x60s r60'],
    ['30/30 for 10 minutes', '10x30s r30'],
    ['10 x 30 seconds uphill', '10x30s^'],
    ['8 hills of 45 seconds', '8x45s^'],
    ['6 x 1 min uphill, jog back down', '6x60s^'],
    ['10 hill sprints of 20 seconds', '10x20s^'],
    ['pyramid 1 2 3 2 1 minutes', '1x60s-120s-180s-120s-60s'],
    ['2 sets of 8 x 200 m, 45 s rest, 3 min between sets', '8x200m 8x200m r45 R180'],
    ['5 sets of 400 m, 90 seconds rest', '5x400m r90'],
    ['6 reps of 800 m with a 2 minute jog', '6x800m r120'],
    ['6 x 800 m repeats, 2 min jog', '6x800m r120'],
    ['6 intervals of 3 min, 2 min rest in between', '6x180s r120'],
    ['1 min fast every 5 minutes for 40 minutes', '8x60s r240'],
    ['8 x 400 m in 90 s, 90 s rest', '8x400m@225 r90'],
    ['3 x 1 mile at 7:30 per mile, 3 min rest', '3x1609m@280 r180'],
    ['eight times one minute fast one minute easy', '8x60s r60'],
    ['a minute and a half fast, a minute easy, 6 times', '6x90s r60'],
    ['half a minute fast, half a minute easy, 12 times', '12x30s r30'],
    ['20 min jog + 5 x 2 min + 10 min', 'A1200 5x120s Z600'],
    ['400 m fast, 200 m slow, 8 times', '8x400m r200m'],
    ['1 hour with 3 x 10 min', 'T3600 3x600s'],
    ['3 x 10 min at half marathon pace, 3 min jog', '3x600s r180'],
    ['fartlek 40 min', 'T2400 F'],
    ['hill workout', 'C'],
    ['beginner, alternate walking and running', 'D'],
    // Comme dans les plans d'entraînement, abréviations comprises.
    ['1.5-mile jog, 6 x 800m @ 5K pace/1:00 rest, 1.5-mile jog', 'A2414m 6x800m r60 Z2414m'],
    ['8 x 800m at goal 10K pace, with 400 meters of easy running in between every rep', '8x800m r400m'],
    ['12 x 400 meters at 10K goal race pace with 60 seconds rest', '12x400m r60'],
    ['5-minute brisk walk, then 8 x 60 seconds of jogging and 90 seconds of walking', 'A300 8x60s w90'],
    ['alternate 60 seconds of jogging and 90 seconds of walking for 20 minutes', '8x60s w90'],
    ['1 minute jog, 1 minute rest, 12 times', '12x60s r60'],
    ['5 min gentle warm-up jog, 6 x 1 min fast with 2 min recovery jogs, 5 min cool-down jog', 'A300 6x60s r120 Z300'],
    ["WU: 2mi, 4x1mi @ 7:15/mi, 3' jog, CD: 1mi", 'A3219m 4x1609m@270 r180 Z1609m'],
    ['10 x 400m w/90s rest', '10x400m r90'],
    ['run 5 min, walk 1 min, repeat 5 times', '5x300s w60'],
    ['3 x (4 x 400m) 90 sec between reps, 3 min between sets', '4x400m 4x400m 4x400m r90 R180'],
    ['10 min warm up 20 min tempo 10 min cool down', 'A600 1x1200s Z600'],
  ],
  de: [
    ['8 mal 1 Minute schnell, 1 Minute locker', '8x60s r60'],
    ['8 x 400 m, Pause 1 min 30', '8x400m r90'],
    ['5 x 1000 m mit 2 min Trabpause', '5x1000m r120'],
    ['6 x 800 m, 400 m traben', '6x800m r400m'],
    ['10 Minuten einlaufen, 5 x 3 min schnell, 2 min traben, 10 Minuten auslaufen', 'A600 5x180s r120 Z600'],
    ['10 min locker, dann 6 x 1 min schnell 1 min langsam, dann 10 min locker', 'A600 6x60s r60 Z600'],
    ['Einlaufen 10 min, 4 x 800 m im Tempo 4:30, Pause 2 min, Auslaufen 10 min', 'A600 4x800m@270 r120 Z600'],
    ['1 min laufen, 2 min gehen, 10 mal', '10x60s w120'],
    ['3 min laufen 1 min Gehpause x 6', '6x180s w60'],
    ['abwechselnd 2 min laufen und 1 min gehen, insgesamt 30 min', '10x120s w60'],
    ['zehnmal 30 Sekunden bergauf', '10x30s^'],
    ['8 Berge à 45 Sekunden', '8x45s^'],
    ['6 Bergsprints à 30 Sekunden', '6x30s^'],
    ['6 x 1 min bergauf, locker bergab', '6x60s^'],
    ['Pyramide 1 2 3 2 1 Minuten', '1x60s-120s-180s-120s-60s'],
    ['2 Serien mit 8 x 200 m, 45 s Pause, 3 min Serienpause', '8x200m 8x200m r45 R180'],
    ['6 Wiederholungen von 3 Minuten, 90 Sekunden Pause', '6x180s r90'],
    ['6 Intervalle à 3 min, 2 min Pause dazwischen', '6x180s r120'],
    ['1 min schnell alle 5 Minuten, insgesamt 40 Minuten', '8x60s r240'],
    ['30/30 für 10 Minuten', '10x30s r30'],
    ['8 x 400 m in 90 Sekunden, 90 Sekunden Pause', '8x400m@225 r90'],
    ['5 x 2000 m mit 4:15 min/km, 2 min Pause', '5x2000m@255 r120'],
    ['achtmal eine Minute schnell, eine Minute locker', '8x60s r60'],
    ['anderthalb Minuten schnell, eine Minute locker, 6 mal', '6x90s r60'],
    ['eine halbe Minute schnell, eine halbe Minute locker, 12 mal', '12x30s r30'],
    ['400 m schnell, 200 m langsam, 8 mal', '8x400m r200m'],
    ['3 x 10 min im Marathontempo, 3 min Trabpause', '3x600s r180'],
    ['45 min mit 5 Sprints à 30 Sekunden', 'T2700 5x30s'],
    ['30 min locker, dann 6 Steigerungen', 'A1800 6x?'],
    ['Fahrtspiel 40 min', 'T2400 F'],
    ['Intervalltraining', 'F'],
    ['Bergtraining', 'C'],
    ['Anfänger, gehen und laufen im Wechsel', 'D'],
    ['5 x 800 m (3 min TP)', '5x800m r180'],
    ['5-mal 800 Meter, 2 Minuten Trabpause', '5x800m r120'],
    ['10 Minuten locker einlaufen, 6 x 400 m (200 m Trabpause), 10 Minuten locker auslaufen', 'A600 6x400m r200m Z600'],
    ['1 km locker joggen, 5 x 800 m mit 3 min Trabpause, 1 km auslaufen', 'A1000m 5x800m r180 Z1000m'],
    ['10 x 800 Meter mit je 2:30 Minuten Trabpause', '10x800m r150'],
    ['15 min EL, 5 x 1000 m, TP 3 min, 10 min AL', 'A900 5x1000m r180 Z600'],
    ['2 min traben, 1 min gehen, 8 mal', '8x120s w60'],
  ],
  es: [
    ['8 veces 1 min rápido, 1 min suave', '8x60s r60'],
    ['8 x 400 m, recuperación 1 min 30', '8x400m r90'],
    ['5 series de 1000 m, descanso 2 min', '5x1000m r120'],
    ['10 min suave y luego 6 x 1 min rápido 1 min lento y luego 10 min suave', 'A600 6x60s r60 Z600'],
    ['calentamiento 10 min, 4 x 800 m a 4:30, recuperación 2 min, vuelta a la calma 10 min', 'A600 4x800m@270 r120 Z600'],
    ['10 min de calentamiento, 5 x 3 min fuerte, 2 min de trote, 5 min de enfriamiento', 'A600 5x180s r120 Z300'],
    ['correr 1 min, caminar 2 min, 10 veces', '10x60s w120'],
    ['1 min corriendo 1 min andando 10 veces', '10x60s w60'],
    ['alternar 2 min corriendo y 1 min caminando durante 30 min', '10x120s w60'],
    ['10 x 30 segundos cuesta arriba', '10x30s^'],
    ['8 cuestas de 45 segundos', '8x45s^'],
    ['6 x 1 min en cuesta, bajar trotando', '6x60s^'],
    ['pirámide 1 2 3 2 1 minutos', '1x60s-120s-180s-120s-60s'],
    ['2 series de 8 x 200 m, 45 s de descanso, 3 min entre series', '8x200m 8x200m r45 R180'],
    ['6 repeticiones de 800 m con 2 minutos de pausa', '6x800m r120'],
    ['6 intervalos de 3 min, 2 min de descanso entre cada uno', '6x180s r120'],
    ['1 min rápido cada 5 minutos durante 40 minutos', '8x60s r240'],
    ['30/30 durante 10 minutos', '10x30s r30'],
    ['8 x 400 m en 90 s, 90 s de descanso', '8x400m@225 r90'],
    ['5 x 2000 m a 4:15 min/km, 2 min de recuperación', '5x2000m@255 r120'],
    ['ocho veces un minuto rápido un minuto suave', '8x60s r60'],
    ['un minuto y medio rápido, un minuto suave, 6 veces', '6x90s r60'],
    ['medio minuto rápido, medio minuto suave, 12 veces', '12x30s r30'],
    ['8 por 400 m, 1 min de recuperación', '8x400m r60'],
    ['400 m rápido, 200 m lento, 8 veces', '8x400m r200m'],
    ['45 min con 5 cambios de ritmo de 30 segundos', 'T2700 5x30s'],
    ['3 x 10 min a ritmo de maratón, 3 min de trote', '3x600s r180'],
    ['fartlek 40 min', 'T2400 F'],
    ['entrenamiento de cuestas', 'C'],
    ['principiante, alternar caminar y correr', 'D'],
    ["10' trote suave + 8x200m rec. 1' + 10' trote", 'A600 8x200m r60 Z600'],
    ["10' CC + 5x1000 rec 2' + 10' CC", 'A600 5x1000m r120 Z600'],
    ['3 series de 400 m con 60" de descanso', '3x400m r60'],
    ['10 minutos de calentamiento con trote suave, 6 x 800 m, 2 min de caminata, 10 minutos de vuelta a la calma', 'A600 6x800m w120 Z600'],
    ['trotar 2 min, caminar 1 min, 10 veces', '10x120s w60'],
    ['6 x 1 km a 4:30 el km con 2 min de trote', '6x1000m@270 r120'],
  ],
  it: [
    ['8 volte 1 min veloce, 1 min piano', '8x60s r60'],
    ['8 x 400 m, recupero 1 min 30', '8x400m r90'],
    ['5 ripetute da 1000 m, recupero 2 min', '5x1000m r120'],
    ['10 min lento poi 6 x 1 min forte 1 min lento poi 10 min lento', 'A600 6x60s r60 Z600'],
    ['riscaldamento 10 min, 4 x 800 m a 4:30, recupero 2 min, defaticamento 10 min', 'A600 4x800m@270 r120 Z600'],
    ['10 min di riscaldamento, 5 x 3 min veloce, 2 min di corsa lenta, 5 min di defaticamento', 'A600 5x180s r120 Z300'],
    ['corsa 1 min, camminata 2 min, 10 volte', '10x60s w120'],
    ['1 min di corsa 1 min di cammino 10 volte', '10x60s w60'],
    ['alternare 2 min di corsa e 1 min di camminata per 30 min', '10x120s w60'],
    ['10 x 30 secondi in salita', '10x30s^'],
    ['8 salite da 45 secondi', '8x45s^'],
    ['6 x 1 min in salita, recupero in discesa', '6x60s^'],
    ['piramide 1 2 3 2 1 minuti', '1x60s-120s-180s-120s-60s'],
    ['2 serie da 8 x 200 m, 45 s di recupero, 3 min tra le serie', '8x200m 8x200m r45 R180'],
    ['6 intervalli da 3 min, 2 min di riposo', '6x180s r120'],
    ['1 min veloce ogni 5 minuti per 40 minuti', '8x60s r240'],
    ['30/30 per 10 minuti', '10x30s r30'],
    ['8 x 400 m in 90 s, 90 s di recupero', '8x400m@225 r90'],
    ['5 x 2000 m a 4:15 al km, 2 min di recupero', '5x2000m@255 r120'],
    ['otto volte un minuto veloce un minuto piano', '8x60s r60'],
    ['un minuto e mezzo veloce, un minuto piano, 6 volte', '6x90s r60'],
    ['mezzo minuto veloce, mezzo minuto piano, 12 volte', '12x30s r30'],
    ['8 per 400 m, 1 min di recupero', '8x400m r60'],
    ['400 m veloci, 200 m lenti, 8 volte', '8x400m r200m'],
    ['30 min di corsa lenta poi 6 allunghi', 'A1800 6x?'],
    ['45 min con 5 scatti da 30 secondi', 'T2700 5x30s'],
    ['3 x 10 min a ritmo maratona, 3 min di corsa lenta', '3x600s r180'],
    ['fartlek 40 min', 'T2400 F'],
    ['allenamento in salita', 'C'],
    ['principiante, alternare camminata e corsa', 'D'],
    ['5 x 400 - recupero di 100 mt camminando', '5x400m w100m'],
    ["20' riscaldamento + 5x1000 rec 2' + 10' defaticamento", 'A1200 5x1000m r120 Z600'],
    ['15 minuti di riscaldamento, 8 x 400 m, 1-2 minuti di recupero', 'A900 8x400m r120'],
    ['6 x 3 min in soglia con 90 secondi di corsetta', '6x180s r90'],
    ['correre 3 minuti e camminare 1 minuto, 8 volte', '8x180s w60'],
    ['10 min di camminata veloce, 8 x 400 m al 95% della VAM, 1 min e 30 di trotto leggero', 'A600 8x400m r90'],
  ],
  pt: [
    ['8 vezes 1 min rápido, 1 min devagar', '8x60s r60'],
    ['8 x 400 m, recuperação 1 min 30', '8x400m r90'],
    ['5 séries de 1000 m, descanso 2 min', '5x1000m r120'],
    ['8 x 400 m com intervalo de 1 min 30', '8x400m r90'],
    ['10 min leve, depois 6 x 1 min forte 1 min leve, depois 10 min leve', 'A600 6x60s r60 Z600'],
    ['aquecimento 10 min, 4 x 800 m a 4:30, recuperação 2 min, retorno à calma 10 min', 'A600 4x800m@270 r120 Z600'],
    ['10 min de aquecimento, 5 x 3 min forte, 2 min de trote, 5 min de arrefecimento', 'A600 5x180s r120 Z300'],
    ['correr 1 min, caminhar 2 min, 10 vezes', '10x60s w120'],
    ['1 min a correr 1 min a andar 10 vezes', '10x60s w60'],
    ['alternar 2 min de corrida e 1 min de caminhada durante 30 min', '10x120s w60'],
    ['10 x 30 segundos a subir', '10x30s^'],
    ['8 subidas de 45 segundos', '8x45s^'],
    ['6 x 1 min em subida, descer a trotar', '6x60s^'],
    ['pirâmide 1 2 3 2 1 minutos', '1x60s-120s-180s-120s-60s'],
    ['2 séries de 8 x 200 m, 45 s de descanso, 3 min entre séries', '8x200m 8x200m r45 R180'],
    ['6 repetições de 800 m com 2 minutos de pausa', '6x800m r120'],
    ['1 min rápido a cada 5 minutos durante 40 minutos', '8x60s r240'],
    ['30/30 durante 10 minutos', '10x30s r30'],
    ['8 x 400 m em 90 s, 90 s de descanso', '8x400m@225 r90'],
    ['5 x 2000 m a 4:15 por km, 2 min de recuperação', '5x2000m@255 r120'],
    ['oito vezes um minuto rápido um minuto devagar', '8x60s r60'],
    ['um minuto e meio rápido, um minuto devagar, 6 vezes', '6x90s r60'],
    ['meio minuto rápido, meio minuto devagar, 12 vezes', '12x30s r30'],
    ['8 por 400 m, 1 min de recuperação', '8x400m r60'],
    ['400 m rápido, 200 m devagar, 8 vezes', '8x400m r200m'],
    ['45 min com 5 acelerações de 30 segundos', 'T2700 5x30s'],
    ['3 x 10 min a ritmo de maratona, 3 min de trote', '3x600s r180'],
    ['fartlek 40 min', 'T2400 F'],
    ['treino intervalado', 'F'],
    ['treino de subidas', 'C'],
    ['principiante, alternar caminhada e corrida', 'D'],
    ['6 tiros de 400 m, 200 m de trote', '6x400m r200m'],
    ["10' trote + 8x400m com 1'30 de descanso + 10' trote", 'A600 8x400m r90 Z600'],
    ['3 x 2 km ao ritmo de 10 km, com 2 min de recuperação', '3x2000m r120'],
    ['5 minutos de caminhada, depois 8 x 1 min de corrida e 1 min 30 de caminhada', 'A300 8x60s w90'],
    ['trotar 1 min, andar 1 min, 10 vezes', '10x60s w60'],
    ['8 x 400 m a 100% da VMA, com 1 min de recuperação', '8x400m r60'],
  ],
  nl: [
    ['8 keer 1 min snel, 1 min rustig', '8x60s r60'],
    ['8 x 400 m, rust 1 min 30', '8x400m r90'],
    ['5 x 1000 m met 2 min pauze', '5x1000m r120'],
    ['10 min rustig, dan 6 x 1 min snel 1 min rustig, dan 10 min rustig', 'A600 6x60s r60 Z600'],
    ['inlopen 10 min, 4 x 800 m op 4:30, rust 2 min, uitlopen 10 min', 'A600 4x800m@270 r120 Z600'],
    ['10 min warming-up, 5 x 3 min hard, 2 min dribbelen, 5 min cooling-down', 'A600 5x180s r120 Z300'],
    ['1 min hardlopen, 2 min wandelen, 10 keer', '10x60s w120'],
    ['1 min lopen 1 min wandelen 10 keer', '10x60s w60'],
    // Aux Pays-Bas, « lopen » veut dire marcher dès qu'on a dit « hardlopen ».
    ['1 min hardlopen 1 min lopen 10 keer', '10x60s w60'],
    ['2 min lopen en 1 min wandelen afwisselen gedurende 30 min', '10x120s w60'],
    ['10 x 30 seconden heuvelop', '10x30s^'],
    ['8 heuvels van 45 seconden', '8x45s^'],
    ['6 x 1 min bergop, rustig naar beneden', '6x60s^'],
    ['piramide 1 2 3 2 1 minuten', '1x60s-120s-180s-120s-60s'],
    ['2 series van 8 x 200 m, 45 s rust, 3 min tussen de series', '8x200m 8x200m r45 R180'],
    ['6 herhalingen van 800 m, 2 min dribbelen', '6x800m r120'],
    ['6 intervallen van 3 min, 2 min rust ertussen', '6x180s r120'],
    ['1 min snel elke 5 minuten gedurende 40 minuten', '8x60s r240'],
    ['30/30 gedurende 10 minuten', '10x30s r30'],
    ['8 x 400 m in 90 s, 90 s rust', '8x400m@225 r90'],
    ['5 x 2000 m op 4:15 per km, 2 min rust', '5x2000m@255 r120'],
    ['acht keer een minuut snel, een minuut rustig', '8x60s r60'],
    ['anderhalve minuut snel, een minuut rustig, 6 keer', '6x90s r60'],
    ['een halve minuut snel, een halve minuut rustig, 12 keer', '12x30s r30'],
    ['400 m snel, 200 m langzaam, 8 keer', '8x400m r200m'],
    ['45 min met 5 versnellingen van 30 seconden', 'T2700 5x30s'],
    ['3 x 10 min in marathontempo, 3 min dribbelen', '3x600s r180'],
    ['fartlek 40 min', 'T2400 F'],
    ['intervaltraining', 'F'],
    ['heuveltraining', 'C'],
    ['beginner, wandelen en hardlopen afwisselen', 'D'],
    ['8 x 400 meter, 400 meter dribbelen', '8x400m r400m'],
    ['2 x 400m, rust: 100m dribbelen, seriepauze: 400m dribbelen', '2x400m r100m R400m'],
    ['5 min rustig inlopen, 6 x 2 min vlot met 1 min wandelen, 5 min rustig uitlopen', 'A300 6x120s w60 Z300'],
    ['joggen 2 min, wandelen 1 min, 8 keer', '8x120s w60'],
    ['10 x 1 min hard / 1 min rustig', '10x60s r60'],
  ],
}

// Une boucle, un temps, une rue : rien de tout ça n'est une séance.
const NOT_WORKOUTS = {
  fr: ['', '10 km plat', '15 km vallonné sur chemins', 'Côte Pavée', 'rue de la Marne', '1h30 tranquille'],
  en: ['10 km flat', '15 km hilly on trails', 'Hill Street', '1h30 easy', 'run 5 miles easy', '45 minutes'],
  de: ['10 km flach', 'Bergstraße', '1h30 locker', '15 km im Wald', '10 km laufen'],
  es: ['10 km llano', 'Cuesta de San Vicente', '1h30 suave', 'correr 10 km', 'calle Mayor'],
  it: ['10 km in piano', 'Salita del Castello', '1h30 piano', 'corsa di 10 km', 'via Roma'],
  pt: ['10 km plano', 'Ladeira da Memória', '1h30 devagar', 'correr 10 km', 'rua Augusta'],
  nl: ['10 km vlak', 'Heuvelstraat', '1u30 rustig', '10 km hardlopen', 'Kerkstraat'],
}

/**
 * Les quatre morceaux d'une même séance, chacun dit de plusieurs façons. Toutes les
 * combinaisons se lisent pareil, quel que soit ce qui les sépare : c'est en les croisant
 * qu'on a vu « 3 min. 90 s de repos » lu trois minutes quatre-vingt-dix.
 */
const PARTS = {
  fr: [
    ['10 min échauffement', 's’échauffer 10 min', '10 minutes de course lente', "10' EF"],
    ['6 x 3 min vite', "6x3'", '6 séries de 3 min', 'six fois trois minutes'],
    ['1 min 30 de repos', 'récup 90 s', '90 s de footing lent', 'avec 1 min 30 de pause'],
    ['10 min retour au calme', "10' RAC", 'footing 10 min'],
  ],
  en: [
    ['10 min warm-up', 'warm up 10 min', '10 minutes easy run', 'jog 10 min'],
    ['6 x 3 min hard', "6x3'", '6 sets of 3 min', 'six times three minutes'],
    ['1:30 rest', 'recovery 90 s', '90 seconds easy jog', 'with 90 s between'],
    ['10 min cool-down', 'CD 10 min', '10 min easy'],
  ],
  de: [
    ['10 min einlaufen', 'Aufwärmen 10 min', '10 min lockeres Laufen', '10 min Dauerlauf'],
    ['6 x 3 min schnell', "6x3'", '6 Serien von 3 min', 'sechsmal drei Minuten'],
    ['1:30 min Pause', 'Trabpause 90 s', '90 Sekunden locker traben', '90 s Pause dazwischen'],
    ['10 min auslaufen', '10 min locker auslaufen', 'locker 10 min'],
  ],
  es: [
    ['10 min calentamiento', 'calentar 10 min', '10 min de carrera continua', '10 min de trote'],
    ['6 x 3 min rápido', "6x3'", '6 series de 3 min', 'seis veces tres minutos'],
    ['1 min 30 de descanso', 'recuperando 90 s', '90 s de trote suave', '90 s entre cada una'],
    ['10 min vuelta a la calma', 'enfriamiento 10 min', '10 min suave'],
  ],
  it: [
    ['10 min riscaldamento', 'riscaldamento 10 min', '10 min corsa facile', '10 minuti di corsa lenta'],
    ['6 x 3 min veloce', "6x3'", '6 serie da 3 min', 'sei volte tre minuti'],
    ['1 min 30 di recupero', 'riposo 90 s', '90 s di corsa lenta', 'con 90 s di pausa'],
    ['10 min defaticamento', '10 minuti di defaticamento lento', 'piano 10 min'],
  ],
  pt: [
    ['10 min aquecimento', 'aquecer 10 min', '10 min de corrida leve', '10 min de trote'],
    ['6 x 3 min rápido', "6x3'", '6 séries de 3 min', 'seis vezes três minutos'],
    ['1 min 30 de descanso', 'intervalo de 90 s', '90 s de trote leve', 'com 90 s de pausa'],
    ['10 min retorno à calma', 'arrefecimento 10 min', '10 min leve'],
  ],
  nl: [
    ['10 min inlopen', 'opwarmen 10 min', '10 min rustig lopen', '10 min dribbelen'],
    ['6 x 3 min snel', "6x3'", '6 series van 3 min', 'zes keer drie minuten'],
    ['1 min 30 rust', 'pauze 90 s', '90 s rustig dribbelen', '90 s rust ertussen'],
    ['10 min uitlopen', '10 minuten rustig uitlopen', 'rustig 10 min'],
  ],
}
const cross = (lists) => lists.reduce((rows, list) => rows.flatMap((row) => list.map((x) => [...row, x])), [[]])

describe.each(Object.entries(PHRASES))('une séance écrite en %s', (lang, phrases) => {
  it.each(phrases)('%s', (phrase, want) => {
    const read = readWorkout(phrase, lang)
    expect(short(read)).toBe(want)
    // Le vocabulaire suffit : rien ne lui a échappé.
    expect(read.unknown).toEqual([])
  })
})

describe('dans toutes les langues', () => {
  afterEach(() => setLang('fr'))
  const each = LANGUAGES.map((l) => l.key)

  it('chacune a ses mots', () => expect(Object.keys(WORDS).sort()).toEqual([...each].sort()))

  it.each(Object.entries(PARTS))('%s : les mêmes morceaux, dits et séparés autrement, font la même séance', (lang, parts) => {
    const wrong = cross(parts).flatMap((row) => [', ', ' ', '. ', ' + ', ' - ', '\n'].map((sep) => row.join(sep))).filter((phrase) => {
      const got = readWorkout(phrase, lang)
      return short(got) !== 'A600 6x180s r90 Z600' || got.unknown.length
    })
    expect(wrong).toEqual([])
  })

  it('des mots mélangés ne le font ni planter, ni inventer un chiffre', () => {
    // De vrais mots, et de quoi les emmêler : un chiffre sans unité, un signe tout seul.
    const words = [...Object.values(PHRASES).flat().flatMap(([phrase]) => phrase.split(' ')), ...Array(60).fill(['4', '20', '1:30', ',', '-', '/', '(', ')', ':', '+', 'x']).flat()]
    // Un hasard qui se répète : la phrase fautive se retrouve.
    let seed = 1
    const pick = (list) => list[(seed = (seed * 48271) % 2147483647) % list.length]
    const runs = (p) => p.back || p.s > 0 || p.m > 0
    for (let i = 0; i < 1200; i += 1) {
      const phrase = Array.from({ length: 1 + (i % 14) }, () => pick(words)).join(' ')
      const got = understood(readWorkout(phrase, pick(each)), { effort: { s: 60 }, rest: { s: 60 } })
      if (!got?.workout) continue
      const { n, fast, parts = [], warm_s: warm = 60 } = got.workout
      expect(n >= 1 && n <= 40 && runs(fast) && parts.every(runs) && warm > 0 && warm <= 1200, phrase).toBe(true)
    }
  })

  it.each(Object.entries(NOT_WORKOUTS))('%s : une boucle ou un lieu n’est pas une séance', (lang, phrases) => {
    for (const phrase of phrases) expect(readWorkout(phrase, lang), phrase).toBeNull()
  })

  it('l’écriture des carnets se lit partout, sans un mot', () => {
    for (const lang of each) {
      for (const [phrase, want] of [["8x400m r1'30", '8x400m r90'], ["3x(5x300) r1' R4'", '5x300m 5x300m 5x300m r60 R240'], ['10x30/30', '10x30s r30'], ["4x4' @3'20/km", '4x240s@200'], ['5 × 1 km', '5x1000m'], ['6x800 15 km/h', '6x800m@240']]) {
        expect(short(readWorkout(phrase, lang)), `${lang} : ${phrase}`).toBe(want)
      }
    }
  })

  // « 1 min 30 en côte » se lisait « 1 min, puis trente côtes ».
  it.each([
    ['fr', ['en côte', 'en montant', 'de côte', 'en montée', 'dans une côte']],
    ['en', ['uphill', 'up a hill', 'climbing', 'hill']],
    ['de', ['bergauf', 'bergan', 'am Berg', 'den Berg hinauf', 'an einem Berg']],
    ['es', ['en cuesta', 'cuesta arriba', 'subiendo', 'de subida', 'en una cuesta']],
    ['it', ['in salita', 'di salita', 'in una salita']],
    ['pt', ['em subida', 'a subir', 'subindo', 'numa subida']],
    ['nl', ['bergop', 'heuvelop', 'omhoog', 'heuvel', 'op een heuvel']],
  ])('%s : « 1 min 30 en côte » dure une minute trente', (lang, ways) => {
    for (const way of ways) {
      for (const time of ['1 min 30', "1'30", '1:30']) {
        const got = readWorkout(`5 x ${time} ${way}`, lang)
        expect([short(got), got.unknown], `${time} ${way}`).toEqual(['5x90s^', []])
      }
    }
  })

  // Une séance gardée, puis l'app passée dans une autre langue : elle se rouvre.
  it('une phrase d’une autre langue que celle de l’app se comprend quand même', () => {
    expect(short(readWorkout('8 fois 1 min vite, 1 min doucement', 'de'))).toBe('8x60s r60')
    expect(short(readWorkout('8 mal 1 Minute schnell, 1 Minute locker', 'fr'))).toBe('8x60s r60')
    expect(readWorkout('10 km plat', 'nl')).toBeNull()
    // Une faute de frappe reste une faute dans sa langue.
    expect(readWorkout('8 fois 1 min vitte, 1 min doucement', 'fr').unknown).toEqual(['vitte'])
  })

  // Ce que l'app écrit elle-même, elle doit savoir le relire : les exemples, et les
  // séances réglées avec les compteurs d'avant, qui se rouvrent en phrase.
  it('relit les phrases qu’elle propose, au chiffre près', () => {
    const times = [15, 20, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 600, 1200].map((s) => ({ s }))
    const metres = [100, 200, 400, 1000, 1200, 4000].map((m) => ({ m }))
    for (const lang of each) {
      setLang(lang)
      for (const { text } of examples()) {
        const got = understood(readWorkout(text))
        expect(got, text).toMatchObject({ ask: null, unknown: [] })
      }
      for (const kind of ['walk', 'fast', 'hill']) {
        for (const fast of [...times, ...(kind === 'hill' ? [] : metres)]) {
          for (const slow of kind === 'hill' ? [null] : [{ s: 45 }, { s: 90 }, { s: 120 }]) {
            for (const n of [2, 10, 30]) {
              const w = { kind, n, fast, ...(slow && { slow }) }
              const text = phraseOf(w)
              const got = understood(readWorkout(text))
              // Trente fois vingt minutes ne tiennent dans aucune sortie : dit, pas caché.
              if (got?.problem) expect(n * (fast.s ?? fast.m * 0.32), text).toBeGreaterThanOrEqual(7200)
              else expect(got?.workout, text).toEqual(w)
            }
          }
        }
      }
    }
  })

  it('reconnaît une boucle demandée au mauvais endroit', () => {
    for (const lang of each) for (const phrase of ['10 km', '1 h 30', '45 min']) expect(asksLoop(phrase, lang)).toBe(true)
    expect(asksLoop('10 km flat', 'en')).toBe(true)
    expect(asksLoop('bonjour', 'fr')).toBe(false)
  })
})
