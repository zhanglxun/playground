import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { CoveModelContext, islandHeight } from './coveGeometry'
import { createCoveEcology, coveTurtlePose } from './coveEcology'

describe('Coral Cove bounded ecology', () => {
  it('keeps distinct species in four fixed instance pools and deterministic finite transforms', () => {
    const ctx = new CoveModelContext(),
      root = new THREE.Group()
    const ecology = createCoveEcology(ctx, root)
    expect(root.children[0]!.userData.species).toEqual([
      'reef-fish',
      'seabird',
      'flying-fish',
      'sea-turtle',
    ])
    const meshes: THREE.InstancedMesh[] = []
    root.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) meshes.push(o)
    })
    expect(meshes).toHaveLength(4)
    ecology.update(4, { x: 14, z: 4 })
    const expected = meshes.map((m) => Array.from(m.instanceMatrix.array))
    ecology.update(800, { x: 14, z: 4 })
    ecology.update(4, { x: 14, z: 4 })
    expect(meshes.map((m) => Array.from(m.instanceMatrix.array))).toEqual(expected)
    for (let t = 0; t < 50; t += 0.17) {
      ecology.update(t, { x: 14, z: 4 })
      for (const m of meshes) {
        expect(m.count).toBeLessThanOrEqual(m.instanceMatrix.count)
        expect(Array.from(m.instanceMatrix.array).every(Number.isFinite)).toBe(true)
      }
    }
    ecology.dispose()
    ctx.dispose()
    expect(root.children).toHaveLength(0)
  })
  it('starts bird flight immediately and completes it after the boat leaves', () => {
    const ctx = new CoveModelContext(),
      root = new THREE.Group()
    const ecology = createCoveEcology(ctx, root)
    ecology.update(0, { x: 14, z: 4 }, true)
    for (let t = 0.1; t <= 2; t += 0.1) ecology.update(t, { x: 60, z: 60 }, true)
    const bodies = root.children[0]!.children[0] as THREE.InstancedMesh
    const heights = Array.from(
      { length: bodies.count },
      (_, i) => bodies.instanceMatrix.array[i * 16 + 13]!,
    )
    expect(Math.max(...heights)).toBeGreaterThan(1.5)
    ecology.dispose()
    ctx.dispose()
  })
  it('tracks live reef translation, rotation and scale identically to reload', () => {
    const ctx = new CoveModelContext(),
      root = new THREE.Group()
    const ecology = createCoveEcology(ctx, root)
    // Simulate the world builder adding its landmarks after ecology construction.
    const reef = new THREE.Group()
    reef.userData.sceneElementId = 'cove-reef-west'
    reef.position.set(22, 0, 0)
    root.add(reef)
    ecology.update(2, { x: 60, z: 60 })
    const bodies = root.children[0]!.children[0] as THREE.InstancedMesh
    const beforeX = bodies.instanceMatrix.array[12]!
    reef.position.x += 4
    ecology.update(2, { x: 60, z: 60 })
    expect(bodies.instanceMatrix.array[12]! - beforeX).toBeCloseTo(4, 4)
    reef.rotation.y = 1.1
    reef.scale.set(1.3, 1.3, 1.3)
    ecology.update(2, { x: 60, z: 60 })
    const live = Array.from(bodies.instanceMatrix.array.slice(0, 16))
    const nextCtx = new CoveModelContext(),
      nextRoot = new THREE.Group()
    nextRoot.add(reef.clone())
    const reloaded = createCoveEcology(nextCtx, nextRoot)
    reloaded.update(2, { x: 60, z: 60 })
    const nextBodies = nextRoot.getObjectByName('cove-ecology')!.children[0] as THREE.InstancedMesh
    expect(Array.from(nextBodies.instanceMatrix.array.slice(0, 16))).toEqual(live)
    ecology.dispose()
    reloaded.dispose()
    ctx.dispose()
    nextCtx.dispose()
  })
  it('keeps all turtle loops continuously clear of both islands', () => {
    for (let i = 0; i < 3; i++)
      for (let t = 0; t < 240; t += 0.5) {
        const pose = coveTurtlePose(t, i)
        // Include shell/flipper extent, not merely its centre point.
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 4)
          expect(islandHeight(pose.x + Math.cos(a) * 0.6, pose.z + Math.sin(a) * 0.6)).toBeLessThan(
            -0.8,
          )
      }
  })
})
it('populates the secondary reef with at least twenty submerged fish', () => {
  const ctx = new CoveModelContext(),
    root = new THREE.Group()
  const ecology = createCoveEcology(ctx, root)
  ecology.update(0, { x: 60, z: 60 })
  const bodies = root.getObjectByName('cove-ecology')!.children[0] as THREE.InstancedMesh
  let secondary = 0
  // Fish bodies are emitted first, followed by birds/flying fish/turtles.
  for (let i = 0; i < 48; i++) {
    if (
      bodies.instanceMatrix.array[i * 16 + 12]! < -15 &&
      bodies.instanceMatrix.array[i * 16 + 13]! < 0
    )
      secondary++
  }
  expect(secondary).toBeGreaterThanOrEqual(20)
  ecology.dispose()
  ctx.dispose()
})
