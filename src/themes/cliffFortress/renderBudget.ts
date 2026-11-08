/** World subtree / main color pass estimates only; shadows and real GPU timings need user verification. */
export const CLIFF_BUDGET = {
  drawCalls: 220,
  triangles: 220_000,
  materials: 60,
  defenseDrawCalls: 90,
  defenseTriangles: 90_000,
  // 1.18.0：炮位 15 → 17（灯塔南北），每个炮位的血条各一份材质。
  defenseMaterials: 27,
} as const
