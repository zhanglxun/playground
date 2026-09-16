import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { ATOLL_LAGOON_THEME } from './atollLagoonTheme'
import { createAtollLagoonWorld } from './createAtollLagoonWorld'
import { CORAL_PATCHES, cellCenter } from './atollLagoonTerrain'
import { isletCoastDistance } from './atollIsletShape'

function find(root: THREE.Object3D, id: string) {
  let result: THREE.Object3D | undefined
  root.traverse((object) => {
    if (object.userData.sceneElementId === id) result = object
  })
  if (!result) throw new Error(`Missing landmark ${id}`)
  return result
}

function instancePositions(mesh: THREE.InstancedMesh) {
  const matrix = new THREE.Matrix4()
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, matrix)
    return new THREE.Vector3().setFromMatrixPosition(matrix).applyMatrix4(mesh.matrixWorld)
  })
}

describe('outer island integration contracts', () => {
  it('rebuilds edited reef and fish homes identically from saved landmark transforms', () => {
    const runtime = createAtollLagoonWorld(ATOLL_LAGOON_THEME.world)
    const id = 'atoll-islet-east'
    const root = find(runtime.root, id)
    root.position.add(new THREE.Vector3(-7, 0, 5))
    root.rotation.y = 0.6
    root.scale.setScalar(1.2)
    const rebuilt = createAtollLagoonWorld({
      ...ATOLL_LAGOON_THEME.world,
      landmarks: ATOLL_LAGOON_THEME.world.landmarks.map((placement) =>
        placement.id === id
          ? {
              ...placement,
              position: [root.position.x, root.position.y, root.position.z],
              rotationY: root.rotation.y,
              scale: root.scale.x,
            }
          : placement,
      ),
    })
    try {
      runtime.update(12.5)
      rebuilt.update(12.5)
      runtime.root.updateMatrixWorld(true)
      rebuilt.root.updateMatrixWorld(true)
      const actual = instancePositions(
        find(runtime.root, 'atoll-reef-fish').children[0] as THREE.InstancedMesh,
      )
      const saved = instancePositions(
        find(rebuilt.root, 'atoll-reef-fish').children[0] as THREE.InstancedMesh,
      )
      actual.forEach((p, i) => expect(p.distanceTo(saved[i]!)).toBeLessThan(1e-4))
      const reefA = root.children.find((child) => child.name.endsWith('reef habitat'))!
      const reefB = find(rebuilt.root, id).children.find((child) =>
        child.name.endsWith('reef habitat'),
      )!
      const coralA = instancePositions(reefA.children[0] as THREE.InstancedMesh)
      const coralB = instancePositions(reefB.children[0] as THREE.InstancedMesh)
      coralA.forEach((p, i) => expect(p.distanceTo(coralB[i]!)).toBeLessThan(1e-4))
    } finally {
      runtime.dispose()
      rebuilt.dispose()
    }
  })

  it('keeps every sailboat route clear of expanded island shores by at least two world units', () => {
    const runtime = createAtollLagoonWorld(ATOLL_LAGOON_THEME.world)
    try {
      const boats = find(runtime.root, 'atoll-sailboats').children
      const minimums = boats.map(() => Infinity)
      // 250 seconds covers the slowest full orbit; 0.25 s samples < 1 world unit apart.
      for (let elapsed = 0; elapsed <= 250; elapsed += 0.25) {
        runtime.update(elapsed)
        runtime.root.updateMatrixWorld(true)
        boats.forEach((boat, i) => {
          const at = boat.getWorldPosition(new THREE.Vector3())
          for (const patch of CORAL_PATCHES) {
            const centre = cellCenter(patch.x, patch.y)
            minimums[i] = Math.min(
              minimums[i]!,
              isletCoastDistance(patch.id, at.x - centre.x, at.z - centre.z),
            )
          }
        })
      }
      minimums.forEach((distance, i) =>
        expect(distance, `船 ${i + 1} 岸线最小净空`).toBeGreaterThan(2),
      )
    } finally {
      runtime.dispose()
    }
  })

  for (const transform of ['move', 'rotate', 'scale'] as const) {
    it(`keeps reef habitat and five fish home coordinates local during ${transform}`, () => {
      const runtime = createAtollLagoonWorld(ATOLL_LAGOON_THEME.world)
      try {
        runtime.update(12.5)
        runtime.root.updateMatrixWorld(true)
        const root = find(runtime.root, 'atoll-islet-east')
        const habitat = root.children.find((child) => child.name.endsWith('reef habitat'))!
        const coral = habitat.children[0] as THREE.InstancedMesh
        const fish = find(runtime.root, 'atoll-reef-fish').children[0] as THREE.InstancedMesh
        expect(fish.count).toBe(22)
        const beforeFish = instancePositions(fish)
        const beforeCoral = instancePositions(coral)
        const inverse = root.matrixWorld.clone().invert()
        if (transform === 'move') root.position.add(new THREE.Vector3(-7, 0, 5))
        if (transform === 'rotate') root.rotation.y += 0.6
        if (transform === 'scale') root.scale.setScalar(1.2)
        runtime.update(12.5)
        runtime.root.updateMatrixWorld(true)
        const delta = root.matrixWorld.clone().multiply(inverse)
        const afterFish = instancePositions(fish)
        const afterCoral = instancePositions(coral)
        beforeCoral.forEach((p, i) =>
          expect(afterCoral[i]!.distanceTo(p.clone().applyMatrix4(delta))).toBeLessThan(1e-4),
        )
        beforeFish.forEach((p, i) => {
          // Seven main-bay fish, then five fish per north/east/southwest island.
          const expected = i >= 12 && i < 17 ? p.clone().applyMatrix4(delta) : p
          expect(afterFish[i]!.x, `fish ${i} x`).toBeCloseTo(expected.x, 3)
          expect(afterFish[i]!.z, `fish ${i} z`).toBeCloseTo(expected.z, 3)
        })
      } finally {
        runtime.dispose()
      }
    })
  }
})
