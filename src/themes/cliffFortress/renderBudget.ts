/** World subtree / main color pass estimates only; shadows and real GPU timings need user verification. */
export const CLIFF_BUDGET = {
  // 1.18.0 E1：新增 4 个补给站位 + 1 个码头位，每个位 4 个网格（贴花/底座/炮头/废墟）= +20 次绘制（219 → 239），
  // 没有新增实例批次；工事与单位的正式模型 / 渲染由后续任务接入，届时再复核。
  drawCalls: 245,
  triangles: 220_000,
  materials: 60,
  defenseDrawCalls: 100,
  defenseTriangles: 90_000,
  // 1.18.0：炮位 15 → 17（灯塔南北），每个炮位的血条各一份材质。
  defenseMaterials: 27,
} as const
