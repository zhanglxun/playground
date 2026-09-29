import * as THREE from 'three'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { JADE_PEAK_LANDMARKS } from './jadePeakLandmarks'
import { GROUND_Y, JADE_SUMMIT, jadeMountainSurface } from './jadePeakTerrain'

/**
 * 山腰晨雾——「山岚小舍」脚下的山终于有了岚。
 *
 * **为什么不是 `scene.fog`**：本游戏是正交相机，雾按深度算，画面里几乎没有深度差，
 * 开了也只是整屏蒙一层灰。所以做成**贴着山腰的软边雾团**：一批朝向相机的半透明面片，
 * 聚在 B1 刻出的侵蚀沟里（冷湿空气顺沟谷积聚，也是真实的雾带位置）。
 *
 * - **一个实例化批次、一个材质**；贴图用 `DataTexture` 现算，不依赖 canvas（单测在 node 里跑）。
 * - **时段与天气门控**：清晨最浓、正午淡出、夜间不显示；雾天气整日出现，雨天中等。
 *   环境信息由 `SceneManager` 每帧写进 `world.root.userData.worldAmbient`
 *   （与 `coveDaylight` 同一条接缝），世界自己不认识天气系统。
 * - **不遮小舍**：普通雾团离小舍 ≥ 14；小舍背后另放几缕贴地的薄雾，把主题名字兑现。
 */

/** 世界读取的环境快照。缺省（预览、画廊）等价于无雾的正午。 */
export interface JadeAmbient {
  /** 0～1，0 与 1 是午夜。 */
  dayFraction: number
  /** 0～1，连续昼夜亮度。 */
  daylight: number
  /** 0～1，雾天气强度（含切换渐变）。 */
  fog: number
  /** 0～1，雨天气强度（含切换渐变）。 */
  rain: number
}

const NOON: JadeAmbient = { dayFraction: 0.5, daylight: 1, fog: 0, rain: 0 }

export function readJadeAmbient(root: THREE.Object3D): JadeAmbient {
  const ambient = root.userData.worldAmbient as Partial<JadeAmbient> | undefined
  if (!ambient) return NOON
  return {
    dayFraction: Number.isFinite(ambient.dayFraction) ? ambient.dayFraction! : NOON.dayFraction,
    daylight: Number.isFinite(ambient.daylight) ? ambient.daylight! : NOON.daylight,
    fog: Number.isFinite(ambient.fog) ? ambient.fog! : 0,
    rain: Number.isFinite(ambient.rain) ? ambient.rain! : 0,
  }
}

/** 雾的浓度（0～1）：清晨为主，黄昏一缕，雾/雨天气另算，取最大。 */
export function jadeMistPresence(ambient: JadeAmbient): number {
  const hour = ambient.dayFraction * 24
  const morning =
    THREE.MathUtils.smoothstep(hour, 4.5, 6.5) * (1 - THREE.MathUtils.smoothstep(hour, 8.5, 10.5))
  const dusk =
    0.3 *
    THREE.MathUtils.smoothstep(hour, 16.5, 18) *
    (1 - THREE.MathUtils.smoothstep(hour, 19, 20.5))
  return THREE.MathUtils.clamp(Math.max(morning, dusk, ambient.fog * 0.9, ambient.rain * 0.5), 0, 1)
}

/** 雾团最浓时的不透明度。正交俯视下叠得多，宁淡勿厚：要透出山形和沟谷。 */
export const JADE_MIST_MAX_OPACITY = 0.46

export interface MistPuff {
  x: number
  y: number
  z: number
  width: number
  height: number
  seed: number
  /** 小舍背后的薄雾：更小更贴地。 */
  wisp: boolean
}

const COTTAGE = JADE_PEAK_LANDMARKS.find((p) => p.id === 'jade-mountain-cottage')!.position
/** 普通雾团离小舍的最小距离；再近就盖住小舍了。 */
export const COTTAGE_MIST_CLEARANCE = 14
const PUFF_COUNT = 34
const WISP_COUNT = 3

function hash(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

/**
 * 确定性布点：山腰（地面之上 7～30）、沟谷里（`valley > 0.35`），朝默认镜头的一侧多放，
 * 背面留 25% 免得画面外全是白做的。
 */
export function jadeMistPuffs(): MistPuff[] {
  const puffs: MistPuff[] = []
  // 默认镜头自 (+x, −z) 看向岛心。
  const cameraX = 235 - 15
  const cameraZ = -170 + 15
  const cameraLength = Math.hypot(cameraX, cameraZ)
  for (let attempt = 0; attempt < 6000 && puffs.length < PUFF_COUNT; attempt++) {
    const seed = attempt * 7.31 + 91
    const angle = hash(seed) * Math.PI * 2
    const rs = 12 + hash(seed + 1.7) * 28
    const x = JADE_SUMMIT[0] + Math.cos(angle) * rs
    const z = JADE_SUMMIT[2] + Math.sin(angle) * rs
    const surface = jadeMountainSurface(x, z)
    if (surface.height < GROUND_Y + 7 || surface.height > GROUND_Y + 30) continue
    if (surface.valley < 0.35) continue
    if (Math.hypot(x - COTTAGE[0], z - COTTAGE[2]) < COTTAGE_MIST_CLEARANCE) continue
    const towardCamera = (Math.cos(angle) * cameraX + Math.sin(angle) * cameraZ) / cameraLength
    if (towardCamera < -0.2 && hash(seed + 5.5) > 0.25) continue
    // 不与已有的雾团叠在一起：读成一整块就不是"一缕一缕"了。
    if (puffs.some((p) => Math.hypot(p.x - x, p.z - z) < 6)) continue
    puffs.push({
      x,
      y: surface.height + 2.4 + hash(seed + 3.1) * 1.6,
      z,
      width: 10 + hash(seed + 2.3) * 9,
      height: 4.5 + hash(seed + 4.1) * 3,
      seed,
      wisp: false,
    })
  }
  // 小舍背后（朝山的一侧）几缕贴地薄雾。
  const toSummit = Math.atan2(JADE_SUMMIT[2] - COTTAGE[2], JADE_SUMMIT[0] - COTTAGE[0])
  for (let i = 0; i < WISP_COUNT; i++) {
    const distance = 16 + i * 4.5
    const swing = (i - 1) * 0.42
    const x = COTTAGE[0] + Math.cos(toSummit + swing) * distance
    const z = COTTAGE[2] + Math.sin(toSummit + swing) * distance
    const surface = jadeMountainSurface(x, z)
    puffs.push({
      x,
      y: surface.height + 1.6,
      z,
      width: 8 + i * 1.5,
      height: 3.2,
      seed: 500 + i * 11,
      wisp: true,
    })
  }
  return puffs
}

/** 软边圆团的 alpha 贴图：中心实、边缘按 1.8 次方收，叠一点低频起伏免得是标准圆。 */
function createMistTexture(size = 64): THREE.DataTexture {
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

/** 建雾；返回逐帧更新函数。 */
export function buildJadeMist(ctx: LowPolyModelContext, root: THREE.Group): (time: number) => void {
  const puffs = jadeMistPuffs()
  const texture = createMistTexture()
  ctx.textures.add(texture)
  const material = ctx.material(
    new THREE.MeshBasicMaterial({
      map: texture,
      color: DAY_TINT,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    }),
  )
  // 朝向相机的面片：取实例中心变换到视图空间，再在视图平面里按实例缩放展开。
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `vec4 mvPosition = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
      mvPosition.xy += position.xy * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
      gl_Position = projectionMatrix * mvPosition;`,
    )
  }
  material.customProgramCacheKey = () => 'jade-mist-billboard-v1'
  const geometry = ctx.geometry(new THREE.PlaneGeometry(1, 1))
  const mesh = new THREE.InstancedMesh(geometry, material, puffs.length)
  mesh.name = '山腰晨雾'
  mesh.frustumCulled = false
  mesh.renderOrder = 3
  mesh.visible = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  root.add(mesh)

  const matrix = new THREE.Matrix4()
  const position = new THREE.Vector3()
  const scale = new THREE.Vector3()
  const rotation = new THREE.Quaternion()
  const tint = new THREE.Color()

  return (time: number) => {
    const ambient = readJadeAmbient(root)
    const presence = jadeMistPresence(ambient)
    mesh.visible = presence > 0.01
    if (!mesh.visible) return
    // 夜里雾不能是发光的白：无光照材质，只能靠颜色随昼夜压暗。
    tint.copy(NIGHT_TINT).lerp(DAY_TINT, THREE.MathUtils.smoothstep(ambient.daylight, 0.15, 0.7))
    material.color.copy(tint)
    material.opacity = presence * JADE_MIST_MAX_OPACITY
    puffs.forEach((puff, i) => {
      // 缓慢漂移与"呼吸"：相位按 seed 错开，整片雾不同步。
      const drift = time * 0.05 + puff.seed
      position.set(
        puff.x + Math.sin(drift) * 2.2,
        puff.y + Math.sin(drift * 0.7 + 1.3) * 0.5,
        puff.z + Math.cos(drift * 0.8) * 1.8,
      )
      const breathe = 1 + Math.sin(drift * 1.3 + 0.4) * 0.06
      scale.set(puff.width * breathe, puff.height * breathe, 1)
      mesh.setMatrixAt(i, matrix.compose(position, rotation, scale))
    })
    mesh.instanceMatrix.needsUpdate = true
  }
}
