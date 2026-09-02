import * as THREE from 'three'

import type { AnimalModelBuilder } from './animalModelTypes'

/** 奶牛 —— 从 `AnimalPopulationRenderer.createCowBatch()` 原样迁来，几何未改。 */
export const buildDairyCow: AnimalModelBuilder = (ctx) => {
  const white = ctx.material({ color: 0xf4f0df, roughness: 0.9 })
  const dark = ctx.material({ color: 0x3d3936, roughness: 0.88 })
  const muzzle = ctx.material({ color: 0xd6a991, roughness: 0.9 })
  ctx.part({
    geometry: new THREE.BoxGeometry(1.25, 0.68, 0.62),
    material: white,
    position: [0, 0.78, 0],
  })
  ctx.part({
    geometry: new THREE.BoxGeometry(0.5, 0.5, 0.46),
    material: dark,
    position: [0, 0.86, 0.56],
  })
  ctx.part({
    geometry: new THREE.BoxGeometry(0.34, 0.2, 0.18),
    material: muzzle,
    position: [0, 0.74, 0.84],
  })
  ctx.part({
    geometry: new THREE.SphereGeometry(0.22, 6, 5),
    material: dark,
    position: [-0.34, 0.91, -0.24],
    scale: [1.5, 0.8, 1.1],
  })
  for (const [x, z] of [
    [-0.42, -0.23],
    [0.42, -0.23],
    [-0.42, 0.23],
    [0.42, 0.23],
  ] as const) {
    ctx.part({
      geometry: new THREE.BoxGeometry(0.12, 0.62, 0.12),
      material: dark,
      position: [x, 0.34, z],
    })
  }
  return {}
}
