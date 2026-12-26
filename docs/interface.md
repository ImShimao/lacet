# L'interface et les réglages

[← Lacet](../README.md) · [Toute la documentation](README.md)

## Interface

La carte occupe tout l'écran. Dessus, trois choses seulement : une barre en
haut, une colonne de boutons à droite, et un panneau posé au bord bas.

**L'accueil** (`Home.jsx`) montre un grand chiffre : la longueur. On le touche
pour le taper (`NumberSheet.jsx` : à peu près, pile, ou entre deux valeurs), on
touche « kilomètres » pour choisir un temps, on glisse la règle. À côté, le temps
et l'allure que ça donne, montée comprise ; les toucher règle son rythme
(`PaceSheet.jsx`), sur une règle qui se glisse aussi : cinq secondes par cran, les
minutes rondes écrites dessus. Les raccourcis ne disent que leur distance : si elle
est dure *pour toi*, la boucle trouvée le dira. Le cercle bleu, sur la carte, montre
jusqu'où ira la boucle, à peu près : sa longueur divisée par π. En haut, une
barre dit d'où l'on part et si les rues sont prêtes sans réseau (`StartBar.jsx`).
Quatre onglets : Boucle ; Séance ; Aller à…, avec ses trois trajets dessinés ;
Libre, pour courir sans parcours (dans l'app seulement).

L'idée du jour (`Idea.jsx`) prend la place de l'accueil une fois par jour. Son panneau
s'ouvre tout de suite, sur la seule distance ; la météo et la boucle le rejoignent à
des places déjà tenues, pour que le bouton ne bouge pas sous le doigt.

Une séance se lit sur une frise (`Frieze.jsx`) : une barre haute pour chaque partie
rapide, une basse pour chaque partie douce, une vague pour une côte. La même frise
sert dans la réponse de Milo, sur la boucle trouvée et pendant la course, où elle se
remplit.

L'onglet Séance n'a qu'un bouton, « Écris ta séance », et en dessous de quoi ne rien
écrire : la dernière, celles gardées d'un cœur, puis trois exemples (courir et marcher,
5 fois 400 m, en côte). Les trois cartes à compteurs d'avant prenaient tout l'écran.
Le bouton ouvre Milo (`MiloSheet.jsx`) : un champ comme celui de la recherche, sa
réponse, la frise. Une durée qui manque y est un contour jaune en pointillé, et le
bouton « Trouver où » n'apparaît qu'une fois la réponse donnée.

Une fois les boucles trouvées, la barre dit la demande (« 6 km · Mixte ·
Vallonné », `ResultBar.jsx`), et le panneau porte une vignette par boucle avec
son dessin (`RouteCards.jsx`), puis celle qu'on regarde (`Results.jsx`) : sa
distance en grand, sa durée, si elle est dure *pour toi*, son relief, sa note.
Les étiquettes bleues disent ce qu'elle tient de la demande, les jaunes ce
qu'elle rate et de combien (`wishes.js`). Quand rien ne sort, l'écran propose
d'enlever un filtre plutôt que de s'excuser. Les onglets s'effacent.

Toucher la vignette choisie, ou tirer le panneau vers le haut, ouvre sa
**fiche**, sous un tiers de carte : la note et les rues en quatre couleurs, les
passages à surveiller numérotés dans la liste et sur la carte (`stretches.js`,
`SafetyPanel.jsx`), l'effort face à tes sorties (`EffortBars.jsx`), le relief,
le retour prévu, et « Comparer » tout en bas. Le doigt posé sur le relief, la fiche
s'efface : la boucle entière reparaît, avec le point touché, et la carte revient
où elle était une fois le doigt levé (`RouteStrip.jsx`, `MapView.jsx`).
Faire défiler la fiche la monte sous l'encoche, et son en-tête
reprend le bouton « Retour » qu'elle couvre sur la carte ; revenue en haut, elle
rend la carte. Une fiche qui tiendrait entière une fois montée reste en bas. On
la ferme aussi en la tirant vers le bas. Comme une feuille d'iOS, un coup
sec suffit, la feuille garde l'élan du doigt, revient en place sur un ressort
quand on la lâche avant le seuil, et se rattrape en plein vol
(`useSheetDrag`, `Sheet.jsx`). L'app reste en
portrait (`customize.py`) : on court téléphone en main ou au bras, et une app
qui pivote au moindre mouvement est inutilisable en courant.

**Peu de cadres, peu de bruit.** Les étiquettes de section sont de petits
titres en minuscules, dans la police du texte — plus de capitales espacées en
chasse fixe précédées d'un point. Les chiffres du bilan n'ont plus de cadre,
les lignes de « Mes parcours » se détachent par leur surface et non par un
filet, et le bouton « garder la carte » n'est plus qu'une icône
(`20-labels.css`). Les noms vont à l'essentiel : « Terrain », « Route · Rues et
routes goudronnées ».

**Peu de texte à l'écran.** Dans la fiche, l'heure de retour, la météo et le
vent tiennent en trois chiffres (`BeforeGoing` dans `Results.jsx`) ; seul
un conseil qui change la tenue (pluie, froid, chaleur) garde sa phrase. Dans
les filtres et les réglages, une ligne suffit sous chaque champ : la
fourchette de distance, la durée estimée. Le reste se lit dans l'aide (i).

Le cadrage d'une boucle tient compte de tout ce qui flotte — la recherche, la
pastille d'activité, les boutons, le panneau du bas — pour qu'aucune partie du
tracé ne passe dessous (`dockPadding` dans `MapView.jsx`).

**L'habillage** est sobre : des gris ardoise neutres, un seul accent (bleu par
défaut), des aplats plutôt que des dégradés, et une seule police, Inter, dont
les chiffres à chasse fixe alignent les colonnes. Contrastes mesurés selon
WCAG : AA au moins pour tout texte, au-delà de 7:1 (AAA) pour les chiffres de
course, dans les deux thèmes. Le vert, le jaune et le rouge de la sécurité
restent fixes, quel que soit l'accent, et ont été choisis pour rester
distincts en deutéranopie et en protanopie : le vert tire vers le bleu, le
jaune reste le plus clair, le rouge le plus sombre — et la note se lit aussi
en lettre (A, B, C).

Ce qui est **choisi**, ou s'allume sous le doigt, prend l'accent : fond
`--accent-soft` (`--accent-mid` pour une étiquette), anneau `--accent-text`. Le
bleu (`--pic-on`, `--pic-lace`, `--k-sure`) reste au tracé, à ses dessins et aux
étiquettes de ce que tient une boucle. Avec « Framboise », des tuiles choisies
portaient un anneau rose sur un fond bleu : `styles.test.js` refuse maintenant
ce mélange.

**Neuf tailles de texte** (de 13 à 78 px, `--t13`…`--t78`), quatre arrondis
(`--r-6`, `-14`, `-18`, `-28`) plus le rond, et deux ombres (`--lift` pour ce qui
flotte, `--lift-up` pour le panneau, aucune en sombre). L'app en était à 46
tailles, dont beaucoup sous 13 px. `styles.test.js` refuse une taille ou un
arrondi de plus, et mesure les contrastes dans les deux thèmes et les quatre
accents. Le segment, la tuile et le nombre à − et + vivent dans `Controls.jsx`,
les lignes de réglage dans `Prefs.jsx`.

Toutes les couleurs passent par des jetons CSS (`styles/01-base.css`), carte
comprise : MapLibre ne lisant pas le CSS, `MapView.jsx` relit les jetons
`--map-…` (`mapToken`, `traceColors` dans `mapStyles.js`) et repeint le
tracé, le bleu pâle des autres propositions, la pastille du survol et sa
traînée quand l'accent, le thème ou le fond changent.

**Une icône, un sens.** Le fichier fléché exporte (GPX, sauvegarde) ou
importe (GPX, restauration) ; le partage d'iOS partage ; la flèche vers le bas
ne sert plus qu'à garder une carte hors ligne ; les flèches croisées proposent
d'autres boucles, la boucle fléchée dit les tours, l'horloge « déjà couru »,
et l'arc qui tourne une préparation en cours. Dans la barre d'action, chaque
icône porte son mot dessous — Favori, GPX, Sens, Autres — à côté de
« Démarrer » ; sur un écran de 320 px, les boutons cèdent quatre pixels et
« Démarrer » son triangle.

**La bande de parcours** est l'élément central. Elle superpose le profil
altimétrique et le niveau de sécurité sur le même axe — celui de la distance —
parce que les deux ne se lisent pas séparément : savoir qu'il y a 200 m
d'exposition ne sert à rien tant qu'on ignore *où*. En la parcourant du
doigt, le point correspondant s'allume sur la carte.

**Fonds de carte** — six styles sans clé d'API : Nuit (sombre, avec les
bois et le relief), Fjord, Forêt, Rues, Clair et Papier, plus Satellite et
Nature (Mapbox) avec un jeton. Le bouton « calques » de la colonne de droite
ouvre ce choix, avec un aperçu qui se déplace et se zoome du doigt, et le calque
**Pistes cyclables**, en trois traits : épais pour une piste à part (piste, voie
verte), fin au bord de la rue pour une bande peinte ou une voie de bus ouverte aux
vélos, du côté où elle est vraiment, pâle pour un passage partagé (chemin
goudronné où les vélos sont admis, vélorue). Une rue piétonne ou un trottoir où
les vélos sont seulement admis ne s'y dessine pas : le cœur de Nantes et de
Strasbourg en était bleu d'un bout à l'autre. Le calque passe au-dessus des rues
et sous leurs noms, sur chaque fond, en bleu clair bordé de sombre la nuit. Les
pistes à part viennent des tuiles d'OpenFreeMap ; les bandes, absentes de ces
tuiles, viennent des rues OpenStreetMap du moteur, qui gardent toutes leurs
étiquettes, à partir du zoom 13 (`cycleKind`, `engine/cycles.js`, message
`cycleways` du worker, qui charge le quartier à l'écran dès le zoom 14 s'il ne
l'a pas encore). Là où une piste s'arrête net pour reprendre plus loin, le bout
de rue de moins de 100 m qui la raccorde, ou le trou de moins de 25 m que les
tuiles ont perdu, est dessiné en bleu pâle : la piste se lit d'un trait
(`cycleLinks`, dans `mapStyles.js`). Le choix est mémorisé, et les couleurs du tracé s'adaptent au
fond, pas au thème : sur un fond clair, le tracé est cerné de sombre, et le
jaune s'y lit encore. Tant qu'on n'a pas choisi de fond, le thème clair part
du fond Clair et le sombre de Nuit.

**Le point de départ** se pose de trois façons : le bouton de position, la
recherche d'adresse, ou directement sur la carte — le repère se fait glisser, et
le mode placement permet de le poser d'une touche.

**La recherche** prend tout l'écran et se lit comme celle de Plans. Champ vide :
« Ma position », « Sur la carte », des pastilles pour les lieux autour de soi (parcs, stades, points d'eau, sommets,
points de vue, parkings, gares, du plus proche au plus loin dans un rayon de
30 km), les départs nommés, puis les huit derniers départs, qu'une croix oublie un
par un et « Tout effacer » d'un coup. En tapant, les départs connus qui répondent
passent devant, même sans réseau. Le texte tapé ressort en gras, chaque ligne a
l'icône de son genre, et un mot commencé en dernier se complète en commune
proche (« ecole gueb » trouve les écoles de Guebwiller). Taper « parc » ou
« gare » seul revient à toucher la pastille, et vingt-six genres de lieux se
cherchent ainsi, dans les sept langues : « boulangerie » rend la plus proche, pas
un magasin qui porte ce nom à cinquante kilomètres. Avec un nom (« hôpital
Annecy », « piscine Guebwiller »), le genre tapé passe devant une rue ou un arrêt
de bus qui porte les mêmes mots (`CATEGORIES`, `rankPlaces`). Le nom d'une ville
rend la ville, sans ses rues au hasard ; sorties d'autoroute et cantons ne
viennent jamais. Un plus code copié de Google Maps
(« R7VM+8H Pulversheim ») pose le départ au bâtiment près ; dans l'app, la
recherche d'Apple Plans s'ajoute aux sources ouvertes et passe devant à égalité :
elle place au bâtiment près les adresses de zones d'activité qu'elles ignorent
(`PlacesPlugin.swift`, `fromApple`). Sans elle (aperçu, ancienne installation),
le registre des entreprises les trouve, au point de l'adresse qui colle le mieux
à ce qui a été tapé (« 1 Qua des Entrepreneurs, Pulversheim » tombe au point de
Google). Un numéro de maison différent de celui tapé recule dans la liste, et la
Base Adresse Nationale garde le bon numéro même quand la saisie omet des mots
(« 3 rue lattre tassigny soultz »). Comparée à Google sur une vingtaine
d'adresses alsaciennes, elle tombe au même bâtiment, ou sur la parcelle que le
cadastre donne à l'adresse quand Google s'en écarte. Sur vingt-quatre lieux et
adresses de toute la France, vingt et un tombent au même endroit que Google Maps
sans Plans (25 décembre 2026) : le reste manque aux sources ouvertes.
Les lieux s'écrivent dans la langue de l'app, pays compris. Photon n'en parle que
trois, français, anglais et allemand : dans les autres, il garde les noms du pays,
« Milano ». Et une ville tapée sous un autre de ses noms vient quand même en
premier : « Köln » mène à Cologne, « Mulhouse » à « Mülhausen » en allemand.
(`SearchBar.jsx`, `engine/geocode.js`)

**La même barre comprend une demande écrite** : « 15 km vallonné sur chemins ».
Chaque chose comprise devient une vignette avec son dessin, qu'une croix retire ;
un mot inconnu reste en jaune, tel qu'écrit, et la recherche se fait sans lui.
Tout se lit sur le téléphone, par règles (`phrase.js`), et 212 phrases rejouées
par les essais le tiennent. En français seulement. Une demande se garde sous un
nom, et se relance d'un toucher (`keepSearch`, `storage.js`).

**La boucle part de la rue, devant ce point** — pas du carrefour d'à côté, ni de
la maison elle-même. Le point d'une adresse est posé sur le toit : on coupe la
rue au droit de la porte, et c'est de là que la boucle part et là qu'elle
revient ; le repère s'y pose après la recherche. Quand la recherche d'adresse
donne le nom de la rue, c'est elle qu'on rejoint, même si une autre voie passe
plus près des murs — une maison d'angle, un jardin qui donne sur un chemin. La
première consigne dit de quel côté partir : « Départ — en sortant, pars à
droite dans la rue des Tonneliers. » (`engine/door.js`)

**La feuille de route**, dans la fiche d'une boucle : chaque consigne à son
kilomètre — « 0,7 · Tourne à gauche sur le quai de Montebello » —, et un
toucher montre l'endroit sur la carte. On y repère, avant de partir, le virage
qui piège ou la rue qu'on ne connaît pas.

**La nuit qui tombe** : partie maintenant, si la boucle finit après le coucher
du soleil (le même calcul que le moteur, `isNight`), un avertissement le dit
avec l'heure — c'est le moment où une rue sans éclairage ni trottoir devient
dangereuse.

**Les filtres** (`FiltersSheet.jsx`) s'ouvrent sous la longueur, qui porte le
nombre de choix faits (`filterCount`). Le terrain et le relief se choisissent sur
des dessins, avec la montée que ça fait à cette distance ; « D+ précis » demande
un nombre, environ ou au plus. Puis les voies sans voitures, les notes acceptées,
et trois portes : la direction, qui se touche sur la carte, la forme et ce qu'on
évite. Un essai rapide compte les boucles pendant qu'on règle : « Voir 5
boucles ». Quand rien ne tient, une carte jaune le dit — « Peu probable ici, au
mieux +50 m » — et propose ce qui marche d'ici ; on peut aussi demander quand même
les plus proches.

**L'allure s'apprend.** À la première ouverture, « Tu cours souvent ? » donne une
allure de départ (7:30, 6:30 ou 5:45 au kilomètre). Dès trois sorties à pied sur
trente jours — à défaut quatre-vingt-dix —, celle du milieu, ramenée au plat, la
remplace (`learnedPace`, `effort.js`). Régler l'allure à la main arrête ce suivi ;
un bouton le reprend.

**Les longueurs usuelles** : à pied, 5 km, 10 km, Semi et Marathon, au mètre
près ; à vélo, 25, 50, 75 et 100 km, sans resserrer la tolérance. En durée, la
demi-heure, les trois quarts d'heure, l'heure et l'heure et demie à pied ; une,
une et demie, deux et trois heures à vélo.

**Éviter** : les escaliers, les feux tricolores, les rues non éclairées, et les
boucles déjà courues depuis ce départ, qui passent alors après les neuves. Un feu
ne coûte qu'à qui traverse la chaussée, l'équivalent de 600 m de détour ; le
longer ne coûte rien. À Lyon centre, une boucle de 3 ou 5 km traverse 0,16 feu
au lieu de 12, sans s'écarter de la distance demandée. Chaque nouvelle recherche
varie d'elle-même, et ne remet pas en tête ce qu'elle vient de montrer d'ici
(voir [generation.md](generation.md#le-choix-des-propositions)).

**La forme de la sortie** se choisit dans les filtres, sur des dessins : peu
importe, une boucle, étirée, deux ou trois boucles qui repassent au départ, ou des
tours, avec leur nombre. Une forme choisie est tenue strictement : s'il n'y en a
pas d'ici, l'app le dit au lieu d'en proposer une autre (voir
[generation.md](generation.md#choisir-la-forme)).

**Mes parcours** montre le croquis de chaque sortie et de chaque favori à la
place d'une icône : dix « Boucle sud-ouest » se reconnaissent à leur dessin. Une
course libre prend le nom de son moment — « Course du soir », « Vélo du
matin ». En tête, la semaine en grand et son objectif (réglé dans « Mon compte ›
Profil », `goalProgress`), puis trois vignettes : série, défi du mois, progression.
La loupe retrouve par nom, activité ou mois, et trie par date, longueur ou allure.
Les favoris sont en vignettes, deux par ligne, sous « Importer un GPX », toujours en
tête, et leur tri : récents, proches d'ici, distance ou nom, gardé d'une visite à l'autre.

**La progression** (`Progress.jsx`, calculs dans `progress.js`) : semaine, année ou
tout, au toucher du grand chiffre ; l'allure des sorties tranquilles, ramenée à un
temps sur 5 km ; les records. **Le bilan d'un mois** (`MonthReport.jsx`) est un
calendrier de boucles, qui se partage en image.

**Une sortie** (`RunDetail.jsx`) n'a qu'une page, à l'arrivée comme plus tard. La trace
y est en cinq bleus, du plus clair, rapide, au plus foncé : le jaune et le rouge
restent aux passages à surveiller. Une vieille sortie sans trace garde ses
chiffres, et ne montre rien de ce qui lui manque.

**Partager** (`ShareSheet.jsx`, `shareCard.js`) : trois images entières, « Carte », « Sans
carte » et « Photo », puis quatre autocollants à fond transparent. Le fond de carte de la
première (`shareMap.js`) vient d'une carte dessinée hors de l'écran ; sans réseau, sa
vignette disparaît, une phrase le dit et « Sans carte » prend sa place. La trace posée
sur la carte s'arrête à 200 m du départ et de l'arrivée : une boucle part de chez soi.
La photo, prise ou choisie sur le téléphone, est recadrée en son centre et ne s'enregistre
nulle part ; un voile sombre, en haut et en bas, laisse lire le logo et les chiffres.

**Un appui long sur la carte** nomme le lieu et propose quatre choses : partir
d'ici, passer par là, y aller, éviter ce coin (`MapPanels.jsx`). « Passer par là »
ouvre la liste des **étapes**, trois au plus, numérotées sur la carte et reliées
en pointillé ; Lacet choisit leur ordre. Une barre dit ce qu'il faut pour les
relier, et prévient en jaune quand la boucle demandée est trop courte, avec la
longueur qui irait. Les repères se font glisser ; la pastille « 2 étapes », sous
la recherche, les retire d'un ✕.

**La zone à éviter** : le cercle hachuré des outils de carte efface la feuille,
un toucher sur la carte pose le centre (un autre toucher, ou glisser la poignée
du centre, le déplace), un curseur règle
le rayon de 100 m à 2 km, un champ la nomme. Ou un **contour** posé coin par
coin, jamais tracé au doigt, qui se battrait avec le déplacement de la carte —
voir `zones.js`. Ses coins gardent l'ordre des touchers ; deux côtés qui se
croisent sont décroisés (`ringOf`, « 2-opt »), si bien qu'une forme en L reste
un L et que des points posés en désordre ne font pas une étoile. Le « i » de la
carte se pose au-dessus de la carte de réglage (`--zone-cover`). Ses rues pèsent comme un signalement (`engine/blocked.js`) : un mur,
sauf quand le départ est dedans, où la boucle en sort par le plus court. Les
zones gardées se gèrent dans « Mon compte › Mes données › Zones », hachurées sur la carte
quand elles comptent, en pointillés quand elles sont désactivées.

**Le sens de parcours** est marqué par des chevrons le long du tracé. Ce n'est
pas décoratif : les consignes de navigation, le profil altimétrique et
l'orientation par rapport au vent décrivent tous la boucle **dans un sens
précis**. La parcourir à l'envers donne les côtes au mauvais moment, le vent de
face à la fin, et un guidage qui annonce des virages à gauche là où il faut
tourner à droite.

**De petits traits blancs coulent sans fin dans le tracé**, dans son sens : des
gélules courtes et espacées, comme chez RunnrZ, qui se voient d'un coup d'œil
sans suivre la ligne. **Une flèche pleine se pose à quatre-vingts mètres du
départ** et dit par où partir (`startArrowGeoJson`). Sous une page (Mes
parcours, Mon compte, le bilan), la carte est cachée : l'animation s'arrête. MapLibre ne sait pas décaler
des pointillés ; le motif tourne donc en réécrivant `line-dasharray`
(`flowDashes`, `MapView.jsx`), vingt crans par seconde. Chaque cran redessine la
carte : **au bout de vingt secondes sans geste, les traits s'arrêtent** et des
chevrons fixes prennent le relais ; glisser, pincer ou toucher la carte, ou
choisir une autre boucle, les relance. De loin, où une ville entière tient à l'écran, les
traits ne feraient qu'un scintillement : les chevrons reprennent aussi la main,
et la flèche du départ s'efface pour ne pas recouvrir le point de départ. Sur un fond sombre, un liseré blanc
détache le tracé des rues, comme chez RunnrZ ; sur un fond clair, il se fond
dans le halo. En course,
pendant le survol et quand l'iPhone demande de réduire les animations, rien ne
bouge : de petits chevrons fixes, blancs cernés de sombre, prennent le relais
(`arrowIcon`). Ils suivent la géométrie dans le sens où elle est écrite — celui
du parcours — sans calcul.

**Pendant la recherche**, des ondes partent de la porte jusqu'où la boucle peut
aller (la distance divisée par π, ou l'arrivée d'un trajet), et la carte se cadre
dessus. En bas, une ligne suffit : l'étape, « Annuler » et la barre. Si l'iPhone
demande de réduire les animations, les ondes restent immobiles.

**La boucle se dessine** depuis le départ, dans son sens, à chaque nouvelle
proposition choisie : on voit d'un coup d'œil par où elle part et par où elle
revient (`routeDraw.js`). Pas en course, où un détour doit apparaître tout de
suite, ni quand l'iPhone demande de réduire les animations.

**Le survol 3D** : le bouton « 3D » de la colonne de droite fait voler la carte
le long de la boucle choisie, inclinée sur le relief, de la porte à la porte —
dix-sept secondes pour 10 km. Une pastille à la couleur d'accent court sur le tracé,
la caméra la suit en tournant doucement aux virages, la part déjà parcourue
s'allume en blanc, et un compteur en haut donne les kilomètres et l'altitude.
Le relief (Terrain Tiles d'AWS, zoom 12, exagéré 1,5×, ombrage neutre)
n'est chargé que le temps du survol : hors ligne, ou si une tuile d'altitude
échoue, le survol se fait à plat. Toucher la carte met en pause et reprend ; la
faire glisser ou le bouton d'arrêt le termine, et la carte revient à plat sur
toute la boucle. Si l'iPhone demande moins d'animations, la caméra reste fixe
sur la boucle inclinée et seule la pastille avance.

**Les propositions** s'affichent ensemble : la retenue en bleu vif cerclé
de sombre — jaune et rouge là où l'on longe une route —, les autres en bleu pâle. Toucher l'une d'elles sur la carte la met en avant. Chacune porte sa
distance **et sa direction** — c'est elle qui les distingue vraiment, puisque
toutes tombent dans la fourchette demandée. Le nombre se règle dans les filtres :
3, 5, 10 ou 20.

**VoiceOver et clavier.** La recherche de lieu se parcourt aux flèches et se
valide par `Entrée` ; les fenêtres de réglages retiennent le focus tant
qu'elles sont ouvertes et le rendent au bouton d'origine en se fermant ; la
poignée de la feuille se manœuvre aux flèches. Et une région annoncée dit ce
qui vient de se passer — « 5 itinéraires proposés, le premier : Boucle nord,
10 km, note A » — parce que le reste de l'interface change en silence.

**La première ouverture** tient en deux pages (`Welcome.jsx`), après une
animation d'une seconde (`Launch.jsx`) : ce que fait Lacet, puis toi — course ou
vélo, si tu cours souvent, et d'où tu pars. La langue et les unités sont devinées
d'après l'iPhone et se corrigent en haut de la première page ; le reste est dans
Mon compte. La carte du fond est dessinée : elle s'affiche sans réseau.

L'iPhone ne pose sa question sur la position qu'une fois. Elle arrive donc au
toucher de « Ma position », jamais au lancement. Après un refus, la page dit où
changer d'avis (Réglages, puis Lacet) et laisse partir d'une adresse ou d'un
point de la carte ; Lacet ne redemande alors plus rien de lui-même (`useStart.js`).
Sans aucun départ, la carte montre l'Europe de l'ouest, et un premier toucher
s'approche avant que le suivant ne pose le départ.

**Les conseils** (`Tour.jsx`) se lisent d'affilée au premier lancement, avant la
première recherche : la règle, le terrain, le départ, la carte, puis les boucles et
leur note, qu'une image montre puisqu'il n'y en a pas encore. Un toucher passe au
suivant, « Passer » les ferme tous ; l'idée du jour et les messages attendent leur
fin. **Mon compte › À propos › Astuces** les fait revenir. Jusqu'au 25 décembre 2026,
ils venaient un par un, et l'on avait cherché plusieurs boucles sans en avoir lu un
seul. Les seuils exacts des notes sont dans **À propos › La note A, B ou C**.

**Un seul message à la fois** (`messages.js`, `Messages.jsx`) : une icône, trois
mots, une précision, et le bouton qui répare. Ce qui touche à la sécurité passe
d'abord, en jaune ; puis ce qui manque (rues, relief) ; puis le reste. Quand
plusieurs attendent, des points les comptent et un toucher passe au suivant.
Il y en avait jusqu'à huit empilés, qui repoussaient les boucles hors de l'écran.

**Une sortie coupée** (`ResumePanel.jsx`) prend la place de l'accueil pendant douze
heures : ce qui était couru, sa trace sur la carte, « Enregistrer », « Reprendre »,
et « Oublier cette sortie », qui demande confirmation.

## Réglages

**Mon compte** tient sur une seule page : le profil, Lacet+, quatre tuiles
« En course » (Voix, Écran de course, Automatique, Contact d'urgence — dans
l'app seulement), puis « Avant de partir » (Recherche, Accueil) et « L'app »
(Apparence, Langue et unités, Cartes hors ligne, Mes données, À propos).
Chaque ligne montre le réglage du moment : on le lit sans ouvrir la page. Il y
avait dix-sept pages sous deux onglets ; il en reste onze (`accountSections.js`).
Une page se quitte en glissant vers la droite (`useSwipeBack.js`).

Un réglage se choisit sur une image de ce qu'il change plutôt que dans un menu
(`AccountParts.jsx` pour les morceaux, `AccountPics.jsx` pour les dessins) :

- **Voix** : la phrase dite au kilomètre, dont on touche les morceaux, et
  « Écouter ». Elle sort de la fonction que la course emploie (`milestoneSpeech`) :
  l'aperçu ne peut pas promettre autre chose. Plus bas, « Choisis la voix » : les
  voix de l'iPhone, qu'on entend en les touchant (`guidage.md`).
- **Écran de course** : le panneau de la sortie en petit, dont on règle les
  deux cases à droite de la distance (`liveTile`, `RunPanel.jsx`). « Auto » garde
  l'écran habituel : l'allure (la vitesse à vélo), puis ce qu'il reste. La page
  laisse aussi l'écran se mettre en veille, et coupe les infos de l'écran
  verrouillé et de la Dynamic Island. « Virages sur ta montre » envoie chaque
  virage en notification ; éteint au départ, il demande l'autorisation.
- **Accueil** : l'accueil en petit, où l'on montre ou cache les onglets Séance,
  Aller à… et Libre, les raccourcis et les boutons. « Boucle », la longueur et
  l'allure restent toujours ; sans autre onglet, la rangée disparaît et la carte
  gagne sa hauteur. Un onglet caché revient le temps d'un trajet (« Y aller »,
  depuis la carte). Un filtre caché
  revient à sa valeur habituelle, sauf l'activité, qui garde la sienne. « À
  l'ouverture » choisit Boucle, Aller à…, ou le dernier utilisé.
- **Mes données** : la place prise, la sauvegarde, les passages signalés et les
  zones, puis « Tout effacer », en rouge et en deux temps.
- **À propos** : Noter, M'écrire, Astuces, puis les textes légaux. L'essentiel s'y lit
  sans réseau, et une ligne mène à la version complète, sur le site.

« Offrir un café » est une carte en bas de Mon compte, sur iPhone seulement : c'était une
petite case d'À propos, que personne ne trouvait. Le paiement passe par l'App Store ;
avant la sortie, la carte dit « Bientôt » et ne se touche pas.

Les notes acceptées, la direction, la forme et ce qu'on évite ne sont plus dans
Mon compte : ils étaient en double avec la page des filtres.

Les réglages d'accessibilité d'iOS sont suivis : **Réduire la transparence**
rend pleines les surfaces posées sur la carte (plus de flou), **Augmenter le
contraste** renforce les filets et le texte secondaire (`01-base.css`).

**Mon compte › Apparence** règle la couleur d'accent (bleu, violet, framboise,
vert — chacune avec sa teinte pour le thème clair et pour le sombre, le blanc
dessus à 4,5:1), le thème — sombre, clair, ou « Auto », qui suit l'iPhone en
direct —, le fond de carte, le logo et la taille du texte (normale ou grande,
+15 % ; les très grands chiffres de course ne bougent pas). **Langue et
unités** règle la langue (« Comme l'iPhone » par défaut, `languageChoice` dans
`i18n.js`) et les kilomètres ou les miles. Le choix se pose en
attributs sur `<html>` avant le premier rendu (`appearance.js`, appelé par
`main.jsx`), sans passer par les couleurs d'origine ; la barre d'état d'iOS
suit le thème. Il est gardé dans le magasin de l'app : « Tout effacer » le
remet à zéro, une restauration le reprend.

**Les boutons** : un seul à la couleur d'accent par écran, haut de 56 px ; les autres sont gris, et
ce qui efface est rouge et le dit. L'onglet actif se lit à son texte plein et à
son icône en couleur. Un « + » bleu marque une option de Lacet+. Toucher
la carte ne réduit rien : l'accueil et les propositions restent comme on les a
laissés.

Côté moteur Python, `backend/.env` (copie `.env.example`) :

| Variable | Défaut | Rôle |
|---|---|---|
| `LACET_ELEVATION_PROVIDER` | `ign` | `ign` (France, 1–5 m) · `opentopodata` (monde) · `none` |
| `LACET_ELEVATION_SAMPLE_M` | `50` | Un point d'altitude tous les N mètres. Voir « Le dénivelé annoncé, et celui qu'on monte ». |
| `LACET_ASCENT_THRESHOLD_M` | `1.0` | Seuil d'hystérésis du D+ (modèle fin, après lissage). Sans lui, le bruit du modèle d'altitude gonfle le dénivelé ; trop haut, il rabote les côtes. |
| `LACET_SECTORS` | `16` | Directions explorées. Moins = plus rapide, plus = plus varié. |
| `LACET_MAX_CANDIDATES` | `32` | Boucles brutes générées avant filtrage. Quatre formes × huit orientations. |
| `LACET_CACHE_TTL_DAYS` | `14` | Durée de vie du cache OSM. Passée cette date on retélécharge — mais si tous les miroirs sont muets, l'extrait périmé sert quand même. |
| `LACET_OVERPASS_ROUNDS` | `2` | Tours complets de la liste des miroirs avant d'abandonner. |
| `LACET_GRAPH_CACHE_NODES` | `320000` | Plafond du cache de graphes, en nœuds. À baisser sur un hébergeur étroit : c'est ce qui décide de la mémoire occupée. |
| `LACET_GRAPH_CACHE_ENTRIES` | `4` | Nombre de zones gardées en mémoire, quel que soit leur poids. |

Pour ajouter les fonds **Mapbox**, crée un compte gratuit sur mapbox.com, copie
le jeton public par défaut (il commence par `pk.`) et crée `frontend/.env` :

```
VITE_MAPBOX_TOKEN=pk.ton_jeton
```

Relance `npm run dev` : deux fonds s'ajoutent au sélecteur — Nature,
le style **Mapbox Outdoors** (sentiers, courbes de niveau, ombrage du relief : le plus
utile pour courir hors des villes), et Satellite. Ils passent par les
tuiles image de Mapbox (« Static Tiles »), prévues pour les bibliothèques
tierces comme MapLibre ; la formule gratuite couvre largement un usage
personnel. Leur feuille de style vectorielle, elle, désigne ses données par des
adresses `mapbox://` que MapLibre ne sait pas lire.

Sans jeton, le fond par défaut est **Nuit** (ou **Clair** en thème clair) : la
carte sombre d'OpenFreeMap, repeinte au chargement (`paintNight`, `mapPaint.js`) :
fond éclairci, bois en vert, relief ombré, noms de rues en 13 px. Gratuit,
mondial, sans clé. Tous ces
fonds dessinent les mêmes données OpenStreetMap ; ce qui change, c'est le rendu.
