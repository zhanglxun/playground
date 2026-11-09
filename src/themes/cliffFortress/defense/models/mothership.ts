import { createEraMothership } from './motherships'
import type { MothershipModel } from './contract'

/** Backwards-compatible legacy factory; the western galleon is the act-two design. */
export function createMothershipModel(): MothershipModel {
  return createEraMothership(2)
}
