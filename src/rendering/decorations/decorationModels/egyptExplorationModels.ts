import * as THREE from 'three'

import {
  createDecorationCanvas,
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

/** Carved hieroglyph column texture, in the Canvas-texture convention. */
function createHieroglyphMaterial(ctx: DecorationModelCtx): THREE.MeshStandardMaterial {
  const size = 64
  const g = createDecorationCanvas(size, size)
  if (!g) return solidMaterial(ctx, 0xd9b877)
  g.fillStyle = '#dcbb7c'
  g.fillRect(0, 0, size, size)
  g.fillStyle = 'rgba(120,92,52,0.55)'
  const symbolTypes = [
    () => g.fillRect(20, 6, 24, 6),
    () => g.fillRect(24, 6, 6, 20),
    () => {
      g.beginPath()
      g.arc(32, 16, 8, 0, Math.PI * 2)
      g.fill()
    },
  ]
  for (let row = 0; row < 8; row++) {
    const symbol = symbolTypes[row % symbolTypes.length]!
    g.save()
    g.translate(0, row * (size / 8))
    symbol()
    g.restore()
  }
  const tex = new THREE.CanvasTexture(g.canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(4, 1)
  ctx.textures.push(tex)
  return trackMaterial(ctx, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }))
}

/** Focal: a tapering four-sided obelisk shaft with a golden pyramidion cap. */
const buildObelisk = staticModel('Egypt Obelisk', (ctx, group) => {
  const base = solidMaterial(ctx, 0xc9a465)
  addMesh(ctx, group, new THREE.BoxGeometry(0.75, 0.3, 0.75), base, [0, 0.15, 0])
  const glyphMat = createHieroglyphMaterial(ctx)
  addMesh(ctx, group, new THREE.CylinderGeometry(0.16, 0.28, 2.6, 4), glyphMat, [0, 1.6, 0])
  const gold = solidMaterial(ctx, 0xe8c96a, { metalness: 0.35, roughness: 0.35 })
  addMesh(ctx, group, new THREE.ConeGeometry(0.22, 0.4, 4), gold, [0, 3.1, 0])
})

/** Focal: a compact sphinx replica on a museum-style display pedestal + plaque. */
const buildMiniSphinxStatue = staticModel('Egypt Mini Sphinx Statue', (ctx, group) => {
  const pedestal = solidMaterial(ctx, 0xb3aa96)
  addMesh(ctx, group, new THREE.BoxGeometry(2.0, 0.4, 1.1), pedestal, [0, 0.2, 0])
  const stone = solidMaterial(ctx, 0xcfa96e)
  addMesh(ctx, group, new THREE.BoxGeometry(1.5, 0.55, 0.6), stone, [0.1, 0.68, 0])
  addMesh(ctx, group, new THREE.BoxGeometry(0.42, 0.6, 0.55), stone, [-0.55, 0.72, 0])
  const head = addMesh(ctx, group, new THREE.SphereGeometry(0.26, 10, 8), stone, [-0.6, 1.1, 0])
  head.scale.set(0.85, 1, 0.85)
  const nemes = solidMaterial(ctx, 0x2f5f8c, { roughness: 0.5 })
  addMesh(ctx, group, new THREE.CylinderGeometry(0.3, 0.24, 0.3, 10), nemes, [-0.6, 1.22, 0])
  for (const z of [-0.24, 0.24]) {
    addMesh(ctx, group, new THREE.BoxGeometry(0.18, 0.5, 0.14), nemes, [-0.42, 0.85, z])
  }
  const plaque = solidMaterial(ctx, 0x6b4a30)
  addMesh(ctx, group, new THREE.BoxGeometry(0.5, 0.35, 0.06), plaque, [0.9, 0.55, 0.62])
})

const buildPalmOasisCluster = staticModel('Egypt Palm Oasis Cluster', (ctx, group) => {
  const trunk = solidMaterial(ctx, 0x8a6a45)
  const frond = solidMaterial(ctx, 0x5f8a4f, { roughness: 0.85 })
  const positions: readonly [number, number, number][] = [
    [-0.4, 0, 0.1],
    [0.35, 0, -0.15],
  ]
  for (const [x, , z] of positions) {
    const height = 2.2
    addMesh(ctx, group, new THREE.CylinderGeometry(0.1, 0.16, height, 7), trunk, [x, height / 2, z])
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2
      addMesh(
        ctx,
        group,
        new THREE.ConeGeometry(0.28, 1.5, 4),
        frond,
        [x + Math.cos(angle) * 0.4, height + 0.1, z + Math.sin(angle) * 0.4],
        [0, -angle, Math.PI / 2],
      )
    }
  }
  addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.5, 0.55, 0.1, 12),
    solidMaterial(ctx, 0x3d8c9c, {
      transparent: true,
      opacity: 0.8,
    }),
    [0, 0.05, 0],
  )
})

const buildCamelStatue = staticModel('Egypt Camel Statue', (ctx, group) => {
  const stone = solidMaterial(ctx, 0xa89a80, { roughness: 0.9 })
  addMesh(
    ctx,
    group,
    new THREE.BoxGeometry(1.0, 0.1, 0.5),
    solidMaterial(ctx, 0xb3aa96),
    [0, 0.05, 0],
  )
  addMesh(ctx, group, new THREE.BoxGeometry(0.85, 0.42, 0.35), stone, [0, 0.55, 0])
  const hump = addMesh(ctx, group, new THREE.SphereGeometry(0.24, 8, 6), stone, [0, 0.82, 0])
  hump.scale.set(0.8, 1, 0.8)
  addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.08, 0.12, 0.55, 6),
    stone,
    [0.42, 0.82, 0],
    [0, 0, -0.7],
  )
  addMesh(ctx, group, new THREE.BoxGeometry(0.24, 0.15, 0.15), stone, [0.72, 1.08, 0])
  for (const [x, z] of [
    [-0.3, -0.14],
    [-0.3, 0.14],
    [0.3, -0.14],
    [0.3, 0.14],
  ] as const) {
    addMesh(ctx, group, new THREE.CylinderGeometry(0.05, 0.05, 0.5, 6), stone, [x, 0.28, z])
  }
})

const buildHieroglyphStele = staticModel('Egypt Hieroglyph Stele', (ctx, group) => {
  const base = solidMaterial(ctx, 0xc9a465)
  addMesh(ctx, group, new THREE.BoxGeometry(0.85, 0.18, 0.42), base, [0, 0.09, 0])
  const glyphMat = createHieroglyphMaterial(ctx)
  addMesh(ctx, group, new THREE.BoxGeometry(1.05, 2.0, 0.26), glyphMat, [0, 1.18, 0])
  const top = addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.525, 0.525, 0.26, 16, 1, false, 0, Math.PI),
    glyphMat,
    [0, 2.18, 0],
  )
  top.rotation.x = Math.PI / 2
})

export const EGYPT_EXPLORATION_DECORATION_MODELS: Record<string, DecorationModelBuilder> = {
  'egypt-obelisk': buildObelisk,
  'egypt-mini-sphinx-statue': buildMiniSphinxStatue,
  'egypt-palm-oasis-cluster': buildPalmOasisCluster,
  'egypt-camel-statue': buildCamelStatue,
  'egypt-hieroglyph-stele': buildHieroglyphStele,
}
