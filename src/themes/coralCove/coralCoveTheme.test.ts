import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { CORAL_COVE_THEME } from './coralCoveTheme'
import { boatPose } from './createCoralCoveWorld'
import { islandHeight } from './coveGeometry'
import { validateThemePack } from '../validateThemePack'
import { themeRegistry } from '../index'
import { listThemesForTools } from '../drafts'
import { summarizeSceneCost } from '../../rendering/sceneCost'

describe('珊瑚秘湾独立编辑场景', () => {
  it('validates without registering a production theme or save slot', () => {
    expect(() => validateThemePack(CORAL_COVE_THEME)).not.toThrow()
    expect(themeRegistry.list().some((t) => t.id === 'coral-cove')).toBe(false)
    expect(
      listThemesForTools(themeRegistry.list()).filter((t) => t.id === 'coral-cove'),
    ).toHaveLength(1)
    expect(CORAL_COVE_THEME.extensions).toEqual([])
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
    expect(cost.drawCalls).toBeLessThanOrEqual(70)
    expect(cost.triangles).toBeLessThanOrEqual(200_000)
    expect(cost.materials).toBeLessThanOrEqual(20)
    expect(cost.instancedMeshes).toBeGreaterThan(30)
    // Include the full emitted wake and every timed animal event, not just empty startup pools.
    for (let i = 0; i <= 180; i++) {
      world.update(i / 20)
      const animatedCost = summarizeSceneCost(world.root)
      expect(animatedCost.drawCalls).toBeLessThanOrEqual(70)
      expect(animatedCost.triangles).toBeLessThanOrEqual(200_000)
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
