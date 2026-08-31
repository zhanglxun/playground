import * as THREE from 'three'

import {
  createDecorationModelCtx,
  disposeDecorationModelCtx,
  trackGeometry,
  trackMaterial,
  type DecorationModelCtx,
} from './DecorationModelCtx'
import type { DecorationModelBuilder, DecorationModelInstance } from './decorationModelRegistry'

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

/** Focal: a striped market tent canopy over a small goods counter. */
const buildMarketTent = staticModel('Egypt Market Tent', (ctx, group) => {
  const stripeA = solidMaterial(ctx, 0xc9432f)
  const stripeB = solidMaterial(ctx, 0xefe6d8)
  const canopy = new THREE.Group()
  for (let i = 0; i < 6; i++) {
    const angleStart = (i / 6) * Math.PI * 2
    const wedge = new THREE.Mesh(
      new THREE.ConeGeometry(1.15, 1.45, 6, 1, false, angleStart, Math.PI / 3),
      i % 2 === 0 ? stripeA : stripeB,
    )
    trackGeometry(ctx, wedge.geometry)
    wedge.position.y = 2.35
    wedge.castShadow = true
    canopy.add(wedge)
  }
  group.add(canopy)
  const pole = solidMaterial(ctx, 0x6b4a30)
  addMesh(ctx, group, new THREE.CylinderGeometry(0.07, 0.07, 2.2, 6), pole, [0, 1.1, 0])
  const counter = solidMaterial(ctx, 0x8a6a45)
  addMesh(ctx, group, new THREE.BoxGeometry(1.45, 0.55, 0.55), counter, [0, 0.375, 0.58])
  const goods = solidMaterial(ctx, 0xe0a63c)
  for (const x of [-0.45, 0, 0.45]) {
    addMesh(ctx, group, new THREE.SphereGeometry(0.12, 6, 5), goods, [x, 0.7, 0.58])
  }
})

/** Focal: an oasis well with a rope/bucket frame and rippling water surface. */
function buildWell(): DecorationModelInstance {
  const ctx = createDecorationModelCtx()
  const group = new THREE.Group()
  group.name = 'Egypt Well'

  const stone = solidMaterial(ctx, 0xb3aa96)
  addMesh(ctx, group, new THREE.CylinderGeometry(0.55, 0.6, 0.7, 14), stone, [0, 0.35, 0])
  const waterMat = trackMaterial(
    ctx,
    new THREE.MeshStandardMaterial({
      color: 0x2f6f8f,
      roughness: 0.2,
      transparent: true,
      opacity: 0.85,
    }),
  )
  const water = addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.42, 0.42, 0.08, 14),
    waterMat,
    [0, 0.72, 0],
  )

  const wood = solidMaterial(ctx, 0x6b4a30)
  for (const x of [-0.5, 0.5]) {
    addMesh(ctx, group, new THREE.CylinderGeometry(0.06, 0.06, 1.4, 6), wood, [x, 1.1, 0])
  }
  addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.05, 0.05, 1.1, 6),
    wood,
    [0, 1.75, 0],
    [0, 0, Math.PI / 2],
  )
  addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.55, 0.55, 0.25, 4),
    solidMaterial(ctx, 0xa8613c),
    [0, 2.1, 0],
  )

  const bucketMat = solidMaterial(ctx, 0x4a3a28)
  const bucket = addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.1, 0.08, 0.16, 8),
    bucketMat,
    [0, 1.35, 0],
  )

  const disposed = { value: false }
  return {
    group,
    dispose() {
      if (disposed.value) return
      disposed.value = true
      disposeDecorationModelCtx(ctx)
    },
    update(elapsedGameSeconds) {
      water.scale.setScalar(1 + Math.sin(elapsedGameSeconds * 1.3) * 0.03)
      waterMat.opacity = 0.75 + Math.sin(elapsedGameSeconds * 1.3) * 0.08
      bucket.position.y = 1.35 + Math.sin(elapsedGameSeconds * 0.8) * 0.05
    },
  }
}

const buildCamelPost = staticModel('Egypt Camel Post', (ctx, group) => {
  const wood = solidMaterial(ctx, 0x6b4a30)
  addMesh(ctx, group, new THREE.CylinderGeometry(0.08, 0.1, 1.1, 8), wood, [0, 0.55, 0])
  const rope = solidMaterial(ctx, 0xe8e2d0)
  addMesh(
    ctx,
    group,
    new THREE.TorusGeometry(0.28, 0.03, 6, 14, Math.PI * 1.5),
    rope,
    [0, 0.85, 0],
    [Math.PI / 2, 0, 0],
  )
})

const buildSpiceStall = staticModel('Egypt Spice Stall', (ctx, group) => {
  const wood = solidMaterial(ctx, 0x8a6a45)
  addMesh(ctx, group, new THREE.BoxGeometry(0.9, 0.45, 0.5), wood, [0, 0.28, 0])
  const spiceColors = [0xd9432f, 0xe0a63c, 0x6f9a5a, 0xb23a2f]
  spiceColors.forEach((color, index) => {
    const sack = addMesh(
      ctx,
      group,
      new THREE.SphereGeometry(0.15, 8, 6),
      solidMaterial(ctx, color),
      [-0.3 + index * 0.2, 0.62, 0],
    )
    sack.scale.set(1, 0.85, 1)
  })
})

const buildStackedJars = staticModel('Egypt Stacked Jars', (ctx, group) => {
  const jarColors = [0xc9915a, 0xa8613c, 0xe0a63c]
  jarColors.forEach((color, index) => {
    const jarMat = solidMaterial(ctx, color)
    const height = 0.5 - index * 0.06
    addMesh(
      ctx,
      group,
      new THREE.CylinderGeometry(0.16 - index * 0.01, 0.2 - index * 0.01, height, 10),
      jarMat,
      [-0.3 + index * 0.3, height / 2, 0],
    )
  })
})

export const EGYPT_MARKET_OASIS_DECORATION_MODELS: Record<string, DecorationModelBuilder> = {
  'egypt-market-tent': buildMarketTent,
  'egypt-well': buildWell,
  'egypt-camel-post': buildCamelPost,
  'egypt-spice-stall': buildSpiceStall,
  'egypt-stacked-jars': buildStackedJars,
}
