import * as THREE from 'three'

import { seedUnit } from '../shared/proceduralMath'
import { columnGeometry, voronoiColumns, type Column } from './blackSandHeadland'
import { LAVA, lavaFactor, lavaOuter } from './blackSandLava'
import {
  VOLCANO,
  blackSandHeight,
  blackSandSurfaceHeight,
  coastEdgeAt,
  lobe,
  shapedRadius,
  shoreAt,
} from './blackSandTerrain'

/**
 * 熔岩入海的动态部分：发光细流、入海白汽、海面橙光；顺带火山口一缕白汽。
 *
 * **只有一套实现，昼夜交给光照系统**：亮度读 `worldAmbient.daylight`（`SceneManager` 每帧写进
 * 世界根节点），白天细流是暗红带黑壳、白汽为主，入夜细流变亮、海面映出橙光——不分三套做。
 *
 * 发光靠三样：细流用不受光照的材质直接给亮色（夜里写到 HDR，交给本主题的泛光后处理晕开，
 * 见 `WorldRuntime.glow`）；海面橙光用加法混合；白汽的下半截按夜色染橙（被熔岩从下面照亮）。
 */

/**
 * 细流的源头（相对三角洲中心的方位、从苔原外缘往内的深度比例）与粗细。
 * 第二条在半路分一个叉。
 */
const RIVULETS = [
  { offset: -0.07, start: 0.8, width: 0.78, seed: 3.1 },
  { offset: 0.0, start: 1.0, width: 1.1, seed: 7.7, branchAt: 0.5 },
  { offset: 0.055, start: 0.6, width: 0.66, seed: 12.4 },
] as const

/** 一维值噪声（-1..1）。细流的转向、粗细都用它——正弦蜿蜒太规整，读成几条并排的波浪线。 */
function noise1(s: number, seed: number): number {
  const i = Math.floor(s),
    f = s - i
  const u = f * f * (3 - 2 * f)
  return (
    (seedUnit(i * 12.9898 + seed) * 2 - 1) * (1 - u) +
    (seedUnit((i + 1) * 12.9898 + seed) * 2 - 1) * u
  )
}

function toWorld(angle: number, shapedR: number): [number, number] {
  const r = shapedR * lobe(angle)
  return [Math.cos(angle) * r, Math.sin(angle) * r]
}

export interface RivuletPath {
  points: Array<[number, number, number]>
  /** 每个点的半宽。 */
  widths: number[]
  /** 入海点（世界 x, z）。 */
  mouth: [number, number]
}

/**
 * 顺着往外的大方向"走"出一条细流：每一步按两档一维噪声左右偏转（不是正弦），离三角洲中线
 * 太远就往回拉；宽窄沿线按噪声变化，偶尔摊成一小汪。走到水面以下就是入海点。
 */
function walkRivulet(
  start: [number, number],
  heading: number,
  width: number,
  seed: number,
  maxSteps = 260,
): RivuletPath {
  const step = 0.45
  const points: Array<[number, number, number]> = []
  const widths: number[] = []
  let [x, z] = start
  let dir = heading
  let mouth: [number, number] = [x, z]
  for (let k = 0; k < maxSteps; k++) {
    const s = k * step
    const outward = Math.atan2(z, x)
    let lateral = outward - LAVA.angle
    lateral = Math.atan2(Math.sin(lateral), Math.cos(lateral))
    const turn = 1.1 * noise1(s * 0.09, seed) + 0.5 * noise1(s * 0.31, seed + 7)
    const pull = -THREE.MathUtils.clamp(lateral / (LAVA.halfSpan * 0.6), -1, 1) * 0.9
    const target = outward + turn + pull
    dir += Math.atan2(Math.sin(target - dir), Math.cos(target - dir)) * 0.22
    x += Math.cos(dir) * step
    z += Math.sin(dir) * step
    const h = blackSandHeight(x, z)
    mouth = [x, z]
    if (h < -0.15) break
    points.push([x, Math.max(h, 0) + 0.07, z])
    const pool = THREE.MathUtils.smoothstep(noise1(s * 0.06, seed + 11), 0.45, 0.8)
    widths.push(width * (0.65 + 0.35 * (noise1(s * 0.14, seed + 3) + 1)) * (1 + 0.8 * pool))
  }
  return { points, widths, mouth }
}

/** 细流的路径：从内陆走到低崖边，顺着崖面挂下去，止于水面。第二条半路分叉。 */
export function rivuletPaths(): RivuletPath[] {
  const paths: RivuletPath[] = []
  for (const rivulet of RIVULETS) {
    const angle = LAVA.angle + rivulet.offset
    const start = toWorld(angle, coastEdgeAt(angle) - LAVA.inland * 0.6 * rivulet.start)
    const path = walkRivulet(start, angle, rivulet.width, rivulet.seed)
    paths.push(path)
    if ('branchAt' in rivulet) {
      const at = Math.floor(path.points.length * rivulet.branchAt)
      const [bx, , bz] = path.points[at]!
      const [px, , pz] = path.points[at - 1]!
      paths.push(
        walkRivulet(
          [bx, bz],
          Math.atan2(bz - pz, bx - px) - 0.6,
          rivulet.width * 0.6,
          rivulet.seed + 20,
        ),
      )
    }
  }
  return paths
}

function ribbonGeometry(path: RivuletPath, widthScale = 1): THREE.BufferGeometry {
  const positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = []
  let along = 0
  const n = path.points.length
  for (let i = 0; i < n; i++) {
    const p = path.points[i]!
    const prev = path.points[Math.max(0, i - 1)]!,
      next = path.points[Math.min(n - 1, i + 1)]!
    if (i > 0) along += Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2])
    let dx = next[0] - prev[0],
      dz = next[2] - prev[2]
    const len = Math.hypot(dx, dz) || 1
    dx /= len
    dz /= len
    // 两头收尖：源头从地缝里渗出来，不是一刀切开的。
    const taper = THREE.MathUtils.smoothstep(i, 0, 6)
    const w = path.widths[i]! * widthScale * taper
    for (const across of [-1, 0, 1]) {
      const x = p[0] + dz * w * across,
        z = p[2] - dx * w * across
      const y =
        Math.max(0, blackSandHeight(x, z)) + 0.085 + (across === 0 && widthScale === 1 ? 0.12 : 0)
      positions.push(x, y, z)
      uvs.push(along, (across + 1) / 2)
    }
    if (i < n - 1) {
      const a = i * 3
      indices.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return geometry
}

const GLSL_NOISE = /* glsl */ `
float lvHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float lvNoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(lvHash(i), lvHash(i + vec2(1, 0)), u.x), mix(lvHash(i + vec2(0, 1)), lvHash(i + vec2(1, 1)), u.x), u.y);
}
`

function rivuletMaterial(
  clock: { value: number },
  glow: { value: number },
): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.lvTime = clock
    shader.uniforms.lvGlow = glow
    shader.vertexShader =
      'varying vec2 lvUv;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlvUv = uv;')
    shader.fragmentShader =
      'uniform float lvTime; uniform float lvGlow; varying vec2 lvUv;\n' +
      GLSL_NOISE +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        // 沿流向滚动：u 是沿线的世界距离，往下游流。
        float flow = lvUv.x - lvTime * 0.55;
        float across = abs(lvUv.y - 0.5) * 2.0;
        float core = 1.0 - smoothstep(0.15, 1.0, across);
        // 黑壳：顺流漂的暗色碎片，把亮色打碎（概念图里细流不是一根匀亮的橙线）。
        float crust = smoothstep(0.5, 0.72, lvNoise(vec2(flow * 0.7, lvUv.y * 2.5)) * 0.7 + lvNoise(vec2(flow * 2.1, lvUv.y * 5.0)) * 0.3);
        float heat = core * (1.0 - crust * 0.85);
        vec3 hot = mix(vec3(0.42, 0.06, 0.02), vec3(1.0, 0.42, 0.06), smoothstep(0.1, 0.6, heat));
        hot = mix(hot, vec3(1.0, 0.86, 0.38), smoothstep(0.7, 1.0, heat) * 0.8);
        // 白天：一股浓稠的亮橙熔岩，表面漂着顺流的黑壳碎片，两侧边缘冷成黑红——
        // 用户要"明显的岩浆流入大海、粗一些"，不是黑带里透一条细缝（2026-10-15）。
        // 着色器里是线性色：0.012 ≈ sRGB 的 #1c1b1b，和熔岩地一样黑。
        float molten = smoothstep(0.25, 0.65, heat);
        vec3 day = mix(vec3(0.012, 0.011, 0.011), vec3(0.28, 0.04, 0.015), smoothstep(0.0, 0.25, heat));
        day = mix(day, hot * 1.05, molten);
        // 夜里写到 HDR（约 3.6 倍）：泛光后处理据此把细流晕成一道发光的河，不再是一根发亮的绳子。
        diffuseColor.rgb = mix(day, hot * 3.6, lvGlow);
        diffuseColor.a = smoothstep(0.0, 0.35, 1.0 - across);`,
      )
  }
  material.customProgramCacheKey = () => 'black-sand-lava-rivulet-v8'
  return material
}

/**
 * 细流的光晕：同一条路径、三倍宽的一条加法混合带，横向高斯衰减，夜里才亮。
 * 游戏没有辉光后处理，这一层就是"发光柔边"——没有它，夜里的细流是几条硬边的亮线。
 */
function haloMaterial(clock: { value: number }, glow: { value: number }): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({
    color: 0xff6a1a,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.lvTime = clock
    shader.uniforms.lvGlow = glow
    shader.vertexShader =
      'varying vec2 lvUv;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlvUv = uv;')
    shader.fragmentShader =
      'uniform float lvTime; uniform float lvGlow; varying vec2 lvUv;\n' +
      GLSL_NOISE +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        float across = (lvUv.y - 0.5) * 2.0;
        float falloff = exp(-across * across * 4.5);
        float flicker = 0.8 + 0.2 * lvNoise(vec2(lvUv.x * 0.4 - lvTime * 0.8, 3.0));
        // 泛光已经负责晕开亮芯；这一层只剩"两侧黑岩被映红"，所以比 10-15 的 0.42 低。
        diffuseColor.a = falloff * flicker * lvGlow * 0.3;`,
      )
  }
  material.customProgramCacheKey = () => 'black-sand-lava-halo-v2'
  return material
}

/** 软边圆团贴图（白汽、海面光晕共用）。在 node 里也能建，不依赖 canvas。 */
function softBlobTexture(size = 64, noisy = true): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size - 0.5,
        v = (y + 0.5) / size - 0.5
      const r = Math.hypot(u, v) * 2
      const wobble = noisy ? 0.12 * Math.sin(Math.atan2(v, u) * 5 + r * 6) : 0
      const a = Math.max(0, 1 - THREE.MathUtils.smoothstep(r, 0.25 + wobble, 1)) ** 1.4
      const k = (y * size + x) * 4
      data[k] = data[k + 1] = data[k + 2] = 255
      data[k + 3] = Math.round(a * 255)
    }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

interface SteamSource {
  x: number
  z: number
  /** 底部高度、上升高度、最大半径、寿命（秒）、每个源的团数。 */
  base: number
  rise: number
  spread: number
  life: number
  count: number
  /** 是否被熔岩从下面照亮。 */
  lit: boolean
  /**
   * 火山口烟柱（而不是入海白汽）：更浓、顶部向下风铺开；颜色按高度走——夜里近火口黄橙、
   * 往上砖红、再往上紫灰（被熔岩从下面托亮）；白天是灰，不是白。
   */
  plume?: boolean
}

/**
 * 白汽：朝向镜头的软边面片，一个实例化批次。每团从源头冒出、上升、变大、淡出，
 * 顺风（离岸方向）飘一点。固定数量循环，不是粒子系统。
 */
function createSteam(sources: readonly SteamSource[], glow: { value: number }) {
  const total = sources.reduce((sum, s) => sum + s.count, 0)
  const geometry = new THREE.PlaneGeometry(1, 1)
  const puff = new THREE.InstancedBufferAttribute(new Float32Array(total * 3), 3)
  puff.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('puff', puff)
  const texture = softBlobTexture()
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.lvGlow = glow
    shader.vertexShader =
      'attribute vec3 puff; varying vec3 vPuff;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        /* glsl */ `vPuff = puff;
        // 面片永远正对镜头：只取实例的位置与缩放，旋转丢掉。
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mvPosition.xy += position.xy * length(instanceMatrix[0].xyz);
        gl_Position = projectionMatrix * mvPosition;`,
      )
    shader.fragmentShader =
      'uniform float lvGlow; varying vec3 vPuff;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        if (vPuff.z < 0.5) {
          // 入海白汽：下半截被熔岩照成橙色，越往上越冷白；白天几乎纯白。
          vec3 warm = vec3(1.0, 0.55, 0.3);
          diffuseColor.rgb = mix(vec3(0.94, 0.95, 0.96), warm, vPuff.y * lvGlow) * mix(1.0, 0.55, lvGlow * (1.0 - vPuff.y));
        } else {
          // 火山口烟柱（2026-12-16，参照喷发夜照：近火口几乎是黄，往外橙、砖红，最后是透着紫的灰）。
          // vPuff.y 是这团烟升了多高（0 火口 … 1 顶），白天是一柱深浅不一的灰。
          float h = vPuff.y;
          vec3 night = mix(vec3(2.4, 1.05, 0.28), vec3(1.25, 0.3, 0.07), smoothstep(0.0, 0.16, h));
          night = mix(night, vec3(0.32, 0.1, 0.07), smoothstep(0.14, 0.42, h));
          night = mix(night, vec3(0.11, 0.095, 0.13), smoothstep(0.38, 0.85, h));
          vec3 day = mix(vec3(0.42, 0.4, 0.4), vec3(0.74, 0.73, 0.72), smoothstep(0.0, 0.7, h));
          // 烟团内部的明暗：贴图上半亮、下半暗，读成一团团鼓起的菜花边。
          day *= 0.85 + 0.3 * vMapUv.y;
          diffuseColor.rgb = mix(day, night, lvGlow);
        }
        diffuseColor.a *= vPuff.x;`,
      )
  }
  material.customProgramCacheKey = () => 'black-sand-steam-v2'
  const mesh = new THREE.InstancedMesh(geometry, material, total)
  mesh.frustumCulled = false
  mesh.renderOrder = 6
  mesh.name = '白汽'
  const matrix = new THREE.Matrix4(),
    position = new THREE.Vector3(),
    scale = new THREE.Vector3(),
    identity = new THREE.Quaternion()
  const update = (time: number) => {
    let index = 0
    for (const [s, source] of sources.entries())
      for (let k = 0; k < source.count; k++) {
        const seed = s * 31.7 + k * 7.3
        const phase = (time / source.life + k / source.count + seedUnit(seed) * 0.13) % 1
        // 顺风：离岸方向（以岛心为原点往外）。烟柱越高被风吹得越斜（顶部向一侧铺开）。
        const out = Math.hypot(source.x, source.z) || 1
        const drift = source.plume
          ? phase * phase * source.rise * 0.75 + (seedUnit(seed + 2) - 0.5) * source.spread * 0.5 * phase
          : phase * source.rise * 0.45
        position.set(
          source.x + (source.x / out) * drift + Math.sin(phase * 5 + seed) * 0.8,
          source.base + phase * source.rise,
          source.z + (source.z / out) * drift + Math.cos(phase * 4 + seed) * 0.8,
        )
        // 烟柱：底窄顶宽（顶部是底部的几倍宽），团的大小更参差，叠出菜花边。
        const size = source.plume
          ? source.spread * (0.3 + phase * 1.5) * (0.65 + 0.7 * seedUnit(seed + 1))
          : source.spread * (0.35 + phase * 0.9) * (0.85 + 0.3 * seedUnit(seed + 1))
        scale.set(size, size, size)
        matrix.compose(position, identity, scale)
        mesh.setMatrixAt(index, matrix)
        const alpha =
          THREE.MathUtils.smoothstep(phase, 0, 0.12) *
          (1 - THREE.MathUtils.smoothstep(phase, 0.45, 1)) *
          (source.plume ? 0.62 : 0.46)
        if (source.plume) puff.setXYZ(index, alpha, phase, 1)
        else puff.setXYZ(index, alpha, source.lit ? Math.max(0, 1 - phase * 1.6) : 0, 0)
        index++
      }
    mesh.instanceMatrix.needsUpdate = true
    puff.needsUpdate = true
  }
  return {
    mesh,
    update,
    dispose() {
      geometry.dispose()
      material.dispose()
      texture.dispose()
    },
  }
}

/** 海面橙光：入海点外一片加法混合的光晕，随浪轻轻闪。夜里才显。 */
function createWaterGlow(
  mouths: ReadonlyArray<[number, number]>,
  glow: { value: number },
  clock: { value: number },
) {
  const texture = softBlobTexture(64, false)
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    color: 0xff6a1c,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.lvTime = clock
    shader.vertexShader =
      'varying vec2 reflectionUv;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nreflectionUv = uv;',
      )
    shader.fragmentShader =
      'uniform float lvTime; varying vec2 reflectionUv;\n' +
      GLSL_NOISE +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      vec2 q = reflectionUv;
      // 倒影是顺着离岸方向拉长的一道道亮纹（水面波纹把光拉长），不是碎点：
      // u 沿离岸方向（低频），v 横向（高频），整体向外渐弱、向两侧渐弱。
      float waviness = lvNoise(vec2(q.x * 7.0 - lvTime * 0.12, q.y * 6.0));
      float streaks = lvNoise(vec2(q.x * 9.0 - lvTime * 0.3, q.y * 34.0 + waviness * 2.2));
      float streak = smoothstep(0.42, 0.78, streaks);
      float along = exp(-pow((q.x - 0.22) / 0.42, 2.0));
      float across = exp(-pow((q.y - 0.5) / 0.3, 2.0));
      float shimmer = 0.55 + 0.45 * lvNoise(vec2(q.x * 21.0 - lvTime * 0.5, q.y * 9.0));
      diffuseColor.a *= (0.05 * along + streak * shimmer * 0.95) * along * across * 1.15;`,
      )
  }
  material.customProgramCacheKey = () => 'black-sand-water-reflection-v4'
  const geometry = new THREE.PlaneGeometry(1, 1)
  geometry.rotateX(-Math.PI / 2)
  const group = new THREE.Group()
  group.name = '海面橙光'
  for (const [x, z] of mouths) {
    const mesh = new THREE.Mesh(geometry, material)
    const out = Math.hypot(x, z) || 1
    // 光晕中心往海里挪一点，拉长成顺着离岸方向的椭圆。
    mesh.position.set(x + (x / out) * 3, 0.06, z + (z / out) * 3)
    mesh.rotation.y = -Math.atan2(z, x)
    mesh.scale.set(34, 1, 15)
    mesh.renderOrder = 5
    group.add(mesh)
  }
  return {
    group,
    update(time: number) {
      material.opacity =
        glow.value * (0.65 + 0.07 * Math.sin(time * 2.3) + 0.04 * Math.sin(time * 5.1))
      group.visible = material.opacity > 0.01
    },
    dispose() {
      geometry.dispose()
      material.dispose()
      texture.dispose()
    },
  }
}

/**
 * 三角洲外缘的低崖：同一套 Voronoi 柱，矮、黑、台阶小。细流经过的地方空出来，
 * 熔岩从柱缝里挂下去入海（概念图里低崖也是一块块柱体）。
 */
export function lavaCliffColumns(paths: readonly RivuletPath[]): Column[] {
  const bounds = { minX: 80, maxX: 140, minZ: -12, maxZ: 40 }
  const cells = voronoiColumns(bounds, 1.6, 9.1, (x, z) => {
    const angle = Math.atan2(z, x)
    const r = shapedRadius(x, z)
    const frame = { edge: coastEdgeAt(angle), shore: shoreAt(angle) }
    if (lavaFactor(angle, r, frame) < 0.25 || r < lavaOuter(angle, frame) - 3.4) return false
    // 给细流让路。
    return paths.every((path) =>
      path.points.every(([px, , pz]) => Math.hypot(px - x, pz - z) > 1.25),
    )
  })
  const columns: Column[] = []
  for (const { site, outline, seed } of cells) {
    const surface = blackSandSurfaceHeight(site[0], site[1])
    if (surface < -0.4) continue
    columns.push({
      outline,
      centre: site,
      top: Math.round(surface / 0.35) * 0.35 + (seedUnit(seed) - 0.5) * 0.2,
      base: -3,
      cap: seedUnit(seed + 1) < 0.4 ? 1 : 0,
      tilt: [0.15 * (seedUnit(seed + 2) - 0.5), 0.15 * (seedUnit(seed + 3) - 0.5)],
      moss: 0,
      tone: 0.42,
    })
  }
  return columns
}

export function createBlackSandLava(clock: { value: number }) {
  const glow = { value: 0 }
  const group = new THREE.Group()
  group.name = '熔岩入海 · 细流、白汽与海面橙光'
  const paths = rivuletPaths()
  const material = rivuletMaterial(clock, glow)
  const ribbons = paths.map((path) => ribbonGeometry(path))
  for (const geometry of ribbons) {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = '熔岩细流'
    mesh.renderOrder = 4
    group.add(mesh)
  }
  const halo = haloMaterial(clock, glow)
  const halos = paths.map((path) => ribbonGeometry(path, 3.4))
  for (const geometry of halos) {
    const mesh = new THREE.Mesh(geometry, halo)
    mesh.name = '熔岩细流光晕'
    mesh.renderOrder = 5
    group.add(mesh)
  }
  const cliffGeometry = columnGeometry(lavaCliffColumns(paths))
  const cliffMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.9,
  })
  const cliff = new THREE.Mesh(cliffGeometry, cliffMaterial)
  cliff.name = '熔岩三角洲低崖'
  cliff.castShadow = true
  cliff.receiveShadow = true
  group.add(cliff)
  const mouths = paths.map((path) => path.mouth)
  const steam = createSteam(
    [
      ...mouths.map(([x, z]) => ({
        x,
        z,
        base: 0.3,
        rise: 17,
        spread: 8.5,
        life: 8,
        count: 16,
        lit: true,
      })),
      // 火山口烟柱：熔岩湖上翻起来的一大柱，粗、高、慢；夜里被熔岩从下面托成黄橙 → 砖红 → 紫灰。
      {
        x: VOLCANO.x,
        z: VOLCANO.z,
        base: 3 + VOLCANO.height - VOLCANO.crater * 0.4,
        rise: 40,
        spread: 15,
        life: 14,
        count: 40,
        lit: true,
        plume: true,
      },
    ],
    glow,
  )
  group.add(steam.mesh)
  const water = createWaterGlow(mouths, glow, clock)
  group.add(water.group)
  // 入海口的炽热光斑：熔岩撞上海水的那一点最亮，向四周衰减（夜里才显）。
  const hotTexture = softBlobTexture(64, false)
  const hotMaterial = new THREE.MeshBasicMaterial({
    map: hotTexture,
    // HDR：熔岩撞上海水那一点是全岛最亮的地方之一，泛光据此晕开。
    color: new THREE.Color(0xff7a22).multiplyScalar(2.2),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  })
  const hotGeometry = new THREE.PlaneGeometry(1, 1)
  hotGeometry.rotateX(-Math.PI / 2)
  const hotSpots = new THREE.Group()
  hotSpots.name = '入海口光斑'
  for (const [x, z] of mouths) {
    const spot = new THREE.Mesh(hotGeometry, hotMaterial)
    spot.position.set(x, 0.5, z)
    spot.scale.set(8, 1, 8)
    spot.renderOrder = 6
    hotSpots.add(spot)
  }
  group.add(hotSpots)
  const lights = [mouths[0]!, mouths[mouths.length - 1]!].map(([x, z]) => {
    const light = new THREE.PointLight(0xff762e, 0, 22, 2)
    light.position.set(x - 2, 4, z)
    group.add(light)
    return light
  })
  return {
    group,
    /** 熔岩地裂缝发光共用这个强度（地表着色器读它）。 */
    glow,
    /** `night` 0～1，由世界读 `worldAmbient.daylight` 换算。 */
    update(time: number, night: number) {
      glow.value = night
      for (const light of lights) light.intensity = night * 120
      steam.update(time)
      water.update(time)
      hotMaterial.opacity = night * (0.42 + 0.08 * Math.sin(time * 3.1) + 0.06 * Math.sin(time * 7.3))
      hotSpots.visible = hotMaterial.opacity > 0.01
    },
    dispose() {
      ribbons.forEach((g) => g.dispose())
      halos.forEach((g) => g.dispose())
      halo.dispose()
      cliffGeometry.dispose()
      cliffMaterial.dispose()
      material.dispose()
      steam.dispose()
      water.dispose()
      hotGeometry.dispose()
      hotMaterial.dispose()
      hotTexture.dispose()
    },
  }
}
