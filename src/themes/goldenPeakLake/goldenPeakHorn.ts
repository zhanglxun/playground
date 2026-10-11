import * as THREE from 'three'

import { seedUnit } from '../shared/proceduralMath'
import { createMistTexture, type WorldAmbient } from '../shared/softMist'
import { type AlpenglowUniforms, alpenglowAt, patchAlpenglow } from './goldenPeakAlpenglow'
import {
  GROUND_Y,
  HORN,
  HORN_SHOULDER,
  PEAKS,
  type PeakSpec,
  peakPyramid,
} from './goldenPeakLakeTerrain'
import { tunnelCutGlsl } from './goldenPeakTunnels'
import { RAIL_Y, TUNNELS } from '../../data/alpineTransit'
import { CUTTING_HALF_WIDTH, CUTTING_LENGTH } from './goldenPeakLakeTerrain'

const EAST = TUNNELS.find((t) => t.id === 'east')!

/**
 * 马特洪式尖峰（S2）：一张**独立的山体网格**，盖在地形高度场的尖峰上面。
 *
 * 为什么不直接用高度场：3 单位采样的高度场把四条主棱抹圆，峰体读成一个光滑的锥（Codex
 * 第一轮的"塑料锥"）。这里按等高线一圈圈取点，**每圈都在四条主棱的方位上各放一个顶点**，
 * 棱线因此是一条连续的折线、永远是尖的；棱与棱之间的点各自抖一点，平直着色下是一块块
 * 不规则的岩面。
 *
 * 雪不画在顶点上，而是在着色器里按**岩面朝向**分：缓一点的面挂雪，陡面露黑岩——马特洪峰
 * 本来就是这样，雪积在凹槽和缓坡上，北壁东壁这类陡面几乎是黑的。抖动让相邻面坡度不一，
 * 雪自然成块成条。
 *
 * 网格整体站在尖峰表面外 0.4～1.6（棱面微凹、剖面下凸，相邻两点的连线总在地面之上），
 * 最下一圈埋进林坡里。北面、东面山脚并进四周森林坡的地方，下面几圈本来就埋在林坡里，
 * 林坡盖住它们，交线就是林线。设计见 `docs/design/specs/金峰镜湖-场景设计.md` §4.4。
 */

/** 从下往上的圈（主峰相对谷底的高度；副峰按峰高等比缩）。上面加密，峰尖才不秃。 */
const RINGS = [16, 22, 28, 34, 40, 46, 51, 56, 61, 65.5, 69.5, 73, 76, 78.6, 80.8] as const
/** 每两条主棱之间的点数（含起点那条棱）。 */
const PER_FACE = 6

/** 一座峰自己的表面（主峰带西棱岩肩平台）。射线从峰尖出发只穿过它自己，等高线才单调。 */
function peakSurface(peak: PeakSpec): (x: number, z: number) => number {
  if (peak.id !== 'main') return (x, z) => peakPyramid(peak, x, z)
  return (x, z) => {
    const d = Math.hypot(x - HORN_SHOULDER.x, z - HORN_SHOULDER.z)
    const bench = d < 8 ? HORN_SHOULDER.height * (1 - THREE.MathUtils.smoothstep(d, 4.5, 8)) : 0
    return Math.max(peakPyramid(peak, x, z), bench)
  }
}

function apexOf(peak: PeakSpec) {
  const surface = peakSurface(peak)
  let best: { x: number; z: number; h: number } = { x: peak.x, z: peak.z, h: 0 }
  for (let dx = -8; dx <= 8; dx += 0.25)
    for (let dz = -8; dz <= 8; dz += 0.25) {
      const h = surface(peak.x + dx, peak.z + dz)
      if (h > best.h) best = { x: peak.x + dx, z: peak.z + dz, h }
    }
  return best
}

/** 主峰峰尖：地形最高点（峰尖向东偏过，不在 `HORN.x/z` 上）。 */
export const HORN_APEX = apexOf(HORN)

interface HornLattice {
  peak: PeakSpec
  rings: THREE.Vector3[][]
  apex: THREE.Vector3
}

function lattice(peak: PeakSpec): HornLattice {
  const surface = peakSurface(peak)
  const top = apexOf(peak)
  const scale = peak.tip / HORN.tip
  const contourRadius = (dx: number, dz: number, h: number) => {
    let lo = 0,
      hi = peak.radius * 1.4
    for (let k = 0; k < 28; k++) {
      const mid = (lo + hi) / 2
      if (surface(top.x + dx * mid, top.z + dz * mid) > h) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  }
  // 局部 u 轴在世界里的方位：dx = u·cos r，dz = −u·sin r。四条主棱各占一个方位。
  const base = Math.atan2(-Math.sin(peak.rotation), Math.cos(peak.rotation))
  const dirs: { angle: number; ridge: boolean }[] = []
  for (let q = 0; q < 4; q++)
    for (let k = 0; k < PER_FACE; k++) {
      const ridge = k === 0
      const jitter = ridge ? 0 : (seedUnit(q * 31 + k * 7 + 400 + peak.tip) - 0.5) * 0.45
      dirs.push({ angle: base + ((q + (k + jitter) / PER_FACE) * Math.PI) / 2, ridge })
    }
  const rings = RINGS.map((h0, j) =>
    dirs.map(({ angle, ridge }, i) => {
      const h = h0 * scale
      const dx = Math.cos(angle),
        dz = Math.sin(angle)
      const seed = j * 131 + i * 17 + peak.tip * 7
      const bottom = j === 0
      // 主棱上的点只往外站一点、几乎不抖，棱线才尖；棱间的点往外站得多一些、抖得大。
      // 抖动收小：棱面要是几块大平面，雪才连成一整片（抖大了每个三角形各朝一边，雪是碎的）。
      const out = bottom ? -1.2 : ridge ? 0.4 + 0.2 * seedUnit(seed) : 0.5 + 0.45 * seedUnit(seed)
      const lift = bottom || ridge ? 0 : (seedUnit(seed + 3) - 0.5) * 0.8 * scale
      const r = contourRadius(dx, dz, h) + out
      return new THREE.Vector3(top.x + dx * r, GROUND_Y + h + lift - (bottom ? 1.5 : 0), top.z + dz * r)
    }),
  )
  const apex = new THREE.Vector3(top.x, GROUND_Y + top.h + 0.4, top.z)
  return { peak, rings, apex }
}

let cached: HornLattice[] | null = null
function lattices(): HornLattice[] {
  return (cached ??= PEAKS.map(lattice))
}

/** 主峰网格的全部顶点（测试用：逐个检查没有陷进山体）；最后一个是峰尖。 */
export function hornLatticePoints(): THREE.Vector3[] {
  const { rings, apex } = lattices()[0]!
  return [...rings.flat(), apex]
}

/** 各峰网格的全部顶点与该峰自己的表面（测试用）。 */
export function peakLatticeChecks(): { peak: PeakSpec; points: THREE.Vector3[]; perRing: number }[] {
  return lattices().map(({ peak, rings, apex }) => ({
    peak,
    points: [...rings.flat(), apex],
    perRing: rings[0]!.length,
  }))
}

export function peakSurfaceAt(peak: PeakSpec, x: number, z: number): number {
  return peakSurface(peak)(x, z)
}

/** 概念图的尖峰是浅灰的大棱面。 */
const ROCK = new THREE.Color(0x6f6b66)
const ROCK_LIGHT = new THREE.Color(0x8d8780)
const FOREST = new THREE.Color(0x46603f)

const HORN_GLSL = /* glsl */ `
varying vec3 gpHorn;
float gpHornHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gpHornNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(gpHornHash(i), gpHornHash(i + vec2(1.0, 0.0)), u.x),
             mix(gpHornHash(i + vec2(0.0, 1.0)), gpHornHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`

export function createHornMesh(glow: AlpenglowUniforms) {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const colour = new THREE.Color()
  for (const { rings, apex, peak } of lattices()) {
    const base = positions.length / 3
    const perRing = rings[0]!.length
    rings.forEach((ring, j) =>
      ring.forEach((p, i) => {
        positions.push(p.x, p.y, p.z)
        colour
          .copy(ROCK)
          .lerp(ROCK_LIGHT, 0.5 * seedUnit(j * 53 + i * 11 + peak.tip))
          // 最下面两圈并进山裙的林色，不在山脚画出一道岩石裙边。
          .lerp(FOREST, 1 - THREE.MathUtils.smoothstep(j, 0.5, 2.2))
        colors.push(colour.r, colour.g, colour.b)
      }),
    )
    positions.push(apex.x, apex.y, apex.z)
    colors.push(ROCK.r, ROCK.g, ROCK.b)
    const apexIndex = base + rings.length * perRing
    for (let j = 0; j < rings.length - 1; j++)
      for (let i = 0; i < perRing; i++) {
        const a = base + j * perRing + i,
          b = base + j * perRing + ((i + 1) % perRing),
          c = a + perRing,
          d = b + perRing
        // 方位角逆时针递增、圈往上：(a, c, b) 的法线朝外。
        if ((i + j) % 2) indices.push(a, c, b, b, c, d)
        else indices.push(a, c, d, a, d, b)
      }
    const top = base + (rings.length - 1) * perRing
    for (let i = 0; i < perRing; i++)
      indices.push(top + i, apexIndex, top + ((i + 1) % perRing))
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    flatShading: true,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 gpHorn;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ngpHorn = (modelMatrix * vec4(position, 1.0)).xyz;',
      )
    shader.fragmentShader =
      HORN_GLSL +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        // 小火车往东钻进尖峰西南脚的隧道；洞口前是一道路堑，山体网格在这里让开一个槽，
        // 露出地形里挖好的槽壁（见 \`cuttingCeiling\`）。
        ${tunnelCutGlsl('gpHorn', ['east'])}
        {
          vec2 rel = gpHorn.xz - vec2(${EAST.portal[0].toFixed(3)}, ${EAST.portal[1].toFixed(3)});
          float along = dot(rel, vec2(${EAST.inward[0].toFixed(4)}, ${EAST.inward[1].toFixed(4)}));
          float across = abs(dot(rel, vec2(${(-EAST.inward[1]).toFixed(4)}, ${EAST.inward[0].toFixed(4)})));
          float wall = ${CUTTING_HALF_WIDTH.toFixed(2)} + max(0.0, gpHorn.y - ${RAIL_Y.toFixed(2)}) * 0.55 + 0.8;
          if (along < 0.0 && along > ${(-CUTTING_LENGTH).toFixed(1)} && across < wall) discard;
        }
        vec3 faceN = normalize(cross(dFdx(gpHorn), dFdy(gpHorn)));
        // 雪线起伏 ±5；雪线以上，缓一点的岩面挂雪、陡面露岩。
        float snowline = ${GROUND_Y + 36}.0 + 10.0 * (gpHornNoise(gpHorn.xz * 0.05) - 0.5);
        float high = smoothstep(snowline - 3.0, snowline + 3.0, gpHorn.y);
        float gentle = smoothstep(0.42, 0.52, faceN.y + 0.12 * (gpHornNoise(gpHorn.xz * 0.21 + gpHorn.y * 0.1) - 0.5));
        // 雪槽：从峰尖往下放射的一道道窄条（按绕峰尖的方位取噪声），长短不一、越往下越断。
        vec2 fromApex = gpHorn.xz - vec2(${HORN_APEX.x.toFixed(2)}, ${HORN_APEX.z.toFixed(2)});
        float bearing = atan(fromApex.y, fromApex.x);
        float couloir = smoothstep(0.66, 0.78, gpHornNoise(vec2(bearing * 6.0, gpHorn.y * 0.03)));
        couloir *= smoothstep(0.35, 0.6, gpHornNoise(vec2(bearing * 3.0 + 5.0, gpHorn.y * 0.09)));
        // 东坡大雪坡（概念图：主峰右侧斜挂一大片雪）：朝东、不太陡的面整片挂雪。
        float eastField = smoothstep(0.05, 0.3, faceN.x) * smoothstep(0.22, 0.4, faceN.y);
        float snow = high * max(max(gentle, couloir), eastField);
        // 雪面带一点冷蓝与明暗，免得一片死白；岩面上细碎的浅色岩层。
        vec3 snowColour = vec3(0.95, 0.97, 1.0) * (0.96 + 0.05 * gpHornNoise(gpHorn.xz * 0.4));
        float strata = smoothstep(0.62, 0.7, gpHornNoise(vec2(gpHorn.y * 0.55, (gpHorn.x + gpHorn.z) * 0.08)));
        diffuseColor.rgb *= 1.0 + 0.18 * strata * (1.0 - snow);
        diffuseColor.rgb = mix(diffuseColor.rgb, snowColour, snow);`,
      )
    patchAlpenglow(shader, glow, 'gpHorn.y')
  }
  material.customProgramCacheKey = () => 'golden-horn-v1'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.name = '尖峰 · 岩面与雪'
  return { mesh, geometry, material }
}

/** 旗云：峰尖背风一侧拖出的一缕云（马特洪峰最有名的画面之一）。 */
const BANNER_PUFFS = [
  { along: 3, drop: 0.5, side: 0, width: 9, height: 5 },
  { along: 9, drop: 1.6, side: 1.2, width: 12, height: 6 },
  { along: 15.5, drop: 2.8, side: -0.8, width: 14, height: 6.5 },
  { along: 22, drop: 4.2, side: 1.5, width: 15, height: 7 },
  { along: 29, drop: 5.6, side: -0.5, width: 14, height: 6 },
] as const
/** 风从西南吹来，旗云往东北拖。 */
const WIND = new THREE.Vector3(0.86, 0, -0.5).normalize()

export function createBannerCloud(root: THREE.Object3D) {
  const texture = createMistTexture()
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  })
  // 朝向相机的面片（同 `shared/softMist`）。
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `vec4 mvPosition = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
      mvPosition.xy += position.xy * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
      gl_Position = projectionMatrix * mvPosition;`,
    )
  }
  material.customProgramCacheKey = () => 'golden-banner-cloud-v1'
  const geometry = new THREE.PlaneGeometry(1, 1)
  const mesh = new THREE.InstancedMesh(geometry, material, BANNER_PUFFS.length)
  mesh.name = '旗云'
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  mesh.userData.skipShadow = true
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  root.add(mesh)

  const summit = new THREE.Vector3(HORN_APEX.x, GROUND_Y + HORN_APEX.h - 1, HORN_APEX.z)
  const side = new THREE.Vector3(-WIND.z, 0, WIND.x)
  const matrix = new THREE.Matrix4(),
    position = new THREE.Vector3(),
    scale = new THREE.Vector3(),
    rotation = new THREE.Quaternion()
  const day = new THREE.Color(0xf6f8fb),
    night = new THREE.Color(0x3a4a5e),
    warm = new THREE.Color()

  return {
    mesh,
    update(time: number, ambient: WorldAmbient) {
      // 晴天白天才有；雨天被整片云吞掉，雾天读不出形状。
      const presence =
        THREE.MathUtils.smoothstep(ambient.daylight, 0.02, 0.25) *
        (1 - ambient.rain) *
        (1 - ambient.fog * 0.85)
      mesh.visible = presence > 0.01
      if (!mesh.visible) return
      // 旗云在峰尖高度，傍晚和峰尖一起被日照线染色。
      const glow = alpenglowAt(ambient)
      warm.setRGB(1, 0.62 - 0.12 * glow.hue, 0.45 + 0.1 * glow.hue)
      material.color
        .copy(night)
        .lerp(day, THREE.MathUtils.smoothstep(ambient.daylight, 0.05, 0.5))
        .lerp(warm, glow.strength * 0.8)
      material.opacity = 0.62 * presence
      BANNER_PUFFS.forEach((puff, i) => {
        // 顺风缓缓拉长、回缩，各团相位错开。
        const phase = time * 0.07 + i * 1.3
        const along = puff.along * (1 + 0.12 * Math.sin(phase))
        position
          .copy(summit)
          .addScaledVector(WIND, along)
          .addScaledVector(side, puff.side + Math.sin(phase * 0.8) * 0.6)
        position.y -= puff.drop
        const breathe = 1 + 0.08 * Math.sin(phase * 1.4 + 0.5)
        scale.set(puff.width * breathe, puff.height * breathe, 1)
        mesh.setMatrixAt(i, matrix.compose(position, rotation, scale))
      })
      mesh.instanceMatrix.needsUpdate = true
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
      texture.dispose()
    },
  }
}
