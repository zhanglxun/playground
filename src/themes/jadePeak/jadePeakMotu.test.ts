import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { JADE_TURTLE_PATHS } from './jadePeakEcology'
import { JADE_BUOYS } from './jadePeakFloatingLife'
import { buildJadeFlotsam, jadeFlotsamPose, jadeFlotsamSites } from './jadePeakFlotsam'
import { JADE_PEAK_LANDMARKS } from './jadePeakLandmarks'
import { JADE_MOTU_SITES, MOTU_TOP, jadeMotuPalmLayout, jadeMotuRaise } from './jadePeakMotu'
import { jadePeakHeight } from './jadePeakTerrain'
import { JADE_PEAK_THEME } from './jadePeakTheme'

/** 与 jadePeakFloatingLife 的 LOOP 同一组数（该常量未导出）。 */
const BOAT_LOOP = { x: 140, z: -170, rx: 34, rz: 58 }

const landCells = (site: (typeof JADE_MOTU_SITES)[number], threshold = 0.15) => {
  let cells = 0
  const reach = Math.max(site.rx, site.rz) * 1.3
  for (let dx = -reach; dx <= reach; dx += 1)
    for (let dz = -reach; dz <= reach; dz += 1)
      if (jadePeakHeight(site.x + dx, site.z + dz) > threshold) cells++
  return cells
}

describe('jade peak reef motu and their palms (0.6.1 B4)', () => {
  it('has the natural sandbar plus two raised ones, each a real islet above the water', () => {
    expect(JADE_MOTU_SITES.filter((s) => s.natural)).toHaveLength(1)
    expect(JADE_MOTU_SITES.filter((s) => !s.natural)).toHaveLength(2)
    for (const site of JADE_MOTU_SITES) {
      expect(jadePeakHeight(site.x, site.z), site.id).toBeGreaterThan(0.3)
      // 面积：≥ 100 个 1×1 格露出水面（自然的那个实测约 200）。
      expect(landCells(site), site.id).toBeGreaterThan(100)
    }
    for (const site of JADE_MOTU_SITES.filter((s) => !s.natural))
      expect(jadePeakHeight(site.x, site.z)).toBeCloseTo(MOTU_TOP, 1)
  })

  it('only ever raises the seabed, and leaves everything outside the islet untouched', () => {
    for (let x = -160; x <= 160; x += 4)
      for (let z = -160; z <= 160; z += 4) {
        const base = -1.5
        expect(jadeMotuRaise(x, z, base)).toBeGreaterThanOrEqual(base)
      }
    expect(jadeMotuRaise(0, 0, -1.5)).toBe(-1.5)
    // 不会把本来就高的地方压下来。
    expect(jadeMotuRaise(59, -115, 3)).toBe(3)
  })

  it('keeps clear of the waterhouses, buoys, turtles and the boat loop', () => {
    const houses = JADE_PEAK_LANDMARKS.filter(
      (l) => l.id.startsWith('jade-waterhouse') || l.id === 'jade-canoe',
    )
    for (const site of JADE_MOTU_SITES.filter((s) => !s.natural)) {
      const reach = Math.max(site.rx, site.rz)
      for (const house of houses)
        expect(
          Math.hypot(site.x - house.position[0], site.z - house.position[2]) - reach,
        ).toBeGreaterThan(20)
      for (const [x, z] of JADE_BUOYS)
        expect(Math.hypot(site.x - x, site.z - z) - reach, site.id).toBeGreaterThan(5)
      for (const turtle of JADE_TURTLE_PATHS)
        expect(
          Math.hypot(site.x - turtle.x, site.z - turtle.z) - reach - turtle.rx,
          site.id,
        ).toBeGreaterThan(5)
      let nearest = Infinity
      for (let i = 0; i < 360; i++) {
        const a = (i / 360) * Math.PI * 2
        nearest = Math.min(
          nearest,
          Math.hypot(
            site.x - (BOAT_LOOP.x + Math.cos(a) * BOAT_LOOP.rx),
            site.z - (BOAT_LOOP.z + Math.sin(a) * BOAT_LOOP.rz),
          ),
        )
      }
      expect(nearest - reach, site.id).toBeGreaterThan(10)
    }
  })

  it('plants palms only on dry inland sand, deterministically, one leaning tree per islet', () => {
    const palms = jadeMotuPalmLayout(jadePeakHeight)
    expect(jadeMotuPalmLayout(jadePeakHeight)).toEqual(palms)
    for (const site of JADE_MOTU_SITES) {
      const own = palms.filter((p) => p.siteId === site.id)
      expect(own.length, site.id).toBeGreaterThanOrEqual(4)
      expect(own.length, site.id).toBeLessThanOrEqual(9)
      expect(
        own.filter((p) => p.leaning),
        site.id,
      ).toHaveLength(1)
      for (const palm of own) {
        expect(jadePeakHeight(palm.x, palm.z), site.id).toBeGreaterThanOrEqual(0.4)
        for (const [ox, oz] of [
          [1.6, 0],
          [-1.6, 0],
          [0, 1.6],
          [0, -1.6],
        ] as const)
          expect(jadePeakHeight(palm.x + ox, palm.z + oz)).toBeGreaterThanOrEqual(0.15)
        expect(palm.scale).toBeGreaterThanOrEqual(0.62)
        expect(palm.scale).toBeLessThanOrEqual(0.9)
      }
      for (let i = 0; i < own.length; i++)
        for (let j = i + 1; j < own.length; j++)
          expect(Math.hypot(own[i]!.x - own[j]!.x, own[i]!.z - own[j]!.z)).toBeGreaterThanOrEqual(
            3.4,
          )
    }
    expect(palms.length).toBeGreaterThanOrEqual(12)
  })
})

describe('jade peak floating coconuts and palm fronds (0.6.1 B5)', () => {
  it('drifts around each islet, and stays in clear water for the whole drift', () => {
    const sites = jadeFlotsamSites(jadePeakHeight)
    expect(sites).toHaveLength(JADE_MOTU_SITES.length * 2)
    for (const site of sites) {
      for (let time = 0; time < 1200; time += 7) {
        const pose = jadeFlotsamPose(site, time)
        expect(
          Number.isFinite(pose.x + pose.z + pose.yaw + pose.bob + pose.pitch + pose.roll),
        ).toBe(true)
        // 漂到哪都不能搁在沙洲上：整段漂移深度都在水面之下。
        expect(jadePeakHeight(pose.x, pose.z), `t=${time}`).toBeLessThan(-0.3)
      }
    }
  })

  it('is one instanced batch that reuses the palms’ material and keeps every transform finite', () => {
    const world = JADE_PEAK_THEME.createWorld(JADE_PEAK_THEME.world)
    let flotsam: THREE.InstancedMesh | undefined
    const palmMaterials = new Set<THREE.Material>()
    world.root.traverse((node) => {
      if (node.name === '潟湖 · 漂浮椰子与棕榈叶') flotsam = node as THREE.InstancedMesh
      if (node instanceof THREE.InstancedMesh && node.name.includes('椰树'))
        palmMaterials.add(node.material as THREE.Material)
    })
    expect(flotsam).toBeInstanceOf(THREE.InstancedMesh)
    expect(flotsam!.count).toBe(6)
    for (const time of [0, 33, 5000]) {
      world.update(time)
      expect(Array.from(flotsam!.instanceMatrix.array).every(Number.isFinite)).toBe(true)
    }
    // 材质预算按主题算：漂浮物不许自带新材质。
    if (palmMaterials.size > 0)
      expect(palmMaterials.has(flotsam!.material as THREE.Material)).toBe(true)
    world.dispose()
  })

  it('exports a builder that can be called on its own context', () => {
    expect(typeof buildJadeFlotsam).toBe('function')
  })
})
