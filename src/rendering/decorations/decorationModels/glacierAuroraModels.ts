import * as THREE from 'three'

import {
  createDecorationModelCtx,
  disposeDecorationModelCtx,
  trackGeometry,
  trackMaterial,
  type DecorationModelCtx,
} from './DecorationModelCtx'
import type { DecorationModelBuilder } from './decorationModelRegistry'

function material(ctx: DecorationModelCtx, color: number, emissive?: number) {
  return trackMaterial(
    ctx,
    new THREE.MeshStandardMaterial({ color, roughness: 0.72, emissive: emissive ?? 0x000000 }),
  )
}

function mesh(
  ctx: DecorationModelCtx,
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  surface: THREE.MeshStandardMaterial,
  position: readonly [number, number, number],
  rotation?: readonly [number, number, number],
) {
  const item = new THREE.Mesh(trackGeometry(ctx, geometry), surface)
  item.position.set(...position)
  if (rotation) item.rotation.set(...rotation)
  item.castShadow = true
  item.receiveShadow = true
  parent.add(item)
  return item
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
    let disposed = false
    return {
      group,
      dispose() {
        if (disposed) return
        disposed = true
        disposeDecorationModelCtx(ctx)
      },
    }
  }
}

const signalTower = staticModel('Glacier Signal Tower', (ctx, group) => {
  const ice = material(ctx, 0x9fd8e7)
  const dark = material(ctx, 0x2f6076)
  const glow = material(ctx, 0x8cf4e1, 0x4dc5b9)
  mesh(ctx, group, new THREE.CylinderGeometry(0.52, 0.72, 2.8, 6), ice, [0, 1.4, 0])
  mesh(ctx, group, new THREE.CylinderGeometry(0.28, 0.36, 1.2, 6), dark, [0, 3.2, 0])
  mesh(ctx, group, new THREE.ConeGeometry(0.62, 0.8, 6), ice, [0, 4.15, 0])
  mesh(ctx, group, new THREE.SphereGeometry(0.22, 8, 6), glow, [0, 3.82, 0])
})

const iceBench = staticModel('Glacier Ice Bench', (ctx, group) => {
  const ice = material(ctx, 0xb9e8ed)
  const blue = material(ctx, 0x5d9eb7)
  mesh(ctx, group, new THREE.BoxGeometry(1.75, 0.2, 0.52), ice, [0, 0.82, 0])
  mesh(ctx, group, new THREE.BoxGeometry(1.75, 0.68, 0.16), blue, [0, 1.16, 0.18])
  for (const x of [-0.62, 0.62])
    mesh(ctx, group, new THREE.BoxGeometry(0.18, 0.75, 0.48), ice, [x, 0.38, 0])
})

const markerPosts = staticModel('Glacier Marker Posts', (ctx, group) => {
  const steel = material(ctx, 0x436b7c)
  const glow = material(ctx, 0xa3f4e4, 0x5acbbb)
  for (const [x, z, h] of [
    [-0.52, 0.1, 1.22],
    [0, -0.08, 1.55],
    [0.52, 0.1, 1.15],
  ] as const) {
    mesh(ctx, group, new THREE.CylinderGeometry(0.08, 0.12, h, 8), steel, [x, h / 2, z])
    mesh(ctx, group, new THREE.SphereGeometry(0.14, 8, 6), glow, [x, h + 0.02, z])
  }
})

const crystalShrub = staticModel('Glacier Crystal Shrub', (ctx, group) => {
  const ice = material(ctx, 0x8bc9d8)
  const pale = material(ctx, 0xd7f5f4)
  for (const [x, z, h, r] of [
    [0, 0, 1.35, 0.42],
    [-0.48, 0.1, 0.88, 0.3],
    [0.45, -0.14, 1.04, 0.34],
  ] as const) {
    mesh(ctx, group, new THREE.ConeGeometry(r, h, 5), h > 1 ? pale : ice, [x, h / 2, z])
  }
})

const auroraLamp: DecorationModelBuilder = () => {
  const ctx = createDecorationModelCtx()
  const group = new THREE.Group()
  group.name = 'Glacier Aurora Lamp'
  const steel = material(ctx, 0x315e72)
  const glow = material(ctx, 0x91f5dc, 0x4acbb5)
  mesh(ctx, group, new THREE.CylinderGeometry(0.09, 0.14, 3.2, 8), steel, [0, 1.6, 0])
  const globe = mesh(ctx, group, new THREE.SphereGeometry(0.3, 10, 8), glow, [0, 3.2, 0])
  let disposed = false
  return {
    group,
    update(_time, daylight) {
      ;(globe.material as THREE.MeshStandardMaterial).emissiveIntensity =
        0.18 + (1 - daylight) * 1.25
    },
    dispose() {
      if (disposed) return
      disposed = true
      disposeDecorationModelCtx(ctx)
    },
  }
}

const observationPod = staticModel('Glacier Observation Pod', (ctx, group) => {
  const shell = material(ctx, 0x5d95aa)
  const window = material(ctx, 0x9cecf0, 0x3f96a4)
  const base = material(ctx, 0x345d70)
  mesh(ctx, group, new THREE.CylinderGeometry(0.88, 1.04, 0.28, 10), base, [0, 0.14, 0])
  mesh(
    ctx,
    group,
    new THREE.SphereGeometry(0.94, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    shell,
    [0, 0.3, 0],
  )
  mesh(
    ctx,
    group,
    new THREE.SphereGeometry(0.75, 14, 8, 0, Math.PI * 0.72, 0.18, Math.PI * 0.62),
    window,
    [0, 0.48, -0.1],
    [0, Math.PI * 0.14, 0],
  )
})

export const GLACIER_AURORA_DECORATION_MODELS: Record<string, DecorationModelBuilder> = {
  'glacier-signal-tower': signalTower,
  'glacier-ice-bench': iceBench,
  'glacier-marker-posts': markerPosts,
  'glacier-crystal-shrub': crystalShrub,
  'glacier-aurora-lamp': auroraLamp,
  'glacier-observation-pod': observationPod,
}
