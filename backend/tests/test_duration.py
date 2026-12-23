"""Une durée demandée est tenue, pente comprise.

« 45 minutes » se traduisait en kilomètres à plat : au pied des Vosges, la
boucle durait 12 % de plus en médiane quand on demandait des côtes, 29 % au
pire. Le 23 décembre 2026, 202 boucles sur 315 tombaient à moins de 10 % de la
durée voulue. Chaque boucle se mesure désormais en « longueur à plat ».
"""

from __future__ import annotations

import asyncio

import pytest

from app import service
from app.elevation import Relief, Terrain
from app.models import LoopRequest
from app.osm.extract import read as read_extract, to_cache
from tests.conftest import ORIGIN_LAT, ORIGIN_LON, STEP, grid_payload


def hillside(lon: float, lat: float) -> float:
    """Un versant régulier, 12 % vers le nord."""
    return 200.0 + (lat - ORIGIN_LAT) * 111_320.0 * 0.12


@pytest.fixture
def plan(monkeypatch):
    extract = read_extract(to_cache(read_extract(grid_payload(15))))

    async def fake_area(lat, lon, radius_m, *, target_m=0.0):
        return extract

    async def calm(lat, lon):
        return None

    async def slope(routes):
        return [Relief([hillside(lon, lat) for lon, lat in coords], False) for coords in routes]

    monkeypatch.setattr(service, "fetch_area", fake_area)
    monkeypatch.setattr(service, "current_wind", calm)
    monkeypatch.setattr(service, "fetch_many", slope)

    def run(**extra):
        service.graph_cache.clear()
        base = dict(
            lat=ORIGIN_LAT + 7 * STEP, lon=ORIGIN_LON + 7 * STEP, time_of_day="day",
            pace_sec_per_km=400, limit=6, elevation="hilly",
        )
        return asyncio.run(service.plan_loops(LoopRequest(**{**base, **extra}))).routes

    yield run
    service.graph_cache.clear()


@pytest.mark.parametrize("extra", [{}, {"form": "eight"}, {"form": "laps", "laps": 2}])
def test_la_duree_demandee_est_tenue_dans_les_pentes(plan, extra):
    routes = plan(duration_min=25, **extra)
    assert routes
    for route in routes:
        assert abs(route.duration_s / 60 - 25) <= 2.5
    # La pente se paie : à la même allure, la boucle est plus courte qu'à plat.
    assert min(r.distance_m for r in routes) < 25 * 60 / 400 * 1000 * 0.97


def test_une_distance_demandee_ne_change_pas(plan):
    """La pente ne raccourcit que ce qui se demande en minutes."""
    for route in plan(distance_km=3.75):
        assert abs(route.distance_m - 3750) <= 375


def test_a_velo_la_pente_ne_compte_pas(plan):
    """La règle des pentes ne vaut qu'à pied : à vélo, la descente rend bien plus."""
    for route in plan(duration_min=15, sport="bike", speed_kmh=15):
        assert abs(route.distance_m - 3750) <= 375


def test_le_relief_de_la_zone_prevoit_le_temps():
    grid = Terrain(ORIGIN_LAT, ORIGIN_LON, 2000.0)
    grid.values = [300.0 for _ in grid.points()]
    line = [(ORIGIN_LON, ORIGIN_LAT), (ORIGIN_LON, ORIGIN_LAT + 0.01)]
    assert grid.slope(line) == 1.0
    grid.values = [hillside(*c) for c in grid.points()]
    assert grid.slope(line) > 1.4
    assert grid.slope(line[::-1]) < 1.0
