import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { LowPolyModelContext } from '../../shared/lowPolyModelContext'
import type { GroundId } from './fishingRules'
import type { GroundSite } from './fishingGrounds'

/**
 * 钓场的布景（规划 1.14.0 A1）：每个钓场一块顶点色低面几何体，**一次绘制、一种材质**，
 * 钓场开放以后才出现（没开放时整个隐藏、不占预算）。面数上限 3,000。
 *
 * 沉船礁：一座海山（沙色的圆台）托着一艘歪倒的老船——船头翘出水面，一根歪歪的桅杆戳在
 * 海面上方，船肋像肋骨一样一排排立着，船身上长满珊瑚。远远就能认出来。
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
  if (!merged) throw new Error('ground scenery merge failed')
  merged.computeVertexNormals()
  return merged
}

const WOOD = [0x6b4a2f, 0x7a5636, 0x5a3e27]
const CORAL = [0xe0735c, 0xf0a04b, 0xc65f9a, 0xe9c25a, 0x8a6fd0]

/** 一块有位置、朝向的盒子。 */
function box(
  size: [number, number, number],
  at: [number, number, number],
  rotation: [number, number, number] = [0, 0, 0],
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(...size)
  g.applyMatrix4(
    new THREE.Matrix4().compose(
      new THREE.Vector3(...at),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
      new THREE.Vector3(1, 1, 1),
    ),
  )
  return g
}

/**
 * 沉船礁。`floor` 是钓场中心的海床高度（负数）。船沿 +x 方向：船尾在 -x、沉在水下，
 * 船头在 +x、翘出水面；整艘船整体往一边倾（绕 x 轴转一点）。
 */
export function wreckGeometry(floor: number): THREE.BufferGeometry {
  const parts: Part[] = []
  // 海山：从海床升到水下约 1.8 的圆台，沙色，顶上是船躺的地方。
  const top = -2.5
  const mound = new THREE.CylinderGeometry(5.2, 9.5, top - floor, 12, 1)
  mound.translate(0, (top + floor) / 2, 0)
  parts.push({ geometry: mound, color: 0x8da57c })
  parts.push({
    geometry: new THREE.CylinderGeometry(4.2, 5.2, 0.5, 10).translate(0, top + 0.1, 0),
    color: 0xb4b284,
  })

  // 船体：龙骨是一条从船尾（水下）往船头（水面上）翘的斜线。
  const keelAt = (t: number): [number, number, number] => [
    -5 + t * 10,
    top + 0.35 + t * t * 3.1,
    0,
  ]
  const slope = (t: number) => Math.atan2(6.2 * t, 10) * 0.9
  // 龙骨
  for (let i = 0; i < 6; i++) {
    const a = keelAt(i / 6),
      b = keelAt((i + 1) / 6)
    const mid: [number, number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0]
    parts.push({
      geometry: box([Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.05, 0.28, 0.34], mid, [0, 0, slope((i + 0.5) / 6)]),
      color: WOOD[0]!,
    })
  }
  // 船肋：一排排从龙骨两侧弯上去的弧，船头的几根最高，船尾的断了半截。
  for (let i = 0; i < 8; i++) {
    const t = (i + 0.5) / 8
    const base = keelAt(t)
    const reach = 1.9 - Math.abs(t - 0.45) * 1.6
    const broken = t < 0.3
    for (const side of [-1, 1]) {
      const pieces = broken ? 2 : 4
      let from: [number, number, number] = [base[0], base[1], side * 0.15]
      for (let k = 1; k <= pieces; k++) {
        const u = k / 4
        const to: [number, number, number] = [
          base[0],
          base[1] + Math.sin(u * 1.35) * (reach + 0.5),
          side * (0.15 + Math.sin(u * 1.45) * reach * 0.9),
        ]
        const mid: [number, number, number] = [
          (from[0] + to[0]) / 2,
          (from[1] + to[1]) / 2,
          (from[2] + to[2]) / 2,
        ]
        const dy = to[1] - from[1],
          dz = to[2] - from[2]
        parts.push({
          geometry: box([0.18, Math.hypot(dy, dz) + 0.06, 0.18], mid, [Math.atan2(dz, dy) * -1, 0, slope(t) * 0.6]),
          color: WOOD[(i + k) % 3]!,
        })
        from = to
      }
    }
  }
  // 几块甲板板：船尾还连着，别处断了。
  for (let i = 0; i < 4; i++) {
    const t = 0.12 + i * 0.07
    const at = keelAt(t)
    parts.push({
      geometry: box([0.9, 0.12, 1.9], [at[0], at[1] + 1.3, 0], [0, 0, slope(t)]),
      color: WOOD[(i + 1) % 3]!,
    })
  }
  // 船头：一根翘出水面的斜艏柱。
  const prow = keelAt(1)
  parts.push({
    geometry: box([0.3, 2.4, 0.3], [prow[0] + 0.25, prow[1] + 0.9, 0], [0, 0, -0.5]),
    color: WOOD[1]!,
  })
  // 桅杆：从船中靠前的地方斜着戳出水面（海面在 y = 0），桅杆顶有一根横桁。
  const step = keelAt(0.55)
  const lean = 0.34
  const mastLength = 7.6
  const mastBase: [number, number, number] = [step[0], step[1], 0]
  const mastMid: [number, number, number] = [
    mastBase[0] + Math.sin(lean) * mastLength * 0.5,
    mastBase[1] + Math.cos(lean) * mastLength * 0.5,
    0,
  ]
  parts.push({ geometry: box([0.3, mastLength, 0.3], mastMid, [0, 0, -lean]), color: WOOD[2]! })
  const mastTop: [number, number, number] = [
    mastBase[0] + Math.sin(lean) * mastLength * 0.82,
    mastBase[1] + Math.cos(lean) * mastLength * 0.82,
    0,
  ]
  parts.push({ geometry: box([0.16, 0.16, 3.2], mastTop, [0.15, 0, -lean * 0.6]), color: WOOD[0]! })
  // 破帆：挂在横桁上的一小片布。
  parts.push({
    geometry: box([0.05, 1.5, 1.5], [mastTop[0] + 0.05, mastTop[1] - 0.85, 0.7], [0.2, 0, -lean * 0.5]),
    color: 0xe8dcc0,
  })

  // 珊瑚：长在船体、海山上的小丛，几块低面石头拼成。
  const rng = (() => {
    let state = 20261105
    return () => {
      state = (state * 1664525 + 1013904223) >>> 0
      return state / 4294967296
    }
  })()
  for (let i = 0; i < 18; i++) {
    const onHull = i < 11
    const t = rng()
    const base = onHull ? keelAt(0.1 + t * 0.7) : ([(rng() - 0.5) * 8, top + 0.35, (rng() - 0.5) * 6] as [number, number, number])
    const at: [number, number, number] = onHull
      ? [base[0], base[1] + 0.2 + rng() * 1.1, (rng() - 0.5) * 1.6]
      : base
    const size = 0.28 + rng() * 0.3
    parts.push({
      geometry: new THREE.IcosahedronGeometry(size, 0).translate(...at),
      color: CORAL[Math.floor(rng() * CORAL.length)]!,
    })
    parts.push({
      geometry: new THREE.ConeGeometry(size * 0.55, size * 2.2, 5).translate(
        at[0] + (rng() - 0.5) * 0.4,
        at[1] + size * 0.9,
        at[2] + (rng() - 0.5) * 0.4,
      ),
      color: CORAL[Math.floor(rng() * CORAL.length)]!,
    })
  }
  // 船比海山上的平台大一圈：船、桅杆和珊瑚整体放大（以平台顶面为基准），海山不动。
  for (const part of parts.slice(2)) part.geometry.translate(0, -top, 0).scale(1.3, 1.3, 1.3).translate(0, top, 0)
  return merge(parts)
}

/**
 * 发光湾（规划 1.14.0 A2）：一张贴着水面的、会呼吸的蓝绿色光。圆形，边缘淡出；光里有细碎的
 * 小亮点慢慢流动，像水里的发光浮游生物。叠加发光、不受光照，夜里才开放所以白天不会出现。
 * 只有两个三角面，面数几乎为零；用自己的着色器，所以多一种材质。
 */
const GLOW_RADIUS = 17

function glowBay(ctx: LowPolyModelContext): { mesh: THREE.Mesh; tick(time: number): void } {
  const uniforms = { uTime: { value: 0 } }
  const material = ctx.material(
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          vec2 p = vUv - 0.5;
          float r = length(p) * 2.0;
          float edge = 1.0 - smoothstep(0.45, 1.0, r);
          float breathe = 0.5 + 0.5 * sin(uTime * 0.7 + r * 5.0);
          float haze = edge * (0.07 + 0.07 * breathe);
          // 细碎的发光浮游生物：把水面分成小格，一部分格子里有一粒小圆点，各自闪烁。
          vec2 cell = p * 40.0 + vec2(uTime * 0.05, uTime * 0.03);
          vec2 id = floor(cell);
          vec2 local = fract(cell) - 0.5;
          float seed = hash(id);
          vec2 jitter = (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.5;
          float dist = length(local - jitter);
          float dot = (1.0 - smoothstep(0.08, 0.2, dist)) * step(0.82, seed);
          float twinkle = 0.45 + 0.55 * sin(uTime * (1.2 + seed * 2.0) + seed * 40.0);
          float spark = dot * twinkle * edge;
          // 雾是同一个蓝绿色（不按格子变色，不然会出方块）；只有小圆点各自偏蓝或偏绿。
          vec3 dotColour = mix(vec3(0.1, 0.65, 0.85), vec3(0.45, 1.0, 0.8), hash(id + 1.7));
          vec3 colour = (vec3(0.08, 0.55, 0.75) * haze + dotColour * spark * 0.9) / max(haze + spark * 0.9, 0.001);
          float alpha = clamp(haze + spark * 0.9, 0.0, 1.0);
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(colour, alpha);
        }`,
    }),
  )
  const plane = new THREE.PlaneGeometry(GLOW_RADIUS * 2, GLOW_RADIUS * 2)
  plane.rotateX(-Math.PI / 2)
  const mesh = new THREE.Mesh(ctx.geometry(plane), material)
  mesh.position.y = 0.05
  mesh.renderOrder = 6
  return {
    mesh,
    tick(time) {
      uniforms.uTime.value = time
    },
  }
}

const BUILDERS: Partial<Record<GroundId, (floor: number) => THREE.BufferGeometry>> = {
  wreck: wreckGeometry,
}

/**
 * 把各钓场的布景摆到钓场中心上。`isOpen` 每帧问一次：开放了才显示（发光湾夜里才开放）。
 */
export function createGroundScenery(
  ctx: LowPolyModelContext,
  root: THREE.Object3D,
  sites: readonly GroundSite[],
  floorAt: (x: number, z: number) => number,
  isOpen: (ground: GroundId) => boolean,
) {
  const material = ctx.material(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, flatShading: true }),
  )
  const group = new THREE.Group()
  group.name = 'archipelago-ground-scenery'
  const pieces: { id: GroundId; object: THREE.Object3D; tick?: (time: number) => void }[] = []
  for (const site of sites) {
    let object: THREE.Object3D | undefined
    let tick: ((time: number) => void) | undefined
    const build = BUILDERS[site.ground.id]
    if (build) {
      const mesh = new THREE.Mesh(ctx.geometry(build(floorAt(site.x, site.z))), material)
      // 船头朝向每个钓场固定：朝着群岛中心略偏一点，不论怎么看都不是正对着镜头。
      mesh.rotation.y = Math.atan2(-site.z, -site.x) + 0.6
      object = mesh
    } else if (site.ground.id === 'glow') {
      const bay = glowBay(ctx)
      object = bay.mesh
      tick = bay.tick
    }
    if (!object) continue
    object.name = `Ground · ${site.ground.name}`
    object.position.x = site.x
    object.position.z = site.z
    object.visible = false
    object.frustumCulled = false
    group.add(object)
    pieces.push({ id: site.ground.id, object, tick })
  }
  root.add(group)
  return {
    group,
    /** 每帧：开放了的钓场显示布景。 */
    update(time = 0) {
      for (const piece of pieces) {
        piece.object.visible = isOpen(piece.id)
        piece.tick?.(time)
      }
    },
  }
}
