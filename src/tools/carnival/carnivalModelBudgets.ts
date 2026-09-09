import type { CarnivalModel } from './carnivalModels'

/** Per-model acceptance ceilings, including browser sign faces. These are color-pass
 * budgets, not FPS promises. Full park and three-theme scale acceptance remain separate. */
export const CARNIVAL_MODEL_BUDGETS: Record<
  CarnivalModel['key'],
  {
    drawCalls: number
    triangles: number
    geometries: number
    materials: number
    height: readonly [number, number]
  }
> = {
  'popcorn-cart': {
    drawCalls: 10,
    triangles: 9000,
    geometries: 12,
    materials: 7,
    height: [4.5, 4.8],
  },
  'balloon-cart': {
    // Tethered moving bouquet batches separately from the cart.
    drawCalls: 24,
    triangles: 7500,
    geometries: 26,
    materials: 13,
    height: [6.2, 6.5],
  },
  'candy-kiosk': {
    // Two independently rotating two-material candy signs add four submissions.
    drawCalls: 17,
    triangles: 3500,
    geometries: 19,
    materials: 9,
    height: [4.2, 4.6],
  },
  'ticket-kiosk': {
    // Separate moving ticket and fixed dispenser slot.
    drawCalls: 12,
    triangles: 1800,
    geometries: 13,
    materials: 9,
    height: [3.8, 4.1],
  },
  'circus-tent': {
    drawCalls: 23,
    triangles: 2400,
    geometries: 25,
    materials: 13,
    height: [5.7, 6.1],
  },
  'game-street': {
    drawCalls: 19,
    triangles: 3200,
    geometries: 21,
    materials: 12,
    height: [2.5, 2.8],
  },
  'entrance-gate': {
    drawCalls: 22,
    triangles: 3700,
    geometries: 24,
    materials: 11,
    height: [4.4, 4.7],
  },
  'celebration-plaza': {
    drawCalls: 10,
    triangles: 5000,
    geometries: 12,
    materials: 8,
    height: [3.3, 3.6],
  },
  'parade-lane': {
    drawCalls: 3,
    triangles: 230,
    geometries: 3,
    materials: 3,
    height: [0.104, 0.106],
  },
  'parade-base': {
    drawCalls: 24,
    triangles: 4500,
    geometries: 26,
    materials: 13,
    height: [4.4, 4.7],
  },
  'star-moon-float': {
    drawCalls: 5,
    triangles: 20000,
    geometries: 5,
    materials: 5,
    height: [4.8, 5.3],
  },
}
