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
  scale = 1,
): DecorationModelBuilder {
  return () => {
    const ctx = createDecorationModelCtx()
    const group = new THREE.Group()
    group.name = name
    build(ctx, group)
    group.scale.setScalar(scale)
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

/** Focal: a working farm windmill whose vanes turn continuously. */
function buildWindmill(): DecorationModelInstance {
  const ctx = createDecorationModelCtx()
  const group = new THREE.Group()
  group.name = 'New Zealand Windmill'

  const timber = solidMaterial(ctx, 0xa9793f)
  const galvanised = solidMaterial(ctx, 0xb8bec2, { metalness: 0.35, roughness: 0.45 })
  const vaneMat = solidMaterial(ctx, 0xf2ede2, { roughness: 0.6 })

  // Splayed four-leg trestle: a straight post reads as a lamp, the taper is
  // what makes it a farm tower.
  for (const [dx, dz] of [
    [-0.34, -0.34],
    [0.34, -0.34],
    [-0.34, 0.34],
    [0.34, 0.34],
  ] as const) {
    const leg = addMesh(ctx, group, new THREE.CylinderGeometry(0.05, 0.07, 3.5, 5), timber, [
      dx * 0.55,
      1.75,
      dz * 0.55,
    ])
    leg.rotation.set(dz * 0.09, 0, -dx * 0.09)
  }
  for (const [y, radius] of [
    [1.1, 0.3],
    [2.3, 0.22],
  ] as const) {
    addMesh(
      ctx,
      group,
      new THREE.TorusGeometry(radius, 0.022, 4, 8),
      galvanised,
      [0, y, 0],
      [Math.PI / 2, 0, 0],
    )
  }

  const head = new THREE.Group()
  head.position.set(0, 3.6, 0)
  addMesh(
    ctx,
    head,
    new THREE.CylinderGeometry(0.11, 0.14, 0.34, 8),
    galvanised,
    [0, 0, 0],
    [Math.PI / 2, 0, 0],
  )
  const rotor = new THREE.Group()
  rotor.position.set(0, 0, 0.2)
  const vaneGeometry = trackGeometry(ctx, new THREE.BoxGeometry(0.13, 0.62, 0.03))
  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * Math.PI * 2
    const vane = new THREE.Mesh(vaneGeometry, vaneMat)
    vane.position.set(Math.cos(angle) * 0.52, Math.sin(angle) * 0.52, 0)
    vane.rotation.set(0, 0.32, angle)
    vane.castShadow = true
    rotor.add(vane)
  }
  addMesh(
    ctx,
    rotor,
    new THREE.CylinderGeometry(0.09, 0.09, 0.1, 8),
    galvanised,
    [0, 0, 0],
    [Math.PI / 2, 0, 0],
  )
  head.add(rotor)
  // Tail vane keeps the head from reading as a bare fan.
  const tail = addMesh(ctx, head, new THREE.BoxGeometry(0.5, 0.34, 0.025), vaneMat, [0, 0.06, -0.7])
  tail.rotation.y = 0.04
  group.add(head)
  group.scale.setScalar(1.35)

  const disposed = { value: false }
  return {
    group,
    dispose() {
      if (disposed.value) return
      disposed.value = true
      disposeDecorationModelCtx(ctx)
    },
    update(elapsedGameSeconds) {
      rotor.rotation.z = elapsedGameSeconds * 1.1
    },
  }
}

/**
 * Round baled hay: two bales on the ground, one stacked across them.
 *
 * The bales lie along X, so their binding bands have to be spaced along X too.
 * Offsetting the bands in Z instead — the first attempt — left them hanging off
 * the side of the drum, and the whole thing read as a bucket with a handle.
 */
const buildHayBale = staticModel(
  'New Zealand Hay Bale',
  (ctx, group) => {
    const straw = solidMaterial(ctx, 0xd9bd72, { roughness: 0.95 })
    const strawDark = solidMaterial(ctx, 0xbb9c56, { roughness: 0.95 })
    const twine = solidMaterial(ctx, 0xa88c4a, { roughness: 0.9 })

    const addBale = (
      center: readonly [number, number, number],
      radius: number,
      length: number,
      yaw: number,
    ) => {
      const bale = addMesh(
        ctx,
        group,
        new THREE.CylinderGeometry(radius, radius, length, 12),
        straw,
        center,
      )
      bale.rotation.set(0, yaw, Math.PI / 2)
      // Recessed end caps read as the spiral of a rolled bale.
      for (const end of [-1, 1] as const) {
        const cap = addMesh(
          ctx,
          group,
          new THREE.CylinderGeometry(radius * 0.78, radius * 0.78, 0.04, 12),
          strawDark,
          [
            center[0] + Math.cos(yaw) * end * length * 0.5,
            center[1],
            center[2] - Math.sin(yaw) * end * length * 0.5,
          ],
        )
        cap.rotation.set(0, yaw, Math.PI / 2)
      }
      // Twine wrapped around the drum, spaced along the bale's own axis.
      for (const offset of [-0.22, 0.22] as const) {
        const band = addMesh(
          ctx,
          group,
          new THREE.TorusGeometry(radius + 0.015, 0.022, 4, 12),
          twine,
          [
            center[0] + Math.cos(yaw) * offset * length,
            center[1],
            center[2] - Math.sin(yaw) * offset * length,
          ],
        )
        band.rotation.set(0, yaw + Math.PI / 2, 0)
      }
    }

    addBale([-0.3, 0.32, 0.22], 0.32, 0.66, 0.06)
    addBale([0.34, 0.32, -0.14], 0.32, 0.66, 0.22)
    addBale([0.0, 0.9, 0.05], 0.28, 0.58, 1.15)
  },
  1.35,
)

/** Post-and-rail paddock fencing; reads as a run when placed in a line. */
const buildPaddockFence = staticModel(
  'New Zealand Paddock Fence',
  (ctx, group) => {
    const timber = solidMaterial(ctx, 0x8a6a45, { roughness: 0.9 })
    for (const x of [-0.72, 0, 0.72]) {
      const post = addMesh(ctx, group, new THREE.BoxGeometry(0.11, 1.0, 0.11), timber, [x, 0.5, 0])
      post.rotation.y = x * 0.08
    }
    for (const y of [0.44, 0.78]) {
      addMesh(ctx, group, new THREE.BoxGeometry(1.72, 0.07, 0.055), timber, [0, y, 0])
    }
    // Diagonal brace: the detail that makes a fence look built rather than drawn.
    const brace = addMesh(
      ctx,
      group,
      new THREE.BoxGeometry(0.83, 0.055, 0.045),
      timber,
      [-0.36, 0.61, 0.03],
    )
    brace.rotation.z = 0.42
  },
  1.18,
)

/** A huntaway on a plinth, mid-crouch the way a working dog holds a mob. */
const buildSheepdogStatue = staticModel(
  'New Zealand Sheepdog Statue',
  (ctx, group) => {
    const stone = solidMaterial(ctx, 0x9a9082, { roughness: 0.95 })
    // A near-black huntaway lost all its shape against its own shadow, so the
    // coat is lifted to a readable slate and given a white blaze and chest —
    // border-collie markings are what make the silhouette legible at game zoom.
    const coat = solidMaterial(ctx, 0x565049, { roughness: 0.85 })
    const coatWhite = solidMaterial(ctx, 0xf0ece2, { roughness: 0.85 })
    const coatTan = solidMaterial(ctx, 0xc08a4a, { roughness: 0.85 })

    addMesh(ctx, group, new THREE.CylinderGeometry(0.42, 0.48, 0.24, 8), stone, [0, 0.12, 0])
    const body = addMesh(
      ctx,
      group,
      new THREE.CapsuleGeometry(0.16, 0.42, 3, 7),
      coat,
      [-0.04, 0.46, 0],
    )
    body.rotation.set(0, 0, Math.PI / 2 - 0.14)
    // Front legs braced, hindquarters low — a crouch, not a stand.
    for (const [x, z, height] of [
      [0.24, -0.13, 0.3],
      [0.24, 0.13, 0.3],
      [-0.26, -0.12, 0.22],
      [-0.26, 0.12, 0.22],
    ] as const) {
      addMesh(ctx, group, new THREE.CylinderGeometry(0.045, 0.05, height, 5), coat, [
        x,
        0.24 + height / 2,
        z,
      ])
    }
    // White chest and blaze.
    const chest = addMesh(
      ctx,
      group,
      new THREE.SphereGeometry(0.13, 8, 6),
      coatWhite,
      [0.22, 0.42, 0],
    )
    chest.scale.set(0.9, 1.05, 0.95)
    const head = addMesh(ctx, group, new THREE.SphereGeometry(0.15, 8, 7), coat, [0.36, 0.63, 0])
    head.scale.set(1.15, 0.92, 0.9)
    const blaze = addMesh(
      ctx,
      group,
      new THREE.BoxGeometry(0.2, 0.16, 0.07),
      coatWhite,
      [0.42, 0.64, 0],
    )
    blaze.rotation.z = -0.2
    addMesh(
      ctx,
      group,
      new THREE.ConeGeometry(0.07, 0.16, 5),
      coatTan,
      [0.5, 0.6, 0],
      [0, 0, -1.25],
    )
    for (const z of [-0.09, 0.09]) {
      const ear = addMesh(ctx, group, new THREE.ConeGeometry(0.055, 0.13, 4), coat, [0.3, 0.75, z])
      ear.rotation.set(z * 1.6, 0, 0.15)
    }
    const tail = addMesh(
      ctx,
      group,
      new THREE.CylinderGeometry(0.03, 0.045, 0.34, 5),
      coat,
      [-0.34, 0.56, 0],
    )
    tail.rotation.z = -0.9
  },
  1.45,
)

/** Milk churns on a farm trolley, waiting at the gate for pickup. */
const buildMilkChurnCart = staticModel(
  'New Zealand Milk Churn Cart',
  (ctx, group) => {
    const timber = solidMaterial(ctx, 0x8a6a45, { roughness: 0.9 })
    const steel = solidMaterial(ctx, 0xc3cace, { metalness: 0.45, roughness: 0.35 })
    const rim = solidMaterial(ctx, 0x4a5157, { roughness: 0.6 })

    addMesh(ctx, group, new THREE.BoxGeometry(1.24, 0.1, 0.66), timber, [0, 0.42, 0])
    for (const x of [-0.44, 0.44]) {
      addMesh(ctx, group, new THREE.BoxGeometry(0.09, 0.34, 0.09), timber, [x, 0.25, -0.24])
      addMesh(ctx, group, new THREE.BoxGeometry(0.09, 0.34, 0.09), timber, [x, 0.25, 0.24])
    }
    for (const [x, z] of [
      [-0.44, -0.3],
      [-0.44, 0.3],
      [0.44, -0.3],
      [0.44, 0.3],
    ] as const) {
      const wheel = addMesh(ctx, group, new THREE.TorusGeometry(0.17, 0.045, 5, 10), rim, [
        x,
        0.2,
        z,
      ])
      wheel.rotation.y = Math.PI / 2
    }
    // Three churns, one tipped, so the load looks handled rather than arranged.
    const churns: ReadonlyArray<readonly [number, number, number]> = [
      [-0.34, 0, 0],
      [0.06, 0.12, 0],
      [0.42, -0.1, 0.9],
    ]
    for (const [x, z, tilt] of churns) {
      const churn = new THREE.Group()
      churn.position.set(x, 0.47, z)
      churn.rotation.z = tilt
      addMesh(ctx, churn, new THREE.CylinderGeometry(0.15, 0.18, 0.44, 9), steel, [0, 0.22, 0])
      addMesh(ctx, churn, new THREE.CylinderGeometry(0.09, 0.14, 0.14, 9), steel, [0, 0.5, 0])
      addMesh(ctx, churn, new THREE.CylinderGeometry(0.1, 0.1, 0.05, 9), rim, [0, 0.59, 0])
      group.add(churn)
    }
  },
  1.35,
)

/**
 * Focal: Tekapo's dark-sky observatory. Lights only after dusk, which is the
 * whole point of a dark-sky reserve — and gives the pasture zone something that
 * changes when night falls.
 */
function buildTekapoObservatory(): DecorationModelInstance {
  const ctx = createDecorationModelCtx()
  const group = new THREE.Group()
  group.name = 'New Zealand Tekapo Observatory'

  const stone = solidMaterial(ctx, 0xb9b2a4, { roughness: 0.92 })
  const stoneDark = solidMaterial(ctx, 0x8c8477, { roughness: 0.92 })
  const dome = solidMaterial(ctx, 0xe4e9ee, { roughness: 0.5, metalness: 0.15 })
  const skySlot = solidMaterial(ctx, 0x24385c, {
    emissive: 0x89aee8,
    emissiveIntensity: 0,
    roughness: 0.62,
  })
  const warmWindow = trackMaterial(
    ctx,
    new THREE.MeshStandardMaterial({
      color: 0xffe0a0,
      emissive: 0xffc058,
      emissiveIntensity: 0,
      roughness: 0.4,
    }),
  )

  const foundation = addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.62, 0.7, 0.28, 10),
    stoneDark,
    [0, 0.14, 0],
  )
  foundation.userData.landmarkLayer = 'foundation'
  const drum = addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.52, 0.56, 1.5, 10),
    stone,
    [0, 1.03, 0],
  )
  drum.userData.landmarkLayer = 'observatory-drum'
  const gallery = addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.61, 0.58, 0.13, 10),
    stoneDark,
    [0, 1.77, 0],
  )
  gallery.userData.landmarkLayer = 'viewing-gallery'
  const cap = addMesh(
    ctx,
    group,
    new THREE.SphereGeometry(0.56, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    dome,
    [0, 1.86, 0],
  )
  cap.scale.y = 0.82
  cap.userData.landmarkLayer = 'dome'
  // The open shutter slot, with the sky showing through it.
  const shutter = addMesh(
    ctx,
    group,
    new THREE.BoxGeometry(0.2, 0.62, 0.14),
    skySlot,
    [0, 2.12, 0.48],
    [0.32, 0, 0],
  )
  shutter.userData.landmarkLayer = 'open-shutter'
  const scope = addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.08, 0.1, 0.66, 8),
    stoneDark,
    [0, 2.14, 0.34],
  )
  scope.rotation.x = 0.95
  scope.userData.landmarkLayer = 'telescope'

  // A compact service wing breaks the round silhouette and supplies a warm,
  // opaque night-time cue without a light source or translucent texture.
  const wing = addMesh(ctx, group, new THREE.BoxGeometry(0.86, 0.58, 0.52), stone, [-0.58, 0.43, 0])
  wing.userData.landmarkLayer = 'service-wing'
  const wingRoof = addMesh(
    ctx,
    group,
    new THREE.ConeGeometry(0.48, 0.28, 4),
    stoneDark,
    [-0.58, 0.86, 0],
    [0, Math.PI / 4, 0],
  )
  wingRoof.scale.set(1.12, 1, 0.72)
  wingRoof.userData.landmarkLayer = 'service-wing-roof'
  const windowGeometry = trackGeometry(ctx, new THREE.BoxGeometry(0.14, 0.18, 0.025))
  for (const x of [-0.82, -0.58, -0.34]) {
    const window = new THREE.Mesh(windowGeometry, warmWindow)
    window.position.set(x, 0.48, 0.272)
    window.castShadow = true
    window.userData.landmarkLayer = 'warm-window-band'
    group.add(window)
  }
  const entryLamp = addMesh(
    ctx,
    group,
    new THREE.SphereGeometry(0.09, 8, 6),
    warmWindow,
    [0, 0.72, 0.57],
  )
  entryLamp.userData.landmarkLayer = 'entry-lamp'
  group.scale.setScalar(1.4)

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
      warmWindow.emissiveIntensity = 1.1 * night
      // The opaque shutter slot brightens as the sky darkens, with a gentle
      // shimmer that reads as reflected starlight rather than a lit panel.
      skySlot.emissiveIntensity = night * (0.75 + Math.sin(elapsedGameSeconds * 0.6) * 0.18)
    },
  }
}

export const NEW_ZEALAND_PASTURE_DECORATION_MODELS: Record<string, DecorationModelBuilder> = {
  'nz-windmill': buildWindmill,
  'nz-hay-bale': buildHayBale,
  'nz-paddock-fence': buildPaddockFence,
  'nz-sheepdog-statue': buildSheepdogStatue,
  'nz-milk-churn-cart': buildMilkChurnCart,
  'nz-tekapo-observatory': buildTekapoObservatory,
}
