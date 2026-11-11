import { TP } from './defenseTestPads'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { ENEMIES, type EnemyKind } from './defenseData'
import { seaMap } from './map/seaMap'
import { buildRoute } from './routes'
import type { DefenseSim } from './defenseSim'
import {
  CARGO_MAX,
  LANE_DASH,
  UNIT_CAP,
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
  // 只查船：登陆兵是小人，风筝 / 气球是空中单位（原点在机腹，另有 models/airRemote.test 守）。
  it.each((Object.keys(ENEMIES) as EnemyKind[]).filter((k) => ENEMIES[k].domain === 'surface'))(
    '%s：船首朝 +x、船底朝下、面数克制',
    (kind) => {
      const g = boatGeometry(kind)
      g.computeBoundingBox()
      const box = g.boundingBox!
      const L = ENEMIES[kind].length
      // 船首（含上翘的船头/斜桅）在 +x，船长与数据一致。
      expect(box.max.x).toBeGreaterThan(L * 0.45)
      expect(box.min.x).toBeGreaterThan(-L * 0.6)
      // 吃水线附近以下、接近水平的大面片只可能是船底，绕序要朝下（单面材质才不会看穿）。
      // 只看大面片：桨、橹这类细圆柱穿过吃水线时，侧面的法线朝上是对的（那是桨叶，不是船底）。
      const p = g.getAttribute('position')
      const wet: { i: number; n: THREE.Vector3; area: number }[] = []
      for (let i = 0; i < p.count / 3; i++) {
        const n = faceNormal(g, i)
        if (n.length() < 1e-6) continue
        const cy = (p.getY(i * 3) + p.getY(i * 3 + 1) + p.getY(i * 3 + 2)) / 3
        if (cy < 0.05 && Math.abs(n.clone().normalize().y) > 0.5)
          wet.push({ i, n, area: n.length() / 2 })
      }
      const maxArea = Math.max(...wet.map((f) => f.area), 0)
      const bottom = wet.filter((f) => f.area >= maxArea * 0.05)
      for (const f of bottom) expect(f.n.y, `tri ${f.i}`).toBeLessThan(0)
      expect(bottom.length).toBeGreaterThan(0)
      // 实例化绘制、最多 80 艘：单艘控制在 600 个三角形以内。
      expect(p.count / 3).toBeLessThan(600)
      g.dispose()
    },
  )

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

/** 把五类经济单位都塞到超过容量（用来验证批次钳位、预算与对象数）。 */
function fillLogistics(sim: DefenseSim): void {
  const L = sim.state.logistics
  L.packs = Array.from({ length: UNIT_CAP.packs + 6 }, (_, i) => ({
    id: i,
    slot: i,
    x: i * 3,
    z: 5,
    value: 20,
    age: 65,
  }))
  L.cars = Array.from({ length: UNIT_CAP.cars + 4 }, (_, i) => ({
    id: `car-${i}`,
    padId: TP['depot-1'],
    k: i,
    mode: 'toPack' as const,
    x: i * 4,
    z: 0,
    dx: 1,
    dz: 0,
    target: 0,
    path: [],
    pathI: 0,
    wait: 0,
  }))
  L.boats = Array.from({ length: UNIT_CAP.boats + 2 }, (_, i) => ({
    id: `boat-${i}`,
    padId: 'dock-1',
    k: i,
    mode: i % 2 ? ('collect' as const) : ('out' as const),
    x: -30 + i * 5,
    z: -40,
    dx: 0,
    dz: 1,
    route: null,
    s: 0,
    target: null,
    timer: 1,
    cargo: Array.from({ length: CARGO_MAX + 2 }, () => 30),
  }))
  L.crates = Array.from({ length: UNIT_CAP.crates + 8 }, (_, i) => ({
    id: i,
    x: -40 + i * 2,
    z: -60,
    value: 30,
    age: 70,
    claimedBy: '',
  }))
  for (const w of L.wrecks) {
    w.active = true
    w.done = false
  }
}

describe('经济单位几何（Codex C-c 模型）', () => {
  it('每种合并几何：非索引、仅 position/normal/color、三角形克制', async () => {
    const m = await import('./defenseUnitModels')
    const kinds = {
      pack: m.packGeometry(),
      car: m.carGeometry(),
      boat: m.patrolBoatGeometry(),
      crate: m.crateGeometry(),
      wreck: m.wreckMarkerGeometry(),
    }
    for (const [name, g] of Object.entries(kinds)) {
      expect(g.index, name).toBeNull()
      expect(Object.keys(g.attributes).sort(), name).toEqual(['color', 'normal', 'position'])
      const tris = g.getAttribute('position').count / 3
      console.info('UNIT_TRIS', name, tris)
      expect(tris, name).toBeLessThanOrEqual(600)
      g.dispose()
    }
    const car = m.carGeometry()
    car.computeBoundingBox()
    expect(car.boundingBox!.max.x - car.boundingBox!.min.x).toBeCloseTo(3, 0)
    const boat = m.patrolBoatGeometry()
    boat.computeBoundingBox()
    expect(boat.boundingBox!.max.x - boat.boundingBox!.min.x).toBeCloseTo(6, 0)
    car.dispose()
    boat.dispose()
  })

  it('塞满后实例数钳在容量内，换状态不新增场景对象，空批次不计绘制', async () => {
    const { createDefenseRenderer } = await import('./defenseRender')
    const { DefenseSim } = await import('./defenseSim')
    const { PADS } = await import('./defensePads')
    const { CLIFF_BUDGET } = await import('../renderBudget')
    const { summarizeSceneCost } = await import('../../../rendering/sceneCost')
    const renderer = createDefenseRenderer(),
      sim = new DefenseSim(PADS)
    renderer.update(sim, 0, 0.05, null, null)
    const empty = summarizeSceneCost(renderer.root)
    for (const name of ['补给包', '巡逻车', '巡逻艇', '战利品箱', '打捞点'])
      expect(renderer.root.getObjectByName(name)!.visible, name).toBe(false)
    fillLogistics(sim)
    renderer.update(sim, 0, 0.05, null, null)
    const full = summarizeSceneCost(renderer.root)
    expect(full.objects).toBe(empty.objects)
    expect(full.drawCalls - empty.drawCalls).toBe(5)
    expect(full.materials).toBe(empty.materials)
    expect(full.drawCalls).toBeLessThanOrEqual(CLIFF_BUDGET.defenseDrawCalls)
    expect(full.triangles).toBeLessThanOrEqual(CLIFF_BUDGET.defenseTriangles)
    const count = (name: string) =>
      (renderer.root.getObjectByName(name) as THREE.InstancedMesh).count
    expect(count('补给包')).toBe(UNIT_CAP.packs)
    expect(count('巡逻车')).toBe(UNIT_CAP.cars)
    expect(count('巡逻艇')).toBe(UNIT_CAP.boats)
    expect(count('战利品箱')).toBe(UNIT_CAP.crates + UNIT_CAP.boats * CARGO_MAX)
    expect(count('打捞点')).toBe(Math.min(sim.state.logistics.wrecks.length, UNIT_CAP.wrecks))
    // 换状态：车回站里、艇靠港、打捞点全部捞完、包与箱清空 → 批次收空，对象数不变。
    const L = sim.state.logistics
    L.cars.forEach((c) => (c.mode = 'home'))
    L.boats.forEach((b) => (b.mode = 'docked'))
    L.wrecks.forEach((w) => (w.done = true))
    L.packs.length = 0
    L.crates.length = 0
    renderer.update(sim, 0, 0.05, null, null)
    const after = summarizeSceneCost(renderer.root)
    expect(after.objects).toBe(empty.objects)
    expect(after.drawCalls).toBe(empty.drawCalls)
    expect(count('巡逻艇')).toBe(0)
    // 收入事件（有位置的出细点、passive 无位置不画）不抛错。
    renderer.pushEvents([
      { type: 'income', source: 'pack', amount: 20, x: 0, z: 0 },
      { type: 'income', source: 'salvage', amount: 80, x: 5, z: 5 },
      { type: 'income', source: 'passive', amount: 3 },
    ])
    renderer.update(sim, 0, 0.05, null, null)
    renderer.dispose()
    renderer.dispose()
    expect(renderer.root.children).toHaveLength(0)
  })
})

describe('动态实例池与渲染预算', () => {
  it('80 艘混编船、57 座满级工事（6 角楼 + 码头 + 50 个地面位，含工事与补给站）、母船、128 发双向弹丸、海位全铺海障加两片烟保持固定批次，模型等级接线正确', async () => {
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
    // 1.18.3 R3：火攻链也在（四条火力链都满级）。
    const attackChains = ['shot', 'artillery', 'heavy', 'flame'] as const
    // 固定位（6 角楼 + 码头）+ 50 个地面位（全图可建，位数不再受清单限制）：每位 4 个网格，这是预算的上限情形。
    const { cellsNear } = await import('./defenseTestPads')
    const all = [...PADS, ...cellsNear(0, 0, 50, PADS)]
    all.forEach((pad, i) => {
      const chain =
        pad.site === 'dock'
          ? 'harbor'
          : pad.site === 'ground' && i % 7 === 3
            ? 'works'
            : pad.site === 'ground' && i % 7 === 6
              ? 'supply'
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
    fillLogistics(sim)
    // 1.18.3 R6：航空队的飞机按渲染上限摆满（双翼机、直升机各 4 架，都在天上：旋翼批次也满）。
    for (let i = 0; i < 8; i++)
      sim.state.units.push({
        id: 5000 + i,
        role: 'plane',
        type: i < 4 ? 'biplane' : 'heli',
        owner: PADS[0]!.id,
        slot: i,
        hp: 50,
        maxHp: 100,
        x: i * 3,
        z: 0,
        yaw: 0,
        cooldown: 0,
        down: 0,
        fighting: true,
        alt: 10,
      })
    // 1.18.3 R3：海位全铺海障——四种轮着摆、半血（出血条），多出来的位放砸坏的（断桩 / 断索）；再加两片烟。
    const { OBSTACLE_CHAIN, OBSTACLES } = await import('./defenseData')
    sim.seaPads.forEach((pad, i) => {
      const kind = OBSTACLE_CHAIN[i % OBSTACLE_CHAIN.length]!
      const broken = i >= OBSTACLE_CHAIN.length
      const maxHp = OBSTACLES[kind].hp
      sim.state.obstacles.set(pad.id, { padId: pad.id, kind, hp: broken ? 0 : maxHp / 2, maxHp, broken })
    })
    expect(sim.state.obstacles.size).toBeGreaterThan(OBSTACLE_CHAIN.length)
    for (const pad of sim.seaPads.slice(0, 2))
      sim.state.smokes.push({ x: pad.x, z: pad.z, radius: 14, life: 20, revealed: false })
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
    // 海障：每种完好的一个批次、砸坏的按种类再一个批次（水雷炸了没有残骸，不画）。
    let obstacleDraws = 0,
      obstacleInstances = 0
    renderer.root.traverseVisible((o) => {
      if (o instanceof THREE.InstancedMesh && o.name.startsWith('海障/')) {
        obstacleDraws++
        obstacleInstances += o.count
      }
    })
    console.info('DEFENSE_OBSTACLE_BATCHES', obstacleDraws, obstacleInstances)
    expect(obstacleInstances).toBe(sim.seaPads.length)
    expect(obstacleDraws).toBeLessThanOrEqual(8)
    const ring = renderer.root.getObjectByName('射程圈')!
    const tower = sim.state.towers.get(PADS[0]!.id)!
    expect(ring.scale.x).toBe(sim.statsOf(tower).range)
    expect(TIERS[tower.kind].chain).toBe(CHAINS.shot.id)
    // 工事按级实例化：第一个位的炮头是它那一级批次里的第 0 个实例，高度 = 台面 + 炮头高 × 位缩放。
    const { tierAnchor } = await import('./tierModels')
    const { GROUND_Y } = await import('../cliffFortressLand')
    const heads = renderer.root.getObjectByName(`工事/炮头/${tower.kind}`) as THREE.InstancedMesh
    const m = new THREE.Matrix4()
    heads.getMatrixAt(0, m)
    const pad0 = PADS[0]!
    expect(new THREE.Vector3().setFromMatrixPosition(m).y).toBeCloseTo(
      GROUND_Y + (pad0.lift ?? 0) + tierAnchor(tower.kind).headY * (pad0.scale ?? 1),
    )
    // 57 座工事不再是 57 × 3 次绘制：底座 / 炮头各按级一个批次，贴花按状态分批，废墟一个批次。
    let towerDraws = 0,
      towerInstances = 0
    renderer.root.traverseVisible((o) => {
      if (o instanceof THREE.InstancedMesh && o.name.startsWith('工事/')) {
        towerDraws++
        towerInstances += o.count
      }
    })
    console.info('DEFENSE_TOWER_BATCHES', towerDraws, towerInstances)
    expect(towerDraws).toBeLessThanOrEqual(40)
    expect(towerInstances).toBeGreaterThanOrEqual(all.length * 2)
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
