"""Règle le projet Android généré par Capacitor pour Lacet.

    python android-overlay/customize.py android

Le pendant d'`ios-overlay/customize.py` : le dossier `android/` n'est pas
versionné, `npx cap add android` le régénère, et ce qui distingue Lacet d'un
projet vierge tient ici. Le script se relance sans dégât sur un projet déjà réglé.

Chaque réglage échoue bruyamment si le modèle de Capacitor a changé : mieux vaut
une compilation rouge qu'une app dont le GPS se coupe écran verrouillé.
"""

from __future__ import annotations

import os
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(sys.argv[1] if len(sys.argv) > 1 else "android")
MAIN = ROOT / "app/src/main"
RES = MAIN / "res"
OVERLAY = Path(__file__).resolve().parent
INK = "#0A0910"

PERMISSIONS = [
    "ACCESS_COARSE_LOCATION",
    "ACCESS_FINE_LOCATION",
    # Pendant une sortie, le GPS tourne dans un service visible, avec sa
    # notification : pas besoin de la position « toujours autorisée ».
    "FOREGROUND_SERVICE",
    "FOREGROUND_SERVICE_LOCATION",
    "POST_NOTIFICATIONS",
    # Android 16 : la sortie dans la barre d'état (`setRequestPromotedOngoing`).
    "POST_PROMOTED_NOTIFICATIONS",
    "WAKE_LOCK",
    "VIBRATE",
]

# Un GPX reçu s'ouvre avec Lacet (`onOpenedUrl`, `native.js`). Android le donne
# sous son vrai type, ou comme un fichier quelconque dont seul le nom parle.
# `lacet://` : la boucle d'un ami, depuis la page de son lien (`loopPage.js`).
OPENED = """
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="content" />
                <data android:mimeType="application/gpx+xml" />
                <data android:mimeType="application/gpx" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:scheme="content" android:host="*" android:mimeType="*/*" android:pathPattern=".*\\\\.gpx" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="lacet" />
            </intent-filter>
"""

# Android 11 cache les autres apps : sans cette ligne, aucune synthèse vocale n'est trouvée.
QUERIES = """
    <queries>
        <intent>
            <action android:name="android.intent.action.TTS_SERVICE" />
        </intent>
    </queries>
"""

# Android 16 ignore le portrait sur les tablettes, sauf demande expresse : l'app
# n'a qu'une mise en page, celle du téléphone tenu droit.
KEEP_PORTRAIT = """
        <property
            android:name="android.window.PROPERTY_COMPAT_ALLOW_RESTRICTED_RESIZABILITY"
            android:value="true" />
"""

STYLES = f"""<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="Theme.AppCompat.DayNight.NoActionBar" />
    <!-- « DayNight » : sans lui, la page se croit toujours en clair. -->
    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="android:windowBackground">@color/ink</item>
    </style>
    <!-- Noir uni, comme sur iPhone : l'ouverture trace le logo juste après (Launch.jsx). -->
    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="windowSplashScreenBackground">@color/ink</item>
        <item name="windowSplashScreenAnimatedIcon">@android:color/transparent</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
    </style>
</resources>
"""

VALUES = f"""<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ink">{INK}</color>
    <string name="run_channel">%s</string>
    <string name="watch_channel">%s</string>
    <string name="capacitor_background_geolocation_notification_channel_name">%s</string>
    <string name="capacitor_background_geolocation_notification_icon">drawable/ic_stat_lacet</string>
</resources>
"""

# Les noms des trois notifications, tels que les paramètres d'Android les montrent :
# dans la langue du téléphone, l'anglais à défaut, comme l'app (`systemLang`).
CHANNELS = {
    "": ("Run guidance", "Turns on your watch", "GPS tracking"),
    "-fr": ("Guidage de la sortie", "Virages sur ta montre", "Suivi GPS"),
    "-de": ("Laufnavigation", "Abzweigungen auf der Uhr", "GPS-Aufzeichnung"),
    "-es": ("Guía de la salida", "Giros en tu reloj", "Seguimiento GPS"),
    "-it": ("Guida dell’uscita", "Svolte sull’orologio", "Tracciamento GPS"),
    "-pt": ("Orientação da saída", "Curvas no teu relógio", "Seguimento GPS"),
    "-nl": ("Routebegeleiding", "Bochten op je horloge", "Gps-tracking"),
}

# Le fil du logo (`IN` et `OUT`, `src/Logo.jsx`) : une icône de notification se
# dessine en blanc sur transparent, Android la colore lui-même.
STATUS_ICON = """<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp" android:height="24dp"
    android:viewportWidth="64" android:viewportHeight="64">
    <path android:strokeColor="#FFFFFFFF" android:strokeWidth="8"
        android:pathData="M2 52.5C26 51 47.5 46 47.5 27A15.5 15.5 0 0 0 16.5 27C16.5 46 38 51 62 52.5" />
</vector>
"""

# L'icône remplit son carré ; Android n'en montre que les deux tiers du milieu.
# La marge la ramène tout entière dans cette fenêtre, sur le même noir.
ADAPTIVE_ICON = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ink" />
    <foreground>
        <inset android:drawable="@drawable/lacet_icon" android:inset="16.7%" />
    </foreground>
</adaptive-icon>
"""


def write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def replace_once(text: str, old: str, new: str, where: str) -> str:
    if old not in text:
        sys.exit(f"{where} : « {old.strip()} » introuvable — le modèle de Capacitor a changé.")
    return text.replace(old, new, 1)


def manifest() -> None:
    path = MAIN / "AndroidManifest.xml"
    text = path.read_text(encoding="utf-8")
    if "TTS_SERVICE" in text:
        print("AndroidManifest déjà réglé")
        return
    # « Rien ne quitte le téléphone » : ni copie vers Google, ni vers un autre appareil.
    text = replace_once(text, 'android:allowBackup="true"', 'android:allowBackup="false"', path.name)
    text = replace_once(
        text, 'android:name=".MainActivity"', 'android:name=".MainActivity"\n            android:screenOrientation="portrait"', path.name
    )
    text = replace_once(text, "        </activity>", OPENED + "        </activity>\n" + KEEP_PORTRAIT, path.name)
    permissions = "".join(f'    <uses-permission android:name="android.permission.{name}" />\n' for name in PERMISSIONS)
    # Le GPS reste facultatif : une tablette sans GPS installe l'app et trace ses boucles.
    # `tools:replace` : le module GPS l'exige, et sa réponse l'emporterait.
    for feature in ("android.hardware.location", "android.hardware.location.gps"):
        permissions += f'    <uses-feature android:name="{feature}" android:required="false" tools:replace="android:required" />\n'
    text = replace_once(text, "<manifest ", '<manifest xmlns:tools="http://schemas.android.com/tools" ', path.name)
    text = replace_once(text, "</manifest>", permissions + QUERIES + "</manifest>", path.name)
    path.write_text(text, encoding="utf-8")
    print(f"AndroidManifest réglé ({path})")


def version() -> None:
    path = ROOT / "app/build.gradle"
    text = path.read_text(encoding="utf-8")
    text, codes = re.subn(r"versionCode \d+", f"versionCode {int(os.environ.get('BUILD_NUMBER', '1'))}", text)
    text, names = re.subn(r'versionName "[^"]*"', f'versionName "{os.environ.get("APP_VERSION", "1.1")}"', text)
    if (codes, names) != (1, 1):
        sys.exit("app/build.gradle : version introuvable — le modèle de Capacitor a changé.")
    path.write_text(text, encoding="utf-8")


def sources() -> None:
    for source, target in (("java", MAIN / "java/fr/lacet/app"), ("test", ROOT / "app/src/test/java/fr/lacet/app")):
        target.mkdir(parents=True, exist_ok=True)
        for java in (OVERLAY / source).glob("*.java"):
            shutil.copy(java, target / java.name)


def resources() -> None:
    write(RES / "values/styles.xml", STYLES)
    for suffix, names in CHANNELS.items():
        write(RES / f"values{suffix}/lacet.xml", VALUES % names)
    write(RES / "drawable/ic_stat_lacet.xml", STATUS_ICON)

    icon = OVERLAY.parent / "resources/icon.png"
    for old in RES.glob("mipmap-*/ic_launcher*"):
        old.unlink()
    for name in ("ic_launcher", "ic_launcher_round"):
        write(RES / f"mipmap-anydpi-v26/{name}.xml", ADAPTIVE_ICON)
        # Avant Android 8, l'icône est une simple image.
        (RES / "mipmap-xxxhdpi").mkdir(exist_ok=True)
        shutil.copy(icon, RES / f"mipmap-xxxhdpi/{name}.png")
    (RES / "drawable-nodpi").mkdir(exist_ok=True)
    shutil.copy(icon, RES / "drawable-nodpi/lacet_icon.png")
    print("Icônes, couleurs et textes posés")


if __name__ == "__main__":
    if not (MAIN / "AndroidManifest.xml").exists():
        sys.exit(f"Projet Android introuvable dans {ROOT} — lance d'abord « npx cap add android ».")
    manifest()
    version()
    sources()
    resources()
