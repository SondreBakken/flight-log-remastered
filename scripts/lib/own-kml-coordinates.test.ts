import { describe, expect, it } from 'vitest'
import type { LonLat } from './coordinate-rotation'
import { ownCoordinates, ownTriangleCoordinates, parseCoordinatePairs } from './own-kml-coordinates'

const FLAT_LOOP = '10,60,100 11,60,100 10,61,100 10,60,100'
const FLAT_CONNECTOR = '9,59,100 10,60,100'
const FAI_LOOP = '20,60,200 21,60,200 20,61,200 20,60,200'
const FAI_CONNECTOR = '19,59,200 20,60,200'

const kmlWith = (...placemarks: string[]) =>
  `<Document><Folder>${placemarks.join('')}</Folder></Document>`

const triangle = (kind: string, ...lineStrings: string[]) =>
  `<Placemark><Metadata type="${kind}" /><MultiGeometry>${lineStrings
    .map((raw) => `<LineString><coordinates>${raw}</coordinates></LineString>`)
    .join('')}</MultiGeometry></Placemark>`

const line = (kind: string, coordinatesElement: string) =>
  `<Placemark><Metadata type="${kind}" /><LineString>${coordinatesElement}</LineString></Placemark>`

describe('ownTriangleCoordinates', () => {
  it('selects the placemark of the requested kind', () => {
    const kml = kmlWith(
      triangle('distance_flat_triangle', FLAT_LOOP, FLAT_CONNECTOR),
      triangle('distance_fai_triangle', FAI_LOOP, FAI_CONNECTOR),
    )
    expect(ownTriangleCoordinates(kml, 'distance_fai_triangle')).toEqual({
      loop: [[20, 60], [21, 60], [20, 61], [20, 60]],
      connector: [[19, 59], [20, 60]],
    })
    expect(ownTriangleCoordinates(kml, 'distance_flat_triangle')).toEqual({
      loop: [[10, 60], [11, 60], [10, 61], [10, 60]],
      connector: [[9, 59], [10, 60]],
    })
  })

  it('reads coordinates given as a #text record', () => {
    const kml = kmlWith(
      `<Placemark><Metadata type="distance_flat_triangle" /><MultiGeometry>
        <LineString><coordinates id="x">${FLAT_LOOP}</coordinates></LineString>
        <LineString><coordinates id="y">${FLAT_CONNECTOR}</coordinates></LineString>
      </MultiGeometry></Placemark>`,
    )
    expect(ownTriangleCoordinates(kml, 'distance_flat_triangle')).toEqual({
      loop: [[10, 60], [11, 60], [10, 61], [10, 60]],
      connector: [[9, 59], [10, 60]],
    })
  })
})

describe('ownCoordinates', () => {
  it('reads the single LineString of the requested kind', () => {
    const kml = kmlWith(line('distance_open', '<coordinates>1,2,3 4,5,6</coordinates>'))
    expect(ownCoordinates(kml, 'distance_open')).toEqual([[1, 2], [4, 5]])
  })

  it('reads coordinates given as a #text record', () => {
    const kml = kmlWith(line('distance_open', '<coordinates id="x">1,2,3 4,5,6</coordinates>'))
    expect(ownCoordinates(kml, 'distance_open')).toEqual([[1, 2], [4, 5]])
  })
})

describe('null results', () => {
  it.each([
    ['one LineString', kmlWith(triangle('distance_flat_triangle', FLAT_LOOP))],
    [
      'three LineStrings',
      kmlWith(triangle('distance_flat_triangle', FLAT_LOOP, FLAT_CONNECTOR, FLAT_CONNECTOR)),
    ],
    ['no placemark of the kind', kmlWith(triangle('distance_fai_triangle', FAI_LOOP, FAI_CONNECTOR))],
    ['a metadata-only stub', kmlWith('<Placemark><Metadata type="distance_flat_triangle" /></Placemark>')],
    [
      'a LineString without coordinates',
      kmlWith(
        `<Placemark><Metadata type="distance_flat_triangle" /><MultiGeometry>
          <LineString><coordinates>${FLAT_LOOP}</coordinates></LineString><LineString />
        </MultiGeometry></Placemark>`,
      ),
    ],
  ])('ownTriangleCoordinates gives null for %s', (_label, kml) => {
    expect(ownTriangleCoordinates(kml, 'distance_flat_triangle')).toBeNull()
  })

  it('ownCoordinates gives null for an empty coordinates element', () => {
    const kml = kmlWith(line('distance_open', '<coordinates></coordinates>'))
    expect(ownCoordinates(kml, 'distance_open')).toBeNull()
  })

  it('ownCoordinates gives null for a triangle kind, which has no LineString', () => {
    const kml = kmlWith(triangle('distance_flat_triangle', FLAT_LOOP, FLAT_CONNECTOR))
    expect(ownCoordinates(kml, 'distance_flat_triangle')).toBeNull()
  })
})

describe('parseCoordinatePairs', () => {
  it('splits on whitespace runs and ignores surrounding whitespace', () => {
    expect(parseCoordinatePairs('\n\t 1,2,3 \n\t 4,5,6   7,8,9 \n')).toEqual([[1, 2], [4, 5], [7, 8]])
  })

  it('drops the altitude and keeps [lon, lat] order', () => {
    expect(parseCoordinatePairs('10.5,60.25,999')).toEqual([[10.5, 60.25]])
  })

  it('parses a 2-component token', () => {
    expect(parseCoordinatePairs('1,2 3,4')).toEqual([[1, 2], [3, 4]])
  })

  it('gives NaN in the slot of a non-numeric token', () => {
    const pairs: LonLat[] = parseCoordinatePairs('1,2,3 x,4,5')
    expect(pairs[0]).toEqual([1, 2])
    expect(pairs[1][0]).toBeNaN()
    expect(pairs[1][1]).toBe(4)
  })
})
