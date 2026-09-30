import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { buildJadeFlotsam, jadeFlotsamPose, jadeFlotsamSites } from './jadePeakFlotsam'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { buildJadeMotuPalms } from './jadePeakFlora'
import { JADE_MOTU_SITES, jadeMotuPalmLayout } from './jadePeakMotu'
import { jadePeakHeight } from './jadePeakTerrain'
import { JADE_PEAK_THEME } from './jadePeakTheme'

const landCells = (site: (typeof JADE_MOTU_SITES)[number], threshold = 0.15) => {
  let cells = 0
  const reach = Math.max(site.rx, site.rz) * 1.3
  for (let dx = -reach; dx <= reach; dx += 1)
    for (let dz = -reach; dz <= reach; dz += 1)
      if (jadePeakHeight(site.x + dx, site.z + dz) > threshold) cells++
  return cells
}

describe('jade peak reef motu and their lying palms (0.6.1 C7, second pass)', () => {
  it('keeps the single natural sandbar: nothing was added to the reef', () => {
    expect(JADE_MOTU_SITES).toHaveLength(1)
    const [site] = JADE_MOTU_SITES
    expect(jadePeakHeight(site!.x, site!.z)).toBeGreaterThan(0.3)
    expect(landCells(site!)).toBeGreaterThan(100)
  })

  it('plants exactly two palms, on dry inland sand, deterministically', () => {
    const palms = jadeMotuPalmLayout(jadePeakHeight)
    expect(jadeMotuPalmLayout(jadePeakHeight)).toEqual(palms)
    // 用户：一个沙洲最多两棵。
    expect(palms).toHaveLength(2)
    for (const palm of palms) {
      expect(jadePeakHeight(palm.x, palm.z)).toBeGreaterThanOrEqual(0.4)
      for (const [ox, oz] of [
        [1.6, 0],
        [-1.6, 0],
        [0, 1.6],
        [0, -1.6],
      ] as const)
        expect(jadePeakHeight(palm.x + ox, palm.z + oz)).toBeGreaterThanOrEqual(0.15)
    }
    expect(Math.hypot(palms[0]!.x - palms[1]!.x, palms[0]!.z - palms[1]!.z)).toBeGreaterThanOrEqual(
      6,
    )
  })

  it('makes the two palms individuals: different shape, size, lean and roll', () => {
    const [a, b] = jadeMotuPalmLayout(jadePeakHeight)
    expect(new Set([a!.kind, b!.kind])).toEqual(new Set(['prone', 'sprawl']))
    expect(Math.abs(a!.scale - b!.scale)).toBeGreaterThan(0.1)
    expect(Math.abs(a!.roll - b!.roll)).toBeGreaterThan(0.08)
    // 倒伏方向差别明显（而不是两棵朝同一个方向倒）。
    const diff = Math.abs(Math.atan2(Math.sin(a!.lean - b!.lean), Math.cos(a!.lean - b!.lean)))
    expect(diff).toBeGreaterThan(0.8)
  })

  it('lies across the line of sight, never toward or away from the default camera', () => {
    // 朝镜头倒的树，弧线会被透视压没。默认镜头自 (+x, −z) 看向岛心。
    const towardCamera = Math.atan2(-170 - -87, 235 - -112)
    for (const palm of jadeMotuPalmLayout(jadePeakHeight))
      expect(Math.abs(Math.cos(palm.lean - towardCamera)), palm.kind).toBeLessThan(0.6)
  })

  it('builds both palms into ONE static batch, grown out sideways with the crowns lifted at the ends', () => {
    const ctx = new LowPolyModelContext(jadePeakHeight)
    const group = new THREE.Group()
    buildJadeMotuPalms(ctx, group)
    ctx.flush()
    const meshes: THREE.Mesh[] = []
    group.traverse((node) => {
      if (node instanceof THREE.Mesh) meshes.push(node)
    })
    // 两棵合成一个批次：不为它们多占绘制次数。
    expect(meshes).toHaveLength(1)
    const geometry = meshes[0]!.geometry
    geometry.computeBoundingBox()
    const box = geometry.boundingBox!
    const layout = jadeMotuPalmLayout(jadePeakHeight)
    const ground = Math.max(...layout.map((p) => jadePeakHeight(p.x, p.z)))
    // 树冠抬起来了（离地至少 3），但整体是"倒伏"：比一棵直立椰树（约 7～8 高）矮得多。
    expect(box.max.y - ground).toBeGreaterThan(3)
    expect(box.max.y - ground).toBeLessThan(7)
    // 横向铺开：两棵相距 ≥ 6 且各自横着伸出去，整体水平跨度远大于高度。
    const spread = Math.max(box.max.x - box.min.x, box.max.z - box.min.z)
    expect(spread).toBeGreaterThan(10)
    expect(spread).toBeGreaterThan((box.max.y - ground) * 1.5)
    // 没有任何一块扎到沙面以下很深的地方（根团贴沙，允许一点点）。
    expect(box.min.y).toBeGreaterThan(ground - 1)
    ctx.dispose()
  })
})

describe('jade peak floating coconuts and palm fronds (0.6.1 B5)', () => {
  it('drifts around each islet, and stays in clear water for the whole drift', () => {
    const sites = jadeFlotsamSites(jadePeakHeight)
    expect(sites).toHaveLength(2)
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
    expect(flotsam!.count).toBe(2)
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
