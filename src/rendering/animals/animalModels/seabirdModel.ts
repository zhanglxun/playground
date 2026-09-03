import * as THREE from 'three'

import type { AnimalModelBuilder } from './animalModelTypes'

/**
 * 海鸟（M12 §5.2「远景绕岛飞行或短暂停栖」）。
 *
 * 飞得高（基准 +11）且**振幅给得大**（1.8）：在正交俯视镜头下，飞行物离地多高看不
 * 出来，能看出的只有它在动。振幅小了就读成一只贴在地上的白色小玩具。
 *
 * 翼展 1.1 世界单位——比游客（头顶 1.34）略窄。看着夸张，但海鸟在俯视镜头下唯一
 * 能被认出的特征就是"张开的两翼"，做小了就是一个白点。
 *
 * ⚠ 而在环礁的画幅里它**真的**就是一个白点：`viewHeight` 200 下这个翼展只有约 6
 * 像素。造型不动，用 `viewScale` 整体放大（理由见 `animalModelTypes.ts`）。海鸟比
 * 寄居蟹再大一档——它飞在 11 单位高处，背景是深浅不一的海面，比贴在沙滩上的蟹更
 * 需要靠剪影面积把自己从水色里拉出来。
 */
export const buildSeabird: AnimalModelBuilder = (ctx) => {
  const feather = ctx.material({ color: 0xf6f4ee, roughness: 0.78 })
  const wingTip = ctx.material({ color: 0x515c66, roughness: 0.8 })
  const beak = ctx.material({ color: 0xf0a63c, roughness: 0.65 })

  ctx.part({
    geometry: new THREE.SphereGeometry(0.16, 7, 5),
    material: feather,
    position: [0, 0, 0],
    scale: [0.8, 0.75, 1.7],
  })
  ctx.part({
    geometry: new THREE.ConeGeometry(0.05, 0.16, 4),
    material: beak,
    position: [0, 0.01, 0.3],
    rotation: [Math.PI / 2, 0, 0],
  })
  // 两翼：薄板 + 上扬的二面角。翼尖压深色，剪影才有轮廓
  for (const side of [-1, 1]) {
    ctx.part({
      geometry: new THREE.BoxGeometry(0.44, 0.04, 0.22),
      material: feather,
      position: [side * 0.28, 0.05, 0.02],
      rotation: [0, 0, side * -0.24],
    })
    ctx.part({
      geometry: new THREE.BoxGeometry(0.16, 0.04, 0.15),
      material: wingTip,
      position: [side * 0.55, 0.11, -0.02],
      rotation: [0, 0, side * -0.24],
    })
  }
  // 尾羽
  ctx.part({
    geometry: new THREE.BoxGeometry(0.14, 0.03, 0.2),
    material: feather,
    position: [0, 0.02, -0.28],
  })
  return { hover: { base: 11, amplitude: 1.8, speed: 0.62 }, castShadow: false, viewScale: 2.8 }
}
