/**
 * Les aménagements cyclables des rues gardées en mémoire, pour la carte.
 *
 * Les tuiles du fond (OpenFreeMap) ne portent que les voies à part : une bande
 * peinte sur la chaussée (`cycleway=lane`), une voie de bus ouverte aux vélos ou
 * une vélorue n'y sont pas, et l'itinéraire semblait coupé à chaque carrefour où
 * la piste devient bande. Les rues du moteur, elles, gardent toutes leurs
 * étiquettes OpenStreetMap (`edgeCycle`, voir `cycleKind`) : on les dessine.
 */

// Au-delà, la carte ralentit sans rien montrer de plus à ce zoom.
const MAX_FEATURES = 6000

// Où `cycleKind` range chaque côté de la rue : son décalage, et le côté qu'il dit
// à la carte (1 à droite, -1 à gauche, 0 la voie entière).
const SIDES = [[0, 0], [2, 1], [4, -1]]

/**
 * Les arêtes cyclables de `graphs` qui ont au moins un point dans `bbox`
 * (`[ouest, sud, est, nord]`), en GeoJSON, un trait par aménagement. `kind` :
 * 1 bande peinte, 2 piste à part, 3 passage partagé ; `side`, voir `SIDES`.
 * Une même voie présente dans deux graphes n'est rendue qu'une fois.
 */
export function cycleFeatures(graphs, [west, south, east, north]) {
  const features = []
  const seen = new Set()
  for (const graph of graphs) {
    const kinds = graph.edgeCycle
    if (!kinds) continue
    const coords = graph.coords
    for (let e = 0; e < kinds.length; e += 1) {
      if (!kinds[e]) continue
      const start = graph.edgeCoordStart[e]
      const count = graph.edgeCoordCount[e]
      let inside = false
      for (let k = start; k < start + count && !inside; k += 1) {
        const lon = coords[2 * k]
        const lat = coords[2 * k + 1]
        inside = lon >= west && lon <= east && lat >= south && lat <= north
      }
      if (!inside) continue
      const line = graph.coordsFrom(e, graph.edgeA[e])
      const key = `${graph.edgeWayId[e]}:${line[0]}:${line[line.length - 1]}`
      if (seen.has(key)) continue
      seen.add(key)
      for (const [shift, side] of SIDES) {
        const kind = (kinds[e] >> shift) & 3
        if (kind) features.push({ type: 'Feature', properties: { kind, side }, geometry: { type: 'LineString', coordinates: line } })
      }
      if (features.length >= MAX_FEATURES) return features
    }
  }
  return features
}
