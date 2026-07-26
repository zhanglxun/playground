import * as THREE from 'three'

import {
  createDecorationModelCtx,
  disposeDecorationModelCtx,
  trackGeometry,
  trackMaterial,
  type DecorationModelCtx,
} from './DecorationModelCtx'
import type { DecorationModelBuilder } from './decorationModelRegistry'

function addMesh(
  ctx: DecorationModelCtx,
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.MeshStandardMaterial,
  position: readonly [number, number, number],
  rotation?: readonly [number, number, number],
): THREE.Mesh {
  trackGeometry(ctx, geometry)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(...position)
  if (rotation) mesh.rotation.set(...rotation)
  mesh.castShadow = true
  parent.add(mesh)
  return mesh
}

function solidMaterial(
  ctx: DecorationModelCtx,
  color: number,
  extra?: Partial<THREE.MeshStandardMaterialParameters>,
) {
  return trackMaterial(ctx, new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra }))
}

function staticModel(
  name: string,
  build: (ctx: DecorationModelCtx, group: THREE.Group) => void,
): DecorationModelBuilder {
  return () => {
    const ctx = createDecorationModelCtx()
    const group = new THREE.Group()
    group.name = name
    build(ctx, group)
    const disposed = { value: false }
    return {
      group,
      dispose() {
        if (disposed.value) return
        disposed.value = true
        disposeDecorationModelCtx(ctx)
      },
    }
  }
}

/** Focal: a koala silhouette hugging a slim eucalyptus trunk. */
const buildKoalaTreeHug = staticModel('Sydney Koala Tree Hug', (ctx, group) => {
  const bark = solidMaterial(ctx, 0x8a6a4a, { roughness: 0.9 })
  addMesh(ctx, group, new THREE.CylinderGeometry(0.18, 0.24, 3.0, 10), bark, [0, 1.5, 0])
  const canopy = solidMaterial(ctx, 0x6f9a5a, { roughness: 0.85 })
  const leaf1 = addMesh(ctx, group, new THREE.SphereGeometry(0.85, 10, 8), canopy, [0.3, 3.1, 0])
  leaf1.scale.set(1, 0.7, 1)
  const leaf2 = addMesh(ctx, group, new THREE.SphereGeometry(0.6, 9, 7), canopy, [-0.5, 2.7, 0.3])
  leaf2.scale.set(1, 0.65, 1)

  const koala = new THREE.Group()
  koala.name = 'Koala'
  const grey = solidMaterial(ctx, 0xa8a8a0, { roughness: 0.95 })
  const earGrey = solidMaterial(ctx, 0xdedbd2, { roughness: 0.95 })
  const body = addMesh(ctx, koala, new THREE.SphereGeometry(0.34, 12, 10), grey, [0, 0, 0.24])
  body.scale.set(1, 1.2, 0.85)
  const head = addMesh(ctx, koala, new THREE.SphereGeometry(0.22, 10, 8), grey, [0, 0.42, 0.32])
  head.scale.set(1, 0.9, 0.95)
  for (const x of [-0.16, 0.16]) {
    addMesh(ctx, koala, new THREE.SphereGeometry(0.1, 8, 6), earGrey, [x, 0.58, 0.28])
  }
  for (const x of [-0.22, 0.22]) {
    const arm = addMesh(
      ctx,
      koala,
      new THREE.CylinderGeometry(0.06, 0.06, 0.4, 6),
      grey,
      [x, 0.1, 0.05],
      [0, 0, x > 0 ? -0.6 : 0.6],
    )
    arm.name = 'koala-arm'
  }
  koala.position.set(0, 1.65, 0.2)
  group.add(koala)
})

const buildKangarooFence = staticModel('Sydney Kangaroo Enclosure Fence', (ctx, group) => {
  const wood = solidMaterial(ctx, 0x8a6a45)
  for (const x of [-0.85, -0.28, 0.28, 0.85]) {
    addMesh(ctx, group, new THREE.CylinderGeometry(0.06, 0.06, 0.9, 8), wood, [x, 0.45, 0])
  }
  addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.05, 0.05, 1.9, 8),
    wood,
    [0, 0.65, 0],
    [0, 0, Math.PI / 2],
  )
  addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.05, 0.05, 1.9, 8),
    wood,
    [0, 0.3, 0],
    [0, 0, Math.PI / 2],
  )

  const roo = new THREE.Group()
  roo.name = 'Kangaroo'
  const tan = solidMaterial(ctx, 0xb98a5c, { roughness: 0.85 })
  const body = addMesh(ctx, roo, new THREE.SphereGeometry(0.22, 10, 8), tan, [0, 0.4, 0])
  body.scale.set(0.8, 1.3, 1)
  addMesh(ctx, roo, new THREE.SphereGeometry(0.13, 8, 6), tan, [0, 0.72, 0.08])
  addMesh(ctx, roo, new THREE.ConeGeometry(0.08, 0.55, 6), tan, [0, 0.15, -0.3], [1.1, 0, 0])
  roo.position.set(0.15, 0, 0.55)
  group.add(roo)
})

/** eucalyptus grove, echoing the theme's background vegetation but a standalone buildable clump */
const buildEucalyptusGrove = staticModel('Sydney Eucalyptus Grove', (ctx, group) => {
  const bark = solidMaterial(ctx, 0x9c7a54)
  const canopy = solidMaterial(ctx, 0x7fa568, { roughness: 0.85 })
  const positions: readonly [number, number, number][] = [
    [-0.5, 0, 0],
    [0.4, 0, 0.2],
    [0, 0, -0.4],
  ]
  for (const [x, , z] of positions) {
    const height = 2.4 + Math.abs(x) * 0.4
    addMesh(ctx, group, new THREE.CylinderGeometry(0.12, 0.16, height, 8), bark, [x, height / 2, z])
    const leaf = addMesh(ctx, group, new THREE.SphereGeometry(0.55, 8, 6), canopy, [
      x,
      height + 0.3,
      z,
    ])
    leaf.scale.set(1, 0.6, 1)
  }
})

const buildBarkHut = staticModel('Sydney Bark Hut', (ctx, group) => {
  const bark = solidMaterial(ctx, 0x7a5c3c, { roughness: 0.95 })
  addMesh(ctx, group, new THREE.CylinderGeometry(0.85, 0.95, 1.2, 8), bark, [0, 0.6, 0])
  const roof = addMesh(
    ctx,
    group,
    new THREE.ConeGeometry(1.05, 0.9, 8),
    solidMaterial(ctx, 0x5c4429),
    [0, 1.6, 0],
  )
  roof.rotation.y = Math.PI / 8
  addMesh(
    ctx,
    group,
    new THREE.BoxGeometry(0.5, 0.7, 0.08),
    solidMaterial(ctx, 0x2b2016),
    [0, 0.4, 0.9],
  )
})

const buildPicnicShadeSail = staticModel('Sydney Picnic Shade Sail', (ctx, group) => {
  const pole = solidMaterial(ctx, 0x546a5c, { metalness: 0.2, roughness: 0.6 })
  for (const [x, z] of [
    [-0.8, -0.6],
    [0.8, -0.6],
    [0, 0.8],
  ] as const) {
    addMesh(ctx, group, new THREE.CylinderGeometry(0.05, 0.05, 2.0, 8), pole, [x, 1.0, z])
  }
  const sailMat = trackMaterial(
    ctx,
    new THREE.MeshStandardMaterial({ color: 0xe8c65a, roughness: 0.7, side: THREE.DoubleSide }),
  )
  const sail = addMesh(ctx, group, new THREE.CircleGeometry(1.1, 3), sailMat, [0, 1.9, -0.1])
  sail.rotation.x = -Math.PI / 2.4
})

export const SYDNEY_BUSH_DECORATION_MODELS: Record<string, DecorationModelBuilder> = {
  'sydney-koala-tree-hug': buildKoalaTreeHug,
  'sydney-kangaroo-fence': buildKangarooFence,
  'sydney-eucalyptus-grove': buildEucalyptusGrove,
  'sydney-bark-hut': buildBarkHut,
  'sydney-picnic-shade-sail': buildPicnicShadeSail,
}
