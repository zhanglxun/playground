import { MeshKit } from './meshKit'
import type { MechaRobot } from './toyCatalog'

const DARK = '#252c39'
const SILVER = '#c5cdd4'
const LIGHT = '#fff0b3'
export function detailVehicle(k: MeshKit, robot: MechaRobot): void {
  const p = robot.palette
  switch (robot.vehicleForm) {
    case 'truck':
      for (const x of [-0.13, 0.13]) {
        k.box([x, 0.46, 0.43], [0.19, 0.13, 0.012], '#83d3ec')
        k.box([x, 0.22, 0.452], [0.08, 0.045, 0.015], LIGHT)
      }
      for (let i = 0; i < 4; i++) k.box([0, 0.2 + i * 0.035, 0.452], [0.21, 0.012, 0.01], DARK)
      k.box([0, 0.15, 0.45], [0.53, 0.05, 0.05], SILVER)
      break
    case 'compact-car':
      for (const x of [-0.14, 0.14]) {
        k.sphere([x, 0.22, 0.425], [0.045, 0.04, 0.012], LIGHT, 4, 8)
        k.sphere([x, 0.21, -0.425], [0.04, 0.03, 0.012], '#e95043', 4, 8)
      }
      k.box([0, 0.14, 0.43], [0.3, 0.035, 0.025], SILVER)
      break
    case 'ambulance':
      for (const x of [-0.15, 0.15]) k.box([x, 0.26, 0.53], [0.09, 0.045, 0.015], LIGHT)
      k.box([0, 0.2, 0.535], [0.22, 0.055, 0.018], DARK)
      for (const side of [-1, 1]) k.box([side * 0.246, 0.51, 0.25], [0.012, 0.12, 0.18], '#83d3ec')
      break
    case 'tank':
      for (const side of [-1, 1]) for (let i = 0; i < 8; i++) k.box([side * 0.32, 0.1, -0.38 + i * 0.105], [0.012, 0.19, 0.025], SILVER)
      k.cylinder([0, 0.47, -0.11], 0.07, 0.07, 0.025, 10, DARK, { cap: p.accent })
      break
    case 'jet':
      for (const side of [-1, 1]) {
        k.box([side * 0.11, 0.19, -0.3], [0.07, 0.07, 0.28], p.primary)
        k.cylinder([side * 0.11, 0.19, -0.45], 0.035, 0.035, 0.03, 8, DARK, { axis: 'z', cap: DARK, bottomCap: true })
      }
      break
    case 'cassette':
      k.box([0, 0.12, 0.105], [0.38, 0.035, 0.015], DARK)
      for (const x of [-0.13, 0.13]) k.cylinder([x, 0.24, 0.116], 0.022, 0.022, 0.015, 8, SILVER, { axis: 'z', cap: SILVER })
      for (const x of [-0.29, 0.29]) k.box([x, 0.23, 0.09], [0.04, 0.28, 0.015], DARK)
  }
}
