import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { CLIFF_FORTRESS_THEME as theme } from './cliffFortressTheme'
import { CLIFF_LAYOUT, containsPoint, terrainAt } from './cliffFortressTerrain'
import { validateThemePack } from '../validateThemePack'
import { summarizeSceneCost } from '../../rendering/sceneCost'
import { CLIFF_BUDGET } from './renderBudget'
import { createCliffFortressWorld } from './createCliffFortressWorld'

/** 建好世界。0.9.0 起全部同步生成，`ready` 不再存在；保留 await 兼容可选的 `ready` 契约。 */
async function buildWorld(definition = theme.world) {
  const world = createCliffFortressWorld(definition)
  await world.ready
  world.root.updateMatrixWorld(true)
  return world
}

describe('cliff fortress draft', () => {
  it('builds everything synchronously: no async runtime asset left to load', () => {
    const world = createCliffFortressWorld(theme.world)
    expect(world.ready).toBeUndefined()
    for (const id of ['cliff-lighthouse', 'cliff-fort', 'cliff-bridge']) {
      const group = world.root.children.find((o) => o.userData.sceneElementId === id)!
      expect(group.children.length, id).toBeGreaterThan(0)
    }
    world.dispose()
    expect(world.root.children).toHaveLength(0)
  })

  it('has a valid isolated theme contract and forbids water, runway, cliff rim and scenic islands', () => {
    expect(() => validateThemePack(theme)).not.toThrow()
    expect(terrainAt(100, 100)).toBe('water')
    expect(terrainAt(CLIFF_LAYOUT.runway[0]!, CLIFF_LAYOUT.runway[1]!)).not.toBe('buildable')
    expect(terrainAt(53, 27)).toBe('background')
    expect(terrainAt(0, -85)).toBe('background')
    expect(terrainAt(-12, 43)).not.toBe('buildable')
    expect(terrainAt(7, -15)).toBe('buildable')
    // The former inner cape bulge is now open bay water.
    expect(containsPoint(5, 40, CLIFF_LAYOUT.main)).toBe(false)
    expect(containsPoint(-16, 44, CLIFF_LAYOUT.main)).toBe(true)
    expect(containsPoint(23, 89, CLIFF_LAYOUT.main)).toBe(true)
  })

  it('supports the mainland, the lighthouse cape and the outer island with code terrain', async () => {
    const world = await buildWorld()
    const terrain = world.root.children.find((o) => o.userData.sceneElementId === 'cliff-terrain')!
    for (const [x, z] of [
      [10, -35],
      [-12, 43],
      [0, -85],
    ]) {
      const hits = new THREE.Raycaster(
        new THREE.Vector3(x, 30, z),
        new THREE.Vector3(0, -1, 0),
        0,
        40,
      ).intersectObjects(
        world.root.children.filter((o) =>
          ['cliff-terrain', 'cliff-lighthouse', 'cliff-fort'].includes(o.userData.sceneElementId),
        ),
        true,
      )
      expect(hits.length, `baseline support at ${x},${z}`).toBeGreaterThan(0)
    }
    expect(
      new THREE.Raycaster(
        new THREE.Vector3(-40, 30, -35),
        new THREE.Vector3(0, -1, 0),
        0,
        40,
      ).intersectObject(terrain, true),
    ).toHaveLength(0)
    world.dispose()
  })

  it('preserves landmark transforms, bounded water animation and single-owner disposal', async () => {
    const world = await buildWorld()
    const ids = new Map<string, THREE.Object3D>()
    world.root.traverse((o) => {
      if (o.userData.sceneElementId) {
        expect(ids.has(o.userData.sceneElementId)).toBe(false)
        ids.set(o.userData.sceneElementId, o)
      }
    })
    for (const p of theme.world.landmarks)
      expect(ids.get(p.id)!.position.toArray()).toEqual(p.position)
    expect([...ids.keys()].sort()).toEqual(
      [...theme.scene.landmarks, ...theme.scene.ambientElements].map((o) => o.id).sort(),
    )
    const cost = summarizeSceneCost(world.root)
    console.info('CLIFF_SCENE_COST', JSON.stringify(cost))
    // 0.9.0 预算见实施计划 §3.3（新西兰 175k/325/61，翡翠孤峰 250～360k）。
    // 按概念图重做崖壁、礁石带、植被之后约 101k 面 / 91 次绘制 / 26 材质。
    expect(cost.drawCalls).toBeLessThanOrEqual(CLIFF_BUDGET.drawCalls)
    expect(cost.triangles).toBeLessThanOrEqual(CLIFF_BUDGET.triangles)
    expect(cost.materials).toBeLessThanOrEqual(CLIFF_BUDGET.materials)
    world.update(0)
    world.update(240)
    world.update(NaN)
    expect(summarizeSceneCost(world.root)).toEqual(cost)
    world.root.traverse((o) => {
      if (o instanceof THREE.Mesh)
        expect(Array.from(o.geometry.attributes.position!.array).every(Number.isFinite)).toBe(true)
    })
    const resources = new Set<THREE.BufferGeometry | THREE.Material>()
    world.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        resources.add(o.geometry)
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) resources.add(m)
      }
    })
    const spies = [...resources].map((r) => vi.spyOn(r, 'dispose'))
    world.dispose()
    world.dispose()
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1)
    expect(world.root.children).toHaveLength(0)
  })

  it('leaves the planned bay boat area and exit lane free of above-water geometry', async () => {
    const world = await buildWorld()
    // 海防层（航线圆点、炮位贴花）是玩法标记，不算「海面上的几何」。
    const solid = world.root.children.filter(
      (o) => o.userData.sceneElementId !== 'cliff-water' && o.name !== '海防塔防',
    )
    for (const [x, z] of [[3, 26], ...CLIFF_LAYOUT.bay.approachLane] as [number, number][]) {
      for (const [dx, dz] of [
        [0, 0],
        [-1.5, 0],
        [1.5, 0],
        [0, -1.5],
        [0, 1.5],
      ] as const) {
        const hits = new THREE.Raycaster(
          new THREE.Vector3(x + dx, 30, z + dz),
          new THREE.Vector3(0, -1, 0),
          0,
          30,
        ).intersectObjects(solid, true)
        expect(
          hits.filter((h) => h.point.y > 0.1),
          `boat clearance ${x + dx},${z + dz}`,
        ).toHaveLength(0)
      }
    }
    world.dispose()
  })

  it('parks the aircraft at the village end of the runway', async () => {
    const world = await buildWorld()
    const aircraft = world.root.getObjectByName('Biplane')!
    const position = aircraft.getWorldPosition(new THREE.Vector3())
    expect(position.z).toBeGreaterThan(CLIFF_LAYOUT.runway[1]!)
    expect(Math.abs(position.x - CLIFF_LAYOUT.runway[0]!)).toBeLessThan(1)
    world.dispose()
  })

  it('applies edited landmark placements to group-local exported geometry', async () => {
    const world = await buildWorld({
      ...theme.world,
      landmarks: theme.world.landmarks.map((p) =>
        p.id === 'cliff-lighthouse'
          ? { ...p, position: [-8, 8, 42] as const, rotationY: 0.4, scale: 1.1 }
          : p,
      ),
    })
    const tower = world.root.children.find((o) => o.userData.sceneElementId === 'cliff-lighthouse')!
    expect(tower.position.toArray()).toEqual([-8, 8, 42])
    expect(tower.rotation.y).toBe(0.4)
    expect(tower.scale.x).toBe(1.1)
    world.dispose()
  })
})
