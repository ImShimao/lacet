# L'app iPhone

[← Lacet](../README.md) · [Toute la documentation](README.md)

## Récupérer l'IPA

Une IPA ne se compile qu'avec Xcode, donc sur un Mac. Le dépôt en emprunte un à
GitHub : à chaque modification du front poussée sur `main`, le workflow
**App iPhone (IPA)** lance les tests, construit l'app, génère le projet Xcode,
y applique `frontend/ios-overlay/customize.py` et compile. Compter deux minutes.

L'IPA est jointe à une **publication** du dépôt (`v1.0.<numéro de
compilation>`), et non aux artefacts de l'exécution : ceux-ci ont un quota de
cinq cents mégaoctets sur un dépôt privé, que six compilations suffisaient à
remplir. Elle se télécharge depuis l'onglet **Releases**, ou en ligne de
commande :

```bash
gh release download v1.0.58 --pattern Lacet.ipa
```

Sans numéro, `gh release download --pattern Lacet.ipa` prend la dernière. La
publication reste en **préversion** le temps de la compilation, et ne devient la
dernière qu'une fois l'IPA posée : le lien « Télécharger l'IPA » du README vise
toujours une version complète. Ses notes disent ce qui a changé depuis la
précédente, et comment l'installer.

Elle n'est **pas signée** : c'est l'installateur qui la signe, avec ton
identifiant Apple, au moment de l'installer. Le dossier `ios/` n'est pas
versionné — il est régénéré à chaque compilation, et tout ce qui distingue
Lacet d'un projet Capacitor vierge tient dans `customize.py`, où chaque réglage
dit pourquoi.

## L'installer avec SideStore

Depuis le 19 octobre 2026, Lacet s'installe et se met à jour avec **SideStore**
(auparavant AltStore). Les étapes ci-dessous viennent de guides tiers lus en
novembre 2026 : **la procédure officielle fait foi**, sur sidestore.io, et elle
évolue vite. En cas d'écart, suis le site.

**Pas Sideloadly.** Il installe l'app aussi bien, mais il ne signe pas
**l'extension** qu'elle contient. L'activité en direct de l'écran de
verrouillage est dessinée par `LacetWidgets.appex`, et iOS ne lance une
extension que si elle a reçu **son propre** profil de signature, à côté de celui
de l'app. Sideloadly signe l'app et pas son extension : elle reste dans le
paquet, complète et rattachée, et le système l'ignore — pas de vignette dans la
galerie de widgets, une activité en direct acceptée par ActivityKit et dessinée
par personne, écran de verrouillage noir, aucun message. Une soirée entière y
est passée avant que l'app ne sache le dire elle-même.

1. **Sur l'iPhone** : installe **LocalDevVPN** (App Store), ouvre-le et touche
   **Connect**, puis autorise la configuration VPN avec le code.
2. **Sur le PC** : installe **iTunes** (depuis le site d'Apple, pas le Microsoft
   Store) et **iloader**, qui installe SideStore et prépare les certificats et
   le fichier de couplage en un clic.
3. **Couplage** : le fichier de couplage lie le PC à **cet** iPhone. Il devient
   caduc si l'iPhone est réinitialisé ou mis à jour à l'aveugle : il faut alors
   le refaire, par la même procédure.
4. **Mets l'IPA sur le téléphone** : ajoute dans SideStore la source publique
   `https://raw.githubusercontent.com/ImShimao/lacet/altstore/source.json`,
   que chaque compilation réécrit (branche `altstore`) ; les mises à jour se
   font alors de n'importe où. En secours, la source locale : le dossier servi
   reste `altstore/`, jamais la racine du dépôt, qui livrerait `.git`. Le
   lanceur `python scripts/altstore_source.py --autostart` le sert à
   l'ouverture de session Windows. Vérifier :
   `curl http://192.168.1.96:8765/source.json`.
5. Sur l'iPhone : **Réglages → Général → VPN et gestion de l'appareil** → ton
   identifiant → **Faire confiance** ; puis **Confidentialité et sécurité →
   Mode développeur** → activer et redémarrer.

Avec un compte Apple **gratuit**, l'app expire au bout de **7 jours**.
SideStore la renouvelle **depuis le téléphone**, à condition que LocalDevVPN
soit actif (et le Wi-Fi ou les données allumés) : rien ne tourne sur le PC. Trois
apps actives au maximum, et **l'extension en consomme une** : Lacet en prend
donc deux.

Sources (guides tiers, novembre 2026) :
[gigazine.net, SideStore sideloading iOS (juin 2026)](https://gigazine.net/gsc_news/en/20260628-sidestore-sideloading-ios/),
[SideGuide](https://sideguide.pages.dev/),
[AltStore FAQ, fichier de couplage](https://faq.altstore.io/altstore-classic/no-computer-instructions.md).
Officiel : [sidestore.io](https://sidestore.io).

## Une version d'essai, pour un seul iPhone

Ce qui se compile depuis `main` part chez les testeurs. Depuis une autre branche,
`ios.yml` ne publie rien : ni publication, ni source SideStore, ni TestFlight
(`backend/tests/test_livraison.py` le vérifie). L'IPA reste attachée au run,
trente jours, et le PC la sert à part :

```bash
gh workflow run ios.yml --ref refonte
gh run download <run> --name Lacet-essai --dir essai
python scripts/altstore_source.py --essai
```

Le script écrit `altstore/essai.json` à côté de `source.json`, sans y toucher.
Sur l'iPhone, en Wi-Fi à la maison, ajoute **une fois** dans SideStore la source
`http://192.168.1.96:8765/essai.json` : « Lacet essai » s'installe par-dessus
Lacet et garde les sorties, parce que c'est la même app (`fr.lacet.app`). Pour
revenir, ouvre la source « Lacet » et installe-la à son tour.

Un essai porte le numéro publié suivi de celui du run, `1.1.66.207` : « Mon
compte » dit donc d'un coup d'œil lequel tourne.

**Ce que le téléphone sait dire.** « Mon compte → Écran de course » vérifie les
cinq conditions d'une activité en direct — iOS 16.2, activités autorisées dans
Réglages, extension dans le paquet, extension **rattachée** à l'app
(`fr.lacet.app` → `fr.lacet.app.widgets`, sinon iOS refuse de la lancer), et
extension **signée** — et n'écrit que ce qui manque. Un bouton la montre vingt
secondes sans partir courir. La preuve indépendante : poser le widget **Lacet**
depuis la galerie de l'écran d'accueil. S'il s'affiche, l'extension tourne.

## Ce que fait l'app, et qu'une page ne ferait pas

- **Le GPS continue écran verrouillé.** À la première sortie, iOS demande
  l'accès à la position : choisir **Toujours** (ou « Lors de l'utilisation »
  puis « Toujours » quand iOS le repropose). Sans cela, la distance se fige dès
  que le téléphone part dans la poche.
- **Le guidage vocal aussi**, même en mode silencieux. La voix vient d'un
  module écrit pour Lacet (`ios-overlay/live-activity/App/VoicePlugin.swift`) :
  il baisse la musique, ou le podcast, le temps d'une consigne,
  puis rend le son dès que la voix s'est tue. La session audio de repos, elle,
  est réglée dans `AppDelegate` : sans elle, iOS coupe la voix au verrouillage.
- **L'écran reste allumé** pendant la sortie si on le demande, et une vibration
  prévient avant chaque traversée.
- **Le GPX s'exporte par la feuille de partage** d'iOS (Fichiers, AirDrop…) —
  horodaté pour une sortie, pour qu'une montre ou un site y voie une activité.
- **Un GPX s'ouvre avec Lacet** depuis Messages, AirDrop, Mail ou Fichiers :
  l'app déclare le type `com.topografix.gpx` (`customize.py`) et lit le
  fichier qu'iOS lui confie (`onOpenedUrl`, `native.js`). C'est ainsi qu'une
  boucle passe d'un coureur à l'autre. Le fichier est accroché aux rues puis
  décrit comme une boucle de Lacet — note, types de voie, revêtement,
  traversées, dénivelé, consignes — et gardé en favori.
- **Elle s'ouvre sans réseau** : ses fichiers sont sur le téléphone. Les zones
  déjà explorées se recalculent sans réseau aussi — les rues téléchargées sont
  gardées quatorze jours.
- **Les cartes hors ligne** sont rangées dans IndexedDB et lues directement par
  la carte : WebKit ne fait pas tourner de service worker dans une app, et sans
  ce chemin une carte « gardée » restait noire une fois dehors.
- **L'écran de verrouillage montre le bloc de course.** Une activité en direct,
  avec ou sans parcours : le bandeau (virage, « Hors parcours », pause), les
  kilomètres, deux chiffres — ceux choisis dans « Écran de course » —, la ligne du
  parcours avec ses passages à surveiller, ce qui reste et l'heure du retour. La
  Dynamic Island en dit autant, en trois tailles. **Pause** et **Reprendre** s'y
  touchent sans ouvrir l'app, à partir d'iOS 17 (`PauseRunIntent`, qu'iOS exécute
  dans l'app). À l'arrivée, la boucle dessinée et ses chiffres restent un quart
  d'heure. Si l'app est arrêtée par iOS, trois minutes de silence suffisent :
  « Guidage arrêté, ouvre Lacet pour reprendre ». Tout est écrit par l'app
  (`src/lockScreen.js`), dans sa langue et ses unités : l'extension ne fait que
  dessiner (`RunViews.swift`).
- **Les virages sur la montre**, si on le demande (« Mon compte › Écran de
  course ») : une notification par virage, que la montre recopie. Sans son, la
  voix parle déjà.
- **La vignette d'écran d'accueil lance la recherche.** La petite, une distance ;
  la moyenne, trois et « Libre ». Elle ouvre `lacet://search?d=10&u=km` ou
  `lacet://free`, que l'app lit (`shortcut.js`), comme `lacet://loop?…`, la boucle
  d'un ami depuis la page de son lien. Elle ne peut lire ni l'accent, ni
  les unités, ni la langue de l'app (il faudrait un « app group ») : elle suit
  l'iPhone, et le reste se règle sur elle, par un appui long › **Modifier le
  widget** : distances, couleur, thème, à partir d'iOS 17.

  Écran verrouillé et vignette sont dessinés par une extension iOS à part
  (`frontend/ios-overlay/live-activity/`), greffée au projet Xcode par
  `add_live_activity.rb` pendant la compilation, et son identifiant se **déduit**
  de celui de l'app pour que le lien ne puisse pas se rompre en silence.

  Elle est écrite pour ne jamais rendre du vide : chaque valeur a un repli, la
  vue porte son propre fond (`containerBackground`, exigé depuis iOS 17), et
  rien n'y peut échouer à l'affichage — un `Text(timerInterval:)` sur une
  arrivée déjà dépassée suffisait à laisser une carte noire, sans trace.
  Une version d'essai la photographie sur le Mac de GitHub, avec de vrais états
  de l'app (`live-activity/apercu/`, artefact « Lacet-apercu »).
- **Le point de position montre où pointe le téléphone**, par un faisceau
  bleu comme dans Google Maps, en course comme au repos : au premier
  carrefour, on voit tout de suite si l'on part du bon côté. C'est la boussole
  de l'iPhone (`CompassPlugin.swift`), sans autorisation de plus que la
  position ; elle ne tourne que tant que le point est affiché. Sans
  magnétomètre — ou sur une installation d'avant —, le point de course garde
  sa flèche dans le sens du tracé.
- **L'iPhone demande la position dans sa langue**, le baromètre, les photos et
  l'appareil photo aussi. Ces phrases-là, c'est iOS qui les affiche, et sans
  elles il peut fermer l'app : une par langue, dans
  `live-activity/App/xx.lproj/InfoPlist.strings`, en anglais ailleurs
  (`customize.py`). Ce sont aussi ces dossiers qui disent à iOS et à l'App Store
  quelles langues l'app parle. `i18n.test.js` exige toutes les phrases dans les
  sept langues, et la compilation, qu'elles soient dans l'app.
- **L'app se présente sous son nom.** Les serveurs Overpass, qui donnent les
  points d'eau et les rues hors des archives, refusent depuis
  l'automne 2026 tout ce qui se présente comme un navigateur : 406 chez
  `overpass-api.de`, 403 chez `overpass.openstreetmap.fr`. L'app s'annonçait
  « Safari iPhone … Lacet/1.0 » (`appendUserAgent`), et les points d'eau ne
  s'affichaient jamais, sans un message. Elle s'annonce désormais « Lacet/1.0 »
  seul (`overrideUserAgent` dans `capacitor.config.json`) ; vérifié le 10
  octobre 2026 sur les douze services qu'elle appelle, qui l'acceptent tous.

## En course, la carte suit comme un GPS

Le sens de la course en haut, la carte inclinée, le coureur placé bas pour voir
ce qui vient. Le cap se lit **sur le tracé**, pas sur la boussole du GPS : à
pied, celle-ci est du bruit, et la carte tournait de trente degrés à chaque
seconde. Déplacer ou tourner la carte au doigt la libère ; « Recentrer » la
reprend. Pincer pour zoomer ne libère rien, et le zoom choisi est gardé.

Pendant la sortie, l'écran change de rôle : la consigne à venir en bandeau, en
haut (le virage, sa distance en très grand, la rue) ; les chiffres en bas ; et
au-dessus du panneau, sous le pouce, les seules commandes utiles en courant —
voix, fond de carte, **orientation** (dans le sens de la course, ou nord en haut, à
plat) et **vue d'ensemble** du parcours. L'activité et les filtres ne se
touchent plus : rien ne change le parcours en pleine course. « Terminer »
n'apparaît qu'en pause ou à l'arrivée, pour qu'un doigt qui glisse n'arrête pas la sortie.

## Hors parcours : un nouveau chemin

Trois relevés GPS de suite à plus de 45 m du tracé : l'app le dit. Sauf si l'on
court déjà sur la suite, dans le bon sens, moins de 500 m plus loin : on a
seulement coupé un petit bout, et le guidage reprend là, sans un mot
(`skippedAhead` dans `routeTracker.js`). Et quand
on est parti du mauvais côté — sur la fin de la boucle, à rebours —, elle dit
« Tu pars à contresens du parcours. Fais demi-tour. » plutôt qu'un simple
écart, qui ne disait pas de quel côté repartir (`wrongWay` dans
`routeTracker.js`). Le demi-tour en pleine course, lui, était déjà vu : « Tu
reviens sur tes pas ». Si l'on ne
l'a pas retrouvé dix secondes plus tard — le temps de contourner des travaux
sans qu'on nous impose un itinéraire — elle en calcule un nouveau, sur
l'appareil, avec les rues déjà chargées (`frontend/src/engine/reroute.js`).

Il ne ramène pas au point le plus proche, mais à celui qui **tient la distance
prévue** : chaque point de la fin de boucle est un candidat, un seul Dijkstra
donne la distance jusqu'à tous, et l'on garde celui où « déjà couru + raccord +
fin de boucle » tombe le plus près de l'objectif, le raccord comptant un peu en
plus. Après un simple écart, on rejoint la boucle devant soi ; après un
raccourci, on va chercher ce qu'on a sauté ; après un grand détour, on rentre
au plus court. Le raccord suit les mêmes préférences que la boucle, ses
consignes se disent comme les autres, et le bouton « Recalculer » n'attend pas
les dix secondes.

## Les fonds de carte

Six fonds gratuits et sans clé, tous d'OpenFreeMap : Nuit, Fjord, Forêt,
Rues, Clair et Papier. Fjord, Forêt, Rues et Papier partent du même style « Liberty »,
repeint par `mapPaint.js` ; Nuit repeint le style « Dark ». Nuit et Forêt ajoutent le relief ombré, absent hors ligne.
Avec Satellite et Nature, cela fait huit fonds, deux rangées pleines. Chaque fond a son aperçu et une phrase qui dit à quoi il sert.

**Satellite** et **Nature** partent eux aussi de « Liberty », et y ajoutent des données
ouvertes et sans clé, dans les treize pays. Mapbox en est parti le 26 décembre 2026.

- **Satellite** (`layPhotos`) glisse deux couches entre les rues dessinées et leurs noms. De
  loin, jusqu'au zoom 14, les images de satellite assemblées par Mapterhorn. De près, dès le
  zoom 12, la photo aérienne que publie chaque pays : `photoServices.js` dit à qui la
  demander et où, `photoTiles.js` la charge. Passé sa frontière, un service rend du vide,
  blanc ou noir : il est effacé, la photo du voisin bouche le trou et, sans elle, la carte
  sombre dessinée dessous se montre.
  - La même photo se charge aussi en seize fois moins d'images, sous la plus nette : elle
    arrive la première. Sans elle, le survol 3D montrait la carte dessinée par carrés.
  - Le « i » de la carte et l'image partagée ne citent que les services dont une photo
    s'est montrée ; la page « Sources » les cite tous, avec leur licence.
  - **Sans photo nette** : Andorre, Madère et les Açores (personne n'y en publie d'assez fine), le
    Schleswig-Holstein (Kiel, Lübeck : son service refuse les demandes d'une app) et le
    Luxembourg (le sien ne répondait pas le 26 décembre 2026 ; une entrée à ajouter à la table
    quand il reviendra).
  - Un service qui change d'adresse rend sa région à la carte dessinée, jusqu'à la version
    suivante de l'app. Un service muet est laissé une minute, puis redemandé.
  - Le Mecklembourg-Poméranie écrit son nom en tout petit sur chacune de ses images.
  - Une sortie en télécharge environ 2 Mo par kilomètre (mesuré à Annecy, sortie simulée).
- **Nature** (`layNature`) ajoute partout le relief ombré, les courbes de niveau et les
  sommets. Le relief vient de Mapterhorn, qui réunit les meilleurs relevés de chaque pays ; le
  téléphone y trace lui-même les courbes (`contours.js`, bibliothèque `maplibre-contour`). En
  France, les tuiles vectorielles de « Plan IGN » ajoutent des sentiers et le nom des bois.

## Apple Santé et Strava

**Apple Santé ne marche pas avec AltStore.** Apple ouvre HealthKit aux comptes
gratuits, mais AltStore ne l'active pas : il signe l'app avec les seules
autorisations de son profil, et n'y ajoute que les groupes d'apps. HealthKit
refuserait donc tout, sans erreur visible. Et même installé autrement, Santé
ne mènerait pas à Strava : Strava n'y reprend que les séances de l'app Exercice
d'Apple, pas celles d'une autre app. Il faudrait un compte développeur payant
(99 € par an) pour signer l'app soi-même — et ce serait alors l'occasion de
supprimer aussi le renouvellement tous les sept jours.

**L'envoi direct vers Strava a été retiré** (octobre 2026). Une sortie
s'exporte en GPX horodaté depuis son écran de fin ou sa fiche — l'heure de
chaque point retrouvée par les tours de kilomètre (`frontend/src/runGpx.js`),
pour que l'allure au kilomètre y soit la vraie — et le site de Strava l'importe
(« Téléverser une activité »). Les jetons qu'une version précédente avait
gardés sont effacés au lancement (`frontend/src/main.jsx`).
