/** World subtree / main color pass estimates only; shadows and real GPU timings need user verification. */
export const CLIFF_BUDGET = {
  drawCalls: 220,
  triangles: 220_000,
  materials: 60,
  defenseDrawCalls: 90,
  defenseTriangles: 90_000,
  defenseMaterials: 25,
} as const
