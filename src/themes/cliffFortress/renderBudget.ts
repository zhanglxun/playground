/** World subtree / main color pass estimates only; shadows and real GPU timings need user verification. */
export const CLIFF_BUDGET = {
  // 1.18.0 E1：新增 4 个补给站位 + 1 个码头位，每个位 4 个网格（贴花/底座/炮头/废墟）= +20 次绘制（219 → 239），
  // 没有新增实例批次；工事与单位的正式模型 / 渲染由后续任务接入，届时再复核。
  // 总部改版：岸上炮位由编辑器自由摆，位数 25 → 32，每位 4 个网格（贴花/底座/炮头/废墟）= 工事部分 +28；
  // 位数再往上要把贴花与废墟改成实例批次（现在每位各占一次绘制），否则预算要继续线性涨。
  drawCalls: 275,
  triangles: 220_000,
  materials: 60,
  // 自由建造：工事最多 60 座（`LIMITS.towers`），每座最多 3 个可见网格（贴花 / 底座 / 炮头），最坏情形 ≈ 215；
  // 要放开数量上限，先把贴花 / 底座 / 炮头改成按级别的实例批次。
  defenseDrawCalls: 225,
  defenseTriangles: 90_000,
  // 1.18.0：炮位 15 → 17（灯塔南北），每个炮位的血条各一份材质。
  defenseMaterials: 27,
} as const
