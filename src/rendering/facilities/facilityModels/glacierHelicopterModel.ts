import * as THREE from 'three'

import {
  addMesh,
  addRunningLight,
  createFacilityModelParts,
  createFeatureGroup,
  createMaterial,
  createSpinningGroup,
  ROTOR_SPIN_SPEED,
  TAIL_ROTOR_SPIN_SPEED,
} from './facilityModelCtx'
import { WORLD_TOUR_CRUISE_Y } from '../motionProfiles'
import type {
  FacilityModelBuildInput,
  FacilityModelBuilder,
  FacilityModelParts,
} from './facilityModelTypes'

/**
 * 冰川直升机 — a sightseeing helicopter that lifts vertically off its pad,
 * flies one lap of a circuit over the park and settles back down.
 * See docs/planning/milestones/M13-冰川直升机与跑道双翼飞机.md §3.1.
 *
 * Three things here are load-bearing and easy to break by accident:
 *
 * 1. **The airframe is built nose-toward +Z.** Every pose in
 *    `motionProfiles.ts` reports `headingRadians = atan2(dx, dz)`, i.e. zero
 *    means facing +Z, and `applyRideAnimation` writes that straight onto
 *    `rotation.y`. Build the nose toward -Z and the machine flies backwards
 *    all the way round — exactly the bug the carousel shipped with once,
 *    where the horses' phase was out by a full 180°.
 * 2. **The pad is a slab with thickness, not a plane at y = 0.** A facility
 *    group's origin sits *exactly* on `groundSurfaceY`, and the build-grid
 *    overlay draws at `groundSurfaceY + 0.035`. A zero-thickness disc at
 *    local y = 0 is coplanar with the ground and z-fights, which is how the
 *    atoll's carousel ended up flickering (M12).
 * 3. **Rotors spin via `spinningParts`, not via the ride animation.** The
 *    body's path and the rotors' spin are independent: the runtime turns
 *    each registered group about its own declared axis while the ride runs,
 *    so the main rotor (Y) and the tail rotor (X) can turn at different
 *    speeds about different axes without either one knowing what path the
 *    fuselage is flying.
 */
export function createGlacierHelicopterModel({
  worldWidth,
  worldDepth,
  flightRange,
}: Pick<FacilityModelBuildInput, 'worldWidth' | 'worldDepth' | 'flightRange'>): FacilityModelParts {
  const parts = createFacilityModelParts('Glacier helicopter')
  const size = Math.min(worldWidth, worldDepth)

  const apron = createMaterial(parts, 0x5c646c)
  const marking = createMaterial(parts, 0xeef2f4)
  const shell = createMaterial(parts, 0xf2f5f7)
  const accent = createMaterial(parts, 0xd8452f)
  const glass = createMaterial(parts, 0x2f4b5e)
  glass.roughness = 0.25
  const metal = createMaterial(parts, 0x8d949b)
  metal.roughness = 0.45

  // ---- Helipad -----------------------------------------------------------
  // Slab, not a plane: bottom flush with the ground, top clear of the build
  // grid at +0.035. See the note 2 above. Grouped so its clearance can be
  // asserted on its own — the airframe's raked windscreen and canted skid
  // struts inflate a whole-model bounding box well below the real geometry.
  const pad = createFeatureGroup(parts, 'Helipad')
  const padTopY = 0.14
  const padRadius = size * 0.36
  addMesh(
    parts,
    new THREE.CylinderGeometry(padRadius, padRadius, padTopY, 24),
    apron,
    0,
    padTopY / 2,
    0,
    pad,
  )
  // Painted "H" — the one marking that makes a grey disc read as a helipad
  // instantly, at any camera distance.
  const markY = padTopY + 0.01
  const barLength = padRadius * 0.78
  for (const x of [-barLength * 0.34, barLength * 0.34]) {
    addMesh(parts, new THREE.BoxGeometry(0.18, 0.02, barLength), marking, x, markY, 0, pad)
  }
  addMesh(parts, new THREE.BoxGeometry(barLength * 0.68, 0.02, 0.18), marking, 0, markY, 0, pad)
  // Painted rim circle. The "H" alone is not enough: the helicopter parks
  // directly on top of it, so while the ride is idle — which is most of the
  // time a player looks at it — the pad reads as a plain grey disc. The ring
  // sits outside the airframe's shadow and keeps saying "helipad" whether or
  // not the machine is home.
  const ringGeometry = new THREE.RingGeometry(padRadius * 0.84, padRadius * 0.92, 40)
  ringGeometry.rotateX(-Math.PI / 2)
  addMesh(parts, ringGeometry, marking, 0, markY, 0, pad)
  // Edge lights, lit only while the ride runs.
  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * Math.PI * 2
    addRunningLight(
      parts,
      new THREE.SphereGeometry(0.09, 6, 5),
      0xffd479,
      1.5,
      Math.cos(angle) * padRadius * 0.92,
      padTopY + 0.05,
      Math.sin(angle) * padRadius * 0.92,
      pad,
    )
  }

  // ---- Airframe ----------------------------------------------------------
  // Origin at the bottom of the skids, so the pose's `restY` can simply be
  // the pad's top face and the machine sits on it exactly.
  const heli = new THREE.Group()
  heli.name = 'Glacier Helicopter Airframe'
  // Park it on the pad *at build time*, not just once the ride first runs.
  // `applyRideAnimation` only writes a position while `running`, so an idle
  // or never-yet-started machine keeps whatever pose it was built with — at
  // the origin that is 0.14 below the pad's top face, i.e. visibly sunk into
  // its own helipad for as long as nobody rides it.
  heli.position.y = padTopY
  parts.animatedRoot = heli
  // Explicit: the renderer's `??=` fallback only covers the old inline
  // builders, and without this the camera-follow button has nothing to track.
  parts.followTarget = heli
  // Two flight scales, from one number the caller resolves (M13 §11):
  //
  // - **In game** `flightRange` is the map-clamped tour radius, tens of units
  //   wide, and the machine actually crosses the park. It has to cruise at
  //   `WORLD_TOUR_CRUISE_Y` to clear terrain it never used to fly over.
  // - **In the gallery** the caller passes 0, and everything below falls back
  //   to the footprint-scale loop the model was signed off on — cells there
  //   are ~26.6 apart and a real tour would fly through the neighbours.
  //
  // Excursion on X is 2 × radiusX (see `padTangentCircuit`), so halving the
  // range on both axes makes the lap roughly `flightRange` across.
  const worldTour = flightRange > 0
  parts.animation = {
    kind: 'heli-tour',
    restY: padTopY,
    cruiseY: worldTour ? WORLD_TOUR_CRUISE_Y : size * 1.05,
    radiusX: worldTour ? flightRange / 2 : size * 0.4,
    radiusZ: worldTour ? flightRange / 2 : size * 0.42,
    riseY: worldTour ? flightRange * 0.06 : size * 0.12,
  }
  parts.group.add(heli)

  const cabinY = 1.02
  // Cabin, built as three stacked slabs of decreasing width: engine deck on
  // top, main cabin, and a chin box stepped down and forward. The first
  // version put a four-sided cone on its side for the nose and twisted it 45°
  // — from any normal camera angle that read as a shard of debris stuck to
  // the front, not as a nose. Boxes that step are the low-poly idiom here.
  addMesh(parts, new THREE.BoxGeometry(1.42, 1.05, 2.35), shell, 0, cabinY, 0.15, heli)
  addMesh(parts, new THREE.BoxGeometry(1.16, 0.42, 2.0), shell, 0, cabinY + 0.7, 0.15, heli)
  // Chin: narrower and shallower than the cabin and tipped nose-down, so it
  // tapers away from the cabin instead of reading as a second box bolted on.
  // Cabin front face is at z = 1.325, so it overlaps by ~0.13 and protrudes
  // ~0.6 — enough to be a nose, not enough to be a bonnet.
  addMesh(
    parts,
    new THREE.BoxGeometry(1.02, 0.5, 0.88),
    shell,
    0,
    cabinY - 0.3,
    1.6,
    heli,
    new THREE.Euler(-0.13, 0, 0),
  )
  // Windscreen: one raked pane bridging the chin's top edge (y ≈ 0.97) to the
  // cabin roof (y = 1.545). The first attempt centred it at z = 1.32, which is
  // the cabin's own front face — half the pane was buried inside the cabin and
  // only a sliver showed.
  addMesh(
    parts,
    new THREE.BoxGeometry(1.16, 0.86, 0.07),
    glass,
    0,
    cabinY + 0.15,
    1.44,
    heli,
    new THREE.Euler(-0.66, 0, 0),
  )
  // Door glass on the flanks, flush with the cabin sides (half-width 0.71).
  for (const side of [-1, 1] as const) {
    addMesh(
      parts,
      new THREE.BoxGeometry(0.06, 0.5, 1.0),
      glass,
      side * 0.72,
      cabinY + 0.2,
      0.3,
      heli,
    )
  }
  // Orange band along the flank — glacier operators paint high-contrast
  // stripes so the machine stays findable against snow.
  for (const side of [-1, 1] as const) {
    addMesh(
      parts,
      new THREE.BoxGeometry(0.05, 0.2, 2.3),
      accent,
      side * 0.72,
      cabinY - 0.3,
      0.15,
      heli,
    )
  }

  // Tail boom and empennage. Longer and thinner than the first pass, which
  // bunched the fin, the stabiliser and the tail rotor into one unreadable
  // knot right behind the cabin.
  addMesh(parts, new THREE.BoxGeometry(0.26, 0.26, 2.9), shell, 0, cabinY + 0.34, -2.25, heli)
  addMesh(parts, new THREE.BoxGeometry(0.1, 0.82, 0.58), accent, 0, cabinY + 0.78, -3.5, heli)
  addMesh(parts, new THREE.BoxGeometry(1.05, 0.08, 0.36), shell, 0, cabinY + 0.36, -3.12, heli)

  // Skids: two rails plus struts, the part that makes it read as "parked"
  // rather than "hovering low".
  for (const side of [-1, 1] as const) {
    addMesh(parts, new THREE.BoxGeometry(0.1, 0.1, 2.5), metal, side * 0.6, 0.05, 0.2, heli)
    for (const z of [-0.55, 0.75]) {
      addMesh(
        parts,
        new THREE.BoxGeometry(0.09, 0.62, 0.09),
        metal,
        side * 0.6,
        0.4,
        z,
        heli,
        new THREE.Euler(0, 0, side * 0.18),
      )
    }
  }

  // ---- Rotors ------------------------------------------------------------
  // Main rotor: turns about its own Y. Four blades, at the same
  // `ROTOR_SPIN_SPEED` the biplane's propeller uses — the two aircraft differ
  // in flight path, not in how hard their engines appear to be working. The
  // constant is capped well below a real 400 rpm because four blades alias
  // into a standing (or backwards) pattern long before that; see its comment
  // in `facilityModelCtx.ts` for the arithmetic.
  const mast = cabinY + 1.02
  addMesh(parts, new THREE.CylinderGeometry(0.11, 0.14, 0.42, 8), metal, 0, mast - 0.2, 0.15, heli)
  const mainRotor = createSpinningGroup(
    parts,
    'Main Rotor',
    'y',
    ROTOR_SPIN_SPEED,
    0,
    mast,
    0.15,
    heli,
  )
  addMesh(parts, new THREE.CylinderGeometry(0.2, 0.2, 0.16, 8), metal, 0, 0, 0, mainRotor)
  for (let index = 0; index < 4; index += 1) {
    addMesh(
      parts,
      new THREE.BoxGeometry(4.4, 0.05, 0.34),
      metal,
      0,
      0,
      0,
      mainRotor,
      new THREE.Euler(0, (index / 4) * Math.PI * 2, 0),
    )
  }

  // Tail rotor: a vertical disc on the side of the boom, so it turns about
  // the lateral axis (X), not Y. This is the case the first draft of the
  // spinning-part API missed by hard-coding `rotation.y`.
  const tailRotor = createSpinningGroup(
    parts,
    'Tail Rotor',
    'x',
    TAIL_ROTOR_SPIN_SPEED,
    0.22,
    cabinY + 0.66,
    -3.46,
    heli,
  )
  addMesh(
    parts,
    new THREE.CylinderGeometry(0.08, 0.08, 0.1, 6),
    metal,
    0,
    0,
    0,
    tailRotor,
    new THREE.Euler(0, 0, Math.PI / 2),
  )
  for (let index = 0; index < 2; index += 1) {
    addMesh(
      parts,
      new THREE.BoxGeometry(0.05, 1.05, 0.16),
      metal,
      0,
      0,
      0,
      tailRotor,
      new THREE.Euler((index / 2) * Math.PI, 0, 0),
    )
  }

  // Belly beacon. Only one glow slot exists per model (`nightGlow` is a
  // single field), so the nav lights stay plain `RunningLight` emissives
  // rather than each trying to own a halo sprite.
  const beacon = createFeatureGroup(parts, 'Helicopter Beacon')
  addRunningLight(
    parts,
    new THREE.SphereGeometry(0.1, 6, 5),
    0xff5a45,
    2.2,
    0,
    cabinY - 0.56,
    0.15,
    beacon,
  )
  heli.add(beacon)

  return parts
}

export const GLACIER_HELICOPTER_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'glacier-helicopter-low-poly': createGlacierHelicopterModel,
}
