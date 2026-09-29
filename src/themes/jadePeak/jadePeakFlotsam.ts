import * as THREE from 'three'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { jadeFlotsamKit } from './jadePeakFlora'
import { JADE_MOTU_SITES } from './jadePeakMotu'
import { jadePeakHeight } from './jadePeakTerrain'

/**
 * 潟湖里的漂浮椰子与棕榈叶（0.6.1 P5-4）。
 *
 * 翡翠孤峰已有旗标浮标和漂流瓶（`jadePeakFloatingLife`）；这里补"有来处的漂浮物"：
 * 椰子和椰叶是从**沙洲上的椰树**掉下来、被水带到附近的，所以围着各沙洲放，而不是随手撒在
 * 潟湖里——这样场景里的东西彼此有因果。
 *
 * 一簇 = 一个合并几何（两颗椰子 + 一片叶），所有簇共用**一个实例化批次**，材质复用椰树的烘焙材质。
 */

export interface FlotsamSite {
  /** 漂移中心。 */
  x: number
  z: number
  /** 漂移半径（x / z 方向）。 */
  driftX: number
  driftZ: number
  phase: number
  scale: number
}

const CLUSTERS_PER_MOTU = 2
/** 漂移中心离水的最浅深度：整圈漂移都要在这个深度之下。 */
const MIN_WATER_DEPTH = 0.35

function hash(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

/** 每个沙洲两簇：从沙洲边缘往外推到实际的水里，整圈漂移都不擦沙。确定性。 */
export function jadeFlotsamSites(heightAt: (x: number, z: number) => number): FlotsamSite[] {
  const sites: FlotsamSite[] = []
  for (const [index, motu] of JADE_MOTU_SITES.entries())
    for (let k = 0; k < CLUSTERS_PER_MOTU; k++) {
      const seed = index * 53 + k * 19.7
      // 沙洲的"下游"：两簇分居沙洲两侧，方向随沙洲错开。
      const angle = index * 1.9 + k * Math.PI * 0.9 + hash(seed) * 0.5
      const driftX = 2.6
      const driftZ = 1.9
      let distance = Math.max(motu.rx, motu.rz) * 1.25 + 3
      let x = motu.x + Math.cos(angle) * distance
      let z = motu.z + Math.sin(angle) * distance
      // 推到整圈漂移范围都够深的水里。
      for (let attempt = 0; attempt < 12; attempt++) {
        if (isClearWater(heightAt, x, z, driftX, driftZ)) break
        distance += 1.5
        x = motu.x + Math.cos(angle) * distance
        z = motu.z + Math.sin(angle) * distance
      }
      sites.push({
        x,
        z,
        driftX,
        driftZ,
        phase: hash(seed + 3.3) * Math.PI * 2,
        scale: 1.5 + hash(seed + 5.1) * 0.5,
      })
    }
  return sites
}

function isClearWater(
  heightAt: (x: number, z: number) => number,
  x: number,
  z: number,
  driftX: number,
  driftZ: number,
): boolean {
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2
    if (heightAt(x + Math.cos(a) * driftX, z + Math.sin(a) * driftZ) > -MIN_WATER_DEPTH)
      return false
  }
  return heightAt(x, z) <= -MIN_WATER_DEPTH
}

/** 一个簇在 `time` 时刻的位姿。 */
export function jadeFlotsamPose(site: FlotsamSite, time: number) {
  const a = time * 0.06 + site.phase
  return {
    x: site.x + Math.cos(a) * site.driftX,
    z: site.z + Math.sin(a * 0.83) * site.driftZ,
    yaw: site.phase + time * 0.035,
    bob: Math.sin(time * 0.9 + site.phase * 2) * 0.03,
    pitch: Math.sin(time * 0.7 + site.phase) * 0.06,
    roll: Math.cos(time * 0.6 + site.phase * 1.7) * 0.05,
  }
}

/** 建漂浮物；返回逐帧更新函数。 */
export function buildJadeFlotsam(
  ctx: LowPolyModelContext,
  root: THREE.Group,
): (time: number) => void {
  const sites = jadeFlotsamSites(jadePeakHeight)
  const { geometry, material } = jadeFlotsamKit(ctx)
  const mesh = new THREE.InstancedMesh(geometry, material, sites.length)
  mesh.name = '潟湖 · 漂浮椰子与棕榈叶'
  mesh.frustumCulled = false
  mesh.castShadow = false
  mesh.receiveShadow = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  root.add(mesh)
  const matrix = new THREE.Matrix4()
  const position = new THREE.Vector3()
  const scale = new THREE.Vector3()
  const rotation = new THREE.Quaternion()
  const euler = new THREE.Euler()
  return (time: number) => {
    sites.forEach((site, i) => {
      const pose = jadeFlotsamPose(site, time)
      position.set(pose.x, 0.02 + pose.bob, pose.z)
      euler.set(pose.pitch, pose.yaw, pose.roll)
      rotation.setFromEuler(euler)
      scale.setScalar(site.scale)
      mesh.setMatrixAt(i, matrix.compose(position, rotation, scale))
    })
    mesh.instanceMatrix.needsUpdate = true
  }
}
