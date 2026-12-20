export type LonLat = [number, number]

const EPSILON = 1e-6

const closeEnough = (a: LonLat, b: LonLat) => Math.abs(a[0] - b[0]) < EPSILON && Math.abs(a[1] - b[1]) < EPSILON

// Rotation-tolerant, not permutation-tolerant: track-233524's own distance_out_and_return
// placemark lists its <coordinates> starting one turnpoint later than its own track_idx does
// (confirmed against the description table's Pos. column and each row's DMS lat/lon —
// track_idx is the correct order, the LineString is simply rotated relative to it) — a real,
// benign KML shape on flightlog.org's own server, not a parser bug. Tolerating an arbitrary
// permutation instead would also let a genuine off-by-one slip through if it happened to
// reproduce the same SET of points; a rotation is far narrower than that.
// Float-epsilon-tolerant too: the resolved points and the placemark's own coordinates are two
// separately recorded copies in the same KML.
export function isRotationOfOwnCoordinates(candidate: LonLat[], own: LonLat[]): boolean {
  if (candidate.length !== own.length) return false
  const n = candidate.length
  for (let rotation = 0; rotation < n; rotation++) {
    if (candidate.every((point, i) => closeEnough(point, own[(i + rotation) % n]))) return true
  }
  return false
}

const isClosedRing = (ring: LonLat[]) => ring.length >= 2 && closeEnough(ring[0], ring[ring.length - 1])

// A closed ring repeats its first vertex, so listing it from another start vertex is not a
// cyclic shift of the 4-entry list: rotate over the distinct vertices instead.
export function isClosedRingRotationOfOwnCoordinates(candidate: LonLat[], own: LonLat[]): boolean {
  if (!isClosedRing(candidate) || !isClosedRing(own)) return false
  return isRotationOfOwnCoordinates(candidate.slice(0, -1), own.slice(0, -1))
}
