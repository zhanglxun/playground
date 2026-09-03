import * as THREE from 'three'

import type { AnimalModelBuilder } from './animalModelTypes'

/**
 * 礁湖寄居蟹（M12 §5.2）。
 *
 * 尺度参照：游客头顶 1.34 世界单位（`src/rendering/visitors/visitorFigure.ts:14`），
 * 所以蟹壳宽 0.34 ≈ 巴掌大。比这再大一点就读成道具，再小就在俯视镜头下看不见。
 *
 * 但这把尺子只在 `viewHeight` 76–100 的主题里成立。环礁的镜头是 200，实测整只蟹
 * 只有约 3 像素——**在默认镜头下完全看不见**，2026-09-03 的批次 C 验收就卡在这里。
 * 造型比例不动，用 `viewScale` 把整只放大（理由见 `animalModelTypes.ts`）。
 * 2.4 → 3.2：种群从 12 只减到 2 只之后，靠数量堆出的"这里有一片蟹"没有了，单只就得
 * 自己撑得住画面（2026-09-03 管理员："寄居蟹可以稍微大一点点"）。
 *
 * `yawOffset: π/2` 是这个物种的关键一笔：朝向由位移方向算出，而蟹**横着爬**——
 * 身体转 90° 之后，同一套游走轨迹立刻从"爬行的甲虫"变成"横行的蟹"。
 */
export const buildHermitCrab: AnimalModelBuilder = (ctx) => {
  const shell = ctx.material({ color: 0xd7864f, roughness: 0.72 })
  const body = ctx.material({ color: 0xb8543a, roughness: 0.8 })
  const claw = ctx.material({ color: 0xe0a06a, roughness: 0.7 })

  // 螺壳：寄居蟹背着别人的壳，这是它和普通蟹最好认的区别
  ctx.part({
    geometry: new THREE.ConeGeometry(0.21, 0.4, 7),
    material: shell,
    position: [0, 0.22, -0.11],
    rotation: [Math.PI * 0.52, 0, 0],
  })
  ctx.part({
    geometry: new THREE.SphereGeometry(0.17, 7, 5),
    material: body,
    position: [0, 0.13, 0.06],
    scale: [1.25, 0.72, 1],
  })
  // 两只螯，一大一小——寄居蟹的钳子明显不对称
  for (const [x, size] of [
    [-0.19, 1.15],
    [0.19, 0.78],
  ] as const) {
    ctx.part({
      geometry: new THREE.SphereGeometry(0.09, 6, 5),
      material: claw,
      position: [x, 0.11, 0.21],
      scale: [size, size * 0.7, size * 1.3],
    })
  }
  // 步足：每侧三条，斜插出去。用细长盒子而不是圆柱——这个尺寸下圆柱的面数白花
  for (const side of [-1, 1]) {
    for (const [z, spread] of [
      [-0.1, 0.26],
      [0.03, 0.29],
      [0.15, 0.25],
    ] as const) {
      ctx.part({
        geometry: new THREE.BoxGeometry(0.05, 0.16, 0.05),
        material: body,
        position: [side * spread, 0.07, z],
        rotation: [0, 0, side * 0.55],
      })
    }
  }
  return { yawOffset: Math.PI / 2, viewScale: 3.2 }
}
