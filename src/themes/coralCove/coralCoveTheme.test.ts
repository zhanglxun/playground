import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { CORAL_COVE_THEME } from './coralCoveTheme'
import { boatPose } from './createCoralCoveWorld'
import { islandHeight } from './coveGeometry'
import { LOOKOUT_LAMP } from './coveLookout'
import { validateThemePack } from '../validateThemePack'
import { themeRegistry } from '../index'
import { listThemesForTools } from '../drafts'
import { summarizeSceneCost } from '../../rendering/sceneCost'
import { MapGrid } from '../../domain/world/MapGrid'
import {
  CORAL_COVE_JETTY_ENTRANCE,
  CORAL_COVE_OLD_ENTRANCE,
  migrateCoralCoveV1ToV2,
} from './coralCoveSaveMigrations'

describe('珊瑚秘湾独立编辑场景', () => {
  it('keeps the lookout lantern attached when its editor landmark is moved, rotated and scaled', () => {
    const world = CORAL_COVE_THEME.createWorld(CORAL_COVE_THEME.world)
    const tower = world.root.children.find((o) => o.userData.sceneElementId === 'cove-lookout')!
    expect(CORAL_COVE_THEME.scene.landmarks.some((o) => o.id === 'cove-lookout')).toBe(true)
    tower.position.set(-30, 0.4, -24)
    tower.rotation.y = 1.2
    tower.scale.setScalar(1.3)
    world.root.userData.coveDaylight = 0
    world.update(1)
    const expected = tower.localToWorld(new THREE.Vector3(...LOOKOUT_LAMP))
    expected.y += islandHeight(-30, -24)
    const lamps = world.root.children.filter(
      (o) => o instanceof THREE.PointLight,
    ) as THREE.PointLight[]
    expect(lamps[2]!.position.distanceTo(expected)).toBeLessThan(0.00001)
    expect(lamps[2]!.intensity).toBeGreaterThan(0)
    world.dispose()
  })
  it('provides movable layered plants, whole-map orbit and warm lamps', () => {
    const world = CORAL_COVE_THEME.createWorld(CORAL_COVE_THEME.world)
    expect(CORAL_COVE_THEME.world.camera.initialTarget).toEqual([-17, 0, -12.5])
    for (const id of ['cove-plants-board', 'cove-plants-bench']) {
      const root = world.root.children.find((o) => o.userData.sceneElementId === id)!
      const leaves = root.children.find(
        (o) =>
          o instanceof THREE.InstancedMesh &&
          (o.material as THREE.Material).side === THREE.DoubleSide,
      ) as THREE.InstancedMesh
      const ys = Array.from(
        { length: leaves.count },
        (_, i) => leaves.instanceMatrix.array[i * 16 + 13]!,
      )
      expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.5)
    }
    world.root.userData.coveDaylight = 0
    world.update(1)
    const lamps = world.root.children.filter(
      (o) => o instanceof THREE.PointLight,
    ) as THREE.PointLight[]
    expect(lamps).toHaveLength(3)
    expect(lamps.every((l) => l.intensity > 0)).toBe(true)
    world.root.userData.coveDaylight = 1
    world.update(2)
    expect(lamps.every((l) => l.intensity === 0)).toBe(true)
    world.dispose()
  })
  it('uses petalled garden blooms and denser deep/secondary reef patches', () => {
    const world = CORAL_COVE_THEME.createWorld(CORAL_COVE_THEME.world)
    for (const id of ['cove-garden', 'cove-secondary']) {
      const group = world.root.children.find((o) => o.userData.sceneElementId === id)!
      expect(
        group.children.some(
          (o) =>
            o instanceof THREE.InstancedMesh && o.geometry.name === 'Five-petal tropical flower',
        ),
      ).toBe(true)
    }
    const reefs = world.root.children.filter((o) =>
      String(o.userData.sceneElementId).startsWith('cove-reef-'),
    )
    expect(reefs.map((o) => o.userData.reefPatchCount).sort((a, b) => a - b)).toEqual([
      35, 35, 35, 60,
    ])
    const foam = world.root.children.find(
      (o) => o.userData.sceneElementId === 'cove-foam',
    ) as THREE.Mesh
    const heights = Array.from(
      (foam.geometry.attributes.position!.array as Float32Array).filter((_, i) => i % 3 === 1),
    )
    expect(Math.max(...heights)).toBeGreaterThan(0.2) // swash reaches the sloping beach, not just a flat sea ring
    world.dispose()
  })
  it('registers a standard theme with one editor entry and driving tutorial', () => {
    expect(() => validateThemePack(CORAL_COVE_THEME)).not.toThrow()
    expect(themeRegistry.get('coral-cove')).toBe(CORAL_COVE_THEME)
    expect(CORAL_COVE_THEME.missions.definitions[0]!.objectives.map((o) => o.metric)).toContain(
      'cove:driven',
    )
    expect(
      listThemesForTools(themeRegistry.list()).filter((t) => t.id === 'coral-cove'),
    ).toHaveLength(1)
    expect(CORAL_COVE_THEME.extensions).toEqual([])
  })

  it('puts the visitor gate at the island-side entrance to the jetty', () => {
    const grid = new MapGrid(CORAL_COVE_THEME.world.mapGrid)
    expect(CORAL_COVE_THEME.world.entrance).toEqual(CORAL_COVE_JETTY_ENTRANCE)
    expect(grid.isBuildable(CORAL_COVE_JETTY_ENTRANCE)).toBe(true)
    expect(CORAL_COVE_THEME.initialState.roads).toEqual([CORAL_COVE_JETTY_ENTRANCE])
    expect(CORAL_COVE_THEME.initialState.guide.approachRoad).toEqual(CORAL_COVE_JETTY_ENTRANCE)
  })

  it('moves existing Coral Cove saves from the cottage forecourt to the jetty gate', () => {
    const migrated = migrateCoralCoveV1ToV2({
      themeId: 'coral-cove',
      initialSceneVersion: 1,
      roads: [{ coordinate: CORAL_COVE_OLD_ENTRANCE, style: 'grass-path', visitorCount: 0 }],
      visitors: [],
    } as never)
    expect(migrated.initialSceneVersion).toBe(2)
    expect(migrated.roads[0]!.coordinate).toEqual(CORAL_COVE_JETTY_ENTRANCE)
  })

  it('exposes each editable landmark and ambient element exactly once at its declared placement', () => {
    const world = CORAL_COVE_THEME.createWorld(CORAL_COVE_THEME.world)
    const nodes = new Map<string, THREE.Object3D[]>()
    world.root.traverse((o) => {
      const id = o.userData.sceneElementId as string | undefined
      if (id) nodes.set(id, [...(nodes.get(id) ?? []), o])
    })
    for (const spec of [
      ...CORAL_COVE_THEME.scene.landmarks,
      ...CORAL_COVE_THEME.scene.ambientElements,
    ]) {
      expect(nodes.get(spec.id), spec.id).toHaveLength(1)
    }
    for (const p of CORAL_COVE_THEME.world.landmarks) {
      const node = nodes.get(p.id)![0]!
      expect(node.position.toArray()).toEqual([...p.position])
      expect(node.rotation.y).toBe(p.rotationY ?? 0)
    }
    world.dispose()
  })

  it('keeps new scenic geometry batched, finite and within its independent budget', () => {
    const world = CORAL_COVE_THEME.createWorld(CORAL_COVE_THEME.world)
    const cost = summarizeSceneCost(world.root)
    expect(cost.drawCalls).toBeLessThanOrEqual(73) // lookout: wood, round braces, lamp glass
    expect(cost.triangles).toBeLessThanOrEqual(202_000) // existing 200k + compact lookout (2k maximum)
    expect(cost.materials).toBeLessThanOrEqual(20)
    expect(cost.instancedMeshes).toBeGreaterThan(30)
    // Include the full emitted wake and every timed animal event, not just empty startup pools.
    for (let i = 0; i <= 180; i++) {
      world.update(i / 20)
      const animatedCost = summarizeSceneCost(world.root)
      expect(animatedCost.drawCalls).toBeLessThanOrEqual(73)
      expect(animatedCost.triangles).toBeLessThanOrEqual(202_000)
    }
    const geometries = new Set<THREE.BufferGeometry>()
    world.root.traverse((o) => {
      if (o instanceof THREE.Mesh) geometries.add(o.geometry)
    })
    for (const g of geometries) {
      const p = g.attributes.position!
      for (const v of p.array) expect(Number.isFinite(v)).toBe(true)
      if (g.index) for (const index of g.index.array) expect(index).toBeLessThan(p.count)
    }
    // The underwater view is not another opaque ocean covering the fish.
    const water = world.root.children.find(
      (o) => o.userData.sceneElementId === 'cove-water',
    ) as THREE.Mesh
    const material = water.material as THREE.Material
    expect(material.transparent).toBe(true)
    expect(material.depthWrite).toBe(false)
    world.dispose()
  })

  it('is deterministic under time jumps and disposes idempotently', () => {
    const world = CORAL_COVE_THEME.createWorld(CORAL_COVE_THEME.world)
    const capture = () => {
      const values: number[] = []
      world.root.traverse((o) => {
        if (o instanceof THREE.InstancedMesh) values.push(...o.instanceMatrix.array)
      })
      return values
    }
    world.update(20)
    const expected = capture()
    world.update(600)
    world.update(-5)
    world.update(Number.NaN)
    world.update(20)
    expect(capture()).toEqual(expected)
    expect(expected.every(Number.isFinite)).toBe(true)
    const parent = new THREE.Scene()
    parent.add(world.root)
    expect(() => {
      world.dispose()
      world.dispose()
      world.update(22)
    }).not.toThrow()
    expect(world.root.parent).toBeNull()
    expect(world.root.children).toHaveLength(0)
  })

  it('keeps the default motorboat loop entirely outside the island', () => {
    const placement = CORAL_COVE_THEME.world.landmarks.find((p) => p.id === 'cove-jetty')!
    const jetty = new THREE.Object3D()
    jetty.position.set(...placement.position)
    jetty.rotation.y = placement.rotationY ?? 0
    jetty.updateMatrixWorld(true)
    for (let t = 0; t < 150; t += 0.25) {
      const p = boatPose(t)
      expect(islandHeight(p.x, p.z)).toBeLessThan(-1)
      expect(Number.isFinite(p.heading)).toBe(true)
      const local = jetty.worldToLocal(new THREE.Vector3(p.x, 0, p.z))
      expect(Math.abs(local.x) > 2.9 || local.z < -1.2 || local.z > 10.9).toBe(true)
    }
  })
})
