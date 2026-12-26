"""Une version d'essai n'arrive que sur l'iPhone de qui l'a demandée.

Jusqu'au 22 décembre 2026, toute compilation partait chez les testeurs, même
lancée depuis une autre branche : sa publication devenait « la dernière », et la
source SideStore était réécrite. Hors de `main`, rien ne doit plus être publié.
"""

from __future__ import annotations

import importlib.util
import json
import plistlib
import re
import zipfile
from pathlib import Path

RACINE = Path(__file__).resolve().parents[2]
SCRIPT = RACINE / "scripts" / "altstore_source.py"
spec = importlib.util.spec_from_file_location("altstore_source", SCRIPT)
altstore_source = importlib.util.module_from_spec(spec)
spec.loader.exec_module(altstore_source)

# Les commandes d'`ios.yml` qui mettent une version sous les yeux des testeurs.
PUBLIER = re.compile(r"gh release (?:create|upload|edit)|git push|-exportArchive")


def _etapes() -> list[str]:
    recette = (RACINE / ".github" / "workflows" / "ios.yml").read_text(encoding="utf-8")
    return re.split(r"\n      - (?=name:|uses:)", recette)[1:]


def test_hors_de_main_aucune_etape_ne_publie():
    publient = [etape for etape in _etapes() if PUBLIER.search(etape)]
    # La publication, son IPA, la source SideStore et TestFlight.
    assert len(publient) == 4
    sans_garde = [e.splitlines()[0] for e in publient if not re.search(r"\n        if: .*github\.ref == 'refs/heads/main'", e)]
    assert sans_garde == []


def test_l_ipa_publique_n_est_pas_signee_et_testflight_passe_en_dernier():
    # Signée, l'IPA que tout le monde télécharge porterait le nom du compte Apple.
    [compilation] = [etape for etape in _etapes() if "xcodebuild archive" in etape]
    assert "CODE_SIGNING_ALLOWED=NO" in compilation
    # Un refus d'Apple ne retient pas la version de SideStore.
    assert "-exportArchive" in [etape for etape in _etapes() if PUBLIER.search(etape)][-1]


def _ipa(chemin: Path, version: str, build: str) -> None:
    chemin.parent.mkdir(parents=True, exist_ok=True)
    infos = {"CFBundleIdentifier": "fr.lacet.app", "CFBundleShortVersionString": version, "CFBundleVersion": build}
    with zipfile.ZipFile(chemin, "w") as ipa:
        ipa.writestr("Payload/Lacet.app/Info.plist", plistlib.dumps(infos))


def _sert(monkeypatch, *options: str) -> None:
    monkeypatch.setattr("sys.argv", ["altstore_source.py", *options])
    altstore_source.main()


def test_l_essai_se_sert_a_cote_de_l_officielle_sans_la_toucher(tmp_path, monkeypatch):
    servi = tmp_path / "altstore"
    monkeypatch.setattr(altstore_source, "SERVED", servi)
    monkeypatch.setattr(altstore_source, "IPA", tmp_path / "Lacet.ipa")
    monkeypatch.setattr(altstore_source, "ESSAI", tmp_path / "essai" / "Lacet.ipa")
    _ipa(tmp_path / "Lacet.ipa", "1.1.66", "206")
    _sert(monkeypatch, "192.168.1.96")
    officielle = (servi / "source.json").read_bytes()

    for build in ("207", "208"):
        _ipa(tmp_path / "essai" / "Lacet.ipa", f"1.1.66.{build}", build)
        _sert(monkeypatch, "--essai", "192.168.1.96")

    # L'officielle est intacte, et seul le dernier essai reste sur le disque.
    assert (servi / "source.json").read_bytes() == officielle
    assert sorted(p.name for p in servi.glob("*.ipa")) == ["Essai-1.1.66.208.ipa", "Lacet-1.1.66.ipa"]

    essai = json.loads((servi / "essai.json").read_text(encoding="utf-8"))
    app = essai["apps"][0]
    # Même app pour l'iPhone, donc mêmes sorties ; un autre nom dans SideStore, pour ne pas les confondre.
    assert app["bundleIdentifier"] == "fr.lacet.app"
    assert (essai["name"], app["name"]) == ("Lacet essai", "Lacet essai")
    assert essai["identifier"] != json.loads(officielle)["identifier"]
    # SideStore refuse un paquet dont le numéro n'est pas exactement celui annoncé.
    assert (app["version"], app["buildVersion"]) == ("1.1.66.208", "208")
    assert app["downloadURL"] == "http://192.168.1.96:8765/Essai-1.1.66.208.ipa"
