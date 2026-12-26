# Comment c'est fait

[← Lacet](../README.md) · [Toute la documentation](README.md)

**Tout tourne sur l'appareil.** Le moteur — données OpenStreetMap, graphe,
sécurité, génération, notation — est écrit en JavaScript et s'exécute dans un
*worker*, sur le téléphone. Rien à héberger, rien à
payer : l'app va chercher elle-même les rues sur Overpass, l'altitude à l'IGN,
le vent chez Open-Meteo, et garde ce qu'elle a téléchargé.

**Une app iPhone écrite en React.** L'interface est une page (React +
MapLibre) emballée par Capacitor, et tout ce qu'une page ne sait pas faire passe
par des modules natifs : GPS et voix écran verrouillé, activité en direct,
vibrations, feuille de partage (`src/native.js`). Une seule mise en page, celle
du téléphone tenu droit ; sur iPad, iOS l'ouvre en mode iPhone.

```
frontend/             React + MapLibre — l'app, et le moteur (src/engine/)
frontend/ios-overlay/ réglages iOS appliqués au projet Xcode généré
frontend/android-overlay/ la même chose pour Android (modules Java)
backend/              Python — le moteur de référence
.github/workflows/    compilation de l'IPA sur un Mac de GitHub
```

**Pourquoi un moteur Python en plus ?** C'est la référence. Le portage
JavaScript note la *sécurité* des parcours : subtilement faux, il proposerait un
« A » là où il faudrait un « C », et rien à l'écran ne le montrerait.
`backend/scripts/parity_dump.py` fait tourner Python sur dix cas réels — Beaune,
Lyon, damiers artificiels ; jour, nuit, vent, vélo, tours — et
`frontend/src/engine/parity.test.js` exige du JavaScript le même graphe, les
mêmes candidats arête par arête et la même réponse, à 1e-9 près. Ce qui a
demandé de reproduire l'arithmétique de CPython jusqu'au modulo flottant et à
l'arrondi au pair.

Les archives de rues couvrent la France, la Suisse, la Belgique et le
Luxembourg, l'Allemagne du Sud-Ouest, l'Italie du Nord-Ouest, l'Espagne du
Nord-Est, l'Autriche, les Pays-Bas et le Portugal. Ailleurs, les rues viennent
d'Overpass ; quand aucun miroir ne répond, l'app le dit plutôt que de proposer
un tracé qu'elle n'a pas pu noter.
Ajouter un pays se fait dans `zones.json` du dépôt de données ; quand celui-ci
approchera des cinq gigaoctets que GitHub tolère, la suite ira dans un second
dépôt, dont l'adresse s'ajoute à `SOURCES` (voir `engine/archive.js`).

Aucune clé d'API n'est nécessaire. Données © OpenStreetMap (Overpass et les
archives de `lacet-data`), altitude IGN puis tuiles AWS — OpenTopoData côté
serveur, qui n'envoie pas d'en-têtes CORS —, vent Open-Meteo, fonds de carte OpenFreeMap, relief Mapterhorn et photos
aériennes de chaque pays, recherche de lieux Photon (Komoot) et
Nominatim — plus, en France, la Base Adresse Nationale et le répertoire Sirene, et Plans
d'Apple sur l'iPhone : OpenStreetMap ignore les enseignes ouvertes trop récemment.

## Où vivent les sorties et les favoris

Un fichier chacun, dans `Library` sans iCloud sur l'iPhone, dans IndexedDB dans
l'aperçu (`vault.js`). Le stockage de la page, cinq mégaoctets pour toute l'app,
n'en gardait que quarante favoris et vingt-cinq sorties complètes ; il ne porte
plus que les réglages, les départs et les zones (`storage.js`).

- **Les fichiers sont la vérité.** `liste.json` n'en est que le résumé — les
  chiffres et un dessin allégé, moins de 2 Ko par sortie —, de quoi ouvrir l'app
  d'une seule lecture. Elle a un double, `liste-2.json` ; abîmés tous les deux,
  elle se refait depuis les fichiers. `whole(entrée)` relit la sortie entière.
- **On écrit les fichiers, puis la liste, et l'on supprime en dernier** : coupée
  entre deux, l'app garde une sortie de trop, jamais une de moins. La sortie qui
  vient de finir est en plus écrite d'un coup dans le petit stockage.
- **Le passage de l'ancien rangement** relit chaque fichier écrit avant de vider
  l'ancien, et en garde le texte dans `avant.json`. Coupé n'importe où, il
  reprend au lancement suivant. Si rien ne s'ouvre, l'ancien rangement et ses
  plafonds servent de secours.
- **Les anciennes sorties** (`oldRuns.js`) : GPX, TCX, FIT et ZIP, sans
  bibliothèque. Une sortie finie à moins de dix minutes d'une autre est la même.

## L'idée du jour

`idea.js` choisit la distance (sorties du mois, `effortOf`) et l'heure ; `useIdea`, dans
`Idea.jsx`, prépare la boucle par la recherche ordinaire, une fois les rues là. Les
heures viennent du relais (`/wind`, champ `hours`) : s'il ne les donne pas, l'idée se
montre sans elles.

## Une séance

`engine/workoutParts.js` découpe la demande en parties et dit où tombent les
demi-tours ; `engine/workout.js` cherche le chemin ; `workouts.js` porte les mots,
la frise et les séances gardées. Pendant la course, `workoutRun.js` tient le compte
des parties et rend des phrases à dire : il ne connaît ni la voix ni l'écran, ce qui
permet de faire courir une séance entière dans un essai.

`milo.js` lit une phrase et rend une séance (`readWorkout`, puis `understood` avec les
réponses données), dans la langue de l'app. La grammaire est la même partout, combien de
fois, un effort, une pause ; seuls les mots changent, dans `miloWords.js`. Chaque langue a
ses essais, tirés de vrais plans d'entraînement. `phrase.js`, la recherche d'une boucle,
ne lit que le français.

## Une boucle dans un lien

`loopLink.js` écrit tout le parcours dans le lien, après le `#` : les navigateurs
n'envoient jamais cette partie au site, et aucun serveur ne garde rien. Il porte la
note, la distance, la durée et le tracé (450 points au plus, à 4 m près, plus lâche sur
un très long parcours) ; ni le nom, qui cite des rues, ni les 200 premiers et derniers
mètres, sauf demande contraire. `boucle.html` le lit : c'est une page du site, fabriquée
par `vite.boucle.config.js`, avec les fonds de carte de l'app et ses propres mots dans
les sept langues. « À un ami » ne se propose que si cette page répond. Changer le format d'un lien, c'est casser ceux déjà envoyés : on
ajoute un numéro de version, on ne touche pas au `1`.

Sur un téléphone, la page propose aussi « J'ai l'app : ouvrir dans Lacet » :
`lacet://loop?…` porte la même écriture, lue par `shortcut.js`. La boucle entre alors comme
un GPX reçu (`bringIn`, `App.jsx`) : les rues se reconnaissent sur le téléphone, qui la note
lui-même, dans le sport du lien. Départ caché, elle garde `hidden` : la fiche dit « Il
manque un bout », et la renvoyer ne la fait pas passer pour entière. Lien ou GPX, ce qui
arrive pendant une sortie attend qu'elle soit finie et son bilan refermé.
