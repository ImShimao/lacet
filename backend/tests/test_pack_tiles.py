"""Les archives de rues : une zone ajoutée complète un bloc, elle ne l'écrase pas.

Un bloc d'un demi-degré peut être à cheval sur deux zones. Fabriquer la seconde
seule réécrivait le bloc avec ses seules tuiles, et les rues de la première y
disparaissaient sans un mot.
"""

from __future__ import annotations

import importlib.util
import subprocess
import sys
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[2] / "frontend" / "scripts" / "pack_tiles.py"
spec = importlib.util.spec_from_file_location("pack_tiles", SCRIPT)
pack_tiles = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pack_tiles)


def test_pack_puis_unpack_rend_les_memes_tuiles():
    tiles = {(10, 20): b'{"a":1}', (11, 20): b'{"b":2}'}
    assert pack_tiles.unpack(pack_tiles.pack(tiles, 0, 1)) == tiles


def _fabriquer(tuiles: Path, out: Path, contenu: dict[str, bytes], *extra: str) -> None:
    tuiles.mkdir(parents=True, exist_ok=True)
    for key, raw in contenu.items():
        (tuiles / f"{key}.json").write_bytes(raw)
    subprocess.run([sys.executable, str(SCRIPT), str(tuiles), str(out), *extra], check=True, capture_output=True)


def test_une_zone_ajoutee_garde_les_tuiles_publiees_du_meme_bloc(tmp_path):
    publie = tmp_path / "publie"
    _fabriquer(tmp_path / "a", publie, {"0_0": b"vieille", "1_0": b"voisine"})
    neuf = tmp_path / "neuf"
    _fabriquer(tmp_path / "b", neuf, {"1_0": b"refaite", "2_0": b"nouvelle"}, "--merge", str(publie))
    tuiles = pack_tiles.unpack((neuf / "0_0.lct").read_bytes())
    # La tuile refaite gagne ; celle qu'on ne refaisait pas reste.
    assert tuiles == {(0, 0): b"vieille", (1, 0): b"refaite", (2, 0): b"nouvelle"}
