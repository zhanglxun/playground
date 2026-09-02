import * as THREE from 'three'

import type { AnimalModelBuilder } from './animalModelTypes'

/** 美利奴羊 —— 从 `AnimalPopulationRenderer.createSheepBatch()` 原样迁来，几何未改。 */
export const buildMerinoSheep: AnimalModelBuilder = (ctx) => {
  const wool = ctx.material({ color: 0xf3eee1, roughness: 0.95 })
  const face = ctx.material({ color: 0x443f3a, roughness: 0.9 })
  ctx.part({
    geometry: new THREE.SphereGeometry(0.55, 7, 6),
    material: wool,
    position: [0, 0.72, 0],
    scale: [1.2, 0.82, 0.88],
  })
  ctx.part({
    geometry: new THREE.SphereGeometry(0.23, 7, 5),
    material: face,
    position: [0, 0.72, 0.58],
    scale: [0.82, 1, 1],
  })
  for (const [x, z] of [
    [-0.32, -0.25],
    [0.32, -0.25],
    [-0.32, 0.25],
    [0.32, 0.25],
  ] as const) {
    ctx.part({
      geometry: new THREE.BoxGeometry(0.1, 0.5, 0.1),
      material: face,
      position: [x, 0.3, z],
    })
  }
  return {}
}
