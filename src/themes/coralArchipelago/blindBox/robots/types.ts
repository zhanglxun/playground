import type { MeshKit, V3 } from '../meshKit'
import type { MechaPart, MechaRobot, ToyPalette, VehicleForm } from '../toyCatalog'

/**
 * Character-specific 3D geometry spec for a mecha toy.
 *
 * Local coordinate conventions (matching `robotModels.ts` and `toyModels.ts`):
 * - `+z` forward, `+y` up, `+x` character's left.
 * - Each individual part (`head`, `torso`, `arms`, `legs`) MUST have `min.y >= 0`
 *   and `max.y < 1.5` (and assembled `robotKit` MUST have `0 <= y < 2.0`).
 * - Assembly offsets in `robotKit` / `robotPartKit`:
 *   - `legs`: `[0, 0, 0]` (hips top at `y ≈ 0.62`)
 *   - `torso`: `[0, 0.62, 0]` (waist `y = 0`, chest top `y ≈ 0.50` → world `1.12`)
 *   - `arms`: `[0, 0.58, 0]` (shoulders `y ≈ 0.49` → world `1.07`, hands bottom `y >= 0`)
 *   - `head`: `[0, 1.12, 0]` (neck/chin `y >= 0`, helmet center `y ≈ 0.17`)
 * - Each part (`toyKit`) MUST stay under 900 triangles (`20 < triangles < 900`).
 * - `torso` MUST include `FACTION_EMBLEMS[r.faction]` on the front chest, and neither
 *   `head` nor `torso` may ever use the opposing faction's emblem hex color.
 */
export interface CustomRobotSpec {
  head(k: MeshKit, r: MechaRobot): void
  torso(k: MeshKit, r: MechaRobot): void
  arms(k: MeshKit, r: MechaRobot): void
  legs(k: MeshKit, r: MechaRobot): void
  /** Optional override for the faction badge center placed by `buildRobotPart`. */
  badges?: Partial<Record<Exclude<MechaPart, 'torso'>, V3>>
  /** Optional alt-mode override for characters sharing a `VehicleForm` (e.g. seekers). */
  vehicleDetail?: (k: MeshKit, r: MechaRobot) => void
}

export type VehicleFormBuilder = (k: MeshKit, p: ToyPalette) => void

export interface RobotGroupBundle {
  robots: Readonly<Record<string, CustomRobotSpec>>
  vehicles: Partial<Record<VehicleForm, VehicleFormBuilder>>
}
