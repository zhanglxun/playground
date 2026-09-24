import * as THREE from 'three'
import { buildCottage, flowerGeometry } from '../shared/islandCottage'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { buildJadeCottagePalms } from './jadePeakFlora'
import { buildJadeGardenSign } from './jadePeakGardenSign'

/** The cottage itself is Coral Cove's shared asset; the garden keeps its own movable root. */
export function buildJadeCottage(ctx: LowPolyModelContext, root: THREE.Group): void {
  const model = new THREE.Group()
  model.name = '橙瓦小屋 · 共享模型'
  model.scale.setScalar(1.32)
  root.add(model)
  buildCottage(ctx, model)
  // Roof ridges remain legible at Jade Peak's wider opening camera distance.
  ctx.add(model, ctx.box, 0x76432d, [0, 5.18, -0.4], [0.26, 0.17, 4.5])
  for (const z of [-1.65, 0.5])
    for (const side of [-1, 1])
      ctx.beam(model, [side * 0.12, 5.19, z], [side * 2.63, 3.16, z], 0.055, 0x875034)

  const garden = new THREE.Group()
  garden.name = '山岚小舍 · 树、花径与石景'
  root.add(garden)
  buildJadeCottagePalms(ctx, garden)
  const bloom = flowerGeometry(ctx)
  const greens = [0x72a63b, 0x4d963e, 0x97bb42, 0x387b4e, 0xb4c958]
  const flowers = [0xe76990, 0xefb6bd, 0xc9477b, 0xf4d6a8]
  // Coral Cove's layered planting: dense masses frame the house and front
  // approach while the centre stays open. No loose rock ring or round tree.
  const beds = [
    [-6.2, -1.2, 2.3],
    [5.5, -2.6, 2.2],
    [-6.1, 4.7, 2.3],
    [5.8, 5.3, 2.5],
    [-3.4, 7.3, 1.7],
    [4.7, 7.7, 0.85],
    [7.2, 7.9, 0.8],
  ] as const
  for (const [k, [cx, cz, spread]] of beds.entries())
    for (let i = 0; i < (k < 5 ? 10 : 4); i++) {
      const angle = i * 2.399 + k * 0.73
      const radius = Math.sqrt(((i * 17 + k * 11) % 19) / 19) * spread
      const x = cx + Math.cos(angle) * radius
      const z = cz + Math.sin(angle) * radius
      const size = (k < 5 ? 0.72 : 0.42) + ((i * 7 + k * 3) % 8) * 0.075
      ctx.onGround(x, z, () => {
        for (let j = 0; j < 7; j++) {
          const tier = Math.floor(j / 4)
          const length = size * (1.35 - tier * 0.23)
          ctx.add(
            garden,
            ctx.gardenLeaf,
            greens[(j + i + k) % greens.length]!,
            [x, tier * size * 0.34, z],
            [length, length, length * 2.15],
            [0, angle + j * 2.4, 0.28 + tier * 0.16],
            ctx.foliage,
          )
        }
        if (i % 2 === 0)
          for (let f = 0; f < 2; f++) {
            const fx = x + Math.cos(angle + f * 2.4) * 0.26
            const fz = z + Math.sin(angle + f * 2.4) * 0.26
            const y = size * (1.05 + f * 0.12)
            ctx.add(
              garden,
              bloom,
              flowers[(i + f + k) % flowers.length]!,
              [fx, y, fz],
              [1, 1, 1],
              [0.12, angle + f, 0.16],
              ctx.foliage,
            )
            ctx.add(garden, ctx.cylinder, 0xf3c15a, [fx, y + 0.04, fz], [0.07, 0.05, 0.07])
          }
      })
    }

  // A short coherent approach picks up the cottage's three built-in steps.
  for (let i = 0; i < 9; i++) {
    const x = 0.2 + Math.sin(i * 0.5) * 0.28
    const z = 5.0 + i * 0.61
    ctx.onGround(x, z, () =>
      ctx.add(
        garden,
        ctx.box,
        i % 3 ? 0xc6b999 : 0xd7caaa,
        [x, 0.065, z],
        [1.12 + (i % 3) * 0.12, 0.13, 0.49],
        [0, ((i % 3) - 1) * 0.12, 0],
      ),
    )
  }
  // Roofed sign on the house's right; low flowers leave its face exposed.
  buildJadeGardenSign(ctx, root)
}
