# La sécurité

[← Lacet](../README.md) · [Toute la documentation](README.md)

## Le moteur de sécurité

C'est le cœur du produit. Six couches, dans `backend/app/safety/`.

**L0 — exclusion** (`exclusion.py`). Autoroutes, voies rapides, tunnels sans
trottoir, chemins interdits aux piétons : retirés du graphe. Pas pénalisés,
**absents**. Aucune pondération ne peut les faire revenir. Depuis le 12 décembre
2026, les via ferrata, les voies de bus et les chaussées où le piéton (ou le
vélo) doit prendre le chemin d'à côté (`use_sidepath`) aussi — voir
[la mesure hors de France](#la-note-hors-de-france).

**Les chemins disparus** aussi — la première plainte contre les apps de boucles :
un sentier sur la carte, des ronces sur le terrain. OpenStreetMap le dit souvent.
Abandonnés (`abandoned=yes`, `disused=yes`, ou `abandoned:highway` égal au
`highway` de la voie) ou sans trace visible (`trail_visibility=horrible|no`) :
exclus dans tous les modes. Mal tracés (`trail_visibility=bad`, `informal=yes`,
`smoothness=impassable`) : exclus hors mode Sentier, qui les cherche — sauf
`impassable` à vélo, où aucune roue ne passe. Une ancienne piste devenue sentier
(`highway=path` + `disused:highway=track`) reste : c'est la piste qui est
désaffectée. Mesuré autour de Guebwiller, Soultz, Buhl, Wuenheim et Lautenbach,
boucles de 10 km : en Mixte, 6 boucles sur 25 empruntaient ces chemins, jusqu'à
1,9 km ; aucune après, toujours 25 boucles à la bonne distance, 18 notées A au
lieu de 20. Une pénalité ×5 en gardait 19, mais laissait une boucle Sentier sur
64 m de chemin abandonné. Le réseau ne perd que ces voies — 3 à 8 km sur 1 100 —,
sans morceau isolé avec elles. Les voies qui ne portent
plus de `highway` du tout (`abandoned:highway=*` seul) ne sont jamais
téléchargées.

**L1 — le risque** (`risk.py`) :

```
risque = ((v − 40) / 30)² × (1 − sep / 2)
```

Le seuil de 40 km/h est le calibrage central : en dessous, courir sur la chaussée
est normal, et une app qui imposerait un détour serait inutilisable.

| Voie | risque | verdict |
|---|---|---|
| Rue à 30, ou trottoir | 0 | — |
| Rue à 50 sans trottoir | 0,11 | normal |
| Voie communale sans limite taguée (comptée à 60) | 0,44 | pénalisée |
| Route à 70 sans trottoir | 1,00 | acceptable |
| Route à 80 avec accotement | 0,89 | acceptable |
| Route à 80 sans rien | 1,78 | **exposé** |
| Voie rapide | — | exclue en L0 |

Les voies communales (`unclassified`) sont limitées à 80, mais on n'y roule pas
à 80 : étroites, sans marquage, elles desservent des hameaux et des vignes.
Comptées à 80, elles valaient une départementale, et autour de Meursault la
recherche à pied ne rendait que des tours de 2 km répétés quatre fois ; comptées
à 60, cinq vraies boucles notées A ou B. Une limite taguée l'emporte toujours.

La séparation dépend du sport : un trottoir protège un coureur, pas un cycliste —
lui a besoin d'une bande ou d'une piste cyclable. Une piste cyclable, elle, protège
les deux : pas de voitures.

**Chaque sport ses droits d'accès.** À vélo, ce qui ouvre ou ferme une voie se lit
sur `bicycle`, pas sur `foot` : une piste interdite aux piétons (`foot=no`) reste à
lui, un `access=no` se rouvre par `bicycle=yes`. Et **les sens uniques
s'appliquent à vélo** (`oneway`, giratoires), sauf contresens cyclable
(`oneway:bicycle=no`, bandes `opposite`). Mesuré dans le centre de Lyon : avant,
les trente-deux boucles vélo candidates remontaient toutes un sens interdit — dix-sept
kilomètres en tout ; après, aucune. À pied, rien ne change : un sens unique ne
s'impose pas au piéton. Une boucle vélo qui emprunte un sens unique ne se propose
pas « dans l'autre sens ». Les voies piétonnes — trottoirs, rues piétonnes — se
roulent au pas : elles coûtent quatre fois leur longueur à vélo, sauf ouvertes
aux vélos (`bicycle=yes`). Les rues piétonnes y échappaient jusqu'ici, faute de
voitures, et les boucles traversaient le centre piéton comme une piste.

**Voies sans voitures d'abord** — une case des filtres, cochée par défaut, propre
à l'app (`engine/weights.js`). La sécurité seule ne départage pas une piste d'une
rue à 30 : le moteur prenait la plus courte, et longeait une zone commerciale à
Guebwiller plutôt que la piste cyclable d'à côté. Pistes, chemins et allées
coûtent désormais 0,6 fois leur longueur ; la route ne sert que là où il n'y a
pas d'autre passage, ou pour varier les boucles. Sur cet exemple : 890 m sur la
piste au lieu de 197, pour 78 m de plus. Le trottoir dessiné à part ne compte
pas — il longe la rue. Et le bonus ne va qu'aux surfaces que le terrain choisi
accepte : un chemin de terre n'est pas une piste pour un vélo de route. Sans
cette borne, une boucle vélo « Route » de 30 km autour de Meursault passait à
31 % dans les vignes ; autour de Guebwiller, la part goudronnée des boucles
« Route » passe de 50 à 60 % à pied, de 71 à 77 % à vélo.

**Régénérer montre d'autres boucles.** Tourner les polygones change les sommets
visés, pas les meilleures rues : une régénération sur deux remontrait une boucle
déjà vue. Le moteur garde les boucles montrées depuis la dernière recherche
ordinaire et fait passer les neuves devant ; sur Beaune et Lyon, les boucles
régénérées déjà vues à plus de moitié passent de 67 sur 165 à 21 — celles qui
restent, c'est que le coin n'en offre pas d'autres. Valider les filtres sans
rien y changer régénère aussi.

**L2 — la règle du doute** (`risk.py`). Le tag `sidewalk` manque sur la majorité
des rues françaises. L'inférence est **asymétrique** : trottoir probable en zone
bâtie à 50 km/h ou moins, aucun trottoir supposé ailleurs. Un faux positif en
ville est gênant ; en rase campagne il est dangereux. En cas de doute, on pénalise.

**En ville ou non**, dans l'ordre : le panneau, quand il est noté
(`source:maxspeed=DE:rural`…) ; une zone habitée dessinée (`landuse`) ; la
densité des **rues** alentour, sans les pistes, les chemins ni les voies
communales, qui quadrillent aussi la campagne. La question se pose tronçon par
tronçon, pas une fois pour toute la route.

**L3 — le portail** (`gate.py`). Une bonne pondération ne suffit pas : le routeur
empruntera quand même 800 m de départementale s'il n'a pas mieux. Contrôle après
génération, règles binaires, un candidat qui échoue est **jeté**.

| Critère (« A » et « A et B ») | À pied | À vélo |
|---|---|---|
| Part du parcours exposée | > 3 % | > 8 % |
| Portion exposée continue | > 150 m | > 1 000 m |
| Traversées non protégées, sortie ≤ 10 km | > 2 | > 3 |
| … par tranche de 10 km au-delà | +4 | +5 |
| Tunnel sans trottoir | > 0 m | > 0 m |
| Écart de bouclage | > 50 m | > 50 m |
| Tracé parcouru deux fois | > 25 % | > 25 % |

Le seuil de portion continue est le plus important : traverser une
départementale sur 20 m va, la longer sur 900 m non. Un critère en pourcentage
seul laisse passer le second.

**Pourquoi les seuils dépendent du sport.** Un coureur peut presque toujours
éviter une départementale — trottoir, chemin, rue parallèle. Un cycliste roule
sur la chaussée par définition : sur une boucle de 80 km au départ de Lyon, il
n'existe aucun itinéraire sans plusieurs kilomètres de départementale. Avec les
seuils de la course, ce réglage rejetait **tout** — onze candidats sur quinze
pour ce seul motif — et l'app ne proposait rien. Un mode qui ne rend jamais de
résultat ne protège personne.

**Pourquoi le budget de traversées grandit avec la distance.** Un nombre fixe ne
peut pas couvrir une plage de 0,8 à 250 km. La mesure sur des villes réelles est
sans ambiguïté :

| | Traversées non protégées, par 10 km |
|---|---|
| Lyon, 10 km à pied | 0 |
| Lyon, 30 km à vélo | 0 à 1 |
| Semi-marathon en Bourgogne | 5,7 à 11,4 |
| 80 km à vélo au départ de Lyon | 4,4 à 12,2 |

En ville, le seuil ne sert jamais. En rase campagne, il rejetait absolument tout,
y compris les meilleurs candidats disponibles. Le supplément ne démarre donc
qu'au-delà de 10 km — une sortie urbaine garde exactement les seuils d'avant — et
l'écart entre candidats reste discriminant : sur 80 km à vélo ils s'étalent de 35
à 98 traversées, et le portail continue d'écarter la moitié la moins bonne.

**Une traversée en décalé compte une fois.** Le chemin d'en face ne tombe pas
toujours pile en face : on rejoint la départementale, on la longe quatre ou
cinq mètres, on la quitte. Le moteur comptait une traversée en la rejoignant
et une autre en la quittant — autour de Guebwiller et de Soultz, toutes les
traversées par les vignes l'étaient, à cinq mètres d'écart, et une seule
départementale épuisait les deux que tolère le portail. Deux traversées à
moins de 25 m l'une de l'autre le long du parcours n'en font plus qu'une
(`CROSSING_MERGE_M`, `routing/loops.py`) ; les tours d'une boucle répétée, qui
repassent au même endroit des kilomètres plus loin, comptent toujours chacun.

**Le côté de la route.** Le Code de la route (article R412-36) demande au
piéton, hors agglomération et sans trottoir ni accotement praticable, de
marcher **sur le bord gauche**, face aux voitures : il voit venir ce qui
arrive et peut s'écarter. C'est le côté par défaut de l'app (`side`, réglé dans
« Mon compte › Itinéraire ») ; on peut choisir la droite, ou « indifférent ».
Là où les données le permettent, le tracé en tient compte : il fait le tour
des ronds-points de ce côté (voir [generation.md](generation.md)), et la voix
le rappelle à l'entrée. Ailleurs, OpenStreetMap ne dit presque jamais de quel
côté est le trottoir : autour de Guebwiller et de Soultz, 3 à 4 % des rues ont
un tag `sidewalk`, et les trottoirs dessinés à part se comptent par dizaines.
Le côté se choisit alors sur place. À vélo, on roule à droite et le réglage
ne change rien.

**L4 — la nuit** (`night.py`). Un modèle distinct, qui inverse le premier. De
jour on s'éloigne du trafic ; de nuit, un sentier isolé devient le pire choix.

**L5 — la forme** (`geo.roundness`). Le quotient isopérimétrique `4πA/P²`
distingue une boucle d'un aller-retour dont le retour passe par la rue parallèle :
ce dernier ne se recoupe jamais, donc le critère de recouvrement ne le voit pas.

## La note A, B, C

La lettre affichée sur chaque proposition résume **la sécurité du tracé, et
elle seule** — pas sa beauté, pas sa longueur, pas son dénivelé.

| Note | Condition |
|---|---|
| **A** | Presque rien à surveiller. À pied : au plus 5 % du parcours au bord d'une route passante, jamais plus de 300 m d'affilée. Partout : au plus 1 % au contact direct du trafic, 2 % sur des routes à 70 sans trottoir, **et au plus une** traversée non protégée. |
| **B** | Quelques passages. À pied : au plus 15 % au bord d'une route passante, jamais plus de 800 m d'affilée. Partout : au plus 3 % au contact du trafic. C'est aussi la note d'une boucle sans aucune exposition mais qui traverse plusieurs fois une voie rapide sans passage protégé. |
| **C** | De longs passages. N'apparaît que si l'on accepte « Toutes » les notes, ou s'il n'y a rien de mieux — et l'app le dit alors. |

**Une « route passante »** se roule à plus de 30 km/h, sans trottoir confirmé par
la carte (`is_unsure`, `risk.py`). En ville, le trottoir reste supposé dans les
petites rues ; celui d'une grande rue (primaire, secondaire, tertiaire) ne l'est
plus : il est « à confirmer ». La règle vient d'une sortie de 15 km notée A qui
longeait près de quatre kilomètres de ces routes : elle vaut désormais C. Le
routeur les évite aussi, à trois fois leur prix (`UNSURE_FACTOR`, `weights.py`).
À vélo, on roule sur la chaussée : rien ne change.

**Les notes acceptées** se choisissent dans « Mon compte » : « A », « A et B »
(par défaut) ou « Toutes » — `strict`, `safe`, `standard` dans le code. Mesuré sur
36 recherches à pied autour de Guebwiller, de Colmar et de Strasbourg, avec les
cartes du 22 décembre 2026 : 164 boucles, 123 A et 41 B, et 0,36 km de route
passante par boucle au lieu de 0,97. Dans les petits villages de plaine, le choix
se resserre : 110 boucles au lieu de 135 sur 32 recherches ; l'app le dit
(`meta.fewer`).

**Un favori d'avant** se renote quand on ouvre « Mes parcours » : l'app reconnaît
ses rues sous son tracé (`regrade.js`). Tant qu'elle n'y arrive pas, il porte
« ancienne note ».

« Au contact du trafic » a un sens précis : un tronçon dont le risque dépasse
1,5, c'est-à-dire une route à 80 km/h ou plus sans trottoir ni accotement. Une
rue à 50 et une route à 70 n'y entrent pas — sinon la note serait C partout et
ne dirait plus rien.

**Les routes à 70 se disent quand même.** Elles ne comptaient nulle part : à
Issenheim, une boucle de 10 km longeait la D 429 sur 607 m sans trottoir connu,
était notée A et annonçait « aucune portion au contact direct du trafic ». Au-delà
de 2 % du parcours (`MAX_FAST_FOR_A`), ces routes font passer la boucle de A à B,
jamais à C, et le détail en donne les mètres. Le portail, lui, n'a pas bougé. Sur
300 boucles à pied autour de Guebwiller, cinq A sont devenus des B.

Le détail sous la proposition dit ce qui fait baisser la note, et l'app prévient 120 m avant chaque
traversée.

**Une traversée isolée garde le A.** Une boucle entièrement sur trottoirs qui
coupait une seule fois une départementale était notée B. Mesuré avec l'ancienne règle à
pied sur huit départs autour de Guebwiller (5 à 21 km, 159 boucles) : 54 des
58 B ne l'étaient que pour leurs traversées, dont 36 pour une seule. Le B ne
distinguait plus une route coupée une fois d'une boucle qui en enchaîne
plusieurs. Depuis, le A tolère une traversée (`MAX_CROSSINGS_FOR_A`) : 146 A et
13 B sur les mêmes recherches.

Le classement, lui, n'a presque pas bougé. Une A avec une traversée recule d'un
demi-cran (`CROSSING_A_PENALTY`, 0,45) : elle passe derrière les A sans
traversée, mais toujours devant une B. Sans ce retrait, les boucles proposées
sans aucune traversée passaient de 101 à 87 ; avec, il en reste 100, et la tête
de liste ne change pas.

**Les seuils du portail ne limitent pas.** Sur ces mêmes recherches, les
desserrer (250 ou 400 m exposés d'affilée, 3 traversées, 5 % exposé) rend
exactement les mêmes 159 boucles : 31 recherches sur 32 trouvent déjà leurs cinq
boucles sûres, et le portail n'écarte que des candidats qui n'auraient pas été
retenus. Ils restent donc tels quels.

### La note hors de France

Mesuré le 12 décembre 2026 sur les archives de rues : 33 départs, des villes et
des campagnes, dans les onze pays où l'on peut courir en boucle (sans Monaco ni le
Liechtenstein), à pied (5, 10 et 16 km) et à vélo (30 km), avec « A et B ». Chaque rue
empruntée est relue avec ses étiquettes brutes
(`(cd frontend && npx vite-node scripts/measure_grades.mjs)`).

| Dans les boucles notées A | Avant | Après |
|---|---|---|
| Via ferrata, voie de bus, échelle | 1,8 km (Zermatt : 1,1 km dans une seule boucle) | 0 |
| Grandes routes sans limite notée, jugées « en ville » | 103 km (Galice : 7 km dans une seule boucle) | 69 km, dans de vraies villes (Braga, Estremoz) ou sur panneau d'agglomération |
| Boucles à pied A / B / C | 392 / 95 / 0 | 382 / 101 / 2 |
| Boucles à vélo A / B / C | 51 / 104 / 4 | 44 / 109 / 6 |

Les 132 recherches rendent toujours toutes des boucles ; deux à pied passent par
le repli sur toutes les notes, annoncé à l'écran.

La règle des rues se juge sur les routes dont la limite est connue, autour des
mêmes départs. Compter toutes les voies (15 km dans 1,44 km²) prenait pour la ville
264 km de routes à 70 et plus, sur 1 366 ; compter les rues seules (12 km) en prend
110. En échange, 560 km de rues à 50 passent pour la campagne au lieu de 445, sur
2 646 : l'app y est trop prudente, sans danger. Se fier aux seules zones dessinées
tombait à 38 km, mais perdait les deux tiers des villes.

**Ce qui reste supposé.** Une voie communale sans limite notée compte à 60 km/h,
comme en France : 89 km sur l'ensemble des boucles A, surtout en Galice, en
Émilie et autour de Meursault. Les routes nues à 70 km/h y pèsent 20 mètres en tout.

**Ce que dit le pourcentage de la carte de parcours.** « 64 % hors chaussée »
compte les trottoirs et les chemins **connus d'OpenStreetMap**, et rien d'autre :
une rue calme dont le trottoir n'est pas noté n'y figure pas. Il s'affichait
« protégé », et la bande, toute verte, appelait son vert « voie protégée » : on
lisait que la moitié d'une boucle courue sur trottoirs était livrée aux
voitures. Le vert de la bande se nomme désormais « voie calme ou protégée ».

**Les propositions sont classées par réglages, puis par note.** D'abord celles
qui tiennent le dénivelé et le terrain demandés — une demande de plat ou de
sentier est un réglage, et toute proposition a passé le portail du mode choisi
(voir [la génération](generation.md#la-préférence-de-terrain)). Puis, à
réglages tenus, une A passe toujours devant une B, même si la B est plus ronde,
mieux calibrée ou dans une direction plus originale. Ce n'était pas le cas à
l'origine : les traversées non protégées comptaient dans la note sans compter
dans le score, et l'app pouvait afficher un B en tête suivi de A — se
contredisant sous les yeux de l'utilisateur. À note égale, le score départage :
distance, exposition fine, forme, variété, dénivelé.
