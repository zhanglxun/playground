import type { MeshKit } from '../meshKit'
import type { MechaRobot, ToyPalette } from '../toyCatalog'
import { CHROME, DARK, GLASS, GUNMETAL, SILVER, chestEmblem } from './kitHelpers'
import type { CustomRobotSpec, RobotGroupBundle } from './types'

const BLADE_CORE = '#ff9b3d'
const FLAME_TIP = '#ff7a2b'

/**
 * G1 Dinobot Leader (mecha-15): Grimlock & Mechanical T-Rex alt-mode.
 */
const grimlock: CustomRobotSpec = {
  badges: {
    head: [0, 0.272, 0.138],
    arms: [0.315, 0.49, 0.128],
    legs: [0, 0.578, 0.12],
  },

  head(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Neck base resting cleanly at y = 0
    k.cylinder([0, 0.035, 0], 0.065, 0.075, 0.07, 8, p.accent, { bottomCap: true })
    // Heavy dark-charcoal helmet cranium & brow overhang
    k.box([0, 0.185, -0.005], [0.26, 0.25, 0.23], p.accent)
    k.box([0, 0.265, 0.075], [0.27, 0.085, 0.12], p.accent)
    k.box([0, 0.19, -0.122], [0.18, 0.18, 0.03], GUNMETAL)
    // Squared side ear-blocks and cheek guards
    for (const s of [-1, 1]) {
      k.box([s * 0.115, 0.13, 0.07], [0.06, 0.14, 0.11], p.accent)
      k.box([s * 0.155, 0.19, -0.01], [0.065, 0.15, 0.15], p.accent)
      k.box([s * 0.188, 0.19, -0.01], [0.014, 0.095, 0.095], p.primary)
      k.box([s * 0.15, 0.285, -0.01], [0.045, 0.045, 0.08], p.accent)
    }
    // Angled central silver crest sweeping back across helmet crown
    k.prism(
      [0, 0.3, 0.01],
      [
        [-0.1, 0],
        [0.105, 0],
        [0.08, 0.075],
        [-0.085, 0.05],
      ],
      0.062,
      p.primary,
      [0, -Math.PI / 2, 0],
    )
    // Recessed face, wide glowing cyan-blue optic visor, and angular battle faceplate
    k.box([0, 0.155, 0.11], [0.18, 0.16, 0.03], DARK)
    k.box([0, 0.205, 0.13], [0.175, 0.044, 0.024], GLASS)
    k.box([0, 0.128, 0.132], [0.145, 0.095, 0.028], SILVER)
    k.box([0, 0.132, 0.148], [0.055, 0.082, 0.016], CHROME)
    k.box([0, 0.072, 0.12], [0.1, 0.035, 0.04], p.accent)
  },

  torso(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Dark charcoal waist with silver belt frame and fiery crimson-orange vents
    k.box([0, 0.08, 0], [0.33, 0.16, 0.22], p.accent)
    k.box([0, 0.095, 0.115], [0.31, 0.085, 0.028], p.primary)
    for (const vx of [-0.09, 0, 0.09]) k.box([vx, 0.095, 0.132], [0.055, 0.052, 0.016], p.trim)
    for (const s of [-1, 1]) k.box([s * 0.175, 0.08, 0], [0.04, 0.12, 0.16], GUNMETAL)

    // Massive gleaming gold chest & forward armored prow
    k.box([0, 0.32, 0.01], [0.46, 0.35, 0.26], p.secondary)
    k.box([0, 0.33, 0.135], [0.4, 0.3, 0.058], p.secondary)
    for (const s of [-1, 1]) {
      k.box([s * 0.175, 0.34, 0.155], [0.085, 0.25, 0.028], p.secondary)
      k.box([s * 0.155, 0.505, 0.03], [0.075, 0.045, 0.15], p.secondary)
    }
    k.box([0, 0.495, 0], [0.36, 0.03, 0.22], p.primary)

    // Central translucent-silver/dark mechanical rib window
    k.box([0, 0.375, 0.164], [0.22, 0.165, 0.018], p.primary)
    k.box([0, 0.375, 0.171], [0.18, 0.13, 0.014], DARK)
    k.box([0, 0.375, 0.176], [0.025, 0.125, 0.01], GLASS)
    for (let i = 0; i < 3; i++) k.box([0, 0.335 + i * 0.04, 0.178], [0.16, 0.016, 0.01], CHROME)

    // Faction emblem centered cleanly on the gleaming golden chest
    chestEmblem(k, r.faction, [0, 0.24, 0.168])

    // Heavy folded T-Rex back housing fused cleanly behind torso
    k.box([0, 0.34, -0.16], [0.3, 0.3, 0.12], p.primary)
    k.box([0, 0.45, -0.14], [0.18, 0.12, 0.1], p.secondary)
    k.box([0, 0.19, -0.19], [0.22, 0.14, 0.09], p.primary)
    k.box([0, 0.32, -0.222], [0.045, 0.24, 0.014], p.accent)
    for (const s of [-1, 1]) k.box([s * 0.085, 0.34, -0.224], [0.055, 0.09, 0.016], p.trim)
  },

  arms(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    for (const s of [-1, 1]) {
      // Broad silver-grey armored shoulders with gold trim caps
      k.box([s * 0.315, 0.49, 0], [0.21, 0.19, 0.25], p.primary)
      k.box([s * 0.32, 0.59, 0], [0.18, 0.032, 0.21], p.secondary)
      k.box([s * 0.425, 0.5, 0], [0.035, 0.13, 0.17], GUNMETAL)
      // Dark bicep & elbow joint
      k.box([s * 0.31, 0.355, 0], [0.12, 0.11, 0.13], p.accent)
      k.cylinder([s * 0.31, 0.31, 0], 0.052, 0.052, 0.12, 6, GUNMETAL, {
        axis: 'x',
        cap: SILVER,
        bottomCap: true,
      })
      // Massive silver-grey forearms & dark charcoal fists
      k.box([s * 0.31, 0.195, 0.015], [0.155, 0.23, 0.175], p.primary)
      k.box([s * 0.39, 0.2, 0.015], [0.02, 0.15, 0.09], p.secondary)
      k.box([s * 0.31, 0.21, 0.106], [0.09, 0.13, 0.014], p.accent)
      k.box([s * 0.31, 0.05, 0.025], [0.12, 0.09, 0.13], p.accent)
      k.box([s * 0.31, 0.045, 0.094], [0.095, 0.05, 0.018], GUNMETAL)

      // Twin angled T-Rex body-half "dino wings" mounted solidly via rear shoulder hinges
      k.box([s * 0.29, 0.49, -0.135], [0.11, 0.1, 0.08], GUNMETAL)
      k.group([s * 0.31, 0.5, -0.16], [0.06, s * 0.25, -s * 0.36], () => {
        k.box([s * 0.07, 0.08, 0], [0.19, 0.44, 0.045], p.primary)
        k.prism(
          [s * 0.08, 0.295, 0],
          [
            [-0.085, 0],
            [0.085, 0],
            [s * 0.04, 0.115],
          ],
          0.04,
          p.primary,
        )
        k.box([s * 0.145, 0.08, 0.005], [0.038, 0.38, 0.052], p.secondary)
        for (const wy of [-0.03, 0.14]) k.box([s * 0.07, wy, 0.015], [0.15, 0.032, 0.032], p.secondary)
        k.box([s * 0.06, 0.055, -0.024], [0.1, 0.24, 0.012], p.accent)
      })
    }

    // Glowing fiery orange-red Energon Sword held forward/upward from right fist (x = -0.31)
    k.group([-0.31, 0.06, 0.06], [0.58, 0, 0], () => {
      k.cylinder([0, 0.02, 0], 0.018, 0.018, 0.11, 6, SILVER, { bottomCap: true })
      k.box([0, -0.035, 0], [0.042, 0.025, 0.042], p.secondary)
      k.box([0, 0.095, 0], [0.115, 0.032, 0.048], SILVER)
      k.box([0, 0.115, 0], [0.06, 0.03, 0.052], p.secondary)
      k.box([0, 0.295, 0], [0.022, 0.35, 0.068], p.trim)
      k.box([0, 0.29, 0], [0.03, 0.31, 0.026], BLADE_CORE)
      k.prism(
        [0, 0.466, 0],
        [
          [-0.034, 0],
          [0.034, 0],
          [0, 0.099],
        ],
        0.022,
        p.trim,
        [0, Math.PI / 2, 0],
      )
    })
  },

  legs(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Heavy hip pelvis & codpiece armor (extends 0.008 into torso waist for a seamless joint)
    k.box([0, 0.564, 0], [0.34, 0.128, 0.21], p.accent)
    k.box([0, 0.54, 0.095], [0.11, 0.14, 0.045], p.accent)
    k.box([0, 0.51, 0.12], [0.072, 0.046, 0.014], p.secondary)
    for (const s of [-1, 1]) {
      k.box([s * 0.14, 0.545, 0.095], [0.085, 0.09, 0.04], p.primary)
      // Powerful dark-charcoal thighs
      k.box([s * 0.115, 0.435, 0], [0.14, 0.19, 0.175], p.accent)
      k.box([s * 0.115, 0.44, 0.092], [0.075, 0.13, 0.016], p.primary)
      // Bright gold kneecaps & mechanical knee drums
      k.box([s * 0.115, 0.345, 0.105], [0.12, 0.095, 0.05], p.secondary)
      k.cylinder([s * 0.115, 0.345, 0], 0.055, 0.055, 0.16, 6, GUNMETAL, {
        axis: 'x',
        cap: p.secondary,
        bottomCap: true,
      })
      // Thick angular charcoal & silver lower legs with outer shin tail-panels
      k.box([s * 0.115, 0.2, -0.005], [0.17, 0.26, 0.2], p.accent)
      k.box([s * 0.115, 0.195, 0.105], [0.125, 0.2, 0.025], p.primary)
      k.prism(
        [s * 0.215, 0.21, -0.01],
        [
          [-0.08, -0.11],
          [0.09, -0.11],
          [0.06, 0.12],
          [-0.05, 0.1],
        ],
        0.042,
        p.primary,
        [0, -Math.PI / 2, 0],
      )
      k.box([s * 0.238, 0.22, -0.01], [0.01, 0.09, 0.05], p.trim)
      // Wide heavy clawed robot boots resting squarely on y = 0
      k.box([s * 0.115, 0.045, 0.035], [0.195, 0.09, 0.29], DARK)
      k.box([s * 0.115, 0.085, 0.085], [0.165, 0.055, 0.16], p.primary)
      for (const tx of [-0.052, 0.052]) k.box([s * 0.115 + tx, 0.028, 0.195], [0.052, 0.056, 0.065], p.primary)
      k.box([s * 0.115, 0.03, -0.115], [0.14, 0.06, 0.07], GUNMETAL)
    }
  },
}

/**
 * G1 Dinobot Flame Warrior (mecha-20): Slag / Slug & Mechanical Triceratops alt-mode.
 */
const slag: CustomRobotSpec = {
  badges: {
    head: [0, 0.275, 0.142],
    arms: [0.31, 0.49, 0.123],
    legs: [0, 0.565, 0.118],
  },

  head(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    k.cylinder([0, 0.035, 0], 0.065, 0.075, 0.07, 8, p.trim, { bottomCap: true })
    // Blocky charcoal helmet & bold crimson forehead crest
    k.box([0, 0.18, 0], [0.25, 0.24, 0.22], p.trim)
    k.box([0, 0.26, 0.07], [0.26, 0.075, 0.12], p.trim)
    k.box([0, 0.305, 0.03], [0.07, 0.085, 0.21], p.secondary)
    // Crisp silver forehead bezel so red faction emblem pops cleanly
    k.box([0, 0.275, 0.134], [0.075, 0.052, 0.012], p.primary)
    // Glowing blue visor & angular silver battle faceplate
    k.box([0, 0.155, 0.105], [0.175, 0.155, 0.03], DARK)
    k.box([0, 0.205, 0.125], [0.165, 0.04, 0.022], GLASS)
    k.box([0, 0.128, 0.127], [0.135, 0.088, 0.025], SILVER)
    k.box([0, 0.075, 0.115], [0.09, 0.032, 0.038], p.trim)

    // Iconic Triceratops skull-hood & gold-rimmed crown cowl behind helmet
    k.prism(
      [0, 0.19, -0.095],
      [
        [-0.17, -0.1],
        [0.17, -0.1],
        [0.21, 0.08],
        [0.13, 0.21],
        [-0.13, 0.21],
        [-0.21, 0.08],
      ],
      0.075,
      p.primary,
    )
    k.box([0, 0.24, -0.052], [0.3, 0.24, 0.02], p.secondary)
    k.prism(
      [0, 0.39, -0.095],
      [
        [-0.032, 0],
        [0.032, 0],
        [0, 0.055],
      ],
      0.045,
      p.accent,
    )
    for (const s of [-1, 1]) {
      k.prism(
        [s * 0.14, 0.355, -0.095],
        [
          [-0.032, -0.01],
          [0.032, -0.01],
          [s * 0.035, 0.07],
        ],
        0.045,
        p.accent,
      )
      k.box([s * 0.145, 0.21, -0.02], [0.054, 0.15, 0.12], p.primary)
      k.cylinder([s * 0.148, 0.258, 0.02], 0.008, 0.026, 0.18, 6, p.accent, { axis: 'z', cap: null })
    }
  },

  torso(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Silver mechanical waist with dark abdomen grille & gold buckle
    k.box([0, 0.08, 0], [0.33, 0.16, 0.21], p.primary)
    k.box([0, 0.085, 0.11], [0.22, 0.09, 0.025], p.trim)
    k.box([0, 0.085, 0.128], [0.09, 0.055, 0.015], p.accent)

    // Bold crimson-red heavy chest with gold collar trim & mechanical vents
    k.box([0, 0.32, 0.005], [0.45, 0.35, 0.25], p.secondary)
    k.box([0, 0.31, 0.135], [0.38, 0.29, 0.038], p.secondary)
    k.box([0, 0.475, 0.04], [0.36, 0.055, 0.21], p.accent)
    for (const s of [-1, 1]) {
      k.box([s * 0.125, 0.37, 0.156], [0.095, 0.09, 0.018], p.accent)
      k.box([s * 0.125, 0.37, 0.166], [0.068, 0.05, 0.01], p.trim)
      k.box([s * 0.225, 0.31, 0.02], [0.03, 0.24, 0.18], p.primary)
    }

    // Silver emblem bezel + Autobot emblem centered on chest
    k.box([0, 0.22, 0.154], [0.085, 0.08, 0.01], p.primary)
    chestEmblem(k, r.faction, [0, 0.22, 0.16])

    // Flared silver-and-gold Triceratops frill armor plates rising behind upper back
    k.box([0, 0.32, -0.14], [0.28, 0.28, 0.08], p.primary)
    k.box([0, 0.17, -0.155], [0.24, 0.16, 0.08], p.trim)
    for (const s of [-1, 1]) {
      k.box([s * 0.18, 0.43, -0.155], [0.17, 0.25, 0.045], p.primary, {
        rotation: [0.08, s * 0.18, -s * 0.32],
      })
      k.box([s * 0.255, 0.46, -0.165], [0.045, 0.22, 0.05], p.accent, {
        rotation: [0.08, s * 0.18, -s * 0.32],
      })
    }
  },

  arms(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    for (const s of [-1, 1]) {
      // Heavy silver-grey & crimson shoulders with gold bolt accents
      k.box([s * 0.31, 0.49, 0], [0.21, 0.19, 0.24], p.primary)
      k.box([s * 0.315, 0.585, 0], [0.18, 0.045, 0.21], p.secondary)
      k.cylinder([s * 0.422, 0.495, 0], 0.052, 0.052, 0.028, 8, p.accent, {
        axis: 'x',
        cap: p.accent,
        bottomCap: true,
      })
      // Dark bicep & elbow joint
      k.box([s * 0.31, 0.355, 0], [0.12, 0.105, 0.13], p.trim)
      k.cylinder([s * 0.31, 0.305, 0], 0.05, 0.05, 0.115, 6, SILVER, {
        axis: 'x',
        cap: p.trim,
        bottomCap: true,
      })
      // Sturdy crimson forearms with silver cuffs & dark fists
      k.box([s * 0.31, 0.195, 0.015], [0.15, 0.225, 0.17], p.secondary)
      k.box([s * 0.31, 0.11, 0.015], [0.16, 0.055, 0.18], p.primary)
      k.box([s * 0.31, 0.22, 0.105], [0.07, 0.11, 0.016], p.accent)
      k.box([s * 0.31, 0.048, 0.025], [0.115, 0.086, 0.125], p.trim)
    }

    // Compact silver & gold Thermal Flamethrower Blaster mounted on right forearm
    k.box([-0.37, 0.19, 0.04], [0.07, 0.08, 0.12], GUNMETAL)
    k.box([-0.41, 0.195, 0.1], [0.075, 0.09, 0.22], p.primary)
    k.cylinder([-0.41, 0.255, 0.06], 0.028, 0.028, 0.13, 8, p.accent, {
      axis: 'z',
      cap: p.accent,
      bottomCap: true,
    })
    k.cylinder([-0.41, 0.195, 0.26], 0.032, 0.024, 0.12, 8, GUNMETAL, { axis: 'z', cap: DARK })
    k.cylinder([-0.41, 0.195, 0.325], 0.038, 0.034, 0.025, 8, p.accent, { axis: 'z', cap: FLAME_TIP })
  },

  legs(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Silver pelvis with crimson side guards & dark central badge plinth
    k.box([0, 0.564, 0], [0.34, 0.128, 0.2], p.primary)
    k.box([0, 0.555, 0.095], [0.105, 0.125, 0.04], p.trim)
    for (const s of [-1, 1]) {
      k.box([s * 0.14, 0.555, 0.088], [0.085, 0.095, 0.045], p.secondary)
      // Chunky charcoal thighs
      k.box([s * 0.115, 0.435, 0], [0.145, 0.19, 0.175], p.trim)
      // Gleaming gold kneecaps & mechanical axle
      k.box([s * 0.115, 0.345, 0.105], [0.12, 0.09, 0.048], p.accent)
      k.cylinder([s * 0.115, 0.345, 0], 0.052, 0.052, 0.16, 6, GUNMETAL, {
        axis: 'x',
        cap: p.accent,
        bottomCap: true,
      })
      // Heavy silver-grey & crimson lower legs
      k.box([s * 0.115, 0.2, 0], [0.175, 0.26, 0.21], p.primary)
      k.box([s * 0.115, 0.195, 0.108], [0.12, 0.19, 0.024], p.secondary)
      k.box([s * 0.21, 0.21, -0.01], [0.036, 0.22, 0.16], p.secondary)
      k.box([s * 0.23, 0.24, -0.01], [0.014, 0.06, 0.06], p.accent)
      // Stout silver/dark dino-feet with gold toe blocks resting cleanly on y = 0
      k.box([s * 0.115, 0.042, 0.03], [0.195, 0.084, 0.28], p.trim)
      k.box([s * 0.115, 0.082, 0.085], [0.165, 0.055, 0.165], p.primary)
      for (const tx of [-0.055, 0, 0.055]) k.box([s * 0.115 + tx, 0.023, 0.18], [0.042, 0.046, 0.055], p.accent)
    }
  },
}

/**
 * G1 Dinobot Heavy Trooper (mecha-21): Sludge & Mechanical Brontosaurus alt-mode.
 */
const sludge: CustomRobotSpec = {
  badges: {
    head: [0, 0.268, 0.132],
    arms: [0.315, 0.49, 0.128],
    legs: [0, 0.565, 0.13],
  },

  head(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    k.cylinder([0, 0.035, 0], 0.065, 0.075, 0.07, 8, p.accent, { bottomCap: true })
    // Classic dark-charcoal helmet with sloped crown & heavy brow
    k.box([0, 0.18, -0.005], [0.24, 0.24, 0.22], p.accent)
    k.box([0, 0.305, -0.005], [0.19, 0.045, 0.2], p.accent)
    k.box([0, 0.255, 0.072], [0.25, 0.072, 0.115], p.accent)
    // Central silver crest & upper gold trim
    k.prism(
      [0, 0.32, 0.01],
      [
        [-0.095, 0],
        [0.11, 0],
        [0.085, 0.07],
        [-0.07, 0.045],
      ],
      0.056,
      p.primary,
      [0, -Math.PI / 2, 0],
    )
    k.box([0, 0.315, 0.122], [0.064, 0.035, 0.022], p.secondary)
    // Curved/swept silver side cheek-fins
    for (const s of [-1, 1]) {
      k.box([s * 0.138, 0.185, 0], [0.045, 0.15, 0.14], p.primary)
      k.prism(
        [s * 0.165, 0.19, 0.01],
        [
          [-0.07, -0.09],
          [0.085, -0.06],
          [0.055, 0.115],
          [-0.055, 0.095],
        ],
        0.032,
        p.primary,
        [0, -Math.PI / 2, -s * 0.16],
      )
      k.box([s * 0.184, 0.19, 0], [0.016, 0.055, 0.055], p.secondary)
    }
    // Glowing blue optic visor & silver mouthplate
    k.box([0, 0.155, 0.105], [0.17, 0.15, 0.03], DARK)
    k.box([0, 0.2, 0.126], [0.165, 0.04, 0.022], GLASS)
    k.box([0, 0.126, 0.128], [0.135, 0.085, 0.024], SILVER)
    k.box([0, 0.074, 0.115], [0.095, 0.032, 0.036], p.accent)
  },

  torso(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Crimson-red lower abdomen/waist overlapping cleanly into upper chest
    k.box([0, 0.09, 0], [0.34, 0.18, 0.22], p.trim)
    k.box([0, 0.09, 0.115], [0.24, 0.09, 0.026], p.primary)
    for (const wy of [0.068, 0.11]) k.box([0, wy, 0.131], [0.16, 0.022, 0.012], p.accent)

    // Gleaming gold upper chestplate with silver mechanical vents
    k.box([0, 0.335, 0.005], [0.46, 0.33, 0.255], p.secondary)
    k.box([0, 0.33, 0.137], [0.4, 0.285, 0.042], p.secondary)
    k.box([0, 0.395, 0.16], [0.26, 0.1, 0.018], p.primary)
    k.box([0, 0.495, 0], [0.36, 0.03, 0.21], p.primary)
    for (const s of [-1, 1]) {
      k.box([s * 0.072, 0.395, 0.17], [0.085, 0.055, 0.012], p.accent)
      k.box([s * 0.175, 0.31, 0.157], [0.065, 0.23, 0.02], p.primary)
    }

    // Faction emblem centered cleanly on the gold chestplate
    chestEmblem(k, r.faction, [0, 0.23, 0.162])

    // Folded golden Brontosaurus neck-collar tucked behind torso back
    k.box([0, 0.32, -0.15], [0.28, 0.3, 0.09], p.primary)
    k.box([0, 0.36, -0.195], [0.16, 0.26, 0.075], p.secondary)
    for (const ny of [0.27, 0.36, 0.45]) k.box([0, ny, -0.2], [0.175, 0.03, 0.082], p.primary)
    k.box([0, 0.17, -0.19], [0.15, 0.11, 0.085], p.secondary)
  },

  arms(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    for (const s of [-1, 1]) {
      // Heavy silver-grey shoulders topped by bold gold shoulder blocks
      k.box([s * 0.315, 0.49, 0], [0.21, 0.19, 0.25], p.primary)
      k.box([s * 0.32, 0.595, 0], [0.18, 0.065, 0.22], p.secondary)
      k.box([s * 0.424, 0.495, 0], [0.025, 0.12, 0.16], p.secondary)
      // Dark biceps & elbow joint
      k.box([s * 0.31, 0.355, 0], [0.125, 0.11, 0.135], p.accent)
      k.cylinder([s * 0.31, 0.305, 0], 0.052, 0.052, 0.12, 6, GUNMETAL, {
        axis: 'x',
        cap: SILVER,
        bottomCap: true,
      })
      // Stout silver forearms with crimson cuffs & dark fists
      k.box([s * 0.31, 0.2, 0.015], [0.155, 0.21, 0.175], p.primary)
      k.box([s * 0.31, 0.115, 0.015], [0.165, 0.062, 0.185], p.trim)
      k.box([s * 0.392, 0.22, 0.015], [0.018, 0.13, 0.085], p.trim)
      k.box([s * 0.31, 0.048, 0.025], [0.12, 0.086, 0.13], p.accent)

      // Iconic broad spread Dinobot back-wings firmly joined via rear shoulder struts
      k.box([s * 0.3, 0.49, -0.135], [0.12, 0.11, 0.08], GUNMETAL)
      k.group([s * 0.33, 0.5, -0.155], [0.04, s * 0.22, -s * 0.2], () => {
        const wingProfile: readonly (readonly [number, number])[] =
          s > 0
            ? [
                [-0.14, -0.17],
                [0.15, -0.21],
                [0.14, 0.26],
                [-0.14, 0.18],
              ]
            : [
                [-0.15, -0.21],
                [0.14, -0.17],
                [0.14, 0.18],
                [-0.14, 0.26],
              ]
        k.prism([s * 0.125, 0.06, 0], wingProfile, 0.042, p.primary)
        k.box([s * 0.125, 0.265, 0], [0.27, 0.042, 0.054], p.secondary, { rotation: [0, 0, s * 0.2] })
        for (const wy of [-0.06, 0.09]) k.box([s * 0.125, wy, 0.018], [0.24, 0.036, 0.02], p.secondary)
        k.box([s * 0.215, 0.04, 0], [0.05, 0.31, 0.052], p.trim)
      })
    }
  },

  legs(k: MeshKit, r: MechaRobot) {
    const p = r.palette
    // Charcoal pelvis with gold belt bar & dark central emblem plinth
    k.box([0, 0.564, 0], [0.35, 0.128, 0.21], p.accent)
    k.box([0, 0.56, 0.105], [0.3, 0.08, 0.025], p.secondary)
    k.box([0, 0.565, 0.118], [0.09, 0.09, 0.018], p.accent)
    for (const s of [-1, 1]) {
      // Sturdy dark-charcoal thighs
      k.box([s * 0.12, 0.435, 0], [0.145, 0.19, 0.18], p.accent)
      // Gold kneecaps & knee axle drums
      k.box([s * 0.12, 0.345, 0.108], [0.125, 0.095, 0.048], p.secondary)
      k.cylinder([s * 0.12, 0.345, 0], 0.055, 0.055, 0.17, 6, GUNMETAL, {
        axis: 'x',
        cap: p.secondary,
        bottomCap: true,
      })
      // Massive boxy silver & charcoal pillar lower legs with crimson shin panels
      k.box([s * 0.12, 0.2, 0], [0.185, 0.26, 0.215], p.primary)
      k.box([s * 0.12, 0.2, 0.112], [0.125, 0.195, 0.024], p.trim)
      k.box([s * 0.218, 0.19, -0.01], [0.045, 0.24, 0.185], p.accent)
      k.box([s * 0.244, 0.21, -0.01], [0.014, 0.08, 0.08], p.secondary)
      // Heavy wide bronto-stomper feet resting cleanly on y = 0
      k.box([s * 0.12, 0.044, 0.03], [0.205, 0.088, 0.29], p.accent)
      k.box([s * 0.12, 0.084, 0.08], [0.18, 0.055, 0.17], p.primary)
      for (const tx of [-0.055, 0.055]) k.box([s * 0.12 + tx, 0.024, 0.182], [0.068, 0.048, 0.048], p.secondary)
    }
  },
}

/**
 * Alt-mode: Iconic G1 Mechanical Tyrannosaurus Rex (mecha-trex).
 */
function buildMechaTrex(k: MeshKit, p: ToyPalette): void {
  // Massive boxy metallic-silver torso tilted upright with gleaming gold chest/belly armor
  k.box([0, 0.43, -0.04], [0.3, 0.26, 0.46], p.primary, { rotation: [-0.24, 0, 0] })
  k.box([0, 0.375, 0.03], [0.25, 0.18, 0.38], p.secondary, { rotation: [-0.24, 0, 0], skip: ['top'] })
  k.box([0, 0.48, 0.185], [0.24, 0.16, 0.09], p.secondary, { rotation: [-0.24, 0, 0], skip: ['back'] })
  for (const s of [-1, 1]) {
    const innerFace = s > 0 ? 'left' : 'right'
    k.box([s * 0.16, 0.44, -0.03], [0.035, 0.19, 0.36], p.primary, {
      rotation: [-0.24, 0, 0],
      skip: [innerFace],
    })
    k.box([s * 0.182, 0.45, 0.03], [0.016, 0.08, 0.15], p.trim, {
      rotation: [-0.24, 0, 0],
      skip: [innerFace],
    })
  }
  // Crisp angular metallic dorsal spine ridges along the back
  for (let i = 0; i < 3; i++) {
    k.prism(
      [0, 0.52 + i * 0.035, -0.17 + i * 0.14],
      [
        [-0.045, 0],
        [0.045, 0],
        [0.015, 0.06],
      ],
      0.11,
      i === 1 ? p.secondary : CHROME,
      [0, -Math.PI / 2, 0],
    )
  }

  // Thick angled metallic-gold & silver neck rising cleanly into the skull
  k.box([0, 0.59, 0.21], [0.2, 0.23, 0.19], p.secondary, { rotation: [0.34, 0, 0] })
  k.box([0, 0.625, 0.215], [0.215, 0.085, 0.19], p.primary, { rotation: [0.34, 0, 0] })

  // Huge rectangular mechanical T-Rex head with hinged jaw, glowing cyan visor, chrome teeth & nostrils
  k.box([0, 0.745, 0.28], [0.22, 0.14, 0.17], p.primary)
  k.box([0, 0.735, 0.425], [0.185, 0.115, 0.21], p.primary)
  k.box([0, 0.808, 0.33], [0.17, 0.028, 0.2], p.secondary, { skip: ['bottom'] })
  k.box([0, 0.665, 0.28], [0.23, 0.048, 0.048], p.secondary)
  k.box([0, 0.635, 0.39], [0.165, 0.058, 0.24], p.primary, { rotation: [0.14, 0, 0] })
  k.box([0, 0.672, 0.38], [0.14, 0.04, 0.2], p.accent, { skip: ['top', 'back'] })
  for (const s of [-1, 1]) {
    const innerFace = s > 0 ? 'left' : 'right'
    k.box([s * 0.055, 0.795, 0.485], [0.04, 0.026, 0.06], GUNMETAL, { skip: ['bottom'] })
    k.box([s * 0.108, 0.76, 0.31], [0.022, 0.052, 0.095], p.accent, { skip: [innerFace] })
    k.box([s * 0.118, 0.76, 0.315], [0.012, 0.032, 0.075], GLASS, { skip: [innerFace] })
    for (const tz of [0.37, 0.43, 0.49]) {
      k.prism(
        [s * 0.082, 0.678, tz],
        [
          [-0.018, 0],
          [0, -0.036],
          [0.018, 0],
        ],
        0.014,
        CHROME,
        [0, -Math.PI / 2, 0],
      )
    }
    // Tiny folded mechanical gold-clawed dino arms tucked against chest
    k.box([s * 0.165, 0.44, 0.175], [0.055, 0.06, 0.09], p.primary, { skip: [innerFace] })
    k.box([s * 0.175, 0.395, 0.245], [0.045, 0.042, 0.1], p.secondary, { rotation: [0.28, 0, 0] })

    // Powerful blocky silver/charcoal hind legs with gold knee-bolts & 3-toed claw feet on y = 0
    k.box([s * 0.185, 0.32, -0.07], [0.12, 0.22, 0.21], p.primary, { rotation: [0.22, 0, 0] })
    k.cylinder([s * 0.25, 0.34, -0.07], 0.05, 0.05, 0.03, 6, p.secondary, { axis: 'x', cap: p.secondary })
    k.box([s * 0.185, 0.155, -0.09], [0.105, 0.19, 0.135], p.accent, { rotation: [-0.18, 0, 0] })
    k.box([s * 0.185, 0.255, 0.005], [0.09, 0.07, 0.045], p.secondary, { skip: ['back'] })
    k.box([s * 0.185, 0.038, -0.04], [0.14, 0.076, 0.22], p.primary, { skip: ['bottom'] })
    for (const tx of [-0.046, 0, 0.046]) {
      k.prism(
        [s * 0.185 + tx, 0, 0.065],
        [
          [0, 0],
          [0.075, 0],
          [0.015, 0.052],
        ],
        0.028,
        tx === 0 ? p.secondary : CHROME,
        [0, -Math.PI / 2, 0],
      )
    }
  }

  // Heavy segmented metallic-silver & gold tapered tail solidly joined to rear torso
  k.box([0, 0.36, -0.28], [0.22, 0.18, 0.18], p.primary, { rotation: [-0.08, 0, 0], skip: ['front'] })
  k.box([0, 0.455, -0.29], [0.14, 0.03, 0.13], p.secondary, { skip: ['bottom'] })
  k.box([0, 0.34, -0.43], [0.14, 0.12, 0.18], p.primary, { rotation: [-0.05, 0, 0], skip: ['front'] })
  k.box([0, 0.328, -0.56], [0.075, 0.068, 0.14], p.secondary, { skip: ['front'] })
}

/**
 * Alt-mode: Iconic G1 Mechanical Triceratops (mecha-triceratops).
 */
function buildMechaTriceratops(k: MeshKit, p: ToyPalette): void {
  // Heavy boxy metallic-silver armored body with crimson dorsal ridge & gold flank bolts
  k.box([0, 0.3, -0.06], [0.34, 0.24, 0.52], p.primary)
  k.box([0, 0.19, -0.06], [0.28, 0.06, 0.46], p.trim, { skip: ['top'] })
  k.box([0, 0.435, -0.06], [0.18, 0.055, 0.46], p.secondary, { skip: ['bottom'] })
  for (const dz of [-0.2, -0.06, 0.08]) k.box([0, 0.465, dz], [0.13, 0.03, 0.065], p.primary, { skip: ['bottom'] })
  for (const s of [-1, 1]) {
    const innerFace = s > 0 ? 'left' : 'right'
    k.box([s * 0.178, 0.31, -0.06], [0.022, 0.11, 0.4], p.secondary, { skip: [innerFace] })
    for (const bz of [-0.17, 0.05]) k.box([s * 0.192, 0.31, bz], [0.016, 0.05, 0.05], p.accent, { skip: [innerFace] })
  }

  // Solid neck mount + huge flared angular silver & crimson frill ringed with bright gold spikes
  k.box([0, 0.31, 0.21], [0.22, 0.18, 0.14], p.trim)
  k.group([0, 0.37, 0.24], [-0.24, 0, 0], () => {
    k.prism(
      [0, 0.02, 0],
      [
        [-0.2, -0.14],
        [0.2, -0.14],
        [0.255, 0.04],
        [0.17, 0.18],
        [-0.17, 0.18],
        [-0.255, 0.04],
      ],
      0.055,
      p.primary,
    )
    k.prism(
      [0, 0.02, 0.018],
      [
        [-0.15, -0.1],
        [0.15, -0.1],
        [0.195, 0.03],
        [0.125, 0.135],
        [-0.125, 0.135],
        [-0.195, 0.03],
      ],
      0.032,
      p.secondary,
    )
    k.prism(
      [0, 0.195, 0],
      [
        [-0.03, -0.02],
        [0.03, -0.02],
        [0, 0.042],
      ],
      0.042,
      p.accent,
    )
    for (const s of [-1, 1]) {
      k.prism(
        [s * 0.16, 0.16, 0],
        [
          [-0.028, -0.025],
          [0.028, -0.025],
          [s * 0.035, 0.045],
        ],
        0.042,
        p.accent,
      )
      k.prism(
        [s * 0.245, 0.045, 0],
        [
          [-0.025, -0.03],
          [0.025, -0.03],
          [s * 0.05, 0.02],
        ],
        0.042,
        p.accent,
      )
    }
  })

  // Boxy silver & crimson snout/head with glowing cyan eyes & three gleaming gold horns
  k.box([0, 0.32, 0.33], [0.22, 0.15, 0.19], p.primary)
  k.box([0, 0.285, 0.455], [0.16, 0.11, 0.12], p.primary, { skip: ['back'] })
  k.box([0, 0.355, 0.43], [0.095, 0.035, 0.15], p.secondary, { skip: ['bottom'] })
  k.box([0, 0.225, 0.44], [0.145, 0.048, 0.14], GUNMETAL, { skip: ['top'] })
  k.group([0, 0.365, 0.495], [-0.55, 0, 0], () =>
    k.cylinder([0, 0, 0], 0.005, 0.025, 0.11, 6, p.accent, { axis: 'z', cap: null, bottomCap: true }),
  )
  for (const s of [-1, 1]) {
    k.box([s * 0.114, 0.34, 0.345], [0.016, 0.036, 0.068], GLASS, { skip: [s > 0 ? 'left' : 'right'] })
    k.group([s * 0.082, 0.395, 0.45], [-0.14, 0, 0], () =>
      k.cylinder([0, 0, 0], 0.005, 0.032, 0.25, 6, p.accent, { axis: 'z', cap: null, bottomCap: true }),
    )
    // Sturdy boxy mechanical pillar legs with gold toe claws resting squarely on y = 0
    for (const lz of [0.1, -0.22]) {
      k.box([s * 0.195, 0.22, lz], [0.105, 0.14, 0.13], p.primary, { skip: ['bottom'] })
      k.box([s * 0.195, 0.135, lz], [0.09, 0.06, 0.105], p.trim, { skip: ['top', 'bottom'] })
      k.box([s * 0.195, 0.058, lz + 0.01], [0.11, 0.116, 0.125], p.primary, { skip: ['bottom'] })
      k.box([s * 0.195, 0.02, lz + 0.082], [0.085, 0.04, 0.036], p.accent, { skip: ['bottom', 'back'] })
    }
  }

  // Segmented silver & crimson mechanical tail extending to z ≈ -0.56
  k.box([0, 0.29, -0.36], [0.2, 0.15, 0.14], p.primary, { skip: ['front'] })
  k.box([0, 0.37, -0.36], [0.11, 0.035, 0.12], p.secondary, { skip: ['bottom'] })
  k.box([0, 0.275, -0.46], [0.13, 0.105, 0.12], p.primary, { skip: ['front'] })
  k.box([0, 0.265, -0.535], [0.075, 0.065, 0.08], p.secondary, { skip: ['front'] })
}

/**
 * Alt-mode: Iconic G1 Mechanical Brontosaurus / Apatosaurus (mecha-bronto).
 */
function buildMechaBronto(k: MeshKit, p: ToyPalette): void {
  // Massive boxy metallic-silver armored torso with gold dorsal plates & crimson flank stripes
  k.box([0, 0.34, -0.04], [0.3, 0.24, 0.54], p.primary)
  k.box([0, 0.225, -0.04], [0.24, 0.065, 0.48], p.accent, { skip: ['top'] })
  k.box([0, 0.47, -0.04], [0.2, 0.045, 0.46], p.secondary, { skip: ['bottom'] })
  for (const dz of [-0.18, -0.04, 0.1]) k.box([0, 0.498, dz], [0.14, 0.032, 0.08], p.primary, { skip: ['bottom'] })
  for (const s of [-1, 1]) {
    const innerFace = s > 0 ? 'left' : 'right'
    k.box([s * 0.158, 0.35, -0.04], [0.022, 0.095, 0.44], p.trim, { skip: [innerFace] })
    k.box([s * 0.156, 0.285, -0.04], [0.02, 0.04, 0.38], p.secondary, { skip: [innerFace] })
    // Four thick boxy mechanical pillar legs with gold toe blocks resting squarely on y = 0
    for (const lz of [0.12, -0.2]) {
      k.box([s * 0.175, 0.25, lz], [0.11, 0.16, 0.135], p.primary, { skip: ['bottom'] })
      k.box([s * 0.175, 0.155, lz], [0.095, 0.065, 0.115], p.accent, { skip: ['top', 'bottom'] })
      k.box([s * 0.175, 0.065, lz + 0.008], [0.115, 0.13, 0.135], p.primary, { skip: ['bottom'] })
      k.box([s * 0.175, 0.0225, lz + 0.084], [0.095, 0.045, 0.036], p.secondary, { skip: ['bottom', 'back'] })
    }
  }

  // Tall angled segmented gleaming gold & silver robotic neck rising steeply from front chest
  k.group([0, 0.61, 0.31], [0.4, 0, 0], () => {
    k.box([0, -0.21, 0], [0.19, 0.16, 0.18], p.primary)
    k.box([0, 0.02, 0], [0.135, 0.52, 0.135], p.secondary)
    for (const ny of [-0.11, -0.01, 0.09, 0.19]) k.box([0, ny, 0], [0.152, 0.032, 0.152], p.primary)
    k.box([0, 0.02, -0.072], [0.06, 0.46, 0.028], p.accent)
  })

  // Compact blocky metallic-silver & gold Brontosaurus head with glowing cyan optic visor
  k.box([0, 0.895, 0.435], [0.145, 0.115, 0.14], p.primary)
  k.box([0, 0.958, 0.425], [0.11, 0.03, 0.11], p.secondary, { skip: ['bottom'] })
  k.box([0, 0.878, 0.525], [0.115, 0.078, 0.095], p.primary, { skip: ['back'] })
  k.box([0, 0.916, 0.52], [0.065, 0.02, 0.08], p.trim, { skip: ['bottom'] })
  k.box([0, 0.832, 0.5], [0.105, 0.036, 0.11], p.secondary, { skip: ['top'] })
  for (const s of [-1, 1]) {
    k.box([s * 0.076, 0.905, 0.455], [0.014, 0.032, 0.068], GLASS, { skip: [s > 0 ? 'left' : 'right'] })
  }

  // Long tapered segmented silver-grey & gold mechanical tail stretching back to z ≈ -0.66
  k.box([0, 0.33, -0.36], [0.2, 0.16, 0.17], p.primary, { rotation: [-0.08, 0, 0], skip: ['front'] })
  k.box([0, 0.415, -0.365], [0.12, 0.03, 0.13], p.secondary, { skip: ['bottom'] })
  k.box([0, 0.305, -0.48], [0.14, 0.115, 0.15], p.primary, { rotation: [-0.08, 0, 0], skip: ['front'] })
  k.box([0, 0.305, -0.49], [0.15, 0.04, 0.04], p.secondary)
  k.box([0, 0.28, -0.575], [0.085, 0.072, 0.11], p.primary, { rotation: [-0.06, 0, 0], skip: ['front'] })
  k.box([0, 0.268, -0.64], [0.048, 0.042, 0.065], p.secondary, { skip: ['front'] })
}

export const DINOBOTS: RobotGroupBundle = {
  robots: {
    'mecha-15': grimlock,
    'mecha-20': slag,
    'mecha-21': sludge,
  },
  vehicles: {
    'mecha-trex': buildMechaTrex,
    'mecha-triceratops': buildMechaTriceratops,
    'mecha-bronto': buildMechaBronto,
  },
}
