import * as THREE from 'three'
import { LowPolyModelContext, type Vec3 } from '../shared/lowPolyModelContext'

type Component = { prop: number; position: Vec3; scale: Vec3; rotation?: Vec3; color: number }

/** Three shared draws for flagged buoys and a corked bottle; no collectible/gameplay state. */
export function createCoveFloatingProps(
  ctx: LowPolyModelContext,
  options: { origins?: readonly Vec3[]; scale?: number } = {},
): {
  root: THREE.Group
  update: (elapsed: number) => void
} {
  const root = new THREE.Group()
  root.name = 'Flagged channel buoys and drifting corked bottle'
  const origins: readonly Vec3[] = options.origins ?? [
    [12.5, 0, 13],
    [16.5, 0, 10],
    [-23, 0, -19],
    [1, -0.02, 23],
  ]
  const rocks: Component[] = [],
    cylinders: Component[] = [],
    flags: Component[] = []
  for (let prop = 0; prop < 3; prop++) {
    rocks.push({ prop, position: [0, -0.05, 0], scale: [0.43, 0.32, 0.43], color: 0xe89569 })
    cylinders.push({ prop, position: [0, 0.58, 0], scale: [0.025, 1.18, 0.025], color: 0x725844 })
    flags.push({ prop, position: [0, 0.89, 0], scale: [0.49, 0.29, 1], color: 0xf4d77a })
  }
  // Cylinder axis is the bottle axis. Leaning in update exposes the neck, cork and pale label.
  if (origins.length > 3)
    cylinders.push(
      { prop: 3, position: [0, 0, 0], scale: [0.14, 0.53, 0.14], color: 0x8bc3b2 },
      { prop: 3, position: [0, 0.34, 0], scale: [0.069, 0.19, 0.069], color: 0x9fd0b9 },
      { prop: 3, position: [0, 0.455, 0], scale: [0.072, 0.085, 0.072], color: 0xb18a57 },
      { prop: 3, position: [0, -0.02, 0], scale: [0.143, 0.21, 0.143], color: 0xe1d8af },
    )
  const flag = ctx.geometry(new THREE.BufferGeometry())
  flag.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0, -1, 0.35, 0.12, 0, 1, 0], 3),
  )
  flag.computeVertexNormals()
  const batches = [
    { entries: rocks, mesh: new THREE.InstancedMesh(ctx.sphere, ctx.solid, rocks.length) },
    {
      entries: cylinders,
      mesh: new THREE.InstancedMesh(ctx.cylinder, ctx.solid, cylinders.length),
    },
    { entries: flags, mesh: new THREE.InstancedMesh(flag, ctx.foliage, flags.length) },
  ]
  const local = new THREE.Matrix4(),
    parent = new THREE.Matrix4(),
    matrix = new THREE.Matrix4()
  const quaternion = new THREE.Quaternion(),
    euler = new THREE.Euler(),
    position = new THREE.Vector3(),
    scale = new THREE.Vector3()
  for (const { entries, mesh } of batches) {
    entries.forEach((entry, i) => mesh.setColorAt(i, new THREE.Color(entry.color)))
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    root.add(mesh)
  }
  const update = (elapsed: number): void => {
    const t = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0
    for (const { entries, mesh } of batches) {
      entries.forEach((entry, i) => {
        const origin = origins[entry.prop]!
        const phase = t * 0.9 + entry.prop * 1.7
        const bottle = entry.prop === 3
        position.set(
          origin[0] + (bottle ? Math.sin(t * 0.13) * 0.55 : 0),
          origin[1] + Math.sin(phase) * 0.055,
          origin[2] + (bottle ? Math.cos(t * 0.11) * 0.35 : 0),
        )
        quaternion.setFromEuler(
          euler.set(
            Math.sin(phase * 0.8) * 0.045,
            bottle ? 0.65 : -0.35,
            (bottle ? 1.05 : 0) + Math.cos(phase) * 0.055,
          ),
        )
        parent.compose(position, quaternion, scale.setScalar(options.scale ?? 1))
        local.compose(
          position.set(...entry.position),
          quaternion.setFromEuler(euler.set(...(entry.rotation ?? [0, 0, 0]))),
          scale.set(...entry.scale),
        )
        mesh.setMatrixAt(i, matrix.multiplyMatrices(parent, local))
      })
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }
  update(0)
  return { root, update }
}
