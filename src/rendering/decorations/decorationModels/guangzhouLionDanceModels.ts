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

/** Focal: a vividly colored lion-dance head on a low display stand. */
const buildLionDanceHead = staticModel('Guangzhou Lion Dance Head', (ctx, group) => {
  const stand = solidMaterial(ctx, 0x6b4a30)
  addMesh(ctx, group, new THREE.CylinderGeometry(0.28, 0.32, 0.4, 10), stand, [0, 0.2, 0])

  const red = solidMaterial(ctx, 0xc23a2f, { roughness: 0.5 })
  const gold = solidMaterial(ctx, 0xe0a63c, { metalness: 0.4, roughness: 0.3 })
  const white = solidMaterial(ctx, 0xf2ede0)

  const head = addMesh(ctx, group, new THREE.SphereGeometry(0.5, 12, 10), red, [0, 1.05, 0])
  head.scale.set(1.1, 0.9, 1.2)
  const snout = addMesh(ctx, group, new THREE.SphereGeometry(0.24, 10, 8), gold, [0, 0.92, 0.5])
  snout.scale.set(1, 0.8, 0.8)
  for (const x of [-0.28, 0.28]) {
    addMesh(ctx, group, new THREE.SphereGeometry(0.14, 8, 6), white, [x, 1.25, 0.35])
    addMesh(ctx, group, new THREE.SphereGeometry(0.07, 6, 5), solidMaterial(ctx, 0x1c1a17), [
      x,
      1.25,
      0.44,
    ])
  }
  for (const x of [-0.42, 0.42]) {
    const ear = addMesh(ctx, group, new THREE.ConeGeometry(0.16, 0.4, 8), gold, [x, 1.55, -0.05])
    ear.rotation.z = x > 0 ? -0.3 : 0.3
  }
  const horn = addMesh(ctx, group, new THREE.ConeGeometry(0.12, 0.45, 8), gold, [0, 1.7, 0.15])
  horn.rotation.x = -0.3
})

/** nightGlow + gentle sway idle animation. */
function buildLanternString(): DecorationModelInstance {
  const ctx = createDecorationModelCtx()
  const group = new THREE.Group()
  group.name = 'Guangzhou Lantern String'

  const pole = solidMaterial(ctx, 0x3a2f22)
  addMesh(ctx, group, new THREE.CylinderGeometry(0.05, 0.05, 2.0, 8), pole, [0, 1.0, 0])
  addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.04, 0.04, 1.4, 8),
    pole,
    [0, 1.9, 0],
    [0, 0, Math.PI / 2],
  )

  const lanternMat = trackMaterial(
    ctx,
    new THREE.MeshStandardMaterial({
      color: 0xd94f3d,
      emissive: 0xff5a3a,
      emissiveIntensity: 0,
      roughness: 0.5,
    }),
  )
  const goldTrim = solidMaterial(ctx, 0xe0a63c, { metalness: 0.4, roughness: 0.3 })

  const lanterns: THREE.Group[] = []
  for (const x of [-0.55, 0, 0.55]) {
    const lantern = new THREE.Group()
    const body = addMesh(ctx, lantern, new THREE.SphereGeometry(0.16, 10, 8), lanternMat, [0, 0, 0])
    body.scale.set(1, 1.2, 1)
    addMesh(ctx, lantern, new THREE.CylinderGeometry(0.05, 0.08, 0.06, 8), goldTrim, [0, 0.2, 0])
    addMesh(ctx, lantern, new THREE.CylinderGeometry(0.08, 0.05, 0.06, 8), goldTrim, [0, -0.2, 0])
    lantern.position.set(x, 1.72, 0)
    group.add(lantern)
    lanterns.push(lantern)
  }

  const disposed = { value: false }
  return {
    group,
    dispose() {
      if (disposed.value) return
      disposed.value = true
      disposeDecorationModelCtx(ctx)
    },
    update(elapsedGameSeconds, daylight) {
      lanternMat.emissiveIntensity = 1.2 * (1 - daylight)
      lanterns.forEach((lantern, index) => {
        lantern.rotation.z = Math.sin(elapsedGameSeconds * 1.2 + index) * 0.12
      })
    },
  }
}

const buildLionDanceDrum = staticModel('Guangzhou Lion Dance Drum', (ctx, group) => {
  const red = solidMaterial(ctx, 0xb23a2f)
  const drum = addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.45, 0.45, 0.7, 16),
    red,
    [0, 0.55, 0],
  )
  drum.scale.set(1, 1, 1)
  const gold = solidMaterial(ctx, 0xe0a63c, { metalness: 0.3, roughness: 0.4 })
  addMesh(
    ctx,
    group,
    new THREE.TorusGeometry(0.45, 0.04, 6, 16),
    gold,
    [0, 0.85, 0],
    [Math.PI / 2, 0, 0],
  )
  addMesh(
    ctx,
    group,
    new THREE.TorusGeometry(0.45, 0.04, 6, 16),
    gold,
    [0, 0.25, 0],
    [Math.PI / 2, 0, 0],
  )
  const sticks = solidMaterial(ctx, 0x6b4a30)
  addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.03, 0.03, 0.55, 6),
    sticks,
    [0.25, 1.0, 0],
    [0, 0, 0.4],
  )
})

const buildKapokFlowerbed = staticModel('Guangzhou Kapok Flowerbed', (ctx, group) => {
  const brick = solidMaterial(ctx, 0x8d5c47)
  addMesh(ctx, group, new THREE.CylinderGeometry(0.55, 0.6, 0.35, 14), brick, [0, 0.18, 0])
  const soil = solidMaterial(ctx, 0x4a3626)
  addMesh(ctx, group, new THREE.CylinderGeometry(0.48, 0.48, 0.06, 14), soil, [0, 0.38, 0])
  const kapokRed = solidMaterial(ctx, 0xd9432f)
  for (const [x, z] of [
    [0.18, 0.12],
    [-0.15, -0.1],
    [0, 0.22],
    [-0.2, 0.05],
  ] as const) {
    addMesh(ctx, group, new THREE.SphereGeometry(0.13, 7, 5), kapokRed, [x, 0.5, z])
  }
})

const buildRedGoldGate = staticModel('Guangzhou Red Gold Gate', (ctx, group) => {
  const red = solidMaterial(ctx, 0xb23a2f)
  const gold = solidMaterial(ctx, 0xd9a840, { metalness: 0.4, roughness: 0.3 })
  for (const x of [-1.1, 1.1]) {
    addMesh(ctx, group, new THREE.BoxGeometry(0.26, 2.6, 0.26), red, [x, 1.3, 0])
  }
  addMesh(ctx, group, new THREE.BoxGeometry(2.6, 0.3, 0.3), gold, [0, 2.55, 0])
  const roof = addMesh(ctx, group, new THREE.ConeGeometry(1.5, 0.6, 4), gold, [0, 3.0, 0])
  roof.rotation.y = Math.PI / 4
  addMesh(ctx, group, new THREE.BoxGeometry(2.2, 0.5, 0.06), red, [0, 1.9, 0.16])
})

const buildPaperCutOrnament = staticModel('Guangzhou Paper Cut Ornament', (ctx, group) => {
  const paperMat = trackMaterial(
    ctx,
    new THREE.MeshStandardMaterial({ color: 0xd9432f, roughness: 0.6, side: THREE.DoubleSide }),
  )
  const panel = addMesh(ctx, group, new THREE.CircleGeometry(0.4, 8), paperMat, [0, 1.2, 0])
  panel.rotation.y = Math.PI / 6
  const frame = solidMaterial(ctx, 0xe0a63c, { metalness: 0.3, roughness: 0.4 })
  addMesh(
    ctx,
    group,
    new THREE.TorusGeometry(0.4, 0.03, 6, 16),
    frame,
    [0, 1.2, 0],
    [0, Math.PI / 6, 0],
  )
})

export const GUANGZHOU_LION_DANCE_DECORATION_MODELS: Record<string, DecorationModelBuilder> = {
  'guangzhou-lion-dance-head': buildLionDanceHead,
  'guangzhou-lantern-string': buildLanternString,
  'guangzhou-lion-dance-drum': buildLionDanceDrum,
  'guangzhou-kapok-flowerbed': buildKapokFlowerbed,
  'guangzhou-red-gold-gate': buildRedGoldGate,
  'guangzhou-paper-cut-ornament': buildPaperCutOrnament,
}
