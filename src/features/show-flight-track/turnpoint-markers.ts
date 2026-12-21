import type { TrackPoint } from '@/lib/flightlog/types'
import { turnpointLetter } from './scoring-overlay'

// One rendered marker, carrying every letter that resolves to a badge-overlapping point (#78,
// #83). `letters` is the single source of truth for what a marker shows; there is no separate
// `label` field to keep in sync — the display label ('A', or a merged 'D/E') is derived via
// turnpointGroupLabel below.
export type TurnpointMarkerGroup = {
  point: TrackPoint
  letters: string[]
}

// The one place that owns the '/' separator between merged letters, so track-map.tsx and any
// test asserting on the rendered label go through the same code instead of re-deriving it.
export function turnpointGroupLabel(group: TurnpointMarkerGroup): string {
  return group.letters.join('/')
}

// A cheap identity for "did the grouping actually change" between two renders — just the label
// sequence, not each group's own anchor coordinate too: the label sequence alone already fully
// determines the grouping (letters are assigned in turnpoint order and never reused across
// groups, so two groups can never share a label the way they could share an unrelated anchor),
// so a second coordinate half would only ever agree or disagree in lockstep with the labels, never
// catch a change the labels missed. track-map.tsx's zoom/pan/pitch listener calls this on every
// re-derived grouping and skips tearing down and re-adding markers when it comes back unchanged.
export function turnpointGroupsSignature(groups: TurnpointMarkerGroup[]): string {
  return groups.map(turnpointGroupLabel).join('|')
}

type Pixel = { x: number; y: number }

export const TURNPOINT_BADGE_HEIGHT_PX = 20

// Horizontal chrome of a badge: `px-1` padding (2 x 4px) plus `border-2` (2 x 2px).
const BADGE_CHROME_WIDTH_PX = 12
// Rendered width of one glyph of the 10px semibold badge font, slash included.
const BADGE_GLYPH_WIDTH_PX = 7

// The one place that owns a badge's rendered width: track-map.tsx sets it inline, and the
// overlap test below reads the same number, so the model and the DOM cannot drift apart. The
// 20px floor keeps a single letter the 20x20 circle it always was.
export function turnpointBadgeWidthPx(label: string): number {
  return Math.max(TURNPOINT_BADGE_HEIGHT_PX, BADGE_CHROME_WIDTH_PX + BADGE_GLYPH_WIDTH_PX * label.length)
}

function pixelDistance(a: Pixel, b: Pixel): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

// The clustering loop's own working state for one group: its rendered shape (TurnpointMarkerGroup)
// plus every member's pixel position, kept alongside it only so the next turnpoint can be tested
// against all of them — the final return value below strips this back down to just the groups.
type ClusterInProgress = { group: TurnpointMarkerGroup; pixels: Pixel[] }

function hasMemberWithin(cluster: ClusterInProgress, pixel: Pixel): boolean {
  return cluster.pixels.some((existing) => pixelDistance(existing, pixel) <= TURNPOINT_BADGE_HEIGHT_PX)
}

// A badge is a pill: a horizontal segment (its width minus the two end caps) swept by a circle of
// the badge's radius, centred on the group's anchor. Two pills overlap iff the distance between
// their segments is at most one badge height. For two single letters both segments are a point,
// so this reduces to centre distance <= 20, the same test pass 1 applies.
function badgesOverlap(a: ClusterInProgress, b: ClusterInProgress): boolean {
  const segmentOf = (cluster: ClusterInProgress) =>
    turnpointBadgeWidthPx(turnpointGroupLabel(cluster.group)) - TURNPOINT_BADGE_HEIGHT_PX
  const dx = Math.abs(a.pixels[0].x - b.pixels[0].x)
  const dy = Math.abs(a.pixels[0].y - b.pixels[0].y)
  return Math.hypot(Math.max(0, dx - (segmentOf(a) + segmentOf(b)) / 2), dy) <= TURNPOINT_BADGE_HEIGHT_PX
}

function letterOrder(a: string, b: string): number {
  return a.charCodeAt(0) - b.charCodeAt(0)
}

// Folds `later` into `earlier`: the badge stays anchored at the earlier group's point.
function absorbCluster(earlier: ClusterInProgress, later: ClusterInProgress): void {
  earlier.group.letters.push(...later.group.letters)
  earlier.group.letters.sort(letterOrder)
  earlier.pixels.push(...later.pixels)
}

// Merging widens a badge, which can bring it into reach of a third group, so the scan restarts
// after every merge. Each merge removes a group, so this ends after at most n-1 merges.
function mergeOverlappingClusters(clusters: ClusterInProgress[]): void {
  for (let i = 0; i < clusters.length; i++) {
    for (let j = i + 1; j < clusters.length; j++) {
      if (!badgesOverlap(clusters[i], clusters[j])) continue
      absorbCluster(clusters[i], clusters[j])
      clusters.splice(j, 1)
      i = -1
      break
    }
  }
}

// Grouped by projected screen distance, not by coordinate or index: track-984290's FAI triangle
// collides through a repeated index (D and E are both track_idx 1215, the same array element),
// track-985713's flat triangle collides through two DIFFERENT indices (A at track_idx 13, B at
// track_idx 14) that independently resolve to the identical lon/lat, and that same fixture's D/E
// pair (track_idx 353/354) never shares a coordinate at all — they sit ~9.4 m apart, close enough
// to overlap on screen at typical zoom but far enough that no coordinate-equality check would ever
// catch them (#83). Projecting through the caller-supplied `projectToPixel` rather than comparing
// lon/lat keeps this function pure and unit-testable without a live MapLibre map, and makes the
// grouping answer change with zoom the way the visual overlap it's modelling does: the same pair
// of points is many screen pixels apart at a close zoom and a few pixels apart zoomed out.
//
// Two passes. Pass 1 is a greedy pass in turnpoint order, ORDER-DEPENDENT and not transitive: a
// turnpoint joins the first existing group with ANY member within one badge height (inclusive,
// so an exact-coordinate pair merges), else it starts a group anchored at its own point. Pass 2
// (#469) then merges groups whose rendered pills overlap, because pass 1 treats every badge as a
// 20px circle while a merged label renders wider (turnpointBadgeWidthPx), so a neighbour 21 to
// 26px from a merged badge's anchor would still overlap it.
//
// The invariant this guarantees, and the one verify-scoring.mts's rect-intersection oracle relies
// on: once both passes finish, no two rendered pills overlap. A group's anchor is never moved
// (the badge always sits exactly on one of the flight's own real turnpoints, not on a computed
// centroid), and a pass-2 merge keeps the earlier group's anchor and sorts letters back into
// turnpoint order. Turnpoint order is fixed per flight, so the result is deterministic.
export function groupTurnpointMarkersByPixelDistance(
  turnpointIndices: number[],
  points: TrackPoint[],
  projectToPixel: (point: TrackPoint) => Pixel,
): TurnpointMarkerGroup[] {
  const groups: ClusterInProgress[] = []

  turnpointIndices.forEach((index, position) => {
    // Unguarded: turnpointIndices are parse-validated to be in range for points before a
    // ScoringGeometry is ever constructed (see parse-track.ts's assertIndicesConsistent /
    // assertTriangleShapeConsistent), so an out-of-range index here would already mean a bug
    // upstream of this function, not a case for it to defend against.
    const point = points[index]
    const letter = turnpointLetter(position)
    const pixel = projectToPixel(point)

    const nearbyCluster = groups.find((cluster) => hasMemberWithin(cluster, pixel))
    if (nearbyCluster) {
      nearbyCluster.group.letters.push(letter)
      nearbyCluster.pixels.push(pixel)
      return
    }

    groups.push({ group: { point, letters: [letter] }, pixels: [pixel] })
  })

  mergeOverlappingClusters(groups)

  return groups.map(({ group }) => group)
}
