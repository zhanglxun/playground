import * as THREE from 'three'
import { LowPolyModelContext, leafGeometry } from '../shared/lowPolyModelContext'
import { colouredPart, jadeBakedMaterial, mergeParts } from './jadePeakFlora'
import { jadePeakHeight } from './jadePeakTerrain'

/**
 * 潮线（strand line）：大潮最高水位留在沙上的一条弯曲细带——海藻、碎珊瑚、椰壳纤维。
 *
 * 它压在**湿沙带（地面高度 < 2.05）的上缘**：颜色带只能说"这里颜色深"，潮线说的是
 * "水到过这里"，同时把湿沙带的上沿自然收口。
 *
 * 分两层：
 * - **色带**：一条贴地的半透明带子，全景就能读出来。宽度、蜿蜒、断口全在着色器里，
 *   所有沿岸频率都取整数，绕岛一圈接缝处无跳变。
 * - **碎屑**：沿线的小海藻条、椰壳、白色碎珊瑚，只在拉近时有意义，烘成一个网格。
 */
export const STRAND_HEIGHT = 2.15

/** 沿等高线的蜿蜒（世界单位）。真实潮线不是等高线，被上一次浪头推得一进一出。 */
function meander(angle: number): number {
  return Math.sin(angle * 13 + 0.4) * 0.75 + Math.sin(angle * 31 - 1.2) * 0.35
}

/** 某方位上地面恰好降到 `height` 的世界半径。沙滩剖面沿径向单调，二分即可。 */
export function jadeContourRadius(angle: number, height: number): number {
  const dx = Math.cos(angle),
    dz = Math.sin(angle)
  let lo = 30,
    hi = 260
  for (let i = 0; i < 36; i++) {
    const mid = (lo + hi) / 2
    if (jadePeakHeight(dx * mid, dz * mid) > height) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

export function jadeStrandRadius(angle: number): number {
  return jadeContourRadius(angle, STRAND_HEIGHT) + meander(angle)
}

/** 断口：约四分之一的岸线没有潮线。着色器里是同一个式子，碎屑跟着色带走。 */
export function strandPresence(angle: number): number {
  return THREE.MathUtils.smoothstep(
    Math.sin(angle * 9 + 0.9) + 0.7 * Math.sin(angle * 21 - 1.4),
    -0.55,
    -0.05,
  )
}

function strandWidth(angle: number): number {
  return 1.25 + 0.45 * Math.sin(angle * 7 + 2) + 0.2 * Math.sin(angle * 17 - 0.3)
}

function hash(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

function createStrandBand(ctx: LowPolyModelContext) {
  const segments = 900,
    rows = 3
  const positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = []
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    const centre = jadeStrandRadius(angle)
    const width = strandWidth(angle)
    for (let j = 0; j <= rows; j++) {
      const r = centre + (j / rows - 0.5) * width
      const x = Math.cos(angle) * r,
        z = Math.sin(angle) * r
      // 地形网格按 1.95 采样线性插值，凹段的弦会比解析高度高一点；0.06 盖住这点差。
      positions.push(x, jadePeakHeight(x, z) + 0.06, z)
      uvs.push(i / segments, j / rows)
      if (i < segments && j < rows) {
        const n = i * (rows + 1) + j
        indices.push(n, n + rows + 1, n + 1, n + 1, n + rows + 1, n + rows + 2)
      }
    }
  }
  const geometry = ctx.geometry(new THREE.BufferGeometry())
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()

  const material = ctx.material(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 1,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -4,
    }),
  )
  const uniforms = {
    strandWeedDark: { value: new THREE.Color(0x4a3f28) },
    strandWeedLight: { value: new THREE.Color(0x836f48) },
    strandShell: { value: new THREE.Color(0xe9e1cf) },
  }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = 'varying vec2 strandUv;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nstrandUv=uv;',
    )
    shader.fragmentShader =
      'uniform vec3 strandWeedDark; uniform vec3 strandWeedLight; uniform vec3 strandShell;\nvarying vec2 strandUv;\n' +
      shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float theta=strandUv.x*6.2831853;
      float across=strandUv.y-.5+sin(theta*97.)*.06;
      // 参差的边缘：两个高频把带子的上下沿啃成锯齿。
      float edge=.5-.14*(.5+.5*sin(theta*173.+1.7))-.1*(.5+.5*sin(theta*411.-.6));
      float band=1.-smoothstep(edge-.16,edge,abs(across));
      // 成团而不是均匀一条：一堆一堆的海藻，中间稀。
      float clump=smoothstep(-.35,.5,sin(theta*61.+sin(theta*23.)*1.6)+.55*sin(theta*149.+.8));
      float presence=smoothstep(-.55,-.05,sin(theta*9.+.9)+.7*sin(theta*21.-1.4));
      float alpha=band*(.25+.75*clump)*presence*.78;
      if(alpha<.02)discard;
      float tone=.5+.5*sin(theta*211.+across*9.)*sin(theta*89.-1.1);
      vec3 weed=mix(strandWeedDark,strandWeedLight,tone);
      // 白色碎贝/碎珊瑚：只在带子中段零星出现。
      float shell=smoothstep(.86,.97,sin(theta*337.+across*13.)*sin(theta*229.-across*7.))*band;
      diffuseColor.rgb=mix(weed,strandShell,shell*.85);
      diffuseColor.a=alpha;`,
    )
  }
  material.customProgramCacheKey = () => 'jade-strand-line-v1'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = '潮线 · 海藻与碎贝带'
  mesh.renderOrder = 1
  mesh.receiveShadow = true
  return mesh
}

/**
 * 沿潮线的小碎屑：拉近时色带才有"东西"。海藻条、椰壳、碎贝。
 *
 * **成簇、顺着线躺**：逐个均匀撒在中线上会排成一列"鹅卵石"。浪把东西推上来时是一堆
 * 一堆的，海藻条被拉直后顺着水线方向躺，所以先撒簇心，每簇 2～7 件，长轴贴切线。
 *
 * 潮线不可移动，所以一千来件直接**烘成一个网格**（一个绘制批次），落地高度在烘焙时取。
 * 海藻用 12 面的扁叶片、椰壳用 20 面的二十面体——第一版用 80 面的球铺海藻，多出 7 万面。
 */
function createDebris(ctx: LowPolyModelContext): THREE.Mesh {
  const weed = [0x4a3f28, 0x5c4d2f, 0x3f472b, 0x6b5a38, 0x7a6843]
  const shell = [0xf1eadb, 0xe9cdbd, 0xf5f0e4, 0xd9d2c0]
  const strip = leafGeometry(3, false)
  const husk = new THREE.IcosahedronGeometry(1, 0)
  const chip = new THREE.BoxGeometry(1, 1, 1)
  const parts: THREE.BufferGeometry[] = []
  const place = (
    source: THREE.BufferGeometry,
    color: number,
    position: THREE.Vector3,
    scale: THREE.Vector3,
    rotation: THREE.Euler,
  ) =>
    parts.push(
      colouredPart(
        source,
        color,
        new THREE.Matrix4().compose(position, new THREE.Quaternion().setFromEuler(rotation), scale),
      ),
    )
  for (let k = 0; k < 280; k++) {
    const seed = 9100 + k * 3.17
    const angle = ((k + hash(seed) * 0.8) / 280) * Math.PI * 2
    if (hash(seed + 1.3) > strandPresence(angle) * 0.95) continue
    const centre = jadeStrandRadius(angle)
    const width = strandWidth(angle)
    const tangent = [-Math.sin(angle), Math.cos(angle)] as const
    const alongYaw = Math.atan2(-tangent[1], tangent[0])
    const items = 2 + Math.floor(hash(seed + 2.1) * 6)
    for (let i = 0; i < items; i++) {
      const s = seed + i * 11.3
      const along = (hash(s + 1.1) - 0.5) * 3.2
      // 两个随机数相减：中间密、两侧稀，边缘不齐。
      const across = (hash(s + 2.3) - hash(s + 3.7)) * width * 0.75
      const r = centre + across
      const x = Math.cos(angle) * r + tangent[0] * along,
        z = Math.sin(angle) * r + tangent[1] * along
      const ground = jadePeakHeight(x, z)
      const kind = hash(s + 4.9)
      if (kind < 0.64) {
        const length = 0.35 + hash(s + 5.3) * 0.7
        const yaw = alongYaw + (hash(s + 7.3) - 0.5) * 1.1
        // 叶片沿局部 +x 从 0 长到 1，先退半个长度，让它以落点为中心躺下。
        place(
          strip,
          weed[Math.floor(hash(s + 6.1) * weed.length)]!,
          new THREE.Vector3(
            x - (Math.cos(yaw) * length) / 2,
            ground + 0.03,
            z + (Math.sin(yaw) * length) / 2,
          ),
          new THREE.Vector3(length, 0.12, 0.5 + hash(s + 6.9) * 0.6),
          new THREE.Euler(0, yaw, 0),
        )
      } else if (kind < 0.72) {
        place(
          husk,
          0x6b4f2e,
          new THREE.Vector3(x, ground + 0.05, z),
          new THREE.Vector3(0.22, 0.14, 0.18),
          new THREE.Euler(0.5, hash(s + 8.1) * Math.PI, 0.3),
        )
      } else {
        place(
          chip,
          shell[Math.floor(hash(s + 7.9) * shell.length)]!,
          new THREE.Vector3(x, ground + 0.025, z),
          new THREE.Vector3(0.16 + hash(s + 9.2) * 0.1, 0.05, 0.1),
          new THREE.Euler(0, hash(s + 9.9) * Math.PI, 0),
        )
      }
    }
  }
  ;[strip, husk, chip].forEach((g) => g.dispose())
  const mesh = new THREE.Mesh(mergeParts(ctx, parts, '潮线碎屑'), jadeBakedMaterial(ctx))
  mesh.name = '潮线碎屑'
  mesh.receiveShadow = true
  return mesh
}

export function buildJadeStrand(ctx: LowPolyModelContext, root: THREE.Group): void {
  root.add(createStrandBand(ctx), createDebris(ctx))
}
