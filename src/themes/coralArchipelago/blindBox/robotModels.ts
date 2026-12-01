import { MeshKit } from './meshKit'
import { CUSTOM_ROBOTS } from './robots'
import { FACTION_EMBLEMS, type MechaPart, type MechaRobot } from './toyCatalog'

const DARK = '#252c39'
const GLASS = '#8cd8f4'
const SILVER = '#c5cdd4'

// 零件和整机共用同一组造型；单独展示时每件的底部均从 y=0 开始。
function head(k: MeshKit, r: MechaRobot) {
  const p = r.palette, helmet = r.vehicleForm === 'truck' || r.vehicleForm === 'jet' ? p.secondary : p.primary
  k.box([0, 0.17, 0], [0.27, 0.27, 0.23], helmet)
  k.box([0, 0.17, 0.122], [0.21, 0.19, 0.025], p.accent)
  k.box([0, 0.2, 0.14], [0.17, 0.038, 0.015], r.faction === 'autobot' ? GLASS : '#ef5555')
  k.box([0, 0.115, 0.14], [0.14, 0.05, 0.02], r.vehicleForm === 'truck' || r.vehicleForm === 'cassette' ? SILVER : p.primary)
  k.box([0, 0.31, 0.02], [0.055, 0.06, 0.2], p.secondary)
  for (const s of [-1, 1]) {
    k.box([s * 0.155, 0.19, 0], [0.045, 0.14, 0.16], helmet)
    if (r.vehicleForm === 'truck' || r.vehicleForm === 'jet' || r.vehicleForm === 'cassette')
      k.box([s * 0.15, 0.34, -0.015], [0.035, 0.16, 0.045], helmet)
    if (r.vehicleForm === 'compact-car') k.box([s * 0.15, 0.31, 0], [0.045, 0.1, 0.06], p.secondary)
  }
}
function torso(k: MeshKit, r: MechaRobot) {
  const p = r.palette
  k.box([0, 0.3, 0], [0.43, 0.39, 0.23], p.primary)
  k.box([0, 0.075, 0], [0.32, 0.15, 0.21], p.secondary)
  k.box([0, 0.12, 0.125], [0.32, 0.055, 0.025], SILVER)
  for (const s of [-1, 1]) k.box([s * 0.18, 0.3, 0.12], [0.055, 0.3, 0.025], p.secondary)
  switch (r.vehicleForm) {
    case 'truck':
    case 'ambulance':
    case 'compact-car':
      for (const s of [-1, 1]) k.box([s * 0.09, 0.35, 0.13], [0.15, 0.14, 0.025], GLASS)
      if (r.vehicleForm === 'ambulance') {
        k.box([0, 0.24, 0.148], [0.13, 0.035, 0.01], p.secondary)
        k.box([0, 0.24, 0.149], [0.035, 0.11, 0.01], p.secondary)
      }
      if (r.vehicleForm === 'compact-car') for (const s of [-1, 1]) k.box([s * 0.06, 0.24, 0.145], [0.04, 0.12, 0.01], DARK)
      break
    case 'tank':
      k.box([0, 0.33, 0.13], [0.3, 0.2, 0.04], SILVER)
      for (let i = 0; i < 3; i++) k.box([0, 0.26 + i * 0.06, 0.155], [0.23, 0.018, 0.01], DARK)
      break
    case 'jet':
      k.prism([0, 0.34, 0.14], [[-0.13, 0.08], [0, -0.1], [0.13, 0.08]], 0.03, p.trim)
      for (const s of [-1, 1]) k.box([s * 0.24, 0.39, -0.05], [0.13, 0.18, 0.08], p.primary)
      break
    case 'cassette':
      k.box([0, 0.33, 0.14], [0.28, 0.2, 0.035], p.accent)
      k.box([0, 0.33, 0.162], [0.22, 0.14, 0.01], DARK)
      for (const s of [-1, 1]) k.cylinder([s * 0.055, 0.33, 0.17], 0.028, 0.028, 0.015, 10, SILVER, { axis: 'z', cap: SILVER })
  }
  k.box([0, 0.22, 0.158], [0.055, 0.055, 0.015], FACTION_EMBLEMS[r.faction])
}
function arms(k: MeshKit, r: MechaRobot) {
  const p = r.palette
  for (const s of [-1, 1]) {
    k.box([s * 0.3, 0.49, 0], [0.19, 0.17, 0.25], p.primary)
    k.cylinder([s * 0.3, 0.37, 0], 0.055, 0.055, 0.12, 8, SILVER, { axis: 'x', cap: DARK, bottomCap: true })
    k.box([s * 0.3, 0.22, 0], [0.14, 0.24, 0.16], r.faction === 'autobot' ? p.primary : p.secondary)
    k.box([s * 0.3, 0.045, 0.02], [0.12, 0.09, 0.13], DARK)
    k.box([s * 0.3, 0.23, 0.087], [0.1, 0.13, 0.015], p.accent)
    if (r.vehicleForm === 'compact-car' || r.vehicleForm === 'ambulance')
      k.cylinder([s * 0.405, 0.49, 0], 0.07, 0.07, 0.04, 10, DARK, { axis: 'x', cap: SILVER, bottomCap: true })
    if (r.vehicleForm === 'truck') k.cylinder([s * 0.39, 0.57, -0.08], 0.018, 0.018, 0.3, 8, SILVER, { cap: DARK })
  }
  if (r.vehicleForm === 'tank') {
    k.cylinder([0.39, 0.26, 0.13], 0.055, 0.055, 0.28, 10, DARK, { axis: 'z', cap: SILVER })
    k.cylinder([0.39, 0.26, 0.3], 0.025, 0.025, 0.1, 8, SILVER, { axis: 'z', cap: DARK })
  }
  if (r.vehicleForm === 'cassette') k.box([-0.36, 0.65, -0.02], [0.1, 0.2, 0.13], SILVER)
  if (r.vehicleForm === 'jet') for (const s of [-1, 1]) k.box([s * 0.48, 0.49, -0.12], [0.22, 0.15, 0.04], p.secondary, { rotation: [0, 0, s * 0.3] })
}
function legs(k: MeshKit, r: MechaRobot) {
  const p = r.palette
  k.box([0, 0.56, 0], [0.32, 0.12, 0.2], p.secondary)
  for (const s of [-1, 1]) {
    k.box([s * 0.105, 0.45, 0], [0.13, 0.18, 0.16], SILVER)
    k.box([s * 0.105, 0.22, 0], [0.17, 0.28, 0.2], p.secondary)
    k.box([s * 0.105, 0.22, 0.106], [0.12, 0.21, 0.018], r.vehicleForm === 'tank' ? p.primary : p.accent)
    k.box([s * 0.105, 0.05, 0.055], [0.19, 0.1, 0.3], DARK)
    if (r.vehicleForm === 'tank') k.box([s * 0.21, 0.22, 0], [0.04, 0.3, 0.23], DARK)
    else if (r.vehicleForm === 'truck' || r.vehicleForm === 'compact-car' || r.vehicleForm === 'ambulance')
      k.cylinder([s * 0.205, 0.24, -0.02], 0.065, 0.065, 0.045, 10, DARK, { axis: 'x', cap: SILVER, bottomCap: true })
  }
}
const BUILDERS: Record<MechaPart, (kit: MeshKit, robot: MechaRobot) => void> = { head, torso, arms, legs }
function buildPartBody(kit: MeshKit, robot: MechaRobot, part: MechaPart): void {
  const custom = CUSTOM_ROBOTS[robot.id]
  if (custom) custom[part](kit, robot)
  else BUILDERS[part](kit, robot)
}
export function buildRobotPart(kit: MeshKit, robot: MechaRobot, part: MechaPart): void {
  buildPartBody(kit, robot, part)
  const badge = FACTION_EMBLEMS[robot.faction]
  const custom = CUSTOM_ROBOTS[robot.id]?.badges
  if (part === 'head') kit.box(custom?.head ?? [0, 0.28, 0.14], [0.05, 0.035, 0.012], badge)
  if (part === 'arms') kit.box(custom?.arms ?? [0.3, 0.49, 0.132], [0.05, 0.05, 0.012], badge)
  if (part === 'legs') kit.box(custom?.legs ?? [0, 0.57, 0.11], [0.05, 0.05, 0.012], badge)
}
export function robotKit(robot: MechaRobot): MeshKit {
  const kit = new MeshKit()
  buildPartBody(kit, robot, 'legs')
  kit.group([0, 0.62, 0], [0, 0, 0], () => buildPartBody(kit, robot, 'torso'))
  kit.group([0, 0.58, 0], [0, 0, 0], () => buildPartBody(kit, robot, 'arms'))
  kit.group([0, 1.12, 0], [0, 0, 0], () => buildPartBody(kit, robot, 'head'))
  return kit
}

/**
 * 单独一个零件的网格，摆在整台机器人里的原位（和 `robotKit` 同一套位置）。图鉴里没集齐时，
 * 拿到的零件用真实颜色画、没拿到的画成蓝色虚影，拼起来正好是完整的机器人。
 */
export function robotPartKit(robot: MechaRobot, part: MechaPart): MeshKit {
  const kit = new MeshKit()
  if (part === 'legs') buildPartBody(kit, robot, 'legs')
  else if (part === 'torso') kit.group([0, 0.62, 0], [0, 0, 0], () => buildPartBody(kit, robot, 'torso'))
  else if (part === 'arms') kit.group([0, 0.58, 0], [0, 0, 0], () => buildPartBody(kit, robot, 'arms'))
  else kit.group([0, 1.12, 0], [0, 0, 0], () => buildPartBody(kit, robot, 'head'))
  return kit
}
