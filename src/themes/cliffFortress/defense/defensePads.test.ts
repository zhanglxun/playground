import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { BASTION, FORT_PLAN, fortToWorld } from '../cliffFortressFort'

const fortWorldCentre = fortToWorld(0, 0)
import { GROUND_Y } from '../cliffFortressLand'
import { CLIFF_FORTRESS_THEME as theme } from '../cliffFortressTheme'
import { createCliffFortressWorld } from '../createCliffFortressWorld'
import { PAD_DECAL } from './defenseRender'
import { DOCK_PADS, FORT_PADS, FORT_PAD_SCALE, GROUND_SPACING, buildableCells } from './defensePads'
import { HARBOR, PIER_TOP_Y, harborLocal, pierChunks } from '../cliffFortressBay'
import { ISLANDS, islandColumns } from '../cliffFortressLand'
import { rockChunkGeometry } from '../cliffFortressColumns'
import { collectReefs } from '../cliffFortressReefs'
import { seaMap } from './map/seaMap'
import { TIER_MODELS } from './models/index'

/**
 * 角楼炮位必须正好坐在角楼顶面正中心。
 *
 * 2026-11-08 回归：炮位按 `cliffFortressLayout.json` 里的要塞初始原点 (53, 27) 算，而世界里
 * 要塞地标组摆在场景编辑器写出的 `CLIFF_FORTRESS_LANDMARKS` (53.58, 24.95)，六个炮位整体
 * 偏了 2.1 个单位。这里直接建出整个世界，取要塞网格（含地标组的摆位变换）里六个角楼顶的
 * 实际几何，与 `FORT_PADS` 的世界坐标逐一核对。
 */
describe('要塞角楼炮位', () => {
  it('六个炮位都落在角楼顶面正中心（水平与高度偏差 < 0.15）', () => {
    const world = createCliffFortressWorld(theme.world)
    world.root.updateMatrixWorld(true)
    let fort: THREE.Mesh | undefined
    world.root.traverse((o) => {
      if (o.name === '礁岛要塞') fort = o as THREE.Mesh
    })
    expect(fort).toBeDefined()
    const position = fort!.geometry.getAttribute('position')
    const v = new THREE.Vector3()
    // 只看高过墙垛的部分：角楼的托石带、顶盖与垛口（墙垛顶 ≈ wall + 0.82，角楼托石带起于
    // wall + rise - 0.42），外加院子中央的旗杆。
    const threshold = GROUND_Y + FORT_PLAN.wall + 1.0
    const high: THREE.Vector3[] = []
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(fort!.matrixWorld)
      if (v.y > threshold) high.push(v.clone())
    }
    // 单链聚类：水平距离 < 2.5 的点连成一簇。一座角楼内相邻顶点都在 2.3 以内（顶盖中心到
    // 盘沿 2.22），相邻两座角楼的盘沿最近也隔 7.6 - 2 × 2.22 ≈ 3.2。
    const parent = high.map((_, i) => i)
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)))
    for (let i = 0; i < high.length; i++)
      for (let j = i + 1; j < high.length; j++)
        if (Math.hypot(high[i]!.x - high[j]!.x, high[i]!.z - high[j]!.z) < 2.5)
          parent[find(i)] = find(j)
    const groups = new Map<number, THREE.Vector3[]>()
    high.forEach((p, i) => {
      const root = find(i)
      if (!groups.has(root)) groups.set(root, [])
      groups.get(root)!.push(p)
    })
    const clusters = [...groups.values()]
    // 角楼顶宽约 2 × cap；旗杆与旗那一簇窄得多。
    const towers = clusters
      .map((c) => new THREE.Box3().setFromPoints(c))
      .filter((b) => b.max.x - b.min.x > 3 && b.max.z - b.min.z > 3)
      // 院子正中的总部塔楼（红顶比城墙高）不是角楼。
      .filter((b) => {
        const c = b.getCenter(new THREE.Vector3())
        return Math.hypot(c.x - fortWorldCentre[0], c.z - fortWorldCentre[1]) > 3
      })
    expect(towers).toHaveLength(6)
    const matched = new Set<string>()
    for (const bounds of towers) {
      const centre = bounds.getCenter(new THREE.Vector3())
      // 顶面高 = 中心附近（垛口圈以内）最高的顶点：顶盖圆盘的中心顶点。
      let top = -Infinity
      for (const p of high)
        if (Math.hypot(p.x - centre.x, p.z - centre.z) < 1.2) top = Math.max(top, p.y)
      const pad = FORT_PADS.reduce((best, pad) =>
        Math.hypot(pad.x - centre.x, pad.z - centre.z) <
        Math.hypot(best.x - centre.x, best.z - centre.z)
          ? pad
          : best,
      )
      matched.add(pad.id)
      expect(Math.abs(pad.x - centre.x), `${pad.id} x`).toBeLessThan(0.15)
      expect(Math.abs(pad.z - centre.z), `${pad.id} z`).toBeLessThan(0.15)
      expect(Math.abs(GROUND_Y + (pad.lift ?? 0) - top), `${pad.id} y`).toBeLessThan(0.15)
    }
    expect(matched.size).toBe(6)
    world.dispose()
  })

  it('缩放后的炮座与贴花完整落在角楼垛口圈以内', () => {
    // 垛口内缘半径：垛口中心在 cap - 0.3，径向厚 0.34。
    const merlonInner = BASTION.cap - 0.3 - 0.17
    // 炮台底座最宽处半径 2.2（见 `towerBaseGeometry`），贴花外接半径 `PAD_DECAL.radius`。
    expect(2.2 * FORT_PAD_SCALE).toBeLessThan(merlonInner)
    expect(PAD_DECAL.radius * FORT_PAD_SCALE).toBeLessThan(merlonInner)
    for (const pad of FORT_PADS) expect(pad.scale).toBe(FORT_PAD_SCALE)
  })
})

/**
 * 码头位（2026-11-10 挪到湾头东角的石砌码头台）：台面、朝向、码头模型、崖脚石块与礁石、
 * 可建格、水路之间的接缝。台子与码头模型分属两个模块（`cliffFortressBay.ts` / `models/harborDock.ts`），
 * 这里逐条交叉核对，任何一边改了尺寸都会在这里报出来。
 */
describe('码头位与湾头码头台', () => {
  const dock = DOCK_PADS[0]!
  const models = (['pier', 'shipyard', 'portoffice'] as const).map((id) => TIER_MODELS[id]())

  it('码头位坐在码头台正中，台面高（GROUND_Y + lift）正好等于台顶', () => {
    expect(DOCK_PADS).toHaveLength(1)
    expect(dock.x).toBe(HARBOR.x)
    expect(dock.z).toBe(HARBOR.z)
    expect(GROUND_Y + (dock.lift ?? 0)).toBeCloseTo(PIER_TOP_Y, 6)
    // 贴花（半径 PAD_DECAL.radius）落在台面里，最多在正面探出 0.25。
    expect(HARBOR.back).toBeGreaterThan(PAD_DECAL.radius)
    expect(HARBOR.half).toBeGreaterThan(PAD_DECAL.radius)
    expect(HARBOR.front).toBeGreaterThan(PAD_DECAL.radius - 0.25)
  })

  it('码头模型的台边、水面与码头台对得上：陆上部分全在台面上，栈桥从台边接出去', () => {
    for (const m of models) {
      const d = m.base.userData.dock
      expect(d.quayEdge).toBeCloseTo(HARBOR.front, 6)
      // 海面 y = 0：模型局部的水面 = 0 - 台顶。
      expect(d.waterline).toBeCloseTo(-PIER_TOP_Y, 6)
      const p = m.base.getAttribute('position')
      for (let i = 0; i < d.landVertexCount; i++) {
        expect(p.getX(i)).toBeLessThanOrEqual(HARBOR.front + 1e-5)
        expect(Math.abs(p.getZ(i))).toBeLessThanOrEqual(HARBOR.half + 1e-5)
        expect(p.getX(i)).toBeGreaterThanOrEqual(-HARBOR.back)
      }
      expect(m.footprint).toBeLessThan(Math.min(HARBOR.back, HARBOR.half))
    }
  })

  it('渲染器把栈桥转向海图上的下水点；码头台的朝向与它一致，下水点在栈桥尽头外', () => {
    const map = seaMap()
    const water = map.nearestWater(dock.x, dock.z, 14)!
    // 与 `defenseRender.ts` 的 `dockYaw` 同一个公式：局部 +x 指向下水点。
    const yaw = Math.atan2(-(water[1] - dock.z), water[0] - dock.x)
    const harborYaw = Math.atan2(-HARBOR.heading[1], HARBOR.heading[0])
    expect(Math.abs(yaw - harborYaw)).toBeLessThan(0.03)
    const reach = Math.hypot(water[0] - dock.x, water[1] - dock.z)
    for (const m of models) expect(m.base.userData.dock.launch[0]).toBeLessThan(reach)
    // 艇从下水点出发，水路通母船环线；路上不穿过码头台。
    const ring = map.ringPoint(0)
    const path = map.waterPath(water, [ring.x, ring.z])!
    expect(path).not.toBeNull()
    for (let i = 1; i < path.length; i++)
      for (let t = 0; t <= 1; t += 0.1) {
        const x = path[i - 1]![0] + (path[i]![0] - path[i - 1]![0]) * t,
          z = path[i - 1]![1] + (path[i]![1] - path[i - 1]![1]) * t
        const [u, v] = harborLocal(x, z)
        const insideQuay = u > -HARBOR.back && u < HARBOR.front && Math.abs(v) < HARBOR.half
        expect(insideQuay, `${x.toFixed(1)},${z.toFixed(1)}`).toBe(false)
      }
  })

  it('不穿模：崖脚石块、礁石、护脚乱石不冒进码头位的占地圈与栈桥', () => {
    const chunks = [
      ...islandColumns(ISLANDS[0]!).flatMap((c) => c.chunks),
      ...collectReefs().rocks,
      ...collectReefs().stacks,
      ...pierChunks(),
    ].filter((c) => Math.hypot(c.position[0] - dock.x, c.position[2] - dock.z) < 16)
    const templates = new Map<number, THREE.BufferGeometry>()
    const m4 = new THREE.Matrix4()
    const v = new THREE.Vector3()
    // 栈桥范围：台边往外到最长那级的尽头（含吊臂），最宽的 T 形头部半宽 1.9。
    let jettyEnd = 0
    for (const m of models) {
      m.base.computeBoundingBox()
      jettyEnd = Math.max(jettyEnd, m.base.boundingBox!.max.x)
    }
    const keepOut = Math.max(PAD_DECAL.radius, ...models.map((m) => m.footprint)) + 0.15
    for (const c of chunks) {
      let g = templates.get(c.variant)
      if (!g) templates.set(c.variant, (g = rockChunkGeometry(c.variant)))
      m4.compose(
        new THREE.Vector3(...c.position),
        new THREE.Quaternion(...c.quaternion),
        new THREE.Vector3(...c.size),
      )
      const p = g.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(m4)
        const [u, w] = harborLocal(v.x, v.z)
        // 台面以上：离码头位中心至少 keepOut（贴花、底座、房子都在这个圈里）。
        if (v.y > PIER_TOP_Y)
          expect(Math.hypot(v.x - dock.x, v.z - dock.z), 'rock above quay').toBeGreaterThan(keepOut)
        // 水面以上：栈桥那一条（台边 → 尽头，|v| ≤ 1.9）里没有石头。
        if (v.y > 0 && u > HARBOR.front - 0.3 && u < jettyEnd + 0.3)
          expect(Math.abs(w), 'rock on jetty').toBeGreaterThan(1.9)
      }
    }
    templates.forEach((g) => g.dispose())
  })

  it('码头位不压任何地面可建格（地面位与固定位之间至少隔一个工事间距）', () => {
    for (const cell of buildableCells())
      expect(Math.hypot(cell.x - dock.x, cell.z - dock.z), cell.id).toBeGreaterThan(
        GROUND_SPACING + 2.6,
      )
  })
})
