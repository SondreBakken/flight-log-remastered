import { XMLParser } from 'fast-xml-parser'
import type { ScoringGeometryKind, TriangleScoringGeometryKind } from '../../src/lib/flightlog/types'
import type { LonLat } from './coordinate-rotation'

// The re-extraction below is deliberately independent of parse-track.ts's own coordinate
// handling (a fresh regex-free XML parse of the same raw KML text): the scoring checks exist
// specifically to catch that file's own index-resolution bugs, so they cannot trust its
// account of what a placemark's coordinates are.
const xmlParser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' })

function toArray<T>(value: T | T[] | undefined): T[] {
  if (value === undefined) return []
  return Array.isArray(value) ? value : [value]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function ownTextValue(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  if (isRecord(value) && '#text' in value) return ownTextValue(value['#text'])
  return null
}

function findOwnPlacemark(kml: string, kind: ScoringGeometryKind): unknown {
  const document = xmlParser.parse(kml) as Record<string, unknown>
  const folder = isRecord(document.Document) ? document.Document.Folder : undefined
  const placemarks = isRecord(folder) ? toArray(folder.Placemark) : []
  return placemarks.find((p) => isRecord(p) && isRecord(p.Metadata) && p.Metadata['@_type'] === kind)
}

export function parseCoordinatePairs(raw: string): LonLat[] {
  return raw
    .trim()
    .split(/\s+/)
    .map((triple) => {
      const [lon, lat] = triple.split(',').map(Number)
      return [lon, lat] as LonLat
    })
}

// The placemark's own <coordinates>, in the order the KML itself lists them, not the order
// its own track_idx resolves to, which is exactly the thing being cross-checked.
export function ownCoordinates(kml: string, kind: ScoringGeometryKind): LonLat[] | null {
  const placemark = findOwnPlacemark(kml, kind)
  if (!isRecord(placemark) || !isRecord(placemark.LineString)) return null
  const raw = ownTextValue(placemark.LineString.coordinates)
  if (!raw) return null
  return parseCoordinatePairs(raw)
}

// The triangle-kind sibling of ownCoordinates (#58's own anti-off-by-one gate; see
// parse-track.ts's extractTriangleCoordinates for why triangles need this at all): a triangle
// placemark's own coordinates live under a MultiGeometry of two LineStrings (loop, connector),
// never a single <LineString> the way the five line kinds are, so reading `.LineString`
// directly would find nothing on every real triangle.
export function ownTriangleCoordinates(
  kml: string,
  kind: TriangleScoringGeometryKind,
): { loop: LonLat[]; connector: LonLat[] } | null {
  const placemark = findOwnPlacemark(kml, kind)
  if (!isRecord(placemark) || !isRecord(placemark.MultiGeometry)) return null
  const lineStrings = toArray(placemark.MultiGeometry.LineString)
  if (lineStrings.length !== 2) return null
  const [loopRaw, connectorRaw] = lineStrings.map((lineString) =>
    isRecord(lineString) ? ownTextValue(lineString.coordinates) : null,
  )
  if (loopRaw == null || connectorRaw == null) return null
  return { loop: parseCoordinatePairs(loopRaw), connector: parseCoordinatePairs(connectorRaw) }
}
