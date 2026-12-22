"""« A », « A et B », « Toutes » : les notes qu'on accepte, et ce que la recherche en fait.

La note est la promesse de l'app. Deux façons de la trahir : montrer une C à
quelqu'un qui n'accepte que les A et les B, ou rendre un écran vide là où des
boucles existent. La recherche élargit donc d'un cran à la fois, et le dit.
"""

from __future__ import annotations

import asyncio

import pytest

from app import service
from app.models import LoopRequest
from app.osm.extract import read as read_extract, to_cache

from tests.conftest import ORIGIN_LAT, ORIGIN_LON, STEP, grid_payload

# Une grande rue de ville, sans un mot sur son trottoir.
BUSY = {"highway": "tertiary", "maxspeed": "50"}


def rows(payload: dict, busy) -> dict:
    """Le damier, ses rues horizontales choisies devenues passantes (0 : la plus au sud)."""
    for way in payload["elements"][:9]:
        if way["id"] - 1 in busy:
            way["tags"] = dict(BUSY)
    return payload


def crossroads() -> dict:
    """Les quatre bouts de rue qui partent du centre sont passants, eux seuls.

    Toute boucle d'ici en prend un pour partir et un pour revenir : 200 à 350 m
    sur 2,5 km, jamais plus d'un bout d'affilée. Il n'y a donc que des B.
    """
    payload = grid_payload(9)
    out = []
    for way in payload["elements"]:
        if way["id"] not in (5, 14):  # la rue et la colonne du centre
            out.append(way)
            continue
        for k, (first, last) in enumerate(((0, 3), (3, 5), (5, 8))):
            out.append({
                "type": "way",
                "id": way["id"] * 100 + k,
                "tags": dict(BUSY) if k == 1 else way["tags"],
                "nodes": way["nodes"][first:last + 1],
                "geometry": way["geometry"][first:last + 1],
            })
    return {"elements": out}


@pytest.fixture
def plan(monkeypatch):
    async def calm(lat, lon):
        return None

    monkeypatch.setattr(service, "current_wind", calm)

    def run(payload: dict, **extra):
        extract = read_extract(to_cache(read_extract(payload)))

        async def fake_area(lat, lon, radius_m, *, target_m=0.0):
            return extract

        monkeypatch.setattr(service, "fetch_area", fake_area)
        service.graph_cache.clear()
        base = dict(
            lat=ORIGIN_LAT + 4 * STEP, lon=ORIGIN_LON + 4 * STEP, time_of_day="day",
            with_elevation=False, distance_km=2.5, limit=6,
        )
        return asyncio.run(service.plan_loops(LoopRequest(**{**base, **extra})))

    yield run
    service.graph_cache.clear()


def grades(response) -> set[str]:
    return {r.safety.grade for r in response.routes}


def test_a_et_b_laisse_passer_les_b(plan):
    found = plan(crossroads())
    assert grades(found) == {"B"}
    assert found.meta["relaxed"] is False
    # Les mètres au bord de la route passante voyagent avec la note.
    first = found.routes[0].safety
    assert first.unsure_m > 0.05 * found.routes[0].distance_m
    assert 0 < first.longest_unsure_m <= 200


def test_seulement_les_a_se_rabat_sur_les_b_et_le_dit(plan):
    """Rien en A : les B, pas un écran vide — et pas les C d'un coup."""
    found = plan(crossroads(), safety="strict")
    assert grades(found) == {"B"}
    assert found.meta["relaxed"] is True
    assert "« Notes acceptées »" in found.meta["message"]


def test_a_et_b_se_rabat_sur_les_c_et_le_dit(plan):
    """Toutes les rues d'est en ouest sont passantes : la moitié de chaque boucle."""
    payload = rows(grid_payload(9), range(9))
    found = plan(payload)
    assert grades(found) == {"C"}
    assert found.meta["relaxed"] is True
    assert "« Notes acceptées »" in found.meta["message"]
    # « Toutes » les accepte d'emblée : rien à annoncer.
    all_grades = plan(payload, safety="standard")
    assert grades(all_grades) == {"C"}
    assert all_grades.meta["relaxed"] is False


def test_une_c_ne_se_glisse_jamais_parmi_les_a(plan):
    """Le sud est passant, le nord calme : moins de boucles, et l'app le dit."""
    payload = rows(grid_payload(9), range(4))
    found = plan(payload, limit=20)
    assert found.routes and grades(found) <= {"A", "B"}
    assert found.meta["rejected_by"]["grade"] > 0
    assert len(found.routes) < 20
    assert found.meta["fewer"] is True
    assert "« Notes acceptées »" in found.meta["message"]
