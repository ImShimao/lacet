# Publier Lacet sur l'App Store

[← Lacet](../README.md) · [Toute la documentation](README.md)

Plan établi le 11 décembre 2026, à partir du code, de la CI, de `limites.md` et
des notes du dépôt. Objectif : une app qu'Apple accepte du premier coup, qui
marche partout dans **la zone de lancement** (la France, outre-mer compris, et ses
voisins, jusqu'au Portugal ; le reste du monde « bientôt »), sans serveur à nous, avec un abonnement
**Lacet+**, une bêta gratuite et complète, et une récompense pour ceux qui l'ont
testée.

Légende : 🔴 bloque la publication · 🟠 risque de refus ou de mauvaise note ·
🟢 confort.

---

## 1. Ce qui bloque aujourd'hui

### Côté Apple

| | Problème | Où | Correction |
|---|---|---|---|
| 🔴 | Compte Apple Developer actif depuis le 26 décembre 2026 ; la 1.1.89 est sur TestFlight, acceptée pour les tests externes le 27. Reste l'App Store | `ios.yml`, « Envoi à TestFlight » | Les étapes de [TestFlight depuis GitHub](#testflight-depuis-github) |
| ✅ | ~~L'app parle d'AltStore dans « Pendant la sortie »~~ (fait le 11 décembre) (contrôle de signature de l'extension) | `Account.jsx` l. 1350 | Retirer le contrôle et toute mention d'AltStore/SideStore : citer un autre magasin d'apps est un motif de refus |
| ✅ | ~~Pas de `PrivacyInfo.xcprivacy`~~ (fait le 11 décembre) (manifeste de confidentialité exigé depuis 2024 ; `UserDefaults` est lu dans l'`AppDelegate`) | `customize.py` | Le poser par `customize.py`, raison `CA92.1` |
| 🟠 | Le relecteur d'Apple est en **Californie**, hors de la zone : s'il ne peut rien essayer, refus pour « app qui ne marche pas » (2.1) | § 2 | Hors zone, un bouton « Essayer à Annecy » qui pose le départ là-bas, le mode démonstration (§ 4), et la marche à suivre dans les notes de relecture. **Fait le 12 décembre** : partie d'Annecy, la sortie est simulée (`simulatePosition`, la position parcourt la boucle à 12 m/s, bandeau « Sortie simulée ») ; les [notes de relecture](fiche-appstore.md#notes-pour-le-relecteur) le disent pas à pas |
| 🟠 | GPS et audio en arrière-plan : Apple demande souvent une vidéo qui les justifie | `UIBackgroundModes` | Vidéo d'une sortie écran verrouillé, jointe aux notes de relecture |
| 🟠 | Une note de « sécurité » peut passer pour une promesse (1.4.1, risque physique) | Fiche App Store, page d'accueil | **Fait le 12 décembre** : la [fiche](fiche-appstore.md) le dit, comme l'app |
| ✅ | (fait le 12 décembre) **Le relecteur n'aurait pas trouvé l'abonnement** : Apple relit avec un reçu « bac à sable », que l'app prend pour la bêta, où tout est débloqué | `plus.js`, `Account.jsx` | La bêta garde tout, et montre aussi l'offre, achetable à l'essai (`canBuy`) |
| 🟠 | Le SOS envoie un SMS : ne doit jamais se présenter comme un service d'urgence | `contact.js` | Formulation « prévenir un proche », et appeler le 112/911 reste au système |
| 🟢 | Captures aux tailles demandées (6,9 pouces : 1320 × 2868) | `docs/images/` est à 390 × 844 | **Fait le 12 décembre**, refaits le 25 : six visuels en français et six en anglais, en 6,9 et 6,3 pouces, par `node scripts/captures_store.mjs` dans `frontend/` (dev lancé) ; sortie dans `docs/appstore/`, hors de git |

### Côté zone de lancement

| | Problème | Où | Correction |
|---|---|---|---|
| 🟠 | En fabrication depuis le 11 décembre : il manque une partie de la zone dans les archives : le reste de l'Allemagne, de l'Italie et de l'Espagne | `zones.json` de `lacet-data` | Trois zones de plus dans `rues.yml` (§ 2) |
| ✅ | ~~Hors des archives, l'app part sur Overpass~~ (fait le 11 décembre : `zone.js`, message et « Essayer à Annecy ») | `overpass.js` | Hors zone : un message clair, pas de recherche (§ 2) |
| ✅ | (fait le 12 décembre) **Les rues sont servies par R2** : 1 225 fichiers, 4,9 Go, mêmes octets que GitHub, qui reste en secours. `r2.yml` les recopie le 3 de chaque mois ; après une zone fabriquée à la main, `gh workflow run r2.yml` | `.github/workflows/r2.yml`, `cloudflare/` | — |
| ✅ | (fait le 11 décembre, `IMPLICIT_SPEED_KMH`) **La note de sécurité était calée sur la France** : seuls les codes `FR:urban/rural` sont compris. Or une route `DE:rural` roule à 100, une `ES:rural` ou `PT:rural` à 90, une `BE-WAL:rural` à 70 | `safety.js` l. 173 et 220, `risk.py` | Table des vitesses implicites des pays de la zone (une dizaine de codes), en Python **et** en JS, avec parité ; mesurer une ville et une campagne par pays |
| ✅ | ~~Altitude hors de France demandée à Valhalla FOSSGIS~~ (fait le 11 décembre : tuiles AWS), dont l'usage commercial n'est écrit nulle part | `environment.js` | Tuiles d'altitude AWS, déjà utilisées pour le relief |
| 🟠 | **La recherche de Plans d'Apple** : ses résultats sont prévus pour une carte d'Apple ([contrat développeur](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/), annexe 6, § 2.4, lu le 26 décembre 2026), et Lacet a la sienne | `PlacesPlugin.swift`, `api.js`, `geocode.js` | À trancher avant l'envoi. Le plus simple : retirer Plans ; Photon, la Base Adresse et Sirene cherchent déjà |
| ✅ | ~~122 Mo de rues d'Alsace dans l'IPA~~ (fait le 11 décembre) : inutile ailleurs, et ça alourdit le téléchargement | `public/region` | Ne plus les livrer : l'Alsace vient des archives comme le reste |
| 🟢 | ~~Deux langues pour une zone qui en parle sept~~ (fait le 12 décembre dans l'app, puis sur le site) : la fiche, elle, n'est qu'en français et en anglais | `locales/`, [fiche](fiche-appstore.md) | L'anglais suffit au lancement ; allemand puis espagnol en premier ensuite |

### Côté qualité

Rien n'est rouge en CI (tests, web et IPA verts au dernier push). Ce qui
manque, c'est la preuve sur le téléphone : tout ce que liste
[À vérifier sur l'iPhone](a-verifier-iphone.md) (baromètre, voix sur une
sortie entière, reprise après coupure, cartes hors ligne, partage en image,
GPX reçu). La bêta TestFlight sert précisément à ça (§ 5).

---

## 2. Les rues : la France et ses voisins

### La zone

France, Belgique, Luxembourg, Pays-Bas, Suisse, Liechtenstein, Allemagne,
Autriche, Italie, Espagne, Portugal, Monaco, Andorre. Des **pays entiers**,
pour une règle simple à dire (« Lacet couvre ces pays ») et pour qu'un voyage
à Munich ou à Séville ne tombe pas dans un trou.

Depuis le 27 décembre 2026, la Guadeloupe, la Martinique, la Guyane, La Réunion et
Mayotte aussi (61 Mo d'archives ; 8,27 Go en tout sur les 10 gratuits). Saint-Martin
et Saint-Barthélemy n'y sont pas.

Toute la zone est prête dans `lacet-data` depuis le 12 décembre 2026 :
**4,9 Go**, la moitié de ce que R2 offre gratuitement (10 Go).

### Charger ou télécharger ?

**Les deux, sans que l'utilisateur ait à choisir.**

1. **Archives préparées, sur R2.** L'app ne lit que les tuiles utiles, par
   plages d'octets : une boucle de 10 km dans une ville jamais vue, c'est trois
   ou quatre requêtes et environ une seconde. GitHub reste en secours, avec les
   mêmes fichiers. Rafraîchies chaque mois par le workflow `Rues`, puis copiées
   dans R2 par `r2.yml`.
2. **Hors ligne :** « Télécharger une zone » existe déjà (tuiles épinglées dans
   `tilestore.js`) et devient un avantage Lacet+. Ce qu'on a couru reste en cache
   de toute façon (250 Mo, les plus anciennes tuiles partent en premier) : le
   recalcul sans réseau marche pour tous sur une boucle déjà chargée.
3. **Overpass seulement pour boucher un trou** dans la zone (une tuile absente
   d'une archive), plus jamais au-delà.

### La fabrication des archives

Le workflow `Rues` de `lacet-data` échouait chaque mois depuis octobre : un
téléchargement Geofabrik coupé jetait tout. Il reprend désormais, et une zone
ajoutée seule **complète** les blocs d'un demi-degré qu'elle partage avec une
zone publiée au lieu de les réécrire (`pack_tiles.py --merge`). Reste à faire :
la fabrication complète du mois (vingt zones d'un coup) ne tiendra plus dans
les six heures d'un serveur GitHub ; elle doit passer en plusieurs travaux.

### Hors de la zone

- Un départ hors zone ne lance pas de recherche : « Lacet couvre pour l'instant
  la France et ses voisins. Ton coin arrive bientôt. » La liste des pays est
  dans `zones.json`, déjà lu par l'app : rien à coder en dur.
- Un bouton **« Essayer à Annecy »** pose le départ dans la zone : le relecteur
  d'Apple (en Californie) et le curieux peuvent tout voir.
- Sur l'App Store : vendre dans les pays de la zone seulement. Pour en ouvrir un
  autre plus tard : ses archives, ses vitesses implicites, des mesures, puis la
  case à cocher dans App Store Connect.

## 3. Lacet+ : l'abonnement

### Prix

| Offre | Prix | Équivaut à | Remarque |
|---|---|---|---|
| Mensuel | **2,99 €** | — | |
| Annuel | **19,99 €** | 1,67 €/mois, −44 % | Mis en avant, essai gratuit de 7 jours |
| À vie (facultatif) | 49,99 € | — | Achat unique ; à ajouter plus tard si on le demande |

Apple prend 15 % (programme petites entreprises, à demander), après TVA. Sur un
abonnement annuel en France : 19,99 € TTC → 16,66 € HT → **≈ 14,15 € pour toi**.

### Ce qui reste gratuit, ce qui passe en Lacet+

La règle : **tout ce qui protège reste gratuit.** La note A/B/C, le SOS, les
alertes de nuit ne sont jamais derrière un paiement — c'est juste, et c'est ce
qu'Apple regarde d'abord sur une app de sécurité.

| Gratuit | Lacet+ |
|---|---|
| Boucles à la distance ou à la durée, trois propositions notées A, B, C | Jusqu'à 20 propositions ; de A à B, aller-retour, point de passage, zones à éviter |
| Guidage vocal écran verrouillé, activité en direct | Cartes hors ligne (« Télécharger une zone ») |
| Recalcul hors parcours | |
| SOS, heure de retour, nuit qui tombe | Survol 3D, comparer deux propositions |
| Historique, bilan, export GPX | Fonds Satellite et Nature, météo et vent pris en compte |
| | Défis, séries, records détaillés, trace coloriée par allure |
| | Douze logos pour l'app et son ouverture |
| | Séances : courir et marcher, vite et doucement, en côte, écrites comme on les dirait |

À régler en bêta : si trop peu passent à Lacet+, limiter le gratuit (par exemple
trois sorties guidées par semaine) plutôt que d'enfermer une fonction de plus.

**Après la bêta : une pub, seulement si on le demande** (décidé le 12 décembre
2026). Sans Lacet+, on peut regarder une pub pour débloquer une fonction Lacet+ le
temps d'une recherche. Jamais de pub imposée, et aucune pendant la sortie, le
recalcul ou le SOS. Rien n'est codé. Il faudra :
- un compte AdMob et l'extension `@capacitor-community/admob` (pub « avec
  récompense »), derrière `requirePlus()` ;
- le consentement européen avant la première pub, des pubs non personnalisées
  pour ne pas avoir à demander le suivi à l'iPhone ;
- refaire `confidentialite.html`, qui promet « aucune publicité », et la fiche de
  confidentialité de l'App Store.

### Technique

- **RevenueCat** (gratuit jusqu'à 2 500 $ de revenus mensuels) avec son SDK
  Capacitor : il valide les achats sans serveur à nous, ce que StoreKit seul
  nous obligerait à faire. L'abonnement est gardé sur le téléphone : il reste
  valable en pleine sortie sans réseau.
- Un seul interrupteur, `requirePlus()`, dans un module ; chaque écran Lacet+ le
  consulte. Une page d'offre (`Paywall.jsx`) avec ce qu'Apple exige :
  prix et durée écrits en clair, conditions de l'essai, « Restaurer mes
  achats », liens vers les conditions d'utilisation (contrat standard d'Apple)
  et la confidentialité, « Gérer mon abonnement » dans « Mon compte ».

✅ **Fait** (`plus.js`, `Paywall.jsx`, `StorePlugin.swift`, page Lacet+ de
« Mon compte », `cloudflare/public/confidentialite.html`). Qui a Lacet+ se lit au reçu
(`StorePlugin.channel`) : `beta` (TestFlight) et `other` (SideStore, Xcode)
ont tout ; `store` seulement avec le droit d'accès `lacet` de RevenueCat. Ce qui
reste à faire, par toi :
1. Dans App Store Connect, un groupe d'abonnements « Lacet+ » avec deux
   produits : mensuel 2,99 €, annuel 19,99 € avec essai gratuit de 7 jours.
   Un prix de lancement réduit ne s'annonce pas dans l'app : elle montre le prix
   normal, et la fenêtre d'achat d'Apple la remise.
2. Dans RevenueCat (fait le 11 décembre), le droit d'accès **`lacet`**
   (« Lacet Pro ») et une offre courante avec les deux formules
   (`$rc_monthly`, `$rc_annual`) — **sans** la formule « Lifetime » proposée
   par défaut, que la page d'offre afficherait. Une app **App Store** reliée à
   `fr.lacet.app` reste à ajouter, une fois le compte Apple ouvert.
3. La clé publique iOS de RevenueCat (`appl_…`) en secret GitHub
   **`VITE_REVENUECAT_KEY`**. Une clé du « Test Store » (`test_…`) y est
   ignorée par l'app : RevenueCat ferait planter exprès toute version
   TestFlight ou App Store qui s'en sert. Sans elle, l'app de l'App Store affiche « Les
   offres ne sont pas disponibles » : ne pas l'envoyer à Apple ainsi.
4. Pour « Offrir un café » (Mon compte) : un produit **consommable** dans App
   Store Connect (par exemple 2,99 €), et dans RevenueCat une offre
   **`cafe`** qui le contient. Un lien vers un site de dons est interdit par
   Apple (règle 3.1.1) : le don passe par un achat dans l'app.

**Plus de lien vers GitHub dans l'app** : le dépôt passera en privé. La page de
confidentialité (`cloudflare/public/confidentialite.html`) est servie par le
relais Cloudflare depuis le 12 décembre 2026, à
`https://lacet.lacet.workers.dev/confidentialite.html` : elle restera en ligne.
La vitrine (`/`) et les conditions (`/conditions.html`) y sont depuis le
14 décembre 2026, dans le même dossier `cloudflare/public/`, avec un style commun
(`site.css`). Le site parle les sept langues de l'app : les pages françaises sont la
référence, `cloudflare/textes.py` porte les traductions, et `python cloudflare/traduire.py`
refait `public/en/`, `public/de/`… (à ne pas éditer à la main). Les captures de chaque
langue viennent de `node scripts/captures_store.mjs site` (dans `frontend/`, dev lancé),
rangées par `traduire.py --images`. Les images communes viennent aussi de l'app, la carte
sans ses noms : `note-a`, `note-b` et `note-c` sont trois boucles de 6 km d'un même départ
(Seynod, 45.8850, 6.0900, vingt boucles, toutes les notes), et `partage.jpg` est l'ouverture
de la page en 1200 × 630, sans bouton ni menu. L'accueil s'ouvre dans la langue du téléphone
(`worker.js`). Après un changement : `(cd cloudflare && npx wrangler@4 deploy)`,
qui refait d'abord la page des liens (`frontend/boucle.html`, `src/loopPage.js`),
puis une minute d'attente, car un fichier tout neuf peut d'abord répondre
« Introuvable ». La version web et l'ancienne adresse de la page ont été supprimées le
14 décembre 2026.

**La bêta s'essaie depuis le site**, en ligne depuis le 27 décembre 2026 : « Essayer la
bêta » (en-tête, Lacet+, fin de page) mène au lien public de TestFlight, celui du groupe « Beta Public » d'App Store Connect.
Sur ordinateur, où ce lien ne sert à rien, il ouvre un panneau avec le code à viser depuis
l'iPhone (`PANNEAU` dans `cloudflare/traduire.py`, le dessin dans `images/beta.svg`). Pas
de formulaire : Apple fait l'inscription, et le site ne garde ni nom ni e-mail.
Le site dit « iOS 16 », que demande TestFlight ; l'app, elle, marche dès iOS 15. Une
version d'essai s'arrête 90 jours après son envoi : sans nouvelle version dans le groupe
d'ici là, le bouton mène à une bêta fermée. Le jour où l'app sort, mettre le lien de
l'App Store à la place et redessiner le code, revenir à « iOS 15 », et retirer « gratuit
pendant la bêta », la question « C'est quoi, la bêta ? » et la carte TestFlight de
« Confidentialité ». La dernière mise en ligne avec « Me prévenir de la sortie » est
`328bd6a1-9c35-4ee2-aba4-93359778b50b`.

**Le bas de chaque page mène aux comptes Instagram (`lacet_app`) et TikTok (`@lacet.app`)** :
de simples liens, rien n'est chargé chez eux, et « aucun cookie » reste donc vrai. Le lien
TikTok se passe de `?lang=fr`, qui imposerait le français aux six autres langues. La
dernière mise en ligne sans eux est `903b4197-7b42-4a50-b7b9-54e1b8e6d8a9`.

**En ligne depuis le 25 décembre 2026** : la page d'une boucle reçue (`/boucle.html`), la
météo heure par heure (`hours`, dans `/wind`), la page « Confidentialité » à jour et
l'accueil refait (tracé bleu comme dans l'app, photos de l'app d'aujourd'hui, cartes
« Écris ta séance » et « Envoie-la à un ami », tableau de Lacet+ complet). Tant que
`/boucle.html` ne répond pas, l'app ne montre pas « À un ami ». `npx wrangler@4 deployments
list` dit la version en ligne ; la dernière avec l'ancien accueil, à remettre en cas de
souci (`npx wrangler@4 rollback <version>`), est `05840057-044d-4f16-8e2c-0cbe91a3e054`. Le déploiement publie `cloudflare/` tel qu'il
est : lancé d'une copie du dépôt sans le nouvel accueil, il remettrait l'ancien.
L'adresse de chaque photo porte l'empreinte de son contenu (`?v=…`) : après avoir changé
une photo, relancer `traduire.py`, sinon les téléphones gardent l'ancienne un jour.
Après chaque déploiement, vérifier `/`, `/confidentialite.html`, `/boucle.html` (page et
requête `HEAD`), `/wind` (les quatre champs d'avant, plus `hours`) et un fichier de
`/packs/`, dont l'app installée se sert.

**En ligne depuis le 26 décembre 2026** : le bouton « J'ai l'app : ouvrir dans Lacet » de
`/boucle.html`, essayé le jour même sur un iPhone avec la 1.1.86, la première version qui
sait lire `lacet://loop`. La dernière mise en ligne sans lui est
`b2f35282-456d-4c32-b629-fab963fe6fff`. Sans l'app, le toucher donne une erreur de Safari,
qu'une page ne peut ni prévoir ni cacher : d'où « J'ai l'app ».
Le jour de l'App Store, un lien universel la remplace (compte payant, fichier
`apple-app-site-association`) : l'app s'ouvre si on l'a, sinon sa page de l'App Store.

**Le même soir, avec la 1.1.88** : « Confidentialité » ne cite plus Mapbox, que l'app n'appelle
plus, et nomme Mapterhorn et les services publics d'où viennent les photos de « Satellite ». La
version d'avant est `ffe5eb6a-fc6a-4e27-ba24-a47d3f878846` ; la remettre citerait Mapbox à tort.

`lacet-data`, lui, reste public : c'est le secours des rues.

L'adresse d'assistance à déclarer dans App Store Connect est
**contact.lacetapp@gmail.com** (aussi dans la page de confidentialité et dans « À propos »).

**Les mentions légales** (Mon compte → À propos) nomment l'app et son adresse.
Avant de vendre Lacet+, y mettre le nom, l'adresse et le numéro d'entreprise de
l'éditeur (`Legal`, dans `About.jsx`) : la loi l'exige d'un vendeur.

### La bêta : tout, gratuitement

- **Pendant la bêta, tout est débloqué.** Une IPA de TestFlight se reconnaît à
  son reçu (`appStoreReceiptURL` finit par `sandboxReceipt`) : quelques lignes
  Swift dans un plugin, et `requirePlus()` répond oui. Le même binaire, une fois
  publié sur l'App Store, repasse au modèle normal, sans recompilation.
  (Une variable de compilation ne marcherait pas : c'est le binaire testé qui
  part en vente.)
- **La récompense des testeurs, au lancement** : des **codes d'offre** Apple
  (jusqu'à un million par trimestre, gérés dans App Store Connect, sans serveur).
  Deux formules au choix, à trancher avant le lancement :
  - *un an de Lacet+ offert* (code d'offre sur l'annuel) — recommandé : simple,
    généreux, et le testeur reste abonné ensuite s'il le veut ;
  - *Lacet+ à vie* : un droit « à vie » accordé à la main dans RevenueCat,
    testeur par testeur (il faut qu'il ait d'abord ouvert l'app publiée).
  TestFlight ne donne pas l'adresse de ceux qui viennent par le lien public : leur
  envoyer un code est impossible. Piste, à décider avant la sortie : l'app retient
  qu'elle a servi pendant la bêta (`channel` vaut `beta`), et le leur propose elle-même.

---

## 4. Conformité Apple, point par point

- [ ] Compte Apple Developer (99 $/an), à titre individuel.
- [ ] Statut de professionnel au sens du DSA (obligatoire pour vendre dans
      l'UE) : **ton adresse et ton téléphone deviennent publics** sur la fiche.
      Une domiciliation d'entreprise l'évite.
- [ ] Contrat « Paid Apps », coordonnées bancaires et fiscales dans App Store
      Connect, programme petites entreprises (15 %).
- [ ] Statut fiscal en France : vendre suppose une activité déclarée
      (micro-entreprise, a priori).
- [ ] Nom « Lacet : boucles de course » libre sur l'App Store (à vérifier en
      créant l'app), identifiant `fr.lacet.app`.
- [ ] TestFlight dans `ios.yml` : clé d'API App Store Connect et Team ID en
      secrets GitHub ; certificat et profils sont gérés par Apple.
- [ ] `PrivacyInfo.xcprivacy` ; fiche « Confidentialité » : aucune donnée
      collectée par Lacet, achats via RevenueCat (identifiant anonyme, historique
      d'achat — leur documentation dit quoi cocher).
- [x] Pages publiques : vitrine, confidentialité, conditions, assistance
      (14 décembre 2026, <https://lacet.lacet.workers.dev/>).
- [ ] Notes de relecture : à quoi servent le GPS et la voix en arrière-plan,
      vidéo d'une sortie, et comment essayer sans courir.
- [x] **Mode démonstration** : partie d'« Essayer à Annecy », la sortie est simulée,
      pour que le relecteur entende la voix sans quitter son bureau. En panne puis
      réparé le 25 décembre 2026 : depuis que le départ rejoint la rue, l'app
      attendait un vrai GPS.
- [ ] Questionnaire d'âge (9+ : [pourquoi](fiche-appstore.md#les-autres-cases)), export cryptographique (déjà déclaré « non »).
- [x] [Fiche en français et en anglais](fiche-appstore.md) : sous-titre, description
      qui ne promet pas la sécurité, captures, mots-clés.
- [ ] Bonus du compte payant : **Apple Santé** devient possible (écarté jusqu'ici
      faute de compte). Candidat naturel pour Lacet+, après le lancement.

---

## 5. Ordre des chantiers

| Phase | Contenu | Qui | Durée indicative |
|---|---|---|---|
| **0. Administratif** | Compte développeur, micro-entreprise, DSA, banque, R2 activé ✅ | Toi | 1 à 2 semaines (en parallèle) |
| **1. Bloquants techniques** | Retirer AltStore de l'app ; manifeste de confidentialité ; altitude AWS ; région Alsace hors de l'IPA | Moi | quelques jours |
| **2. Zone** | Vitesses implicites des pays de la zone (Python + JS + parité) ; trois zones d'archives de plus, tout sur R2 ; message hors zone et « Essayer à Annecy » ; une ville et une campagne mesurées par pays ✅ ([résultat](securite.md#la-note-hors-de-france)) | Moi | 1 semaine environ |
| **3. Lacet+** ✅ | RevenueCat, `requirePlus()`, page d'offre, Restaurer, Gérer, bêta débloquée par le reçu TestFlight | Moi (produits créés par toi dans App Store Connect) | quelques jours |
| **4. TestFlight** (CI prête) | Signature dans `ios.yml`, bêta interne puis externe (jusqu'à 10 000 testeurs, lien public) ; campagne « À vérifier sur l'iPhone » | Toi + testeurs | 3 à 4 semaines |
| **5. Envoi à Apple** | Captures, fiche FR/EN, vidéo, notes de relecture (mode démo ✅) | Moi + toi | 1 semaine |
| **6. Après le lancement** | Codes d'offre aux testeurs ; allemand et espagnol ; Apple Santé ; pays suivants (Royaume-Uni, Europe du Nord…) un par un | | |

Pendant la bêta, SideStore n'a plus de raison d'être : TestFlight installe et
met à jour sans re-signer tous les sept jours.

## TestFlight depuis GitHub

`ios.yml` signe une copie de chaque compilation de `main` et l'envoie à
TestFlight dès que quatre secrets existent dans le dépôt (Settings → Secrets and
variables → Actions). L'IPA de SideStore part avant, et n'est jamais signée :
publique, elle porterait le nom du compte.

1. Sur developer.apple.com → Certificates, Identifiers & Profiles →
   Identifiers → +, enregistrer deux « App ID » explicites, sans cocher de case :
   `fr.lacet.app`, sans quoi App Store Connect ne propose pas l'app, et
   `fr.lacet.app.widgets`, l'écran verrouillé. Xcode fait le reste au premier
   envoi, certificat et profils (« cloud signing »). Si `fr.lacet.app` est déjà
   pris par quelqu'un d'autre, changer `appId` dans
   `frontend/capacitor.config.json`.
2. Dans App Store Connect, accepter le contrat s'il le demande, puis créer l'app
   (Apps → +) : identifiant `fr.lacet.app`, nom « Lacet : boucles de course »,
   langue principale français.
3. Utilisateurs et accès → Intégrations → App Store Connect API : demander
   l'accès, puis générer une clé d'équipe de rôle **Admin** (le cloud signing
   l'exige). Télécharger le `.p8`, une seule fois possible.
4. Les secrets :
   - `ASC_KEY_ID` : l'identifiant de la clé ;
   - `ASC_ISSUER_ID` : l'« Issuer ID » affiché au-dessus de la liste ;
   - `ASC_KEY_P8` : tout le contenu du fichier `.p8` ;
   - `APPLE_TEAM_ID` : le Team ID (developer.apple.com → Membership).
5. Relancer `gh workflow run ios.yml`. La compilation apparaît dans
   TestFlight un quart d'heure plus tard ; la première bêta **externe** passe
   une courte relecture d'Apple (un jour environ), les suivantes non.

## 6. Coûts

| Poste | Coût |
|---|---|
| Apple Developer | 99 $/an |
| R2 (archives de la zone, 4,9 Go) | 0 € : 10 Go, 10 millions de lectures par mois et la sortie sont gratuits ; au-delà, 0,0185 $ par Go et par mois à partir du 15 mars 2027 |
| RevenueCat, Cloudflare Workers | 0 € aux volumes d'un lancement |
| Cartes (OpenFreeMap, IGN) | 0 €, sans clé et sans quota annoncé |
| Domiciliation (facultatif, pour le DSA) | ≈ 10 à 25 €/mois |

Rentable dès une dizaine d'abonnés annuels.
