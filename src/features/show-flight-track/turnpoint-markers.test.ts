import { describe, expect, it } from 'vitest'
import type { TrackPoint } from '@/lib/flightlog/types'
import {
  groupTurnpointMarkersByPixelDistance,
  turnpointGroupLabel,
  turnpointGroupsSignature,
  turnpointBadgeWidthPx,
} from './turnpoint-markers'

// Six points, indices 0-5, lon/lat spaced so a wrong index picks a visibly wrong coordinate —
// except index 5, deliberately set to the exact same coordinate as index 0 (a different array
// element resolving to an identical point, the shape track-985713's own A/B collision has).
const POINTS: TrackPoint[] = [0, 1, 2, 3, 4].map((index) => ({
  lon: 9 + index,
  lat: 61 + index,
  altitude: 800 + index,
  secondsFromStart: index,
}))
POINTS.push({ ...POINTS[0], altitude: 900, secondsFromStart: 5 })

// An identity stand-in for a real map projection: distinct lon/lat pairs a whole degree apart
// project to pixel distances far past any threshold used below, and an exact lon/lat match
// projects to pixel distance zero, so exact-coordinate grouping (#78) falls out of the
// pixel-distance function as the distance-zero case, with no separate exact-equality code path
// to keep in sync.
// Scaled x100 so one degree is 100px, still far past a 20px badge.
const identityProjector = (point: { lon: number; lat: number }) => ({ x: point.lon * 100, y: point.lat * 100 })

// letters is the type's single source of truth (no separate label field) — every assertion
// below reads the display label through turnpointGroupLabel, the same function track-map.tsx
// calls at its own render site, so a mutation of its '/' separator fails here too.
describe('groupTurnpointMarkersByPixelDistance — exact-coordinate collisions (#78), identity projector', () => {
  it('no collision: every turnpoint resolves to a distinct coordinate, one single-letter group per turnpoint in order', () => {
    const groups = groupTurnpointMarkersByPixelDistance([0, 1, 2, 3, 4], POINTS, identityProjector)

    expect(groups).toHaveLength(5)
    expect(groups.map(turnpointGroupLabel)).toEqual(['A', 'B', 'C', 'D', 'E'])
    expect(groups.map((g) => g.letters)).toEqual([['A'], ['B'], ['C'], ['D'], ['E']])
    expect(groups.map((g) => g.point)).toEqual([0, 1, 2, 3, 4].map((i) => POINTS[i]))
  })

  it('empty turnpointIndices: no turnpoints, no groups', () => {
    const groups = groupTurnpointMarkersByPixelDistance([], POINTS, identityProjector)

    expect(groups).toEqual([])
  })

  it('same-array-element duplicate (track-984290 shape): two positions resolving to the same index merge into one D/E badge', () => {
    const groups = groupTurnpointMarkersByPixelDistance([0, 1, 2, 3, 3], POINTS, identityProjector)

    expect(groups).toHaveLength(4)
    expect(groups.map(turnpointGroupLabel)).toEqual(['A', 'B', 'C', 'D/E'])
    expect(turnpointGroupLabel(groups[3])).toBe('D/E')
    expect(groups[3].letters).toEqual(['D', 'E'])
    expect(groups[3].point).toEqual(POINTS[3])
  })

  it('distinct-index/equal-coordinate duplicate (track-985713 shape): two DIFFERENT indices resolving to the same coordinate merge into one A/B badge', () => {
    const groups = groupTurnpointMarkersByPixelDistance([0, 5, 2, 3, 4], POINTS, identityProjector)

    expect(groups).toHaveLength(4)
    expect(groups.map(turnpointGroupLabel)).toEqual(['A/B', 'C', 'D', 'E'])
    expect(turnpointGroupLabel(groups[0])).toBe('A/B')
    expect(groups[0].letters).toEqual(['A', 'B'])
    // The merged group keeps the first occurrence's own point, not the later duplicate's.
    expect(groups[0].point).toEqual(POINTS[0])
  })

  it('two colliding NON-ADJACENT letters (A and C sharing a coordinate, B between them distinct) still merge, as A/C', () => {
    const groups = groupTurnpointMarkersByPixelDistance([0, 1, 5, 3, 4], POINTS, identityProjector)

    expect(groups).toHaveLength(4)
    expect(groups.map(turnpointGroupLabel)).toEqual(['A/C', 'B', 'D', 'E'])
    expect(turnpointGroupLabel(groups[0])).toBe('A/C')
    expect(groups[0].letters).toEqual(['A', 'C'])
  })

  it('three-way merge: three positions resolving to the same coordinate collapse into one C/D/E badge', () => {
    const groups = groupTurnpointMarkersByPixelDistance([0, 1, 2, 2, 2], POINTS, identityProjector)

    expect(groups).toHaveLength(3)
    expect(groups.map(turnpointGroupLabel)).toEqual(['A', 'B', 'C/D/E'])
    expect(turnpointGroupLabel(groups[2])).toBe('C/D/E')
    expect(groups[2].letters).toEqual(['C', 'D', 'E'])
  })

  it('first-and-last merge: A and E sharing a coordinate merge into A/E, leaving B/C/D between them distinct', () => {
    const groups = groupTurnpointMarkersByPixelDistance([0, 1, 2, 3, 5], POINTS, identityProjector)

    expect(groups).toHaveLength(4)
    expect(groups.map(turnpointGroupLabel)).toEqual(['A/E', 'B', 'C', 'D'])
    expect(turnpointGroupLabel(groups[0])).toBe('A/E')
    expect(groups[0].letters).toEqual(['A', 'E'])
  })
})

// A standard spherical Web Mercator projection (the same formula, and the same 512px tile size,
// MapLibre GL JS itself uses internally for map.project) so these fixtures exercise the real
// #83 case with real numbers, not an invented distance scale. Verified against the scout's own
// browser measurements on fixtures/track-985713.kml before being trusted here: at the flight's
// real fit zoom (13.86) this reproduces the flat triangle's D/E pair at ~3.55px apart (measured
// ~3.6px) and the FAI triangle's A/B pair at ~6.00px and D/E pair at ~0.71px (measured 6.0px and
// 0.7px) — the 20px badge height is what these fixtures are checked against.
function webMercatorProjector(zoom: number) {
  const worldSize = 512 * 2 ** zoom
  return (point: { lon: number; lat: number }) => {
    const x = ((point.lon + 180) / 360) * worldSize
    const sinLat = Math.sin((point.lat * Math.PI) / 180)
    const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * worldSize
    return { x, y }
  }
}

// track-985713's flat triangle (fixtures/track-985713.kml, FsInfo track_idx="13 14 157 353
// 354"): A and B (track_idx 13/14) are the pre-existing exact-coordinate collision (#78); D and E
// (track_idx 353/354, ~9.4 m apart) are #83's own case — near, never coordinate-equal.
const FLAT_TRIANGLE_D: TrackPoint = { lon: 10.045983, lat: 59.762133, altitude: 289, secondsFromStart: 354 }
const FLAT_TRIANGLE_E: TrackPoint = { lon: 10.04595, lat: 59.76205, altitude: 288, secondsFromStart: 355 }
const FIT_ZOOM = 13.86

describe('groupTurnpointMarkersByPixelDistance — near-identical collisions (#83), Web Mercator projector', () => {
  it('near pair within threshold merges: 985713 flat-triangle D/E, ~3.55px apart at fit zoom 13.86, under the 20px badge', () => {
    const points = [FLAT_TRIANGLE_D, FLAT_TRIANGLE_E]
    const groups = groupTurnpointMarkersByPixelDistance([0, 1], points, webMercatorProjector(FIT_ZOOM))

    expect(groups).toHaveLength(1)
    expect(turnpointGroupLabel(groups[0])).toBe('A/B')
  })

  it('zoom-reactive: the same D/E coordinates that merge at fit zoom 13.86 separate once zoomed in to 18 (~62.7px apart), same 20px badge', () => {
    const points = [FLAT_TRIANGLE_D, FLAT_TRIANGLE_E]
    const ZOOMED_IN = 18

    const atFitZoom = groupTurnpointMarkersByPixelDistance([0, 1], points, webMercatorProjector(FIT_ZOOM))
    const atZoomedIn = groupTurnpointMarkersByPixelDistance([0, 1], points, webMercatorProjector(ZOOMED_IN))

    expect(atFitZoom).toHaveLength(1)
    expect(atZoomedIn).toHaveLength(2)
    expect(atZoomedIn.map(turnpointGroupLabel)).toEqual(['A', 'B'])
  })

  it('chain in index order: A-near-B and B-near-C, visited A/B/C, merge into one A/B/C badge', () => {
    // Pixel-space fixture, not real geo coordinates: the projector below reads back whatever
    // fake lon each point carries as its pixel x, so A/B/C land at x=0/15/30 — each adjacent
    // pair 15px apart (within a 20px badge), but A and C 30px apart (beyond it).
    const chainProjector = (point: { lon: number; lat: number }) => ({ x: point.lon, y: 0 })
    const points: TrackPoint[] = [0, 15, 30].map((x) => ({ lon: x, lat: 0, altitude: 0, secondsFromStart: 0 }))

    const groups = groupTurnpointMarkersByPixelDistance([0, 1, 2], points, chainProjector)

    expect(groups).toHaveLength(1)
    expect(turnpointGroupLabel(groups[0])).toBe('A/B/C')
    expect(groups[0].letters).toEqual(['A', 'B', 'C'])
  })

  it('order-dependent, not transitive: the same three collinear points visited A/B/C but placed at x=0/30/15 never merge B in', () => {
    // A (x=0) is visited first and starts its own group. B (x=30) is more than 20px from A, so
    // it starts a second group. C (x=15) is visited last: it is within 20px of A (15px), so it
    // joins A's group — but it is also within 20px of B (15px), and never gets tested against
    // B, because the algorithm stops at the FIRST group with a member in range and A's group
    // was found first. B is left in a group of its own. This is the adversarial ordering of the
    // same three pixel positions the chain-in-index-order test above uses (0/15/30), reordered
    // to pin the documented order-dependent behaviour: this greedy single pass never merges two
    // groups that already exist, it only tests a new point against the groups formed so far.
    const chainProjector = (point: { lon: number; lat: number }) => ({ x: point.lon, y: 0 })
    const points: TrackPoint[] = [0, 30, 15].map((x) => ({ lon: x, lat: 0, altitude: 0, secondsFromStart: 0 }))

    const groups = groupTurnpointMarkersByPixelDistance([0, 1, 2], points, chainProjector)

    expect(groups).toHaveLength(2)
    expect(groups.map(turnpointGroupLabel)).toEqual(['A/C', 'B'])
    expect(groups[0].letters).toEqual(['A', 'C'])
    expect(groups[1].letters).toEqual(['B'])
  })
})

describe('turnpointGroupsSignature', () => {
  it('differs when the label sequence differs', () => {
    const groupsAB = groupTurnpointMarkersByPixelDistance([0, 1], POINTS, identityProjector)
    const groupsMerged = groupTurnpointMarkersByPixelDistance([0, 5], POINTS, identityProjector)

    expect(turnpointGroupsSignature(groupsAB)).not.toBe(turnpointGroupsSignature(groupsMerged))
  })

  it('is identical for two independently-computed groupings with the same label sequence', () => {
    const first = groupTurnpointMarkersByPixelDistance([0, 1, 2, 3, 4], POINTS, identityProjector)
    const second = groupTurnpointMarkersByPixelDistance([0, 1, 2, 3, 4], POINTS, identityProjector)

    expect(turnpointGroupsSignature(first)).toBe(turnpointGroupsSignature(second))
    expect(turnpointGroupsSignature(first)).toBe('A|B|C|D|E')
  })
})

// Pixel-space fixture: each point's lon is its pixel x and lat its pixel y, so a test states the
// on-screen layout directly instead of deriving it from a projection.
const pixelProjector = (point: { lon: number; lat: number }) => ({ x: point.lon, y: point.lat })
const pixelPoints = (...coords: Array<[number, number] | number>): TrackPoint[] =>
  coords.map((c, i) => {
    const [x, y] = Array.isArray(c) ? c : [c, 0]
    return { lon: x, lat: y, altitude: 0, secondsFromStart: i }
  })
const indicesOf = (points: TrackPoint[]) => points.map((_, i) => i)
const labelsAt = (...coords: Array<[number, number] | number>) => {
  const points = pixelPoints(...coords)
  return groupTurnpointMarkersByPixelDistance(indicesOf(points), points, pixelProjector).map(turnpointGroupLabel)
}

describe('turnpointBadgeWidthPx', () => {
  it.each([
    ['A', 20],
    ['A/B', 33],
    ['C/D/E', 47],
  ])('label %s renders %dpx wide', (label, width) => {
    expect(turnpointBadgeWidthPx(label)).toBe(width)
  })
})

describe('groupTurnpointMarkersByPixelDistance — width-aware merge of overlapping pills (#469)', () => {
  it('a merged A/B badge absorbs a single 21px away, whose pill it would overlap', () => {
    expect(labelsAt(0, 0, 21)).toEqual(['A/B/C'])
  })

  it('the pill bound is inclusive: 26.5px merges, 27px stays separate', () => {
    expect(labelsAt(0, 0, 26.5)).toEqual(['A/B/C'])
    expect(labelsAt(0, 0, 27)).toEqual(['A/B', 'C'])
  })

  it('vertical offset counts: the merged pill gains no vertical reach, so 21px straight below stays separate', () => {
    expect(labelsAt(0, 0, [0, 21])).toEqual(['A/B', 'C'])
  })

  it('a diagonal offset inside the capsule merges: dx 20, dy 10 clears the 6.5px segment half-length', () => {
    expect(labelsAt(0, 0, [20, 10])).toEqual(['A/B/C'])
  })

  it('a merge that widens a badge is re-checked against every remaining group (cascade)', () => {
    expect(labelsAt(0, 0, 26, -33)).toEqual(['A/B/C/D'])
  })

  it('merged letters stay in turnpoint order and the anchor is the earlier group point', () => {
    const points = pixelPoints(0, 26, 0)
    const groups = groupTurnpointMarkersByPixelDistance([0, 1, 2], points, pixelProjector)

    expect(groups.map(turnpointGroupLabel)).toEqual(['A/B/C'])
    expect(groups[0].point).toEqual(points[0])
  })

  it('singles keep plain centre-distance grouping: 20px merges, 20.5px does not', () => {
    expect(labelsAt(0, 20)).toEqual(['A/B'])
    expect(labelsAt(0, 20.5)).toEqual(['A', 'B'])
  })
})
