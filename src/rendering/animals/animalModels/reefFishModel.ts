import * as THREE from 'three'

import type { AnimalModelBuilder } from './animalModelTypes'

/**
 * 热带鱼（M12 §5.2「在浅海绕固定体积做群游」）。
 *
 * `hover.anchor: 'water'` 是这个物种存在的理由之一：它必须挂在**水面**上而不是地面上。
 * 水位是主题参数（环礁是 −0.55，别的主题不一样），物种自己不该知道——所以只声明
 * "相对水面抬高多少"，具体水位由渲染器从 `WorldDefinition.environment` 传进来。
 *
 * ⚠ **`base` 是正的（浮在水面之上一点），这不是笔误。**
 *
 * 第一版写的是 `base: -0.55`——物理上对，画面上是**完全看不见**：环礁的礁湖面是
 * 一张**不透明**的网格（不透明是为了修掉透明排序抖动，见 M12 §4.1），沉在它下面的
 * 东西会被深度测试直接剔掉。
 *
 * 所以改用风格化游戏的通行做法：鱼**画在水面之上一点**，靠半透明材质
 * （`opacity` + `depthWrite: false`）读成"透过水面看到的鱼"。配合主题侧在鱼群所在的
 * 浮潜湾抹平波浪（`CALM_POCKET`），水面在那儿是镜面平的，鱼贴着它游就成立了。
 *
 * 不投影：影子会把"它在水里"这个读感抵掉——和萤火虫同一条理由。
 */
export const buildReefFish: AnimalModelBuilder = (ctx) => {
  // 三份材质都是半透明 + 不写深度：这是"透过水面看到"的那层观感的全部实现
  const submerged = { transparent: true, depthWrite: false, roughness: 0.5 } as const
  const body = ctx.material({ color: 0xf5b53f, opacity: 0.88, ...submerged })
  const stripe = ctx.material({ color: 0x2f4f6b, opacity: 0.88, ...submerged })
  const fin = ctx.material({ color: 0xffe3a1, opacity: 0.7, ...submerged })
  const eye = ctx.material({ color: 0x172838, opacity: 0.92, ...submerged })

  // 身体压扁成侧扁形——热带礁鱼的剪影是"竖着的椭圆"，不是纺锤
  ctx.part({
    geometry: new THREE.SphereGeometry(0.22, 7, 5),
    material: body,
    position: [0, 0, 0],
    scale: [0.55, 1.05, 1.35],
  })
  // Short wedge-like muzzle makes +Z unambiguously the swimming direction.
  ctx.part({
    geometry: new THREE.ConeGeometry(0.12, 0.18, 5),
    material: body,
    position: [0, -0.015, 0.31],
    rotation: [Math.PI / 2, 0, 0],
    scale: [0.55, 1, 0.78],
  })
  // Two broad vertical bands remain legible through the lagoon surface.
  for (const side of [-1, 1]) {
    ctx.part({
      geometry: new THREE.BoxGeometry(0.025, 0.31, 0.075),
      material: stripe,
      position: [side * 0.12, 0.01, 0.07],
    })
    ctx.part({
      geometry: new THREE.BoxGeometry(0.025, 0.25, 0.065),
      material: stripe,
      position: [side * 0.12, 0, -0.12],
    })
  }
  // 尾鳍
  ctx.part({
    geometry: new THREE.ConeGeometry(0.16, 0.22, 3),
    material: fin,
    position: [0, 0, -0.32],
    rotation: [Math.PI / 2, 0, 0],
    scale: [0.35, 1, 1],
  })
  // 背鳍
  ctx.part({
    geometry: new THREE.ConeGeometry(0.1, 0.18, 3),
    material: fin,
    position: [0, 0.2, -0.02],
    scale: [0.3, 1, 1.6],
  })
  // Paired pectoral fins break the body outline when viewed from either side.
  for (const side of [-1, 1]) {
    ctx.part({
      geometry: new THREE.ConeGeometry(0.065, 0.16, 3),
      material: fin,
      position: [side * 0.1, -0.03, 0.08],
      rotation: [0.15, 0, side * 1.08],
      scale: [0.55, 1, 1],
    })
    ctx.part({
      geometry: new THREE.SphereGeometry(0.027, 5, 4),
      material: eye,
      position: [side * 0.115, 0.07, 0.22],
      scale: [0.45, 1, 1],
    })
  }
  return {
    hover: { anchor: 'water', base: 0.14, amplitude: 0.1, speed: 1.15 },
    castShadow: false,
  }
}
