"""Vérifie que les textes de `docs/fiche-appstore.md` tiennent dans les limites d'Apple.

App Store Connect refuse un texte trop long au moment de le coller : autant le
savoir en l'écrivant. Chaque titre dit sa limite, « (30 caractères) » ou
« (100 octets) », et le bloc qui suit est le texte.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

FICHE = Path(__file__).resolve().parent.parent / "docs" / "fiche-appstore.md"
BLOC = re.compile(r"^### (.+?) \((\d+) (caractères|octets)\)\n\n```text\n(.*?)\n```", re.M | re.S)


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    blocs = BLOC.findall(FICHE.read_text(encoding="utf-8"))
    assert len(blocs) == 11, f"{len(blocs)} textes trouvés au lieu de 11"
    trop = 0
    for titre, limite, unite, texte in blocs:
        taille = len(texte.encode()) if unite == "octets" else len(texte)
        trop += taille > int(limite)
        print(f"{'TROP LONG' if taille > int(limite) else 'ok':9} {taille:5} / {limite} {unite}  {titre}")
    return 1 if trop else 0


if __name__ == "__main__":
    raise SystemExit(main())
