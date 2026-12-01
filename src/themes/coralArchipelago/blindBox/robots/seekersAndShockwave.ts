import * as THREE from 'three'
import type { MeshKit, V3 } from '../meshKit'
import type { MechaRobot, ToyPalette } from '../toyCatalog'
import { chestEmblem, DARK, EYE_RED, GLASS, GUNMETAL, LIGHT, sideProfile, SILVER } from './kitHelpers'
import type { CustomRobotSpec, RobotGroupBundle } from './types'

const UP = new THREE.Vector3(0, 1, 0)
const AMBER = '#e5ad2e'

/**
 * Extrude a 2D (x, y) polygon along Z, automatically reversing winding when
 * mirrored (`side < 0`) so flat-shaded normals always face outward.
 */
function mirroredPrism(
  k: MeshKit,
  center: V3,
  profile: readonly (readonly [number, number])[],
  depth: number,
  color: string,
  side: -1 | 1,
  rotation: V3 = [0, 0, 0],
): void {
  const pts =
    side === 1 ? profile : [...profile].reverse().map(([x, y]) => [-x, y] as const)
  k.prism(center, pts, depth, color, rotation)
}

/**
 * Place a solid rectangular strut connecting `a` to `b` with slight end overlap
 * so segmented hoses and angled bipods never show gaps at any camera angle.
 */
function strut(
  k: MeshKit,
  a: V3,
  b: V3,
  width: number,
  depth: number,
  color: string,
  extend = 0.02,
): void {
  const va = new THREE.Vector3(a[0], a[1], a[2])
  const vb = new THREE.Vector3(b[0], b[1], b[2])
  const dir = vb.clone().sub(va)
  const len = dir.length()
  if (len < 1e-5) return
  const mid: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.divideScalar(len))
  const e = new THREE.Euler().setFromQuaternion(q)
  k.box(mid, [width, len + extend, depth], color, { rotation: [e.x, e.y, e.z] })
}

// =============================================================================
// Shared Seeker Frame (mecha-7 Skywarp & mecha-8 Thundercracker)
// =============================================================================

interface SeekerStyle {
  helmetColor: string
  crestColor: string
  cheekVentColor: string
  chestMain: string
  chestFlank: string
  canopyColor: string
  canopyRim: string
  pylonMain: string
  pylonTop: string
  pylonLip: string
  waistMain: string
  beltColor: string
  shoulderMain: string
  shoulderBand: string
  shoulderSecondaryBand?: string
  bicepColor: string
  forearmMain: string
  forearmCuff: string
  rayBody: string
  rayBarrel: string
  rayTip: string
  rayBand?: string
  wingMain: string
  wingStripeOuter: string
  wingStripeInner?: string
  wingTip: string
  tailfinMain: string
  tailfinAccent: string
  pelvisMain: string
  pelvisAccent: string
  kneeGuard: string
  shinMain: string
  shinStripe: string
  calfFinMount: string
  calfFinBlade: string
  footMain: string
  footToe: string
  heavySonicTip?: boolean
}

function buildSeekerHead(k: MeshKit, p: ToyPalette, style: SeekerStyle): void {
  // Neck column resting at y = 0 so head connects solidly to torso top.
  k.cylinder([0, 0.03, 0], 0.055, 0.065, 0.06, 8, GUNMETAL, { cap: GUNMETAL, bottomCap: true })

  // Main angular helmet shell and sharp overhanging brow.
  k.box([0, 0.18, -0.01], [0.24, 0.25, 0.22], style.helmetColor)
  k.box([0, 0.275, 0.035], [0.245, 0.065, 0.18], style.helmetColor)

  // Tall central crown crest and swept top fin.
  k.box([0, 0.325, 0.02], [0.064, 0.075, 0.22], style.helmetColor)
  k.box([0, 0.335, 0.128], [0.042, 0.054, 0.018], style.crestColor)
  k.prism(
    [0, 0.36, -0.02],
    [
      [-0.08, 0],
      [0.11, 0],
      [0.06, 0.045],
      [-0.06, 0.03],
    ],
    0.04,
    style.crestColor,
    [0, -Math.PI / 2, 0],
  )

  // Angled side cheek vents and temple blocks (kept within |x| <= 0.158 for crisp pylon clearance).
  for (const s of [-1, 1] as const) {
    k.box([s * 0.124, 0.17, 0.01], [0.044, 0.215, 0.175], style.helmetColor, {
      rotation: [0, 0, s * -0.07],
    })
    k.box([s * 0.145, 0.19, 0.02], [0.016, 0.135, 0.095], style.cheekVentColor, {
      rotation: [0, 0, s * -0.07],
    })
    k.box([s * 0.128, 0.295, -0.01], [0.036, 0.058, 0.115], style.helmetColor)
    k.box([s * 0.102, 0.15, 0.108], [0.034, 0.17, 0.04], style.helmetColor)
  }

  // Recessed silver face, fierce angled red optics, nose bridge, and thin mouthplate.
  k.box([0, 0.165, 0.102], [0.18, 0.18, 0.03], p.accent)
  k.box([0, 0.08, 0.11], [0.09, 0.045, 0.032], p.accent)
  k.box([0, 0.205, 0.118], [0.15, 0.042, 0.012], DARK)
  for (const s of [-1, 1] as const) {
    k.box([s * 0.042, 0.205, 0.126], [0.052, 0.026, 0.012], EYE_RED, {
      rotation: [0, 0, s * 0.12],
    })
  }
  k.box([0, 0.175, 0.122], [0.024, 0.055, 0.016], p.accent)
  k.box([0, 0.12, 0.122], [0.095, 0.026, 0.014], GUNMETAL)
  k.box([0, 0.12, 0.128], [0.068, 0.01, 0.008], DARK)
}

function buildSeekerTorso(k: MeshKit, r: MechaRobot, style: SeekerStyle): void {
  const p = r.palette

  // Waist, belt stripe, and silver abdominal vent block.
  k.box([0, 0.07, 0], [0.29, 0.14, 0.2], style.waistMain)
  k.box([0, 0.055, 0.01], [0.31, 0.05, 0.21], style.beltColor)
  k.box([0, 0.115, 0.105], [0.18, 0.055, 0.024], p.accent)
  k.box([0, 0.128, 0.118], [0.14, 0.012, 0.008], DARK)
  k.box([0, 0.102, 0.118], [0.14, 0.012, 0.008], DARK)

  // Heroic chest core, flank armor plates, and neck collar bridge.
  k.box([0, 0.315, 0], [0.45, 0.37, 0.23], style.chestMain)
  for (const s of [-1, 1] as const) {
    k.box([s * 0.165, 0.34, 0.04], [0.13, 0.3, 0.19], style.chestFlank)
  }
  k.box([0, 0.495, -0.01], [0.22, 0.05, 0.18], GUNMETAL)

  // Central vertical F-15 jet cockpit canopy nose section.
  k.box([0, 0.32, 0.122], [0.135, 0.34, 0.045], style.chestMain)
  k.box([0, 0.215, 0.136], [0.115, 0.095, 0.032], style.canopyRim)
  k.box([0, 0.355, 0.146], [0.098, 0.205, 0.034], style.canopyRim)
  k.box([0, 0.355, 0.154], [0.084, 0.19, 0.028], style.canopyColor)
  k.prism(
    [0, 0.355, 0.168],
    [
      [-0.036, -0.088],
      [0.036, -0.088],
      [0.024, 0.088],
      [-0.024, 0.088],
    ],
    0.016,
    style.canopyColor,
  )
  k.box([0, 0.405, 0.17], [0.096, 0.016, 0.022], style.helmetColor)

  // Flanking twin chest turbine intakes.
  for (const s of [-1, 1] as const) {
    k.box([s * 0.155, 0.355, 0.138], [0.11, 0.14, 0.024], p.accent)
    k.box([s * 0.155, 0.355, 0.148], [0.082, 0.105, 0.012], DARK)
    k.cylinder([s * 0.155, 0.355, 0.154], 0.034, 0.034, 0.012, 8, SILVER, {
      axis: 'z',
      cap: style.chestFlank,
    })
  }

  // Iconic tall squared shoulder-intake pylons rising beside the neck (|x| in [0.167, 0.249]).
  for (const s of [-1, 1] as const) {
    k.box([s * 0.208, 0.57, -0.015], [0.076, 0.22, 0.16], style.pylonMain)
    k.box([s * 0.208, 0.655, -0.015], [0.082, 0.042, 0.168], style.pylonTop)
    k.box([s * 0.208, 0.58, 0.066], [0.052, 0.13, 0.012], DARK)
    k.box([s * 0.208, 0.648, 0.07], [0.064, 0.02, 0.016], style.pylonLip)
  }

  // Rear folded jet spine pack and twin back nozzles.
  k.box([0, 0.3, -0.145], [0.22, 0.32, 0.09], style.chestMain)
  k.cylinder([0, 0.51, -0.145], 0.008, 0.055, 0.16, 6, p.accent)
  for (const s of [-1, 1] as const) {
    k.cylinder([s * 0.06, 0.16, -0.155], 0.032, 0.04, 0.06, 6, GUNMETAL, { bottomCap: true })
  }

  // Visible faction emblem on front chest below canopy.
  chestEmblem(k, r.faction, [0, 0.21, 0.16])
}

function buildSeekerArms(k: MeshKit, p: ToyPalette, style: SeekerStyle): void {
  const wingProfile: readonly (readonly [number, number])[] = [
    [0, -0.15],
    [0.36, 0.18],
    [0.36, 0.4],
    [0, 0.2],
  ]
  const outerStripeProfile: readonly (readonly [number, number])[] = [
    [0.14, 0.01],
    [0.31, 0.165],
    [0.31, 0.34],
    [0.14, 0.235],
  ]
  const innerStripeProfile: readonly (readonly [number, number])[] = [
    [0.06, -0.065],
    [0.14, 0.01],
    [0.14, 0.235],
    [0.06, 0.19],
  ]
  const tipProfile: readonly (readonly [number, number])[] = [
    [0.31, 0.14],
    [0.365, 0.185],
    [0.365, 0.402],
    [0.31, 0.372],
  ]

  for (const s of [-1, 1] as const) {
    // Armored shoulder with inner joint axle joining torso side cleanly below the intake pylons.
    k.box([s * 0.322, 0.475, 0], [0.148, 0.145, 0.22], style.shoulderMain)
    k.cylinder([s * 0.235, 0.47, 0], 0.044, 0.044, 0.085, 6, GUNMETAL, {
      axis: 'x',
      cap: s === -1 ? GUNMETAL : null,
      bottomCap: s === 1,
    })
    k.box([s * 0.322, 0.532, 0], [0.156, 0.032, 0.228], style.shoulderBand)
    if (style.shoulderSecondaryBand) {
      k.box([s * 0.322, 0.5, 0], [0.154, 0.02, 0.226], style.shoulderSecondaryBand, {
        skip: ['top', 'bottom'],
      })
    }

    // Bicep, silver elbow joint, forearm, cuff, and dark fist resting at y = 0.
    k.box([s * 0.315, 0.365, 0], [0.112, 0.115, 0.125], style.bicepColor)
    k.cylinder([s * 0.315, 0.31, 0], 0.045, 0.045, 0.115, 6, p.accent, {
      axis: 'x',
      cap: DARK,
      bottomCap: true,
    })
    k.box([s * 0.315, 0.188, 0.005], [0.132, 0.205, 0.152], style.forearmMain)
    k.box([s * 0.315, 0.132, 0.015], [0.142, 0.066, 0.146], style.forearmCuff, {
      skip: ['top', 'bottom'],
    })
    k.box([s * 0.315, 0.222, 0.082], [0.082, 0.098, 0.014], p.accent, { skip: ['back'] })
    k.box([s * 0.315, 0.045, 0.015], [0.104, 0.09, 0.12], DARK)

    // Twin Null-Ray arm cannons solidly mounted to outer upper arm, pitched forward/down-ready.
    k.box([s * 0.388, 0.38, 0.015], [0.072, 0.082, 0.085], style.rayBody)
    k.group([s * 0.425, 0.372, 0.04], [0.32, 0, 0], () => {
      k.box([0, 0, -0.035], [0.062, 0.066, 0.19], style.rayBody)
      k.cylinder([0, 0, 0.14], 0.024, 0.03, 0.2, 6, style.rayBarrel, {
        axis: 'z',
        cap: style.rayBarrel,
      })
      if (style.rayBand) {
        k.box([0, 0, 0.11], [0.062, 0.062, 0.036], style.rayBand)
      }
      if (style.heavySonicTip) {
        k.cylinder([0, 0, 0.26], 0.028, 0.02, 0.065, 6, style.rayTip, {
          axis: 'z',
          cap: DARK,
        })
      } else {
        k.cylinder([0, 0, 0.265], 0.012, 0.022, 0.075, 6, style.rayTip, {
          axis: 'z',
          cap: p.trim,
        })
      }
    })

    // Swept-back F-15 wings solidly anchored behind shoulders via heavy rear hinge brackets.
    k.box([s * 0.3, 0.485, -0.13], [0.12, 0.12, 0.085], style.wingMain)
    k.group([s * 0.275, 0.455, -0.155], [0, s * 0.24, 0], () => {
      mirroredPrism(k, [0, 0, 0], wingProfile, 0.026, style.wingMain, s)
      mirroredPrism(k, [0, 0, 0], outerStripeProfile, 0.032, style.wingStripeOuter, s)
      if (style.wingStripeInner) {
        mirroredPrism(k, [0, 0, 0], innerStripeProfile, 0.031, style.wingStripeInner, s)
      }
      mirroredPrism(k, [0, 0, 0], tipProfile, 0.03, style.wingTip, s)
    })

    // Angled twin tailfins joined firmly to the lower wing hinge.
    k.box([s * 0.26, 0.385, -0.155], [0.055, 0.13, 0.045], style.tailfinMain)
    k.prism(
      [s * 0.26, 0.315, -0.18],
      [
        [-0.085, -0.1],
        [0.04, -0.05],
        [0.04, 0.115],
        [-0.045, 0.1],
      ],
      0.022,
      style.tailfinMain,
      [0, -Math.PI / 2, 0],
    )
    k.box([s * 0.26, 0.365, -0.215], [0.028, 0.042, 0.065], style.tailfinAccent)
  }
}

function buildSeekerLegs(k: MeshKit, p: ToyPalette, style: SeekerStyle): void {
  // Pelvis block, crotch armor, and hip side skirts.
  k.box([0, 0.56, 0], [0.32, 0.12, 0.2], style.pelvisMain)
  k.box([0, 0.54, 0.098], [0.11, 0.13, 0.032], style.pelvisAccent)
  for (const s of [-1, 1] as const) {
    k.box([s * 0.165, 0.555, 0], [0.035, 0.11, 0.18], style.pelvisAccent)

    // Silver thighs and knee guards.
    k.box([s * 0.105, 0.44, 0], [0.115, 0.19, 0.145], p.accent)
    k.box([s * 0.105, 0.345, 0.03], [0.125, 0.07, 0.145], GUNMETAL)
    k.box([s * 0.105, 0.355, 0.102], [0.085, 0.065, 0.022], style.kneeGuard)

    // Boxy Seeker lower legs with shin stripes and silver ankle trim.
    k.box([s * 0.105, 0.2, -0.005], [0.155, 0.27, 0.19], style.shinMain)
    k.box([s * 0.105, 0.2, 0.095], [0.07, 0.22, 0.018], style.shinStripe)
    k.box([s * 0.105, 0.12, 0.098], [0.115, 0.035, 0.014], p.accent)

    // Outer calf tail-stabilizer fins angled slightly backward.
    k.box([s * 0.192, 0.2, -0.02], [0.042, 0.2, 0.095], style.calfFinMount)
    k.group([s * 0.198, 0.2, -0.02], [0, s * 0.24, 0], () => {
      mirroredPrism(
        k,
        [0, 0, 0],
        [
          [0, -0.105],
          [0.09, -0.06],
          [0.08, 0.095],
          [0, 0.115],
        ],
        0.024,
        style.calfFinBlade,
        s,
      )
    })

    // Thruster feet resting cleanly on y = 0.
    k.box([s * 0.105, 0.04, 0.06], [0.15, 0.08, 0.22], style.footMain)
    k.box([s * 0.105, 0.032, 0.162], [0.12, 0.052, 0.036], style.footToe)
    k.cylinder([s * 0.105, 0.045, -0.065], 0.045, 0.052, 0.09, 6, GUNMETAL, {
      cap: GUNMETAL,
      bottomCap: true,
    })
  }
}

const SEEKER_BADGES = {
  head: [0, 0.275, 0.131] as V3,
  arms: [0.322, 0.475, 0.116] as V3,
  legs: [0, 0.555, 0.12] as V3,
}

// =============================================================================
// mecha-7: Skywarp (Black & Purple G1 Seeker)
// =============================================================================

function skywarpStyle(p: ToyPalette): SeekerStyle {
  return {
    helmetColor: p.primary,
    crestColor: p.secondary,
    cheekVentColor: p.secondary,
    chestMain: p.primary,
    chestFlank: p.secondary,
    canopyColor: p.trim,
    canopyRim: p.accent,
    pylonMain: p.primary,
    pylonTop: p.secondary,
    pylonLip: p.accent,
    waistMain: p.primary,
    beltColor: p.secondary,
    shoulderMain: p.primary,
    shoulderBand: p.secondary,
    bicepColor: p.accent,
    forearmMain: p.primary,
    forearmCuff: p.secondary,
    rayBody: p.secondary,
    rayBarrel: p.accent,
    rayTip: p.secondary,
    wingMain: p.primary,
    wingStripeOuter: p.secondary,
    wingTip: p.accent,
    tailfinMain: p.primary,
    tailfinAccent: p.secondary,
    pelvisMain: p.primary,
    pelvisAccent: p.secondary,
    kneeGuard: p.secondary,
    shinMain: p.primary,
    shinStripe: p.secondary,
    calfFinMount: p.secondary,
    calfFinBlade: p.primary,
    footMain: DARK,
    footToe: p.accent,
  }
}

const SKYWARP_SPEC: CustomRobotSpec = {
  head(k, r) {
    buildSeekerHead(k, r.palette, skywarpStyle(r.palette))
  },
  torso(k, r) {
    buildSeekerTorso(k, r, skywarpStyle(r.palette))
  },
  arms(k, r) {
    buildSeekerArms(k, r.palette, skywarpStyle(r.palette))
  },
  legs(k, r) {
    buildSeekerLegs(k, r.palette, skywarpStyle(r.palette))
  },
  badges: SEEKER_BADGES,
  vehicleDetail(k, r) {
    const p = r.palette
    // Amber canopy highlight and purple radome collar.
    k.box([0, 0.285, 0.24], [0.068, 0.046, 0.2], p.trim)
    k.box([0, 0.288, 0.255], [0.074, 0.016, 0.02], p.primary)
    k.cylinder([0, 0.2, 0.48], 0.056, 0.058, 0.04, 6, p.secondary, { axis: 'z', cap: p.secondary })

    for (const s of [-1, 1] as const) {
      // Boxy F-15 side air intakes, dorsal purple stripes, rear nozzles, and horizontal tailplanes.
      k.box([s * 0.105, 0.195, -0.12], [0.085, 0.082, 0.56], p.primary)
      k.box([s * 0.105, 0.195, 0.162], [0.062, 0.056, 0.014], DARK)
      k.box([s * 0.105, 0.24, -0.1], [0.055, 0.012, 0.42], p.secondary)
      k.cylinder([s * 0.105, 0.195, -0.435], 0.036, 0.032, 0.07, 6, GUNMETAL, {
        axis: 'z',
        cap: DARK,
        bottomCap: true,
      })
      k.box([s * 0.19, 0.188, -0.35], [0.16, 0.016, 0.11], p.primary, {
        rotation: [0, s * 0.25, 0],
      })

      // Purple leading-edge wing stripes, black wing fairings, silver tips, and tailfin accents.
      k.box([s * 0.275, 0.194, -0.005], [0.46, 0.024, 0.055], p.secondary, {
        rotation: [0, s * 0.756, 0],
      })
      k.box([s * 0.25, 0.192, -0.1], [0.34, 0.022, 0.12], p.primary, {
        rotation: [0, s * 0.42, 0],
      })
      k.box([s * 0.45, 0.188, -0.19], [0.06, 0.024, 0.09], p.accent)
      k.box([s * 0.08, 0.37, -0.26], [0.026, 0.04, 0.11], p.secondary)

      // Twin underwing Null-Ray pods on solid pylons (min.y ≈ 0.086).
      k.box([s * 0.23, 0.155, -0.06], [0.026, 0.075, 0.12], p.primary)
      k.box([s * 0.23, 0.112, -0.08], [0.046, 0.046, 0.18], p.secondary)
      k.cylinder([s * 0.23, 0.112, 0.08], 0.018, 0.022, 0.16, 6, p.accent, {
        axis: 'z',
        cap: p.trim,
        bottomCap: true,
      })
    }
  },
}

// =============================================================================
// mecha-8: Thundercracker (Blue, Black & Red-Stripe G1 Seeker)
// =============================================================================

function thundercrackerStyle(p: ToyPalette): SeekerStyle {
  return {
    helmetColor: p.secondary,
    crestColor: p.primary,
    cheekVentColor: p.primary,
    chestMain: p.primary,
    chestFlank: p.primary,
    canopyColor: AMBER,
    canopyRim: p.accent,
    pylonMain: p.primary,
    pylonTop: p.secondary,
    pylonLip: p.trim,
    waistMain: p.secondary,
    beltColor: p.trim,
    shoulderMain: p.primary,
    shoulderBand: p.trim,
    shoulderSecondaryBand: p.accent,
    bicepColor: p.secondary,
    forearmMain: p.primary,
    forearmCuff: p.trim,
    rayBody: p.secondary,
    rayBarrel: p.accent,
    rayTip: p.secondary,
    rayBand: p.trim,
    wingMain: p.primary,
    wingStripeOuter: p.trim,
    wingStripeInner: p.accent,
    wingTip: p.secondary,
    tailfinMain: p.primary,
    tailfinAccent: p.trim,
    pelvisMain: p.secondary,
    pelvisAccent: p.primary,
    kneeGuard: p.trim,
    shinMain: p.primary,
    shinStripe: p.accent,
    calfFinMount: p.trim,
    calfFinBlade: p.secondary,
    footMain: p.secondary,
    footToe: p.accent,
    heavySonicTip: true,
  }
}

const THUNDERCRACKER_SPEC: CustomRobotSpec = {
  head(k, r) {
    buildSeekerHead(k, r.palette, thundercrackerStyle(r.palette))
  },
  torso(k, r) {
    buildSeekerTorso(k, r, thundercrackerStyle(r.palette))
  },
  arms(k, r) {
    buildSeekerArms(k, r.palette, thundercrackerStyle(r.palette))
  },
  legs(k, r) {
    buildSeekerLegs(k, r.palette, thundercrackerStyle(r.palette))
  },
  badges: SEEKER_BADGES,
  vehicleDetail(k, r) {
    const p = r.palette
    // Silver-rimmed amber canopy framing cleanly over the base jet cockpit.
    k.box([0, 0.274, 0.24], [0.104, 0.072, 0.245], p.secondary)
    k.box([0, 0.252, 0.24], [0.11, 0.018, 0.255], p.accent)
    k.box([0, 0.295, 0.24], [0.082, 0.052, 0.205], AMBER)
    k.box([0, 0.302, 0.255], [0.088, 0.016, 0.02], p.secondary)

    for (const s of [-1, 1] as const) {
      // Metallic-blue F-15 side air intakes with red intake lip trim and dark nozzles.
      k.box([s * 0.105, 0.195, -0.12], [0.085, 0.082, 0.56], p.primary)
      k.box([s * 0.105, 0.195, 0.162], [0.062, 0.056, 0.014], DARK)
      k.box([s * 0.105, 0.24, 0.04], [0.088, 0.014, 0.2], p.trim)
      k.cylinder([s * 0.105, 0.195, -0.435], 0.036, 0.032, 0.07, 6, GUNMETAL, {
        axis: 'z',
        cap: DARK,
        bottomCap: true,
      })
      k.box([s * 0.19, 0.188, -0.35], [0.16, 0.016, 0.11], p.primary, {
        rotation: [0, s * 0.25, 0],
      })

      // Signature crimson red & crisp silver parallel stripes over blue wings.
      k.box([s * 0.24, 0.192, -0.09], [0.36, 0.022, 0.17], p.primary, {
        rotation: [0, s * 0.48, 0],
      })
      k.box([s * 0.275, 0.196, -0.002], [0.46, 0.024, 0.044], p.trim, {
        rotation: [0, s * 0.756, 0],
      })
      k.box([s * 0.265, 0.195, -0.056], [0.42, 0.024, 0.036], p.accent, {
        rotation: [0, s * 0.756, 0],
      })
      k.box([s * 0.45, 0.188, -0.19], [0.06, 0.024, 0.09], p.trim)
      k.box([s * 0.08, 0.4, -0.265], [0.026, 0.038, 0.095], p.trim)

      // Twin sonic-boom underwing weapon pods on solid pylons (min.y ≈ 0.083).
      k.box([s * 0.23, 0.155, -0.06], [0.026, 0.075, 0.12], p.secondary)
      k.cylinder([s * 0.23, 0.112, -0.07], 0.026, 0.026, 0.18, 6, p.secondary, {
        axis: 'z',
        cap: p.secondary,
        bottomCap: true,
      })
      k.cylinder([s * 0.23, 0.112, 0.01], 0.029, 0.029, 0.032, 6, p.trim, {
        axis: 'z',
        cap: p.trim,
        bottomCap: true,
      })
      k.cylinder([s * 0.23, 0.112, 0.065], 0.022, 0.026, 0.11, 6, p.accent, {
        axis: 'z',
        cap: DARK,
      })
    }
  },
}

// =============================================================================
// mecha-9: Shockwave (Purple G1 Cyclops Scientist & Cybertronian Laser Cannon)
// =============================================================================

const SHOCKWAVE_SPEC: CustomRobotSpec = {
  head(k, r) {
    const p = r.palette

    // Neck base resting cleanly at y = 0.
    k.cylinder([0, 0.032, 0], 0.056, 0.066, 0.064, 6, GUNMETAL, { cap: GUNMETAL, bottomCap: true })

    // Hexagonal angular purple helmet, forehead cap, dorsal crest, and chin bevel.
    k.prism(
      [0, 0, -0.005],
      [
        [-0.08, 0.06],
        [0.08, 0.06],
        [0.135, 0.175],
        [0.085, 0.305],
        [-0.085, 0.305],
        [-0.135, 0.175],
      ],
      0.22,
      p.primary,
    )
    k.box([0, 0.305, 0.01], [0.155, 0.055, 0.2], p.primary)
    k.box([0, 0.35, -0.01], [0.042, 0.055, 0.19], p.secondary)
    k.box([0, 0.08, 0.095], [0.13, 0.045, 0.045], p.primary)

    // Hexagonal face bezel and recessed dark optic screen.
    k.prism(
      [0, 0, 0.106],
      [
        [-0.072, 0.085],
        [0.072, 0.085],
        [0.115, 0.178],
        [0.074, 0.278],
        [-0.074, 0.278],
        [-0.115, 0.178],
      ],
      0.022,
      p.primary,
    )
    k.prism(
      [0, 0, 0.116],
      [
        [-0.056, 0.102],
        [0.056, 0.102],
        [0.094, 0.178],
        [0.058, 0.258],
        [-0.058, 0.258],
        [-0.094, 0.178],
      ],
      0.016,
      DARK,
    )

    // Single large glowing bright yellow hexagonal cyclops eye (no second eye, no mouth).
    k.cylinder([0, 0.18, 0.125], 0.052, 0.056, 0.012, 6, GUNMETAL, { axis: 'z', cap: GUNMETAL })
    k.cylinder([0, 0.18, 0.132], 0.04, 0.044, 0.016, 6, p.trim, { axis: 'z', cap: p.trim })
    k.sphere([0, 0.18, 0.139], [0.022, 0.022, 0.008], LIGHT, 3, 6)

    // Tall flared purple side ear-fins rising to y ≈ 0.36.
    for (const s of [-1, 1] as const) {
      k.cylinder([s * 0.135, 0.185, 0], 0.042, 0.042, 0.06, 6, p.secondary, {
        axis: 'x',
        cap: p.accent,
        bottomCap: true,
      })
      k.group([s * 0.148, 0.185, 0], [0, 0, s * -0.16], () => {
        k.box([0, 0.07, 0], [0.036, 0.17, 0.095], p.primary)
        k.box([0, 0.165, -0.008], [0.026, 0.04, 0.065], p.secondary)
        k.box([s * 0.019, 0.05, 0], [0.008, 0.1, 0.045], p.accent)
      })
    }
  },

  torso(k, r) {
    const p = r.palette

    // Waist, lavender abdomen armor, and silver belt detailing.
    k.box([0, 0.075, 0], [0.3, 0.15, 0.2], p.primary)
    k.box([0, 0.095, 0.102], [0.22, 0.11, 0.028], p.secondary)
    k.box([0, 0.04, 0.108], [0.28, 0.038, 0.022], p.accent)
    for (const s of [-1, 1] as const) {
      k.box([s * 0.06, 0.1, 0.118], [0.028, 0.07, 0.012], p.accent)
    }

    // Broad heroic hexagonal purple chest with collar and shoulder mounts.
    k.prism(
      [0, 0, 0],
      [
        [-0.17, 0.13],
        [0.17, 0.13],
        [0.24, 0.31],
        [0.2, 0.495],
        [-0.2, 0.495],
        [-0.24, 0.31],
      ],
      0.24,
      p.primary,
    )
    k.box([0, 0.5, -0.01], [0.2, 0.045, 0.17], p.secondary)
    for (const s of [-1, 1] as const) {
      k.box([s * 0.165, 0.505, 0], [0.105, 0.055, 0.18], p.primary)
    }

    // Large protruding trapezoidal lavender/silver chest window with pale glowing core.
    k.prism(
      [0, 0, 0.125],
      [
        [-0.105, 0.22],
        [0.105, 0.22],
        [0.165, 0.44],
        [-0.165, 0.44],
      ],
      0.065,
      p.secondary,
    )
    k.prism(
      [0, 0, 0.156],
      [
        [-0.088, 0.24],
        [0.088, 0.24],
        [0.14, 0.422],
        [-0.14, 0.422],
      ],
      0.02,
      p.accent,
    )
    k.prism(
      [0, 0, 0.165],
      [
        [-0.072, 0.256],
        [0.072, 0.256],
        [0.118, 0.408],
        [-0.118, 0.408],
      ],
      0.014,
      GLASS,
    )
    k.box([0, 0.34, 0.172], [0.17, 0.016, 0.008], p.accent)

    // Lower chest plinth and visible faction emblem.
    k.box([0, 0.175, 0.132], [0.16, 0.09, 0.044], p.primary)
    chestEmblem(k, r.faction, [0, 0.17, 0.16])

    // Boxy rear power-pack backpack with reactor coil and left hose port.
    k.box([0, 0.33, -0.165], [0.28, 0.32, 0.12], p.primary)
    k.box([0, 0.43, -0.225], [0.22, 0.08, 0.022], p.secondary)
    k.cylinder([0, 0.3, -0.228], 0.055, 0.055, 0.03, 6, p.accent, {
      axis: 'z',
      cap: p.secondary,
      bottomCap: true,
    })
    k.cylinder([0.145, 0.34, -0.165], 0.032, 0.032, 0.06, 6, DARK, {
      axis: 'x',
      cap: GUNMETAL,
      bottomCap: true,
    })
    for (const s of [-1, 1] as const) {
      k.box([s * 0.09, 0.19, -0.18], [0.07, 0.1, 0.08], GUNMETAL)
    }
  },

  arms(k, r) {
    const p = r.palette

    // Broad angular purple shoulders, lavender vents, biceps, and silver elbow joints.
    for (const s of [-1, 1] as const) {
      k.box([s * 0.315, 0.49, 0], [0.185, 0.175, 0.23], p.primary)
      k.box([s * 0.325, 0.58, 0], [0.15, 0.036, 0.19], p.secondary)
      k.cylinder([s * 0.225, 0.48, 0], 0.048, 0.048, 0.07, 6, GUNMETAL, {
        axis: 'x',
        cap: GUNMETAL,
        bottomCap: true,
      })
      k.box([s * 0.408, 0.49, 0], [0.018, 0.095, 0.135], p.secondary)
      k.box([s * 0.31, 0.365, 0], [0.12, 0.115, 0.135], p.primary)
      k.cylinder([s * 0.31, 0.305, 0], 0.048, 0.048, 0.125, 6, p.accent, {
        axis: 'x',
        cap: DARK,
        bottomCap: true,
      })
    }

    // Right arm (x = -0.31): normal purple forearm and dark mechanical fist resting at y = 0.
    k.box([-0.31, 0.19, 0.005], [0.145, 0.215, 0.16], p.primary)
    k.box([-0.31, 0.12, 0.01], [0.155, 0.06, 0.168], p.secondary)
    k.box([-0.31, 0.215, 0.088], [0.085, 0.105, 0.014], p.accent)
    k.box([-0.31, 0.045, 0.015], [0.11, 0.09, 0.125], DARK)
    k.box([-0.255, 0.045, 0.055], [0.032, 0.05, 0.055], GUNMETAL)

    // Left arm (x = +0.31): iconic Shockwave laser gun arm.
    k.box([0.31, 0.21, 0.01], [0.145, 0.19, 0.17], p.primary)
    k.box([0.31, 0.125, -0.005], [0.125, 0.06, 0.13], p.secondary)
    k.group([0.31, 0.195, 0.08], [0.22, 0, 0], () => {
      k.cylinder([0, 0, 0.01], 0.064, 0.072, 0.07, 6, p.accent, {
        axis: 'z',
        cap: p.accent,
        bottomCap: true,
      })
      k.cylinder([0, 0, 0.135], 0.046, 0.058, 0.21, 6, p.secondary, {
        axis: 'z',
        cap: p.secondary,
      })
      k.cylinder([0, 0, 0.11], 0.06, 0.06, 0.026, 6, p.accent, {
        axis: 'z',
        cap: p.accent,
        bottomCap: true,
      })
      k.cylinder([0, 0, 0.205], 0.054, 0.054, 0.026, 6, p.accent, {
        axis: 'z',
        cap: p.accent,
        bottomCap: true,
      })
      k.cylinder([0, 0, 0.275], 0.056, 0.042, 0.08, 6, p.secondary, {
        axis: 'z',
        cap: DARK,
        bottomCap: true,
      })
      k.cylinder([0, 0, 0.315], 0.032, 0.036, 0.026, 6, p.trim, { axis: 'z', cap: LIGHT })
      k.box([0, 0.052, 0.13], [0.022, 0.022, 0.18], p.primary)
      k.box([0, -0.052, 0.13], [0.022, 0.022, 0.18], p.primary)
    })

    // Segmented dark power hose curving cleanly from rear left shoulder into gun forearm.
    const hosePts: readonly V3[] = [
      [0.285, 0.46, -0.09],
      [0.328, 0.435, -0.16],
      [0.365, 0.37, -0.195],
      [0.375, 0.295, -0.195],
      [0.36, 0.23, -0.155],
      [0.325, 0.2, -0.06],
    ]
    for (let i = 0; i < hosePts.length - 1; i++) {
      strut(k, hosePts[i]!, hosePts[i + 1]!, 0.04, 0.04, DARK, 0.024)
      if (i > 0) {
        k.box(hosePts[i]!, [0.048, 0.048, 0.048], GUNMETAL)
      }
    }
  },

  legs(k, r) {
    const p = r.palette

    // Pelvis block, lavender crest, and side hip armor.
    k.box([0, 0.56, 0], [0.33, 0.12, 0.21], p.primary)
    k.box([0, 0.545, 0.105], [0.11, 0.135, 0.03], p.secondary)
    for (const s of [-1, 1] as const) {
      k.box([s * 0.17, 0.555, 0], [0.036, 0.11, 0.18], p.secondary)

      // Heavy sculptural thighs and lavender knee armor.
      k.box([s * 0.11, 0.44, 0], [0.125, 0.19, 0.155], p.accent)
      k.box([s * 0.118, 0.445, 0.015], [0.125, 0.155, 0.155], p.secondary)
      k.box([s * 0.11, 0.34, 0], [0.12, 0.07, 0.14], GUNMETAL)
      k.box([s * 0.11, 0.345, 0.085], [0.115, 0.085, 0.055], p.secondary)

      // Angular purple calves with protruding silver & dark rear-gun-barrel vents.
      k.box([s * 0.11, 0.2, 0.005], [0.165, 0.27, 0.2], p.primary)
      k.box([s * 0.11, 0.205, 0.108], [0.095, 0.21, 0.024], p.secondary)
      k.box([s * 0.196, 0.21, 0.005], [0.022, 0.2, 0.14], p.primary)
      k.box([s * 0.11, 0.21, -0.108], [0.11, 0.22, 0.05], DARK)
      k.box([s * 0.11, 0.265, -0.132], [0.09, 0.032, 0.022], p.accent)
      k.box([s * 0.11, 0.155, -0.132], [0.09, 0.032, 0.022], p.accent)
      k.box([s * 0.11, 0.21, -0.134], [0.03, 0.2, 0.018], p.accent)

      // Sturdy dark & purple feet resting cleanly at y = 0.
      k.box([s * 0.11, 0.035, 0.04], [0.17, 0.07, 0.28], DARK)
      k.box([s * 0.11, 0.068, 0.075], [0.15, 0.055, 0.18], p.primary)
      k.box([s * 0.11, 0.09, 0.095], [0.12, 0.028, 0.03], p.accent)
    }
  },

  badges: {
    head: [0, 0.305, 0.116],
    arms: [0.315, 0.49, 0.121],
    legs: [0, 0.555, 0.126],
  },
}

/**
 * Alt-mode for Shockwave (`laser-cannon`): G1 Cybertronian Space Laser Cannon.
 * Resting solidly on y = 0 with bounding box ~0.56 x 0.56 x 1.17.
 */
function laserCannon(k: MeshKit, p: ToyPalette): void {
  // Angled underside grip stand, foot base at y = 0, and trigger guard.
  sideProfile(
    k,
    [
      [-0.26, 0],
      [-0.1, 0],
      [-0.02, 0.28],
      [-0.18, 0.28],
    ],
    0.14,
    p.primary,
  )
  k.box([0, 0.02, -0.18], [0.18, 0.04, 0.2], DARK)
  k.box([0, 0.175, 0.02], [0.06, 0.025, 0.14], p.secondary)
  k.box([0, 0.225, 0.08], [0.06, 0.1, 0.025], p.secondary)
  k.box([0, 0.23, 0.015], [0.03, 0.075, 0.025], p.accent)

  // Forward bipod support legs resting cleanly at y = 0.
  for (const s of [-1, 1] as const) {
    strut(k, [s * 0.07, 0.24, 0.23], [s * 0.135, 0.024, 0.275], 0.032, 0.034, GUNMETAL, 0.014)
    k.box([s * 0.14, 0.018, 0.275], [0.08, 0.036, 0.1], DARK)
  }

  // Chunky hexagonal central purple reactor chassis with glowing core ribs.
  k.prism(
    [0, 0, -0.09],
    [
      [-0.09, 0.19],
      [0.09, 0.19],
      [0.145, 0.31],
      [0.1, 0.43],
      [-0.1, 0.43],
      [-0.145, 0.31],
    ],
    0.5,
    p.primary,
  )
  for (const s of [-1, 1] as const) {
    k.box([s * 0.145, 0.31, -0.09], [0.026, 0.11, 0.36], p.secondary)
  }
  for (const z of [-0.21, -0.09, 0.03]) {
    k.box([0, 0.31, z], [0.31, 0.145, 0.032], p.accent)
  }
  k.box([0, 0.432, -0.09], [0.13, 0.018, 0.28], GLASS)

  // Rear energy stock and glowing reactor tail cap (extends to z = -0.56).
  k.box([0, 0.31, -0.41], [0.18, 0.17, 0.18], p.primary)
  k.cylinder([0, 0.31, -0.52], 0.065, 0.055, 0.06, 6, p.accent, {
    axis: 'z',
    cap: null,
    bottomCap: true,
  })
  k.cylinder([0, 0.31, -0.555], 0.042, 0.036, 0.02, 6, p.trim, {
    axis: 'z',
    cap: null,
    bottomCap: true,
  })

  // Two stubby swept Cybertronian side stabilizer wings (total span ≈ 0.56).
  const wingletProfile: readonly (readonly [number, number])[] = [
    [0, -0.14],
    [0.15, 0.02],
    [0.15, 0.16],
    [0, 0.18],
  ]
  for (const s of [-1, 1] as const) {
    k.box([s * 0.165, 0.3, -0.12], [0.07, 0.09, 0.28], p.secondary)
    k.group([s * 0.13, 0.3, -0.1], [0, 0, s * -0.14], () => {
      mirroredPrism(k, [0, 0, 0], wingletProfile, 0.032, p.primary, s, [-Math.PI / 2, 0, 0])
      k.box([s * 0.138, 0, -0.09], [0.026, 0.038, 0.13], p.accent)
    })
  }

  // Long sleek purple & lavender laser barrel extending forward to z = +0.605.
  k.cylinder([0, 0.31, 0.22], 0.078, 0.095, 0.16, 6, p.primary, { axis: 'z', cap: p.primary })
  k.cylinder([0, 0.31, 0.42], 0.052, 0.068, 0.3, 6, p.secondary, { axis: 'z', cap: p.secondary })
  k.box([0, 0.31, 0.36], [0.022, 0.165, 0.22], p.accent)
  k.box([0, 0.31, 0.36], [0.165, 0.022, 0.22], p.accent)
  k.cylinder([0, 0.31, 0.525], 0.064, 0.064, 0.035, 6, p.accent, {
    axis: 'z',
    cap: p.accent,
    bottomCap: true,
  })
  k.cylinder([0, 0.31, 0.575], 0.062, 0.05, 0.05, 6, p.trim, {
    axis: 'z',
    cap: DARK,
    bottomCap: true,
  })
  k.cylinder([0, 0.31, 0.595], 0.034, 0.034, 0.02, 6, LIGHT, { axis: 'z', cap: LIGHT })

  // Dorsal cylindrical scope and sight rail on top (max.y ≈ 0.559).
  for (const z of [-0.18, 0.04]) {
    k.box([0, 0.465, z], [0.045, 0.08, 0.045], DARK)
  }
  k.cylinder([0, 0.505, -0.05], 0.042, 0.042, 0.36, 6, GUNMETAL, { axis: 'z', cap: null })
  k.cylinder([0, 0.505, 0.165], 0.054, 0.042, 0.08, 6, p.primary, { axis: 'z', cap: p.trim })
  k.cylinder([0, 0.505, -0.255], 0.042, 0.05, 0.07, 6, p.secondary, {
    axis: 'z',
    cap: null,
    bottomCap: true,
  })
}

export const SEEKERS_AND_SHOCKWAVE: RobotGroupBundle = {
  robots: {
    'mecha-7': SKYWARP_SPEC,
    'mecha-8': THUNDERCRACKER_SPEC,
    'mecha-9': SHOCKWAVE_SPEC,
  },
  vehicles: {
    'laser-cannon': laserCannon,
  },
}
