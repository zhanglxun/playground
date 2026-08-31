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

/**
 * Red/white spiral stripe cladding for the lighthouse tower, in the same
 * Canvas-texture-over-cylinder convention as `createOperaHouseModel.ts`'s
 * shell/granite textures.
 */
function createLighthouseStripeMaterial(ctx: DecorationModelCtx): THREE.MeshStandardMaterial {
  const size = 64
  const g = createDecorationCanvas(size, size)
  if (!g) return solidMaterial(ctx, 0xf2ede0)
  g.fillStyle = '#f4efe0'
  g.fillRect(0, 0, size, size)
  g.fillStyle = '#c0392b'
  const band = size / 4
  for (let i = -size; i < size * 2; i += band * 2) {
    g.beginPath()
    g.moveTo(i, 0)
    g.lineTo(i + size, size)
    g.lineTo(i + size + band, size)
    g.lineTo(i + band, 0)
    g.closePath()
    g.fill()
  }
  const tex = new THREE.CanvasTexture(g.canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(3, 1)
  ctx.textures.push(tex)
  return trackMaterial(ctx, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }))
}

function buildLighthouse(): DecorationModelInstance {
  const ctx = createDecorationModelCtx()
  const group = new THREE.Group()
  group.name = 'Sydney Mini Lighthouse'

  const stripeMat = createLighthouseStripeMaterial(ctx)
  addMesh(ctx, group, new THREE.CylinderGeometry(0.42, 0.58, 2.2, 20), stripeMat, [0, 1.1, 0])
  addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.5, 0.5, 0.14, 20),
    solidMaterial(ctx, 0xe7e1d2),
    [0, 2.27, 0],
  )

  const lanternWall = solidMaterial(ctx, 0x3a3f44, { metalness: 0.25, roughness: 0.4 })
  addMesh(ctx, group, new THREE.CylinderGeometry(0.4, 0.4, 0.55, 16), lanternWall, [0, 2.615, 0])

  const beaconMaterial = trackMaterial(
    ctx,
    new THREE.MeshStandardMaterial({
      color: 0xfff2b0,
      emissive: 0xffcf5c,
      emissiveIntensity: 0,
      roughness: 0.3,
    }),
  )
  const beacon = addMesh(
    ctx,
    group,
    new THREE.SphereGeometry(0.26, 12, 10),
    beaconMaterial,
    [0, 2.615, 0],
  )
  beacon.name = 'Lighthouse Beacon'

  addMesh(
    ctx,
    group,
    new THREE.ConeGeometry(0.48, 0.55, 20),
    solidMaterial(ctx, 0xb23a2f),
    [0, 3.165, 0],
  )

  const disposed = { value: false }
  return {
    group,
    dispose() {
      if (disposed.value) return
      disposed.value = true
      disposeDecorationModelCtx(ctx)
    },
    update(_elapsedGameSeconds, daylight) {
      beaconMaterial.emissiveIntensity = 1.4 * (1 - daylight)
    },
  }
}

function buildDolphinFountain(): DecorationModelInstance {
  const ctx = createDecorationModelCtx()
  const group = new THREE.Group()
  group.name = 'Sydney Dolphin Fountain'

  const stoneMat = solidMaterial(ctx, 0xd9d3c4)
  addMesh(ctx, group, new THREE.CylinderGeometry(1.3, 1.5, 0.4, 18), stoneMat, [0, 0.2, 0])
  const waterMat = trackMaterial(
    ctx,
    new THREE.MeshStandardMaterial({
      color: 0x2f6f8f,
      roughness: 0.25,
      transparent: true,
      opacity: 0.88,
    }),
  )
  addMesh(ctx, group, new THREE.CylinderGeometry(1.05, 1.05, 0.08, 18), waterMat, [0, 0.44, 0])

  const dolphin = new THREE.Group()
  dolphin.name = 'Dolphin'
  const bodyMat = solidMaterial(ctx, 0x4a7fa5, { roughness: 0.4 })
  const bellyMat = solidMaterial(ctx, 0xeaf3f6, { roughness: 0.4 })
  const body = addMesh(ctx, dolphin, new THREE.SphereGeometry(0.42, 14, 10), bodyMat, [0, 0, 0])
  body.scale.set(1, 1, 2.1)
  const belly = addMesh(
    ctx,
    dolphin,
    new THREE.SphereGeometry(0.3, 12, 8),
    bellyMat,
    [0, -0.12, 0.1],
  )
  belly.scale.set(0.85, 0.7, 1.7)
  addMesh(
    ctx,
    dolphin,
    new THREE.ConeGeometry(0.24, 0.6, 10),
    bodyMat,
    [0, 0, 0.95],
    [Math.PI / 2, 0, 0],
  )
  addMesh(
    ctx,
    dolphin,
    new THREE.ConeGeometry(0.34, 0.3, 4),
    bodyMat,
    [0, 0.28, -1.0],
    [Math.PI / 2, 0, Math.PI / 4],
  )
  addMesh(ctx, dolphin, new THREE.ConeGeometry(0.16, 0.4, 8), bodyMat, [0, 0.32, 0], [0, 0, 0])
  dolphin.rotation.x = -0.55
  dolphin.position.set(0, 1.1, 0)
  group.add(dolphin)

  const sprayMat = trackMaterial(
    ctx,
    new THREE.MeshStandardMaterial({
      color: 0xbfe6ee,
      transparent: true,
      opacity: 0.65,
      roughness: 0.2,
    }),
  )
  const spray = addMesh(
    ctx,
    group,
    new THREE.SphereGeometry(0.22, 10, 7),
    sprayMat,
    [0, 1.65, 0.85],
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
      dolphin.position.y = 1.1 + Math.sin(elapsedGameSeconds * 1.6) * 0.14
      dolphin.rotation.x = -0.55 + Math.sin(elapsedGameSeconds * 1.6) * 0.08
      const pulse = 1 + Math.sin(elapsedGameSeconds * 2.4) * 0.12
      spray.scale.setScalar(pulse)
      sprayMat.opacity = 0.55 + Math.sin(elapsedGameSeconds * 2.4) * 0.15
    },
  }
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

const buildAnchorSculpture = staticModel('Sydney Anchor Sculpture', (ctx, group) => {
  const iron = solidMaterial(ctx, 0x2c3136, { metalness: 0.35, roughness: 0.55 })
  addMesh(ctx, group, new THREE.CylinderGeometry(0.08, 0.08, 1.3, 10), iron, [0, 0.85, 0])
  addMesh(
    ctx,
    group,
    new THREE.TorusGeometry(0.22, 0.06, 8, 16),
    iron,
    [0, 1.42, 0],
    [Math.PI / 2, 0, 0],
  )
  addMesh(ctx, group, new THREE.BoxGeometry(0.55, 0.08, 0.08), iron, [0, 1.2, 0])
  addMesh(
    ctx,
    group,
    new THREE.TorusGeometry(0.32, 0.07, 8, 16, Math.PI),
    iron,
    [-0.24, 0.32, 0],
    [0, 0, Math.PI * 0.15],
  )
  addMesh(
    ctx,
    group,
    new THREE.TorusGeometry(0.32, 0.07, 8, 16, Math.PI),
    iron,
    [0.24, 0.32, 0],
    [0, Math.PI, -Math.PI * 0.15],
  )
})

const buildShellBench = staticModel('Sydney Shell Bench', (ctx, group) => {
  const wood = solidMaterial(ctx, 0xa9784e, { roughness: 0.9 })
  const shellMat = solidMaterial(ctx, 0xf2d7bd, { roughness: 0.82 })
  const shellRidgeCoral = solidMaterial(ctx, 0xd69d79, { roughness: 0.86 })
  const shellRidgeSand = solidMaterial(ctx, 0xe7bc91, { roughness: 0.86 })
  const iron = solidMaterial(ctx, 0x485255, { metalness: 0.3, roughness: 0.58 })

  const shell = new THREE.Group()
  shell.name = 'Shell backrest'
  const back = addMesh(
    ctx,
    shell,
    new THREE.SphereGeometry(0.76, 12, 8),
    shellMat,
    [0, 1.08, -0.31],
  )
  back.name = 'shell-back'
  back.scale.set(1.1, 0.92, 0.25)
  // Raised radial ribs give the shell its identity at the tile-camera distance.
  for (const [index, angle] of [-0.95, -0.62, -0.31, 0, 0.31, 0.62, 0.95].entries()) {
    const rib = addMesh(
      ctx,
      shell,
      new THREE.CylinderGeometry(0.026, 0.038, 0.68, 6),
      index % 2 === 0 ? shellRidgeCoral : shellRidgeSand,
      [Math.sin(angle) * 0.47, 1.05 + Math.cos(angle) * 0.24, -0.09],
      [0, 0, -angle],
    )
    rib.name = 'shell-ridge'
  }
  group.add(shell)

  const seat = new THREE.Group()
  seat.name = 'Bench seat'
  for (const z of [-0.22, 0, 0.22]) {
    const slat = addMesh(ctx, seat, new THREE.BoxGeometry(1.52, 0.08, 0.18), wood, [0, 0.52, z])
    slat.name = 'bench-slat'
  }
  for (const x of [-0.59, 0.59]) {
    for (const z of [-0.18, 0.18]) {
      addMesh(ctx, seat, new THREE.CylinderGeometry(0.05, 0.06, 0.5, 7), iron, [x, 0.25, z])
    }
    addMesh(ctx, seat, new THREE.BoxGeometry(0.08, 0.08, 0.64), iron, [x, 0.38, 0])
  }
  const curvedSupports = new THREE.Group()
  curvedSupports.name = 'Curved shell bench supports'
  for (const x of [-0.61, 0.61]) {
    const support = addMesh(
      ctx,
      curvedSupports,
      new THREE.TorusGeometry(0.3, 0.045, 6, 8, Math.PI),
      iron,
      [x, 0.31, 0.01],
      [0, Math.PI / 2, 0],
    )
    support.name = 'curved-bench-support'
  }
  group.add(curvedSupports)
  group.add(seat)
})

const buildMooringBollards = staticModel('Sydney Mooring Bollards', (ctx, group) => {
  const iron = solidMaterial(ctx, 0x2c3136, { metalness: 0.3, roughness: 0.6 })
  const rope = solidMaterial(ctx, 0xe8e2d0)
  const positions: readonly [number, number][] = [
    [-0.5, 0],
    [0, 0.05],
    [0.5, 0],
  ]
  for (const [x, z] of positions) {
    addMesh(ctx, group, new THREE.CylinderGeometry(0.14, 0.16, 0.55, 12), iron, [x, 0.3, z])
    addMesh(ctx, group, new THREE.SphereGeometry(0.15, 10, 8), iron, [x, 0.58, z])
  }
  addMesh(
    ctx,
    group,
    new THREE.TorusGeometry(0.5, 0.03, 6, 16, Math.PI),
    rope,
    [-0.25, 0.4, 0],
    [Math.PI / 2, 0, 0],
  )
  addMesh(
    ctx,
    group,
    new THREE.TorusGeometry(0.5, 0.03, 6, 16, Math.PI),
    rope,
    [0.25, 0.4, 0],
    [Math.PI / 2, 0, Math.PI],
  )
})

const buildFishingNetRack = staticModel('Sydney Fishing Net Rack', (ctx, group) => {
  const wood = solidMaterial(ctx, 0x7d5c3f)
  for (const x of [-1.0, 1.0]) {
    addMesh(ctx, group, new THREE.CylinderGeometry(0.08, 0.08, 2.0, 8), wood, [x, 1.0, 0])
  }
  addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.06, 0.06, 2.0, 8),
    wood,
    [0, 1.9, 0],
    [0, 0, Math.PI / 2],
  )
  const netMat = trackMaterial(
    ctx,
    new THREE.MeshStandardMaterial({
      color: 0xdedac7,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      wireframe: true,
    }),
  )
  addMesh(ctx, group, new THREE.PlaneGeometry(1.9, 1.3, 8, 6), netMat, [0, 1.2, 0])
  const buoyMat = solidMaterial(ctx, 0xd94f3d)
  addMesh(ctx, group, new THREE.SphereGeometry(0.14, 8, 6), buoyMat, [-0.5, 0.75, 0.05])
  addMesh(
    ctx,
    group,
    new THREE.SphereGeometry(0.14, 8, 6),
    solidMaterial(ctx, 0xf0c25d),
    [0.55, 0.62, -0.05],
  )
})

const buildTelescopeViewpoint = staticModel('Sydney Telescope Viewpoint', (ctx, group) => {
  const metal = solidMaterial(ctx, 0x3d464b, { metalness: 0.3, roughness: 0.5 })
  addMesh(ctx, group, new THREE.CylinderGeometry(0.14, 0.18, 1.1, 12), metal, [0, 0.55, 0])
  addMesh(
    ctx,
    group,
    new THREE.BoxGeometry(0.3, 0.06, 0.3),
    solidMaterial(ctx, 0xd4c9a8),
    [0, 0.13, 0],
  )
  const barrel = solidMaterial(ctx, 0xffd77b, { metalness: 0.4, roughness: 0.35 })
  const tube = addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.09, 0.12, 0.85, 12),
    barrel,
    [0, 1.15, 0.12],
  )
  tube.rotation.x = -0.55
})

export const SYDNEY_HARBOUR_DECORATION_MODELS: Record<string, DecorationModelBuilder> = {
  'sydney-mini-lighthouse': buildLighthouse,
  'sydney-dolphin-fountain': buildDolphinFountain,
  'sydney-anchor-sculpture': buildAnchorSculpture,
  'sydney-shell-bench': buildShellBench,
  'sydney-mooring-bollards': buildMooringBollards,
  'sydney-fishing-net-rack': buildFishingNetRack,
  'sydney-telescope-viewpoint': buildTelescopeViewpoint,
}
