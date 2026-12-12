"""Génération de boucles, de bout en bout sur un réseau synthétique."""

from __future__ import annotations

import pytest

from app.elevation import Terrain
from app.models import SafetyMode, Sport, SurfacePref
from app.osm.graph import build_graph
from app.routing.loops import Candidate, detect_crossings, generate_loops, similarity
from app.routing.weights import STEEP_FACTOR, build_profile
from app.safety.gate import run_gate
from tests.conftest import grid_payload


@pytest.fixture
def profile():
    return build_profile(SurfacePref.mixed, SafetyMode.safe, night=False)


def _start(graph, center):
    node = graph.nearest_node(*center)
    assert node is not None
    return node


class TestGeneration:
    def test_produit_des_boucles(self, grid, grid_center, profile):
        graph = build_graph(grid)
        start = _start(graph, grid_center)
        loops = generate_loops(graph, start, 2000.0, profile, sectors=8)
        assert loops, "aucune boucle générée sur un damier régulier"

    def test_les_boucles_reviennent_au_depart(self, grid, grid_center, profile):
        graph = build_graph(grid)
        start = _start(graph, grid_center)
        for cand in generate_loops(graph, start, 2000.0, profile, sectors=8):
            assert cand.nodes[0] == start
            assert cand.nodes[-1] == start
            assert cand.stats.closure_m < 1.0

    def test_distance_dans_le_bon_ordre_de_grandeur(self, grid, grid_center, profile):
        graph = build_graph(grid)
        start = _start(graph, grid_center)
        loops = generate_loops(graph, start, 2000.0, profile, sectors=8)
        distances = [c.stats.distance_m for c in loops]
        assert any(1400 <= d <= 2600 for d in distances), distances

    def test_le_retour_evite_l_aller(self, grid, grid_center, profile):
        """C'est tout l'intérêt de la pénalité : pas d'aller-retour identique."""
        graph = build_graph(grid)
        start = _start(graph, grid_center)
        for cand in generate_loops(graph, start, 2500.0, profile, sectors=8):
            assert cand.stats.overlap_share < 0.5

    def test_geometrie_continue(self, grid, grid_center, profile):
        graph = build_graph(grid)
        start = _start(graph, grid_center)
        for cand in generate_loops(graph, start, 2000.0, profile, sectors=8):
            assert len(cand.geometry) >= len(cand.edges)
            assert cand.geometry[0] == cand.geometry[-1]

    def test_les_troncons_couvrent_toute_la_distance(self, grid, grid_center, profile):
        graph = build_graph(grid)
        start = _start(graph, grid_center)
        for cand in generate_loops(graph, start, 2000.0, profile, sectors=8):
            total = sum(s.length_m for s in cand.segments)
            assert total == pytest.approx(cand.stats.distance_m, rel=1e-6)


class TestEvitementDuDanger:
    def test_la_departementale_est_contournee(self, grid_center, profile):
        """Une ligne dangereuse au milieu du damier ne doit pas être empruntée
        alors qu'un chemin parallèle sûr existe à 165 m."""
        payload = grid_payload(dangerous_row=4)
        graph = build_graph(payload)
        start = _start(graph, grid_center)

        loops = generate_loops(graph, start, 2000.0, profile, sectors=8)
        assert loops

        passing = [c for c in loops if run_gate(c.stats, "safe").passed]
        assert passing, "aucune boucle sûre alors que le damier en permet"
        for cand in passing:
            assert cand.stats.exposed_share <= 0.03

    def test_mode_standard_moins_severe(self, grid_center):
        payload = grid_payload(dangerous_row=4)
        graph = build_graph(payload)
        start = _start(graph, grid_center)

        safe = build_profile(SurfacePref.mixed, SafetyMode.safe, night=False)
        standard = build_profile(SurfacePref.mixed, SafetyMode.standard, night=False)

        exposure_safe = _mean_exposure(graph, start, safe)
        exposure_standard = _mean_exposure(graph, start, standard)
        assert exposure_safe <= exposure_standard


def _mean_exposure(graph, start, profile) -> float:
    loops = generate_loops(graph, start, 2000.0, profile, sectors=8)
    if not loops:
        return 0.0
    return sum(c.stats.exposed_share for c in loops) / len(loops)


class TestRelief:
    """Tracer vers le terrain demandé, quand on connaît le relief.

    Le cas réel : au pied des Vosges, à Guebwiller, deux boucles sur trois
    montaient dans les vignes, et une demande de plat sortait 290 m de D+ en
    tête. Ici, la moitié ouest du damier est un coteau.
    """

    @staticmethod
    def hillside(center) -> Terrain:
        terrain = Terrain(center[1], center[0], 3000.0)
        terrain.values = [
            200.0 + 40_000.0 * max(0.0, center[0] - lon) for lon, _lat in terrain.points()
        ]
        return terrain

    @staticmethod
    def mean_climb(loops, terrain) -> float:
        return sum(terrain.climb(c.geometry) for c in loops) / len(loops)

    def test_en_plat_les_boucles_restent_en_bas(self, grid, grid_center, profile):
        graph = build_graph(grid)
        start = _start(graph, grid_center)
        terrain = self.hillside(grid_center)
        blind = generate_loops(graph, start, 2000.0, profile, sectors=8, max_candidates=6)
        flat = generate_loops(
            graph, start, 2000.0, profile, sectors=8, max_candidates=6,
            terrain=terrain, climb_fit=lambda per_km: per_km,
        )
        assert flat and blind
        assert self.mean_climb(flat, terrain) < self.mean_climb(blind, terrain) / 2

    def test_la_pente_coute_en_plat(self, grid, grid_center):
        graph = build_graph(grid)
        terrain = self.hillside(grid_center)
        plain = build_profile(SurfacePref.mixed, SafetyMode.safe, night=False)
        flat = build_profile(SurfacePref.mixed, SafetyMode.safe, night=False, terrain=terrain, flat=True)
        before, after = plain.precompute(graph), flat.precompute(graph)
        assert all(a >= b for a, b in zip(after, before))
        assert any(a > b for a, b in zip(after, before))

    def test_la_pente_maximale_ne_touche_que_les_rues_raides(self, grid, grid_center):
        # Sur le coteau, les rues est-ouest montent fort et les rues nord-sud
        # restent à niveau : seules les premières doivent coûter plus, et
        # exactement `STEEP_FACTOR` fois plus. Le relief seul, sans plat ni
        # pente maximale, ne change rien.
        graph = build_graph(grid)
        terrain = self.hillside(grid_center)
        plain = build_profile(SurfacePref.mixed, SafetyMode.safe, night=False, sport=Sport.bike)
        known = build_profile(SurfacePref.mixed, SafetyMode.safe, night=False, sport=Sport.bike, terrain=terrain)
        capped = build_profile(
            SurfacePref.mixed, SafetyMode.safe, night=False, sport=Sport.bike, terrain=terrain, max_grade=0.06,
        )
        before = plain.precompute(graph)
        assert known.precompute(graph) == before
        ratios = [a / b for a, b in zip(capped.precompute(graph), before)]
        assert all(r == pytest.approx(1.0) or r == pytest.approx(STEEP_FACTOR) for r in ratios)
        assert any(r == pytest.approx(STEEP_FACTOR) for r in ratios)
        assert any(r == pytest.approx(1.0) for r in ratios)
        assert capped.min_factor == plain.min_factor

    def test_sans_relief_rien_ne_change(self, grid, grid_center, profile):
        graph = build_graph(grid)
        start = _start(graph, grid_center)
        before = generate_loops(graph, start, 2000.0, profile, sectors=8)
        after = generate_loops(graph, start, 2000.0, profile, sectors=8, climb_fit=lambda x: x)
        assert [c.edges for c in after] == [c.edges for c in before]


class TestSimilarite:
    def test_identique(self, grid, grid_center, profile):
        graph = build_graph(grid)
        start = _start(graph, grid_center)
        loops = generate_loops(graph, start, 2000.0, profile, sectors=8)
        assert similarity(loops[0], loops[0]) == 1.0

    def test_directions_opposees_peu_similaires(self, grid, grid_center, profile):
        graph = build_graph(grid)
        start = _start(graph, grid_center)
        loops = generate_loops(graph, start, 2000.0, profile, sectors=8)
        if len(loops) < 2:
            pytest.skip("pas assez de candidats sur ce réseau")
        pairs = [
            similarity(a, b)
            for i, a in enumerate(loops)
            for b in loops[i + 1 :]
        ]
        assert min(pairs) < 0.6


class TestTraversees:
    """Une traversée en décalé : on rejoint la route, on la longe quelques
    mètres, on la quitte par le chemin d'en face. Relevé au pied des Vosges :
    le moteur la comptait deux fois — en arrivant, puis en repartant —, et une
    seule départementale épuisait les deux traversées que tolère le mode Sûr."""

    @staticmethod
    def crossed(offset_deg: float) -> list:
        lat, lon = 48.80, 2.301
        road = [{"lon": 2.300, "lat": lat}, {"lon": lon, "lat": lat}, {"lon": lon + offset_deg, "lat": lat}, {"lon": 2.304, "lat": lat}]
        payload = {
            "elements": [
                {"type": "way", "id": 1, "tags": {"highway": "secondary", "maxspeed": "80"},
                 "nodes": [1, 2, 3, 4], "geometry": road},
                {"type": "way", "id": 2, "tags": {"highway": "track"},
                 "nodes": [10, 2], "geometry": [{"lon": lon, "lat": lat - 0.002}, road[1]]},
                {"type": "way", "id": 3, "tags": {"highway": "track"},
                 "nodes": [3, 11], "geometry": [road[2], {"lon": lon + offset_deg, "lat": lat + 0.002}]},
            ]
        }
        graph = build_graph(payload)
        south = graph.nearest_node(lon, lat - 0.002)
        here = graph.nearest_node(lon, lat)
        there = graph.nearest_node(lon + offset_deg, lat)
        north = graph.nearest_node(lon + offset_deg, lat + 0.002)
        nodes = [south, here, there, north]
        edges = [
            next(e for e in graph.adj[a] if graph.edges[e].other(a) == b)
            for a, b in zip(nodes, nodes[1:])
        ]
        return detect_crossings(graph, Candidate(edges=edges, nodes=nodes))

    def test_une_traversee_en_decale_compte_une_fois(self):
        hits = self.crossed(0.00007)  # environ 5 m
        assert len(hits) == 1
        assert hits[0].speed_kmh == 80.0

    def test_deux_traversees_eloignees_comptent_deux_fois(self):
        assert len(self.crossed(0.0014)) == 2  # environ 100 m


class TestEpingles:
    """Un retour au même carrefour en moins de `SPUR_MAX_M` est rogné, même par une autre voie."""

    def _payload(self):
        # A—B—C sur une ligne (~55 m par pas), une seconde voie de B à C, et B—D.
        def at(x, y):
            return {"lat": 48.8 + y * 0.0005, "lon": 2.3 + x * 0.0005}

        way = lambda wid, ids, pts: {  # noqa: E731
            "type": "way", "id": wid, "tags": {"highway": "residential"}, "nodes": ids,
            "geometry": [at(*p) for p in pts],
        }
        return {"elements": [
            way(1, [1, 2, 3], [(0, 0), (1, 0), (2, 0)]),
            way(2, [2, 5, 3], [(1, 0), (1.5, 0.1), (2, 0)]),
            way(3, [2, 4], [(1, 0), (1, 1)]),
        ]}

    def test_aller_par_une_voie_retour_par_l_autre(self):
        from app.routing.loops import _trim_spurs

        graph = build_graph(self._payload())
        a, b, c, d = (graph.nearest_node(2.3 + x * 0.0005, 48.8 + y * 0.0005) for x, y in [(0, 0), (1, 0), (2, 0), (1, 1)])
        edge = lambda u, v, way=None: next(  # noqa: E731
            e for e in graph.adj[u]
            if graph.edges[e].other(u) == v and (way is None or graph.edges[e].way_id == way)
        )
        route = [edge(a, b), edge(b, c, 1), edge(c, b, 2), edge(b, d)]
        assert _trim_spurs(graph, a, route, _lengths(graph)) == [edge(a, b), edge(b, d)]

    def test_une_vraie_boucle_reste(self, grid, grid_center):
        from app.routing.loops import _trim_spurs

        graph = build_graph(grid)
        start = _start(graph, grid_center)
        loops = generate_loops(graph, start, 2000.0, build_profile(SurfacePref.mixed, SafetyMode.safe, night=False), sectors=8)
        for cand in loops:
            assert _trim_spurs(graph, start, cand.edges, _lengths(graph)) == cand.edges

    def _same_spot_scene(self):
        # A—B, puis un détour de B à B2 par E (~110 m), B2 étant à 5 m de B ; B2—D.
        def at(x, y):
            return {"lat": 48.8 + y * 0.0005, "lon": 2.3 + x * 0.0005}

        way = lambda wid, ids, pts: {  # noqa: E731
            "type": "way", "id": wid, "tags": {"highway": "residential"}, "nodes": ids,
            "geometry": [at(*p) for p in pts],
        }
        graph = build_graph({"elements": [
            way(1, [1, 2], [(0, 0), (1, 0)]),
            way(2, [2, 6], [(1, 0), (1, 0.09)]),
            way(3, [2, 5, 6], [(1, 0), (2, 0.05), (1, 0.09)]),
            way(4, [6, 4], [(1, 0.09), (1, 1)]),
        ]})
        by_way = {graph.edges[e].way_id: e for e in range(len(graph.edges))}
        a = graph.nearest_node(2.3, 48.8)
        return graph, a, by_way

    def test_un_detour_qui_revient_a_deux_pas_cede_a_l_arete_qui_les_relie(self):
        from app.routing.loops import _trim_spurs

        graph, a, w = self._same_spot_scene()
        route = [w[1], w[3], w[4]]
        assert _trim_spurs(graph, a, route, _lengths(graph)) == [w[1], w[2], w[4]]

    def test_jamais_par_un_passage_que_le_detour_contournait(self):
        from app.routing.loops import _trim_spurs

        graph, a, w = self._same_spot_scene()
        weights = _lengths(graph)
        weights[w[2]] *= 1000.0  # un portail fermé, une rue signalée
        route = [w[1], w[3], w[4]]
        assert _trim_spurs(graph, a, route, weights) == route


def _lengths(graph):
    return [e.length_m for e in graph.edges]


class TestPetitsRonds:
    """Un rond qui ramène au même carrefour se coupe, tant que la distance tient."""

    def _tour(self, square="residential"):
        # Le départ A, la rue A—B, un carré de 220 m de tour accroché à B, puis B—C et C—A.
        def at(x, y):
            return {"lat": 48.8 + y * 0.0005, "lon": 2.3 + x * 0.0005}

        way = lambda wid, ids, pts, kind="residential": {  # noqa: E731
            "type": "way", "id": wid, "tags": {"highway": kind}, "nodes": ids,
            "geometry": [at(*p) for p in pts],
        }
        graph = build_graph({"elements": [
            way(1, [1, 2], [(0, 0), (4, 0)]),
            way(2, [2, 3, 4, 5, 2], [(4, 0), (5, 0), (5, 1), (4, 1), (4, 0)], square),
            way(3, [2, 6], [(4, 0), (4, -4)]),
            way(4, [6, 1], [(4, -4), (0, 0)]),
        ]})
        start = graph.nearest_node(2.3, 48.8)
        # Toutes les voies, dans l'ordre du parcours : A, B, le carré, B, C, A.
        route = sorted(range(len(graph.edges)), key=lambda e: graph.edges[e].way_id)
        return graph, start, route

    def test_le_rond_est_coupe_quand_la_distance_tient(self):
        from app.routing.loops import cut_knots, knot_share

        graph, start, route = self._tour()
        total = sum(graph.edges[e].length_m for e in route)
        cut = cut_knots(graph, start, route, 0.0, 300.0)
        assert [graph.edges[e].way_id for e in cut] == [1, 3, 4]
        assert knot_share(graph, start, cut, total) == 0.0

    def test_il_reste_quand_la_boucle_deviendrait_trop_courte(self):
        from app.routing.loops import cut_knots

        graph, start, route = self._tour()
        total = sum(graph.edges[e].length_m for e in route)
        assert cut_knots(graph, start, route, total - 50.0, 300.0) == route

    def test_un_lobe_entier_de_la_boucle_n_est_pas_un_rond(self):
        from app.routing.loops import cut_knots

        graph, start, route = self._tour()
        assert cut_knots(graph, start, route, 0.0, 100.0) == route

    def test_le_tour_d_un_etang_se_garde(self):
        from app.routing.loops import cut_knots

        # Le carré en chemin, le reste en bitume : on l'a pris pour lui-même.
        graph, start, route = self._tour(square="track")
        assert cut_knots(graph, start, route, 0.0, 300.0) == route
