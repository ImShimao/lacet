# Limites et suite

[← Lacet](../README.md) · [Toute la documentation](README.md)

## Limites, dites franchement

- **L'app ne garantit pas la sécurité.** Elle privilégie les voies protégées
  d'après OpenStreetMap. Les données peuvent être incomplètes ou dépassées, un
  chantier peut apparaître. La formulation dans l'interface le dit, et elle doit
  y rester.
- **Tous les feux ne sont pas connus.** Les archives de rues ne gardent que les feux
  posés sur un passage piéton : 74 sur 97 au centre d'Annecy, 97 sur 192 à Nantes,
  26 sur 532 à Strasbourg (25 décembre 2026). « À éviter › Feux » contourne ceux
  qu'il connaît. Les autres demandent de changer l'extraction (`kept_node` dans
  `scripts/region_tiles.py`, `extract.js`, `overpass.js`, `osm/extract.py`), puis de
  refaire toutes les archives.
- **Un vieil iPhone garde l'essentiel, pas tout.** Avant iOS 16.4, il ne sait pas ouvrir
  les archives de rues (`DecompressionStream`) : les rues viennent d'OpenStreetMap, plus
  lentement et jamais sans réseau, et les ZIP de Strava ou de Garmin ne se lisent pas.
  Avant iOS 16.2, ce qui est choisi perd son fond teinté (`color-mix`) et garde sa coche
  ou son cadre ; seule une distance choisie parmi les raccourcis n'a plus que ce fond en
  moins. Sous iOS 15, chaque hauteur en `cqh` a son repli en `vh`, et celles qui comptent
  aussi l'encoche (`env()`) passent par `--screen` : leur repli n'y servait à rien, et la
  fiche d'une boucle ne défilait plus. `styles.test.js` exige les deux. Vérifié dans un
  navigateur bridé, jamais sur un tel iPhone. La version minimale d'iOS reste à décider
  avant l'App Store.
- **Les fonds gratuits sont offerts par des tiers** (OpenFreeMap, AWS),
  sans garantie de service. Le téléchargement hors ligne y va doucement — une
  tuile à la fois, jamais en rafale — et OpenFreeMap demande au plus 3 000
  tuiles ou 50 Mo par zone : le plafond de 40 Mo par parcours le tient.
- **Une carte hors ligne pèse lourd en ville** : compter une quinzaine de
  mégaoctets pour une boucle de 10 km en plein centre, contre un ou deux à la
  campagne. C'est le prix des bâtiments et des commerces dans chaque tuile ; le
  plafond de 40 Mo par parcours empêche seulement que cela dérape.
- **Overpass est une ressource publique partagée.** Pour de la production, il
  faut héberger sa propre instance ou passer à un extrait OSM local.
- **Attribution OpenStreetMap obligatoire** (licence ODbL), à l'écran et dans les
  fichiers GPX exportés. C'est déjà fait, ne le retire pas.

## Reste à faire

Tiré de l'analyse complète du 10 novembre 2026. Les corrections et le nouvel
écran de fin sont livrés depuis la version 1.0.98 ; voici ce qui ne l'est pas.

### À vérifier sur l'iPhone (version 1.0.98)

Rien de ceci n'a pu être éprouvé hors du téléphone. La marche à suivre pour chaque point est dans [À vérifier sur l'iPhone](a-verifier-iphone.md) :

- **Le partage en image** (`ShareSheet.jsx`, `shareCard.js`, `shareImage` dans
  `native.js`) : l'écriture du PNG et la feuille de partage d'iOS ; si l'image
  échoue, le texte doit partir à sa place. Et « Copier » : un PNG transparent
  dans le presse-papiers depuis la vue web, puis collé dans une story Instagram
  ou Snapchat, qui doit garder sa transparence.
- **Le profil monté**, calé sur l'altitude du GPS au départ puis suivi au
  baromètre (`baroAltitude`, `LiveRun.jsx`). Le baromètre lui-même n'a jamais
  été éprouvé sur l'appareil.
- **L'idée du jour** n'a été essayée que sur des semaines inventées : ses seuils (deux jours
  après une sortie dure, dix jours d'arrêt) sont à relire après quelques semaines vécues.
- **Milo lit sept langues**, mais des phrases qui ressemblent à ses essais : il dit ce
  qu'il n'a pas compris, et une tournure nouvelle peut lui échapper. À part le français,
  personne dont c'est la langue ne l'a encore essayé.
- **Une vraie séance** : la voix, les demi-tours et l'écran n'ont suivi que des coureurs
  simulés.
- **La durée en côte** : la règle de pente (`climb_cost`) n'a été comparée qu'à une
  sortie presque plate. À relire après une vraie sortie vallonnée.
- **La montée et la descente recalées** (`closeClimb`, `effort.js`) : au retour à la
  porte elles sont égales ; l'écart du baromètre, la météo, est partagé en deux.
- **La trace coloriée par allure** sur une vraie sortie : que les arrêts aux
  feux ne passent pas pour des coups de mou, et que les couleurs se lisent.
- **Une reprise après coupure** : la date, le temps d'arrêt et le recalcul
  doivent survivre à l'app fermée en pleine sortie, et à « Pas fini ? Reprendre ».
- **Le poids d'une sortie** : la trace porte désormais l'heure et l'altitude de
  chaque point, environ un tiers de plus. À relire dans « Mon compte › Mes données ».
- **Le nouveau rangement** (`vault.js`) : essayé avec un disque simulé — coupures,
  téléphone plein, liste abîmée —, pas encore avec le vrai historique d'un iPhone.
- **Les anciennes sorties** : lues dans des GPX, TCX, FIT et ZIP fabriqués pour les
  essais, pas encore dans l'export réel d'une montre. Une séance sur tapis, sans
  tracé, est laissée de côté ; une archive de plus de 4 Go ne se lit pas.
- **La longue liste** de « Mes parcours » : soixante lignes puis « Afficher les
  suivantes ». Sur un PC, mille sorties affichées défilent sans perdre d'image ;
  pas encore mesuré sur un iPhone.
- **L'image partagée avec sa carte** (`shareMap.js`) : une seconde carte MapLibre, hors de
  l'écran, à essayer en mémoire et en temps sur le téléphone.
- **L'image partagée sur une photo** (`ShareSheet.jsx`) : le choix d'iOS entre la
  photothèque et l'appareil photo, et une photo de l'iPhone, en HEIC et en 48 mégapixels.

### À vérifier sur l'iPhone (version 1.1.13)

- **Un GPX reçu** par Messages ou AirDrop doit s'ouvrir avec Lacet (`onOpenedUrl`
  dans `native.js`, types déclarés dans `customize.py`), avec la vibration et le
  bandeau d'import.
- **Les flèches de sens** (`arrowIcon`, `MapView.jsx`) : espacées, dans le bon sens,
  lisibles sur le téléphone.
- **Le bilan de sortie**, **les miles** et **les badges relief**.

### Pour vendre l'app : chaque service, vérifié le 23 novembre 2026

Conditions lues sur le site de chaque service. But : rien d'interdit, et rien à
payer tant que l'app reste petite.

| Service | Sert à | Vente autorisée ? | Coût | État |
|---|---|---|---|---|
| OpenFreeMap | Les huit fonds : à lui seul, ou sous les photos et le relief | Oui, sans quota | 0 € | Par défaut depuis le 23 novembre |
| OpenTopoMap | Ancien fond Nature | Oui (CC-BY-SA), usage léger | 0 € | **Retiré** le 12 décembre 2026 |
| IGN (photos BD ORTHO, Plan IGN) | Photos de Satellite, sentiers et bois de Nature, en France | Oui : Licence Ouverte 2.0, aucune limite de débit annoncée pour les tuiles ([conditions](https://cartes.gouv.fr/cgu), lues le 26 décembre 2026). Le service peut changer ou s'arrêter sans dédommagement | 0 € | En service depuis le 26 décembre 2026 |
| Mapbox | Anciens fonds Satellite et Nature, recherche de secours | Oui, avec une clé | 0 € jusqu'à 200 000 tuiles image et 50 000 recherches par mois, puis ~0,50 $ les 1 000 tuiles | **Retiré** le 26 décembre 2026 : des données ouvertes à la place |
| Photos des autres pays (22 services publics, `photoServices.js`) | Photos de Satellite hors de France | Oui : données ouvertes, à condition de citer chacun (page « Sources »). La Suisse demande qu'on lui écrive au-delà d'environ 20 000 personnes par jour. En Italie, les photos sont sous CC BY 4.0, mais rien ne dit si une app peut se servir de leur serveur | 0 € | En service depuis le 26 décembre 2026 |
| Mapterhorn | Relief et courbes de Nature, vues de loin de Satellite | Oui, sans limite de débit, copie et hors ligne permis, à condition de renvoyer à [ses sources](https://mapterhorn.com/attribution) | 0 € | En service depuis le 26 décembre 2026 |
| CARTO, Esri, openstreetmap.org | Anciens fonds | Non sans clé ni compte | — | **Retirés** |
| IGN (altitude, France) | D+ | Oui, 5 requêtes/s par appareil | 0 € | Gardé |
| AWS Terrain Tiles | Relief 3D, ombres du fond Forêt, badge relief, altitude hors ligne | Données ouvertes | 0 € | Gardé |
| Valhalla FOSSGIS | Itinéraire de secours | Politique introuvable | — | **Retiré** |
| Valhalla FOSSGIS | Altitude hors de France | Politique introuvable | — | **Retiré** : tuiles AWS à la place (11 décembre 2026) |
| MET Norway (via relais Cloudflare) | Vent, température et pluie de l'heure (tenue conseillée) | Oui, avec un User-Agent identifié et le cache jusqu'à l'expiration | 0 € | **Fait** : le relais ne garde rien, il cache par kilomètre |
| Open-Meteo | Vent | **Non** : gratuit seulement hors usage commercial | Forfait payant, prix non affiché | **Retiré** du code (reste dans le moteur Python de référence) |
| Photon (Komoot) | Recherche d'adresse (position arrondie à 1 km) | Rien d'écrit, « usage raisonnable » | 0 € | Gardé, sans garantie : en France, la Base Adresse et Sirene répondent aussi ; ailleurs, Nominatim en dernier recours |
| Plans d'Apple (MapKit) | Recherche de lieux, sur l'iPhone | À trancher : ses résultats sont prévus pour une carte d'Apple ([contrat développeur](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/), annexe 6, § 2.4, lu le 26 décembre 2026), et Lacet a la sienne | 0 € | **À trancher avant l'App Store** |
| Nominatim | Recherche, dernier recours | Toléré : 1 requête/s, pas d'autocomplétion | 0 € | Appelé seulement quand Photon ne trouve rien |
| Overpass public | Rues hors archives | Usage commercial : instance propre conseillée | 0 € | Secours seulement : les archives couvrent la France |
| Cloudflare R2 | Archives de rues | Autorisé ; 10 Go et sortie gratuits, 4,9 Go occupés | 0 € | En service depuis le 12 décembre 2026 |
| GitHub (lacet-data) | Archives de rues, en secours | Toléré, coupé si « usage excessif » | 0 € | Ne sert que si R2 ne répond pas |

À faire avant de faire payer : trancher pour Plans d'Apple. Le plus simple est de le retirer.

- **Choix de la langue** : français, anglais, ou celle de l'iPhone (« Auto »).

### Bêta, mise de côté pour plus tard

Décidée, mais pas maintenant. À faire dans cet ordre le jour où on la lance :

- Rues téléchargées autour de l'utilisateur et hébergées sur Cloudflare R2, au
  lieu des 122 Mo d'Alsace dans l'IPA (`frontend/public/region`), Overpass en
  secours seulement.
- Compte Apple Developer (99 €/an), signature et envoi vers TestFlight dans
  `.github/workflows/ios.yml`.
- `PrivacyInfo.xcprivacy` et fiche App Privacy « aucune donnée collectée ».
- Justification du GPS en arrière-plan pour la vérification d'Apple.
- Mesures anonymes d'usage (TelemetryDeck) pour suivre activation et rétention.
- **Lacet+** avec RevenueCat : page d'offre, « Restaurer mes achats », un
  interrupteur `isPlus()` et les limites de la version gratuite. Le détail
  des offres et des prix est dans la page « Lancement de Lacet ».

### À évaluer

- **Instructions de virage dans le GPX exporté** (points de parcours Garmin),
  pour qu'une montre les annonce : à garder seulement si l'intérêt se confirme.

### Ce qui existe et peut mieux faire

- **Poids du paquet** : un fichier JS de 1,48 Mo, dont l'essentiel est MapLibre,
  nécessaire dès l'ouverture de la carte. « Mon compte » est déjà chargé à la
  demande (28 ko de moins au lancement) ; le reste ne se découpe pas sans gain.
- **Sorties anciennes** : elles n'ont ni heures ni altitudes par point, donc ni
  trace coloriée ni profil. Rien à rattraper — à savoir, c'est tout.

### À ajouter

- Partage live d'une sortie en cours, couche communautaire de signalements avec
  seuil anti-abus : il y faut un serveur.

### Fait

- **Badge relief partout** : il ne s'affichait que là où une carte hors ligne
  était gardée. Les tuiles d'altitude AWS du départ se téléchargent maintenant
  une fois (`fetchTerrainTiles`, `environment.js`). Seuils calés le 21 novembre
  (`explain.js`). Les miles existent aussi (« Mon compte › Langue et unités »).
- **Fonds de carte vendables** : CARTO, Esri et openstreetmap.org retirés ;
  Nuit, Clair et Plan passent sur OpenFreeMap. Satellite et Nature, un temps chez
  Mapbox, vivent de données ouvertes depuis le 26 décembre 2026.

- **Valhalla public en calcul de secours** : retiré (`remote.js` supprimé).
  Sans rues, l'app le dit au lieu de proposer un tracé non noté.
- **Pages légales** : conditions d'utilisation (la note est une estimation,
  pas une garantie) et confidentialité, dans « Mon compte › À propos ».
- **`.vscode/`** n'est plus suivi par git (il reste ignoré, en local).
- **Le compte de tests** : 1243 aujourd'hui (848 Vitest, 395 pytest).
- **Icône de la doc et de la source AltStore** : celles du nouveau logo.
- **Feuille « Mon compte »** : chargée à l'ouverture seulement.

### À enlever

_(rien pour l'instant)_

### Reporté, et pourquoi

- **Choix de l'icône de l'app** : une icône alternative demande un changement natif (entrées `CFBundleAlternateIcons` et jeux d'icônes générés en compilation). Sans iPhone pour vérifier, c'est trop risqué pour un seul passage.

### Écartés, et pourquoi

- **Apple Watch et Apple Santé** : impossibles sans compte développeur payant
  (signature d'une app watchOS, droits HealthKit).
- **Cardio Bluetooth** : un plugin natif de plus pour peu d'usage.
- **Heatmap** : données propriétaires.

---

Données cartographiques © contributeurs OpenStreetMap (ODbL) ·
Fonds de carte © OpenFreeMap, © OpenMapTiles, © Mapterhorn, © IGN · Photos aériennes : `photoServices.js` · Altitudes IGN RGE ALTI et AWS Terrain Tiles dans l'app,
OpenTopoData dans le moteur de référence
