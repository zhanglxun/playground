import * as THREE from 'three'
import { buildCottage, buildIslandSign, flowerGeometry } from '../shared/islandCottage'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'

/** 山脚生活节点：与珊瑚秘湾共用屋身、花瓣和木牌工艺，庭院布置为此岛单独设计。 */
export function buildJadeCottage(ctx: LowPolyModelContext, root: THREE.Group): void {
  const model = new THREE.Group()
  model.name = '橙瓦小屋 · 共享模型'
  model.scale.setScalar(1.32)
  root.add(model)
  buildCottage(ctx, model)
  // The shared cottage already has individual terracotta tiles. At this island's
  // much wider opening scale they merge into one orange patch, so give its roof
  // a few structural lines that remain legible before zooming all the way in.
  ctx.add(model, ctx.box, 0x76432d, [0, 5.18, -0.4], [0.26, 0.17, 4.5])
  for (const z of [-1.65, 0.5]) {
    for (const side of [-1, 1]) {
      ctx.beam(model, [side * 0.12, 5.19, z], [side * 2.63, 3.16, z], 0.055, 0x875034)
    }
  }
  const garden = new THREE.Group()
  garden.name = '山岚小舍 · 树、花径与石景'
  root.add(garden)
  const bloom = flowerGeometry(ctx)

  // 单棵阔冠树压住屋侧；冠层色与孤峰山林呼应，树下留石凳与阴影。
  const treeX = 6.8,
    treeZ = -5.4
  ctx.onGround(treeX, treeZ, () => {
    for (let i = 0; i < 5; i++) {
      const a = i / 5,
        b = (i + 1) / 5
      ctx.beam(
        garden,
        [treeX + a * 0.3, a * 6, treeZ],
        [treeX + b * 0.3, b * 6, treeZ],
        0.32 - a * 0.1,
        0x827151,
      )
    }
    for (const [x, y, z, w, tone] of [
      [-8.7, 5.9, -1.8, 2.7, 0x315b43],
      [-5.8, 6.2, -2.1, 2.6, 0x48754c],
      [-7.5, 7.4, -2.9, 2.9, 0x3d7049],
      [-7.1, 6.9, 0.1, 2.6, 0x578249],
      [-8, 8.1, -1.3, 2.1, 0x698d4e],
    ] as const)
      ctx.add(garden, ctx.round, tone, [x + 14, y, z - 3.8], [w, w * 0.73, w * 0.9])
    ctx.add(garden, ctx.rock, 0x939382, [5.5, 0.38, -1.8], [1.25, 0.55, 0.7], [0, 0.3, 0])
  })

  // 四处花团分出前院与林缘；只在边缘聚集，门前留出可通行的空地。
  const beds = [
    [-5, 4.6],
    [-4.2, -4.5],
    [4.7, -3.4],
    [5.1, 4.9],
  ] as const
  for (const [k, [cx, cz]] of beds.entries())
    for (let i = 0; i < 13; i++) {
      const angle = i * 2.4 + k * 0.7
      const radius = Math.sqrt(((i * 17) % 13) / 13) * (k % 2 ? 1.4 : 1.8)
      const x = cx + Math.cos(angle) * radius,
        z = cz + Math.sin(angle) * radius
      ctx.onGround(x, z, () => {
        for (let j = 0; j < 5; j++) {
          const a = angle + j * 1.26
          ctx.add(
            garden,
            ctx.gardenLeaf,
            [0x456e47, 0x56804f, 0x6d9353][j % 3]!,
            [x, 0.12 + j * 0.06, z],
            [0.75, 0.65, 1.45],
            [0, a, 0.28],
            ctx.foliage,
          )
        }
        if (i % 2 === 0) {
          const y = 0.84 + (i % 3) * 0.13
          ctx.add(
            garden,
            bloom,
            [0xe8b4a1, 0xe4d3a3, 0xb894bf, 0xd98691][(i + k) % 4]!,
            [x, y, z],
            [0.85, 0.85, 0.85],
            [0.1, angle, 0.1],
            ctx.foliage,
          )
          ctx.add(garden, ctx.cylinder, 0xe3bb6b, [x, y + 0.04, z], [0.065, 0.055, 0.065])
        }
      })
    }

  // 门前不规则石板延伸到海岸步道，少量半埋石为花境收边。
  for (let i = 0; i < 21; i++) {
    const x = 0.45 + Math.sin(i * 0.67) * 0.32,
      z = 4.05 + i * 0.66
    ctx.onGround(x, z, () =>
      ctx.add(
        garden,
        ctx.rock,
        i % 3 ? 0xb9b39b : 0xd2c8ab,
        [x, 0.07, z],
        [0.52, 0.1, 0.35],
        [0, i * 0.41, 0],
      ),
    )
  }

  // 面海休憩角：两张矮椅、一张茶桌、遮阳帆与书篮，让前院有明确的使用痕迹。
  // 整组仍挂在小舍地标下，拖动小舍时家具与地面锚点一起移动。
  const timber = 0x79573d,
    pale = 0xc39762,
    canvas = 0xe9d6ad
  for (const [cx, cz, yaw] of [
    [-4.5, 10.5, 0.35],
    [-1.7, 11.3, -0.25],
  ] as const) {
    ctx.onGround(cx, cz, () => {
      ctx.add(garden, ctx.box, pale, [cx, 0.44, cz], [1.45, 0.16, 0.86], [0, yaw, 0])
      ctx.add(garden, ctx.box, timber, [cx, 0.84, cz - 0.36], [1.45, 0.77, 0.13], [0.13, yaw, 0])
      for (const side of [-0.55, 0.55]) {
        ctx.add(garden, ctx.box, timber, [cx + side, 0.23, cz], [0.13, 0.47, 0.72])
        ctx.add(garden, ctx.box, timber, [cx + side, 0.62, cz], [0.15, 0.12, 0.95])
      }
      ctx.add(garden, ctx.box, 0x61a8a1, [cx - 0.25, 0.55, cz], [0.55, 0.13, 0.64], [0, yaw, 0])
    })
  }
  ctx.onGround(-3.1, 13.2, () => {
    ctx.add(garden, ctx.cylinder, timber, [-3.1, 0.48, 13.2], [0.72, 0.15, 0.72])
    ctx.add(garden, ctx.cylinder, timber, [-3.1, 0.25, 13.2], [0.12, 0.45, 0.12])
    ctx.add(garden, ctx.cylinder, 0xf2e5c3, [-3.28, 0.65, 13.2], [0.13, 0.17, 0.13])
    ctx.add(garden, ctx.round, 0xdb936a, [-2.84, 0.65, 13.1], [0.16, 0.12, 0.16])
    ctx.add(garden, ctx.box, 0xb78650, [-5.6, 0.24, 12.7], [0.68, 0.42, 0.5], [0, 0.25, 0])
    ctx.add(garden, ctx.box, 0xe2ca98, [-5.6, 0.48, 12.7], [0.6, 0.08, 0.43], [0, 0.25, 0])
  })
  for (const [x, z] of [
    [-6.3, 9.2],
    [-0.4, 9.1],
  ] as const)
    ctx.onGround(x, z, () => {
      ctx.beam(garden, [x, 0, z], [x, 3.5, z], 0.11, timber)
      ctx.add(garden, ctx.box, pale, [x, 3.45, z], [0.55, 0.13, 0.55])
      ctx.add(garden, ctx.box, canvas, [x, 3.25, z], [0.34, 0.31, 0.34])
      ctx.add(garden, ctx.round, 0xf8dc94, [x, 3.25, z], [0.18, 0.22, 0.18], [0, 0, 0], ctx.glow)
    })
  // 疏开的竹帘让顶视镜头仍能读到桌椅，不形成整块遮挡屋舍的平板。
  for (let i = 0; i < 9; i++)
    ctx.add(
      garden,
      ctx.box,
      i % 3 ? canvas : 0xd4b784,
      [-3.25, 3.47, 9.2 + i * 0.46],
      [5.35, 0.09, 0.24],
    )
  for (let i = 0; i < 18; i++) {
    const angle = i * 2.4
    const x = Math.cos(angle) * (6.4 + (i % 3)),
      z = Math.sin(angle) * (4.8 + (i % 4))
    ctx.onGround(x, z, () =>
      ctx.add(
        garden,
        ctx.rock,
        i % 2 ? 0x8f9486 : 0xb2af97,
        [x, 0.14, z],
        [0.32 + (i % 3) * 0.13, 0.27, 0.38],
        [0, angle, 0],
      ),
    )
  }
  buildIslandSign(ctx, root, [-4.2, 0, 8], '山岚小舍', '翠岭 · 海风 · 慢生活', -1.1)
}
