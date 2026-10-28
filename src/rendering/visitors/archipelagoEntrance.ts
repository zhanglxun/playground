import * as THREE from 'three'
import { buildLantern, buildPalmTree, shrub } from '../../themes/coralCove/coveAssets'
import { LowPolyModelContext, type Vec3 } from '../../themes/shared/lowPolyModelContext'

/**
 * 珊瑚群岛的入园大门：立在建造岛码头上岸的地方，门洞正对码头。
 *
 * 风格严守珊瑚秘湾（规划 §3）：白灰泥方柱（小屋墙色）站在礁石色石基上，深木横梁，
 * 小屋同款的四色橙瓦双坡顶，木招牌「CORAL ISLES · 珊瑚群岛」，柱前一对珊瑚秘湾灯笼，
 * 两侧花坛里是珊瑚秘湾的灌木，最外两棵椰树。没有新造型、新配色。
 *
 * 通用入口只有 2.5 宽、2.4 高，在画幅 75 的群岛里像个小红点；这座门宽约 10（含椰树）、
 * 顶高约 5.6。局部坐标：通道沿 z、+z 朝码头；y=0 是可建地面。门柱外侧这几格由主题设为
 * 不可建（`themes/coralArchipelago/archipelagoEntrance.ts` 的 `gateBlocks`）。
 */

const PLASTER = 0xf1e8cf,
  STONE = 0xb7b296,
  STONE_DARK = 0xa4a68e,
  WOOD = 0xab743c,
  LIGHT_WOOD = 0xd4a866,
  DARK_WOOD = 0x785039,
  TILES = [0xc17b36, 0xd7974b, 0xb86c33, 0xd18b3e] as const

/** 门柱中心离通道中线多远。 */
const PILLAR_X = 2

export function buildArchipelagoEntrance(root: THREE.Group): LowPolyModelContext {
  const ctx = new LowPolyModelContext(() => 0)
  const box = (color: number, p: Vec3, s: Vec3, r: Vec3 = [0, 0, 0]) =>
    ctx.add(root, ctx.box, color, p, s, r)

  for (const side of [-1, 1]) {
    const x = side * PILLAR_X
    // 石基往地下多埋一截：入口格是平地，但门柱在沙滩坡边上也不会悬空。
    box(STONE, [x, -0.2, 0], [1.05, 1.2, 1.15])
    box(STONE_DARK, [x, 0.42, 0], [1.08, 0.12, 1.22])
    box(PLASTER, [x, 2.25, 0], [0.82, 3.6, 0.82])
    box(LIGHT_WOOD, [x, 4.1, 0], [0.98, 0.16, 0.98])
    // 柱身两道木箍，和小屋的木构件一个读法。
    for (const y of [1.2, 3.2]) box(WOOD, [x, y, 0], [0.86, 0.1, 0.86])
    // 花坛：矮石框里一丛珊瑚秘湾灌木。
    const px = side * 3.55
    box(STONE, [px, 0.22, 0.15], [1.5, 0.44, 1.5])
    box(0x8a6a45, [px, 0.45, 0.15], [1.3, 0.06, 1.3])
    shrub(ctx, root, px, 0.15, 0.62, side > 0 ? 2 : 7, 0.45)
    // 灯笼：柱前一对，灯罩带一点暖光。
    buildLantern(ctx, root, side * 2.85, 0, 0.95)
    // 椰树：最外侧一边一棵，高矮不一，往外倒。
    ctx.onGround(side * 4.7, -0.6, () =>
      buildPalmTree(
        ctx,
        root,
        side * 4.7,
        -0.6,
        side > 0 ? 7.6 : 6.6,
        side > 0 ? -0.4 : Math.PI + 0.4,
        side > 0 ? 11 : 14,
      ),
    )
  }

  // 横梁：上下两根，中间露一道缝。
  box(DARK_WOOD, [0, 4.32, 0], [5.4, 0.3, 0.7])
  box(WOOD, [0, 3.86, 0], [4.4, 0.2, 0.5])
  // 橙瓦双坡顶：屋脊沿 x，坡面朝 ±z（门面），和小屋屋面同一套瓦片。
  const pitch = 0.62
  for (const side of [-1, 1]) {
    box(DARK_WOOD, [0, 4.78, side * 0.62], [6.2, 0.12, 1.45], [side * pitch, 0, 0])
    for (let row = 0; row < 4; row++)
      for (let tile = 0; tile < 19; tile++) {
        const z = (row + 0.5) * 0.32
        box(
          TILES[(row * 7 + tile * 3) % 4]!,
          [-2.9 + tile * 0.322 + (row % 2) * 0.06, 5.32 - z * Math.tan(pitch), side * z],
          [0.36, 0.09, 0.34],
          [side * pitch, 0, 0],
        )
      }
    box(LIGHT_WOOD, [0, 4.5, side * 1.3], [6.25, 0.16, 0.14])
  }
  box(LIGHT_WOOD, [0, 5.45, 0], [6.3, 0.16, 0.2])

  // 招牌：吊在横梁下，两面都写字——从码头走进来、从园里走出去都看得见。
  for (const x of [-0.95, 0.95]) box(DARK_WOOD, [x, 3.55, 0], [0.05, 0.42, 0.05])
  box(WOOD, [0, 3.05, 0], [2.7, 0.72, 0.14])
  const sign = signTexture(ctx)
  if (sign) {
    const plane = ctx.geometry(new THREE.PlaneGeometry(2.56, 0.6))
    for (const side of [1, -1]) {
      const face = new THREE.Mesh(plane, sign)
      face.position.set(0, 3.05, side * 0.075)
      face.rotation.y = side > 0 ? 0 : Math.PI
      root.add(face)
    }
  }

  root.name = 'Park Visitor Entrance · 珊瑚群岛码头门'
  ctx.flush()
  return ctx
}

/** 招牌的字：珊瑚秘湾门牌同一套木底米字（`islandCottage.ts` 的 `buildIslandSign`）。 */
function signTexture(ctx: LowPolyModelContext): THREE.Material | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 150
  const g = canvas.getContext('2d')
  if (!g) return null
  g.fillStyle = '#ae804b'
  g.fillRect(0, 0, 640, 150)
  g.fillStyle = '#fff1cc'
  g.textAlign = 'center'
  g.font = 'bold 58px Georgia, serif'
  g.fillText('CORAL ISLES', 320, 72)
  g.font = '30px Georgia, serif'
  g.fillText('珊瑚群岛 · sail · fish · build', 320, 120)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  ctx.textures.add(texture)
  return ctx.material(new THREE.MeshStandardMaterial({ map: texture, roughness: 1 }))
}
