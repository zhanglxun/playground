import { describe, expect, it } from 'vitest'
import { JADE_PEAK_LANDMARKS } from './jadePeakLandmarks'
import { entranceWorld, jadeBoardwalkPoints, jadeLivingFootprints } from './jadePeakFootprints'
import {
  JADE_STREAM,
  jadeStreamChannel,
  jadeStreamHalfWidth,
  jadeStreamNearest,
  jadeStreamTone,
} from './jadePeakStream'
import {
  GROUND_Y,
  JADE_GRID,
  JADE_RADII,
  cellCentre,
  jadeMountainSurface,
  jadePeakHeight,
  jadeTerrainAt,
  shapedRadius,
  shoreDrift,
} from './jadePeakTerrain'

const radiusOf = (x: number, z: number) => shapedRadius(x, z)
const shoreRadiusAt = (x: number, z: number) => JADE_RADII.shore + shoreDrift(Math.atan2(z, x))

/** 折线上每隔约 1 单位取一点，含端点。 */
function sampleStream(step = 1): [number, number][] {
  const points: [number, number][] = []
  for (let i = 0; i < JADE_STREAM.length - 1; i++) {
    const [ax, az] = JADE_STREAM[i]!
    const [bx, bz] = JADE_STREAM[i + 1]!
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step))
    for (let k = 0; k < n; k++) points.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n])
  }
  points.push([...JADE_STREAM[JADE_STREAM.length - 1]!] as [number, number])
  return points
}

describe('jade peak stream mouth (0.6.1 B2)', () => {
  it('flows downhill from a ravine on the mountain to the waterline', () => {
    const heights = JADE_STREAM.map(([x, z]) => jadePeakHeight(x, z))
    for (let i = 1; i < heights.length; i++) {
      // 平地段高度相等；山涧与沙滩段必须严格往下流。
      expect(heights[i]!).toBeLessThanOrEqual(heights[i - 1]! + 1e-6)
    }
    const [sx, sz] = JADE_STREAM[0]!
    expect(heights[0]!).toBeGreaterThan(15)
    expect(jadeMountainSurface(sx, sz).valley).toBeGreaterThan(0.6)
    const [mx, mz] = JADE_STREAM[JADE_STREAM.length - 1]!
    expect(jadePeakHeight(mx, mz)).toBeLessThan(0.3)
    expect(jadePeakHeight(mx, mz)).toBeGreaterThan(-0.6)
    expect(radiusOf(mx, mz)).toBeGreaterThan(JADE_RADII.coastEdge)
    expect(radiusOf(mx, mz)).toBeLessThanOrEqual(shoreRadiusAt(mx, mz))
  })

  it('does not touch the flat, buildable coast: the ground plane stays exact under the stream', () => {
    let checked = 0
    for (const [x, z] of sampleStream(0.5)) {
      // 中线与两侧 3 单位内，只要该点本身落在海岸带（山脚与沙滩之间）就必须严格等于可建面。
      for (const [dx, dz] of [
        [0, 0],
        [3, 0],
        [-3, 0],
        [0, 3],
        [0, -3],
      ] as const) {
        const px = x + dx
        const pz = z + dz
        const r = radiusOf(px, pz)
        if (r < JADE_RADII.peakFoot + 1 || r > JADE_RADII.coastEdge - 0.5) continue
        checked++
        expect(jadePeakHeight(px, pz)).toBe(GROUND_Y)
      }
    }
    expect(checked).toBeGreaterThan(50)
  })

  it('cuts a shallow notch into the sand slope only: the centre line is the low point of a same-radius cross-section', () => {
    const [mx, mz] = JADE_STREAM[JADE_STREAM.length - 3]!
    const r0 = radiusOf(mx, mz)
    expect(r0).toBeGreaterThan(JADE_RADII.coastEdge + 4)
    const angle = Math.atan2(mz, mx)
    const arc = Math.hypot(mx, mz)
    // 沿同一半径的圆弧横穿溪身，避免把"离岸远近"的坡度当成缺口。
    const at = (offset: number) => {
      const a = angle + offset / arc
      const f = 100 / shapedRadius(Math.cos(a) * 100, Math.sin(a) * 100)
      return jadePeakHeight(Math.cos(a) * r0 * f, Math.sin(a) * r0 * f)
    }
    expect(at(0)).toBeLessThan(at(-6) - 0.05)
    expect(at(0)).toBeLessThan(at(6) - 0.05)
    expect(jadeStreamChannel(mx, mz)).toBeGreaterThan(0.95)
    expect(jadeStreamChannel(mx + 20, mz)).toBe(0)
  })

  it('keeps the buildable cells crossed by the stream buildable (colour-only across the coast)', () => {
    let buildableCrossed = 0
    for (const [x, z] of sampleStream(1)) {
      const r = radiusOf(x, z)
      if (r < JADE_RADII.peakFoot + 2 || r > JADE_RADII.coastEdge - 2) continue
      if (jadeTerrainAt(x, z) === 'buildable') buildableCrossed++
    }
    expect(buildableCrossed).toBeGreaterThan(5)
  })

  it('stays clear of landmarks, protected zones, the entrance and the boardwalk', () => {
    const { entrance, zones } = jadeLivingFootprints(JADE_PEAK_LANDMARKS)
    const obstacles: { x: number; z: number; clear: number; what: string }[] = []
    for (const landmark of JADE_PEAK_LANDMARKS)
      obstacles.push({
        x: landmark.position[0],
        z: landmark.position[2],
        clear: landmark.id.startsWith('jade-summit') ? 0 : 15,
        what: landmark.id,
      })
    // 「岸线障碍」是整圈不可建的滩边格，不是具体物件，排除。
    for (const zone of zones)
      if (zone.id !== 'jade-shore-obstacles')
        for (const cell of zone.cells) {
          const [x, z] = cellCentre(cell.x, cell.y)
          obstacles.push({ x, z, clear: 6, what: zone.id })
        }
    const gate = entranceWorld(entrance)
    obstacles.push({ x: gate.x, z: gate.y, clear: 20, what: 'entrance' })
    for (const p of jadeBoardwalkPoints(entrance))
      obstacles.push({ x: p.x, z: p.y, clear: 20, what: 'boardwalk' })
    for (const [x, z] of sampleStream(2))
      for (const o of obstacles)
        expect(
          Math.hypot(x - o.x, z - o.z),
          `${o.what} @ (${x.toFixed(0)},${z.toFixed(0)})`,
        ).toBeGreaterThan(o.clear)
    expect(JADE_GRID.cellSize).toBeGreaterThan(0)
  })

  it('reads as water at the centre line, wet bank around it, and dry far away; wider at the mouth', () => {
    const [sx, sz] = JADE_STREAM[3]!
    const mid = jadeStreamTone(sx, sz)
    expect(mid.water).toBeGreaterThan(0.99)
    expect(jadeStreamTone(sx + 12, sz).water).toBe(0)
    expect(jadeStreamTone(sx + 12, sz).bank).toBe(0)
    expect(jadeStreamHalfWidth(1)).toBeGreaterThan(jadeStreamHalfWidth(0))
    const { t } = jadeStreamNearest(...JADE_STREAM[JADE_STREAM.length - 1]!)
    expect(t).toBeCloseTo(1, 5)
  })
})
