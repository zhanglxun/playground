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
  const bark = solidMaterial(ctx, 0xb6a78a, { roughness: 0.95 })
  const barkShadow = solidMaterial(ctx, 0x776856, { roughness: 0.95 })
  const canopy = solidMaterial(ctx, 0x78966b, { roughness: 0.9 })
  const canopyDark = solidMaterial(ctx, 0x4f7357, { roughness: 0.9 })

  const trunk = addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.16, 0.24, 3.2, 8),
    bark,
    [0, 1.6, 0],
  )
  trunk.name = 'Eucalyptus trunk'
  // Root flares keep the otherwise narrow trunk anchored in the build-cell footprint.
  for (const [x, z, lean] of [
    [-0.13, 0.08, -0.86],
    [0.14, 0.06, 0.78],
    [0.03, -0.15, 0.18],
  ] as const) {
    const root = addMesh(
      ctx,
      group,
      new THREE.CylinderGeometry(0.035, 0.09, 0.42, 6),
      barkShadow,
      [x, 0.13, z],
      [lean, 0, x * 1.4],
    )
    root.name = 'eucalyptus-root-flare'
  }
  // A few low-poly forks make the trunk read as eucalyptus rather than a pole.
  for (const [x, y, z, lean] of [
    [-0.26, 2.45, 0.02, -0.52],
    [0.28, 2.68, -0.05, 0.56],
  ] as const) {
    addMesh(
      ctx,
      group,
      new THREE.CylinderGeometry(0.055, 0.09, 0.78, 6),
      barkShadow,
      [x, y, z],
      [0, 0, lean],
    )
  }
  for (const [x, z] of [
    [-0.1, 0.19],
    [0.11, -0.2],
    [0.17, 0.08],
  ] as const) {
    addMesh(ctx, group, new THREE.SphereGeometry(0.07, 6, 5), barkShadow, [x, 1.4, z])
  }
  const canopyClusters: readonly [number, number, number, number, THREE.MeshStandardMaterial][] = [
    [-0.33, 3.18, 0.08, 0.55, canopyDark],
    [0.3, 3.42, -0.06, 0.67, canopy],
    [0.01, 3.68, 0.05, 0.6, canopy],
    [0.49, 3.08, 0.06, 0.45, canopyDark],
  ]
  for (const [x, y, z, radius, material] of canopyClusters) {
    const leaves = addMesh(ctx, group, new THREE.SphereGeometry(radius, 8, 6), material, [x, y, z])
    leaves.scale.set(0.78, 0.56, 0.8)
  }

  const koala = new THREE.Group()
  koala.name = 'Koala'
  const grey = solidMaterial(ctx, 0xa8a8a0, { roughness: 0.95 })
  const earGrey = solidMaterial(ctx, 0xdedbd2, { roughness: 0.95 })
  const nose = solidMaterial(ctx, 0x24282a, { roughness: 0.8 })
  const body = addMesh(ctx, koala, new THREE.SphereGeometry(0.34, 12, 10), grey, [0, 0, 0.24])
  body.scale.set(1, 1.2, 0.85)
  body.name = 'koala-body'
  const head = addMesh(ctx, koala, new THREE.SphereGeometry(0.22, 10, 8), grey, [0, 0.42, 0.32])
  head.scale.set(1, 0.9, 0.95)
  head.name = 'koala-head'
  for (const x of [-0.16, 0.16]) {
    addMesh(ctx, koala, new THREE.SphereGeometry(0.1, 8, 6), earGrey, [x, 0.58, 0.28])
  }
  addMesh(ctx, koala, new THREE.SphereGeometry(0.055, 7, 5), nose, [0, 0.42, 0.51]).name =
    'koala-nose'
  for (const x of [-0.075, 0.075]) {
    const eye = addMesh(ctx, koala, new THREE.SphereGeometry(0.025, 6, 5), nose, [x, 0.47, 0.5])
    eye.name = 'koala-eye'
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
  const tail = addMesh(ctx, koala, new THREE.SphereGeometry(0.12, 8, 6), grey, [0, -0.3, 0.1])
  tail.scale.set(0.7, 1.1, 0.7)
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
  const bark = solidMaterial(ctx, 0xb3a48a, { roughness: 0.95 })
  const barkShadow = solidMaterial(ctx, 0x706858, { roughness: 0.95 })
  const foliage = solidMaterial(ctx, 0x78966b, { roughness: 0.9 })
  const foliageDark = solidMaterial(ctx, 0x4d7052, { roughness: 0.9 })
  const leafLitter = solidMaterial(ctx, 0x9f8a5d, { roughness: 1 })
  const stone = solidMaterial(ctx, 0x8d8b7c, { roughness: 1 })
  const trees: readonly [number, number, number, number, number][] = [
    [-0.58, 0, 0.1, 2.65, -0.09],
    [0.47, 0, 0.24, 3.15, 0.12],
    [0.04, 0, -0.48, 2.35, -0.05],
  ]
  for (const [x, , z, height, lean] of trees) {
    const trunk = addMesh(
      ctx,
      group,
      new THREE.CylinderGeometry(0.1, 0.17, height, 7),
      bark,
      [x, height / 2, z],
      [0, 0, lean],
    )
    trunk.name = 'eucalyptus-trunk'
    for (const [branchX, branchY, lean] of [
      [x - 0.16, height * 0.72, -0.58],
      [x + 0.15, height * 0.83, 0.52],
    ] as const) {
      addMesh(
        ctx,
        group,
        new THREE.CylinderGeometry(0.04, 0.07, 0.58, 6),
        barkShadow,
        [branchX, branchY, z],
        [0, 0, lean],
      )
    }
    for (const [leafX, leafY, leafZ, radius, material] of [
      [x - 0.22, height + 0.04, z + 0.04, 0.42, foliageDark],
      [x + 0.22, height + 0.27, z - 0.04, 0.49, foliage],
      [x, height + 0.54, z + 0.02, 0.46, foliage],
    ] as const) {
      const leaves = addMesh(ctx, group, new THREE.SphereGeometry(radius, 7, 5), material, [
        leafX,
        leafY,
        leafZ,
      ])
      leaves.name = 'eucalyptus-foliage'
      leaves.scale.set(0.74, 0.58, 0.78)
    }
  }
  for (const [x, z, scale] of [
    [-0.95, -0.4, 0.22],
    [0.83, -0.47, 0.17],
    [0.73, 0.58, 0.14],
  ] as const) {
    const rock = addMesh(ctx, group, new THREE.DodecahedronGeometry(scale, 0), stone, [
      x,
      scale * 0.55,
      z,
    ])
    rock.name = 'grove-ground-rock'
  }
  // Sparse ochre leaf blocks avoid a bare base while keeping the grove's silhouette low-poly.
  for (const [x, z, rotation] of [
    [-0.78, 0.56, 0.2],
    [-0.12, 0.48, -0.42],
    [0.36, -0.22, 0.62],
    [0.76, 0.1, -0.15],
  ] as const) {
    const leaves = addMesh(
      ctx,
      group,
      new THREE.DodecahedronGeometry(0.16, 0),
      leafLitter,
      [x, 0.025, z],
      [0, rotation, 0],
    )
    leaves.name = 'grove-leaf-litter'
    leaves.scale.set(1.5, 0.16, 0.75)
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
  const wood = solidMaterial(ctx, 0x9e7048, { roughness: 0.9 })
  const sailMat = solidMaterial(ctx, 0xe8c65a, { roughness: 0.82, side: THREE.DoubleSide })
  const groundMat = solidMaterial(ctx, 0xc56a4a, { roughness: 0.96 })
  const footing = solidMaterial(ctx, 0x6d7168, { roughness: 1 })
  const mat = addMesh(
    ctx,
    group,
    new THREE.BoxGeometry(1.9, 0.045, 1.45),
    groundMat,
    [0, 0.02, 0.08],
  )
  mat.name = 'picnic-ground-mat'
  const polePositions: readonly [number, number, number][] = [
    [-0.95, 2.25, -0.7],
    [0.95, 2.05, -0.7],
    [0, 2.45, 0.95],
  ]
  for (const [x, height, z] of polePositions) {
    const post = addMesh(ctx, group, new THREE.CylinderGeometry(0.045, 0.065, height, 8), pole, [
      x,
      height / 2,
      z,
    ])
    post.name = 'shade-sail-post'
    const base = addMesh(ctx, group, new THREE.CylinderGeometry(0.12, 0.15, 0.06, 6), footing, [
      x,
      0.03,
      z,
    ])
    base.name = 'shade-sail-footing'
    const collar = addMesh(ctx, group, new THREE.CylinderGeometry(0.075, 0.075, 0.09, 8), footing, [
      x,
      height - 0.045,
      z,
    ])
    collar.name = 'shade-sail-collar'
  }

  // Three facets meet at a low centre point, giving an opaque fabric canopy a readable tensioned silhouette.
  const sailGeometry = new THREE.BufferGeometry()
  sailGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -0.95, 2.25, -0.7, 0.95, 2.05, -0.7, 0, 1.85, -0.12, 0.95, 2.05, -0.7, 0, 2.45, 0.95, 0,
        1.85, -0.12, 0, 2.45, 0.95, -0.95, 2.25, -0.7, 0, 1.85, -0.12,
      ],
      3,
    ),
  )
  sailGeometry.computeVertexNormals()
  const sail = addMesh(ctx, group, sailGeometry, sailMat, [0, 0, 0])
  sail.name = 'tensioned-shade-sail'

  const table = new THREE.Group()
  table.name = 'Picnic table'
  addMesh(ctx, table, new THREE.BoxGeometry(1.05, 0.1, 0.46), wood, [0, 0.72, 0.04])
  for (const z of [-0.42, 0.5]) {
    addMesh(ctx, table, new THREE.BoxGeometry(1.2, 0.09, 0.22), wood, [0, 0.46, z])
  }
  for (const x of [-0.42, 0.42]) {
    addMesh(
      ctx,
      table,
      new THREE.CylinderGeometry(0.045, 0.06, 0.74, 6),
      pole,
      [x, 0.37, 0.04],
      [0, 0, x * 0.18],
    )
  }
  const basket = addMesh(
    ctx,
    table,
    new THREE.BoxGeometry(0.26, 0.18, 0.2),
    wood,
    [0.24, 0.88, 0.04],
  )
  basket.name = 'picnic-basket'
  group.add(table)
})

export const SYDNEY_BUSH_DECORATION_MODELS: Record<string, DecorationModelBuilder> = {
  'sydney-koala-tree-hug': buildKoalaTreeHug,
  'sydney-kangaroo-fence': buildKangarooFence,
  'sydney-eucalyptus-grove': buildEucalyptusGrove,
  'sydney-bark-hut': buildBarkHut,
  'sydney-picnic-shade-sail': buildPicnicShadeSail,
}
