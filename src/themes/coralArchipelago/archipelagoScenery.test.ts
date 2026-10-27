import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { MapGrid } from '../../domain/world/MapGrid'
import {
  ARCHIPELAGO_LAYOUT as layout,
  archipelagoHeight,
  findIsland,
  shoreDistance,
} from './archipelagoGeometry'
import { archipelagoJetties, nearJetty, toJettyLocal } from './archipelagoJetties'
import { archipelagoBerths, isArchipelagoNavigable } from './archipelagoNavigation'
import {
  archipelagoBuildFootprints,
  floatingPropOrigins,
  homesteadCentre,
} from './archipelagoScenery'
import { CORAL_ARCHIPELAGO_THEME as theme } from './coralArchipelagoTheme'

describe('珊瑚群岛布景', () => {
  it('roots every jetty on the beach slope and runs it out over water', () => {
    const jetties = archipelagoJetties(layout)
    expect(jetties.map((jetty) => jetty.islandId).sort()).toEqual(
      ['build', 'lookout', 'palm-crown', 'reef-rocks'].sort(),
    )
    for (const jetty of jetties) {
      const root = archipelagoHeight(layout, jetty.x, jetty.z)
      expect(root, jetty.islandId).toBeGreaterThan(0.4)
      expect(root, jetty.islandId).toBeLessThanOrEqual(0.75)
      const reach = jetty.variant === 'full' ? 9.6 : 5
      const tip = [
        jetty.x + Math.sin(jetty.rotationY) * reach,
        jetty.z + Math.cos(jetty.rotationY) * reach,
      ] as const
      expect(archipelagoHeight(layout, ...tip), jetty.islandId).toBeLessThan(-0.8)
      // 甲板上不能开船。
      expect(isArchipelagoNavigable(layout, ...tip), jetty.islandId).toBe(false)
      expect(nearJetty(layout, ...tip)).toBe(true)
    }
  })

  it('moors the boat alongside each jetty, bow pointing out to sea', () => {
    const berths = archipelagoBerths(layout)
    for (const jetty of archipelagoJetties(layout)) {
      const berth = berths.find((candidate) => candidate.id === `berth-${jetty.islandId}`)!
      const [side, along] = toJettyLocal(jetty, berth.x, berth.z)
      expect(Math.abs(side), jetty.islandId).toBeGreaterThan(2.2)
      expect(Math.abs(side), jetty.islandId).toBeLessThan(3.2)
      expect(along, jetty.islandId).toBeGreaterThan(1)
      expect(berth.heading).toBeCloseTo(jetty.rotationY)
      expect(isArchipelagoNavigable(layout, berth.x, berth.z)).toBe(true)
    }
  })

  it('keeps the homestead on flat ground and makes the scenery footprint unbuildable', () => {
    const build = findIsland(layout, 'build')
    const [hx, hz] = homesteadCentre(layout)
    // 小屋所在的一片是平顶（花园外圈卵石落在沙滩坡顶上也行）。
    for (let a = 0; a < 8; a++)
      expect(archipelagoHeight(layout, hx + Math.cos(a) * 4.5, hz + Math.sin(a) * 4.5)).toBeCloseTo(
        1.35,
      )
    expect(shoreDistance(build, hx, hz)).toBeLessThan(-10)

    const grid = new MapGrid(theme.world.mapGrid)
    const { originWorldX, originWorldZ } = theme.world.mapGrid
    for (const footprint of archipelagoBuildFootprints(layout)) {
      const x = Math.floor(footprint.x - originWorldX),
        y = Math.floor(footprint.z - originWorldZ)
      expect(grid.isBuildable({ x, y }), `${footprint.x},${footprint.z}`).toBe(false)
    }
    expect(grid.isBuildable(theme.world.entrance)).toBe(true)
  })

  it('floats every buoy and the drift bottle in open water', () => {
    for (const [x, , z] of floatingPropOrigins(layout)) {
      expect(archipelagoHeight(layout, x, z)).toBeLessThan(-0.5)
      expect(nearJetty(layout, x, z, 0.5)).toBe(false)
    }
  })

  it('dresses every island and keeps the scenery batched per island', () => {
    const world = theme.createWorld(theme.world)
    for (const island of layout.islands) {
      const group = world.root.children.find((o) => o.name === `archipelago-${island.id}`)!
      const meshes: THREE.InstancedMesh[] = []
      group.traverse((o) => {
        if (o instanceof THREE.InstancedMesh) meshes.push(o)
      })
      expect(meshes.length, island.id).toBeGreaterThan(3)
      // 子组的零件并进了岛组：所有实例化批次都直接挂在岛组下面。
      for (const mesh of meshes) expect(mesh.parent, island.id).toBe(group)
    }
    world.dispose()
  })
})
