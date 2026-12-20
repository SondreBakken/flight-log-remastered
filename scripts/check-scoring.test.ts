// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readRequiredFixtures } from './lib/required-fixtures'

const REPO = join(__dirname, '..')
const SUBPROCESS_TIMEOUT_MS = 60_000
const SCRIPT = 'check-scoring.mts'
const SCORED_FIXTURE = 'fixtures/track-742436.kml'
const UNPARSEABLE_ENDING = "is a geometry or null, not 'unparseable'"
const CROSS_CHECK_OK =
  "ok - fixtures/track-742436.kml: distance_4_point's turnpoint indices resolve (up to rotation) to the placemark's own coordinates"
const ROTATED_LOOP_OK =
  "ok - fixtures/track-742436.kml: distance_flat_triangle's loop indices resolve (up to rotation) to the placemark's own loop coordinates"
const TRIANGLE_KINDS = ['distance_flat_triangle', 'distance_fai_triangle']
const LINE_KIND_COUNT = 5
const SCORING_KIND_COUNT = LINE_KIND_COUNT + TRIANGLE_KINDS.length

const TRACK_COORDINATES = [
  '9.000000,61.000000,800',
  '9.001000,61.000100,801',
  '9.002000,61.000200,802',
  '9.003000,61.000300,803',
  '9.004000,61.000400,804',
]

const TRACK_PLACEMARK = `
    <Placemark>
      <Metadata src="Test" v="1" type="track">
        <FsInfo time_of_first_point="2020-01-01T00:00:00Z" instrument="test" downloaded="2020-01-01T00:00:00Z" hash="x">
          <SecondsFromTimeOfFirstPoint>0 10 20 30 40</SecondsFromTimeOfFirstPoint>
        </FsInfo>
      </Metadata>
      <name>Tracklog</name>
      <LineString>
        <altitudeMode>absolute</altitudeMode>
        <coordinates>${TRACK_COORDINATES.join(' ')}</coordinates>
      </LineString>
    </Placemark>`

const STATS_BLOCK = [
  'Flight statistics',
  'Date                 2020-01-01',
  'Start/finish         00:00:00 - 00:00:40',
  'Duration             0 : 00 : 40',
  'Height (max/min)     804 / 800 m',
  'Max. speed (10s/60s) 10 / 10 km/h',
  'Max. climb (10s/60s) 0.1 / 0.1 m/s',
  'Min. climb (10s/60s) -0.1 / -0.1 m/s',
].join('\n')

function fourPointPlacemark(trackIdx: string): string {
  return `
    <Placemark>
      <Metadata src="Test" v="1" type="distance_4_point">
        <FsInfo track_idx="${trackIdx}" />
      </Metadata>
      <name>Distance over 4 points</name>
      <description><![CDATA[
<pre>
Greatest distance using 4 points

                                                  Sum  0.16
</pre>]]></description>
      <LineString>
        <coordinates>${TRACK_COORDINATES.slice(0, 4).join(' ')}</coordinates>
      </LineString>
    </Placemark>`
}

// A flat triangle whose loop <coordinates> start at the second distinct vertex: the same
// triangle listed from another start vertex, which a closed ring must still match.
function rotatedFlatTrianglePlacemark(): string {
  const coordinates = (...indices: number[]) =>
    indices.map((index) => TRACK_COORDINATES[index]).join(' ')
  return `
    <Placemark>
      <Metadata src="Test" v="1" type="distance_flat_triangle">
        <FsInfo track_idx="0 1 2 3 4" />
      </Metadata>
      <name>Flat triangle</name>
      <description><![CDATA[
<pre>
Flat triangle

                                                  Sum  0.16
</pre>]]></description>
      <MultiGeometry>
        <LineString>
          <coordinates>${coordinates(2, 3, 1, 2)}</coordinates>
        </LineString>
        <LineString>
          <coordinates>${coordinates(0, 4)}</coordinates>
        </LineString>
      </MultiGeometry>
    </Placemark>`
}

// A name and description but no MultiGeometry: neither a real triangle nor the metadata-only stub.
function malformedTrianglePlacemark(kind: string): string {
  return `
    <Placemark>
      <Metadata src="Test" v="1" type="${kind}">
        <FsInfo track_idx="0 1 2 3 4" />
      </Metadata>
      <name>${kind}</name>
      <description><![CDATA[<pre>Sum  0.16</pre>]]></description>
    </Placemark>`
}

function kmlDocument(scoringPlacemarks: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Document>
  <Folder>
    <Metadata src="Test" v="1" type="trip"/>
    <name>Trip</name>
    <description><![CDATA[<pre>
${STATS_BLOCK}
</pre>]]></description>${scoringPlacemarks}
${TRACK_PLACEMARK}
  </Folder>
</Document>`
}

let root: string

// Every required fixture is a bare track, so the script gets past its SKIP gate; only the
// scored fixture carries scoring placemarks.
function writeFixtures(scoredPlacemarks: string): void {
  for (const fixture of readRequiredFixtures(SCRIPT)) {
    const placemarks = fixture === SCORED_FIXTURE ? scoredPlacemarks : ''
    writeFileSync(join(root, fixture), kmlDocument(placemarks))
  }
}

function runCheckScoring() {
  const result = spawnSync(
    join(REPO, 'node_modules', '.bin', 'tsx'),
    ['--tsconfig', join(REPO, 'tsconfig.json'), join(REPO, 'scripts', SCRIPT)],
    { cwd: root, encoding: 'utf8', timeout: SUBPROCESS_TIMEOUT_MS },
  )
  const lines = result.stdout.split('\n')
  const failureCount = Number(/(\d+) failure\(s\)/.exec(result.stdout)?.[1])
  return { ...result, lines, failureCount }
}

function unparseableFailLines(lines: string[]): string[] {
  return lines.filter((line) => line.startsWith('FAIL - ') && line.endsWith(UNPARSEABLE_ENDING))
}

// The synthetic KML cannot satisfy the script's pinned values for the real fixtures, so even
// the baseline exits 1. Each case therefore compares against the baseline's failure count.
let baseline: ReturnType<typeof runCheckScoring>

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'check-scoring-test-'))
  mkdirSync(join(root, 'fixtures'))
  writeFixtures(fourPointPlacemark('0 1 2 3'))
  baseline = runCheckScoring()
}, SUBPROCESS_TIMEOUT_MS * 2)

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('scripts/check-scoring.mts unparseable scoring geometries', () => {
  it('accepts absent and real geometries', () => {
    const okLines = baseline.lines.filter((line) => line.startsWith('ok - ') && line.endsWith(UNPARSEABLE_ENDING))
    expect(okLines).toHaveLength(readRequiredFixtures(SCRIPT).length * SCORING_KIND_COUNT)
    expect(unparseableFailLines(baseline.lines)).toEqual([])
    expect(baseline.lines).toContain(CROSS_CHECK_OK)
    expect(baseline.failureCount).toBeGreaterThanOrEqual(0)
  })

  it(
    'fails when a line geometry is unparseable',
    () => {
      writeFixtures(fourPointPlacemark('0 1 2'))
      const result = runCheckScoring()
      expect(unparseableFailLines(result.lines)).toEqual([
        `FAIL - ${SCORED_FIXTURE}: distance_4_point ${UNPARSEABLE_ENDING}`,
      ])
      expect(result.failureCount).toBe(baseline.failureCount + 1)
      expect(result.status).toBe(1)
    },
    SUBPROCESS_TIMEOUT_MS * 2,
  )

  it(
    'fails for each unparseable triangle geometry',
    () => {
      writeFixtures(fourPointPlacemark('0 1 2 3') + TRIANGLE_KINDS.map(malformedTrianglePlacemark).join(''))
      const result = runCheckScoring()
      expect(unparseableFailLines(result.lines)).toEqual(
        TRIANGLE_KINDS.map((kind) => `FAIL - ${SCORED_FIXTURE}: ${kind} ${UNPARSEABLE_ENDING}`),
      )
      expect(result.failureCount).toBe(baseline.failureCount + 2)
      expect(result.status).toBe(1)
    },
    SUBPROCESS_TIMEOUT_MS * 2,
  )

  it(
    'accepts a closed triangle loop listed from another start vertex',
    () => {
      writeFixtures(fourPointPlacemark('0 1 2 3') + rotatedFlatTrianglePlacemark())
      const result = runCheckScoring()
      expect(result.lines).toContain(ROTATED_LOOP_OK)
      expect(result.failureCount).toBe(baseline.failureCount)
    },
    SUBPROCESS_TIMEOUT_MS * 2,
  )
})
