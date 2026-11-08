import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { ENEMIES, LANES, type EnemyKind } from './defenseData'
import {
  LANE_DASH,
  boatGeometry,
  laneDashes,
  towerBaseGeometry,
  towerHeadGeometry,
} from './defenseRender'

/** 第 i 个三角形的几何法向（按绕序）。 */
function faceNormal(g: THREE.BufferGeometry, i: number): THREE.Vector3 {
  const p = g.getAttribute('position')
  const a = new THREE.Vector3().fromBufferAttribute(p, i * 3)
  const b = new THREE.Vector3().fromBufferAttribute(p, i * 3 + 1)
  const c = new THREE.Vector3().fromBufferAttribute(p, i * 3 + 2)
  return b.sub(a).cross(c.sub(a))
}

describe('海防渲染模型', () => {
  it.each(Object.keys(ENEMIES) as EnemyKind[])('%s：船首朝 +x、船底朝下、面数克制', (kind) => {
    const g = boatGeometry(kind)
    g.computeBoundingBox()
    const box = g.boundingBox!
    const L = ENEMIES[kind].length
    // 船首（含上翘的船头/斜桅）在 +x，船长与数据一致。
    expect(box.max.x).toBeGreaterThan(L * 0.45)
    expect(box.min.x).toBeGreaterThan(-L * 0.6)
    // 吃水线附近以下、接近水平的面只可能是船底，绕序要朝下（单面材质才不会看穿）。
    const p = g.getAttribute('position')
    let bottom = 0
    for (let i = 0; i < p.count / 3; i++) {
      const n = faceNormal(g, i)
      if (n.length() < 1e-6) continue
      const cy = (p.getY(i * 3) + p.getY(i * 3 + 1) + p.getY(i * 3 + 2)) / 3
      if (cy < 0.05 && Math.abs(n.clone().normalize().y) > 0.5) {
        bottom++
        expect(n.y, `tri ${i}`).toBeLessThan(0)
      }
    }
    expect(bottom).toBeGreaterThan(0)
    // 实例化绘制、最多 80 艘：单艘控制在 600 个三角形以内。
    expect(p.count / 3).toBeLessThan(600)
    g.dispose()
  })

  it('炮管沿 +x，炮头坐在底座顶面上', () => {
    const head = towerHeadGeometry()
    head.computeBoundingBox()
    expect(head.boundingBox!.max.x).toBeGreaterThan(2.4)
    expect(head.boundingBox!.min.y).toBeGreaterThanOrEqual(0)
    const base = towerBaseGeometry()
    base.computeBoundingBox()
    // 底座压顶面 1.7（炮头 y = 1.7），护墙垛略高。
    expect(base.boundingBox!.max.y).toBeGreaterThan(1.7)
    expect(base.boundingBox!.max.y).toBeLessThan(2.3)
    head.dispose()
    base.dispose()
  })

  it('航线虚线：间距均匀、细而淡', () => {
    const dashes = laneDashes()
    expect(dashes.length).toBeGreaterThan(LANES.length * 40)
    expect(LANE_DASH.width).toBeLessThan(0.2)
    expect(LANE_DASH.opacity).toBeGreaterThanOrEqual(0.25)
    expect(LANE_DASH.opacity).toBeLessThanOrEqual(0.35)
    // 同一条线上相邻两划的直线距离不超过弧长间距（折点处略短）。
    for (let i = 1; i < dashes.length; i++) {
      const d = Math.hypot(dashes[i]!.x - dashes[i - 1]!.x, dashes[i]!.z - dashes[i - 1]!.z)
      if (d < LANE_DASH.spacing * 3) expect(d).toBeLessThanOrEqual(LANE_DASH.spacing + 1e-6)
    }
  })
})
