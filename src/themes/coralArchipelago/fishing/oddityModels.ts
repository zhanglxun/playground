import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  isKeepsakeShape,
  type FishLook,
  type KeepsakeShape,
  type OddityShape,
} from '../../shared/boatFishing'

/**
 * 钓上来的怪东西（规划 1.13.0 T6）：漂流瓶、旧靴子、小宝箱。和鱼一样「局部 +z 朝前、体长 1」，
 * 钓鱼人举起来、跃出水面、图鉴预览都能当成一条鱼来摆。硬邦邦的东西，不走鱼的摆尾着色器——
 * 每样就是一块顶点色低面几何体，三样合起来三次绘制，而且只在举起来那几秒可见。
 */

type Part = { geometry: THREE.BufferGeometry; color: number }

function paint(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  g.deleteAttribute('uv')
  const color = new THREE.Color(hex)
  const count = g.getAttribute('position').count
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) colors.set([color.r, color.g, color.b], i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return g
}

function merge(parts: Part[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts.map((part) => paint(part.geometry, part.color)))
  if (!merged) throw new Error('oddity geometry merge failed')
  merged.computeVertexNormals()
  return merged
}

/** 躺倒的绿玻璃瓶：瓶身、瓶颈、软木塞，瓶里卷着一张纸条。 */
function bottle(): THREE.BufferGeometry {
  const lying = (g: THREE.BufferGeometry) => g.rotateX(Math.PI / 2)
  return merge([
    { geometry: lying(new THREE.CylinderGeometry(0.17, 0.19, 0.62, 8)).translate(0, 0, -0.12), color: 0x6fae95 },
    { geometry: lying(new THREE.CylinderGeometry(0.07, 0.15, 0.16, 8)).translate(0, 0, 0.27), color: 0x6fae95 },
    { geometry: lying(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 6)).translate(0, 0, 0.4), color: 0x5aa088 },
    { geometry: lying(new THREE.CylinderGeometry(0.055, 0.06, 0.1, 6)).translate(0, 0, 0.49), color: 0xa9784a },
    { geometry: lying(new THREE.CylinderGeometry(0.09, 0.09, 0.42, 6)).translate(0, 0, -0.12), color: 0xf3e6c4 },
  ])
}

/** 一只泡过水的旧皮靴：靴筒、靴面、深色鞋底和鞋跟。 */
function boot(): THREE.BufferGeometry {
  return merge([
    { geometry: new THREE.CylinderGeometry(0.16, 0.18, 0.5, 7).translate(0, 0.12, -0.2), color: 0x6b4a2f },
    { geometry: new THREE.BoxGeometry(0.3, 0.2, 0.52).translate(0, -0.12, 0.08), color: 0x7a5634 },
    { geometry: new THREE.SphereGeometry(0.15, 7, 5).scale(1, 0.7, 1).translate(0, -0.12, 0.33), color: 0x7a5634 },
    { geometry: new THREE.BoxGeometry(0.32, 0.06, 0.66).translate(0, -0.24, 0.05), color: 0x2f2620 },
    { geometry: new THREE.BoxGeometry(0.3, 0.1, 0.14).translate(0, -0.2, -0.24), color: 0x2f2620 },
    { geometry: new THREE.TorusGeometry(0.17, 0.025, 4, 10).rotateX(Math.PI / 2).translate(0, 0.37, -0.2), color: 0x4f3622 },
  ])
}

/** 小宝箱：木箱身、半圆箱盖、两道金箍和一把锁。 */
function chest(): THREE.BufferGeometry {
  // 半圆柱：轴转到 z（箱子的长边），θ 取 [π/2, 3π/2] 正好是朝上的那一半。
  const lid = new THREE.CylinderGeometry(0.25, 0.25, 0.64, 8, 1, false, Math.PI / 2, Math.PI)
    .rotateX(Math.PI / 2)
    .translate(0, 0.06, 0)
  return merge([
    { geometry: new THREE.BoxGeometry(0.5, 0.32, 0.64).translate(0, -0.1, 0), color: 0x9a6a3a },
    { geometry: lid, color: 0xa8743f },
    { geometry: new THREE.BoxGeometry(0.52, 0.36, 0.05).translate(0, -0.08, 0.2), color: 0xe2b84b },
    { geometry: new THREE.BoxGeometry(0.52, 0.36, 0.05).translate(0, -0.08, -0.2), color: 0xe2b84b },
    { geometry: new THREE.BoxGeometry(0.1, 0.12, 0.04).translate(0, 0.02, 0.33), color: 0xf0cf6a },
  ])
}

type Builder = () => THREE.BufferGeometry
const BUILDERS: Record<Exclude<OddityShape, KeepsakeShape>, Builder> = { bottle, boot, chest }

/*
 * ——— 小收藏（内容扩充 3）———
 * 贝壳、海玻璃、海星……和怪东西一样是一块顶点色低面几何体，但颜色取自 `FishLook`
 * （`color` 主色、`accent` 花纹色），同一种样子能做出绿海玻璃和蓝海玻璃。每样不到 200 面，
 * 只在举起来那几秒和图鉴预览里出现，不进世界的面数预算。
 *
 * 尺度：举在手里时整体按 0.9～1.3 放大（`fishingVisuals.ts`），所以这里做到长约 0.6～0.8，
 * 和漂流瓶差不多大——真实的贝壳只有几厘米，照实做在这个画幅里看不见。
 */
type Paint = { color: number; accent: number }

/** 宝贝螺：光溜溜的蛋形壳，肚子上一道细缝，背上几颗斑点。 */
function cowrie({ color, accent }: Paint): THREE.BufferGeometry {
  const spots = [
    [0.08, 0.12],
    [-0.1, 0.02],
    [0.05, -0.14],
    [-0.06, 0.2],
    [0.1, -0.02],
  ].map(([x, z]) => ({
    geometry: new THREE.SphereGeometry(0.045, 5, 3).scale(1, 0.4, 1).translate(x!, 0.15, z!),
    color: accent,
  }))
  return merge([
    { geometry: new THREE.SphereGeometry(0.3, 10, 7).scale(0.72, 0.55, 1), color },
    { geometry: new THREE.BoxGeometry(0.04, 0.03, 0.46).translate(0, -0.16, 0), color: 0x4a3426 },
    ...spots,
  ])
}

/** 扇贝：一把半圆的小扇子，扇面上一道道放射的棱，底下一个小合页。 */
function scallop({ color, accent }: Paint): THREE.BufferGeometry {
  // 半个扁圆柱当扇面：轴朝上，θ 取前半圈，扇子朝 +z 张开。
  const fan = new THREE.CylinderGeometry(0.38, 0.38, 0.07, 12, 1, false, -Math.PI / 2, Math.PI)
    .translate(0, 0, -0.14)
  const ribs = Array.from({ length: 7 }, (_, i) => {
    const angle = -Math.PI / 2 + ((i + 0.5) / 7) * Math.PI
    return {
      geometry: new THREE.BoxGeometry(0.03, 0.03, 0.34)
        .translate(0, 0.045, 0.17)
        .rotateY(angle - Math.PI / 2)
        .translate(0, 0, -0.14),
      color: accent,
    }
  })
  return merge([
    { geometry: fan, color },
    ...ribs,
    { geometry: new THREE.BoxGeometry(0.22, 0.06, 0.08).translate(0, 0, -0.17), color: accent },
  ])
}

/** 海玻璃：被海浪磨圆的一块玻璃，扁扁的鹅卵石，上面一小块亮面。 */
function seaGlass({ color, accent }: Paint): THREE.BufferGeometry {
  return merge([
    { geometry: new THREE.IcosahedronGeometry(0.28, 1).scale(1, 0.45, 1.35), color },
    {
      geometry: new THREE.SphereGeometry(0.1, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2)
        .scale(1, 0.3, 1.4)
        .translate(0.05, 0.11, 0.05),
      color: accent,
    },
  ])
}

/** 海星：五条胖胖的腕，中间一个小圆盘，背上一排小疙瘩。 */
function starfish({ color, accent }: Paint): THREE.BufferGeometry {
  const parts: Part[] = [
    { geometry: new THREE.CylinderGeometry(0.13, 0.15, 0.08, 10), color },
  ]
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2
    parts.push({
      // 圆锥躺平：尖朝外。
      geometry: new THREE.ConeGeometry(0.09, 0.36, 6)
        .scale(1, 1, 0.55)
        .rotateX(Math.PI / 2)
        .translate(0, 0, 0.26)
        .rotateY(angle),
      color,
    })
    parts.push({
      geometry: new THREE.SphereGeometry(0.03, 4, 3).translate(0, 0.05, 0.2).rotateY(angle),
      color: accent,
    })
  }
  return merge(parts)
}

/** 海胆壳：海胆的刺掉光以后剩下的圆壳，顶上五条星形的点点。 */
function urchin({ color, accent }: Paint): THREE.BufferGeometry {
  const parts: Part[] = [
    { geometry: new THREE.SphereGeometry(0.3, 12, 7).scale(1, 0.62, 1), color },
  ]
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2
    for (const r of [0.07, 0.14, 0.21])
      parts.push({
        geometry: new THREE.SphereGeometry(0.025, 4, 3)
          .translate(0, 0.185 - r * r * 1.4, r)
          .rotateY(angle),
        color: accent,
      })
  }
  return merge(parts)
}

/** 海螺（法螺、夜光螺）：一圈圈尖尖的螺塔，开口处翻出一片颜色不一样的唇。 */
function conch({ color, accent }: Paint): THREE.BufferGeometry {
  // 螺塔沿 -z 收尖，开口朝 +z。
  const lying = (g: THREE.BufferGeometry) => g.rotateX(-Math.PI / 2)
  return merge([
    { geometry: lying(new THREE.ConeGeometry(0.24, 0.5, 9)).translate(0, 0, -0.15), color },
    { geometry: lying(new THREE.ConeGeometry(0.14, 0.26, 8)).translate(0, 0.04, -0.42), color },
    { geometry: new THREE.TorusGeometry(0.2, 0.035, 4, 10).translate(0, 0, -0.08), color: accent },
    {
      geometry: new THREE.SphereGeometry(0.22, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2)
        .scale(1, 1, 0.7)
        .rotateX(Math.PI / 2)
        .translate(0, 0, 0.1),
      color: accent,
    },
  ])
}

/** 鹦鹉螺：侧扁的大圆壳，壳上一道道火焰一样的条纹。 */
function nautilus({ color, accent }: Paint): THREE.BufferGeometry {
  const stripes = [0.14, 0.22, 0.29].map((radius, i) => ({
    geometry: new THREE.TorusGeometry(radius, 0.03, 3, 12, Math.PI * (0.9 - i * 0.15))
      .rotateY(Math.PI / 2)
      .rotateX(-0.4)
      .scale(1.15, 1, 1),
    color: accent,
  }))
  return merge([
    { geometry: new THREE.SphereGeometry(0.34, 12, 8).scale(0.55, 1, 1), color },
    {
      geometry: new THREE.SphereGeometry(0.14, 8, 5).scale(0.7, 1, 1).translate(0, -0.1, 0.28),
      color: 0x3a2a24,
    },
    ...stripes,
  ])
}

/** 沉船的铜币：一枚厚厚的圆币，中间压着一圈花纹。 */
function coin({ color, accent }: Paint): THREE.BufferGeometry {
  // 立起来正对前方（+z 是币面的法线方向偏一点），举起来能看见币面。
  const face = (g: THREE.BufferGeometry) => g.rotateX(Math.PI / 2)
  return merge([
    { geometry: face(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 16)), color },
    { geometry: face(new THREE.CylinderGeometry(0.2, 0.2, 0.075, 12)), color: accent },
    { geometry: face(new THREE.CylinderGeometry(0.07, 0.07, 0.085, 6)), color },
  ])
}

const KEEPSAKE_BUILDERS: Record<KeepsakeShape, (paint: Paint) => THREE.BufferGeometry> = {
  cowrie,
  scallop,
  'sea-glass': seaGlass,
  starfish,
  urchin,
  conch,
  nautilus,
  coin,
}

/**
 * 怪东西和小收藏的几何体。小收藏按 `look` 的颜色上色（同一种样子，不同颜色）；
 * 漂流瓶、旧靴子、小宝箱的颜色是固定的，不看 `look`。
 */
export function oddityGeometry(
  shape: OddityShape,
  look?: Pick<FishLook, 'color' | 'accent'>,
): THREE.BufferGeometry {
  if (isKeepsakeShape(shape))
    return KEEPSAKE_BUILDERS[shape]({
      color: new THREE.Color(look?.color ?? '#e8d8c0').getHex(),
      accent: new THREE.Color(look?.accent ?? '#b07850').getHex(),
    })
  return BUILDERS[shape]()
}
