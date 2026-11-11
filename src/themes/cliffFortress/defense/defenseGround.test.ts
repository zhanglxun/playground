import { describe, expect, it } from 'vitest'

import { CHAINS, LIMITS, canBuildOn } from './defenseData'
import {
  GROUND_SPACING,
  PADS,
  buildableCells,
  groundPadAt,
  groundPadById,
  isGroundPadId,
} from './defensePads'
import { marchRoadDistance, ROAD_CLEARANCE } from './defenseMarch'
import { DefenseSim } from './defenseSim'
import { cellsNear } from './defenseTestPads'
import {
  CLIFF_GRID,
  RIM_BAND,
  inFort,
  isGrove,
  shoreDistance,
  terrainAt,
} from '../cliffFortressTerrain'

describe('全图自由建造：地面位', () => {
  it('按格取位：id 与坐标互相还原；不能建的格子（水、林地、要塞、崖沿带）取不到', () => {
    const cell = buildableCells()[10]!
    expect(isGroundPadId(cell.id)).toBe(true)
    expect(groundPadById(cell.id)).toEqual(cell)
    // 格内任一点都吸附到格心。
    expect(groundPadAt(cell.x + 0.7, cell.z - 0.6)).toEqual(cell)
    expect(groundPadAt(-200, -200)).toBeNull()
    expect(groundPadById('g999_999')).toBeNull()
    expect(groundPadById('bay-1')).toBeNull()
    expect(groundPadAt(53.6, 24.9)).toBeNull() // 总部在要塞里
  })

  it('可建格都在平顶内：离崖沿 ≥ RIM_BAND、不在林地、不在要塞、不压在行军路上', () => {
    const cells = buildableCells()
    expect(cells.length).toBeGreaterThanOrEqual(300)
    for (const c of cells) {
      expect(terrainAt(c.x, c.z), c.id).toBe('buildable')
      expect(shoreDistance(c.x, c.z), c.id).toBeGreaterThanOrEqual(RIM_BAND)
      expect(isGrove(c.x, c.z), c.id).toBe(false)
      expect(inFort(c.x, c.z, 2.5), c.id).toBe(false)
      expect(marchRoadDistance(c.x, c.z), c.id).toBeGreaterThan(ROAD_CLEARANCE)
    }
    // 崖沿一带是建造带：有一大批格子紧贴崖沿（离崖沿 < 4），而不是被树和保留带占满。
    expect(cells.filter((c) => shoreDistance(c.x, c.z) < 4).length).toBeGreaterThan(60)
  })

  it('建造：除码头外什么链都能建在地面位；角楼顶只能建炮；码头位只能建码头链；海障链只建在海位上', () => {
    for (const chain of Object.values(CHAINS)) {
      // 1.18.3 R3：海障链建在水面上的海位，不占地面位也不占码头位。
      const seaOnly = chain.id === 'obstacle'
      expect(canBuildOn(chain.id, 'ground'), `${chain.id} 地面位`).toBe(
        chain.id !== 'harbor' && !seaOnly,
      )
      expect(canBuildOn(chain.id, 'dock'), `${chain.id} 码头位`).toBe(chain.id === 'harbor')
    }
    expect(canBuildOn('obstacle', 'sea')).toBe(true)
    expect(canBuildOn('shot', 'tower')).toBe(true)
    expect(canBuildOn('works', 'tower')).toBe(false)
    expect(canBuildOn('supply', 'tower')).toBe(false)
  })

  it('地面位之间要隔开 GROUND_SPACING；拆掉再建同一格可以；固定位不受地面间距限制', () => {
    const sim = new DefenseSim(PADS)
    sim.state.coins = 5000
    const [a, b] = cellsNear(-12, 22, 2)
    expect(sim.build(a!.id, 'shot')).toEqual({ ok: true })
    // 紧挨着 a 的格子（隔一格以内）不让建。
    const next = buildableCells().find(
      (c) => c.id !== a!.id && Math.hypot(c.x - a!.x, c.z - a!.z) < GROUND_SPACING - 1e-6,
    )!
    expect(sim.placementProblem(next.id)).toBe('离旁边的工事太近')
    expect(sim.build(next.id, 'shot')).toMatchObject({ ok: false, reason: '离旁边的工事太近' })
    expect(sim.build(b!.id, 'works')).toEqual({ ok: true })
    expect(sim.sell(a!.id).ok).toBe(true)
    expect(sim.build(next.id, 'shot')).toEqual({ ok: true })
    expect(sim.build('fort-1', 'shot')).toEqual({ ok: true })
  })

  it('不是可建格的 id 建不了；工事数量有上限', () => {
    const sim = new DefenseSim(PADS)
    sim.state.coins = 1e6
    expect(sim.build('g0_0', 'shot')).toMatchObject({ ok: false })
    const spaced = cellsNear(0, 0, LIMITS.towers + 5, PADS)
    let built = 0
    for (const c of spaced) if (sim.build(c.id, 'shot').ok) built++
    expect(built).toBeLessThanOrEqual(LIMITS.towers)
    expect(sim.state.towers.size).toBeLessThanOrEqual(LIMITS.towers)
  })

  it('存档往返：地面工事按格 id 存、读回来位置与等级一致；存档里的坏 id 被拒绝', () => {
    const a = new DefenseSim(PADS)
    a.state.coins = 5000
    const [c1, c2] = cellsNear(-12, 22, 2)
    a.build(c1!.id, 'artillery')
    a.build(c2!.id, 'works')
    const save = a.save()
    const b = new DefenseSim(PADS)
    expect(b.restore(save)).toBe(true)
    expect([...b.state.towers.keys()].sort()).toEqual([c1!.id, c2!.id].sort())
    expect(b.getPad(c1!.id)).toMatchObject({ x: c1!.x, z: c1!.z, site: 'ground' })
    const bad = { ...save, towers: [{ ...save!.towers[0]!, padId: 'g0_0' }] }
    expect(new DefenseSim(PADS).restore(bad)).toBe(false)
    // 重开一局：地面位登记清空。
    b.restart()
    expect(b.state.towers.size).toBe(0)
  })

  it('格网与主题格网同一套格心（CLIFF_GRID），可建格数量等于主题里 buildable 格数', () => {
    let n = 0
    for (let iz = 0; iz < CLIFF_GRID.height; iz++)
      for (let ix = 0; ix < CLIFF_GRID.width; ix++) {
        const x = CLIFF_GRID.originWorldX + (ix + 0.5) * CLIFF_GRID.cellSize
        const z = CLIFF_GRID.originWorldZ + (iz + 0.5) * CLIFF_GRID.cellSize
        if (terrainAt(x, z) === 'buildable' && marchRoadDistance(x, z) > ROAD_CLEARANCE) n++
      }
    expect(buildableCells()).toHaveLength(n)
  })
})
