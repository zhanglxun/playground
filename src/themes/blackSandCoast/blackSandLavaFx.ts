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
 * 游戏没有辉光后处理，所以"发光"靠三样：细流用不受光照的材质直接给亮色；海面橙光用加法混合；
 * 白汽的下半截按夜色染橙（被熔岩从下面照亮）。
 */

/** 三条细流在三角洲上的方位（相对中心）与起点深度。 */
const RIVULETS = [
  { offset: -0.045, start: 0.85, width: 0.5, wander: 0.016, freq: 5.5 },
  { offset: 0.0, start: 1.0, width: 0.7, wander: 0.014, freq: 8 },
  { offset: 0.042, start: 0.65, width: 0.45, wander: 0.015, freq: 4 },
] as const

function toWorld(angle: number, shapedR: number): [number, number] {
  const r = shapedR * lobe(angle)
  return [Math.cos(angle) * r, Math.sin(angle) * r]
}

export interface RivuletPath {
  points: Array<[number, number, number]>
  width: number
  /** 入海点（世界 x, z）。 */
  mouth: [number, number]
}

/** 细流的路径：从内陆蜿蜒到低崖边，顺着崖面挂下去，止于水面。 */
export function rivuletPaths(): RivuletPath[] {
  return RIVULETS.map((rivulet, index) => {
    const points: Array<[number, number, number]> = []
    const steps = 70
    let mouth: [number, number] = [0, 0]
    for (let k = 0; k <= steps; k++) {
      const t = k / steps
      const angle =
        LAVA.angle +
        rivulet.offset +
        rivulet.wander * Math.sin(t * rivulet.freq + index * 2.1) +
        0.01 * Math.sin(t * 17 + index * 3)
      const frame = { edge: coastEdgeAt(angle), shore: shoreAt(angle) }
      const outer = lavaOuter(angle, frame)
      const begin = frame.edge - LAVA.inland * 0.6 * rivulet.start
      const r = THREE.MathUtils.lerp(begin, outer + 0.4, t)
      const [x, z] = toWorld(angle, r)
      const h = blackSandHeight(x, z)
      if (h < -0.15) {
        mouth = [x, z]
        break
      }
      points.push([x, Math.max(h, 0) + 0.07, z])
      mouth = [x, z]
    }
    return { points, width: rivulet.width, mouth }
  })
}

function ribbonGeometry(path: RivuletPath): THREE.BufferGeometry {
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
    // 越到崖边越宽（挂下崖面时摊开），宽度沿线还有起伏。
    const t = i / (n - 1)
    const w = path.width * (0.7 + 0.5 * t) * (0.85 + 0.15 * Math.sin(along * 0.9))
    positions.push(p[0] - dz * w, p[1], p[2] + dx * w, p[0] + dz * w, p[1], p[2] - dx * w)
    uvs.push(along, 0, along, 1)
    if (i < n - 1) {
      const a = i * 2
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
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
        hot = mix(hot, vec3(1.0, 0.86, 0.38), smoothstep(0.7, 1.0, heat) * lvGlow * 0.8);
        // 白天：暗红带黑壳（太阳底下熔岩不显亮）；夜里：亮橙到黄。
        // 白天黑壳更多、颜色压暗（太阳底下熔岩是暗红的，不是一条亮橙胶带）。
        diffuseColor.rgb = mix(hot * mix(1.0, 0.25, crust), hot, lvGlow) * mix(0.38, 1.5, lvGlow);
        diffuseColor.a = smoothstep(0.0, 0.35, 1.0 - across);`,
      )
  }
  material.customProgramCacheKey = () => 'black-sand-lava-rivulet-v1'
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
}

/**
 * 白汽：朝向镜头的软边面片，一个实例化批次。每团从源头冒出、上升、变大、淡出，
 * 顺风（离岸方向）飘一点。固定数量循环，不是粒子系统。
 */
function createSteam(sources: readonly SteamSource[], glow: { value: number }) {
  const total = sources.reduce((sum, s) => sum + s.count, 0)
  const geometry = new THREE.PlaneGeometry(1, 1)
  const puff = new THREE.InstancedBufferAttribute(new Float32Array(total * 2), 2)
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
      'attribute vec2 puff; varying vec2 vPuff;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        /* glsl */ `vPuff = puff;
        // 面片永远正对镜头：只取实例的位置与缩放，旋转丢掉。
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mvPosition.xy += position.xy * length(instanceMatrix[0].xyz);
        gl_Position = projectionMatrix * mvPosition;`,
      )
    shader.fragmentShader =
      'uniform float lvGlow; varying vec2 vPuff;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        // 下半截被熔岩照成橙色，越往上越冷白；白天几乎纯白。
        vec3 warm = vec3(1.0, 0.55, 0.3);
        diffuseColor.rgb = mix(vec3(0.94, 0.95, 0.96), warm, vPuff.y * lvGlow) * mix(1.0, 0.55, lvGlow * (1.0 - vPuff.y));
        diffuseColor.a *= vPuff.x;`,
      )
  }
  material.customProgramCacheKey = () => 'black-sand-steam-v1'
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
        // 顺风：离岸方向（以岛心为原点往外）。
        const out = Math.hypot(source.x, source.z) || 1
        const drift = phase * source.rise * 0.45
        position.set(
          source.x + (source.x / out) * drift + Math.sin(phase * 5 + seed) * 0.8,
          source.base + phase * source.rise,
          source.z + (source.z / out) * drift + Math.cos(phase * 4 + seed) * 0.8,
        )
        const size = source.spread * (0.35 + phase * 0.9) * (0.85 + 0.3 * seedUnit(seed + 1))
        scale.set(size, size, size)
        matrix.compose(position, identity, scale)
        mesh.setMatrixAt(index, matrix)
        const alpha =
          THREE.MathUtils.smoothstep(phase, 0, 0.12) *
          (1 - THREE.MathUtils.smoothstep(phase, 0.55, 1)) *
          0.6
        puff.setXY(index, alpha, source.lit ? Math.max(0, 1 - phase * 1.6) : 0)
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
function createWaterGlow(mouths: ReadonlyArray<[number, number]>, glow: { value: number }) {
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
    mesh.scale.set(22, 1, 15)
    mesh.renderOrder = 5
    group.add(mesh)
  }
  return {
    group,
    update(time: number) {
      material.opacity =
        glow.value * (0.42 + 0.07 * Math.sin(time * 2.3) + 0.04 * Math.sin(time * 5.1))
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
        spread: 9,
        life: 7,
        count: 12,
        lit: true,
      })),
      // 火山口一缕：细、慢、高，白天也看得见。
      {
        x: VOLCANO.x,
        z: VOLCANO.z,
        base: 3 + VOLCANO.height - VOLCANO.crater * 0.6,
        rise: 18,
        spread: 8,
        life: 11,
        count: 12,
        lit: false,
      },
    ],
    glow,
  )
  group.add(steam.mesh)
  const water = createWaterGlow(mouths, glow)
  group.add(water.group)
  return {
    group,
    /** 熔岩地裂缝发光共用这个强度（地表着色器读它）。 */
    glow,
    /** `night` 0～1，由世界读 `worldAmbient.daylight` 换算。 */
    update(time: number, night: number) {
      glow.value = night
      steam.update(time)
      water.update(time)
    },
    dispose() {
      ribbons.forEach((g) => g.dispose())
      cliffGeometry.dispose()
      cliffMaterial.dispose()
      material.dispose()
      steam.dispose()
      water.dispose()
    },
  }
}
