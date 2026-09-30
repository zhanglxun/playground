import * as THREE from 'three'

import { seedUnit } from './proceduralMath'

/**
 * 软边雾团与云影——从翡翠孤峰的晨雾抽出来的共用件。
 *
 * **为什么不是 `scene.fog`**：本游戏是正交相机，雾按深度算，画面里几乎没有深度差，
 * 开了也只是整屏蒙一层灰。所以做成**贴着地形的软边雾团**：一批朝向相机的半透明面片，
 * 聚在地形自己的低洼处（沟谷、湖面、峡湾——冷湿空气积聚的真实位置）。
 *
 * - **一个实例化批次、一个材质**；贴图用 `DataTexture` 现算，不依赖 canvas（单测在 node 里跑）。
 * - **时段与天气门控**：环境信息由 `SceneManager` 每帧写进 `world.root.userData.worldAmbient`，
 *   世界自己不认识天气系统。缺省（预览、画廊）等价于无雾的正午。
 * - **布点跟地形走**：这里只提供 {@link scatterMistPuffs} 的通用拒绝采样，
 *   "哪里算低洼"由各主题传入的 `accept` 回答，不把任何主题的高度场写进共用件。
 */

/** 世界读取的环境快照。 */
export interface WorldAmbient {
  /** 0～1，0 与 1 是午夜。 */
  dayFraction: number
  /** 0～1，连续昼夜亮度。 */
  daylight: number
  /** 0～1，雾天气强度（含切换渐变）。 */
  fog: number
  /** 0～1，雨天气强度（含切换渐变）。 */
  rain: number
}

const NOON: WorldAmbient = { dayFraction: 0.5, daylight: 1, fog: 0, rain: 0 }

export function readWorldAmbient(root: THREE.Object3D): WorldAmbient {
  const ambient = root.userData.worldAmbient as Partial<WorldAmbient> | undefined
  if (!ambient) return NOON
  return {
    dayFraction: Number.isFinite(ambient.dayFraction) ? ambient.dayFraction! : NOON.dayFraction,
    daylight: Number.isFinite(ambient.daylight) ? ambient.daylight! : NOON.daylight,
    fog: Number.isFinite(ambient.fog) ? ambient.fog! : 0,
    rain: Number.isFinite(ambient.rain) ? ambient.rain! : 0,
  }
}

/** 雾的浓度（0～1）：清晨为主，黄昏一缕，雾/雨天气另算，取最大。 */
export function mistPresence(ambient: WorldAmbient): number {
  const hour = ambient.dayFraction * 24
  const morning =
    THREE.MathUtils.smoothstep(hour, 4.5, 6.5) * (1 - THREE.MathUtils.smoothstep(hour, 8.5, 10.5))
  const dusk =
    0.3 *
    THREE.MathUtils.smoothstep(hour, 16.5, 18) *
    (1 - THREE.MathUtils.smoothstep(hour, 19, 20.5))
  return THREE.MathUtils.clamp(Math.max(morning, dusk, ambient.fog * 0.9, ambient.rain * 0.5), 0, 1)
}

/**
 * 云影的浓度（0～1）：白天才有，云影需要阳光；雾、雨天满天是云，没有清晰的影，逐渐淡出。
 */
export function cloudShadowPresence(ambient: WorldAmbient): number {
  const sun = THREE.MathUtils.smoothstep(ambient.daylight, 0.35, 0.8)
  const overcast = Math.max(ambient.fog, ambient.rain)
  return THREE.MathUtils.clamp(sun * (1 - overcast), 0, 1)
}

export interface MistPuff {
  x: number
  y: number
  z: number
  width: number
  height: number
  seed: number
  /** 贴地的薄雾：更小更贴地。 */
  wisp: boolean
}

export interface ScatterOptions {
  /** 布点范围：以 (x, z) 为中心的矩形，半宽 / 半深。 */
  area: { x: number; z: number; halfX: number; halfZ: number }
  count: number
  /** 采样点在哪里算低洼、允许起雾；返回地表高度，不接受则返回 `undefined`。 */
  surfaceAt: (x: number, z: number) => number | undefined
  /** 雾团中心高出地表多少。 */
  lift?: number
  width?: readonly [number, number]
  height?: readonly [number, number]
  /** 两个雾团中心的最小间距：读成一整块就不是"一缕一缕"了。 */
  spacing?: number
  seedBase?: number
  /** 额外的拒绝条件（避开地标、朝向镜头的取舍等）。 */
  reject?: (x: number, z: number, seed: number) => boolean
  wisp?: boolean
}

/** 确定性拒绝采样：同样的参数永远得到同样的雾团。 */
export function scatterMistPuffs(options: ScatterOptions): MistPuff[] {
  const {
    area,
    count,
    surfaceAt,
    lift = 2.4,
    width = [10, 19],
    height = [4.5, 7.5],
    spacing = 6,
    seedBase = 91,
    reject,
    wisp = false,
  } = options
  const puffs: MistPuff[] = []
  for (let attempt = 0; attempt < count * 220 && puffs.length < count; attempt++) {
    const seed = attempt * 7.31 + seedBase
    const x = area.x + (seedUnit(seed) * 2 - 1) * area.halfX
    const z = area.z + (seedUnit(seed + 1.7) * 2 - 1) * area.halfZ
    const surface = surfaceAt(x, z)
    if (surface === undefined) continue
    if (reject?.(x, z, seed)) continue
    if (puffs.some((p) => Math.hypot(p.x - x, p.z - z) < spacing)) continue
    puffs.push({
      x,
      y: surface + lift + seedUnit(seed + 3.1) * lift * 0.6,
      z,
      width: width[0] + seedUnit(seed + 2.3) * (width[1] - width[0]),
      height: height[0] + seedUnit(seed + 4.1) * (height[1] - height[0]),
      seed,
      wisp,
    })
  }
  return puffs
}

/** 软边圆团的 alpha 贴图：中心实、边缘按 1.8 次方收，叠一点低频起伏免得是标准圆。 */
export function createMistTexture(size = 64): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4)
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const u = (i + 0.5) / size - 0.5
      const v = (j + 0.5) / size - 0.5
      const angle = Math.atan2(v, u)
      const edge =
        0.5 * (0.86 + 0.09 * Math.sin(angle * 3 + 0.6) + 0.05 * Math.sin(angle * 5 - 1.1))
      const r = Math.min(1, Math.hypot(u, v) / edge)
      const alpha = Math.pow(1 - r, 1.8)
      const k = (j * size + i) * 4
      data[k] = 255
      data[k + 1] = 255
      data[k + 2] = 255
      data[k + 3] = Math.round(alpha * 255)
    }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

const DAY_TINT = new THREE.Color(0xf1f6f3)
const NIGHT_TINT = new THREE.Color(0x394a5c)

export interface SoftMistOptions {
  name: string
  puffs: readonly MistPuff[]
  /** 雾团最浓时的不透明度。正交俯视下叠得多，宁淡勿厚：要透出山形和沟谷。 */
  maxOpacity: number
  /** 漂移幅度倍数，1 为翡翠孤峰的基准。 */
  drift?: number
}

export interface SoftMist {
  mesh: THREE.InstancedMesh
  /** 逐帧更新。 */
  update: (time: number) => void
  /** 释放几何、材质、贴图。 */
  dispose: () => void
}

/** 建雾。调用方负责在世界销毁时调用 `dispose`（或把资源登记进自己的上下文）。 */
export function buildSoftMist(root: THREE.Object3D, options: SoftMistOptions): SoftMist {
  const { puffs, maxOpacity, drift: driftScale = 1 } = options
  const texture = createMistTexture()
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    color: DAY_TINT,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  })
  // 朝向相机的面片：取实例中心变换到视图空间，再在视图平面里按实例缩放展开。
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `vec4 mvPosition = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
      mvPosition.xy += position.xy * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
      gl_Position = projectionMatrix * mvPosition;`,
    )
  }
  material.customProgramCacheKey = () => 'soft-mist-billboard-v1'
  const geometry = new THREE.PlaneGeometry(1, 1)
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, puffs.length))
  mesh.count = puffs.length
  mesh.name = options.name
  mesh.frustumCulled = false
  mesh.renderOrder = 3
  mesh.visible = false
  mesh.userData.skipShadow = true
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  root.add(mesh)

  const matrix = new THREE.Matrix4()
  const position = new THREE.Vector3()
  const scale = new THREE.Vector3()
  const rotation = new THREE.Quaternion()
  const tint = new THREE.Color()

  return {
    mesh,
    update(time: number) {
      const ambient = readWorldAmbient(root)
      const presence = mistPresence(ambient)
      mesh.visible = presence > 0.01 && puffs.length > 0
      if (!mesh.visible) return
      // 夜里雾不能是发光的白：无光照材质，只能靠颜色随昼夜压暗。
      tint.copy(NIGHT_TINT).lerp(DAY_TINT, THREE.MathUtils.smoothstep(ambient.daylight, 0.15, 0.7))
      material.color.copy(tint)
      material.opacity = presence * maxOpacity
      puffs.forEach((puff, i) => {
        // 缓慢漂移与"呼吸"：相位按 seed 错开，整片雾不同步。
        const phase = time * 0.05 + puff.seed
        position.set(
          puff.x + Math.sin(phase) * 2.2 * driftScale,
          puff.y + Math.sin(phase * 0.7 + 1.3) * 0.5,
          puff.z + Math.cos(phase * 0.8) * 1.8 * driftScale,
        )
        const breathe = 1 + Math.sin(phase * 1.3 + 0.4) * 0.06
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

export interface CloudShadow {
  x: number
  z: number
  /** 沿风向的长度与垂直风向的宽度。 */
  length: number
  width: number
  seed: number
}

export interface CloudShadowOptions {
  name: string
  /** 云影漂过的矩形范围（世界坐标）；漂出一端从另一端回来，永不消失。 */
  area: { minX: number; maxX: number; minZ: number; maxZ: number }
  /** 贴在哪个高度上。要略高于最高的地表，才不会被丘陵盖住。 */
  y: number
  shadows: readonly CloudShadow[]
  /** 风向（世界 xz 平面单位向量）与速度（每游戏秒走多少世界单位）。 */
  wind: readonly [number, number]
  speed: number
  maxOpacity: number
}

export interface CloudShadows {
  mesh: THREE.InstancedMesh
  update: (time: number) => void
  dispose: () => void
}

/** 确定性云影布点。 */
export function scatterCloudShadows(
  area: CloudShadowOptions['area'],
  count: number,
  seedBase = 17,
): CloudShadow[] {
  const shadows: CloudShadow[] = []
  for (let i = 0; i < count; i++) {
    const seed = i * 5.17 + seedBase
    shadows.push({
      x: area.minX + seedUnit(seed) * (area.maxX - area.minX),
      z: area.minZ + seedUnit(seed + 1.3) * (area.maxZ - area.minZ),
      length: 34 + seedUnit(seed + 2.1) * 34,
      width: 18 + seedUnit(seed + 3.7) * 18,
      seed,
    })
  }
  return shadows
}

/**
 * 云影：贴地的大片软边暗斑，顺着风缓慢漂过地面。
 * 正交俯视下没有深度线索，云影是"天上有云、云在动"最便宜的证据，也让大片平原有了明暗起伏。
 */
export function buildCloudShadows(root: THREE.Object3D, options: CloudShadowOptions): CloudShadows {
  const { area, shadows, wind, speed, maxOpacity } = options
  const texture = createMistTexture()
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    color: 0x1c2b3a,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  const geometry = new THREE.PlaneGeometry(1, 1)
  geometry.rotateX(-Math.PI / 2)
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, shadows.length))
  mesh.count = shadows.length
  mesh.name = options.name
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  mesh.visible = false
  mesh.userData.skipShadow = true
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  root.add(mesh)

  const spanX = area.maxX - area.minX
  const spanZ = area.maxZ - area.minZ
  const heading = Math.atan2(wind[0], wind[1])
  const matrix = new THREE.Matrix4()
  const position = new THREE.Vector3()
  const scale = new THREE.Vector3()
  const rotation = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)

  return {
    mesh,
    update(time: number) {
      const presence = cloudShadowPresence(readWorldAmbient(root))
      mesh.visible = presence > 0.01 && shadows.length > 0
      if (!mesh.visible) return
      material.opacity = presence * maxOpacity
      shadows.forEach((shadow, i) => {
        const travelled = time * speed
        const x =
          area.minX +
          THREE.MathUtils.euclideanModulo(shadow.x - area.minX + wind[0] * travelled, spanX)
        const z =
          area.minZ +
          THREE.MathUtils.euclideanModulo(shadow.z - area.minZ + wind[1] * travelled, spanZ)
        position.set(x, options.y, z)
        rotation.setFromAxisAngle(up, heading)
        // 沿风向拉长：先按局部 z（风向）伸展，再由旋转对齐到风向。
        scale.set(shadow.width, 1, shadow.length)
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
