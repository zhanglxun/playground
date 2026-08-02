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

/**
 * Focal: a cluster of caps that light from underneath after dark.
 *
 * The glow lives in the gills, not the cap — lighting the whole mushroom reads
 * as a plastic lamp, whereas an underlit cap keeps the shape readable by day
 * and turns it into a lantern by night.
 */
function buildGlowingMushroomCluster(): DecorationModelInstance {
  const ctx = createDecorationModelCtx()
  const group = new THREE.Group()
  group.name = 'New Zealand Glowing Mushroom Cluster'

  const stem = solidMaterial(ctx, 0xe8e2d2, { roughness: 0.85 })
  // The caps carry their own night emissive as well as the gills. Gills face
  // downward — correct for a mushroom, and completely invisible from this
  // game's overhead camera, so on the first pass the cluster looked identical
  // by night and by day.
  const capMat = solidMaterial(ctx, 0x7b4fa8, {
    roughness: 0.62,
    emissive: 0x6a3fd0,
    emissiveIntensity: 0,
  })
  const capMatAlt = solidMaterial(ctx, 0x4f6fb0, {
    roughness: 0.62,
    emissive: 0x3f7ad0,
    emissiveIntensity: 0,
  })
  const gillMat = trackMaterial(
    ctx,
    new THREE.MeshStandardMaterial({
      color: 0xa8f0ff,
      emissive: 0x4fd8f0,
      emissiveIntensity: 0,
      roughness: 0.4,
    }),
  )
  const mossMat = solidMaterial(ctx, 0x4a7d4e, { roughness: 0.95 })

  addMesh(ctx, group, new THREE.SphereGeometry(0.44, 9, 6), mossMat, [0, 0.08, 0]).scale.set(
    1.2,
    0.32,
    1.1,
  )

  const caps: THREE.Group[] = []
  const layout: ReadonlyArray<readonly [x: number, z: number, scale: number, alt: boolean]> = [
    [0, 0, 1, false],
    [-0.42, 0.2, 0.66, true],
    [0.38, -0.18, 0.78, false],
    [0.1, 0.42, 0.5, true],
  ]
  for (const [x, z, scale, alt] of layout) {
    const shroom = new THREE.Group()
    shroom.position.set(x, 0.06, z)
    shroom.scale.setScalar(scale)
    addMesh(ctx, shroom, new THREE.CylinderGeometry(0.07, 0.11, 0.62, 7), stem, [0, 0.31, 0])
    const cap = addMesh(
      ctx,
      shroom,
      new THREE.SphereGeometry(0.32, 10, 7, 0, Math.PI * 2, 0, Math.PI / 2),
      alt ? capMatAlt : capMat,
      [0, 0.62, 0],
    )
    cap.scale.y = 0.72
    addMesh(
      ctx,
      shroom,
      new THREE.CircleGeometry(0.3, 10),
      gillMat,
      [0, 0.6, 0],
      [Math.PI / 2, 0, 0],
    )
    group.add(shroom)
    caps.push(shroom)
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
      const night = 1 - daylight
      const pulse = 1.1 + Math.sin(elapsedGameSeconds * 0.9) * 0.3
      gillMat.emissiveIntensity = night * pulse
      // Kept well under the gills so the cap still reads as a cap, not a bulb.
      capMat.emissiveIntensity = night * pulse * 0.42
      capMatAlt.emissiveIntensity = night * pulse * 0.42
      caps.forEach((cap, index) => {
        cap.rotation.z = Math.sin(elapsedGameSeconds * 0.5 + index) * 0.035
      })
    },
  }
}

/** Silver ferns: dark above, pale beneath — the country's own emblem. */
const buildSilverFernCluster = staticModel('New Zealand Silver Fern Cluster', (ctx, group) => {
  const trunk = solidMaterial(ctx, 0x5b4634, { roughness: 0.94 })
  const frondTop = solidMaterial(ctx, 0x3f7a45, { roughness: 0.9 })
  const frondUnder = solidMaterial(ctx, 0xb6cdaa, { roughness: 0.86 })

  const frondGeometry = trackGeometry(ctx, new THREE.ConeGeometry(0.14, 0.86, 4))
  const underGeometry = trackGeometry(ctx, new THREE.ConeGeometry(0.12, 0.8, 4))
  const layout: ReadonlyArray<readonly [x: number, z: number, height: number, scale: number]> = [
    [0, 0, 1.15, 1],
    [-0.44, 0.28, 0.72, 0.72],
    [0.4, 0.3, 0.5, 0.58],
  ]
  for (const [x, z, height, scale] of layout) {
    const fern = new THREE.Group()
    fern.position.set(x, 0, z)
    fern.scale.setScalar(scale)
    addMesh(ctx, fern, new THREE.CylinderGeometry(0.08, 0.12, height, 6), trunk, [0, height / 2, 0])
    for (let index = 0; index < 7; index += 1) {
      const angle = (index / 7) * Math.PI * 2 + x
      for (const [geometry, material, lift] of [
        [frondGeometry, frondTop, 0.02],
        [underGeometry, frondUnder, -0.03],
      ] as const) {
        const frond = new THREE.Mesh(geometry, material)
        frond.position.set(Math.cos(angle) * 0.32, height + 0.14 + lift, Math.sin(angle) * 0.32)
        frond.rotation.set(0, -angle, Math.PI / 2.7)
        frond.castShadow = true
        fern.add(frond)
      }
    }
    // The unfurling koru at the crown.
    const koru = addMesh(
      ctx,
      fern,
      new THREE.TorusGeometry(0.09, 0.03, 4, 8, Math.PI * 1.5),
      frondTop,
      [0, height + 0.3, 0],
    )
    koru.rotation.set(0.4, 0, 0)
    group.add(fern)
  }
})

/** Focal: a hut built into a hollow stump, with a lit round door. */
function buildFairyHut(): DecorationModelInstance {
  const ctx = createDecorationModelCtx()
  const group = new THREE.Group()
  group.name = 'New Zealand Fairy Hut'

  const bark = solidMaterial(ctx, 0x6b4f3a, { roughness: 0.95 })
  const barkDark = solidMaterial(ctx, 0x4d3928, { roughness: 0.95 })
  const roofMat = solidMaterial(ctx, 0x8c5a3c, { roughness: 0.8 })
  const mossMat = solidMaterial(ctx, 0x5b8f52, { roughness: 0.94 })
  const doorMat = trackMaterial(
    ctx,
    new THREE.MeshStandardMaterial({
      color: 0xffd79a,
      emissive: 0xffb45c,
      emissiveIntensity: 0,
      roughness: 0.45,
    }),
  )
  const windowMat = trackMaterial(
    ctx,
    new THREE.MeshStandardMaterial({
      color: 0xffe6b8,
      emissive: 0xffbe6a,
      emissiveIntensity: 0,
      roughness: 0.45,
    }),
  )

  // Root buttresses splaying from the stump base.
  for (let index = 0; index < 5; index += 1) {
    const angle = (index / 5) * Math.PI * 2
    const root = addMesh(ctx, group, new THREE.ConeGeometry(0.16, 0.5, 4), barkDark, [
      Math.cos(angle) * 0.5,
      0.14,
      Math.sin(angle) * 0.5,
    ])
    root.rotation.set(Math.cos(angle) * 0.8, -angle, Math.sin(angle) * 0.8)
  }
  addMesh(ctx, group, new THREE.CylinderGeometry(0.5, 0.62, 1.25, 9), bark, [0, 0.62, 0])
  const roof = addMesh(ctx, group, new THREE.ConeGeometry(0.78, 0.66, 9), roofMat, [0, 1.55, 0])
  roof.rotation.y = 0.3
  addMesh(ctx, group, new THREE.SphereGeometry(0.16, 8, 6), mossMat, [0.28, 1.32, 0.3]).scale.set(
    1.3,
    0.5,
    1.1,
  )
  addMesh(ctx, group, new THREE.SphereGeometry(0.13, 8, 6), mossMat, [-0.34, 1.24, -0.2]).scale.set(
    1.2,
    0.45,
    1,
  )
  // Round door and a small upper window — the two lights that come on at dusk.
  addMesh(ctx, group, new THREE.CircleGeometry(0.24, 12), doorMat, [0, 0.42, 0.51])
  addMesh(ctx, group, new THREE.CircleGeometry(0.1, 8), windowMat, [0.26, 1.0, 0.44], [0, 0.5, 0])
  const chimney = addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.07, 0.09, 0.4, 6),
    barkDark,
    [-0.34, 1.72, 0.1],
  )
  chimney.rotation.z = 0.16

  const disposed = { value: false }
  return {
    group,
    dispose() {
      if (disposed.value) return
      disposed.value = true
      disposeDecorationModelCtx(ctx)
    },
    update(elapsedGameSeconds, daylight) {
      const night = 1 - daylight
      // A hearth flickers; a bulb does not.
      const flicker = 0.9 + Math.sin(elapsedGameSeconds * 3.1) * 0.08
      doorMat.emissiveIntensity = night * 1.2 * flicker
      windowMat.emissiveIntensity = night * 0.9 * flicker
    },
  }
}

/** Focal: a still pool under drifting mist. */
function buildMistyPool(): DecorationModelInstance {
  const ctx = createDecorationModelCtx()
  const group = new THREE.Group()
  group.name = 'New Zealand Misty Pool'

  const stone = solidMaterial(ctx, 0x6f6a60, { roughness: 0.94 })
  const mossMat = solidMaterial(ctx, 0x4f8450, { roughness: 0.94 })
  const waterMat = trackMaterial(
    ctx,
    new THREE.MeshStandardMaterial({
      color: 0x2f7f8c,
      roughness: 0.16,
      metalness: 0.2,
      transparent: true,
      opacity: 0.85,
    }),
  )
  const mistMat = trackMaterial(
    ctx,
    new THREE.MeshStandardMaterial({
      color: 0xeaf4f5,
      roughness: 1,
      transparent: true,
      opacity: 0.24,
    }),
  )

  addMesh(ctx, group, new THREE.CylinderGeometry(0.66, 0.72, 0.22, 12), stone, [0, 0.11, 0])
  addMesh(ctx, group, new THREE.CylinderGeometry(0.56, 0.56, 0.06, 12), waterMat, [0, 0.21, 0])
  for (let index = 0; index < 7; index += 1) {
    const angle = (index / 7) * Math.PI * 2
    const boulder = addMesh(
      ctx,
      group,
      new THREE.DodecahedronGeometry(0.13 + (index % 3) * 0.04, 0),
      index % 2 === 0 ? stone : mossMat,
      [Math.cos(angle) * 0.66, 0.2, Math.sin(angle) * 0.66],
    )
    boulder.rotation.set(index, angle, 0.3)
  }

  const mistGeometry = trackGeometry(ctx, new THREE.IcosahedronGeometry(0.26, 0))
  const puffs: THREE.Mesh[] = []
  for (let index = 0; index < 4; index += 1) {
    const puff = new THREE.Mesh(mistGeometry, mistMat)
    const angle = (index / 4) * Math.PI * 2
    puff.position.set(Math.cos(angle) * 0.24, 0.34, Math.sin(angle) * 0.24)
    puff.scale.set(1.4, 0.5, 1.4)
    group.add(puff)
    puffs.push(puff)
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
      puffs.forEach((puff, index) => {
        const phase = elapsedGameSeconds * 0.35 + index * 1.6
        puff.position.y = 0.3 + Math.sin(phase) * 0.09
        puff.rotation.y = phase * 0.5
        const breathe = 1 + Math.sin(phase * 0.8) * 0.16
        puff.scale.set(1.4 * breathe, 0.5, 1.4 * breathe)
      })
      mistMat.opacity = 0.22 + Math.sin(elapsedGameSeconds * 0.5) * 0.06
    },
  }
}

/** Wish bells on a forked branch; they swing and chime in the bush wind. */
function buildWishBells(): DecorationModelInstance {
  const ctx = createDecorationModelCtx()
  const group = new THREE.Group()
  group.name = 'New Zealand Wish Bells'

  const wood = solidMaterial(ctx, 0x6b4f3a, { roughness: 0.92 })
  const brass = solidMaterial(ctx, 0xd8b45c, { metalness: 0.55, roughness: 0.32 })
  const ribbon = solidMaterial(ctx, 0xc85f7a, { roughness: 0.8 })

  addMesh(ctx, group, new THREE.CylinderGeometry(0.06, 0.09, 1.6, 6), wood, [0, 0.8, 0])
  const arm = addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.04, 0.05, 1.0, 5),
    wood,
    [0.02, 1.52, 0],
  )
  arm.rotation.set(0, 0, Math.PI / 2 - 0.12)

  const bellGeometry = trackGeometry(ctx, new THREE.CylinderGeometry(0.06, 0.13, 0.18, 8, 1, true))
  const capGeometry = trackGeometry(ctx, new THREE.SphereGeometry(0.065, 8, 6))
  const bells: THREE.Group[] = []
  for (const x of [-0.34, 0, 0.34]) {
    const bell = new THREE.Group()
    bell.position.set(x, 1.5 + x * 0.12, 0)
    const cord = new THREE.Mesh(
      trackGeometry(ctx, new THREE.CylinderGeometry(0.012, 0.012, 0.22, 4)),
      ribbon,
    )
    cord.position.y = -0.11
    bell.add(cord)
    const body = new THREE.Mesh(bellGeometry, brass)
    body.position.y = -0.31
    body.castShadow = true
    const crown = new THREE.Mesh(capGeometry, brass)
    crown.position.y = -0.23
    crown.scale.y = 0.6
    bell.add(body, crown)
    group.add(bell)
    bells.push(bell)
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
      bells.forEach((bell, index) => {
        // Each bell lags the one before it, so the string swings as a run
        // rather than in lockstep.
        bell.rotation.z = Math.sin(elapsedGameSeconds * 1.5 + index * 0.8) * 0.18
      })
    },
  }
}

export const NEW_ZEALAND_FOREST_DECORATION_MODELS: Record<string, DecorationModelBuilder> = {
  'nz-glowing-mushroom-cluster': buildGlowingMushroomCluster,
  'nz-silver-fern-cluster': buildSilverFernCluster,
  'nz-fairy-hut': buildFairyHut,
  'nz-misty-pool': buildMistyPool,
  'nz-wish-bells': buildWishBells,
}
