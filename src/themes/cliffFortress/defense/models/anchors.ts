/** Pure metadata shared by simulation and geometry: head pivot height, then local muzzle. */
export const TOWER_ANCHORS = {
  arrow: { headY: 3.4, muzzle: [1.65, 0.85, 0] as const },
  ballista: { headY: 2.0, muzzle: [2.1, 0.85, 0] as const },
  cannon: { headY: 1.7, muzzle: [2.52, 0.85, 0] as const },
  machinegun: { headY: 1.1, muzzle: [1.7, 0.7, 0] as const },
}
