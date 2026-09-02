import * as THREE from 'three'

import type { AnimalModelBuilder } from './animalModelTypes'

/**
 * 萤火虫 —— 从 `createGlowwormBatch()` 迁来。
 *
 * 迁移中把两处**内联的物种判断**换成了数据字段，这是注册表化的主要收益：
 *
 * - `update()` 里的 `const isGlowworm = extension.speciesId === 'glowworm'`
 *   决定飘不飘在空中 → 现在是 `hover`；
 * - `PopulationBatch.glowMaterial` 这个只为萤火虫存在的字段 → 现在是 `nightGlow`。
 *
 * 数值与迁移前逐一对齐：飘高 `1.2 ± 0.45`、速度 1.7；夜光
 * `emissiveIntensity = 0.35 + night × 2.4`、`opacity = 0.35 + night × 0.65`。
 */
export const buildGlowworm: AnimalModelBuilder = (ctx) => {
  const material = ctx.material({
    color: 0xb8f4ff,
    emissive: 0x58d9ff,
    emissiveIntensity: 0.4,
    transparent: true,
    opacity: 0.4,
    roughness: 0.3,
  })
  ctx.part({ geometry: new THREE.SphereGeometry(0.1, 6, 5), material, position: [0, 0, 0] })
  return {
    hover: { base: 1.2, amplitude: 0.45, speed: 1.7 },
    nightGlow: {
      material,
      emissiveIntensity: { day: 0.35, night: 2.75 },
      opacity: { day: 0.35, night: 1 },
    },
    castShadow: false,
  }
}
