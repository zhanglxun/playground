import * as THREE from 'three'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import {
  buildSoftMist,
  mistPresence,
  readWorldAmbient,
  type MistPuff,
  type WorldAmbient,
} from '../shared/softMist'
import { seedUnit as hash } from '../shared/proceduralMath'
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

/** 世界读取的环境快照（共用件 `shared/softMist` 的别名，保持翡翠孤峰的旧名可用）。 */
export type JadeAmbient = WorldAmbient

export const readJadeAmbient = readWorldAmbient

/** 雾的浓度（0～1）：清晨为主，黄昏一缕，雾/雨天气另算，取最大。 */
export const jadeMistPresence = mistPresence

/** 雾团最浓时的不透明度。正交俯视下叠得多，宁淡勿厚：要透出山形和沟谷。 */
export const JADE_MIST_MAX_OPACITY = 0.46

export type { MistPuff }

const COTTAGE = JADE_PEAK_LANDMARKS.find((p) => p.id === 'jade-mountain-cottage')!.position
/** 普通雾团离小舍的最小距离；再近就盖住小舍了。 */
export const COTTAGE_MIST_CLEARANCE = 14
const PUFF_COUNT = 34
const WISP_COUNT = 3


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

/** 建雾；返回逐帧更新函数。贴图、材质、几何登记进 `ctx`，随世界统一释放。 */
export function buildJadeMist(ctx: LowPolyModelContext, root: THREE.Group): (time: number) => void {
  const mist = buildSoftMist(root, {
    name: '山腰晨雾',
    puffs: jadeMistPuffs(),
    maxOpacity: JADE_MIST_MAX_OPACITY,
  })
  const material = mist.mesh.material as THREE.MeshBasicMaterial
  ctx.geometries.add(mist.mesh.geometry)
  ctx.materials.add(material)
  if (material.map) ctx.textures.add(material.map)
  return mist.update
}
