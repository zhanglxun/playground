import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { pruneSubTexelShadowCasters } from '../../shadowBudget'

/** Compile fixed parts by material and shadow policy; preserve animated/transparent parts.
 * Resources remain owned by this model instance, never by a global mutable cache. */
export function compileCarnivalGeometry(
  root: THREE.Group,
  geometries: Set<THREE.BufferGeometry>,
  moving: ReadonlySet<THREE.Object3D>,
  repeatedGeometry: THREE.BufferGeometry,
  releaseUnused = true,
): THREE.InstancedMesh[] {
  pruneSubTexelShadowCasters(root)
  const buckets = new Map<string, THREE.Mesh[]>()
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || Array.isArray(object.material)) return
    if (object.material.transparent) return // Preserve transparent sorting and depth behavior.
    for (let node: THREE.Object3D | null = object; node && node !== root; node = node.parent) {
      if (moving.has(node)) return
    }
    const key = `${object.material.uuid}:${object.castShadow}:${object.receiveShadow}:${object.geometry === repeatedGeometry}`
    const bucket = buckets.get(key) ?? []
    bucket.push(object)
    buckets.set(key, bucket)
  })
  const inverseRoot = root.matrixWorld.clone().invert()
  const batches: THREE.InstancedMesh[] = []
  for (const source of buckets.values()) {
    const first = source[0]!
    if (source.length < 2) continue
    let replacement: THREE.Mesh
    if (first.geometry === repeatedGeometry) {
      const batch = new THREE.InstancedMesh(repeatedGeometry, first.material, source.length)
      source.forEach((object, i) =>
        batch.setMatrixAt(i, new THREE.Matrix4().multiplyMatrices(inverseRoot, object.matrixWorld)),
      )
      batch.computeBoundingBox()
      batch.computeBoundingSphere()
      batches.push(batch)
      replacement = batch
    } else {
      const transformed = source.map((object) => {
        const geometry = object.geometry.index
          ? object.geometry.toNonIndexed()
          : object.geometry.clone()
        geometry.clearGroups()
        return geometry.applyMatrix4(
          new THREE.Matrix4().multiplyMatrices(inverseRoot, object.matrixWorld),
        )
      })
      const merged = mergeGeometries(transformed, false)
      transformed.forEach((geometry) => geometry.dispose())
      if (!merged) throw new Error('Carnival static geometry has incompatible vertex attributes')
      geometries.add(merged)
      replacement = new THREE.Mesh(merged, first.material)
    }
    replacement.name = 'carnival-static-batch'
    replacement.castShadow = first.castShadow
    replacement.receiveShadow = first.receiveShadow
    source.forEach((object) => object.removeFromParent())
    root.add(replacement)
  }
  if (!releaseUnused) return batches
  // Release construction geometry immediately; only live geometry reaches WebGL.
  const live = new Set<THREE.BufferGeometry>()
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) live.add(object.geometry)
  })
  for (const geometry of geometries)
    if (!live.has(geometry)) {
      geometry.dispose()
      geometries.delete(geometry)
    }
  return batches
}

/** Smooth lighting on a low-poly lobe without adding vertices or triangles. */
function smoothLobeNormals(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const positions = geometry.attributes.position!
  const normals = geometry.attributes.normal!
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i),
      y = positions.getY(i),
      z = positions.getZ(i)
    const length = Math.hypot(x, y, z)
    normals.setXYZ(i, x / length, y / length, z / length)
  }
  return geometry
}

export function createCarnivalDetailSphere(): THREE.BufferGeometry {
  return smoothLobeNormals(new THREE.IcosahedronGeometry(1, 0))
}

/** One kernel is a fused 44-triangle cluster rather than four 168-triangle spheres. */
export function createPopcornKernel(): THREE.BufferGeometry {
  const lobes: THREE.BufferGeometry[] = [createCarnivalDetailSphere()]
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3
    lobes.push(
      smoothLobeNormals(new THREE.OctahedronGeometry(0.67)).translate(
        Math.cos(a) * 0.65,
        0.35,
        Math.sin(a) * 0.65,
      ),
    )
  }
  const merged = mergeGeometries(lobes, false)!
  lobes.forEach((geometry) => geometry.dispose())
  return merged
}
