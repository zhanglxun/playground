import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { BASTION, FORT_PLAN, fortToWorld } from '../cliffFortressFort'

const fortWorldCentre = fortToWorld(0, 0)
import { GROUND_Y } from '../cliffFortressLand'
import { CLIFF_FORTRESS_THEME as theme } from '../cliffFortressTheme'
import { createCliffFortressWorld } from '../createCliffFortressWorld'
import { PAD_DECAL } from './defenseRender'
import { FORT_PADS, FORT_PAD_SCALE } from './defensePads'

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
