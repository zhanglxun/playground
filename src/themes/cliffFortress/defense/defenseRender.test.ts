import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { ENEMIES, type EnemyKind } from './defenseData'
import { seaMap } from './map/seaMap'
import { buildRoute } from './routes'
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
    expect(dashes.length).toBeGreaterThan(seaMap().corridors.length * 20)
    expect(LANE_DASH.width).toBeLessThan(0.2)
    expect(LANE_DASH.opacity).toBeGreaterThanOrEqual(0.25)
    expect(LANE_DASH.opacity).toBeLessThanOrEqual(0.35)
    // 同一条线上相邻两划的直线距离不超过弧长间距（折点处略短）。
    for (let i = 1; i < dashes.length; i++) {
      const d = Math.hypot(dashes[i]!.x - dashes[i - 1]!.x, dashes[i]!.z - dashes[i - 1]!.z)
      if (d < LANE_DASH.spacing * 3 && dashes[i]!.corridor === dashes[i - 1]!.corridor)
        expect(d).toBeLessThanOrEqual(LANE_DASH.spacing + 1e-6)
    }
  })
})

describe('动态实例池与渲染预算', () => {
  it('80 艘混编船、25 座满级工事（含补给站与码头）、母船、128 发双向弹丸保持固定批次，模型等级接线正确', async () => {
    const { createDefenseRenderer } = await import('./defenseRender')
    const { DefenseSim } = await import('./defenseSim')
    const { PADS } = await import('./defensePads')
    const { LIMITS, CHAINS, TIERS, canBuildOn } = await import('./defenseData')
    const { CLIFF_BUDGET } = await import('../renderBudget')
    const { summarizeSceneCost } = await import('../../../rendering/sceneCost')
    const renderer = createDefenseRenderer(),
      sim = new DefenseSim(PADS)
    sim.state.commander.act = 3
    sim.state.coins = 100000
    const route = buildRoute('test', seaMap().corridors[0]!.points)
    const attackChains = ['shot', 'artillery', 'heavy'] as const
    PADS.forEach((pad, i) => {
      const chain =
        pad.site === 'block'
          ? 'works'
          : pad.site === 'depot'
            ? 'supply'
            : pad.site === 'dock'
              ? 'harbor'
              : attackChains[i % attackChains.length]!
      expect(canBuildOn(chain, pad.site)).toBe(true)
      sim.build(pad.id, chain)
      for (let k = 0; k < 3; k++) sim.upgrade(pad.id)
      sim.state.towers.get(pad.id)!.hp *= 0.5
    })
    const kinds = Object.keys(ENEMIES) as EnemyKind[]
    for (let i = 0; i < LIMITS.enemies; i++)
      sim.state.enemies.push({
        id: i,
        kind: kinds[i % kinds.length]!,
        route,
        s: 35,
        hp: 50,
        maxHp: 100,
        speed: 3,
        lat: 0,
        phase: 0,
        landed: false,
        landTimer: 0,
        flash: 0,
        alive: true,
        sink: 0,
        gunCooldown: 0,
        role: 'assault',
        prong: 0,
        wait: 0,
      })
    for (let i = 0; i < LIMITS.projectiles; i++)
      sim.state.shells.push({
        id: 1000 + i,
        sx: 0,
        sy: 2,
        sz: 0,
        ex: 10,
        ez: 10,
        ey: -11,
        t: 0,
        duration: 1,
        weapon: ['arrow', 'bolt', 'shell', 'bullet'][i % 4] as
          'arrow' | 'bolt' | 'shell' | 'bullet',
        damage: 1,
        splash: 0,
      })
    renderer.update(sim, 0, 0, PADS[0]!.id, null)
    const cost = summarizeSceneCost(renderer.root)
    console.info('DEFENSE_WORST_COST', JSON.stringify(cost))
    expect(cost.drawCalls).toBeLessThanOrEqual(CLIFF_BUDGET.defenseDrawCalls)
    expect(cost.triangles).toBeLessThanOrEqual(CLIFF_BUDGET.defenseTriangles)
    expect(cost.materials).toBeLessThanOrEqual(CLIFF_BUDGET.defenseMaterials)
    let boats = 0,
      shots = 0
    renderer.root.traverse((o) => {
      if (o instanceof THREE.InstancedMesh && o.name.startsWith('海盗/')) boats += o.count
      if (o instanceof THREE.InstancedMesh && o.name.startsWith('弹道/')) shots += o.count
    })
    expect(boats).toBe(LIMITS.enemies)
    expect(shots).toBe(LIMITS.projectiles)
    const ring = renderer.root.getObjectByName('射程圈')!
    const tower = sim.state.towers.get(PADS[0]!.id)!
    expect(ring.scale.x).toBe(sim.statsOf(tower).range)
    expect(TIERS[tower.kind].chain).toBe(CHAINS.shot.id)
    const model = renderer.root.getObjectByName(`炮位 ${PADS[0]!.id}`)!
    const { tierAnchor } = await import('./tierModels')
    expect((model.children[2] as THREE.Mesh).position.y).toBe(tierAnchor(tower.kind).headY)
    // More enemies fill existing batches rather than adding scene objects or materials.
    const objects = cost.objects
    sim.state.enemies.length = 1
    renderer.update(sim, 0, 0, null, null)
    expect(summarizeSceneCost(renderer.root).objects).toBe(objects)
    renderer.dispose()
    renderer.dispose()
    expect(renderer.root.children).toHaveLength(0)
  })
})
