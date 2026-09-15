import * as THREE from 'three'

import asset from './operaHouseBlenderMesh.json'

export interface OperaHouseModel {
  readonly group: THREE.Group
  /** Release every GPU resource owned by this model, once. */
  dispose(): void
}

export interface OperaHouseModelOptions {
  /** World-space footprint scale; 1 keeps the 50-unit-wide preview size. */
  readonly scale?: number
}

/**
 * Blender-authored roof patches, exported in Y-up coordinates and material batches.
 * Keep this synchronous interface for theme creation, previews, tests and disposal.
 * Source and reproducible export: art/sydney-opera/.
 */
export function createOperaHouseModel(options: OperaHouseModelOptions = {}): OperaHouseModel {
  const group = new THREE.Group()
  group.name = 'Sydney Opera House'
  const materials = [
    new THREE.MeshStandardMaterial({
      color: new THREE.Color().setRGB(0.88, 0.86, 0.78),
      roughness: 0.7,
      side: THREE.DoubleSide,
    }),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color().setRGB(0.48, 0.36, 0.24),
      roughness: 0.9,
    }),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color().setRGB(0.13, 0.25, 0.24),
      roughness: 0.32,
      metalness: 0.18,
      side: THREE.DoubleSide,
    }),
  ]
  const meshes = asset.batches.map((batch, index) => {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.positions, 3))
    // Preserve Blender's smooth shell normals and hard podium edges.
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(batch.normals, 3))
    geometry.setIndex(batch.indices)
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    const mesh = new THREE.Mesh(geometry, materials[index]!)
    mesh.name = batch.name
    mesh.castShadow = true
    mesh.receiveShadow = batch.name === 'Opera Podium'
    group.add(mesh)
    return mesh
  })
  const [shells, podium, glass] = meshes
  group.scale.setScalar(options.scale ?? 1)
  group.userData.sculptRuntime = {
    nodes: { podium, shells, glass },
    materials: { glass: materials[2] },
  }
  group.userData.modelSource = asset.source

  let disposed = false
  return {
    group,
    dispose() {
      if (disposed) return
      disposed = true
      for (const mesh of meshes) mesh.geometry.dispose()
      for (const material of materials) material.dispose()
      group.removeFromParent()
      group.clear()
    },
  }
}
