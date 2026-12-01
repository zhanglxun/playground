import type { MeshKit } from '../meshKit'
import type { MechaRobot, ToyPalette } from '../toyCatalog'
import {
  CHROME,
  DARK,
  EYE_BLUE,
  GLASS,
  GUNMETAL,
  LIGHT,
  SILVER,
  TAIL_LIGHT,
  TIRE,
  chestEmblem,
  sideProfile,
  toyWheels,
  type Profile2D,
} from './kitHelpers'
import type { CustomRobotSpec, RobotGroupBundle } from './types'

/**
 * Autobot car warriors (mecha-12, mecha-13, mecha-14) and their sports-car,
 * super-car, and hatchback alt-modes.
 *
 * Conventions: +z forward, +y up, +x robot's left; every part and vehicle
 * rests cleanly on y = 0 with solid overlaps and zero floating geometry.
 */

function symPrismXY(k: MeshKit, z: number, depth: number, positiveXProfile: Profile2D, color: string): void {
  k.prism([0, 0, z], positiveXProfile, depth, color)
  const negativeXProfile = [...positiveXProfile].reverse().map(([x, y]) => [-x, y] as const)
  k.prism([0, 0, z], negativeXProfile, depth, color)
}

// ---------------------------------------------------------------------------
// mecha-12: Sideswipe (Red Lamborghini Countach Warrior)
// ---------------------------------------------------------------------------

const SIDESWIPE: CustomRobotSpec = {
  badges: {
    head: [0, 0.282, 0.139],
    arms: [0.3, 0.49, 0.124],
    legs: [0, 0.56, 0.116],
  },

  head(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Neck collar resting on y = 0
    k.cylinder([0, 0.03, 0], 0.064, 0.074, 0.06, 8, DARK, { cap: DARK, bottomCap: true })
    // Jet-black angular helmet & flat stepped crown ridge
    k.box([0, 0.175, -0.005], [0.25, 0.24, 0.23], p.secondary)
    k.box([0, 0.305, 0.005], [0.16, 0.04, 0.21], p.secondary)
    k.box([0, 0.33, 0.035], [0.076, 0.036, 0.15], p.secondary)
    // Brow overhang and forehead badge block (front face at z = 0.135)
    k.box([0, 0.248, 0.115], [0.22, 0.052, 0.04], p.secondary)
    k.box([0, 0.282, 0.115], [0.09, 0.045, 0.04], p.secondary)
    // Crisp white/silver face
    k.box([0, 0.155, 0.105], [0.165, 0.165, 0.045], p.accent)
    // Bright blue eyes, nose bridge, mouth seam, and silver chin
    for (const s of [-1, 1]) k.box([s * 0.042, 0.2, 0.13], [0.052, 0.028, 0.012], p.trim)
    k.box([0, 0.184, 0.13], [0.022, 0.048, 0.014], p.accent)
    k.box([0, 0.132, 0.129], [0.064, 0.012, 0.008], DARK)
    k.box([0, 0.095, 0.124], [0.072, 0.04, 0.022], SILVER)
    // Angular black cheek-guards & ear blocks
    for (const s of [-1, 1]) {
      k.box([s * 0.115, 0.145, 0.075], [0.055, 0.16, 0.11], p.secondary)
      k.box([s * 0.105, 0.085, 0.105], [0.044, 0.055, 0.055], p.secondary)
      k.box([s * 0.14, 0.185, -0.01], [0.044, 0.11, 0.12], p.secondary)
      k.box([s * 0.162, 0.185, -0.01], [0.012, 0.06, 0.058], SILVER)
    }
    k.box([0, 0.18, -0.122], [0.2, 0.185, 0.03], p.secondary)
  },

  torso(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Sloped red Lamborghini Countach wedge-hood chest (front surface passes z = 0.16 at y = 0.25)
    sideProfile(
      k,
      [
        [-0.12, 0.17],
        [0.162, 0.17],
        [0.168, 0.215],
        [0.105, 0.485],
        [-0.12, 0.485],
      ],
      0.44,
      p.primary,
    )
    // Side fender flares connecting solidly to shoulders
    for (const s of [-1, 1]) k.box([s * 0.215, 0.34, -0.01], [0.045, 0.26, 0.21], p.primary)
    // Neck collar socket
    k.box([0, 0.495, -0.01], [0.22, 0.035, 0.18], p.secondary)
    // Recessed black hood air-vent matched to hood slope (~13 deg)
    k.box([0, 0.37, 0.135], [0.2, 0.095, 0.018], p.secondary, { rotation: [-0.23, 0, 0] })
    for (const dy of [-0.022, 0.022])
      k.box([0, 0.37 + dy, 0.145 - dy * 0.23], [0.185, 0.012, 0.008], p.primary, { rotation: [-0.23, 0, 0] })
    // Front lower bumper lip & corner turn-signal accents along hood nose
    k.box([0, 0.188, 0.166], [0.42, 0.034, 0.02], p.secondary)
    for (const s of [-1, 1]) {
      k.box([s * 0.16, 0.19, 0.175], [0.068, 0.018, 0.008], LIGHT)
      k.box([s * 0.148, 0.258, 0.158], [0.088, 0.052, 0.012], p.secondary, { rotation: [-0.23, 0, 0] })
      k.box([s * 0.148, 0.258, 0.162], [0.072, 0.038, 0.01], p.primary, { rotation: [-0.23, 0, 0] })
    }
    // Crisp white backing tile + Autobot emblem right on the red hood front
    k.box([0, 0.25, 0.16], [0.068, 0.068, 0.008], p.accent)
    chestEmblem(k, r.faction, [0, 0.25, 0.165])
    // Mechanical white & black waist resting on y = 0
    k.box([0, 0.115, 0], [0.29, 0.155, 0.19], p.accent)
    k.box([0, 0.04, 0], [0.31, 0.08, 0.2], p.secondary)
    for (const y of [0.098, 0.132]) k.box([0, y, 0.098], [0.155, 0.016, 0.012], p.secondary)
    k.box([0, 0.045, 0.104], [0.088, 0.055, 0.016], SILVER)
    // Twin-nozzle white & silver rocket jetpack mounted solidly on back (z = -0.15)
    k.box([0, 0.34, -0.148], [0.23, 0.22, 0.092], p.accent)
    k.box([0, 0.345, -0.196], [0.062, 0.145, 0.016], p.secondary)
    for (const s of [-1, 1]) {
      k.cylinder([s * 0.1, 0.35, -0.165], 0.046, 0.046, 0.22, 8, p.accent, { cap: SILVER, bottomCap: true })
      k.cylinder([s * 0.1, 0.205, -0.165], 0.036, 0.052, 0.085, 8, SILVER, { cap: DARK, bottomCap: true })
      k.box([s * 0.152, 0.385, -0.162], [0.04, 0.105, 0.028], p.primary, { rotation: [0, 0, -s * 0.18] })
    }
  },

  arms(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    for (const s of [-1, 1]) {
      // Bold red armored shoulder
      k.box([s * 0.3, 0.49, 0], [0.19, 0.175, 0.24], p.primary)
      k.box([s * 0.3, 0.585, 0], [0.155, 0.025, 0.2], p.primary)
      k.box([s * 0.398, 0.49, 0], [0.016, 0.09, 0.12], p.secondary)
      // Black bicep & elbow ring
      k.box([s * 0.3, 0.37, 0], [0.115, 0.095, 0.12], p.secondary)
      k.cylinder([s * 0.3, 0.335, 0], 0.054, 0.054, 0.13, 8, GUNMETAL, { axis: 'x', cap: p.secondary, bottomCap: true })
      // Crisp white forearm
      k.box([s * 0.3, 0.205, 0.005], [0.136, 0.225, 0.155], p.accent)
      k.box([s * 0.372, 0.21, 0.005], [0.02, 0.155, 0.11], p.accent)
      k.box([s * 0.3, 0.1, 0.005], [0.142, 0.026, 0.16], p.secondary)
      // Dark fist resting cleanly on y = 0
      k.box([s * 0.3, 0.048, 0.015], [0.11, 0.096, 0.125], p.secondary)
      k.box([s * 0.3, 0.045, 0.08], [0.084, 0.052, 0.014], GUNMETAL)
    }
    // Iconic white-and-silver Shoulder Rocket Launcher mounted solidly on right shoulder (x = -0.28)
    k.box([-0.28, 0.6, -0.02], [0.068, 0.065, 0.095], p.secondary)
    k.box([-0.28, 0.66, -0.015], [0.11, 0.1, 0.22], p.accent)
    k.box([-0.338, 0.66, -0.015], [0.014, 0.045, 0.18], p.secondary)
    k.cylinder([-0.28, 0.66, -0.135], 0.04, 0.032, 0.03, 6, GUNMETAL, { axis: 'z', cap: DARK, bottomCap: true })
    k.cylinder([-0.28, 0.66, 0.105], 0.044, 0.044, 0.036, 8, DARK, { axis: 'z', cap: DARK, bottomCap: true })
    k.cylinder([-0.28, 0.66, 0.145], 0.032, 0.036, 0.062, 8, SILVER, { axis: 'z', cap: SILVER, bottomCap: true })
    k.cylinder([-0.28, 0.66, 0.172], 0.035, 0.035, 0.014, 8, p.primary, { axis: 'z', cap: p.primary, bottomCap: true })
    k.cylinder([-0.28, 0.66, 0.21], 0.006, 0.032, 0.072, 8, CHROME, { axis: 'z', cap: CHROME, bottomCap: true })
  },

  legs(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Black pelvis & white center codpiece (front face at z = 0.1125)
    k.box([0, 0.565, 0], [0.32, 0.125, 0.2], p.secondary)
    k.box([0, 0.548, 0.095], [0.1, 0.135, 0.035], p.accent)
    for (const s of [-1, 1]) {
      k.box([s * 0.115, 0.565, 0.09], [0.095, 0.085, 0.03], p.secondary)
      // Hip joint & crisp white thigh
      k.box([s * 0.105, 0.495, 0], [0.1, 0.06, 0.12], p.secondary)
      k.box([s * 0.105, 0.415, 0], [0.125, 0.165, 0.155], p.accent)
      k.box([s * 0.105, 0.325, 0.005], [0.11, 0.055, 0.14], p.secondary)
      // Chunky red Lamborghini rear-section shin with black louvers
      k.box([s * 0.105, 0.195, -0.005], [0.165, 0.26, 0.21], p.primary)
      k.box([s * 0.105, 0.305, 0.095], [0.135, 0.075, 0.04], p.primary)
      k.box([s * 0.105, 0.2, 0.104], [0.12, 0.12, 0.016], p.secondary)
      k.box([s * 0.105, 0.225, 0.113], [0.11, 0.016, 0.008], p.primary)
      k.box([s * 0.105, 0.175, 0.113], [0.11, 0.016, 0.008], p.primary)
      k.box([s * 0.105, 0.2, -0.112], [0.12, 0.14, 0.014], p.secondary)
      // Car rear tire tucked cleanly on outer calf (x = ±0.205)
      k.cylinder([s * 0.205, 0.21, -0.015], 0.072, 0.072, 0.055, 8, TIRE, { axis: 'x', cap: TIRE, bottomCap: true })
      k.cylinder([s * 0.234, 0.21, -0.015], 0.04, 0.04, 0.008, 8, SILVER, { axis: 'x', cap: SILVER, bottomCap: true })
      // Sturdy black foot resting cleanly on y = 0
      k.box([s * 0.105, 0.045, 0.045], [0.175, 0.09, 0.28], p.secondary)
      k.box([s * 0.105, 0.065, 0.13], [0.14, 0.055, 0.1], p.primary)
    }
  },
}

function buildSportsCar(k: MeshKit, p: ToyPalette): void {
  // Razor-sharp red Lamborghini Countach LP500S wedge body (length 0.98, width ~0.52, height ~0.36)
  sideProfile(
    k,
    [
      [-0.49, 0.095],
      [0.49, 0.095],
      [0.49, 0.145],
      [0.22, 0.235],
      [-0.12, 0.275],
      [-0.48, 0.275],
      [-0.49, 0.21],
    ],
    0.48,
    p.primary,
  )
  // Wide dark-blue swept wedge windshield & flush red roof cap
  sideProfile(
    k,
    [
      [-0.22, 0.245],
      [0.24, 0.225],
      [0.01, 0.335],
      [-0.17, 0.335],
    ],
    0.39,
    p.trim,
  )
  k.box([0, 0.338, -0.08], [0.38, 0.02, 0.19], p.primary)
  // Front chin splitter, recessed pop-up headlight seams & hood NACA vent
  k.box([0, 0.095, 0.475], [0.47, 0.024, 0.055], p.secondary, { skip: ['back'] })
  k.box([0, 0.124, 0.493], [0.26, 0.024, 0.01], p.secondary, { skip: ['back'] })
  k.box([0, 0.215, 0.28], [0.14, 0.01, 0.065], p.secondary, { rotation: [0.32, 0, 0], skip: ['bottom'] })
  for (const s of [-1, 1]) {
    k.box([s * 0.17, 0.128, 0.494], [0.075, 0.022, 0.01], LIGHT, { skip: ['back'] })
    k.box([s * 0.15, 0.192, 0.355], [0.095, 0.008, 0.075], p.secondary, { rotation: [0.32, 0, 0], skip: ['bottom'] })
    k.box([s * 0.15, 0.195, 0.355], [0.08, 0.008, 0.06], p.primary, { rotation: [0.32, 0, 0], skip: ['bottom'] })
    // Angular black Countach side air-intakes & upper shoulder intake scoops
    k.box([s * 0.244, 0.188, -0.12], [0.028, 0.065, 0.16], p.secondary, { skip: [s > 0 ? 'left' : 'right'] })
    k.box([s * 0.226, 0.275, -0.16], [0.048, 0.042, 0.15], p.primary, { skip: ['bottom'] })
    k.box([s * 0.226, 0.275, -0.084], [0.036, 0.032, 0.012], p.secondary, { skip: ['back'] })
  }
  // Louvered black rear engine deck
  k.box([0, 0.278, -0.31], [0.28, 0.014, 0.22], p.secondary, { skip: ['bottom'] })
  for (let i = 0; i < 3; i++) k.box([0, 0.287, -0.24 - i * 0.065], [0.25, 0.008, 0.024], GUNMETAL, { skip: ['bottom'] })
  // Iconic wide red Countach rear wing spoiler on dual pylons
  for (const s of [-1, 1]) {
    k.box([s * 0.155, 0.31, -0.44], [0.026, 0.085, 0.065], p.primary, { skip: ['bottom', 'top'] })
    k.box([s * 0.256, 0.34, -0.445], [0.016, 0.052, 0.105], p.primary)
  }
  k.box([0, 0.352, -0.445], [0.52, 0.022, 0.1], p.primary)
  // Rear tail panel, taillights & dual exhaust pair
  k.box([0, 0.18, -0.493], [0.44, 0.075, 0.012], p.secondary, { skip: ['front'] })
  for (const s of [-1, 1]) {
    k.box([s * 0.16, 0.185, -0.498], [0.1, 0.038, 0.012], TAIL_LIGHT, { skip: ['front'] })
    k.box([s * 0.11, 0.115, -0.495], [0.055, 0.022, 0.03], SILVER, { skip: ['front'] })
  }
  toyWheels(k, [-0.22, 0.22], [-0.3, 0.3], 0.11, 0.085, SILVER)
}

// ---------------------------------------------------------------------------
// mecha-13: Sunstreaker (Yellow Modified Lamborghini Countach)
// ---------------------------------------------------------------------------

const SUNSTREAKER: CustomRobotSpec = {
  badges: {
    head: [0, 0.295, 0.135],
    arms: [0.3, 0.49, 0.124],
    legs: [0, 0.56, 0.115],
  },

  head(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Neck collar resting on y = 0
    k.cylinder([0, 0.03, 0], 0.062, 0.072, 0.06, 8, DARK, { cap: DARK, bottomCap: true })
    // Black helmet dome + yellow brow & forehead crest (front at z = 0.131)
    k.box([0, 0.175, -0.005], [0.24, 0.23, 0.22], p.secondary)
    k.box([0, 0.3, -0.005], [0.19, 0.04, 0.19], p.secondary)
    k.box([0, 0.26, 0.11], [0.22, 0.055, 0.044], p.primary)
    k.box([0, 0.3, 0.108], [0.082, 0.055, 0.046], p.primary)
    // Iconic towering swept-up yellow ear-crest blades (rising to y = 0.39)
    symPrismXY(
      k,
      0.005,
      0.076,
      [
        [0.11, 0.16],
        [0.165, 0.18],
        [0.205, 0.39],
        [0.145, 0.38],
        [0.11, 0.28],
      ],
      p.primary,
    )
    for (const s of [-1, 1]) {
      k.box([s * 0.135, 0.19, 0.005], [0.055, 0.135, 0.115], p.primary)
      k.box([s * 0.158, 0.285, 0.04], [0.02, 0.11, 0.012], p.secondary, { rotation: [0, 0, -s * 0.18] })
      k.box([s * 0.105, 0.15, 0.085], [0.045, 0.155, 0.08], p.secondary)
    }
    // Crisp silver face, bright blue eyes & angular chin
    k.box([0, 0.155, 0.102], [0.165, 0.165, 0.042], p.accent)
    for (const s of [-1, 1]) k.box([s * 0.042, 0.2, 0.126], [0.05, 0.028, 0.012], EYE_BLUE)
    k.box([0, 0.182, 0.126], [0.022, 0.045, 0.012], p.accent)
    k.box([0, 0.132, 0.125], [0.06, 0.012, 0.008], DARK)
    k.box([0, 0.095, 0.12], [0.07, 0.04, 0.02], p.secondary)
  },

  torso(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Bright yellow torso block formed from car roof & sloped windshield
    k.box([0, 0.34, 0], [0.43, 0.32, 0.23], p.primary)
    sideProfile(
      k,
      [
        [0.06, 0.175],
        [0.16, 0.175],
        [0.16, 0.26],
        [0.125, 0.485],
        [0.06, 0.485],
      ],
      0.37,
      p.primary,
    )
    // Large angled dark-framed glass windshield right across chest
    k.box([0, 0.368, 0.147], [0.31, 0.185, 0.02], DARK, { rotation: [-0.154, 0, 0] })
    k.box([0, 0.368, 0.154], [0.27, 0.15, 0.014], GLASS, { rotation: [-0.154, 0, 0] })
    k.box([-0.06, 0.382, 0.162], [0.032, 0.115, 0.006], CHROME, { rotation: [-0.154, 0, 0.35] })
    for (const s of [-1, 1]) k.box([s * 0.205, 0.33, 0.075], [0.03, 0.24, 0.08], p.trim)
    // Neck collar socket
    k.box([0, 0.495, -0.01], [0.2, 0.035, 0.16], p.secondary)
    // Autobot emblem cleanly on yellow lower chest front
    chestEmblem(k, r.faction, [0, 0.2, 0.162])
    // Black waist with crimson belt & silver buckle resting on y = 0
    k.box([0, 0.115, 0], [0.3, 0.15, 0.2], p.secondary)
    k.box([0, 0.04, 0], [0.32, 0.08, 0.21], p.secondary)
    k.box([0, 0.065, 0.01], [0.33, 0.048, 0.215], p.trim)
    k.box([0, 0.065, 0.12], [0.095, 0.06, 0.018], p.accent)
    for (const s of [-1, 1]) k.box([s * 0.07, 0.135, 0.105], [0.08, 0.032, 0.014], p.accent)
    // Iconic twin chrome supercharger air-intake engine blocks rising behind shoulders/neck (y = 0.42..0.64)
    // Positioned cleanly behind helmet skull (z <= -0.12) with solid overlap into torso backpack
    k.box([0, 0.34, -0.15], [0.34, 0.26, 0.105], p.secondary)
    for (const s of [-1, 1]) {
      k.box([s * 0.165, 0.32, -0.15], [0.055, 0.2, 0.085], p.primary)
      k.box([s * 0.135, 0.45, -0.165], [0.09, 0.18, 0.09], p.accent)
      k.box([s * 0.135, 0.58, -0.17], [0.092, 0.12, 0.088], CHROME)
      k.box([s * 0.135, 0.59, -0.124], [0.072, 0.07, 0.012], DARK)
      k.cylinder([s * 0.135, 0.59, -0.128], 0.02, 0.02, 0.022, 6, p.trim, { axis: 'z', cap: DARK, bottomCap: true })
      k.cylinder([s * 0.135, 0.41, -0.218], 0.022, 0.022, 0.26, 6, SILVER, { cap: DARK, bottomCap: true })
    }
  },

  arms(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    for (const s of [-1, 1]) {
      // Bold yellow shoulder with crimson-red side stripe
      k.box([s * 0.3, 0.49, 0], [0.195, 0.18, 0.24], p.primary)
      k.box([s * 0.3, 0.59, -0.005], [0.15, 0.03, 0.19], p.primary)
      k.box([s * 0.4, 0.495, 0], [0.016, 0.065, 0.21], p.trim)
      k.box([s * 0.4, 0.445, 0], [0.014, 0.025, 0.19], p.secondary)
      // Black upper arm & silver elbow drum
      k.box([s * 0.3, 0.37, 0], [0.11, 0.11, 0.12], p.secondary)
      k.cylinder([s * 0.3, 0.325, 0], 0.052, 0.052, 0.125, 8, SILVER, { axis: 'x', cap: DARK, bottomCap: true })
      // Chunky bright yellow forearm with chrome wrist vents
      k.box([s * 0.3, 0.2, 0.005], [0.145, 0.225, 0.165], p.primary)
      k.box([s * 0.376, 0.205, 0.005], [0.022, 0.18, 0.13], p.primary)
      k.box([s * 0.3, 0.145, 0.092], [0.095, 0.075, 0.016], CHROME)
      k.box([s * 0.3, 0.145, 0.102], [0.075, 0.016, 0.008], DARK)
      k.box([s * 0.388, 0.145, 0.005], [0.014, 0.075, 0.08], CHROME)
      // Dark fist resting cleanly on y = 0
      k.box([s * 0.3, 0.048, 0.015], [0.11, 0.096, 0.125], p.secondary)
      k.box([s * 0.3, 0.046, 0.08], [0.085, 0.05, 0.012], GUNMETAL)
    }
  },

  legs(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Black pelvis & yellow center codpiece (front face at z = 0.111)
    k.box([0, 0.565, 0], [0.32, 0.125, 0.2], p.secondary)
    k.box([0, 0.555, 0.095], [0.095, 0.12, 0.032], p.primary)
    for (const s of [-1, 1]) {
      // Sleek black thigh with silver mechanical accent
      k.box([s * 0.105, 0.42, 0], [0.12, 0.18, 0.15], p.secondary)
      k.box([s * 0.105, 0.42, 0.078], [0.05, 0.11, 0.014], p.accent)
      // Bright yellow Lamborghini front-nose shin with crimson knee accent
      k.box([s * 0.105, 0.195, -0.005], [0.165, 0.26, 0.205], p.primary)
      k.box([s * 0.105, 0.21, 0.102], [0.135, 0.21, 0.025], p.primary)
      k.box([s * 0.105, 0.31, 0.102], [0.125, 0.055, 0.035], p.trim)
      k.box([s * 0.105, 0.16, 0.116], [0.095, 0.045, 0.01], p.secondary)
      // Front car tire mounted on outer knee/upper calf
      k.cylinder([s * 0.205, 0.25, -0.01], 0.068, 0.068, 0.055, 8, TIRE, { axis: 'x', cap: TIRE, bottomCap: true })
      k.cylinder([s * 0.234, 0.25, -0.01], 0.038, 0.038, 0.008, 8, CHROME, { axis: 'x', cap: CHROME, bottomCap: true })
      // Wide yellow-accented black wedge foot resting cleanly on y = 0
      k.box([s * 0.105, 0.042, 0.045], [0.18, 0.084, 0.29], p.secondary)
      k.box([s * 0.105, 0.072, 0.115], [0.155, 0.055, 0.14], p.primary, { rotation: [0.22, 0, 0] })
      k.box([s * 0.105, 0.055, 0.185], [0.095, 0.02, 0.012], LIGHT)
    }
  },
}

function buildSuperCar(k: MeshKit, p: ToyPalette): void {
  // Aggressive yellow modified Countach wedge (length 1.02, width ~0.54, height 0.46)
  sideProfile(
    k,
    [
      [-0.51, 0.095],
      [0.51, 0.095],
      [0.51, 0.15],
      [0.23, 0.245],
      [-0.1, 0.28],
      [-0.5, 0.28],
      [-0.51, 0.215],
    ],
    0.5,
    p.primary,
  )
  // Sleek black cabin roof with tinted cyan windshield
  sideProfile(
    k,
    [
      [-0.14, 0.25],
      [0.25, 0.235],
      [0.06, 0.34],
      [-0.09, 0.34],
    ],
    0.4,
    GLASS,
  )
  k.box([0, 0.344, -0.015], [0.4, 0.024, 0.175], p.secondary)
  // Crimson side trim stripes, black side skirts, and cabin rear pillars
  for (const s of [-1, 1]) {
    k.box([s * 0.205, 0.295, -0.095], [0.025, 0.085, 0.08], p.secondary, { skip: ['bottom'] })
    k.box([s * 0.253, 0.185, 0.02], [0.014, 0.036, 0.72], p.trim, { skip: [s > 0 ? 'left' : 'right'] })
    k.box([s * 0.252, 0.115, 0], [0.016, 0.035, 0.48], p.secondary, { skip: [s > 0 ? 'left' : 'right'] })
  }
  // Massive gleaming chrome twin-intake supercharger blower protruding out of rear engine bay (y = 0.28..0.46)
  k.box([0, 0.285, -0.25], [0.34, 0.03, 0.32], p.secondary, { skip: ['bottom'] })
  k.box([0, 0.325, -0.23], [0.27, 0.08, 0.22], p.accent, { skip: ['bottom'] })
  for (const s of [-1, 1]) {
    k.cylinder([s * 0.085, 0.385, -0.22], 0.056, 0.056, 0.21, 6, CHROME, { axis: 'z', cap: CHROME, bottomCap: true })
    k.cylinder([s * 0.155, 0.305, -0.41], 0.022, 0.022, 0.18, 6, CHROME, { axis: 'z', cap: DARK, bottomCap: true })
  }
  k.box([0, 0.435, -0.205], [0.25, 0.05, 0.18], CHROME)
  for (const s of [-1, 1]) {
    k.box([s * 0.075, 0.435, -0.112], [0.085, 0.034, 0.012], DARK, { skip: ['back'] })
    k.box([s * 0.075, 0.435, -0.105], [0.045, 0.016, 0.008], p.trim, { skip: ['back'] })
  }
  // Sporty black rear wing behind supercharger
  for (const s of [-1, 1]) k.box([s * 0.19, 0.315, -0.47], [0.025, 0.075, 0.06], p.secondary, { skip: ['bottom', 'top'] })
  k.box([0, 0.355, -0.475], [0.54, 0.022, 0.09], p.secondary)
  // Front splitter, headlights & rear taillights
  k.box([0, 0.1, 0.495], [0.49, 0.026, 0.06], p.secondary, { skip: ['back'] })
  k.box([0, 0.185, -0.513], [0.46, 0.07, 0.012], p.secondary, { skip: ['front'] })
  for (const s of [-1, 1]) {
    k.box([s * 0.17, 0.145, 0.513], [0.095, 0.03, 0.012], LIGHT, { skip: ['back'] })
    k.box([s * 0.165, 0.188, -0.518], [0.1, 0.036, 0.012], TAIL_LIGHT, { skip: ['front'] })
  }
  toyWheels(k, [-0.225, 0.225], [-0.31, 0.31], 0.115, 0.09, SILVER)
}

// ---------------------------------------------------------------------------
// mecha-14: Cliffjumper (Red Compact Warrior with Bull Horns)
// ---------------------------------------------------------------------------

const CLIFFJUMPER: CustomRobotSpec = {
  badges: {
    head: [0, 0.292, 0.142],
    arms: [0.3, 0.49, 0.122],
    legs: [0, 0.56, 0.118],
  },

  head(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Neck collar resting on y = 0
    k.cylinder([0, 0.03, 0], 0.062, 0.072, 0.06, 8, DARK, { cap: DARK, bottomCap: true })
    // Chunky bright red helmet & central slate-grey crest (forehead front at z = 0.138)
    k.box([0, 0.175, -0.005], [0.26, 0.235, 0.23], p.primary)
    k.box([0, 0.3, -0.005], [0.21, 0.04, 0.2], p.primary)
    k.box([0, 0.255, 0.115], [0.22, 0.05, 0.04], p.primary)
    k.box([0, 0.325, 0.01], [0.068, 0.055, 0.21], p.secondary)
    k.box([0, 0.292, 0.122], [0.075, 0.055, 0.032], p.secondary)
    // Two bold curved bull-like temple horns (red bases curving out & up to silver tips, y = 0.22..0.375)
    symPrismXY(
      k,
      0.03,
      0.052,
      [
        [0.12, 0.22],
        [0.185, 0.245],
        [0.21, 0.305],
        [0.155, 0.305],
        [0.12, 0.275],
      ],
      p.primary,
    )
    symPrismXY(
      k,
      0.034,
      0.042,
      [
        [0.155, 0.295],
        [0.21, 0.295],
        [0.218, 0.345],
        [0.195, 0.375],
        [0.168, 0.34],
      ],
      p.accent,
    )
    // Chunky red cheek-guards, silver face & bright blue eyes
    for (const s of [-1, 1]) k.box([s * 0.135, 0.145, 0.045], [0.055, 0.15, 0.13], p.primary)
    k.box([0, 0.155, 0.105], [0.17, 0.165, 0.045], p.accent)
    for (const s of [-1, 1]) k.box([s * 0.042, 0.2, 0.13], [0.052, 0.03, 0.012], p.trim)
    k.box([0, 0.18, 0.13], [0.022, 0.042, 0.012], p.accent)
    k.box([0, 0.132, 0.129], [0.065, 0.014, 0.008], DARK)
    k.box([0, 0.095, 0.124], [0.075, 0.042, 0.022], p.secondary)
  },

  torso(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Compact heroic boxy red Porsche roof-and-windshield chest
    k.box([0, 0.33, 0], [0.43, 0.34, 0.25], p.primary)
    k.box([0, 0.325, 0.125], [0.37, 0.3, 0.06], p.primary)
    // Twin sky-blue windshield glass panels with dark surround & red center pillar
    k.box([0, 0.375, 0.156], [0.33, 0.145, 0.012], DARK)
    for (const s of [-1, 1]) {
      k.box([s * 0.082, 0.375, 0.162], [0.135, 0.115, 0.012], p.trim)
      k.box([s * 0.125, 0.235, 0.157], [0.065, 0.075, 0.014], p.secondary)
    }
    k.box([0, 0.375, 0.162], [0.024, 0.13, 0.014], p.primary)
    k.box([0, 0.495, -0.01], [0.2, 0.035, 0.17], p.secondary)
    // Silver backing tile + Autobot emblem cleanly on front chest
    k.box([0, 0.21, 0.155], [0.068, 0.068, 0.008], p.accent)
    chestEmblem(k, r.faction, [0, 0.21, 0.158])
    // Slate-grey waist & belt with silver buckle resting on y = 0
    k.box([0, 0.085, 0], [0.32, 0.17, 0.21], p.secondary)
    k.box([0, 0.055, 0.008], [0.335, 0.055, 0.22], DARK)
    k.box([0, 0.055, 0.122], [0.105, 0.065, 0.018], p.accent)
    for (const s of [-1, 1]) k.box([s * 0.085, 0.125, 0.11], [0.07, 0.032, 0.012], p.accent)
    // Compact rear bumper & hatch spoiler backpack
    k.box([0, 0.34, -0.145], [0.32, 0.23, 0.075], p.primary)
    k.box([0, 0.245, -0.185], [0.34, 0.055, 0.035], DARK)
    k.box([0, 0.44, -0.185], [0.35, 0.032, 0.04], DARK)
    for (const s of [-1, 1]) k.box([s * 0.105, 0.31, -0.185], [0.075, 0.038, 0.012], TAIL_LIGHT)
  },

  arms(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    for (const s of [-1, 1]) {
      // Chunky red shoulder with dark side car wheel
      k.box([s * 0.3, 0.49, 0], [0.19, 0.175, 0.235], p.primary)
      k.box([s * 0.3, 0.585, 0], [0.155, 0.025, 0.19], p.primary)
      k.cylinder([s * 0.405, 0.49, -0.01], 0.068, 0.068, 0.045, 8, TIRE, { axis: 'x', cap: TIRE, bottomCap: true })
      k.cylinder([s * 0.43, 0.49, -0.01], 0.036, 0.036, 0.008, 8, p.accent, { axis: 'x', cap: p.accent, bottomCap: true })
      // Upper arm & elbow joint
      k.box([s * 0.3, 0.37, 0], [0.11, 0.095, 0.115], DARK)
      k.cylinder([s * 0.3, 0.33, 0], 0.052, 0.052, 0.125, 8, p.accent, { axis: 'x', cap: DARK, bottomCap: true })
      // Sturdy slate-grey forearm with red outer plate & dark fist resting on y = 0
      k.box([s * 0.3, 0.205, 0.005], [0.135, 0.225, 0.155], p.secondary)
      k.box([s * 0.3, 0.215, 0.088], [0.095, 0.14, 0.016], p.primary)
      k.box([s * 0.3, 0.048, 0.015], [0.11, 0.096, 0.125], DARK)
    }
    // Oversized silver Glass-Gas Bazooka Cannon mounted solidly along right forearm (x = -0.37, aiming +z)
    k.box([-0.35, 0.245, 0.03], [0.095, 0.075, 0.13], DARK)
    k.cylinder([-0.385, 0.25, 0.055], 0.05, 0.05, 0.34, 8, p.accent, { axis: 'z', cap: DARK, bottomCap: true })
    k.cylinder([-0.385, 0.25, 0.12], 0.056, 0.056, 0.048, 8, DARK, { axis: 'z', cap: DARK, bottomCap: true })
    // Flared bazooka muzzle bell at front (+z) and blast cone at rear (-z)
    k.cylinder([-0.385, 0.25, 0.265], 0.072, 0.048, 0.095, 8, p.accent, { axis: 'z', cap: DARK, bottomCap: true })
    k.cylinder([-0.385, 0.25, -0.145], 0.044, 0.06, 0.07, 6, DARK, { axis: 'z', cap: DARK, bottomCap: true })
    // Top targeting scope on bazooka
    k.box([-0.385, 0.312, 0.04], [0.036, 0.038, 0.12], GUNMETAL)
    k.box([-0.385, 0.312, 0.104], [0.026, 0.024, 0.01], p.trim)
  },

  legs(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Compact slate-grey pelvis (front face at z = 0.114)
    k.box([0, 0.565, 0], [0.33, 0.125, 0.205], p.secondary)
    k.box([0, 0.555, 0.098], [0.105, 0.125, 0.032], p.secondary)
    for (const s of [-1, 1]) {
      k.box([s * 0.12, 0.57, 0.1], [0.08, 0.05, 0.02], p.accent)
      // Sturdy compact slate-grey thigh & dark knee
      k.box([s * 0.105, 0.425, 0], [0.13, 0.17, 0.155], p.secondary)
      k.box([s * 0.105, 0.33, 0], [0.11, 0.055, 0.135], DARK)
      // Boxy red car-rear shin with outer calf tire (x = ±0.20)
      k.box([s * 0.105, 0.2, -0.005], [0.168, 0.255, 0.205], p.primary)
      k.box([s * 0.105, 0.305, 0.095], [0.138, 0.065, 0.035], p.primary)
      k.box([s * 0.105, 0.195, 0.102], [0.115, 0.13, 0.016], p.secondary)
      k.box([s * 0.105, 0.225, 0.112], [0.09, 0.028, 0.01], p.accent)
      k.cylinder([s * 0.2, 0.205, -0.015], 0.066, 0.066, 0.052, 8, TIRE, { axis: 'x', cap: TIRE, bottomCap: true })
      k.cylinder([s * 0.228, 0.205, -0.015], 0.036, 0.036, 0.008, 8, p.accent, { axis: 'x', cap: p.accent, bottomCap: true })
      // Blocky grey-and-red foot resting cleanly on y = 0
      k.box([s * 0.105, 0.045, 0.045], [0.18, 0.09, 0.27], p.secondary)
      k.box([s * 0.105, 0.072, 0.115], [0.15, 0.06, 0.125], p.primary)
      k.box([s * 0.105, 0.045, 0.182], [0.165, 0.038, 0.018], DARK)
    }
  },
}

function buildHatchback(k: MeshKit, p: ToyPalette): void {
  // Compact sporty red Porsche 924 Turbo hatchback (length ~0.83, width ~0.49, height ~0.39)
  sideProfile(
    k,
    [
      [-0.39, 0.095],
      [0.39, 0.095],
      [0.39, 0.2],
      [0.18, 0.25],
      [-0.38, 0.26],
      [-0.39, 0.22],
    ],
    0.45,
    p.primary,
  )
  // Fastback rear hatch window & sloped front windshield under crisp red roof
  sideProfile(
    k,
    [
      [-0.33, 0.25],
      [0.19, 0.242],
      [0.05, 0.375],
      [-0.14, 0.375],
    ],
    0.38,
    p.trim,
  )
  k.box([0, 0.378, -0.045], [0.37, 0.022, 0.2], p.primary, { skip: ['bottom'] })
  k.box([0, 0.248, 0.25], [0.11, 0.016, 0.075], DARK, { rotation: [0.23, 0, 0], skip: ['bottom'] })
  // Bold black rear decklip spoiler wrapping rear hatch
  k.box([0, 0.285, -0.37], [0.46, 0.04, 0.075], DARK)
  for (const s of [-1, 1]) {
    k.box([s * 0.192, 0.31, -0.05], [0.016, 0.125, 0.045], p.primary, { skip: [s > 0 ? 'left' : 'right'] })
    k.box([s * 0.222, 0.275, -0.31], [0.024, 0.036, 0.11], DARK, { skip: ['bottom'] })
    k.box([s * 0.228, 0.18, 0], [0.012, 0.022, 0.52], p.secondary, { skip: [s > 0 ? 'left' : 'right'] })
  }
  // Black front & rear rubberized impact bumpers, recessed sport lamps & taillight bar
  k.box([0, 0.145, 0.398], [0.465, 0.052, 0.038], p.secondary, { skip: ['back'] })
  k.box([0, 0.145, -0.398], [0.465, 0.052, 0.038], p.secondary, { skip: ['front'] })
  k.box([0, 0.185, 0.393], [0.16, 0.026, 0.01], DARK, { skip: ['back'] })
  for (const s of [-1, 1]) {
    k.box([s * 0.15, 0.185, 0.394], [0.09, 0.032, 0.014], DARK, { skip: ['back'] })
    k.box([s * 0.15, 0.185, 0.4], [0.072, 0.022, 0.01], LIGHT, { skip: ['back'] })
  }
  k.box([0, 0.205, -0.394], [0.42, 0.042, 0.014], DARK, { skip: ['front'] })
  k.box([0, 0.205, -0.4], [0.38, 0.028, 0.01], TAIL_LIGHT, { skip: ['front'] })
  toyWheels(k, [-0.205, 0.205], [-0.245, 0.245], 0.105, 0.08, p.accent)
}

export const AUTOBOT_CARS: RobotGroupBundle = {
  robots: {
    'mecha-12': SIDESWIPE,
    'mecha-13': SUNSTREAKER,
    'mecha-14': CLIFFJUMPER,
  },
  vehicles: {
    'sports-car': buildSportsCar,
    'super-car': buildSuperCar,
    hatchback: buildHatchback,
  },
}
