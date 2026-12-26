/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * La langue de l'app : le français sert de clé, l'anglais est un dictionnaire, et
 * une clé qui manque retombe sur le français. Ce fichier protège aussi le
 * dictionnaire lui-même — une variable `{nom}` inventée ou oubliée en anglais
 * s'afficherait telle quelle à l'écran.
 */

const { DICTIONARIES, dec, lang, languageChoice, locale, onLang, setLang, startLang, systemLang, t, tn, tx } = await import('./i18n')
const { load, wipe } = await import('./storage')
const { stepText, routeName, engineText } = await import('./stepText')
const { distanceWords } = await import('./guidance')
const { MAP_STYLES } = await import('./mapStyles')
const { GAINS } = await import('./Paywall.jsx')

const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1])

const navigatorIs = (...languages) => {
  Object.defineProperty(globalThis.navigator, 'languages', { value: languages, configurable: true })
  Object.defineProperty(globalThis.navigator, 'language', { value: languages[0], configurable: true })
}

describe('la langue', () => {
  beforeEach(() => {
    wipe()
    navigatorIs('fr-FR')
    startLang()
  })
  afterEach(() => {
    wipe()
    navigatorIs('fr-FR')
    startLang()
  })

  it('suit la langue d’iOS tant qu’aucun choix n’est gardé', () => {
    navigatorIs('fr-CA')
    startLang()
    expect(lang()).toBe('fr')
    navigatorIs('en-US')
    startLang()
    expect(lang()).toBe('en')
    navigatorIs('de-DE')
    expect(systemLang()).toBe('de')
    navigatorIs('pt-BR')
    expect(systemLang()).toBe('pt')
    navigatorIs('ja-JP')
    expect(systemLang()).toBe('en')
  })

  it('garde le choix avec les autres préférences, et il l’emporte sur iOS', () => {
    navigatorIs('en-US')
    startLang()
    setLang('fr')
    expect(load().language).toBe('fr')
    startLang()
    expect(lang()).toBe('fr')
  })

  it('« Auto » rend la main à l’iPhone, et le suit s’il change', () => {
    navigatorIs('en-US')
    setLang('fr')
    expect(languageChoice()).toBe('fr')
    setLang('auto')
    expect(languageChoice()).toBe('auto')
    expect(lang()).toBe('en')
    navigatorIs('fr-FR')
    window.dispatchEvent(new Event('languagechange'))
    expect(lang()).toBe('fr')
    // Une langue imposée ne bouge pas, elle.
    setLang('en')
    window.dispatchEvent(new Event('languagechange'))
    expect(lang()).toBe('en')
  })

  it('prévient les abonnés, et ignore une langue inconnue', () => {
    const seen = vi.fn()
    const off = onLang(seen)
    setLang('en')
    setLang('klingon')
    expect(seen).toHaveBeenCalledTimes(1)
    expect(seen).toHaveBeenCalledWith('en')
    expect(lang()).toBe('en')
    off()
    setLang('fr')
    expect(seen).toHaveBeenCalledTimes(1)
  })

  it('traduit, remplace les variables et retombe sur le français quand la clé manque', () => {
    expect(t('Mes parcours')).toBe('Mes parcours')
    setLang('en')
    expect(t('Mes parcours')).toBe('My routes')
    expect(t('{km} {unit} par semaine', { km: 30, unit: 'km' })).toBe('30 km a week')
    expect(t('Une phrase que personne n’a traduite')).toBe('Une phrase que personne n’a traduite')
    // Une variable absente reste visible, avec ses accolades : on la verra, on la corrigera.
    expect(t('{length} évitement{v2}', {})).toContain('{length}')
    // « faux » et « rien » ne s'écrivent pas « false » à l'écran.
    expect(t('Sorties{v1}', { v1: false })).toBe('Runs')
    expect(tx(42)).toBe(42)
  })

  it('accorde le pluriel : 0 est singulier en français, pluriel en anglais', () => {
    expect(tn('{n} chat', '{n} chats', 0)).toBe('0 chat')
    expect(tn('{n} chat', '{n} chats', 2)).toBe('2 chats')
    setLang('en')
    expect(tn('{n} chat', '{n} chats', 0)).toBe('0 chats')
    expect(tn('{n} chat', '{n} chats', 1)).toBe('1 chat')
  })

  it('met les dates, les nombres et le séparateur décimal dans la langue', () => {
    expect(locale()).toBe('fr-FR')
    expect(dec()).toBe(',')
    setLang('en')
    expect(locale()).toBe('en-GB')
    expect(dec()).toBe('.')
    expect(document.documentElement.lang).toBe('en')
  })
})

describe('le dictionnaire anglais', () => {
  const entries = Object.entries(DICTIONARIES.en)

  it('n’est pas vide, et ne laisse aucune traduction vide', () => {
    expect(entries.length).toBeGreaterThan(500)
    for (const [key, value] of entries) expect(value, key).not.toBe('')
  })

  it('ne parle que des variables de sa clé française', () => {
    for (const [key, value] of entries) {
      const allowed = new Set(placeholders(key))
      for (const name of placeholders(value)) expect(allowed.has(name), `${name} dans « ${key.slice(0, 50)} »`).toBe(true)
    }
  })
})

describe('les fichiers de traduction', () => {
  // Lus comme du texte : une clé écrite deux fois disparaît au chargement, la
  // seconde efface la première sans rien dire, et l'on corrige celle qui ne sert pas.
  const files = Object.entries(import.meta.glob('./locales/*.js', { query: '?raw', import: 'default', eager: true }))

  it.each(files)('%s n’écrit aucune clé deux fois', (path, source) => {
    const keys = [...source.matchAll(/^ {2}("(?:[^"\\]|\\.)*"):/gm)].map((m) => JSON.parse(m[1]))
    // Le relevé voit bien toutes les clés du fichier.
    expect(new Set(keys)).toEqual(new Set(Object.keys(DICTIONARIES[path.slice(10, 12)])))
    expect(keys.filter((key, i) => keys.indexOf(key) !== i)).toEqual([])
  })
})

describe('les phrases du moteur', () => {
  // Elles servent de clés, entières (`t(meta.message)`) : en changer une sans
  // toucher aux dictionnaires l'affichait en français dans les six langues.
  const [source] = Object.values(import.meta.glob('./engine/service.js', { query: '?raw', import: 'default', eager: true }))
  const phrases = [...source.matchAll(/(["'])((?:(?!\1)[^\\\n]|\\.){25,})\1/g)]
    .map((m) => m[2].replace(/\\'/g, "'"))
    // « Paramètre … invalide. » ne sort que d'un appel mal écrit ; « Choisis « … »
    // finit une phrase qui porte une distance, et qu'aucune clé ne peut dire.
    .filter((s) => /^[A-ZÀ-Ý].*\.$/.test(s) && !/^(Paramètre|Choisis «)/.test(s))

  it.each(Object.keys(DICTIONARIES).filter((l) => l !== 'fr'))('ont toutes leur traduction : %s', (langue) => {
    expect(phrases.length).toBeGreaterThan(15)
    expect(phrases.filter((s) => !DICTIONARIES[langue][s])).toEqual([])
  })
})

describe('les phrases des écrans', () => {
  // Corrigée dans un écran sans toucher aux dictionnaires, une phrase restait en
  // français dans les six autres langues, sans rien dire. `phrase.js` n'y est pas :
  // il ne lit que le français, et ses mots ne s'affichent jamais ailleurs.
  const screens = Object.entries(import.meta.glob(['./*.{js,jsx}', '!./*.test.*', '!./phrase.js'], { query: '?raw', import: 'default', eager: true }))
  const phrases = screens.flatMap(([path, source]) =>
    [...source.matchAll(/\bt[nx]?\(\s*(['"])((?:\\.|(?!\1)[^\\\n])*)\1/g)].map((m) => [path, m[2].replace(/\\(['"])/g, '$1')]))

  // En anglais seulement : l'essai des cinq autres exige d'elles les mêmes clés.
  it('ont toutes leur traduction', () => {
    expect(phrases.length).toBeGreaterThan(1000)
    expect(phrases.filter(([, phrase]) => !(phrase in DICTIONARIES.en))).toEqual([])
  })

  it('celles rangées dans un tableau aussi : la recherche ci-dessus ne les voit pas', () => {
    const listed = [...MAP_STYLES.flatMap(({ label, description }) => [label, description]), ...GAINS.flatMap(([, name, detail]) => [name, detail])]
    expect(listed.filter((phrase) => !(phrase in DICTIONARIES.en))).toEqual([])
  })
})

describe('les genres de lieux', () => {
  // La recherche les rend en français (`place.kind`), et le champ les traduit :
  // « Gare » et « Boulangerie » restaient en français dans les six autres langues.
  const [source] = Object.values(import.meta.glob('./engine/geocode.js', { query: '?raw', import: 'default', eager: true }))
  const kinds = [...source.matchAll(/const \w*KINDS = \{([^}]*)\}/g)].flatMap((m) => [...m[1].matchAll(/: '([^']+)'/g)].map((k) => k[1]))

  it.each(Object.keys(DICTIONARIES).filter((l) => l !== 'fr'))('ont tous leur traduction : %s', (langue) => {
    expect(kinds.length).toBeGreaterThan(80)
    expect([...new Set([...kinds, 'Point'])].filter((kind) => !DICTIONARIES[langue][kind])).toEqual([])
  })
})

describe('ce que l’iPhone dit lui-même', () => {
  // La demande de position et le nom d'un GPX reçu s'affichent hors de l'app, sans ses
  // dictionnaires : ils restaient en français dans les six autres langues. Sans les
  // phrases des photos et de l'appareil photo, iOS peut fermer l'app sur « Enregistrer
  // l'image » et sur « Prendre une photo », que le choix de la photo de profil propose.
  const files = import.meta.glob('../ios-overlay/live-activity/App/*.lproj/InfoPlist.strings', { query: '?raw', import: 'default', eager: true })
  const phrases = (code) => {
    const source = files[`../ios-overlay/live-activity/App/${code}.lproj/InfoPlist.strings`] ?? ''
    return Object.fromEntries([...source.matchAll(/^"(.+)" = "(.+)";$/gm)].map((m) => m.slice(1)))
  }

  it.each(Object.keys(DICTIONARIES))('s’écrit dans chaque langue de l’app : %s', (code) => {
    const said = phrases(code)
    expect(Object.keys(said).sort()).toEqual(['NSCameraUsageDescription', 'NSLocationAlwaysAndWhenInUseUsageDescription', 'NSLocationWhenInUseUsageDescription', 'NSMotionUsageDescription', 'NSPhotoLibraryAddUsageDescription', 'Parcours GPX'])
    if (code === 'fr') return
    const french = phrases('fr')
    expect(Object.keys(said).filter((key) => said[key] === french[key])).toEqual([])
  })
})

describe('les consignes du moteur, dites en anglais', () => {
  beforeEach(() => setLang('en'))
  afterEach(() => {
    wipe()
    setLang('fr')
  })

  it('traduit la grammaire fermée des virages, rues comprises', () => {
    expect(stepText('Tourne à gauche dans la rue Pasteur')).toBe('Turn left on rue Pasteur')
    expect(stepText("Serre à droite sur l'avenue Foch")).toBe("Bear right on avenue Foch")
    expect(stepText('Tourne franchement à droite sur Ladhof')).toBe('Turn sharp right on Ladhof')
    expect(stepText('Tourne à droite puis tout de suite à gauche dans la rue X')).toBe('Turn right then right away left on rue X')
    expect(stepText('Départ — pars vers le nord-est sur Ladhof.')).toBe('Start — head northeast on Ladhof.')
    expect(stepText('Au rond-point, prends la deuxième sortie sur Foch')).toBe('At the roundabout, take the second exit on Foch')
    expect(stepText('Fin du premier tour. Dernier tour. Repars vers le sud.')).toBe('End of the first lap. Last lap. Head south.')
  })

  it('laisse le français tel quel en français', () => {
    setLang('fr')
    expect(stepText('Tourne à gauche dans la rue Pasteur')).toBe('Tourne à gauche dans la rue Pasteur')
  })

  it('traduit le nom d’une proposition et les notes de sécurité, pas les noms de rues', () => {
    expect(routeName('Boucle sud-ouest · Boulevard Arago')).toBe('Southwest loop · Boulevard Arago')
    expect(engineText('Aucune portion au contact direct du trafic.')).toBe('No stretch in direct contact with traffic.')
    expect(engineText('120 m au contact du trafic, dont 40 m d\'un seul tenant.')).toBe('120 m in contact with traffic, of which 40 m in one stretch.')
    expect(engineText("3807 m au bord de routes passantes, trottoir non confirmé, dont 1585 m d'affilée.")).toBe(
      '3807 m along busy roads, sidewalk not confirmed, of which 1585 m in a row.',
    )
  })

  it('dit les distances en anglais', () => {
    expect(distanceWords(60)).toBe('60 meters')
    expect(distanceWords(1500)).toBe('1.5 kilometers')
    expect(distanceWords(1000)).toBe('1 kilometer')
  })
})

describe('les cinq autres langues', () => {
  const OTHERS = ['de', 'es', 'it', 'pt', 'nl']
  const keys = Object.keys(DICTIONARIES.en)

  afterEach(() => {
    wipe()
    setLang('fr')
  })

  it.each(OTHERS)('%s : toutes les clés de l’anglais, les mêmes variables, aucune valeur vide', (code) => {
    const dict = DICTIONARIES[code]
    expect(Object.keys(dict).sort()).toEqual([...keys].sort())
    for (const key of keys) {
      expect(dict[key], key).not.toBe('')
      expect(placeholders(dict[key]).sort(), `variables de « ${key.slice(0, 50)} »`).toEqual(placeholders(key).sort())
    }
  })

  // L'onglet de la sortie sans itinéraire partageait sa clé avec un réglage de
  // pente : il se lisait « Any » en anglais et « Beliebig » en allemand.
  it('l’onglet « Libre » dit une sortie libre, pas « peu importe »', () => {
    expect(['en', 'de', 'es', 'it', 'pt', 'nl'].map((code) => DICTIONARIES[code].Libre)).toEqual(['Free run', 'Frei', 'Libre', 'Libera', 'Livre', 'Vrij'])
  })

  it.each([['de', 'de-DE', ','], ['es', 'es-ES', ','], ['it', 'it-IT', ','], ['pt', 'pt-PT', ','], ['nl', 'nl-NL', ',']])('%s : locale et séparateur décimal', (code, loc, sep) => {
    setLang(code)
    expect(locale()).toBe(loc)
    expect(dec()).toBe(sep)
  })

  it.each([
    ['de', 'Biege links ab auf rue Pasteur', 'Die erste Runde ist geschafft.', '3 Kilometer'],
    ['es', 'Gira a la izquierda por rue Pasteur', 'Fin de la primera vuelta.', '3 kilómetros'],
    ['it', 'Gira a sinistra su rue Pasteur', 'Fine della prima tornata.', '3 chilometri'],
    ['pt', 'Vira à esquerda em rue Pasteur', 'Fim da primeira volta.', '3 quilómetros'],
    ['nl', 'Sla links af op rue Pasteur', 'Einde van de eerste ronde.', '3 kilometer'],
  ])('%s : la voix dit les virages, les tours et les kilomètres', (code, turn, lap, km) => {
    setLang(code)
    expect(stepText('Tourne à gauche dans la rue Pasteur')).toBe(turn)
    expect(stepText('Fin du premier tour.')).toBe(lap)
    expect(distanceWords(3000)).toContain(km.split(' ')[1])
  })
})
