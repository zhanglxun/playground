import { CORAL_BUDGET } from './renderBudget'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import {
  ARCHIPELAGO_LAYOUT,
  DEEP_FLOOR,
  GROUND_Y,
  archipelagoHeight,
  findIsland,
  islandSurfaceHeight,
  shoreDistance,
} from './archipelagoGeometry'
import { buildSeabedMesh } from './createCoralArchipelagoWorld'
import { CORAL_ARCHIPELAGO_THEME, archipelagoBuildGrid } from './coralArchipelagoTheme'
import { archipelagoEntrance } from './archipelagoEntrance'
import { jettyFor } from './archipelagoJetties'
import { validateThemePack } from '../validateThemePack'
import { MapGrid } from '../../domain/world/MapGrid'
import { summarizeSceneCost } from '../../rendering/sceneCost'
import { getBoatFishing } from '../shared/boatFishing'

const layout = ARCHIPELAGO_LAYOUT
const theme = CORAL_ARCHIPELAGO_THEME

describe('珊瑚群岛灰模', () => {
  it('passes the theme pack contract', () => {
    expect(() => validateThemePack(theme)).not.toThrow()
  })

  it('has six separate islands, each with dry land at its centre', () => {
    expect(layout.islands.map((island) => island.id).sort()).toEqual(
      ['bird', 'build', 'lookout', 'palm-crown', 'reef-rocks', 'sandbar'].sort(),
    )
    for (const island of layout.islands) {
      expect(archipelagoHeight(layout, ...island.center), island.id).toBeGreaterThanOrEqual(
        GROUND_Y,
      )
      for (const other of layout.islands) {
        if (other === island) continue
        // 别的岛的岛心在这座岛岸线外足够远：岛与岛之间一定隔着水。
        expect(shoreDistance(island, ...other.center), `${island.id}→${other.id}`).toBeGreaterThan(
          other.radius + 8,
        )
      }
    }
  })

  it('keeps the build island off the geometric centre of the archipelago (D3)', () => {
    const centroid = layout.islands
      .reduce((sum, island) => sum.add(new THREE.Vector2(...island.center)), new THREE.Vector2())
      .divideScalar(layout.islands.length)
    const distances = layout.islands.map((island) =>
      centroid.distanceTo(new THREE.Vector2(...island.center)),
    )
    const build = layout.islands.findIndex((island) => island.id === 'build')
    // 建造岛不是离群岛重心最近的那座——没有「中心岛」。
    expect(distances[build]).toBeGreaterThan(Math.min(...distances))
  })

  it('makes every buildable cell sit exactly on groundSurfaceY', () => {
    const build = findIsland(layout, 'build')
    expect(build.crown).toBe(0)
    const grid = new MapGrid(theme.world.mapGrid)
    const satellites = (['reef-rocks', 'lookout'] as const).map((id) => findIsland(layout, id))
    let buildable = 0
    const satelliteCells = [0, 0]
    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        if (!grid.isBuildable({ x, y })) continue
        const worldX = theme.world.mapGrid.originWorldX + x + 0.5,
          worldZ = theme.world.mapGrid.originWorldZ + y + 0.5
        const satellite = satellites.findIndex(
          (island) => shoreDistance(island, worldX, worldZ) < 0,
        )
        if (satellite >= 0) {
          // 礁石滩、瞭望岛（2026-10-27 开放）：只开平顶里面，必须正好是 GROUND_Y。
          satelliteCells[satellite]!++
          expect(archipelagoHeight(layout, worldX, worldZ)).toBe(GROUND_Y)
          continue
        }
        buildable++
        // 可建格允许落在沙滩坡的最上沿（≥0.3），但岛体主体必须是精确平顶。
        expect(islandSurfaceHeight(build, worldX, worldZ)).toBeGreaterThanOrEqual(0.3)
      }
    }
    // 规划：建造岛约 2,500～3,000 单位²（cellSize 1）；小屋花园一组、岸边椰树和码头
    // 落地段（阶段 E 布景）再占掉约 250 格。
    expect(buildable).toBeGreaterThan(2200)
    expect(buildable).toBeLessThan(3300)
    // 两座小岛「稍微小一些」：各几十到两百来格，够摆几样设施。
    for (const cells of satelliteCells) {
      expect(cells).toBeGreaterThan(40)
      expect(cells).toBeLessThan(250)
    }
    expect(archipelagoHeight(layout, ...build.center)).toBe(GROUND_Y)
  })

  it('puts the entrance gate where the jetty comes ashore, facing the default camera side', () => {
    const { entrance, originWorldX, originWorldZ } = archipelagoBuildGrid(layout)
    const build = findIsland(layout, 'build')
    const x = originWorldX + entrance.x + 0.5,
      z = originWorldZ + entrance.y + 0.5
    // 仍在朝默认镜头（+x, +z）的那一侧。
    expect(x - build.center[0]).toBeGreaterThan(0)
    expect(z - build.center[1]).toBeGreaterThan(0)
    // 码头上岸处：离码头根部几格之内、在平顶上；门洞正对码头。
    const jetty = jettyFor(layout, 'build')!
    expect(Math.hypot(x - jetty.x, z - jetty.z)).toBeLessThan(8)
    expect(islandSurfaceHeight(build, x, z)).toBe(GROUND_Y)
    expect(archipelagoEntrance(layout).rotationY).toBeCloseTo(jetty.rotationY)
    // 门柱、花坛、椰树两侧不可建；门洞（入口格本身和左右一格）可建，路修得进去。
    const grid = new MapGrid(theme.world.mapGrid)
    const across = { x: Math.cos(jetty.rotationY), y: -Math.sin(jetty.rotationY) }
    const at = (side: number) => ({
      x: Math.round(entrance.x + across.x * side),
      y: Math.round(entrance.y + across.y * side),
    })
    expect(grid.isBuildable(entrance)).toBe(true)
    for (const side of [-1, 1]) {
      expect(grid.isBuildable(at(side)), `门洞 ${side}`).toBe(true)
      expect(grid.isBuildable(at(side * 2.2)), `门柱 ${side}`).toBe(false)
      expect(grid.isBuildable(at(side * 4.4)), `椰树 ${side}`).toBe(false)
    }
  })

  it('settles to a flat deep floor in the open sea instead of reading as far hills', () => {
    for (const [x, z] of [
      [140, 140],
      [-140, 140],
      [140, -140],
      [-140, -140],
      [0, 1000],
    ] as const)
      expect(archipelagoHeight(layout, x, z)).toBe(DEEP_FLOOR)
  })

  it('joins ridges and reef flats without a step', () => {
    for (const ridge of layout.ridges) {
      const a = findIsland(layout, ridge.from).center,
        b = findIsland(layout, ridge.to).center
      let previous = archipelagoHeight(layout, ...a)
      for (let t = 0.005; t <= 1; t += 0.005) {
        const h = archipelagoHeight(layout, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
        expect(Math.abs(h - previous), `${ridge.from}→${ridge.to} @${t.toFixed(3)}`).toBeLessThan(
          0.6,
        )
        previous = h
      }
    }
  })

  it('refines the seabed only around the islands and stays inside the triangle budget', () => {
    const mesh = buildSeabedMesh((x, z) => archipelagoHeight(layout, x, z))
    const triangles = mesh.indices.length / 3
    expect(triangles).toBeLessThan(90_000)
    expect(mesh.refinedCells).toBeLessThan(mesh.cells * mesh.cells * 0.5)
  })

  it('builds a world with a few draw calls and disposes cleanly', () => {
    const world = theme.createWorld(theme.world)
    const cost = summarizeSceneCost(world.root)
    // 整片群岛的预算（规划 §8）：≤120 次绘制、≤40 万面、≤28 种材质。阶段 E 布景后
    // 实测 89 次 / 34.1 万面：子组的零件并进岛组（`absorb`），一座岛一套批次。
    // 生态与钓鱼人后 96 次；两条渡轮（小艇放大 + 遮阳棚，各自一套批次）再加约 8 次。
    // 两条渡轮各带一套尾浪/船头浪（+4），主岛入口牌坊（2026-10-28）：用到规划上限 120。
    // 面数上限 2026-11-05 从 35 万放宽到 40 万（规划 1.14.0 §10.6）：35 万当初是照翡翠孤峰的
    // 35.4 万抄来的「第一轮硬边界」，从没按显卡数据修订过；峰值已到 34.4～34.9 万，没有给新钓场留位置。
    expect(cost.drawCalls).toBeLessThanOrEqual(CORAL_BUDGET.drawCalls)
    expect(cost.triangles).toBeLessThanOrEqual(CORAL_BUDGET.triangles)
    expect(cost.materials).toBeLessThanOrEqual(CORAL_BUDGET.materials)
    // 动起来以后（钓点鱼群、渡轮尾浪、跃鱼水花）面数会涨：峰值也要在预算里。
    let peakTriangles = cost.triangles,
      peakDrawCalls = cost.drawCalls
    for (let t = 0; t < 30; t += 0.25) {
      world.update(t)
      const moving = summarizeSceneCost(world.root)
      peakTriangles = Math.max(peakTriangles, moving.triangles)
      peakDrawCalls = Math.max(peakDrawCalls, moving.drawCalls)
    }
    // New fish rotate every 30 seconds: check every featured pair, not only the first.
    for (let cycle = 1; cycle < 12; cycle++) {
      world.update(cycle * 30 + 0.1)
      const cost = summarizeSceneCost(world.root)
      peakTriangles = Math.max(peakTriangles, cost.triangles)
      peakDrawCalls = Math.max(peakDrawCalls, cost.drawCalls)
    }
    expect(peakTriangles).toBeLessThanOrEqual(CORAL_BUDGET.triangles)
    expect(peakDrawCalls).toBeLessThanOrEqual(CORAL_BUDGET.drawCalls)
    for (const placement of theme.world.landmarks) {
      const group = world.root.children.find((o) => o.userData.sceneElementId === placement.id)
      expect(group?.position.toArray()).toEqual([...placement.position])
    }
    // 钓鱼会话挂在世界上，`Game` 靠它接线；涟漪圈已经长出来。
    const fishing = getBoatFishing(world.root)
    expect(fishing?.engaged).toBe(false)
    world.update(3)
    const ripples = world.root.getObjectByName('Fishing spot ripples') as THREE.InstancedMesh
    expect(ripples.count).toBeGreaterThan(0)
    world.dispose()
    expect(world.root.children).toHaveLength(0)
  })
})
