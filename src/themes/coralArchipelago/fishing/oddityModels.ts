import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { OddityShape } from '../../shared/boatFishing'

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

const BUILDERS: Record<OddityShape, () => THREE.BufferGeometry> = { bottle, boot, chest }

export function oddityGeometry(shape: OddityShape): THREE.BufferGeometry {
  return BUILDERS[shape]()
}
