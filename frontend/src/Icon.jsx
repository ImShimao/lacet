/**
 * Jeu d'icônes de l'application.
 *
 * Des tracés SVG plutôt que des emojis : un emoji change de dessin selon le
 * système, ne s'aligne pas sur la grille typographique et ne prend pas la
 * couleur du texte. Ici tout hérite de `currentColor`, s'aligne au pixel et
 * reste identique partout.
 *
 * Dessin uniforme : grille 24, trait de 1,75, extrémités et jonctions rondes.
 */

const PATHS = {
  // --- activités ---------------------------------------------------------
  // Dessin repris de Tabler Icons (licence MIT) : l'ancien coureur, tracé à la
  // main, se lisait mal — bras rejeté en arrière, tête minuscule — alors qu'il
  // est l'icône la plus vue de l'app (pastille, onglet, filtres).
  run: (
    <>
      <circle cx="13" cy="4" r="1.3" />
      <path d="M4 17l5 1 .75-1.5" />
      <path d="M15 21v-4l-4-3 1-6" />
      <path d="M7 12V9l5-1 3 3 3 1" />
    </>
  ),
  bike: (
    <>
      <circle cx="5.5" cy="17.5" r="3.5" />
      <circle cx="18.5" cy="17.5" r="3.5" />
      <circle cx="15" cy="5" r="1.3" />
      <path d="M12 17.5V14l-3-3 4-3 2 3h2" />
    </>
  ),

  // --- terrains ----------------------------------------------------------
  road: (
    <>
      <path d="M4.5 21 8 3" />
      <path d="M19.5 21 16 3" />
      <path d="M12 5.5v2.5M12 11v2.5M12 16.5V19" />
    </>
  ),
  forest: (
    <>
      <path d="M12 2.5 7.6 10h2.6L6.2 16.2h11.6L13.8 10h2.6z" />
      <path d="M12 16.2V21.5" />
    </>
  ),
  mountain: <path d="m8 3.5 4 8 3.2-3.6L21.5 20.5h-19z" />,

  // --- carte -------------------------------------------------------------
  locate: (
    <>
      <circle cx="12" cy="12" r="7" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
    </>
  ),
  navigation: <path d="m3.5 11 17.5-8-8 17.5-1.9-7.6z" />,

  // --- explications ------------------------------------------------------
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5" />
      <circle cx="12" cy="7.8" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  // Trois profils de relief, lisibles d'un coup d'œil : plat, ondulé, en dents.
  flat: (
    <>
      <path d="M3 14.5h18" />
      <path d="M3 18.5h18" opacity="0.4" />
    </>
  ),
  rolling: (
    <>
      <path d="M3 15c2.5 0 3.5-4 6-4s3.5 4 6 4 3.5-3 6-3" />
      <path d="M3 18.5h18" opacity="0.4" />
    </>
  ),
  hilly: (
    <>
      <path d="m3 16 5-9 3.5 5 3-4 6.5 8" />
      <path d="M3 18.5h18" opacity="0.4" />
    </>
  ),
  shield: <path d="M12 3 4.5 6v5.5c0 4.5 3.2 8.2 7.5 9.5 4.3-1.3 7.5-5 7.5-9.5V6z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" />
    </>
  ),
  moon: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  // --- réglages d'apparence ---------------------------------------------
  // Une palette pour l'accent : le soleil disait « luminosité », pas « couleur ».
  palette: (
    <>
      <path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.7-1.7h2.1a3.9 3.9 0 0 0 3.9-3.9c0-4.1-3.8-7.3-8.5-7.3z" />
      <circle cx="7.5" cy="11.5" r="1" />
      <circle cx="10.5" cy="7.5" r="1" />
      <circle cx="15" cy="8" r="1" />
    </>
  ),
  // « Aa » : un grand A et un petit, la taille du texte sans un mot.
  textSize: <path d="M3 18.5 8.5 5.5l5.5 13M5 14h7M14.5 18.5l3.25-7.5 3.25 7.5M15.6 16h4.3" />,
  // Une règle graduée : les unités de mesure.
  ruler: <path d="M3.5 15.5 15.5 3.5l5 5-12 12zM7.5 11.5l2 2M10.5 8.5l1.5 1.5M13.5 5.5l2 2M9 10l1 1M12 7l1 1" />,
  rain: <path d="M7 15.5a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.6 1.3A3.4 3.4 0 0 1 17 15.5zM8.5 18.5l-1 2M12.5 18.5l-1 2M16.5 18.5l-1 2" />,
  pin: (
    <>
      <path d="M20 10.2c0 5.8-8 11.8-8 11.8s-8-6-8-11.8a8 8 0 0 1 16 0z" />
      <circle cx="12" cy="10" r="2.8" />
    </>
  ),
  layers: (
    <>
      <path d="m12 2.5 9.5 5-9.5 5-9.5-5z" />
      <path d="m2.5 12.5 9.5 5 9.5-5" />
      <path d="m2.5 17 9.5 5 9.5-5" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20.5 20.5-4.2-4.2" />
    </>
  ),

  // --- actions -----------------------------------------------------------
  // L'apparence : un disque à moitié plein, le clair et le sombre.
  appearance: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none" />
    </>
  ),
  language: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5S9.4 5.9 12 3.5z" />
    </>
  ),
  sliders: (
    <>
      <path d="M3.5 7.5h9M18.5 7.5h2M3.5 16.5h3M12.5 16.5h8" />
      <circle cx="15.5" cy="7.5" r="2.6" />
      <circle cx="9.5" cy="16.5" r="2.6" />
    </>
  ),
  heart: (
    <path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5C2 10.8 3.5 12.5 5 14l7 7z" />
  ),
  // Une icône, un sens. `download` servait à cinq choses — exporter un GPX,
  // l'importer, garder une carte, préparer les rues — et `refresh` à trois :
  // on ne savait plus ce qu'un bouton ferait avant de l'avoir touché.
  //
  // Garder sur le téléphone, pour s'en servir hors ligne.
  download: (
    <>
      <path d="M12 3v12" />
      <path d="m7 10.5 5 5 5-5" />
      <path d="M4 20.5h16" />
    </>
  ),
  // Partager : le carré d'où sort une flèche, celui d'iOS.
  share: (
    <>
      <path d="M12 14.5V3.5" />
      <path d="m8 7 4-4 4 4" />
      <path d="M8.5 10.5H6.5a1.5 1.5 0 0 0-1.5 1.5v7.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V12a1.5 1.5 0 0 0-1.5-1.5h-2" />
    </>
  ),
  // Copier : deux feuilles décalées.
  copy: (
    <>
      <rect x="8.5" y="8.5" width="12" height="12" rx="2" />
      <path d="M15.5 8.5V5.5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3" />
    </>
  ),
  // Un fichier qui sort de l'app (GPX, sauvegarde) ou qui y entre.
  fileExport: (
    <>
      <path d="M13.5 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z" />
      <path d="M13.5 3v5.5H19" />
      <path d="M12 18v-6.5M9.5 14l2.5-2.5 2.5 2.5" />
    </>
  ),
  fileImport: (
    <>
      <path d="M13.5 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z" />
      <path d="M13.5 3v5.5H19" />
      <path d="M12 11.5V18M9.5 15.5 12 18l2.5-2.5" />
    </>
  ),
  // La boîte des sauvegardes.
  archive: (
    <>
      <rect x="3" y="4" width="18" height="5" rx="1.5" />
      <path d="M5 9v9.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9" />
      <path d="M10 13h4" />
    </>
  ),
  // D'autres boucles : les deux flèches qui se croisent, comme un tirage.
  shuffle: (
    <>
      <path d="M3.5 7h3.2c1.6 0 3.1.8 4 2.1l2.6 3.8c.9 1.3 2.4 2.1 4 2.1h3.2" />
      <path d="M3.5 17h3.2c1.6 0 3.1-.8 4-2.1M13.3 9.1c.9-1.3 2.4-2.1 4-2.1h3.2" />
      <path d="m18 4.5 2.5 2.5-2.5 2.5M18 14.5l2.5 2.5-2.5 2.5" />
    </>
  ),
  // Des tours : la boucle fermée qu'on reprend.
  repeat: (
    <>
      <path d="M4 11.5V10a3 3 0 0 1 3-3h13" />
      <path d="m16.5 3.5 3.5 3.5-3.5 3.5" />
      <path d="M20 12.5V14a3 3 0 0 1-3 3H4" />
      <path d="m7.5 20.5-3.5-3.5 3.5-3.5" />
    </>
  ),
  // Déjà fait : l'horloge qu'on remonte.
  history: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
      <path d="M3.5 3.5V8H8" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  // En cours : un arc qui tourne (`.ready--busy`), sans promettre de résultat.
  spinner: <path d="M20.5 12A8.5 8.5 0 1 1 12 3.5" />,
  // Un point d'eau : une goutte.
  water: <path d="M12 3.5c3.2 4 5.5 7.1 5.5 10a5.5 5.5 0 0 1-11 0c0-2.9 2.3-6 5.5-10Z" />,
  refresh: (
    <>
      <path d="M20.5 12a8.5 8.5 0 1 1-2.9-6.4" />
      <path d="M20.5 4v5.5H15" />
    </>
  ),
  play: <path d="M6.5 4.2 19 12 6.5 19.8z" />,
  pause: <path d="M8.5 5v14M15.5 5v14" />,
  home: (
    <>
      <path d="m4 11.5 8-7 8 7" />
      <path d="M6 10v9.5h12V10" />
      <path d="M10 19.5V14h4v5.5" />
    </>
  ),
  phone: <path d="M6.5 3.5h3l1.5 4.5-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2 4.5 1.5v3a2.5 2.5 0 0 1-2.7 2.5A16 16 0 0 1 4 6.2a2.5 2.5 0 0 1 2.5-2.7z" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" />,
  close: <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />,
  check: <path d="m5 12.6 4.7 4.6L19 6.8" />,
  plus: <path d="M12 5.5v13M5.5 12h13" />,
  minus: <path d="M5.5 12h13" />,
  chevronDown: <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />,
  chevronUp: <path d="m6.5 14.5 5.5-5.5 5.5 5.5" />,
  // Le choix qui s'ouvre en menu, comme les boutons à menu d'iOS.
  updown: <path d="m8 9.5 4-4 4 4M8 14.5l4 4 4-4" />,
  chevronLeft: <path d="m14.5 6.5-5.5 5.5 5.5 5.5" />,
  chevronRight: <path d="m9.5 6.5 5.5 5.5-5.5 5.5" />,

  // --- navigation --------------------------------------------------------
  routes: (
    <>
      <circle cx="6" cy="19" r="2.8" />
      <circle cx="18" cy="5" r="2.8" />
      <path d="M8.8 19h8.4a3.4 3.4 0 0 0 0-6.8H6.8a3.4 3.4 0 0 1 0-6.8h8.4" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 21a7.5 7.5 0 0 1 15 0" />
    </>
  ),
  // Un escalier vu de profil : trois marches qui montent vers la droite. Le
  // même dessin sert au filtre qui les évite et à l'explication.
  stairs: (
    <>
      <path d="M3 20h5v-4h5v-4h5V8h3" />
      <path d="M8 20v-4M13 16v-4M18 12V8" />
    </>
  ),
  // Un feu tricolore de face : le boîtier et ses trois lampes, sur son mât.
  lights: (
    <>
      <rect x="8.5" y="2.5" width="7" height="13" rx="2" />
      <circle cx="12" cy="6" r="1.3" />
      <circle cx="12" cy="9" r="1.3" />
      <circle cx="12" cy="12" r="1.3" />
      <path d="M12 15.5v5.5M8 21h8" />
    </>
  ),
  // Le cône de chantier. Ses deux bandes et son socle large sont ce qui le
  // distingue du triangle de danger, à côté duquel il est affiché : sans elles,
  // les deux se ressemblaient trop pour qu'on les distingue en courant.
  cone: (
    <>
      <path d="M12 3.5 17 18.5H7z" />
      <path d="M9.9 12h4.2" />
      <path d="M8.8 15.2h6.4" />
      <path d="M3.5 21h17" />
    </>
  ),
  // La zone à éviter : un cercle hachuré, comme elle s'affiche sur la carte.
  zone: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M6 18 18 6M9.5 19.5l10-10M4.5 14.5l10-10" />
    </>
  ),
  // Un cadenas : un terrain privé.
  star: <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z" />,
  file: (
    <>
      <path d="M14 3.5H7.5a1.5 1.5 0 0 0-1.5 1.5v14a1.5 1.5 0 0 0 1.5 1.5h9a1.5 1.5 0 0 0 1.5-1.5V7.5z" />
      <path d="M14 3.5v4h4M9.5 12.5h5M9.5 16h5" />
    </>
  ),
  list: (
    <>
      <rect x="5" y="3.5" width="14" height="17" rx="2" />
      <path d="M8.5 8h7M8.5 12h7M8.5 16h4" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" />
      <path d="M12 14.5v2.5" />
    </>
  ),
  watch: (
    <>
      <rect x="6.5" y="7" width="11" height="10" rx="3" />
      <path d="M9 7l.6-3.5h4.8L15 7M9 17l.6 3.5h4.8L15 17M12 10v2.2l1.4 1" />
    </>
  ),
  // Un sens interdit : un passage impraticable.
  ban: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M7.5 12h9" />
    </>
  ),
  // Trois points : une autre raison.
  more: (
    <>
      <circle cx="6" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="18" cy="12" r="1.3" fill="currentColor" stroke="none" />
    </>
  ),
  warning: (
    <>
      <path d="M12 3.5 22 20.5H2z" />
      <path d="M12 10v4.5" />
      <circle cx="12" cy="17.6" r="1" fill="currentColor" stroke="none" />
    </>
  ),

  // --- guidage -----------------------------------------------------------
  // Les flèches de manœuvre partent du bas de la grille : c'est la position du
  // coureur. Le trait monte, puis tourne — on lit le geste, pas un symbole.
  turnLeft: (
    <>
      <path d="M18 21v-8a4 4 0 0 0-4-4H7" />
      <path d="m10.5 5.5-4 3.5 4 3.5" />
    </>
  ),
  turnRight: (
    <>
      <path d="M6 21v-8a4 4 0 0 1 4-4h7" />
      <path d="m13.5 5.5 4 3.5-4 3.5" />
    </>
  ),
  straight: (
    <>
      <path d="M12 21V5" />
      <path d="m7.5 9.5 4.5-4.5 4.5 4.5" />
    </>
  ),
  flag: (
    <>
      <path d="M6 21V3.5" />
      <path d="M6 4.5h12l-2.6 4 2.6 4H6" />
    </>
  ),
  volume: (
    <>
      <path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4z" />
      <path d="M16 9a4.2 4.2 0 0 1 0 6" />
      <path d="M18.8 6.2a8 8 0 0 1 0 11.6" />
    </>
  ),
  volumeOff: (
    <>
      <path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4z" />
      <path d="m16 9.5 5 5M21 9.5l-5 5" />
    </>
  ),
  sos: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5v5" />
      <circle cx="12" cy="16" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  // Les quatre chiffres d'une sortie, sur leurs tuiles : le temps, l'allure,
  // la montée, l'énergie. Une icône par chiffre fait trouver le bon sans lire.
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  gauge: (
    <>
      <path d="M4.2 17.5a8.5 8.5 0 1 1 15.6 0" />
      <path d="m12 13.5 3.8-4.3" />
      <circle cx="12" cy="13.5" r="1.3" fill="currentColor" stroke="none" />
    </>
  ),
  trendUp: (
    <>
      <path d="m3.5 17 6-6 4 4 7-7.5" />
      <path d="M15 7.5h5.5V13" />
    </>
  ),
  trendDown: (
    <>
      <path d="m3.5 7 6 6 4-4 7 7.5" />
      <path d="M15 16.5h5.5V11" />
    </>
  ),
  flame: (
    <path d="M12 21.5c3.6 0 6.5-2.6 6.5-6.3 0-3.7-2.8-6.2-4.4-9.7-1 2.6-2.4 3.7-3.6 4.2.3-2.2-.2-4.4-1.7-6.2C8.6 6.6 5.5 9.6 5.5 15.2c0 3.7 2.9 6.3 6.5 6.3z" />
  ),
  chart: (
    <>
      <path d="M4 20h16" />
      <path d="M7 20v-6M12 20V6M17 20v-9" />
    </>
  ),
  // Demi-tour : on remonte, on tourne, on redescend de l'autre côté.
  uturn: (
    <>
      <path d="M17 20V10a5 5 0 0 0-10 0v8" />
      <path d="m4 15 3 3 3-3" />
    </>
  ),
  // Le point de départ : un repère et une croix pour « poser ici ».
  pinPlus: (
    <>
      <path d="M19 10.2c0 5.4-7 11.3-7 11.3s-7-5.9-7-11.3a7 7 0 0 1 14 0z" />
      <path d="M12 7.2v6M9 10.2h6" />
    </>
  ),
  // Tout le parcours d'un coup d'œil : quatre coins qui s'écartent.
  expand: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  compass: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m15.5 8.5-2 5-5 2 2-5z" />
    </>
  ),

  // --- chercher un lieu, taper un nombre -----------------------------------
  view: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/>
      <circle cx="12" cy="12" r="2.8"/>
    </>
  ),
  parking: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="4"/>
      <path d="M10 16.5v-9h2.8a2.7 2.7 0 0 1 0 5.4H10"/>
    </>
  ),
  train: (
    <>
      <rect x="5.5" y="3.5" width="13" height="13.5" rx="3.5"/>
      <path d="M5.5 11h13M9 14h.010M15 14h.010M8.5 17 6.5 20.5M15.5 17l2 3.5"/>
    </>
  ),
  trash: <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10.3 10.5v5.5M13.7 10.5v5.5" />,
  pencil: <path d="m5 19 .9-3.8L16.4 4.7a1.8 1.8 0 0 1 2.6 0l.3.3a1.8 1.8 0 0 1 0 2.6L8.8 18.1z" />,
  camera: (
    <>
      <path d="M4.5 8h3l1.6-2.5h5.8L16.5 8h3A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-8A1.5 1.5 0 0 1 4.5 8z" />
      <circle cx="12" cy="13" r="3.4" />
    </>
  ),
  message: <path d="M6 4.5h12A2.5 2.5 0 0 1 20.5 7v7a2.5 2.5 0 0 1-2.5 2.5h-6L7.5 20.5v-4H6A2.5 2.5 0 0 1 3.5 14V7A2.5 2.5 0 0 1 6 4.5z" />,
  bulb: <path d="M9.2 17a6.5 6.5 0 1 1 5.6 0v1.5a1 1 0 0 1-1 1h-3.6a1 1 0 0 1-1-1zM10.5 22h3" />,
  coffee: <path d="M4.5 10h12v5a4.5 4.5 0 0 1-4.5 4.5H9A4.5 4.5 0 0 1 4.5 15zM16.5 11.5H18a2.5 2.5 0 0 1 0 5h-1.8M8.5 3.5v3M12.5 3.5v3" />,
  medal: (
    <>
      <circle cx="12" cy="15" r="5.2" />
      <path d="M8.8 10.8 6 3.5h4l2 5 2-5h4l-2.8 7.3" />
    </>
  ),
  erase: (
    <>
      <path d="M8.5 5.5h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-10L3 12z"/>
      <path d="m11.5 9.5 5 5M16.5 9.5l-5 5"/>
    </>
  ),
  via: (
    <>
      <circle cx="12" cy="12" r="3.2" fill="currentColor"/>
      <path d="M2.5 17.5C5 17.5 6 12 12 12s7-5.5 9.5-5.5"/>
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5"/>
      <path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z"/>
    </>
  ),
  offline: (
    <>
      <path d="M3 3l18 18"/>
      <path d="M8.5 15.8a5 5 0 0 1 7 0M5.3 12.6a9.5 9.5 0 0 1 4.4-2.5M14.8 10.3a9.5 9.5 0 0 1 3.9 2.3M2.5 9.3a14 14 0 0 1 4.3-2.8M11 5a14 14 0 0 1 10.5 4.3"/>
      <circle cx="12" cy="19.3" r="1.2" fill="currentColor"/>
    </>
  ),
  satOff: (
    <>
      <path d="M9.3 11l3.7 3.7 3.2-3.2-3.7-3.7zM11 5.2l2.4-2.4L16 5.4l-2.4 2.4M16.2 10.4L18.6 8l2.6 2.6-2.4 2.4"/>
      <path d="M3.5 15l6 6M9.5 15l-6 6"/>
    </>
  ),
  box: (
    <>
      <path d="M4.5 8.5h15v11h-15zM3 4.5h18v4H3zM10 12.5h4"/>
    </>
  ),
}

export default function Icon({ name, size = 20, className = '', strokeWidth = 1.75 }) {
  const path = PATHS[name]
  if (!path) return null
  return (
    <svg
      className={`icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {path}
    </svg>
  )
}

/** Icônes pleines, pour les cas où le trait manque de présence (favori actif). */
export function SolidIcon({ name, size = 20, className = '' }) {
  const path = PATHS[name]
  if (!path) return null
  return (
    <svg
      className={`icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {path}
    </svg>
  )
}
