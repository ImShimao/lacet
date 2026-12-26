"""Règle le projet Xcode généré par Capacitor pour Lacet.

    python3 ios-overlay/customize.py ios/App

Le dossier `ios/` n'est pas versionné : il est régénéré à chaque compilation
(`npx cap add ios`), sur le Mac de GitHub. Ce qui distingue Lacet d'un projet
Capacitor vierge tient donc ici, appliqué par un script plutôt que retouché à la
main dans Xcode — une retouche manuelle serait perdue à la génération suivante,
et personne ne saurait plus pourquoi l'app marchait.

Chaque réglage échoue bruyamment si le modèle de Capacitor a changé : mieux vaut
une compilation rouge qu'une app qui s'installe et dont le GPS se coupe écran
verrouillé sans que rien ne l'ait signalé.
"""

from __future__ import annotations

import json
import os
import plistlib
import re
import shutil
import sys
from pathlib import Path

APP = Path(sys.argv[1] if len(sys.argv) > 1 else "ios/App") / "App"
OVERLAY = Path(__file__).resolve().parent


def info_plist() -> None:
    path = APP / "Info.plist"
    with path.open("rb") as fh:
        plist = plistlib.load(fh)

    plist["CFBundleDisplayName"] = "Lacet"
    plist["CFBundleShortVersionString"] = os.environ.get("APP_VERSION", "1.1")
    plist["CFBundleVersion"] = os.environ.get("BUILD_NUMBER", "1")

    # Les phrases qu'iOS affiche en demandant l'autorisation. Elles disent à
    # quoi sert la position, et pourquoi en arrière-plan : une demande muette
    # est une demande qu'on refuse. Elles sont écrites dans les sept langues, sous
    # `live-activity/App/xx.lproj` ; l'Info.plist porte l'anglais, que l'app parle
    # aussi quand elle ne connaît pas la langue du téléphone.
    #
    # Sans celle du baromètre (`AltimeterPlugin.swift`), iOS ferme l'app à la
    # première lecture au lieu de poser la question. De même pour les photos
    # (« Enregistrer l'image », au partage) et l'appareil photo, qu'iOS propose
    # de lui-même là où l'on choisit une photo, pour son profil ou sous une sortie.
    english = (OVERLAY / "live-activity/App/en.lproj/InfoPlist.strings").read_text(encoding="utf-8")
    plist.update(re.findall(r'^"(NS\w+)" = "(.+)";$', english, re.M))
    plist["NSLocationAlwaysUsageDescription"] = plist["NSLocationAlwaysAndWhenInUseUsageDescription"]

    # Ce qui fait l'intérêt de l'app native : le GPS et la voix continuent quand
    # le téléphone est dans la poche. Sans ces deux modes, iOS suspend l'app
    # quelques secondes après le verrouillage de l'écran.
    plist["UIBackgroundModes"] = ["location", "audio"]

    # En portrait : on court téléphone en main ou dans un brassard, et une app
    # qui pivote au moindre mouvement est inutilisable en courant.
    plist["UISupportedInterfaceOrientations"] = ["UIInterfaceOrientationPortrait"]
    plist["UISupportedInterfaceOrientations~ipad"] = ["UIInterfaceOrientationPortrait"]
    plist["UIRequiresFullScreen"] = True

    plist["UIUserInterfaceStyle"] = "Dark"
    plist["ITSAppUsesNonExemptEncryption"] = False

    # L'écran de verrouillage pendant la sortie, lisible sans déverrouiller.
    # Voir `live_activity()`.
    plist["NSSupportsLiveActivities"] = True

    # `lacet://` : l'adresse qu'ouvrent la vignette d'écran d'accueil et la page
    # du lien d'un ami (`loopPage.js`). Sans ce schéma déclaré, les toucher
    # n'ouvre rien du tout.
    plist["CFBundleURLTypes"] = [
        {"CFBundleURLName": "fr.lacet.app", "CFBundleURLSchemes": ["lacet"]}
    ]

    # Les GPX s'ouvrent avec Lacet : une boucle partagée par un autre coureur
    # arrive en fichier dans Messages ou AirDrop, et « Ouvrir avec Lacet » la
    # range dans ses favoris (`onOpenedUrl`, `native.js`). iOS ne connaît pas
    # le GPX : le type se déclare, sinon Lacet n'apparaît pas dans la liste.
    # Copié plutôt qu'ouvert sur place : le fichier reste lisible sans droits
    # d'accès à négocier avec l'app qui l'a fourni. « Parcours GPX » sert de clé à
    # sa traduction, dans `xx.lproj/InfoPlist.strings`.
    plist["UTImportedTypeDeclarations"] = [
        {
            "UTTypeIdentifier": "com.topografix.gpx",
            "UTTypeDescription": "Parcours GPX",
            "UTTypeConformsTo": ["public.xml", "public.data"],
            "UTTypeTagSpecification": {
                "public.filename-extension": ["gpx"],
                "public.mime-type": ["application/gpx+xml"],
            },
        }
    ]
    plist["CFBundleDocumentTypes"] = [
        {
            "CFBundleTypeName": "Parcours GPX",
            "CFBundleTypeRole": "Viewer",
            "LSHandlerRank": "Alternate",
            "LSItemContentTypes": ["com.topografix.gpx"],
        }
    ]
    plist["LSSupportsOpeningDocumentsInPlace"] = False

    with path.open("wb") as fh:
        plistlib.dump(plist, fh)
    print(f"Info.plist réglé ({path})")


AUDIO_SETUP = """
        // « Annuler la saisie ? » — iOS ouvre cette alerte quand on secoue le
        // téléphone. En courant, le téléphone est secoué en permanence, et la
        // question tombait au milieu d'une sortie, sur une saisie qui n'existe
        // pas : l'app n'a aucun champ de texte à annuler.
        application.applicationSupportsShakeToEdit = false
        // Une version installée par-dessus une autre doit montrer *sa* version.
        // WKWebView garde en cache les fichiers de l'app — page et scripts — et
        // une réinstallation pouvait continuer d'afficher l'interface
        // précédente, sans que rien ne le signale. Au premier lancement d'un
        // nouveau build, on vide donc ce cache-là. Les données de l'app
        // (favoris, historique, cartes gardées) vivent dans le stockage local
        // et IndexedDB, qui ne sont pas touchés.
        let lacetBuild = Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? ""
        if UserDefaults.standard.string(forKey: "lacet.build") != lacetBuild {
            UserDefaults.standard.set(lacetBuild, forKey: "lacet.build")
            let caches: Set<String> = [
                WKWebsiteDataTypeDiskCache,
                WKWebsiteDataTypeMemoryCache,
                WKWebsiteDataTypeOfflineWebApplicationCache,
            ]
            WKWebsiteDataStore.default().removeData(ofTypes: caches, modifiedSince: .distantPast) {}
        }
        // Session audio du guidage vocal, au repos. Sans elle, iOS coupe la voix
        // dès que l'écran se verrouille, et la rend muette en mode silencieux.
        //
        // `.mixWithOthers` et non `.duckOthers` : au repos, la musique joue à son
        // volume. C'est `VoicePlugin.swift` qui la baisse le temps d'une consigne,
        // puis rend la session — et le volume — dès que la voix s'est tue.
        do {
            try AVAudioSession.sharedInstance().setCategory(.playback, mode: .voicePrompt, options: [.mixWithOthers])
        } catch {
            print("Lacet — session audio indisponible : \\(error)")
        }
"""


def app_delegate() -> None:
    path = APP / "AppDelegate.swift"
    source = path.read_text(encoding="utf-8")
    if "AVAudioSession" in source:
        print("AppDelegate déjà réglé")
        return

    if "import AVFoundation" not in source:
        source = source.replace("import UIKit", "import UIKit\nimport AVFoundation\nimport WebKit", 1)

    pattern = re.compile(r"(didFinishLaunchingWithOptions[^{]*\{)")
    match = pattern.search(source)
    if not match:
        sys.exit("AppDelegate.swift : point d'insertion introuvable — le modèle de Capacitor a changé.")
    source = source[: match.end()] + AUDIO_SETUP + source[match.end() :]
    path.write_text(source, encoding="utf-8")
    print(f"AppDelegate réglé ({path})")


def live_activity() -> None:
    """Pose les fichiers de l'activité en direct, les phrases d'iOS, et branche son module.

    Les fichiers vont où `add_live_activity.rb` les attend : ce script-là les
    inscrit ensuite dans le projet Xcode, qui ne se modifie pas à la main.

    Le module natif est enregistré par un contrôleur à nous
    (`LacetBridgeViewController`) : le `SceneDelegate` de Capacitor doit donc le
    créer à la place du sien.
    """
    source = OVERLAY / "live-activity"
    shutil.copytree(source / "App", APP, dirs_exist_ok=True)
    shutil.copytree(source / "LacetWidgets", APP.parent / "LacetWidgets", dirs_exist_ok=True)

    scene = APP / "SceneDelegate.swift"
    code = scene.read_text(encoding="utf-8")
    if "LacetBridgeViewController()" not in code:
        if "CAPBridgeViewController()" not in code:
            sys.exit("SceneDelegate.swift : contrôleur introuvable — le modèle de Capacitor a changé.")
        code = code.replace("CAPBridgeViewController()", "LacetBridgeViewController()", 1)
        scene.write_text(code, encoding="utf-8")
    print(f"Activité en direct posée ({APP.parent / 'LacetWidgets'})")


def logos() -> None:
    """Pose les logos au choix dans le catalogue, une icône `Logo-<clé>` chacun.

    Dessinés par `npm run icons` d'après `src/logos.js`. `add_live_activity.rb`
    les déclare ensuite à Xcode.
    """
    images = sorted((OVERLAY.parent / "resources" / "logos").glob("*.png"))
    if not images:
        sys.exit("resources/logos est vide — lance « npm run icons ».")
    for image in images:
        folder = APP / "Assets.xcassets" / f"Logo-{image.stem}.appiconset"
        folder.mkdir(parents=True, exist_ok=True)
        shutil.copy(image, folder / "icon.png")
        contents = {
            "images": [{"filename": "icon.png", "idiom": "universal", "platform": "ios", "size": "1024x1024"}],
            "info": {"author": "xcode", "version": 1},
        }
        (folder / "Contents.json").write_text(json.dumps(contents), encoding="utf-8")
    print(f"{len(images)} logos au choix posés")


def privacy_manifest() -> None:
    """Écrit le manifeste de confidentialité que l'App Store exige depuis 2024.

    Sans lui, App Store Connect refuse l'envoi dès qu'une API « à raison
    déclarée » est appelée. Il y en a deux : `UserDefaults`, lu par
    l'`AppDelegate` pour vider le cache web à chaque nouveau build (raison
    `CA92.1` : données propres à l'app), et la date des fichiers, lue par
    `@capacitor/filesystem` (raison `C617.1` : fichiers de l'app). Ce module-là
    n'a pas de manifeste et demande à l'app de le déclarer ; Capacitor et
    RevenueCat portent le leur. Rien n'est collecté ni suivi : les sorties,
    favoris et cartes restent sur le téléphone. `add_live_activity.rb` inscrit
    le fichier dans les ressources.
    """
    manifest = {
        "NSPrivacyTracking": False,
        "NSPrivacyTrackingDomains": [],
        "NSPrivacyCollectedDataTypes": [],
        "NSPrivacyAccessedAPITypes": [
            {
                "NSPrivacyAccessedAPIType": "NSPrivacyAccessedAPICategoryUserDefaults",
                "NSPrivacyAccessedAPITypeReasons": ["CA92.1"],
            },
            {
                "NSPrivacyAccessedAPIType": "NSPrivacyAccessedAPICategoryFileTimestamp",
                "NSPrivacyAccessedAPITypeReasons": ["C617.1"],
            },
        ],
    }
    path = APP / "PrivacyInfo.xcprivacy"
    with path.open("wb") as fh:
        plistlib.dump(manifest, fh)
    print(f"Manifeste de confidentialité écrit ({path})")


if __name__ == "__main__":
    if not (APP / "Info.plist").exists():
        sys.exit(f"Projet iOS introuvable dans {APP} — lance d'abord « npx cap add ios ».")
    info_plist()
    app_delegate()
    live_activity()
    logos()
    privacy_manifest()
