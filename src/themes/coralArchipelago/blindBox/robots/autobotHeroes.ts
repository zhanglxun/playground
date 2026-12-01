import type { MeshKit } from '../meshKit'
import type { MechaRobot, ToyPalette } from '../toyCatalog'
import {
  CHROME,
  DARK,
  GLASS,
  LIGHT,
  SILVER,
  TAIL_LIGHT,
  chestEmblem,
  sideProfile,
  toyWheels,
} from './kitHelpers'
import type { CustomRobotSpec, RobotGroupBundle } from './types'

// ---------------------------------------------------------------------------
// mecha-17: Rodimus Prime (Autobot Leader — Futuristic Flame Sports-Truck)
// Palette: primary #d0282a, secondary #f27822, accent #f6c828, trim #3a3f4a
// ---------------------------------------------------------------------------

function rodimusHead(k: MeshKit, r: MechaRobot): void {
  const p = r.palette
  // Solid neck resting on y = 0
  k.cylinder([0, 0.035, 0], 0.055, 0.062, 0.07, 8, DARK, { bottomCap: true })
  // Deep charcoal-grey helmet shell & brow overhang
  k.box([0, 0.185, -0.01], [0.25, 0.23, 0.23], p.trim)
  k.box([0, 0.31, -0.015], [0.21, 0.04, 0.2], p.trim)
  k.box([0, 0.27, 0.075], [0.24, 0.06, 0.095], p.trim)
  // Sculpted side ear plates and angled cheek guards
  for (const s of [-1, 1]) {
    k.box([s * 0.135, 0.18, 0], [0.045, 0.18, 0.17], p.trim)
    k.box([s * 0.098, 0.13, 0.095], [0.052, 0.12, 0.07], p.trim, { rotation: [0, -s * 0.22, 0] })
    k.box([s * 0.16, 0.19, 0.01], [0.014, 0.09, 0.07], p.secondary)
    // Crimson forehead brow accent flanking the central crown
    k.box([s * 0.055, 0.275, 0.122], [0.065, 0.024, 0.016], p.primary, { rotation: [0, 0, s * 0.18] })
  }
  // Swept crimson central crown crest
  sideProfile(
    k,
    [
      [0.13, 0.25],
      [0.145, 0.33],
      [0.07, 0.39],
      [-0.09, 0.365],
      [-0.11, 0.29],
    ],
    0.058,
    p.primary,
  )
  // Noble silver face, nose ridge, determined chin guard & cyan eyes
  k.box([0, 0.165, 0.095], [0.16, 0.165, 0.06], SILVER)
  k.box([0, 0.185, 0.13], [0.022, 0.055, 0.02], SILVER)
  k.box([0, 0.128, 0.128], [0.065, 0.011, 0.01], p.trim)
  k.box([0, 0.085, 0.11], [0.09, 0.045, 0.045], p.trim)
  k.box([0, 0.095, 0.132], [0.055, 0.028, 0.014], SILVER)
  for (const s of [-1, 1]) {
    k.box([s * 0.042, 0.21, 0.128], [0.052, 0.028, 0.014], GLASS)
  }
}

function rodimusTorso(k: MeshKit, r: MechaRobot): void {
  const p = r.palette
  // Heroic crimson chest & beveled car-hood front breastplate
  k.box([0, 0.31, 0], [0.43, 0.34, 0.24], p.primary)
  k.box([0, 0.32, 0.11], [0.39, 0.29, 0.05], p.primary)
  k.box([0, 0.3, -0.125], [0.3, 0.28, 0.05], p.trim)
  // Layered flame chevrons: outer flame-orange layer (z = 0.138)
  k.prism(
    [0, 0.29, 0.138],
    [
      [-0.08, -0.09],
      [0.08, -0.09],
      [0, 0.14],
    ],
    0.018,
    p.secondary,
  )
  for (const s of [-1, 1]) {
    k.prism(
      [0, 0.25, 0.138],
      s > 0
        ? [
            [0.01, -0.06],
            [0.185, 0.06],
            [0.06, 0.07],
          ]
        : [
            [-0.01, -0.06],
            [-0.06, 0.07],
            [-0.185, 0.06],
          ],
      0.018,
      p.secondary,
    )
    k.prism(
      [0, 0.34, 0.138],
      s > 0
        ? [
            [0.03, -0.02],
            [0.165, 0.095],
            [0.05, 0.085],
          ]
        : [
            [-0.03, -0.02],
            [-0.05, 0.085],
            [-0.165, 0.095],
          ],
      0.018,
      p.secondary,
    )
  }
  // Inner bright golden-yellow flame chevrons (z = 0.150)
  k.prism(
    [0, 0.28, 0.15],
    [
      [-0.055, -0.07],
      [0.055, -0.07],
      [0, 0.11],
    ],
    0.016,
    p.accent,
  )
  for (const s of [-1, 1]) {
    k.prism(
      [0, 0.26, 0.15],
      s > 0
        ? [
            [0.01, -0.045],
            [0.155, 0.05],
            [0.055, 0.045],
          ]
        : [
            [-0.01, -0.045],
            [-0.055, 0.045],
            [-0.155, 0.05],
          ],
      0.016,
      p.accent,
    )
    k.prism(
      [0, 0.34, 0.15],
      s > 0
        ? [
            [0.025, -0.01],
            [0.135, 0.072],
            [0.05, 0.062],
          ]
        : [
            [-0.025, -0.01],
            [-0.05, 0.062],
            [-0.135, 0.072],
          ],
      0.016,
      p.accent,
    )
  }
  // Bright orange collar framing the neck
  k.box([0, 0.495, -0.055], [0.24, 0.065, 0.1], p.secondary)
  k.box([0, 0.475, 0.1], [0.18, 0.045, 0.055], p.secondary)
  for (const s of [-1, 1]) {
    k.box([s * 0.11, 0.495, 0.02], [0.055, 0.065, 0.14], p.secondary)
  }
  // Charcoal/red waist with silver ab detail & golden belt buckle (min.y = 0)
  k.box([0, 0.075, 0], [0.31, 0.15, 0.21], p.trim)
  for (const s of [-1, 1]) {
    k.box([s * 0.155, 0.085, 0.01], [0.045, 0.12, 0.22], p.primary)
  }
  k.box([0, 0.145, 0.112], [0.18, 0.04, 0.025], SILVER)
  k.box([0, 0.07, 0.108], [0.28, 0.055, 0.025], p.primary)
  k.box([0, 0.075, 0.126], [0.095, 0.07, 0.024], p.accent)
  k.box([0, 0.075, 0.14], [0.045, 0.032, 0.008], p.trim)
  // Autobot emblem centered visibly over the chest flames
  k.box([0, 0.24, 0.152], [0.072, 0.072, 0.022], p.accent)
  chestEmblem(k, r.faction, [0, 0.24, 0.168])
}

function rodimusArms(k: MeshKit, r: MechaRobot): void {
  const p = r.palette
  // Solid crimson yoke bar connecting both shoulders to the dorsal spoiler
  k.box([0, 0.49, -0.125], [0.64, 0.09, 0.06], p.primary)
  k.box([0, 0.56, -0.145], [0.22, 0.14, 0.055], p.secondary)
  // Iconic giant bright golden-yellow swept twin wing spoiler behind shoulders
  k.box([0, 0.56, -0.15], [0.36, 0.12, 0.035], p.accent)
  k.prism(
    [0, 0, -0.15],
    [
      [0.06, 0.49],
      [0.25, 0.5],
      [0.51, 0.83],
      [0.42, 0.88],
      [0.06, 0.63],
    ],
    0.036,
    p.accent,
  )
  k.prism(
    [0, 0, -0.15],
    [
      [-0.06, 0.49],
      [-0.06, 0.63],
      [-0.42, 0.88],
      [-0.51, 0.83],
      [-0.25, 0.5],
    ],
    0.036,
    p.accent,
  )
  // Flame-orange inner accent strips on the spoiler fins
  k.prism(
    [0, 0, -0.15],
    [
      [0.14, 0.53],
      [0.23, 0.54],
      [0.42, 0.77],
      [0.37, 0.8],
    ],
    0.04,
    p.secondary,
  )
  k.prism(
    [0, 0, -0.15],
    [
      [-0.14, 0.53],
      [-0.37, 0.8],
      [-0.42, 0.77],
      [-0.23, 0.54],
    ],
    0.04,
    p.secondary,
  )

  for (const s of [-1, 1]) {
    // Crimson & orange shoulders
    k.box([s * 0.3, 0.49, 0], [0.185, 0.17, 0.23], p.primary)
    k.box([s * 0.315, 0.565, 0], [0.17, 0.045, 0.21], p.secondary)
    k.box([s * 0.3, 0.49, 0.118], [0.14, 0.11, 0.018], p.secondary)
    // Bicep & elbow joint
    k.box([s * 0.3, 0.37, 0], [0.115, 0.11, 0.13], p.trim)
    k.cylinder([s * 0.3, 0.33, 0], 0.048, 0.048, 0.125, 8, SILVER, { axis: 'x', cap: DARK, bottomCap: true })
    // Crimson forearm, orange cuff & dark fist resting on y = 0
    k.box([s * 0.3, 0.205, 0.01], [0.145, 0.23, 0.165], p.primary)
    k.box([s * 0.3, 0.11, 0.01], [0.152, 0.042, 0.172], p.secondary)
    k.box([s * 0.3, 0.045, 0.02], [0.11, 0.09, 0.12], p.trim)
    // Iconic triple chrome exhaust pipes stacked neatly on the outer side of BOTH forearms
    k.box([s * 0.38, 0.21, 0.005], [0.032, 0.19, 0.135], p.trim)
    for (let i = 0; i < 3; i++) {
      k.cylinder([s * 0.398, 0.22 + i * 0.015, 0.044 - i * 0.044], 0.017, 0.017, 0.2 + i * 0.03, 6, CHROME, {
        cap: DARK,
        bottomCap: true,
      })
    }
  }
}

function rodimusLegs(k: MeshKit, r: MechaRobot): void {
  const p = r.palette
  // Pelvis & groin armor
  k.box([0, 0.565, 0], [0.32, 0.13, 0.21], p.primary)
  k.box([0, 0.55, 0.01], [0.11, 0.15, 0.22], p.trim)
  for (const s of [-1, 1]) {
    // Sturdy crimson & charcoal thighs
    k.box([s * 0.105, 0.445, 0], [0.125, 0.17, 0.155], p.primary)
    k.box([s * 0.105, 0.445, 0.08], [0.09, 0.13, 0.016], p.trim)
    // Golden-yellow knee armor with charcoal vent slats
    k.box([s * 0.105, 0.35, 0.06], [0.13, 0.095, 0.11], p.accent)
    k.box([s * 0.105, 0.362, 0.118], [0.09, 0.016, 0.012], p.trim)
    k.box([s * 0.105, 0.335, 0.118], [0.09, 0.016, 0.012], p.trim)
    // Heroic dark-charcoal lower boots with crimson shin trim
    k.box([s * 0.105, 0.205, 0], [0.165, 0.27, 0.2], p.trim)
    k.box([s * 0.105, 0.195, 0.106], [0.085, 0.21, 0.02], p.primary)
    k.box([s * 0.195, 0.2, -0.01], [0.032, 0.22, 0.17], p.primary)
    // Sleek boots resting cleanly on y = 0
    k.box([s * 0.105, 0.04, 0.045], [0.175, 0.08, 0.27], p.trim)
    k.prism(
      [s * 0.105, 0.04, 0.09],
      [
        [0.02, -0.04],
        [0.13, -0.04],
        [0.09, 0.045],
        [0.02, 0.055],
      ],
      0.145,
      p.primary,
      [0, -Math.PI / 2, 0],
    )
  }
}

function buildFutureTruck(k: MeshKit, p: ToyPalette): void {
  // Sleek pointed crimson sports-car wedge nose (z = +0.10..+0.56)
  sideProfile(
    k,
    [
      [0.1, 0.11],
      [0.56, 0.12],
      [0.54, 0.21],
      [0.24, 0.28],
      [0.1, 0.28],
    ],
    0.48,
    p.primary,
  )
  // Raised futuristic armored rear trailer/camper hull (z = -0.52..+0.18)
  sideProfile(
    k,
    [
      [-0.52, 0.11],
      [0.18, 0.11],
      [0.16, 0.3],
      [0.04, 0.43],
      [-0.46, 0.43],
      [-0.52, 0.37],
    ],
    0.52,
    p.primary,
  )
  // Wrap-around dark-cyan futuristic windshield & pillars
  sideProfile(
    k,
    [
      [0.04, 0.27],
      [0.26, 0.27],
      [0.06, 0.415],
      [0.02, 0.415],
    ],
    0.44,
    GLASS,
  )
  for (const s of [-1, 1]) {
    k.box([s * 0.23, 0.345, 0.155], [0.03, 0.025, 0.24], p.trim, { rotation: [0.62, 0, 0] })
    k.box([s * 0.262, 0.34, -0.02], [0.012, 0.095, 0.22], p.trim)
    // Silver & orange futuristic trailer side stripes
    k.box([s * 0.264, 0.27, -0.18], [0.014, 0.065, 0.62], SILVER)
    k.box([s * 0.264, 0.325, -0.2], [0.014, 0.035, 0.56], p.secondary)
  }
  // Roof silver hatch panel & charcoal rear deck
  k.box([0, 0.44, -0.22], [0.38, 0.025, 0.42], SILVER)
  k.box([0, 0.25, -0.524], [0.44, 0.2, 0.016], p.trim)
  // Headlights, front grille lip & rear tail lights
  k.box([0, 0.135, 0.558], [0.42, 0.035, 0.02], p.trim)
  for (const s of [-1, 1]) {
    k.box([s * 0.16, 0.185, 0.552], [0.1, 0.036, 0.016], LIGHT)
    k.box([s * 0.16, 0.23, -0.532], [0.11, 0.042, 0.014], TAIL_LIGHT)
  }
  // Bright golden-yellow & orange flame decals sweeping back across the sloped wedge hood
  k.group([0, 0.252, 0.39], [0.23, 0, 0], () => {
    // Orange flame outer layer (base near nose +z, licking backward toward windshield -z)
    k.prism(
      [0, 0.004, 0],
      [
        [0, -0.135],
        [0.085, 0.115],
        [-0.085, 0.115],
      ],
      0.01,
      p.secondary,
      [Math.PI / 2, 0, 0],
    )
    for (const s of [-1, 1]) {
      k.prism(
        [0, 0.004, 0],
        s > 0
          ? [
              [0.03, 0.11],
              [0.19, -0.11],
              [0.14, 0.09],
            ]
          : [
              [-0.03, 0.11],
              [-0.14, 0.09],
              [-0.19, -0.11],
            ],
        0.01,
        p.secondary,
        [Math.PI / 2, 0, 0],
      )
    }
    // Bright golden-yellow inner flames
    k.prism(
      [0, 0.01, 0],
      [
        [0, -0.105],
        [0.055, 0.095],
        [-0.055, 0.095],
      ],
      0.008,
      p.accent,
      [Math.PI / 2, 0, 0],
    )
    for (const s of [-1, 1]) {
      k.prism(
        [0, 0.01, 0],
        s > 0
          ? [
              [0.025, 0.09],
              [0.155, -0.09],
              [0.11, 0.075],
            ]
          : [
              [-0.025, 0.09],
              [-0.11, 0.075],
              [-0.155, -0.09],
            ],
        0.008,
        p.accent,
        [Math.PI / 2, 0, 0],
      )
    }
  })
  // Giant iconic golden-yellow swept rear spoiler wing rising proudly above the roofline
  for (const s of [-1, 1]) {
    k.box([s * 0.21, 0.455, -0.44], [0.04, 0.11, 0.09], p.accent)
    k.box([s * 0.285, 0.49, -0.44], [0.028, 0.095, 0.15], p.accent, { rotation: [0.15, 0, -s * 0.22] })
  }
  k.box([0, 0.515, -0.45], [0.58, 0.032, 0.13], p.accent, { rotation: [0.18, 0, 0] })
  // Triple gleaming chrome exhaust pipes running along both lower sides
  for (const s of [-1, 1]) {
    k.box([s * 0.265, 0.185, -0.08], [0.03, 0.09, 0.52], p.trim)
    for (let i = 0; i < 3; i++) {
      k.cylinder([s * 0.282, 0.155 + i * 0.03, -0.1 - i * 0.03], 0.013, 0.013, 0.52 - i * 0.05, 6, CHROME, {
        axis: 'z',
        cap: CHROME,
        bottomCap: true,
      })
    }
  }
  // Six chunky futuristic wheels resting cleanly on y = 0
  toyWheels(k, [-0.245, 0.245], [0.34, -0.15, -0.39], 0.11, 0.09, p.accent)
}

const RODIMUS_SPEC: CustomRobotSpec = {
  head: rodimusHead,
  torso: rodimusTorso,
  arms: rodimusArms,
  legs: rodimusLegs,
  badges: {
    head: [0, 0.305, 0.146],
    arms: [0.3, 0.49, 0.133],
    legs: [0, 0.565, 0.126],
  },
}

// ---------------------------------------------------------------------------
// mecha-18: Optimus Primal (Maximal Leader — Mechanical Silverback Gorilla)
// Palette: primary #262a33, secondary #c8cfd8, accent #2852a8, trim #4de09a
// ---------------------------------------------------------------------------

function primalHead(k: MeshKit, r: MechaRobot): void {
  const p = r.palette
  // Solid neck resting on y = 0
  k.cylinder([0, 0.035, 0], 0.058, 0.065, 0.07, 8, DARK, { bottomCap: true })
  // Obsidian-black & royal-blue Optimus-inspired helmet
  k.box([0, 0.185, -0.005], [0.25, 0.23, 0.23], p.primary)
  k.box([0, 0.28, -0.005], [0.26, 0.09, 0.24], p.accent)
  k.box([0, 0.265, 0.095], [0.24, 0.055, 0.075], p.accent)
  // Twin tall royal-blue side ear antennae & silver ear vents
  for (const s of [-1, 1]) {
    k.box([s * 0.13, 0.165, 0.04], [0.04, 0.15, 0.14], p.primary)
    k.box([s * 0.148, 0.2, -0.01], [0.05, 0.13, 0.12], p.accent)
    k.box([s * 0.155, 0.34, -0.015], [0.032, 0.18, 0.05], p.accent)
    k.box([s * 0.175, 0.2, -0.01], [0.012, 0.065, 0.065], p.secondary)
  }
  // Central metallic silver brow crest
  k.box([0, 0.325, 0.015], [0.065, 0.065, 0.22], p.secondary)
  k.box([0, 0.295, 0.13], [0.07, 0.065, 0.025], p.secondary)
  // Iconic silver battle faceplate / mouthguard & glowing emerald-cyan eyes
  k.box([0, 0.125, 0.118], [0.155, 0.11, 0.055], p.secondary)
  k.box([0, 0.125, 0.145], [0.065, 0.105, 0.025], CHROME)
  k.box([0, 0.205, 0.112], [0.18, 0.06, 0.03], DARK)
  for (const s of [-1, 1]) {
    k.box([s * 0.058, 0.115, 0.146], [0.025, 0.055, 0.01], DARK)
    k.box([s * 0.046, 0.208, 0.132], [0.055, 0.028, 0.014], p.trim)
  }
}

function primalTorso(k: MeshKit, r: MechaRobot): void {
  const p = r.palette
  // Broad powerful obsidian-black gorilla-armored torso
  k.box([0, 0.315, 0], [0.46, 0.35, 0.26], p.primary)
  k.box([0, 0.46, -0.01], [0.4, 0.09, 0.23], p.primary)
  // Sculpted silver metallic chest & rib armor plates
  for (const s of [-1, 1]) {
    k.box([s * 0.115, 0.355, 0.135], [0.185, 0.165, 0.045], p.secondary)
    k.box([s * 0.18, 0.355, 0.16], [0.022, 0.065, 0.01], p.trim)
    k.box([s * 0.105, 0.215, 0.135], [0.14, 0.042, 0.032], p.secondary)
    k.box([s * 0.09, 0.165, 0.13], [0.115, 0.038, 0.028], p.secondary)
    // Rear lower blue thrusters on gorilla backpack
    k.box([s * 0.1, 0.19, -0.155], [0.08, 0.09, 0.06], p.accent)
  }
  // Central sternum energy core & emblem backing plate
  k.box([0, 0.34, 0.142], [0.065, 0.19, 0.035], p.primary)
  k.box([0, 0.375, 0.162], [0.045, 0.065, 0.018], p.trim)
  k.box([0, 0.22, 0.148], [0.085, 0.085, 0.028], p.primary)
  chestEmblem(k, r.faction, [0, 0.22, 0.168])
  // Royal-blue lower waist with silver mechanical belt & emerald core buckle (min.y = 0)
  k.box([0, 0.075, 0], [0.34, 0.15, 0.22], p.accent)
  k.box([0, 0.075, 0.115], [0.32, 0.055, 0.025], p.secondary)
  k.box([0, 0.075, 0.132], [0.085, 0.068, 0.018], p.primary)
  k.box([0, 0.075, 0.143], [0.045, 0.032, 0.01], p.trim)
  // Heavy dark gorilla backpack with metallic silverback dorsal plate
  k.box([0, 0.34, -0.165], [0.36, 0.3, 0.1], p.primary)
  k.box([0, 0.36, -0.218], [0.28, 0.22, 0.02], p.secondary)
}

function primalArms(k: MeshKit, r: MechaRobot): void {
  const p = r.palette
  for (const s of [-1, 1]) {
    // Massive heroic gorilla-proportioned shoulders
    k.box([s * 0.315, 0.49, 0], [0.21, 0.19, 0.25], p.primary)
    k.box([s * 0.32, 0.575, 0], [0.18, 0.045, 0.21], p.secondary)
    k.box([s * 0.422, 0.49, 0], [0.022, 0.12, 0.15], p.accent)
    // Pop-up silver & dark shoulder cannons perched solidly above each shoulder
    k.box([s * 0.265, 0.595, -0.02], [0.085, 0.08, 0.12], p.primary)
    k.box([s * 0.24, 0.625, -0.02], [0.082, 0.075, 0.17], p.secondary)
    k.cylinder([s * 0.24, 0.625, 0.135], 0.026, 0.032, 0.16, 8, DARK, {
      axis: 'z',
      cap: p.trim,
      bottomCap: true,
    })
    k.cylinder([s * 0.24, 0.625, 0.1], 0.036, 0.036, 0.035, 8, p.secondary, {
      axis: 'z',
      cap: p.secondary,
      bottomCap: true,
    })
    // Muscular silver bicep & dark elbow joint
    k.box([s * 0.315, 0.36, 0], [0.13, 0.11, 0.145], p.secondary)
    k.cylinder([s * 0.315, 0.32, 0], 0.052, 0.052, 0.135, 8, DARK, {
      axis: 'x',
      cap: p.secondary,
      bottomCap: true,
    })
    // Black & silver forearm bracers with royal-blue wrist bands & fists (min.y = 0)
    k.box([s * 0.315, 0.2, 0.015], [0.165, 0.23, 0.185], p.primary)
    k.box([s * 0.315, 0.21, 0.11], [0.13, 0.17, 0.022], p.secondary)
    k.box([s * 0.398, 0.205, 0.015], [0.022, 0.18, 0.14], p.secondary)
    k.box([s * 0.315, 0.105, 0.015], [0.174, 0.048, 0.194], p.accent)
    k.box([s * 0.315, 0.045, 0.025], [0.125, 0.09, 0.13], p.primary)
    k.box([s * 0.315, 0.045, 0.094], [0.1, 0.05, 0.016], p.secondary)
    // Iconic twin curved silver Cyber-Blades mounted cleanly on outer forearms (y >= 0.09)
    k.box([s * 0.412, 0.17, 0.03], [0.032, 0.075, 0.095], p.accent)
    k.box([s * 0.425, 0.17, 0.055], [0.024, 0.025, 0.04], p.trim)
    k.prism(
      [s * 0.422, 0, 0],
      [
        [0.02, 0.14],
        [0.22, 0.09],
        [0.22, 0.155],
        [0.02, 0.205],
      ],
      0.018,
      CHROME,
      [0, -Math.PI / 2, 0],
    )
    k.prism(
      [s * 0.422, 0, 0],
      [
        [0.21, 0.09],
        [0.36, 0.135],
        [0.21, 0.155],
      ],
      0.016,
      CHROME,
      [0, -Math.PI / 2, 0],
    )
  }
}

function primalLegs(k: MeshKit, r: MechaRobot): void {
  const p = r.palette
  // Royal-blue & black armored pelvis
  k.box([0, 0.565, 0], [0.34, 0.13, 0.22], p.accent)
  k.box([0, 0.545, 0.015], [0.11, 0.15, 0.23], p.primary)
  for (const s of [-1, 1]) {
    k.box([s * 0.145, 0.54, 0.095], [0.09, 0.09, 0.04], p.secondary)
    // Sturdy silver-grey thighs
    k.box([s * 0.11, 0.445, 0], [0.14, 0.175, 0.17], p.secondary)
    k.box([s * 0.182, 0.445, 0], [0.014, 0.13, 0.09], p.primary)
    // Royal-blue knee guards with glowing emerald vents
    k.box([s * 0.11, 0.35, 0.065], [0.145, 0.105, 0.115], p.accent)
    k.box([s * 0.11, 0.355, 0.125], [0.04, 0.025, 0.01], p.trim)
    // Powerful black armored shins & silver shin plates
    k.box([s * 0.11, 0.205, -0.005], [0.175, 0.27, 0.21], p.primary)
    k.box([s * 0.11, 0.205, 0.105], [0.12, 0.2, 0.024], p.secondary)
    k.box([s * 0.2, 0.21, -0.01], [0.022, 0.18, 0.13], p.secondary)
    // Wide sturdy black & silver armored feet resting cleanly on y = 0
    k.box([s * 0.11, 0.042, 0.045], [0.195, 0.084, 0.28], p.primary)
    k.box([s * 0.11, 0.046, 0.145], [0.17, 0.065, 0.09], p.secondary)
    k.box([s * 0.11, 0.032, 0.192], [0.024, 0.055, 0.01], DARK)
  }
}

function buildGorilla(k: MeshKit, p: ToyPalette): void {
  // Broad hunched obsidian-black metallic torso angled upward toward massive shoulders
  k.box([0, 0.38, -0.02], [0.4, 0.28, 0.5], p.primary, { rotation: [-0.36, 0, 0] })
  k.box([0, 0.45, 0.14], [0.46, 0.28, 0.3], p.primary)
  // Front silver chest plates & emerald beast-core slit
  for (const s of [-1, 1]) {
    k.box([s * 0.1, 0.43, 0.292], [0.16, 0.16, 0.032], p.secondary)
  }
  k.box([0, 0.43, 0.3], [0.036, 0.075, 0.018], p.trim)
  // Distinctive metallic SILVERBACK armor plates across the hunched upper back
  k.box([0, 0.59, 0.08], [0.38, 0.08, 0.26], p.secondary, { rotation: [-0.24, 0, 0] })
  k.box([0, 0.51, -0.11], [0.34, 0.07, 0.24], p.secondary, { rotation: [-0.42, 0, 0] })
  k.box([0, 0.4, -0.25], [0.24, 0.06, 0.14], p.secondary, { rotation: [-0.55, 0, 0] })
  // Royal-blue mechanical shoulder rivets
  for (const s of [-1, 1]) {
    k.box([s * 0.21, 0.55, 0.12], [0.065, 0.065, 0.12], p.accent)
    k.cylinder([s * 0.245, 0.55, 0.14], 0.028, 0.028, 0.025, 8, p.accent, {
      axis: 'x',
      cap: p.secondary,
      bottomCap: true,
    })
  }
  // Stern armored mechanical gorilla head jutting forward (z ~ +0.34, y ~ 0.56)
  k.box([0, 0.53, 0.24], [0.22, 0.17, 0.16], p.primary)
  k.box([0, 0.575, 0.34], [0.21, 0.18, 0.18], p.primary)
  k.box([0, 0.675, 0.32], [0.15, 0.06, 0.15], p.primary)
  k.box([0, 0.7, 0.325], [0.06, 0.035, 0.13], p.secondary)
  k.box([0, 0.615, 0.425], [0.215, 0.05, 0.065], p.primary)
  // Metallic silver snout & mechanical lower jaw
  k.box([0, 0.53, 0.445], [0.145, 0.07, 0.09], p.secondary)
  k.box([0, 0.482, 0.435], [0.13, 0.048, 0.085], p.secondary)
  k.box([0, 0.505, 0.484], [0.11, 0.014, 0.012], DARK)
  for (const s of [-1, 1]) {
    // Glowing emerald-cyan optics, nostrils & small robotic ears
    k.box([s * 0.048, 0.585, 0.432], [0.048, 0.026, 0.016], p.trim)
    k.box([s * 0.03, 0.545, 0.492], [0.022, 0.018, 0.01], DARK)
    k.box([s * 0.115, 0.585, 0.33], [0.032, 0.055, 0.05], p.secondary)
  }
  // Massive muscular long knuckle-walking forelimbs resting squarely on y = 0
  for (const s of [-1, 1]) {
    k.box([s * 0.245, 0.49, 0.16], [0.15, 0.19, 0.2], p.primary)
    k.box([s * 0.25, 0.33, 0.195], [0.13, 0.21, 0.145], p.primary, { rotation: [-0.15, 0, 0] })
    k.box([s * 0.312, 0.33, 0.195], [0.022, 0.14, 0.1], p.secondary)
    k.box([s * 0.25, 0.16, 0.225], [0.135, 0.21, 0.15], p.primary)
    k.box([s * 0.25, 0.105, 0.225], [0.145, 0.04, 0.16], p.accent)
    // Heavy silver-knuckled mechanical fists planted flat on y = 0
    k.box([s * 0.25, 0.045, 0.23], [0.14, 0.09, 0.165], p.primary)
    k.box([s * 0.25, 0.045, 0.312], [0.125, 0.072, 0.025], p.secondary)
    k.box([s * 0.25, 0.018, 0.245], [0.135, 0.036, 0.15], p.secondary)
  }
  // Shorter bent sturdy mechanical hind legs resting squarely on y = 0
  for (const s of [-1, 1]) {
    k.box([s * 0.19, 0.26, -0.22], [0.14, 0.19, 0.19], p.primary, { rotation: [0.22, 0, 0] })
    k.box([s * 0.255, 0.26, -0.21], [0.024, 0.12, 0.11], p.secondary)
    k.box([s * 0.19, 0.2, -0.13], [0.11, 0.075, 0.06], p.accent)
    k.box([s * 0.19, 0.125, -0.245], [0.125, 0.16, 0.135], p.primary, { rotation: [-0.2, 0, 0] })
    k.box([s * 0.19, 0.035, -0.22], [0.145, 0.07, 0.23], p.primary)
    k.box([s * 0.19, 0.032, -0.11], [0.13, 0.05, 0.06], p.secondary)
  }
}

const PRIMAL_SPEC: CustomRobotSpec = {
  head: primalHead,
  torso: primalTorso,
  arms: primalArms,
  legs: primalLegs,
  badges: {
    head: [0, 0.295, 0.148],
    arms: [0.315, 0.49, 0.131],
    legs: [0, 0.555, 0.136],
  },
}

// ---------------------------------------------------------------------------
// mecha-19: Jetfire (Giant Autobot Air Guardian — Cybertronian Space Jet)
// Palette: primary #f2f4f7, secondary #d42c2c, accent #2b313d, trim #5ac8fa
// ---------------------------------------------------------------------------

function jetfireHead(k: MeshKit, r: MechaRobot): void {
  const p = r.palette
  // Solid dark neck resting on y = 0
  k.cylinder([0, 0.035, 0], 0.054, 0.06, 0.07, 8, p.accent, { bottomCap: true })
  // Tall crisp pure-white helmet shell & visor brow
  k.box([0, 0.195, -0.005], [0.255, 0.25, 0.235], p.primary)
  k.box([0, 0.335, -0.01], [0.2, 0.05, 0.2], p.primary)
  k.box([0, 0.275, 0.09], [0.24, 0.055, 0.085], p.primary)
  // Bold crimson-red central crest sweeping up and back
  sideProfile(
    k,
    [
      [0.135, 0.27],
      [0.145, 0.345],
      [0.04, 0.425],
      [-0.11, 0.39],
      [-0.12, 0.305],
    ],
    0.062,
    p.secondary,
  )
  // Cheek guards, dark ear pods & twin swept-back crimson antennae fins
  for (const s of [-1, 1]) {
    k.box([s * 0.135, 0.165, 0.035], [0.045, 0.16, 0.155], p.primary)
    k.box([s * 0.148, 0.21, -0.015], [0.045, 0.11, 0.11], p.accent)
    k.box([s * 0.162, 0.335, -0.035], [0.026, 0.18, 0.055], p.secondary, { rotation: [-0.22, 0, 0] })
  }
  // Dark mask frame, wide glowing cyan visor & silver/white battle faceplate
  k.box([0, 0.18, 0.115], [0.195, 0.165, 0.032], p.accent)
  k.box([0, 0.215, 0.132], [0.175, 0.052, 0.018], p.trim)
  k.box([0, 0.13, 0.13], [0.14, 0.085, 0.028], SILVER)
  k.box([0, 0.125, 0.145], [0.048, 0.075, 0.015], p.primary)
}

function jetfireTorso(k: MeshKit, r: MechaRobot): void {
  const p = r.palette
  // Broad heroic pure-white chest & neck deck
  k.box([0, 0.32, 0], [0.46, 0.35, 0.24], p.primary)
  k.box([0, 0.495, -0.015], [0.24, 0.045, 0.18], p.primary)
  // Crimson-red armored pectoral breastplate & dark shoulder intakes
  for (const s of [-1, 1]) {
    k.box([s * 0.135, 0.385, 0.122], [0.165, 0.165, 0.04], p.secondary)
    k.box([s * 0.175, 0.41, 0.144], [0.055, 0.06, 0.012], p.accent)
    // Lower dorsal booster nozzles
    k.cylinder([s * 0.095, 0.14, -0.16], 0.04, 0.05, 0.065, 8, p.accent, { cap: DARK, bottomCap: true })
  }
  k.box([0, 0.235, 0.125], [0.34, 0.115, 0.036], p.secondary)
  // Central cyan-glass spacecraft cockpit canopy framed in dark charcoal
  k.box([0, 0.37, 0.138], [0.125, 0.18, 0.035], p.accent)
  k.prism(
    [0, 0.37, 0.156],
    [
      [-0.045, -0.07],
      [0.045, -0.07],
      [0.052, 0.035],
      [0, 0.08],
      [-0.052, 0.035],
    ],
    0.022,
    p.trim,
  )
  k.box([0, 0.39, 0.168], [0.105, 0.014, 0.01], p.accent)
  // Visible Autobot chest emblem on white mounting plate
  k.box([0, 0.21, 0.15], [0.085, 0.075, 0.022], p.primary)
  chestEmblem(k, r.faction, [0, 0.21, 0.168])
  // White waist with crimson belt blocks (min.y = 0)
  k.box([0, 0.075, 0], [0.33, 0.15, 0.21], p.primary)
  k.box([0, 0.13, 0.108], [0.15, 0.045, 0.018], p.accent)
  k.box([0, 0.065, 0.112], [0.09, 0.065, 0.025], p.secondary)
  for (const s of [-1, 1]) {
    k.box([s * 0.115, 0.065, 0.108], [0.085, 0.055, 0.022], p.secondary)
  }
  // Heavy dorsal thruster backpack base
  k.box([0, 0.31, -0.155], [0.34, 0.3, 0.09], p.accent)
  k.box([0, 0.34, -0.202], [0.22, 0.22, 0.025], p.secondary)
}

function jetfireArms(k: MeshKit, r: MechaRobot): void {
  const p = r.palette
  // Solid Fast-Pack crossbar linking both shoulders to booster pods & delta wings
  k.box([0, 0.49, -0.135], [0.68, 0.11, 0.08], p.accent)
  // Twin tall crimson-and-white Fast-Pack booster pods behind shoulders
  for (const s of [-1, 1]) {
    k.box([s * 0.165, 0.59, -0.185], [0.13, 0.26, 0.13], p.primary)
    k.box([s * 0.165, 0.76, -0.185], [0.14, 0.16, 0.14], p.secondary)
    k.box([s * 0.165, 0.855, -0.175], [0.115, 0.045, 0.12], p.accent)
    k.cylinder([s * 0.165, 0.425, -0.185], 0.042, 0.054, 0.07, 8, p.accent, { cap: DARK, bottomCap: true })
  }
  // Wide swept-back crisp-white delta wings with bold crimson stripes
  k.prism(
    [0, 0, -0.16],
    [
      [0.18, 0.4],
      [0.72, 0.26],
      [0.74, 0.38],
      [0.22, 0.7],
    ],
    0.032,
    p.primary,
  )
  k.prism(
    [0, 0, -0.16],
    [
      [-0.18, 0.4],
      [-0.22, 0.7],
      [-0.74, 0.38],
      [-0.72, 0.26],
    ],
    0.032,
    p.primary,
  )
  k.prism(
    [0, 0, -0.16],
    [
      [0.22, 0.46],
      [0.7, 0.31],
      [0.71, 0.36],
      [0.24, 0.56],
    ],
    0.038,
    p.secondary,
  )
  k.prism(
    [0, 0, -0.16],
    [
      [-0.22, 0.46],
      [-0.24, 0.56],
      [-0.71, 0.36],
      [-0.7, 0.31],
    ],
    0.038,
    p.secondary,
  )
  // Heroic crisp-white shoulders, crimson armor bands, dark joints & forearms
  for (const s of [-1, 1]) {
    k.box([s * 0.315, 0.49, 0], [0.195, 0.18, 0.235], p.primary)
    k.box([s * 0.315, 0.578, 0], [0.18, 0.036, 0.22], p.secondary)
    k.box([s * 0.414, 0.49, 0], [0.018, 0.075, 0.2], p.secondary)
    k.box([s * 0.315, 0.365, 0], [0.11, 0.11, 0.125], p.accent)
    k.cylinder([s * 0.315, 0.32, 0], 0.048, 0.048, 0.12, 8, SILVER, {
      axis: 'x',
      cap: p.accent,
      bottomCap: true,
    })
    k.box([s * 0.315, 0.205, 0.01], [0.145, 0.225, 0.165], p.primary)
    k.box([s * 0.315, 0.215, 0.095], [0.11, 0.16, 0.02], p.secondary)
    k.box([s * 0.39, 0.205, 0.01], [0.022, 0.15, 0.11], p.secondary)
    k.box([s * 0.315, 0.105, 0.01], [0.152, 0.035, 0.172], p.accent)
    // Dark fist resting cleanly on y = 0
    k.box([s * 0.315, 0.045, 0.02], [0.115, 0.09, 0.125], p.accent)
  }
  // Twin-barrel black & silver photon rifle mounted solidly on right forearm (-x)
  k.box([-0.405, 0.2, 0.06], [0.055, 0.085, 0.22], p.accent)
  k.box([-0.435, 0.2, 0.05], [0.025, 0.065, 0.14], SILVER)
  k.cylinder([-0.425, 0.222, 0.235], 0.016, 0.018, 0.18, 6, p.accent, {
    axis: 'z',
    cap: SILVER,
    bottomCap: true,
  })
  k.cylinder([-0.425, 0.178, 0.225], 0.016, 0.018, 0.16, 6, SILVER, {
    axis: 'z',
    cap: p.trim,
    bottomCap: true,
  })
}

function jetfireLegs(k: MeshKit, r: MechaRobot): void {
  const p = r.palette
  // Pure-white pelvis with dark center block & crimson trim
  k.box([0, 0.565, 0], [0.33, 0.13, 0.21], p.primary)
  k.box([0, 0.55, 0.012], [0.11, 0.15, 0.22], p.accent)
  k.box([0, 0.58, 0.12], [0.07, 0.045, 0.018], p.secondary)
  for (const s of [-1, 1]) {
    // Dark upper thigh with white outer trim
    k.box([s * 0.108, 0.445, 0], [0.128, 0.175, 0.16], p.accent)
    k.box([s * 0.174, 0.445, 0], [0.018, 0.135, 0.11], p.primary)
    // Crimson-red knee armor
    k.box([s * 0.108, 0.35, 0.06], [0.14, 0.1, 0.11], p.secondary)
    k.box([s * 0.108, 0.358, 0.118], [0.075, 0.045, 0.014], p.primary)
    // Tall heroic pure-white lower leg with crimson shin vents & stabilizer fin
    k.box([s * 0.108, 0.205, 0], [0.17, 0.27, 0.21], p.primary)
    k.box([s * 0.108, 0.2, 0.108], [0.09, 0.19, 0.02], p.secondary)
    k.box([s * 0.108, 0.24, 0.12], [0.065, 0.018, 0.008], p.accent)
    k.box([s * 0.108, 0.185, 0.12], [0.065, 0.018, 0.008], p.accent)
    k.box([s * 0.2, 0.2, -0.02], [0.026, 0.2, 0.14], p.secondary)
    // Heavy dark charcoal ankle-thruster boots resting cleanly on y = 0
    k.box([s * 0.108, 0.042, 0.04], [0.19, 0.084, 0.29], p.accent)
    k.box([s * 0.108, 0.095, 0.045], [0.175, 0.045, 0.16], p.primary)
    k.cylinder([s * 0.108, 0.052, -0.115], 0.036, 0.044, 0.06, 6, SILVER, {
      axis: 'z',
      cap: p.accent,
      bottomCap: true,
    })
  }
}

function buildSpaceJet(k: MeshKit, p: ToyPalette): void {
  // Long sleek crisp-white central fuselage (z = -0.52..+0.68)
  sideProfile(
    k,
    [
      [-0.52, 0.12],
      [0.34, 0.12],
      [0.34, 0.24],
      [0.1, 0.3],
      [-0.46, 0.3],
      [-0.52, 0.24],
    ],
    0.24,
    p.primary,
  )
  // Tapered white forward nose & pointed crimson nosecone tip
  k.cylinder([0, 0.18, 0.44], 0.055, 0.095, 0.26, 6, p.primary, {
    axis: 'z',
    cap: p.primary,
    bottomCap: true,
  })
  k.cylinder([0, 0.18, 0.62], 0, 0.055, 0.13, 6, p.secondary, {
    axis: 'z',
    cap: null,
    bottomCap: true,
  })
  // Sleek bright-cyan cockpit canopy framed in charcoal
  k.box([0, 0.265, 0.23], [0.155, 0.06, 0.3], p.accent)
  sideProfile(
    k,
    [
      [0.06, 0.27],
      [0.39, 0.24],
      [0.24, 0.345],
      [0.1, 0.345],
    ],
    0.125,
    p.trim,
  )
  k.box([0, 0.315, 0.23], [0.132, 0.018, 0.03], p.accent)
  // Side intake nacelles & rear main thruster nozzles
  for (const s of [-1, 1]) {
    k.box([s * 0.165, 0.185, -0.18], [0.12, 0.12, 0.58], p.primary)
    k.box([s * 0.165, 0.248, -0.16], [0.11, 0.022, 0.5], p.secondary)
    k.box([s * 0.165, 0.185, 0.115], [0.095, 0.09, 0.02], p.accent)
    k.cylinder([s * 0.155, 0.185, -0.505], 0.045, 0.052, 0.09, 8, p.accent, {
      axis: 'z',
      cap: DARK,
      bottomCap: true,
    })
  }
  // Massive swept-back white delta wings (wingspan +/-0.58) with bold crimson stripes
  k.prism(
    [0, 0.19, 0],
    [
      [0.14, -0.44],
      [0.58, -0.46],
      [0.58, -0.24],
      [0.14, 0.2],
    ],
    0.032,
    p.primary,
    [Math.PI / 2, 0, 0],
  )
  k.prism(
    [0, 0.19, 0],
    [
      [-0.14, -0.44],
      [-0.14, 0.2],
      [-0.58, -0.24],
      [-0.58, -0.46],
    ],
    0.032,
    p.primary,
    [Math.PI / 2, 0, 0],
  )
  k.prism(
    [0, 0.19, 0],
    [
      [0.18, -0.37],
      [0.55, -0.4],
      [0.55, -0.31],
      [0.18, -0.1],
    ],
    0.038,
    p.secondary,
    [Math.PI / 2, 0, 0],
  )
  k.prism(
    [0, 0.19, 0],
    [
      [-0.18, -0.37],
      [-0.18, -0.1],
      [-0.55, -0.31],
      [-0.55, -0.4],
    ],
    0.038,
    p.secondary,
    [Math.PI / 2, 0, 0],
  )
  // Wingtip crimson trim & twin angled vertical tailfins
  for (const s of [-1, 1]) {
    k.box([s * 0.575, 0.195, -0.35], [0.025, 0.04, 0.22], p.secondary)
    k.group([s * 0.22, 0.25, -0.35], [0, 0, -s * 0.2], () => {
      sideProfile(
        k,
        [
          [-0.18, -0.02],
          [0.14, -0.02],
          [-0.04, 0.23],
          [-0.16, 0.23],
        ],
        0.024,
        p.primary,
      )
      sideProfile(
        k,
        [
          [-0.08, 0.02],
          [0.06, 0.02],
          [-0.05, 0.19],
          [-0.12, 0.19],
        ],
        0.028,
        p.secondary,
      )
    })
  }
  // Iconic oversized twin crimson-and-white dorsal Fast-Pack booster engine pods
  k.box([0, 0.32, -0.22], [0.34, 0.11, 0.36], p.accent)
  for (const s of [-1, 1]) {
    k.box([s * 0.14, 0.425, -0.22], [0.145, 0.175, 0.46], p.secondary)
    k.box([s * 0.14, 0.435, 0.04], [0.13, 0.14, 0.12], p.primary)
    k.box([s * 0.14, 0.52, -0.2], [0.09, 0.026, 0.42], p.primary)
    k.cylinder([s * 0.14, 0.455, 0.135], 0.018, 0.024, 0.09, 6, p.accent, {
      axis: 'z',
      cap: SILVER,
      bottomCap: true,
    })
    k.cylinder([s * 0.14, 0.42, -0.495], 0.055, 0.068, 0.11, 8, p.accent, {
      axis: 'z',
      cap: DARK,
      bottomCap: true,
    })
  }
  // Clean retractable-style dark underside landing skids resting squarely on y = 0
  k.box([0, 0.075, 0.34], [0.045, 0.11, 0.05], p.accent)
  k.box([0, 0.018, 0.34], [0.09, 0.036, 0.14], p.accent)
  for (const s of [-1, 1]) {
    k.box([s * 0.17, 0.075, -0.26], [0.045, 0.11, 0.06], p.accent)
    k.box([s * 0.17, 0.018, -0.26], [0.095, 0.036, 0.22], p.accent)
    k.box([s * 0.17, 0.08, -0.228], [0.024, 0.055, 0.012], SILVER)
  }
}

const JETFIRE_SPEC: CustomRobotSpec = {
  head: jetfireHead,
  torso: jetfireTorso,
  arms: jetfireArms,
  legs: jetfireLegs,
  badges: {
    head: [0, 0.305, 0.149],
    arms: [0.315, 0.49, 0.124],
    legs: [0, 0.53, 0.128],
  },
}

export const AUTOBOT_HEROES: RobotGroupBundle = {
  robots: {
    'mecha-17': RODIMUS_SPEC,
    'mecha-18': PRIMAL_SPEC,
    'mecha-19': JETFIRE_SPEC,
  },
  vehicles: {
    'future-truck': buildFutureTruck,
    gorilla: buildGorilla,
    'space-jet': buildSpaceJet,
  },
}
