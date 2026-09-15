import * as THREE from 'three'

import { WORLD_TOUR_CRUISE_Y } from '../motionProfiles'
import {
  addMesh,
  addQueueRailing,
  addRunningLight,
  createFacilityModelParts,
  createFeatureGroup,
  createMaterial,
  createSpinningGroup,
  ROTOR_SPIN_SPEED,
} from './facilityModelCtx'
import type {
  FacilityModelBuildInput,
  FacilityModelBuilder,
  FacilityModelParts,
} from './facilityModelTypes'

/**
 * 跑道双翼机 — a classic biplane working a short strip: it rolls, climbs
 * away, sweeps a circuit over the park, turns final and lands back on the
 * reciprocal. See docs/planning/milestones/M13-冰川直升机与跑道双翼飞机.md §3.2.
 *
 * The load-bearing decisions, so they are not re-derived by accident:
 *
 * 1. **Nose toward +Z, and the aircraft parks at the −Z threshold.** Every
 *    pose reports `heading = atan2(dx, dz)` — zero faces +Z — and
 *    `runwayFlightPose` starts its roll at `z = −runwayLength / 2`. The
 *    hangar therefore stands at the −Z end, where passengers board and the
 *    machine waits, which is why this facility's `entranceOffset` is the
 *    negative one in the table.
 * 2. **The runway is a slab, not a painted plane.** A facility group's origin
 *    sits exactly on `groundSurfaceY` and the build grid draws at +0.035, so
 *    a flat quad at local y = 0 z-fights with both — the M12 flickering
 *    plinth. The strip is 0.14 thick and every wheel rests on its top face.
 * 3. **The strip is short on purpose.** M13 §2 decision two cut it back once
 *    the world tour landed: the spectacle comes from the lap over the park, so
 *    the runway only has to read "accelerate, rotate, climb away" — past that
 *    it is repeating tarmac and a bigger hole in the player's land.
 * 4. **The whole airfield is built along local Z, then turned a quarter turn
 *    so it runs east–west in the world.** Everything above depends on the
 *    aircraft travelling along +Z, and the poses are written in that frame;
 *    re-authoring them along X would mean a second convention. Instead the
 *    contents hang off one rotated group, which costs nothing and keeps the
 *    take-off running right-to-left across the screen — far easier to read at
 *    the game's camera angle than a strip pointing away from the viewer.
 */
export function createBiplaneRunwayModel({
  worldWidth,
  worldDepth,
  flightRange,
}: Pick<FacilityModelBuildInput, 'worldWidth' | 'worldDepth' | 'flightRange'>): FacilityModelParts {
  const parts = createFacilityModelParts('Biplane runway')
  // Everything lives under here. Local +Z (the direction the aircraft rolls,
  // climbs and lands along) maps to world −X, so the take-off runs from the
  // right of the screen to the left. See note 4 above.
  const field = new THREE.Group()
  field.name = 'Airfield'
  field.rotation.y = -Math.PI / 2
  parts.group.add(field)

  const asphalt = createMaterial(parts, 0x55585c)
  const marking = createMaterial(parts, 0xeef1f2)
  const grass = createMaterial(parts, 0x7d9a5b)
  const hangarWall = createMaterial(parts, 0x93a1a8)
  const hangarRoof = createMaterial(parts, 0xb1453a)
  const fuselage = createMaterial(parts, 0xc0392b)
  const wing = createMaterial(parts, 0xf0e6d2)
  const strut = createMaterial(parts, 0x8d949b)
  strut.roughness = 0.45
  const rubber = createMaterial(parts, 0x33383c)
  const glass = createMaterial(parts, 0x2f4b5e)
  glass.roughness = 0.25

  // ---- Strip -------------------------------------------------------------
  const stripTopY = 0.14
  // The footprint is wide and shallow (9×4); the long side is the runway.
  const stripLength = worldWidth * 0.9
  const stripWidth = worldDepth * 0.5
  /**
   * Nose to tail, used to inset the roll from the tarmac's ends. Without it
   * the aircraft parks *on* the threshold and half of it overhangs onto the
   * grass, because the pose puts its centre — not its tail — at the mark.
   */
  const aircraftLength = 6.5
  const strip = createFeatureGroup(parts, 'Runway Strip')
  field.add(strip)
  addMesh(
    parts,
    new THREE.BoxGeometry(stripWidth, stripTopY, stripLength),
    asphalt,
    0,
    stripTopY / 2,
    0,
    strip,
  )
  // Mown grass shoulders, so the tarmac reads as an airfield rather than a
  // road dropped on the lawn.
  for (const side of [-1, 1] as const) {
    addMesh(
      parts,
      new THREE.BoxGeometry(0.7, stripTopY * 0.7, stripLength),
      grass,
      side * (stripWidth / 2 + 0.35),
      stripTopY * 0.35,
      0,
      strip,
    )
  }
  const markY = stripTopY + 0.01
  // Dashed centreline: the single clearest signal that this is a runway.
  const dashes = 7
  for (let index = 0; index < dashes; index += 1) {
    const t = (index + 0.5) / dashes - 0.5
    addMesh(
      parts,
      new THREE.BoxGeometry(0.16, 0.02, stripLength / (dashes * 2.1)),
      marking,
      0,
      markY,
      t * stripLength * 0.86,
      strip,
    )
  }
  // Threshold bars at both ends — it is landed on from both directions.
  for (const end of [-1, 1] as const) {
    for (const offset of [-0.9, -0.3, 0.3, 0.9]) {
      addMesh(
        parts,
        new THREE.BoxGeometry(0.16, 0.02, 1.1),
        marking,
        offset,
        markY,
        end * (stripLength / 2 - 0.75),
        strip,
      )
    }
  }

  // ---- Hangar and apron, at the −Z threshold where the aircraft waits -----
  const apronZ = -stripLength / 2 - 0.2
  // Tucked in tight: at the previous offset the shed's far wall stood
  // outside the facility's own footprint.
  const hangarX = stripWidth / 2 + 1.05
  const hangar = createFeatureGroup(parts, 'Biplane Hangar')
  field.add(hangar)
  addMesh(parts, new THREE.BoxGeometry(1.8, 1.35, 2.3), hangarWall, hangarX, 0.68, apronZ, hangar)
  // Pyramid roof seated on the box top. The first version canted two separate
  // slabs and had to get their pitch, offset and ridge height to agree — they
  // did not, and the roof floated above the walls with daylight under it. A
  // four-sided cone cannot come apart.
  addMesh(
    parts,
    new THREE.ConeGeometry(1.55, 0.66, 4),
    hangarRoof,
    hangarX,
    1.35 + 0.33,
    apronZ,
    hangar,
    new THREE.Euler(0, Math.PI / 4, 0),
  )
  // Open front, facing the strip.
  addMesh(parts, new THREE.BoxGeometry(0.08, 1.15, 1.8), glass, hangarX - 1.1, 0.62, apronZ, hangar)
  addQueueRailing(parts, hangarX - 0.3, apronZ - 1.5, 2.0, 0.5, strut, 4, hangar, stripTopY)
  // Windsock: small, but it is the one prop that says "airfield" outright.
  const sockX = -stripWidth / 2 - 1.1
  addMesh(parts, new THREE.CylinderGeometry(0.05, 0.06, 1.6, 6), strut, sockX, 0.8, apronZ, hangar)
  // Cone laid on its side so its wide end meets the mast top, streaming
  // downwind along +Z. Half its length past the mast, or it hangs in mid-air.
  addMesh(
    parts,
    new THREE.ConeGeometry(0.2, 0.7, 6, 1, true),
    hangarRoof,
    sockX,
    1.55,
    apronZ + 0.35,
    hangar,
    new THREE.Euler(-Math.PI / 2, 0, 0),
  )

  // ---- Aircraft ----------------------------------------------------------
  const worldTour = flightRange > 0
  const plane = new THREE.Group()
  plane.name = 'Biplane'
  parts.animatedRoot = plane
  // Explicit, like every other flying model: the renderer's `??=` fallback
  // only covers the old inline builders, and without this the camera-follow
  // button has nothing to track.
  parts.followTarget = plane
  parts.animation = {
    kind: 'runway-flight',
    // Inset by the aircraft's own length so its nose and tail stay on the
    // tarmac at both thresholds.
    runwayLength: stripLength - aircraftLength,
    restY: stripTopY,
    // Two scales from one number (M13 §11): 0 in the gallery keeps a
    // footprint-scale circuit, because cells there sit ~26.6 apart and a real
    // tour would fly through the models on either side. In game the caller
    // passes a map-clamped range and the aircraft crosses the park — which
    // means climbing clear of terrain it never used to fly over.
    cruiseY: worldTour ? WORLD_TOUR_CRUISE_Y : worldWidth * 0.34,
    // The half circuit swings out to 2 × radiusX, so half the range spans it.
    radiusX: worldTour ? flightRange / 2 : worldWidth * 0.22,
    radiusZ: worldTour ? flightRange / 2 : worldWidth * 0.24,
  }
  // Park it on the threshold at build time. `applyRideAnimation` only writes a
  // pose while the ride runs, so an aircraft that has never carried anyone
  // would otherwise sit at the facility origin — mid-runway, half sunk into
  // the tarmac.
  plane.position.set(0, stripTopY, -(stripLength - aircraftLength) / 2)
  field.add(plane)

  // ---- Airframe ----------------------------------------------------------
  // Sized to sit a little larger than the helicopter (which spans 4.4 and runs
  // ~5.8 nose to tail): this is the park's flagship ride and read as smaller
  // than the machine costing 250 coins less.
  //
  // Proportions follow the aeroplane rather than a symmetrical box. The first
  // pass put the wing at mid-fuselage, leaving the nose and the tail arm the
  // same length, which reads as a toy; a real biplane carries its wing about a
  // third of the way back, with a short streamlined nose and a long tail arm
  // for pitch authority. Here that lands at roughly 0.37 : 0.63.
  const bodyY = 0.85
  const wingSpan = 5.4
  const wingZ = 0.65

  // Fuselage. The rear half is **three stepped segments, each narrower and
  // shallower than the last, with its underside lifted** — so the belly line
  // rises toward the tail while the spine stays level, which is how a real
  // tail cone tapers. A single constant-section box (the first version) gives
  // the aeroplane the same girth at the tail as at the engine and reads as a
  // plank with wings.
  addMesh(parts, new THREE.BoxGeometry(0.8, 0.7, 2.2), fuselage, 0, bodyY, 0.3, plane)
  addMesh(parts, new THREE.BoxGeometry(0.68, 0.58, 1.15), fuselage, 0, bodyY + 0.06, -1.35, plane)
  addMesh(parts, new THREE.BoxGeometry(0.54, 0.44, 1.15), fuselage, 0, bodyY + 0.14, -2.4, plane)
  // Short, streamlined nose block ahead of the cowling.
  addMesh(parts, new THREE.BoxGeometry(0.64, 0.56, 1.0), fuselage, 0, bodyY + 0.02, 1.95, plane)
  // Open cockpit, set just behind the upper wing's leading edge.
  addMesh(parts, new THREE.BoxGeometry(0.46, 0.34, 0.62), glass, 0, bodyY + 0.36, -0.15, plane)
  // Cowling and propeller. The prop turns about the aircraft's own forward
  // axis — the case a hard-coded `rotation.y` would have got wrong. Speed is
  // the shared `ROTOR_SPIN_SPEED`, the same number the helicopter's main rotor
  // uses: the two aircraft differ in flight path, not in apparent engine power.
  addMesh(
    parts,
    new THREE.CylinderGeometry(0.32, 0.3, 0.34, 8),
    strut,
    0,
    bodyY + 0.02,
    2.55,
    plane,
    new THREE.Euler(Math.PI / 2, 0, 0),
  )
  const propeller = createSpinningGroup(
    parts,
    'Propeller',
    'z',
    ROTOR_SPIN_SPEED,
    0,
    bodyY + 0.02,
    2.78,
    plane,
  )
  // Kept well inside the wingspan: the first pass gave it blades nearly half
  // the span, which from any normal angle read as a big X bolted to the nose.
  addMesh(parts, new THREE.BoxGeometry(0.1, 1.6, 0.05), wing, 0, 0, 0, propeller)
  addMesh(parts, new THREE.BoxGeometry(1.6, 0.1, 0.05), wing, 0, 0, 0, propeller)

  // Two wings, which is the whole point of the aeroplane. The upper one is
  // set slightly forward, as staggered biplanes are.
  addMesh(parts, new THREE.BoxGeometry(wingSpan, 0.12, 1.02), wing, 0, bodyY - 0.2, wingZ, plane)
  addMesh(
    parts,
    new THREE.BoxGeometry(wingSpan, 0.12, 1.02),
    wing,
    0,
    bodyY + 1.02,
    wingZ + 0.22,
    plane,
  )
  // Interplane struts, outboard, plus the cabane pair over the cockpit.
  for (const side of [-1, 1] as const) {
    for (const z of [wingZ - 0.38, wingZ + 0.42]) {
      addMesh(
        parts,
        new THREE.BoxGeometry(0.07, 1.2, 0.07),
        strut,
        side * 1.72,
        bodyY + 0.42,
        z,
        plane,
      )
    }
    addMesh(
      parts,
      new THREE.BoxGeometry(0.07, 1.1, 0.07),
      strut,
      side * 0.3,
      bodyY + 0.46,
      wingZ + 0.3,
      plane,
    )
  }

  // Empennage on a long tail arm.
  // Both surfaces sit *on* the tail arm, not past its end: at −2.78 the
  // tailplane hung in the air behind the fuselage with nothing carrying it.
  addMesh(parts, new THREE.BoxGeometry(0.1, 0.88, 0.62), fuselage, 0, bodyY + 0.64, -2.62, plane)
  addMesh(parts, new THREE.BoxGeometry(1.6, 0.09, 0.52), wing, 0, bodyY + 0.14, -2.5, plane)

  // Fixed gear: two mains under the lower wing, plus a tail skid. The origin
  // of the whole aircraft is where the wheels touch, so `restY` can simply be
  // the strip's top face.
  for (const side of [-1, 1] as const) {
    addMesh(
      parts,
      new THREE.CylinderGeometry(0.28, 0.28, 0.16, 10),
      rubber,
      side * 0.85,
      0.28,
      wingZ + 0.15,
      plane,
      new THREE.Euler(0, 0, Math.PI / 2),
    )
    addMesh(
      parts,
      new THREE.BoxGeometry(0.08, 0.56, 0.08),
      strut,
      side * 0.85,
      0.56,
      wingZ + 0.15,
      plane,
      new THREE.Euler(0, 0, side * 0.24),
    )
  }
  addMesh(parts, new THREE.BoxGeometry(0.08, 0.4, 0.08), strut, 0, 0.32, -2.82, plane)

  // Wingtip navigation lights, lit only while the ride runs.
  for (const side of [-1, 1] as const) {
    addRunningLight(
      parts,
      new THREE.SphereGeometry(0.1, 6, 5),
      0xffd479,
      1.8,
      side * (wingSpan / 2 - 0.1),
      bodyY + 1.08,
      wingZ + 0.22,
      plane,
    )
  }

  return parts
}

export const BIPLANE_RUNWAY_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'biplane-runway-low-poly': createBiplaneRunwayModel,
}
