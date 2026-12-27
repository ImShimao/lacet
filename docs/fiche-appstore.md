# La fiche App Store

[← Lacet](../README.md) · [Publier sur l'App Store](publication.md)

Les textes à copier dans App Store Connect. `python scripts/fiche_appstore.py`
vérifie qu'ils tiennent dans les limites d'Apple : à relancer après chaque retouche.

Trois règles tenues partout : ne rien promettre sur la sécurité, dire ce qui
demande Lacet+, ne citer aucune autre marque. Les mots-clés ne répètent ni le
nom ni le sous-titre, qu'Apple cherche déjà.

## Français

### Nom (30 caractères)

```text
Lacet : boucles de course
```

### Sous-titre (30 caractères)

```text
Des parcours notés et guidés
```

### Texte promotionnel (170 caractères)

```text
Dis combien tu veux courir : Lacet trouve des boucles qui reviennent à ta porte, estime le trafic sur chacune, et te guide à la voix.
```

### Mots-clés (100 octets)

```text
jogging,footing,running,vélo,trail,itinéraire,gps,marathon,semi,dénivelé,gpx,fractionné,carte
```

### Description (4000 caractères)

```text
Choisis une distance ou une durée. Lacet te propose des boucles qui partent de chez toi et y reviennent, puis te guide à la voix, écran verrouillé.

DES BOUCLES, PAS DES ALLERS-RETOURS
• Trois propositions par recherche, qui partent dans des directions différentes
• À pied ou à vélo, sur route, sur sentier ou un peu des deux
• Plat, vallonné ou avec des côtes : Lacet te prévient quand c'est peu probable autour de toi
• Les pistes, chemins et allées sans voitures d'abord, si tu veux
• Après quelques sorties, une idée de boucle par jour, déjà tracée

CHAQUE BOUCLE EST NOTÉE A, B OU C
Lacet regarde chaque tronçon : vitesse de la voie, trottoir ou piste séparée, éclairage, traversées. La note dit à quel point la boucle reste à l'écart du trafic, et la carte montre où rester attentif.
Cette note est une estimation d'après OpenStreetMap, pas une garantie. La carte peut ignorer un trottoir manquant ou un chantier : regarde la route et reste seul juge de ton parcours.

LAISSE-TOI GUIDER
• Chaque virage annoncé à l'avance, puis au bon moment ; ta musique baisse le temps de parler
• Le prochain virage, tes kilomètres et l'heure du retour sur l'écran verrouillé
• Tu t'écartes ? Lacet recalcule un chemin en essayant de tenir la distance prévue
• Pause automatique aux feux
• Une alerte avant les traversées sans passage protégé

APRÈS LA SORTIE
• Ta trace coloriée par allure, tes temps au kilomètre, ton dénivelé, tes records
• Une image à partager, ou un fichier GPX pour ta montre
• Tes semaines d'affilée, le défi du mois et ta progression
• Tes anciennes sorties, reprises des fichiers de ta montre (GPX, TCX, FIT)

AVEC TES PROCHES
• Envoie une boucle par un lien : la carte et la note s'ouvrent dans un navigateur, sans installer l'app, et ton point de départ peut rester caché
• Un bouton prépare un SMS pour ton contact, avec ta position et un lien qui ouvre la carte. Il n'appelle pas les secours : en cas d'urgence, compose le 112.

TES SORTIES RESTENT SUR TON IPHONE
Pas de compte, pas de publicité. Les boucles sont calculées sur ton téléphone. Tes sorties, tes favoris et tes réglages n'en sortent que si tu les partages.

LACET+ (ABONNEMENT FACULTATIF)
• Jusqu'à 20 boucles par recherche au lieu de 3
• Tes séances : écris-en une comme tu la dirais, « 8 fois 1 min vite, 1 min doucement ». Lacet cherche où la courir, et la voix dit quand changer
• Aller d'un point A à un point B, passer par un lieu choisi, contourner une zone
• Cartes hors ligne de zones entières
• Survol 3D, et boucles comparées côte à côte
• Fonds de carte Satellite et Nature
• Douze logos au choix pour l'app
La note A, B, C, le guidage à la voix et le SMS à un proche restent gratuits.

Abonnement mensuel ou annuel ; le prix s'affiche dans l'app avant l'achat. Le paiement est débité sur ton compte Apple. L'abonnement se renouvelle automatiquement, sauf résiliation au moins 24 heures avant la fin de la période, dans les réglages de ton compte Apple.

OÙ ÇA MARCHE
France (outre-mer compris), Monaco, Andorre, Belgique, Luxembourg, Pays-Bas, Allemagne, Suisse, Liechtenstein, Autriche, Italie, Espagne et Portugal.
L'app parle français, anglais, allemand, espagnol, italien, portugais et néerlandais.

L'utilisation prolongée du GPS en arrière-plan peut réduire l'autonomie de la batterie.

Données cartographiques © les contributeurs d'OpenStreetMap.
Conditions d'utilisation : https://www.apple.com/legal/internet-services/itunes/dev/stdeula/
Confidentialité : https://lacet.lacet.workers.dev/confidentialite.html
```

## English

À ranger dans « Anglais (Royaume-Uni) » : c'est
[l'anglais que montrent les App Store](https://developer.apple.com/help/app-store-connect/reference/app-information/app-store-localizations/)
des treize pays. Rangés dans « Anglais (États-Unis) », ces textes n'y serviraient
pas : un Allemand ou un Italien risquerait de lire la fiche en français.

### Name (30 caractères)

```text
Lacet: Running Loops
```

### Subtitle (30 caractères)

```text
Graded routes, voice guidance
```

### Promotional text (170 caractères)

```text
Say how far you want to run. Lacet finds loops that bring you back to your door, estimates the traffic on each one, and guides you by voice.
```

### Keywords (100 octets)

```text
jogging,run,cycling,planner,generator,gps,navigation,trail,marathon,elevation,gpx,map,bike,interval
```

### Description (4000 caractères)

```text
Pick a distance or a duration. Lacet suggests loops that start at your door and bring you back, then guides you by voice with your screen locked.

LOOPS, NOT OUT-AND-BACKS
• Three suggestions per search, heading in different directions
• On foot or by bike, on roads, on trails or a bit of both
• Flat, rolling or hilly: Lacet warns you when that is unlikely around you
• Car-free tracks, paths and lanes first, if you like
• After a few runs, one loop idea a day, already drawn

EVERY LOOP IS GRADED A, B OR C
Lacet looks at every stretch: speed limit, sidewalk or separate path, lighting, crossings. The grade tells you how well the loop keeps away from traffic, and the map shows where to pay attention.
The grade is an estimate based on OpenStreetMap, not a guarantee. The map may not know about a missing sidewalk or roadworks: watch the road and remain the sole judge of your route.

JUST FOLLOW THE VOICE
• Every turn announced ahead of time, then at the right moment; your music lowers while it speaks
• The next turn, your distance and your return time on the lock screen
• Off route? Lacet finds a new way and tries to keep the distance you planned
• Auto-pause at traffic lights
• An alert before unprotected crossings

AFTER YOUR RUN
• Your track coloured by pace, your kilometre splits, elevation and records
• A picture to share, or a GPX file for your watch
• Your weekly streak, a monthly challenge and your progress
• Your past runs, brought in from your watch's files (GPX, TCX, FIT)

WITH FRIENDS AND FAMILY
• Send a loop as a link: the map and the grade open in a browser, no app needed, and your starting point can stay hidden
• A button prepares a text message to your contact, with your location and a link that opens the map. It does not call the emergency services: in an emergency, dial 112.

YOUR RUNS STAY ON YOUR IPHONE
No account, no ads. Loops are computed on your phone. Your runs, favourites and settings only leave it if you share them.

LACET+ (OPTIONAL SUBSCRIPTION)
• Up to 20 loops per search instead of 3
• Your workouts: write one the way you would say it, "8 times 1 min fast, 1 min easy". Lacet finds where to run it, and the voice tells you when to switch
• Go from A to B, pass through a place you pick, steer around an area
• Offline maps of whole areas
• 3D flyover, and loops compared side by side
• Satellite and Nature map styles
• Twelve logos to choose from for the app
The A, B, C grade, voice guidance and the text message to a contact stay free.

Monthly or yearly subscription; the price is shown in the app before you buy. Payment is charged to your Apple Account. The subscription renews automatically unless cancelled at least 24 hours before the end of the period, in your Apple Account settings.

WHERE IT WORKS
France (including its overseas departments), Monaco, Andorra, Belgium, Luxembourg, the Netherlands, Germany, Switzerland, Liechtenstein, Austria, Italy, Spain and Portugal.
The app speaks English, French, German, Spanish, Italian, Portuguese and Dutch.

Continued use of GPS running in the background can decrease battery life.

Map data © OpenStreetMap contributors.
Terms of use: https://www.apple.com/legal/internet-services/itunes/dev/stdeula/
Privacy policy: https://lacet.lacet.workers.dev/en/confidentialite.html
```

## Notes pour le relecteur

### Review notes (4000 octets)

```text
Lacet suggests running and cycling loops that start and end at the same place, then guides the user by voice. No account or sign-in is needed.

HOW TO TEST WITHOUT GOING OUTSIDE (about 3 minutes)
Lacet covers France and its neighbours only, so we built a way to try it from anywhere:
1. Open the app, tap "Get started", then "My location", and allow access "While Using the App". A few tips follow: tap "Skip".
   To test without sharing your location, tap "An address" instead, type "Cupertino" and choose it.
2. Tap "Find my loop". Outside our area, the app says it is not covered yet and shows a "Try it in Annecy" button. Tap it.
3. Loops appear around Annecy, France, each graded A, B or C. Tap the line with the large letter to see why.
4. Tap "Start". If the app offers to download the area, choose "Go without downloading". If iOS asks for your location at that point, either answer works.
5. The run is simulated: the position follows the loop on its own, and the screen says "Simulated run". Please turn the volume up to hear each turn. With location access allowed, lock the screen to see guidance continue there.
6. To finish, tap "Pause", then "Finish". The summary screen appears.

BACKGROUND MODES
- Location: during a run the phone is locked, in a pocket or armband. The app needs the position to announce turns and record the track. Tracking starts only when the user taps "Start" and stops when the run ends.
- Audio: turn-by-turn instructions are spoken while the screen is locked, lowering the user's music for a moment.
- Motion & Fitness: the barometer measures the climb. Optional.

SUBSCRIPTION (LACET+)
- Where to find it: "My account" tab > "Lacet+" > "See the plans". Prices, duration, terms, privacy policy and "Restore purchases" are on that screen.
- Our beta testers get every Lacet+ feature for free. The app recognises them by the sandbox receipt, which the review environment also uses, so you may see Lacet+ features already unlocked and the label "Free during the beta". The offer stays available there and can be purchased in the sandbox. App Store users do not have these features until they subscribe.
- "Buy Lacet a coffee", at the bottom of "My account", is an optional tip. It unlocks nothing.

SAFETY
- The A, B, C grade is an estimate computed from OpenStreetMap data. The app and its description say that it is not a guarantee.
- The SOS button (press and hold) only prepares a text message to a contact chosen by the user, who sends it themselves. The app says that it does not call the emergency services.

PRIVACY
Loops are computed on the device. Runs, favourites and settings stay on the iPhone. No ads, no analytics. RevenueCat validates purchases with an anonymous identifier.
"Milo", who reads a workout typed by the user (Workout tab), is a set of written rules running on the device, not an AI service.
A loop sent to a friend travels inside the link itself: nothing is stored on our website.

Contact: contact.lacetapp@gmail.com
```

## Les autres cases

| Case | Réponse |
|---|---|
| Langues | Français (principale) et anglais (Royaume-Uni) |
| Catégories | Forme et santé, puis Navigation |
| Classification par âge | 9+ : « oui » à la santé et au bien-être (*Health or Wellness Topics* : calories estimées, idée de sortie) et à la position partagée (*Shared Location* : le SMS à un proche), « non » au reste. [Ce que chaque réponse donne](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/) |
| Site de l'app (facultatif) | `https://lacet.lacet.workers.dev` |
| Assistance (URL) | `https://lacet.lacet.workers.dev/confidentialite.html#contact` |
| Confidentialité (URL) | `https://lacet.lacet.workers.dev/confidentialite.html` |
| Copyright | `2026`, puis ton nom |
| Connexion requise | Non |
| Contact de relecture | Ton nom et ton téléphone : vus d'Apple seulement |
| Statut de professionnel (Union européenne) | Sans doute oui, puisque Lacet vend un abonnement ; c'est à toi de le déclarer. Adresse ou boîte postale, téléphone et e-mail sont alors montrés à tous sur la fiche |
| Disponibilité | Les treize pays de la description, et eux seuls |
| Captures | Les six de `docs/appstore/fr` et de `docs/appstore/en`, dans l'ordre des numéros |
| Publication | Manuelle : tu choisis le jour |

**Confidentialité de l'app.** « Historique des achats », pour la fonctionnalité
de l'app et l'analyse, non lié à l'identité, sans suivi : c'est ce que
[RevenueCat demande de déclarer](https://www.revenuecat.com/docs/platform-resources/apple-platform-resources/apple-app-privacy)
avec des identifiants anonymes. Lacet lui-même ne collecte rien.

## Avant l'envoi

- [ ] L'abonnement et le café existent dans App Store Connect, sont joints à la
      version, et `VITE_REVENUECAT_KEY` contient la clé `appl_…` : sans elle, le
      relecteur lit « Les offres ne sont pas disponibles ».
- [ ] Les pages de confidentialité répondent, en français et en anglais. Leur
      adresse est écrite ici **et** dans `Paywall.jsx`.
- [ ] Sur un iPhone en anglais, la demande de position s'écrit en anglais, et la page
      de l'app annonce les sept langues :
      [l'App Store les lit dans l'app](https://developer.apple.com/forums/thread/836440),
      pas dans cette fiche. La compilation vérifie déjà qu'elles y sont.
- [ ] Sur l'iPhone, partager une sortie puis « Enregistrer l'image », et choisir
      « Prendre une photo » pour le profil ou pour l'image partagée : iOS demande l'accès.
- [ ] Refaire sur l'iPhone les six étapes des notes, depuis TestFlight, position
      refusée et écran verrouillé compris : la sortie simulée n'a encore tourné que
      sur un ordinateur. Depuis la France, chercher « Cupertino » mène au même bouton.
- [ ] Les captures montrent encore l'app d'aujourd'hui : les refaire sinon.
- [ ] Une vidéo d'une sortie écran verrouillé, jointe aux notes.
- [ ] Le nom est libre : Apple le dit en créant l'app.
