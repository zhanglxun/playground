import type { MeshKit, V3 } from '../meshKit'
import type { MechaRobot, ToyPalette } from '../toyCatalog'
import {
  CHROME,
  DARK,
  EYE_RED,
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
 * Mirror a CCW convex 2D profile across X when `side < 0`, reversing vertex order
 * so every extruded face keeps outward-pointing normals on both left and right halves.
 */
function wingPrism(
  k: MeshKit,
  center: V3,
  profilePos: Profile2D,
  depth: number,
  color: string,
  side: 1 | -1,
  rotation: V3 = [0, 0, 0],
): void {
  const profile: Profile2D =
    side > 0 ? profilePos : [...profilePos].reverse().map(([x, y]) => [-x, y] as const)
  k.prism(center, profile, depth, color, rotation)
}

// =============================================================================
// mecha-10: Shatter (2018 Movie Red Triple-Changer — 1971 Plymouth GTX / Harrier)
// =============================================================================

const SHATTER_SPEC: CustomRobotSpec = {
  badges: {
    head: [0, 0.26, 0.132],
    arms: [0.31, 0.49, 0.121],
    legs: [0, 0.565, 0.112],
  },

  head(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Neck column resting cleanly on y = 0 and overlapping cranium
    k.cylinder([0, 0.04, 0], 0.055, 0.055, 0.08, 8, p.secondary, { cap: null, bottomCap: true })
    // Sleek angular feminine battle-mask helmet cranium
    k.box([0, 0.18, -0.01], [0.23, 0.22, 0.21], p.primary)
    k.box([0, 0.295, -0.015], [0.18, 0.045, 0.18], p.primary, { skip: ['bottom'] })
    k.box([0, 0.315, 0.005], [0.042, 0.04, 0.15], p.secondary, { skip: ['bottom'] })
    // Forehead brow overhang (carries standalone head faction badge flush at z = 0.132)
    k.box([0, 0.26, 0.102], [0.19, 0.05, 0.056], p.primary)
    k.box([0, 0.232, 0.118], [0.032, 0.045, 0.028], p.primary)
    // Dark gunmetal sculpted face plate
    k.box([0, 0.162, 0.094], [0.165, 0.155, 0.036], p.secondary, { skip: ['back'] })
    // Sharp menacing slanted red optics & twin swept-back crown horns
    for (const s of [-1, 1] as const) {
      k.box([s * 0.044, 0.195, 0.116], [0.054, 0.022, 0.012], EYE_RED, {
        rotation: [0, 0, -s * 0.18],
        skip: ['back'],
      })
      k.box([s * 0.105, 0.148, 0.072], [0.044, 0.135, 0.07], p.primary, { rotation: [0, s * 0.24, -s * 0.1] })
      k.box([s * 0.125, 0.18, -0.02], [0.034, 0.13, 0.13], p.secondary)
      // Twin swept-back angular crown horns framing forehead
      k.box([s * 0.108, 0.268, 0.018], [0.048, 0.088, 0.078], p.primary, { rotation: [-0.34, 0, -s * 0.24] })
      k.box([s * 0.142, 0.34, -0.028], [0.032, 0.155, 0.072], p.primary, { rotation: [-0.42, 0, -s * 0.22] })
      k.box([s * 0.126, 0.322, -0.01], [0.016, 0.11, 0.028], p.accent, { rotation: [-0.42, 0, -s * 0.22] })
    }
    // Silver battle-chin guard & angular mouthplate
    k.box([0, 0.145, 0.114], [0.09, 0.038, 0.02], p.accent, { skip: ['back'] })
    k.box([0, 0.1, 0.106], [0.085, 0.055, 0.036], p.accent)
  },

  torso(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Narrower tapered gunmetal waist (overlaps chest cleanly) with silver rib armor
    k.box([0, 0.1, 0], [0.25, 0.2, 0.17], p.secondary)
    k.box([0, 0.05, 0.092], [0.15, 0.034, 0.028], p.accent, { skip: ['back'] })
    k.box([0, 0.1, 0.092], [0.17, 0.034, 0.028], p.accent, { skip: ['back'] })
    k.box([0, 0.15, 0.092], [0.19, 0.034, 0.028], p.accent, { skip: ['back'] })
    for (const s of [-1, 1] as const) {
      k.box([s * 0.135, 0.12, 0.015], [0.045, 0.14, 0.13], GUNMETAL, { rotation: [0, 0, -s * 0.16] })
    }

    // Sculpted 1971 Plymouth GTX red muscle-car hood & quad-headlight grille chest
    k.box([0, 0.33, 0.005], [0.41, 0.3, 0.22], p.primary)
    k.box([0, 0.42, 0.102], [0.38, 0.12, 0.12], p.primary, { rotation: [0.24, 0, 0] })
    for (const s of [-1, 1] as const) {
      k.box([s * 0.095, 0.438, 0.14], [0.075, 0.04, 0.04], p.secondary, { rotation: [0.24, 0, 0] })
    }
    // Recessed dark front grille with horizontal silver bars & quad headlights
    k.box([0, 0.315, 0.124], [0.36, 0.11, 0.05], p.secondary, { skip: ['back'] })
    k.box([0, 0.315, 0.148], [0.038, 0.1, 0.014], p.primary, { skip: ['back'] })
    for (const y of [0.295, 0.335]) k.box([0, y, 0.148], [0.32, 0.01, 0.012], p.accent, { skip: ['back'] })
    for (const x of [-0.142, -0.092, 0.092, 0.142]) {
      k.cylinder([x, 0.315, 0.151], 0.017, 0.017, 0.012, 6, LIGHT, { axis: 'z', cap: LIGHT })
    }
    // Twin silver bumper bars framing the grille
    k.box([0, 0.375, 0.146], [0.38, 0.022, 0.026], p.accent, { skip: ['back'] })
    k.box([0, 0.252, 0.148], [0.39, 0.028, 0.032], p.accent, { skip: ['back'] })
    // Lower sternum plate carrying Decepticon emblem cleanly on front surface
    k.box([0, 0.21, 0.12], [0.22, 0.09, 0.068], p.primary)
    chestEmblem(k, r.faction, [0, 0.21, 0.16])

    // Collarbone armor connecting cleanly to head neck
    k.box([0, 0.49, 0.01], [0.24, 0.05, 0.16], p.secondary, { skip: ['bottom'] })
    for (const s of [-1, 1] as const) {
      k.box([s * 0.14, 0.488, 0.02], [0.09, 0.055, 0.18], p.primary, { skip: ['bottom'] })
    }

    // Rear jump-jet thruster spine pack
    k.box([0, 0.33, -0.14], [0.22, 0.3, 0.1], p.secondary, { skip: ['front'] })
    k.box([0, 0.43, -0.15], [0.2, 0.12, 0.11], p.primary, { skip: ['front'] })
    for (const s of [-1, 1] as const) {
      k.group([s * 0.075, 0.2, -0.172], [0.35, 0, 0], () => {
        k.cylinder([0, 0, 0], 0.032, 0.042, 0.09, 6, GUNMETAL, { cap: null, bottomCap: true })
      })
    }
  },

  arms(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    const wingShape: Profile2D = [
      [-0.02, -0.06],
      [0.34, 0.26],
      [0.28, 0.37],
      [-0.02, 0.12],
    ]
    const wingSubFlap: Profile2D = [
      [0.01, -0.04],
      [0.24, 0.16],
      [0.2, 0.23],
      [0.01, 0.06],
    ]

    for (const s of [-1, 1] as const) {
      // Shoulder joint bridging solidly into torso side
      k.box([s * 0.25, 0.49, 0], [0.12, 0.11, 0.13], p.secondary)
      // Sleek crimson car-door shoulder pauldron with dark window trim
      k.box([s * 0.315, 0.5, 0], [0.14, 0.17, 0.22], p.primary, { rotation: [0, 0, -s * 0.12] })
      k.box([s * 0.34, 0.585, -0.01], [0.12, 0.044, 0.2], p.primary, { rotation: [0, 0, -s * 0.28] })
      k.box([s * 0.388, 0.5, -0.01], [0.018, 0.095, 0.15], p.trim, { rotation: [0, 0, -s * 0.12] })
      k.box([s * 0.31, 0.49, 0.11], [0.09, 0.11, 0.014], p.accent, { skip: ['back'] })

      // Gunmetal upper arm & mechanical elbow
      k.box([s * 0.295, 0.365, 0], [0.095, 0.14, 0.11], p.secondary)
      k.cylinder([s * 0.295, 0.29, 0], 0.046, 0.046, 0.105, 6, p.accent, { axis: 'x', cap: DARK, bottomCap: true })

      // Sculpted crimson forearm & sleek dark fist
      k.box([s * 0.295, 0.185, 0.005], [0.115, 0.2, 0.135], p.primary)
      k.box([s * 0.295, 0.185, -0.02], [0.09, 0.19, 0.1], p.secondary)
      k.box([s * 0.295, 0.05, 0.015], [0.085, 0.09, 0.1], DARK)

      // Underslung/outer silver twin-barrel wrist blasters
      k.box([s * 0.362, 0.17, 0.03], [0.045, 0.145, 0.08], p.secondary)
      for (const dy of [-0.022, 0.022]) {
        k.cylinder([s * 0.368, 0.155 + dy, 0.112], 0.013, 0.015, 0.115, 6, p.accent, { axis: 'z', cap: DARK })
      }

      // Swept-up angular Harrier jump-jet wings solidly mounted via back shoulder struts
      k.box([s * 0.24, 0.49, -0.118], [0.11, 0.1, 0.11], p.secondary)
      k.group([s * 0.26, 0.5, -0.152], [0.12, -s * 0.24, 0], () => {
        wingPrism(k, [0, 0, 0], wingShape, 0.026, p.primary, s)
        wingPrism(k, [0, 0, -0.008], wingSubFlap, 0.032, p.secondary, s)
        k.box([s * 0.15, 0.24, 0.002], [0.022, 0.24, 0.028], p.accent, { rotation: [0, 0, -s * 0.85] })
      })
    }
  },

  legs(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Pelvis & crimson hip armor
    k.box([0, 0.57, 0], [0.29, 0.12, 0.19], p.secondary)
    k.box([0, 0.56, 0.095], [0.12, 0.11, 0.03], p.primary, { skip: ['back'] })

    for (const s of [-1, 1] as const) {
      k.box([s * 0.155, 0.555, 0.01], [0.045, 0.1, 0.15], p.primary, { rotation: [0, 0, s * 0.12] })
      // Hip joint & agile gunmetal thigh
      k.cylinder([s * 0.105, 0.51, 0], 0.048, 0.048, 0.09, 6, p.accent, { axis: 'x', cap: DARK, bottomCap: true })
      k.box([s * 0.105, 0.43, 0], [0.11, 0.19, 0.14], p.secondary)
      k.box([s * 0.105, 0.43, 0.072], [0.065, 0.14, 0.018], p.accent, { skip: ['back'] })
      // Silver mechanical knee joint
      k.cylinder([s * 0.105, 0.33, 0.015], 0.048, 0.048, 0.115, 6, p.accent, { axis: 'x', cap: DARK, bottomCap: true })

      // Sculpted red-and-gunmetal shin armor
      k.box([s * 0.105, 0.205, -0.01], [0.13, 0.25, 0.16], p.secondary)
      k.box([s * 0.105, 0.215, 0.075], [0.115, 0.23, 0.045], p.primary, { skip: ['back'] })
      k.box([s * 0.105, 0.335, 0.085], [0.09, 0.065, 0.04], p.primary, { rotation: [-0.2, 0, 0] })

      // Rear muscle-car wheel tucked onto outer shin
      k.cylinder([s * 0.178, 0.22, -0.01], 0.072, 0.072, 0.05, 8, TIRE, { axis: 'x', cap: TIRE, bottomCap: true })
      k.cylinder([s * 0.206, 0.22, -0.01], 0.04, 0.04, 0.008, 8, p.accent, {
        axis: 'x',
        cap: s > 0 ? p.accent : null,
        bottomCap: s < 0,
      })

      // Rear jump-jet exhaust nozzle on calf
      k.group([s * 0.105, 0.19, -0.102], [0.42, 0, 0], () => {
        k.cylinder([0, 0, 0], 0.032, 0.042, 0.085, 6, GUNMETAL, { cap: null, bottomCap: true })
      })

      // Sleek dark combat boots resting cleanly at y = 0
      k.box([s * 0.105, 0.085, 0.005], [0.095, 0.06, 0.12], p.accent)
      k.box([s * 0.105, 0.0375, 0.05], [0.14, 0.075, 0.25], DARK)
      k.box([s * 0.105, 0.062, 0.125], [0.11, 0.04, 0.1], p.primary, { rotation: [0.25, 0, 0] })
      k.box([s * 0.105, 0.03, -0.08], [0.085, 0.06, 0.08], p.secondary)
    }
  },
}

/** 1971 Plymouth GTX Cherry-Red Muscle Car (broad, long, flat boxy profile, min.y >= 0). */
function buildMuscleCar(k: MeshKit, p: ToyPalette): void {
  // Flat boxy red muscle-car body
  sideProfile(
    k,
    [
      [-0.53, 0.12],
      [0.53, 0.12],
      [0.52, 0.25],
      [0.18, 0.275],
      [-0.36, 0.28],
      [-0.53, 0.25],
    ],
    0.52,
    p.primary,
  )
  // Lower dark chassis sill & chrome side rocker trim
  k.box([0, 0.115, 0], [0.5, 0.04, 1.02], p.secondary, { skip: ['top'] })
  for (const s of [-1, 1] as const) {
    k.box([s * 0.264, 0.145, 0], [0.01, 0.016, 0.44], SILVER, { skip: ['top', 'bottom'] })
  }

  // Twin raised dark hood air-scoops with chrome trim
  for (const s of [-1, 1] as const) {
    k.box([s * 0.105, 0.288, 0.29], [0.11, 0.042, 0.25], p.secondary, { skip: ['bottom'] })
    k.box([s * 0.105, 0.292, 0.418], [0.118, 0.036, 0.016], CHROME, { skip: ['back', 'bottom'] })
    k.box([s * 0.105, 0.292, 0.425], [0.086, 0.02, 0.008], DARK, { skip: ['back', 'top', 'bottom'] })
  }

  // Recessed dark front grille with quad pale-yellow headlights & chrome front bumper
  k.box([0, 0.205, 0.525], [0.48, 0.08, 0.022], p.secondary, { skip: ['back'] })
  k.box([0, 0.205, 0.536], [0.045, 0.075, 0.012], p.primary, { skip: ['back'] })
  for (const x of [-0.195, -0.125, 0.125, 0.195]) {
    k.cylinder([x, 0.208, 0.538], 0.022, 0.022, 0.012, 6, LIGHT, { axis: 'z', cap: LIGHT })
  }
  k.box([0, 0.142, 0.542], [0.54, 0.042, 0.045], SILVER, { skip: ['back'] })

  // Sleek dark-tinted fastback cabin (p.trim windows + p.primary roof, B-pillars & fastback C-pillars)
  sideProfile(
    k,
    [
      [-0.36, 0.27],
      [0.16, 0.27],
      [0.02, 0.39],
      [-0.17, 0.39],
    ],
    0.42,
    p.trim,
  )
  k.box([0, 0.395, -0.075], [0.41, 0.026, 0.23], p.primary, { skip: ['bottom'] })
  for (const s of [-1, 1] as const) {
    k.box([s * 0.213, 0.33, -0.06], [0.016, 0.125, 0.035], p.primary, { skip: ['top', 'bottom'] })
    k.box([s * 0.205, 0.33, -0.265], [0.03, 0.022, 0.22], p.primary, { rotation: [-0.56, 0, 0] })
    k.box([s * 0.205, 0.33, 0.09], [0.02, 0.02, 0.18], p.primary, { rotation: [0.68, 0, 0] })
  }

  // Rear black taillight panel with TAIL_LIGHT strips, chrome bumper, dual tailpipes & ducktail spoiler
  k.box([0, 0.205, -0.532], [0.49, 0.075, 0.02], p.secondary, { skip: ['front'] })
  for (const s of [-1, 1] as const) {
    k.box([s * 0.145, 0.208, -0.543], [0.16, 0.036, 0.01], TAIL_LIGHT, { skip: ['front'] })
    k.cylinder([s * 0.16, 0.105, -0.535], 0.018, 0.018, 0.07, 6, CHROME, {
      axis: 'z',
      cap: null,
      bottomCap: true,
    })
  }
  k.box([0, 0.14, -0.542], [0.54, 0.04, 0.04], SILVER, { skip: ['front'] })
  k.box([0, 0.275, -0.495], [0.5, 0.045, 0.065], p.primary, { rotation: [-0.28, 0, 0] })

  // Chunky muscle-car wheels resting squarely on y = 0
  toyWheels(k, [-0.255, 0.255], [-0.31, 0.32], 0.125, 0.11, p.accent)
}

// =============================================================================
// mecha-11: Dropkick (2018 Movie Blue Triple-Changer — AH-1 SuperCobra / Muscle Car)
// =============================================================================

const DROPKICK_SPEC: CustomRobotSpec = {
  badges: {
    head: [0, 0.285, 0.134],
    arms: [0.325, 0.495, 0.126],
    legs: [0, 0.56, 0.118],
  },

  head(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Neck column resting on y = 0 and overlapping helmet
    k.cylinder([0, 0.04, 0], 0.06, 0.06, 0.08, 8, p.secondary, { cap: null, bottomCap: true })
    // Angular gunmetal helmet with central cobalt-blue crest ridge
    k.box([0, 0.185, -0.005], [0.25, 0.23, 0.23], p.secondary)
    k.box([0, 0.31, 0], [0.075, 0.065, 0.22], p.primary, { skip: ['bottom'] })
    k.box([0, 0.255, 0.105], [0.22, 0.055, 0.045], p.secondary, { skip: ['back'] })
    k.box([0, 0.285, 0.115], [0.08, 0.045, 0.03], p.primary, { skip: ['back'] })

    // Wide glowing crimson battle visor
    k.box([0, 0.2, 0.118], [0.215, 0.052, 0.032], p.trim, { skip: ['back'] })
    k.box([0, 0.2, 0.134], [0.022, 0.042, 0.01], DARK, { skip: ['back'] })

    // Metallic breather jaw & vent slats
    k.box([0, 0.12, 0.112], [0.16, 0.085, 0.04], p.accent, { skip: ['back'] })
    for (const s of [-1, 1] as const) {
      k.box([s * 0.118, 0.2, 0.08], [0.032, 0.045, 0.07], p.trim)
      k.box([s * 0.045, 0.115, 0.132], [0.032, 0.05, 0.01], DARK, { skip: ['back'] })
      k.box([s * 0.115, 0.135, 0.075], [0.04, 0.09, 0.09], p.primary)
      // Swept-back mechanical side ear-fins
      k.box([s * 0.135, 0.2, -0.01], [0.04, 0.11, 0.11], p.accent)
      k.box([s * 0.155, 0.26, -0.055], [0.028, 0.18, 0.085], p.secondary, { rotation: [-0.45, 0, -s * 0.15] })
      k.box([s * 0.162, 0.265, -0.04], [0.016, 0.14, 0.035], p.primary, { rotation: [-0.45, 0, -s * 0.15] })
    }
  },

  torso(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Tactical waist (overlaps chest cleanly) with silver mechanical spine & abs
    k.box([0, 0.1, 0], [0.3, 0.2, 0.2], p.secondary)
    k.box([0, 0.1, 0.105], [0.16, 0.14, 0.03], p.accent, { skip: ['back'] })
    for (const y of [0.06, 0.11]) k.box([0, y, 0.12], [0.14, 0.015, 0.012], DARK, { skip: ['back'] })
    k.box([0, 0.03, 0.105], [0.24, 0.055, 0.035], p.primary, { skip: ['back'] })

    // Broad muscular cobalt-blue car-hood & air-intake chest
    k.box([0, 0.34, 0.005], [0.45, 0.31, 0.24], p.primary)
    for (const s of [-1, 1] as const) {
      k.box([s * 0.12, 0.1, 0.09], [0.035, 0.15, 0.035], p.accent, { rotation: [0, 0, -s * 0.2] })
      k.box([s * 0.125, 0.355, 0.12], [0.19, 0.21, 0.07], p.primary, { rotation: [0.12, -s * 0.14, 0] })
      // Twin dark angled intake louvers with silver slats
      k.box([s * 0.13, 0.38, 0.15], [0.13, 0.11, 0.032], p.secondary, { rotation: [0.12, -s * 0.14, 0] })
      for (const dy of [-0.022, 0.022]) {
        k.box([s * 0.13, 0.38 + dy, 0.166], [0.1, 0.014, 0.01], p.accent, {
          rotation: [0.12, -s * 0.14, 0],
          skip: ['back'],
        })
      }
      k.box([s * 0.165, 0.49, 0.02], [0.11, 0.06, 0.19], p.primary, { skip: ['bottom'] })
    }

    // Center sternum & Decepticon emblem
    k.box([0, 0.34, 0.14], [0.11, 0.15, 0.045], p.accent, { skip: ['back'] })
    k.box([0, 0.215, 0.13], [0.2, 0.1, 0.062], p.primary)
    chestEmblem(k, r.faction, [0, 0.21, 0.165])
    k.box([0, 0.495, 0], [0.3, 0.055, 0.18], p.secondary, { skip: ['bottom'] })

    // Tactical backpack housing the helicopter rotor hub
    k.box([0, 0.33, -0.14], [0.28, 0.3, 0.1], p.secondary, { skip: ['front'] })
    k.box([0, 0.45, -0.145], [0.22, 0.09, 0.11], p.primary, { skip: ['front'] })
    k.box([0, 0.14, -0.115], [0.14, 0.15, 0.05], p.accent, { skip: ['front'] })
    k.cylinder([0, 0.42, -0.19], 0.072, 0.072, 0.045, 8, GUNMETAL, { axis: 'z', cap: null, bottomCap: true })
  },

  arms(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    for (const s of [-1, 1] as const) {
      // Heavy cobalt-blue & gunmetal armored shoulders
      k.box([s * 0.26, 0.49, 0], [0.14, 0.13, 0.15], p.secondary)
      k.box([s * 0.325, 0.495, 0], [0.18, 0.18, 0.24], p.primary)
      k.box([s * 0.415, 0.495, 0], [0.032, 0.15, 0.2], p.secondary)

      // Shoulder-mounted red-tipped missile pods
      k.box([s * 0.335, 0.615, -0.01], [0.13, 0.085, 0.16], p.secondary, { skip: ['bottom'] })
      for (const dx of [-0.03, 0.03]) {
        k.cylinder([s * 0.335 + dx, 0.618, 0.085], 0.012, 0.022, 0.045, 6, p.trim, { axis: 'z', cap: p.trim })
      }

      // Muscular gunmetal upper arm, elbow & forearm
      k.box([s * 0.31, 0.355, 0], [0.12, 0.14, 0.13], p.secondary)
      k.cylinder([s * 0.31, 0.285, 0], 0.052, 0.052, 0.125, 6, p.accent, { axis: 'x', cap: DARK, bottomCap: true })
      k.box([s * 0.31, 0.185, 0.005], [0.135, 0.195, 0.15], p.secondary)
      k.box([s * 0.375, 0.185, 0.015], [0.03, 0.16, 0.12], p.primary)
      k.box([s * 0.31, 0.05, 0.015], [0.105, 0.09, 0.115], DARK)

      // Twin-barrel hunter blasters mounted on outer forearms
      k.box([s * 0.395, 0.175, 0.04], [0.045, 0.1, 0.12], GUNMETAL)
      for (const dy of [-0.02, 0.02]) {
        k.cylinder([s * 0.398, 0.175 + dy, 0.145], 0.013, 0.015, 0.11, 6, p.accent, { axis: 'z', cap: DARK })
      }

      // Rear shoulder-to-rotor mounting strut
      k.box([s * 0.28, 0.49, -0.132], [0.08, 0.09, 0.09], p.secondary)
    }

    // Back rotor crossbar & central hub unifying both shoulders and rotor blades
    k.box([0, 0.49, -0.16], [0.56, 0.065, 0.05], p.secondary)
    k.cylinder([0, 0.49, -0.188], 0.062, 0.062, 0.05, 8, p.accent, { axis: 'z', cap: null, bottomCap: true })

    // Iconic crossed helicopter rotor blades folding upward in a bold V/X behind shoulders
    for (const s of [-1, 1] as const) {
      k.group([0, 0.49, -0.202], [0, 0, -s * 0.56], () => {
        k.box([0, 0.21, 0], [0.068, 0.4, 0.02], p.secondary)
        k.box([0, 0.445, 0], [0.068, 0.075, 0.021], p.trim, { skip: ['bottom'] })
        k.box([s * 0.032, 0.23, 0], [0.012, 0.42, 0.022], p.accent)
      })
      k.group([0, 0.49, -0.208], [0, 0, s * 0.56], () => {
        k.box([0, -0.14, 0], [0.058, 0.26, 0.018], p.secondary)
        k.box([0, -0.29, 0], [0.058, 0.055, 0.019], p.trim, { skip: ['top'] })
      })
    }
  },

  legs(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Heavy tactical pelvis & groin armor
    k.box([0, 0.565, 0], [0.32, 0.13, 0.2], p.secondary)
    k.box([0, 0.555, 0.098], [0.12, 0.115, 0.032], p.primary, { skip: ['back'] })

    for (const s of [-1, 1] as const) {
      k.box([s * 0.165, 0.55, 0.01], [0.05, 0.11, 0.16], p.primary, { rotation: [0, 0, s * 0.1] })
      // Heavy gunmetal thigh & hydraulic cylinder
      k.box([s * 0.11, 0.43, 0], [0.13, 0.19, 0.16], p.secondary)
      k.cylinder([s * 0.18, 0.43, 0.01], 0.018, 0.018, 0.15, 6, p.accent, { cap: DARK, bottomCap: true })
      // Knee drum & blue knee guard
      k.cylinder([s * 0.11, 0.33, 0.01], 0.052, 0.052, 0.135, 6, p.accent, { axis: 'x', cap: DARK, bottomCap: true })
      k.box([s * 0.11, 0.335, 0.09], [0.11, 0.075, 0.04], p.primary, { skip: ['back'] })

      // Sturdy cobalt-blue shin plates & silver hydraulics
      k.box([s * 0.11, 0.205, -0.01], [0.145, 0.24, 0.17], p.secondary)
      k.box([s * 0.11, 0.21, 0.08], [0.135, 0.22, 0.045], p.primary, { skip: ['back'] })
      k.box([s * 0.165, 0.21, 0.065], [0.025, 0.19, 0.028], p.accent)

      // Helicopter landing-skid ankle guard mounted along outer calf
      k.cylinder([s * 0.205, 0.19, -0.02], 0.018, 0.018, 0.24, 6, p.accent, { cap: DARK, bottomCap: true })
      for (const y of [0.11, 0.27]) k.box([s * 0.18, y, -0.02], [0.06, 0.026, 0.032], GUNMETAL)

      // Heavy dark clawed boots resting cleanly at y = 0
      k.box([s * 0.11, 0.09, 0.005], [0.12, 0.06, 0.14], GUNMETAL)
      k.box([s * 0.11, 0.04, 0.025], [0.155, 0.08, 0.22], DARK)
      for (const dx of [-0.045, 0.045]) {
        k.box([s * 0.11 + dx, 0.032, 0.145], [0.052, 0.064, 0.085], DARK)
        k.box([s * 0.11 + dx, 0.062, 0.13], [0.046, 0.025, 0.065], p.primary, { skip: ['bottom'] })
      }
      k.box([s * 0.11, 0.03, -0.095], [0.09, 0.06, 0.075], p.secondary)
    }
  },
}

/** Bell AH-1 SuperCobra Attack Helicopter (tandem cockpit, chin gun, stub wings, skids at y = 0). */
function buildHelicopter(k: MeshKit, p: ToyPalette): void {
  // Dual metallic landing skids resting cleanly at y = 0
  for (const s of [-1, 1] as const) {
    k.cylinder([s * 0.16, 0.0182, 0.08], 0.018, 0.018, 0.62, 6, p.accent, {
      axis: 'z',
      cap: DARK,
      bottomCap: true,
    })
    k.box([s * 0.16, 0.04, 0.415], [0.032, 0.032, 0.085], p.accent, { rotation: [-0.55, 0, 0] })
    for (const z of [-0.1, 0.26]) {
      k.box([s * 0.12, 0.09, z], [0.026, 0.165, 0.032], GUNMETAL, {
        rotation: [0, 0, s * 0.52],
        skip: ['top', 'bottom'],
      })
    }
  }

  // Narrow sleek armored cobalt-blue & gunmetal fuselage
  sideProfile(
    k,
    [
      [-0.18, 0.14],
      [0.38, 0.14],
      [0.58, 0.185],
      [0.46, 0.25],
      [0.16, 0.34],
      [-0.18, 0.32],
    ],
    0.21,
    p.primary,
  )
  for (const s of [-1, 1] as const) {
    k.box([s * 0.115, 0.24, -0.02], [0.065, 0.13, 0.34], p.secondary)
    k.cylinder([s * 0.105, 0.285, -0.2], 0.028, 0.032, 0.08, 6, DARK, { axis: 'z', cap: null, bottomCap: true })
  }

  // Stepped tandem tinted-glass cockpit canopy
  sideProfile(
    k,
    [
      [0.14, 0.24],
      [0.47, 0.22],
      [0.36, 0.33],
      [0.15, 0.37],
    ],
    0.175,
    GLASS,
  )
  k.box([0, 0.31, 0.31], [0.185, 0.11, 0.024], p.secondary, { skip: ['bottom'] })
  k.box([0, 0.365, 0.24], [0.14, 0.022, 0.18], p.primary, { rotation: [0.2, 0, 0] })

  // Chin-mounted gatling cannon turret under the nose
  k.cylinder([0, 0.125, 0.44], 0.042, 0.042, 0.05, 6, DARK, { cap: null, bottomCap: true })
  k.cylinder([0, 0.118, 0.545], 0.016, 0.018, 0.17, 6, SILVER, { axis: 'z', cap: DARK })

  // Twin stub weapon wings carrying gunmetal rocket pods with red warhead tips
  for (const s of [-1, 1] as const) {
    k.box([s * 0.22, 0.225, 0.05], [0.25, 0.036, 0.15], p.primary, { rotation: [0, 0, -s * 0.08] })
    k.box([s * 0.26, 0.21, 0.05], [0.024, 0.04, 0.11], GUNMETAL, { skip: ['top', 'bottom'] })
    k.cylinder([s * 0.26, 0.185, 0.05], 0.036, 0.036, 0.22, 6, p.secondary, {
      axis: 'z',
      cap: DARK,
      bottomCap: true,
    })
    k.cylinder([s * 0.26, 0.185, 0.178], 0.012, 0.032, 0.045, 6, p.trim, { axis: 'z', cap: p.trim })
    k.box([s * 0.34, 0.2, 0.06], [0.028, 0.028, 0.22], p.accent)
  }

  // Long tapered tail boom, horizontal stabilizers, angled vertical tail fin & side tail rotor
  k.cylinder([0, 0.245, -0.38], 0.068, 0.032, 0.48, 6, p.primary, { axis: 'z', cap: null, bottomCap: true })
  k.box([0, 0.245, -0.45], [0.28, 0.018, 0.09], p.secondary)
  sideProfile(
    k,
    [
      [-0.62, 0.22],
      [-0.52, 0.22],
      [-0.56, 0.45],
      [-0.66, 0.45],
    ],
    0.036,
    p.primary,
  )
  k.cylinder([0.025, 0.4, -0.6], 0.022, 0.022, 0.035, 6, DARK, { axis: 'x', cap: SILVER })
  k.box([0.044, 0.4, -0.6], [0.01, 0.16, 0.022], p.accent)
  k.box([0.044, 0.4, -0.6], [0.01, 0.022, 0.16], p.accent)
  for (const s of [-1, 1] as const) {
    k.box([0.045, 0.4 + s * 0.075, -0.6], [0.011, 0.025, 0.023], p.trim, { skip: ['left'] })
    k.box([0.045, 0.4, -0.6 + s * 0.075], [0.011, 0.023, 0.025], p.trim, { skip: ['left'] })
  }

  // Top engine cowling, tall rotor mast & 2 long crossed main rotor blades with red tips
  k.box([0, 0.365, -0.02], [0.16, 0.09, 0.3], p.secondary, { skip: ['bottom'] })
  k.cylinder([0, 0.465, 0.03], 0.026, 0.034, 0.13, 6, DARK, { cap: null })
  k.cylinder([0, 0.535, 0.03], 0.055, 0.055, 0.035, 6, GUNMETAL, { cap: SILVER, bottomCap: true })
  for (const rotY of [0.76, -0.76]) {
    k.group([0, 0.528, 0.03], [0, rotY, 0], () => {
      k.box([0, 0, 0], [0.056, 0.014, 0.94], DARK)
      for (const s of [-1, 1] as const) k.box([0, 0, s * 0.5], [0.057, 0.015, 0.09], p.trim)
    })
  }
}

// =============================================================================
// mecha-16: Blitzwing (G1 Tan & Purple Triple-Changer — MiG-25 / Tank)
// =============================================================================

const BLITZWING_SPEC: CustomRobotSpec = {
  badges: {
    head: [0, 0.275, 0.136],
    arms: [0.325, 0.495, 0.126],
    legs: [0, 0.56, 0.118],
  },

  head(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Neck cylinder resting cleanly on y = 0 and overlapping helmet
    k.cylinder([0, 0.0375, 0], 0.06, 0.06, 0.075, 8, p.accent, { cap: null, bottomCap: true })
    // Blocky royal-purple G1 helmet with stepped crown ridge
    k.box([0, 0.185, -0.005], [0.27, 0.25, 0.24], p.secondary)
    k.box([0, 0.315, 0], [0.21, 0.045, 0.21], p.secondary, { skip: ['bottom'] })
    k.box([0, 0.345, 0.005], [0.095, 0.04, 0.22], p.secondary, { skip: ['bottom'] })
    k.box([0, 0.265, 0.11], [0.24, 0.055, 0.045], p.secondary, { skip: ['back'] })

    // Squared side cheek-guards & blocky ear vents
    for (const s of [-1, 1] as const) {
      k.box([s * 0.125, 0.15, 0.085], [0.055, 0.18, 0.09], p.secondary)
      k.box([s * 0.15, 0.19, -0.01], [0.035, 0.13, 0.12], p.secondary)
      k.box([s * 0.168, 0.19, -0.01], [0.012, 0.075, 0.06], p.primary)
    }

    // Light-grey/silver face, fierce wide red optic visor & sculpted chin/mouthplate
    k.box([0, 0.155, 0.105], [0.175, 0.17, 0.035], SILVER, { skip: ['back'] })
    k.box([0, 0.21, 0.124], [0.18, 0.048, 0.02], p.trim, { skip: ['back'] })
    k.box([0, 0.13, 0.124], [0.13, 0.065, 0.025], SILVER, { skip: ['back'] })
    k.box([0, 0.13, 0.137], [0.08, 0.012, 0.008], DARK, { skip: ['back'] })
    k.box([0, 0.085, 0.118], [0.095, 0.04, 0.03], SILVER)
  },

  torso(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Sturdy purple & tan waist (overlaps chest cleanly)
    k.box([0, 0.095, 0], [0.33, 0.19, 0.21], p.secondary)
    k.box([0, 0.09, 0.108], [0.25, 0.11, 0.028], p.primary, { skip: ['back'] })
    k.box([0, 0.025, 0.112], [0.3, 0.036, 0.025], SILVER, { skip: ['back'] })

    // Classic G1 blocky purple chest framed by tan center cockpit plate & dark intake grilles
    k.box([0, 0.335, 0], [0.45, 0.33, 0.24], p.secondary)
    k.box([0, 0.36, 0.125], [0.23, 0.21, 0.06], p.primary, { skip: ['back'] })
    k.box([0, 0.405, 0.151], [0.135, 0.115, 0.014], p.accent, { skip: ['back'] })
    k.box([0, 0.405, 0.156], [0.11, 0.092, 0.014], GLASS, { skip: ['back'] })
    k.box([0, 0.215, 0.128], [0.24, 0.11, 0.064], p.primary)
    chestEmblem(k, r.faction, [0, 0.21, 0.165])

    for (const s of [-1, 1] as const) {
      k.box([s * 0.08, 0.09, 0.122], [0.055, 0.075, 0.012], p.accent, { skip: ['back'] })
      k.box([s * 0.165, 0.34, 0.128], [0.095, 0.23, 0.045], p.accent, { skip: ['back'] })
      for (let i = 0; i < 3; i++) {
        k.box([s * 0.165, 0.27 + i * 0.065, 0.152], [0.075, 0.02, 0.01], DARK, { skip: ['back'] })
      }
      k.box([s * 0.15, 0.485, 0.01], [0.12, 0.06, 0.2], p.primary, { skip: ['bottom'] })
    }
    k.box([0, 0.5, 0], [0.24, 0.04, 0.17], p.accent, { skip: ['bottom'] })

    // Boxy rear turret-backpack housing with dual jet thrusters
    k.box([0, 0.34, -0.155], [0.34, 0.28, 0.12], p.secondary, { skip: ['front'] })
    k.box([0, 0.47, -0.155], [0.26, 0.045, 0.105], p.primary, { skip: ['bottom'] })
    for (const s of [-1, 1] as const) {
      k.cylinder([s * 0.085, 0.17, -0.15], 0.04, 0.046, 0.08, 8, p.accent, { cap: null, bottomCap: true })
    }
  },

  arms(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    const migWing: Profile2D = [
      [0, -0.18],
      [0.27, -0.08],
      [0.29, 0.14],
      [0, 0.22],
    ]

    for (const s of [-1, 1] as const) {
      // Blocky purple & tan shoulders with gunmetal joints
      k.box([s * 0.255, 0.49, 0], [0.12, 0.12, 0.15], p.accent)
      k.box([s * 0.325, 0.495, 0], [0.18, 0.18, 0.24], p.secondary)
      k.box([s * 0.335, 0.575, 0], [0.165, 0.045, 0.22], p.primary, { skip: ['bottom'] })
      k.box([s * 0.415, 0.495, 0], [0.025, 0.13, 0.18], p.primary)

      // Gunmetal upper arm, elbow, purple forearm & dark fist
      k.box([s * 0.315, 0.355, 0], [0.115, 0.14, 0.13], p.accent)
      k.cylinder([s * 0.315, 0.285, 0], 0.052, 0.052, 0.125, 6, SILVER, { axis: 'x', cap: DARK, bottomCap: true })
      k.box([s * 0.315, 0.185, 0.005], [0.135, 0.195, 0.155], p.secondary)
      k.box([s * 0.382, 0.19, 0.01], [0.02, 0.14, 0.1], p.primary)
      k.box([s * 0.315, 0.11, 0.08], [0.1, 0.045, 0.022], p.accent, { skip: ['back'] })
      k.box([s * 0.315, 0.05, 0.015], [0.105, 0.09, 0.115], DARK)

      // Rear shoulder wing bracket
      k.box([s * 0.27, 0.49, -0.12], [0.1, 0.11, 0.1], p.secondary)

      // Angular tan MiG-25 jet wings with purple edge trim folded behind shoulders
      k.group([s * 0.26, 0.44, -0.152], [0.06, -s * 0.22, 0], () => {
        wingPrism(k, [0, 0, 0], migWing, 0.028, p.primary, s)
        k.box([s * 0.285, 0.03, 0], [0.036, 0.22, 0.032], p.secondary, { rotation: [0, 0, -s * 0.09] })
      })
    }

    // Back harness bar connecting shoulders, wings & tank turret mount
    k.box([0, 0.49, -0.15], [0.54, 0.09, 0.06], p.secondary)

    // Iconic G1 tank turret barrel rising proudly above right shoulder (x = -0.24, world top ≈ 1.66)
    k.box([-0.24, 0.57, -0.12], [0.14, 0.14, 0.14], p.secondary)
    k.cylinder([-0.24, 0.655, -0.12], 0.044, 0.05, 0.06, 8, p.accent, { cap: p.accent })
    k.group([-0.24, 0.675, -0.12], [0.06, 0, 0], () => {
      k.cylinder([0, 0.18, 0], 0.028, 0.035, 0.36, 8, p.accent, { cap: null })
      k.cylinder([0, 0.18, 0], 0.04, 0.04, 0.055, 8, GUNMETAL, { cap: p.accent, bottomCap: true })
      k.cylinder([0, 0.375, 0], 0.036, 0.032, 0.05, 8, SILVER, { cap: DARK, bottomCap: true })
    })
  },

  legs(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Blocky tan pelvis & royal-purple groin plate
    k.box([0, 0.565, 0], [0.34, 0.13, 0.21], p.primary)
    k.box([0, 0.56, 0.1], [0.12, 0.12, 0.03], p.secondary, { skip: ['back'] })

    for (const s of [-1, 1] as const) {
      k.box([s * 0.17, 0.56, 0], [0.04, 0.1, 0.17], p.accent)
      // Silver/gunmetal thigh
      k.box([s * 0.11, 0.43, 0], [0.13, 0.19, 0.16], SILVER)
      k.box([s * 0.11, 0.43, 0.075], [0.07, 0.13, 0.02], p.accent, { skip: ['back'] })

      // Massive tan armored lower leg with purple knee pad
      k.box([s * 0.11, 0.21, 0], [0.175, 0.28, 0.21], p.primary)
      k.box([s * 0.11, 0.33, 0.105], [0.14, 0.095, 0.04], p.secondary, { skip: ['back'] })
      k.box([s * 0.11, 0.185, 0.108], [0.12, 0.15, 0.024], p.primary, { skip: ['back'] })
      k.box([s * 0.11, 0.185, 0.121], [0.075, 0.08, 0.01], p.accent, { skip: ['back'] })

      // Chunky dark-grey tank treads running vertically along outer shins
      k.box([s * 0.215, 0.21, -0.005], [0.065, 0.29, 0.23], p.accent)
      for (let i = 0; i < 5; i++) {
        k.box([s * 0.248, 0.09 + i * 0.06, -0.005], [0.016, 0.022, 0.22], DARK)
      }
      for (const y of [0.13, 0.21, 0.29]) {
        k.cylinder([s * 0.248, y, -0.005], 0.03, 0.03, 0.016, 6, SILVER, {
          axis: 'x',
          cap: s > 0 ? GUNMETAL : null,
          bottomCap: s < 0,
        })
      }

      // Wide heavy dark boots resting cleanly at y = 0
      k.box([s * 0.115, 0.045, 0.045], [0.195, 0.09, 0.29], DARK)
      k.box([s * 0.115, 0.075, 0.13], [0.15, 0.045, 0.11], p.secondary, { skip: ['bottom'] })
    }
  },
}

/** G1 Blitzwing MiG-25 Heavy Interceptor Jet with Ventral Tank Turret & Tread Skids (min.y = 0). */
function buildHeavyJet(k: MeshKit, p: ToyPalette): void {
  // Signature Triple-Changer underside: recessed tank tread skids fused cleanly into belly & intakes (y = 0..0.14)
  for (const s of [-1, 1] as const) {
    k.box([s * 0.16, 0.07, -0.04], [0.085, 0.14, 0.58], p.accent, { skip: ['top'] })
    for (const z of [-0.24, -0.04, 0.16]) {
      k.cylinder([s * 0.205, 0.055, z], 0.032, 0.032, 0.014, 6, DARK, {
        axis: 'x',
        cap: s > 0 ? SILVER : null,
        bottomCap: s < 0,
      })
    }
  }
  // Ventral armored tank-turret cannon pod nestled under belly
  k.box([0, 0.095, -0.14], [0.24, 0.12, 0.26], p.secondary, { skip: ['top'] })
  k.cylinder([0, 0.085, 0.16], 0.022, 0.028, 0.36, 6, p.accent, { axis: 'z', cap: SILVER })

  // Twin-intake boxy MiG-25 tan fuselage
  k.box([0, 0.205, -0.07], [0.28, 0.15, 0.82], p.primary)
  for (const s of [-1, 1] as const) {
    k.box([s * 0.185, 0.2, -0.08], [0.11, 0.135, 0.66], p.primary)
    k.box([s * 0.185, 0.2, 0.255], [0.095, 0.115, 0.035], p.accent, { skip: ['back'] })
    k.box([s * 0.185, 0.2, 0.272], [0.072, 0.088, 0.01], DARK, { skip: ['back'] })
    k.box([s * 0.185, 0.272, -0.06], [0.09, 0.018, 0.56], p.secondary, { skip: ['bottom'] })
  }

  // Iconic royal-purple nosecone & tinted canopy with red trim frame
  k.cylinder([0, 0.195, 0.37], 0.068, 0.105, 0.16, 6, p.secondary, { axis: 'z', cap: null })
  k.cylinder([0, 0.195, 0.505], 0, 0.068, 0.13, 6, p.secondary, { axis: 'z' })
  sideProfile(
    k,
    [
      [0, 0.26],
      [0.35, 0.25],
      [0.24, 0.345],
      [0.04, 0.345],
    ],
    0.14,
    p.trim,
  )
  sideProfile(
    k,
    [
      [0.03, 0.275],
      [0.32, 0.268],
      [0.23, 0.358],
      [0.06, 0.355],
    ],
    0.125,
    GLASS,
  )
  k.box([0, 0.32, 0.22], [0.135, 0.08, 0.02], p.trim, { skip: ['bottom'] })

  // Wide angular clipped-delta tan wings with purple wingtips & horizontal tailplanes
  const mainWing: Profile2D = [
    [0.2, -0.16],
    [0.43, 0.14],
    [0.43, 0.32],
    [0.2, 0.34],
  ]
  const tailPlane: Profile2D = [
    [0.16, 0.33],
    [0.33, 0.43],
    [0.33, 0.51],
    [0.16, 0.49],
  ]
  const verticalFin: Profile2D = [
    [-0.49, 0],
    [-0.24, 0],
    [-0.39, 0.205],
    [-0.51, 0.205],
  ]

  for (const s of [-1, 1] as const) {
    wingPrism(k, [0, 0.21, 0], mainWing, 0.032, p.primary, s, [-Math.PI / 2, 0, 0])
    k.box([s * 0.442, 0.21, -0.23], [0.046, 0.034, 0.185], p.secondary)
    wingPrism(k, [0, 0.2, 0], tailPlane, 0.024, p.primary, s, [-Math.PI / 2, 0, 0])

    // Twin canted royal-purple vertical tailfins
    k.group([s * 0.18, 0.26, 0], [0, 0, -s * 0.18], () => {
      sideProfile(k, verticalFin, 0.03, p.secondary)
    })

    // Dual heavy rear jet exhaust nozzles
    k.cylinder([s * 0.095, 0.195, -0.505], 0.06, 0.052, 0.1, 6, p.accent, {
      axis: 'z',
      cap: null,
      bottomCap: true,
    })
    k.cylinder([s * 0.095, 0.195, -0.548], 0.044, 0.048, 0.03, 6, DARK, {
      axis: 'z',
      cap: null,
      bottomCap: true,
    })
  }
}

export const MOVIE_AND_TRIPLE_CHANGERS: RobotGroupBundle = {
  robots: {
    'mecha-10': SHATTER_SPEC,
    'mecha-11': DROPKICK_SPEC,
    'mecha-16': BLITZWING_SPEC,
  },
  vehicles: {
    'muscle-car': buildMuscleCar,
    helicopter: buildHelicopter,
    'heavy-jet': buildHeavyJet,
  },
}
