import * as THREE from 'three'

import {
  createDecorationCanvas,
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

/** Grey-brick coursing for the arcade facade, in the Canvas-texture convention. */
function createGreyBrickMaterial(ctx: DecorationModelCtx): THREE.MeshStandardMaterial {
  const size = 64
  const g = createDecorationCanvas(size, size)
  if (!g) return solidMaterial(ctx, 0x8d8880)
  g.fillStyle = '#9a948a'
  g.fillRect(0, 0, size, size)
  g.strokeStyle = 'rgba(70,66,60,0.5)'
  g.lineWidth = 1.2
  const rowH = size / 8
  for (let row = 0; row < 8; row++) {
    const y = row * rowH
    const offset = row % 2 === 0 ? 0 : size / 8
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(size, y)
    g.stroke()
    for (let x = -offset; x < size; x += size / 4) {
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x, y + rowH)
      g.stroke()
    }
  }
  const tex = new THREE.CanvasTexture(g.canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(2, 1.5)
  ctx.textures.push(tex)
  return trackMaterial(ctx, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }))
}

function buildArcadeFacade(): DecorationModelInstance {
  const ctx = createDecorationModelCtx()
  const group = new THREE.Group()
  group.name = 'Guangzhou Arcade Facade'

  const brick = createGreyBrickMaterial(ctx)
  addMesh(ctx, group, new THREE.BoxGeometry(3.4, 3.0, 0.5), brick, [0, 1.5, 0])
  const vermillion = solidMaterial(ctx, 0xb23a2f)
  for (const x of [-1.15, 0, 1.15]) {
    addMesh(ctx, group, new THREE.BoxGeometry(0.55, 1.1, 0.1), vermillion, [x, 1.9, 0.26])
  }
  const colonnade = solidMaterial(ctx, 0xcfc8ba)
  for (const x of [-1.5, -0.5, 0.5, 1.5]) {
    addMesh(ctx, group, new THREE.CylinderGeometry(0.14, 0.14, 1.3, 10), colonnade, [x, 0.65, 0.4])
  }
  addMesh(
    ctx,
    group,
    new THREE.BoxGeometry(3.6, 0.16, 0.7),
    solidMaterial(ctx, 0xa8321f),
    [0, 1.36, 0.35],
  )
  const roof = addMesh(
    ctx,
    group,
    new THREE.BoxGeometry(3.7, 0.2, 0.9),
    solidMaterial(ctx, 0x3a3530),
    [0, 3.1, 0],
  )
  roof.rotation.z = 0.02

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

const buildLycheeTree = staticModel('Guangzhou Lychee Tree', (ctx, group) => {
  const bark = solidMaterial(ctx, 0x6b4a30)
  addMesh(ctx, group, new THREE.CylinderGeometry(0.14, 0.2, 1.8, 8), bark, [0, 0.9, 0])
  const canopy = solidMaterial(ctx, 0x4f7d43, { roughness: 0.85 })
  const leaf = addMesh(ctx, group, new THREE.SphereGeometry(0.75, 10, 8), canopy, [0, 2.15, 0])
  leaf.scale.set(1, 0.85, 1)
  const fruit = solidMaterial(ctx, 0xc23b3b)
  for (const [x, y, z] of [
    [0.35, 2.0, 0.3],
    [-0.3, 2.3, 0.2],
    [0.1, 1.9, -0.35],
    [-0.4, 2.05, -0.15],
  ] as const) {
    addMesh(ctx, group, new THREE.SphereGeometry(0.09, 6, 5), fruit, [x, y, z])
  }
})

function buildKoiPond(): DecorationModelInstance {
  const ctx = createDecorationModelCtx()
  const group = new THREE.Group()
  group.name = 'Guangzhou Koi Pond'

  const stone = solidMaterial(ctx, 0xb3aa96)
  addMesh(ctx, group, new THREE.CylinderGeometry(1.35, 1.5, 0.3, 20), stone, [0, 0.15, 0])
  const waterMat = trackMaterial(
    ctx,
    new THREE.MeshStandardMaterial({
      color: 0x3d8c78,
      roughness: 0.2,
      transparent: true,
      opacity: 0.85,
    }),
  )
  const water = addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(1.1, 1.1, 0.06, 20),
    waterMat,
    [0, 0.33, 0],
  )

  const koiFish: THREE.Group[] = []
  const koiColors = [0xe8622f, 0xf2a53c, 0xefe6d8]
  for (let i = 0; i < 3; i++) {
    const koi = new THREE.Group()
    const bodyMat = solidMaterial(ctx, koiColors[i % koiColors.length]!, { roughness: 0.4 })
    const body = addMesh(ctx, koi, new THREE.SphereGeometry(0.18, 8, 6), bodyMat, [0, 0, 0])
    body.scale.set(1, 0.5, 2)
    addMesh(
      ctx,
      koi,
      new THREE.ConeGeometry(0.12, 0.2, 6),
      bodyMat,
      [0, 0, 0.32],
      [Math.PI / 2, 0, 0],
    )
    const angle = (i / 3) * Math.PI * 2
    koi.position.set(Math.cos(angle) * 0.5, 0.37, Math.sin(angle) * 0.5)
    koi.rotation.y = angle
    group.add(koi)
    koiFish.push(koi)
  }

  const disposed = { value: false }
  return {
    group,
    dispose() {
      if (disposed.value) return
      disposed.value = true
      disposeDecorationModelCtx(ctx)
    },
    update(elapsedGameSeconds) {
      water.scale.setScalar(1 + Math.sin(elapsedGameSeconds * 1.4) * 0.015)
      waterMat.opacity = 0.78 + Math.sin(elapsedGameSeconds * 1.4) * 0.06
      koiFish.forEach((koi, index) => {
        const angle = (index / koiFish.length) * Math.PI * 2 + elapsedGameSeconds * 0.5
        koi.position.set(Math.cos(angle) * 0.5, 0.37, Math.sin(angle) * 0.5)
        koi.rotation.y = angle + Math.PI / 2
      })
    },
  }
}

const buildDragonBoatDisplayStand = staticModel(
  'Guangzhou Dragon Boat Display Stand',
  (ctx, group) => {
    const wood = solidMaterial(ctx, 0x6b4a30)
    addMesh(ctx, group, new THREE.BoxGeometry(2.1, 0.3, 0.7), wood, [0, 0.35, 0])
    for (const x of [-0.7, 0.7]) {
      addMesh(ctx, group, new THREE.CylinderGeometry(0.05, 0.05, 0.4, 8), wood, [x, 0.5, 0])
    }
    const hullMat = solidMaterial(ctx, 0xb23a2f, { metalness: 0.15, roughness: 0.4 })
    const goldMat = solidMaterial(ctx, 0xd9a840, { metalness: 0.5, roughness: 0.3 })
    const hull = addMesh(
      ctx,
      group,
      new THREE.CylinderGeometry(0.14, 0.1, 1.7, 10),
      hullMat,
      [0, 0.72, 0],
    )
    hull.rotation.z = Math.PI / 2
    addMesh(
      ctx,
      group,
      new THREE.ConeGeometry(0.16, 0.5, 8),
      goldMat,
      [0.9, 0.72, 0],
      [0, 0, -Math.PI / 2],
    )
    addMesh(
      ctx,
      group,
      new THREE.ConeGeometry(0.14, 0.4, 8),
      goldMat,
      [-0.9, 0.72, 0],
      [0, 0, Math.PI / 2],
    )
    addMesh(ctx, group, new THREE.BoxGeometry(0.3, 0.06, 0.16), goldMat, [0, 0.42, 0.5])
  },
)

const buildStoneArchBridge = staticModel('Guangzhou Stone Arch Bridge', (ctx, group) => {
  const stone = solidMaterial(ctx, 0xafa896)
  const arch = addMesh(
    ctx,
    group,
    new THREE.TorusGeometry(0.85, 0.14, 8, 20, Math.PI),
    stone,
    [0, 0.5, 0],
    [0, 0, 0],
  )
  arch.rotation.z = Math.PI
  addMesh(ctx, group, new THREE.BoxGeometry(2.0, 0.16, 0.7), stone, [0, 0.9, 0])
  for (const x of [-0.9, 0.9]) {
    for (const z of [-0.3, 0.3]) {
      addMesh(ctx, group, new THREE.CylinderGeometry(0.04, 0.04, 0.3, 6), stone, [x, 1.06, z])
    }
  }
})

const buildBrickPlanter = staticModel('Guangzhou Brick Planter', (ctx, group) => {
  const brick = solidMaterial(ctx, 0x8d5c47)
  addMesh(ctx, group, new THREE.BoxGeometry(1.2, 0.5, 1.2), brick, [0, 0.25, 0])
  const soil = solidMaterial(ctx, 0x4a3626)
  addMesh(ctx, group, new THREE.CylinderGeometry(0.5, 0.5, 0.1, 12), soil, [0, 0.53, 0])
  const flower = solidMaterial(ctx, 0xd94f3d)
  for (const [x, z] of [
    [0.2, 0.2],
    [-0.2, -0.15],
    [-0.1, 0.25],
  ] as const) {
    addMesh(ctx, group, new THREE.SphereGeometry(0.14, 7, 5), flower, [x, 0.68, z])
  }
})

export const GUANGZHOU_WATER_TOWN_DECORATION_MODELS: Record<string, DecorationModelBuilder> = {
  'guangzhou-arcade-facade': buildArcadeFacade,
  'guangzhou-lychee-tree': buildLycheeTree,
  'guangzhou-koi-pond': buildKoiPond,
  'guangzhou-dragon-boat-display-stand': buildDragonBoatDisplayStand,
  'guangzhou-stone-arch-bridge': buildStoneArchBridge,
  'guangzhou-brick-planter': buildBrickPlanter,
}
