/** World subtree / main color pass estimates only; shadows and real GPU timings need user verification. */
export const CLIFF_BUDGET = {
  // 1.18.3（2026-11-11）：崖壁石块改成更大更少（约 1500 → 600 块），整场景实测 138 次绘制 / 134,895 三角面
  // （改前 180,437）。这里不含战斗中的工事与敌人，它们另有 `defense*` 上限。上限收紧，留出约 4.5 万给后续内容。
  drawCalls: 200,
  triangles: 180_000,
  materials: 60,
  // 1.18.3 R1.5（2026-11-11）：工事改成按「级」实例化——贴花按状态分批、废墟一个批次、底座与炮头每级各一个批次
  // （用到才创建），绘制次数不再随工事座数涨。实测最坏情形（57 座满级工事 + 80 艘船 + 母船 + 128 发弹丸 + 后勤全满）
  // 从 195 次降到 44 次。上限定在 120：现有 30 个级全部同时在场约 60 次，给 1.18.3 规划的新级、新敌人、海障留一倍余量。
  defenseDrawCalls: 120,
  defenseTriangles: 90_000,
  // 1.18.0：炮位 15 → 17（灯塔南北），每个炮位的血条各一份材质。
  defenseMaterials: 27,
} as const
