# L'app Android

[← Lacet](../README.md) · [Toute la documentation](README.md)

Commencée le 19 décembre 2026. Même interface et même moteur que sur iPhone ; seuls
les modules natifs sont réécrits. Depuis la 1.1.82, elle sort avec chaque version de
l'iPhone, sous le même numéro. **Rien n'a encore tourné sur un appareil** : ce qui reste
à vérifier est en bas de page.

## Séparée de l'iPhone

| | iPhone | Android |
|---|---|---|
| Code natif et réglages | `frontend/ios-overlay/` | `frontend/android-overlay/` |
| Projet généré, non versionné | `frontend/ios/` | `frontend/android/` |
| Ce que l'interface a de différent | — (elle est écrite pour lui) | `frontend/src/android.js` |
| App compilée, à la racine | `Lacet.ipa`, par GitHub | `Lacet.apk`, sur le PC |

L'interface et le moteur (`frontend/src/`) restent communs : une correction sert aux
deux. Un écran ne teste jamais la plateforme pour changer un texte : il l'écrit pour
l'iPhone, et `WORDING` (`android.js`) le remplace. Changer la phrase d'un écran, c'est
donc changer aussi sa clé là-bas. Une modification qui n'est que pour Android ne
relance pas la compilation de l'IPA (`ios.yml`).

## Compiler l'APK

Contrairement à l'IPA, il se compile sur le PC : Java 21, et le SDK Android 36
(`platforms/android-36` et `build-tools/36.0.0`), trouvé par `ANDROID_HOME`. Dans `frontend/` :

```bash
npm run build
npx cap add android                            # la première fois
npx cap sync android                           # les suivantes
APP_VERSION=1.1.82 BUILD_NUMBER=230 python android-overlay/customize.py android
(cd android && ./gradlew testDebugUnitTest assembleDebug)
```

`APP_VERSION` et `BUILD_NUMBER` sont ceux de l'IPA du même code : le numéro de la
compilation sur GitHub (`gh run list --workflow ios.yml`).

**Hors de OneDrive.** Il marque « lecture seule » les dossiers que Gradle doit vider, et la
compilation s'arrête sur « Unable to delete directory ». Quand le dépôt y est rangé, on
compile dans une copie, ailleurs sur le disque :

```bash
git archive HEAD frontend | tar -x -C <copie>
(cd <copie>/frontend && npm ci)
```

puis les mêmes commandes, dans `<copie>/frontend`. La copie n'a pas le `.env` du dépôt :
sans la clé Mapbox qu'il porte, l'app n'aurait pas les fonds satellite. Un fichier de
configuration Vite dont `envDir` vise le `frontend/` du dépôt suffit à la lui donner.

L'APK est dans `android/app/build/outputs/apk/debug/`. Le dossier `android/` n'est
pas versionné : tout ce qui distingue Lacet tient dans `frontend/android-overlay/`.
Le manifeste ne se règle qu'une fois : après un changement de `customize.py` qui le
touche, supprime `android/` et régénère-le.

**La signature est provisoire** : la clé de débogage de ce PC. Le jour où l'app sera
publiée avec sa vraie clé, Android refusera la mise à jour par-dessus : il faudra
désinstaller, ce qui efface les sorties. « Sauvegarder » dans Mon compte d'abord.

## L'installer

Copie `Lacet.apk` sur l'appareil, ouvre-le, et autorise l'installation depuis cette
source. Sur Xiaomi, deux réglages comptent pour une sortie écran éteint, dans
**Paramètres → Applications → Lacet** : « Économiseur de batterie » sur **Aucune
restriction**, et « Démarrage automatique » activé.

## Ce qui change de l'iPhone

| | Android |
|---|---|
| GPS en arrière-plan | Le même module, dans un service visible avec sa notification. `useLegacyBridge` (`capacitor.config.json`) est indispensable : sans lui, les positions s'arrêtent après cinq minutes |
| Processeur | Gardé éveillé le temps de la sortie (`AltimeterPlugin.java`) |
| Voix | `VoicePlugin.java` ; la voix se choisit dans les paramètres d'Android |
| Écran verrouillé | Une seule notification muette (`LiveActivityPlugin.java`), écrite par-dessus celle du GPS : virage, kilomètres, chrono, ligne du parcours, Pause et Reprendre. Dans la barre d'état à partir d'Android 16 |
| Dénivelé | `Climb.java`, copie du calcul Swift ; sans baromètre, l'altitude du GPS |
| Bouton retour | Referme une chose à la fois (`goBack`, `App.jsx`) ; pendant une sortie, il ne l'arrête jamais |
| GPX reçu | « Ouvrir avec Lacet », adresses `content://` |
| Boucle d'un ami | `lacet://`, depuis la page de son lien |
| Lacet+ | Tout est débloqué : ni Play Store, ni achats |

Pas encore là : le Play Store et les achats, le widget d'accueil, le logo au choix sur
l'écran d'accueil, le choix de la voix dans l'app. La recherche d'Apple Plans n'existe
pas sur Android : les autres sources répondent seules.

## À vérifier sur un appareil

Sur une tablette, même sans GPS :

- l'ouverture, la barre d'état et le bas de l'écran (rien sous les barres du système) ;
- une recherche de boucles, et le temps qu'elle prend ;
- « Écouter » dans Mon compte › Voix, avec de la musique qui baisse puis remonte ;
- « Essayer à Annecy » : la sortie y est simulée, avec voix et notification ;
- l'export d'un GPX, puis son ouverture avec Lacet.

Sur un téléphone, dehors : une sortie de plus de dix minutes écran verrouillé (distance
sans trou, voix à l'heure), la boussole, et le dénivelé au baromètre.
