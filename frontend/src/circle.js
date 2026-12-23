/** Cercle géographique approché — MapLibre ne sait pas dessiner un rayon en mètres. */
export function circlePolygon([lon, lat], radiusM, steps = 48) {
  const dLat = radiusM / 111_320
  const dLon = radiusM / (111_320 * Math.cos((lat * Math.PI) / 180))
  const ring = []
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * 2 * Math.PI
    ring.push([lon + dLon * Math.cos(angle), lat + dLat * Math.sin(angle)])
  }
  return { type: 'Polygon', coordinates: [ring] }
}

/** La forme d'une zone à éviter : son tracé à main levée, sinon son cercle. */
export function zoneShape(z) {
  return z.polygon ? { type: 'Polygon', coordinates: [[...z.polygon, z.polygon[0]]] } : circlePolygon([z.lon, z.lat], z.radius_m)
}

/** Le point à `radiusM` du centre, dans la direction `deg` (0 au nord, 90 à l'est). */
export function awayFrom([lon, lat], radiusM, deg) {
  const rad = (deg * Math.PI) / 180
  return [
    lon + (radiusM * Math.sin(rad)) / (111_320 * Math.cos((lat * Math.PI) / 180)),
    lat + (radiusM * Math.cos(rad)) / 111_320,
  ]
}

/** Le quartier de cercle tourné vers `deg`, 45° de chaque côté. */
export function sectorPolygon(center, radiusM, deg) {
  const arc = Array.from({ length: 19 }, (_, i) => awayFrom(center, radiusM, deg - 45 + i * 5))
  return { type: 'Polygon', coordinates: [[center, ...arc, center]] }
}
