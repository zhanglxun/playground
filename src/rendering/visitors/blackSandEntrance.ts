import * as THREE from 'three'
import { gablePrism } from '../../themes/blackSandCoast/blackSandGeometry'
import { LowPolyModelContext, type Vec3 } from '../../themes/shared/lowPolyModelContext'

/**
 * 黑沙火山岸的入园门：北方教堂墓园那种带顶的木门（lychgate），立在两簇玄武岩柱上。
 *
 * 通用入口只有 2.5 宽、2.4 高，在 300 画幅的岛上缩成一个小红点。这座门整体放大 1.3 倍后
 * 宽约 15（含两侧石堆）、顶高约 10：石柱簇和石堆落在入口格左右各三格上，那六格由主题包
 * 设为保护格（`gateZone`），玩家建不上去，不会有设施插进门柱。
 *
 * 第一版石柱用岬角的深玄武岩色，在日光下读成两块黑板；这里整体提亮一档，柱头更亮，
 * 六棱的顶面才看得出来。
 *
 * 局部坐标：通道沿 z，门面朝 ±z；y=0 是可建地面。
 */
/** 整门放大倍数；保护格的宽度跟着它走（见主题包 `gateZone`）。 */
export const GATE_SCALE = 1.3

export function buildBlackSandEntrance(root: THREE.Group): LowPolyModelContext {
  const ctx = new LowPolyModelContext(() => 0)
  const gate = new THREE.Group()
  gate.scale.setScalar(GATE_SCALE)
  root.add(gate)
  const box = (color: number, p: Vec3, s: Vec3, r: Vec3 = [0, 0, 0]) =>
    ctx.add(gate, ctx.box, color, p, s, r)
  const column = ctx.geometry(new THREE.CylinderGeometry(1, 1, 1, 6))
  const prism = ctx.geometry(gablePrism())
  const basalt = [0x70747a, 0x666a70, 0x7b7f85] as const
  const cap = 0x9a9ea2
  const timber = 0x6d5843,
    timberDark = 0x4f3f30,
    turf = 0x6f8c4a,
    turfDark = 0x5a7240,
    white = 0xe7e4d9

  // 两簇石柱：每簇四根高矮不一的六棱柱，柱头颜色浅一档，和岬角石柱同一套读法。
  const clusters: readonly (readonly [number, number, number])[] = [
    [0, 0, 5.3],
    [0.62, 0.32, 4.6],
    [-0.5, 0.42, 3.9],
    [0.15, -0.58, 3.3],
  ]
  for (const side of [-1, 1]) {
    clusters.forEach(([dx, dz, height], i) => {
      const x = side * (2.75 + dx * side),
        z = dz
      const radius = 0.4 - (i % 2) * 0.05
      ctx.add(gate, column, basalt[i % 3]!, [x, height / 2, z], [radius, height, radius], [0, i, 0])
      ctx.add(
        gate,
        column,
        cap,
        [x, height + 0.04, z],
        [radius * 0.98, 0.08, radius * 0.98],
        [0, i, 0],
      )
    })
    // 柱脚压一圈碎石，柱子是从地里长出来的，不是摆上去的。
    for (let k = 0; k < 5; k++) {
      const a = k * 1.3 + (side > 0 ? 0.4 : 0)
      ctx.add(
        gate,
        ctx.rock,
        basalt[k % 3]!,
        [side * 2.75 + Math.cos(a) * 1.05, 0.12, Math.sin(a) * 0.95],
        [0.32, 0.22, 0.28],
        [0, a, 0],
      )
    }
  }

  // 两根粗木梁搭在最高的柱头上，梁头出挑。
  box(timberDark, [0, 5.42, -0.34], [7.3, 0.34, 0.34])
  box(timberDark, [0, 5.42, 0.34], [7.3, 0.34, 0.34])
  box(timber, [0, 5.66, 0], [6.9, 0.16, 1.4])
  // 草皮顶：厚草皮压在木板上，两端白色山墙封口——和海岸小教堂、农舍同一个语汇。
  ctx.add(gate, prism, turfDark, [0, 5.7, 0], [7.4, 1.95, 2.7])
  ctx.add(gate, prism, turf, [0, 5.8, 0], [7.1, 1.85, 2.45])
  // 白山墙露在草皮外面一截：第一版藏在草皮里，屋顶整个读成一块绿板。
  for (const end of [-1, 1]) {
    ctx.add(gate, prism, white, [end * 3.78, 5.66, 0], [0.16, 2.0, 2.75])
    box(timberDark, [end * 3.88, 5.66, 0], [0.06, 0.14, 2.8])
  }
  // 屋脊上一排草簇：草皮顶是长出来的。（第一版挂在檐口往下垂，远看像一排牙齿。）
  for (let k = 0; k < 12; k++)
    ctx.add(
      gate,
      ctx.shrubLeaf,
      k % 3 ? turf : 0x8aa45e,
      [-3.1 + k * 0.56, 7.6, k % 2 ? 0.08 : -0.08],
      [0.6, 1.3, 1.3],
      [0, k * 1.9, 0.9],
      ctx.foliage,
    )

  // 门匾两面：深色木板，中间一座小火山，火山口一点熔岩橙。
  const ember = ctx.material(
    new THREE.MeshStandardMaterial({
      color: 0xff7a3a,
      emissive: 0xff5a1a,
      emissiveIntensity: 0.9,
      roughness: 0.6,
    }),
  )
  const cone = ctx.geometry(new THREE.ConeGeometry(1, 1, 5))
  box(timberDark, [0, 4.5, 0], [3.5, 1.15, 0.16])
  for (const x of [-1.35, 1.35]) box(timberDark, [x, 5.0, 0], [0.08, 0.5, 0.08])
  for (const face of [-1, 1]) {
    box(0x9a7a52, [0, 4.5, face * 0.09], [3.2, 0.9, 0.03])
    ctx.add(gate, cone, 0x2b2a2c, [0, 4.36, face * 0.12], [0.55, 0.66, 0.06])
    ctx.add(gate, cone, 0x84a060, [-0.9, 4.24, face * 0.12], [0.38, 0.38, 0.05])
    ctx.add(gate, cone, 0x84a060, [0.92, 4.22, face * 0.12], [0.32, 0.32, 0.05])
    ctx.add(gate, ctx.box, 0xffffff, [0, 4.69, face * 0.13], [0.24, 0.1, 0.04], [0, 0, 0], ember)
  }

  // 门外两座石堆（varða）：北方山路的路标，往苔原深处的步道也用它。
  for (const side of [-1, 1]) {
    const x = side * 4.25
    const layers = [
      [0.62, 0.34],
      [0.52, 0.3],
      [0.44, 0.28],
      [0.34, 0.26],
      [0.22, 0.24],
    ] as const
    let y = 0
    layers.forEach(([radius, height], k) => {
      ctx.add(
        gate,
        ctx.rock,
        basalt[(k + (side > 0 ? 1 : 0)) % 3]!,
        [x + (k % 2 ? 0.05 : -0.04), y + height / 2, (k % 3) * 0.03],
        [radius, height, radius * 0.9],
        [0, k * 1.7, 0],
      )
      y += height * 0.82
    })
  }
  root.name = 'Park Visitor Entrance · 黑沙苔原石柱门'
  ctx.flush()
  return ctx
}
