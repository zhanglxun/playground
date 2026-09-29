import * as THREE from 'three'
import { buildBoat } from '../coralCove/coveAssets'
import { createCoveFloatingProps } from '../coralCove/coveFloatingProps'
import { createCoveWaterEffects } from '../coralCove/coveWaterEffects'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { JADE_TURTLE_PATHS, jadeTurtlePose } from './jadePeakEcology'
import { jadePeakHeight } from './jadePeakTerrain'

/** Shallow, open water: visible from the cottage/overwater side, clear of the bridge and the boat loop. */
export const JADE_BOAT_SCALE = 2.6
export const JADE_BUOYS = [
  [107, 14],
  [121, 48],
  [128, -86],
] as const

/**
 * 东侧外海的一圈巡航：从水屋的外海一侧擦过（净距约 18），两次越过东礁环（最浅 -1.26，
 * 放大后的船底吃水约 0.47）。水屋栈桥横穿了潟湖，所以不能绕岛内圈。
 *
 * **速度按船身长度对齐珊瑚秘湾**，不是按世界单位：秘湾的船是 1 倍、每秒 1.4～2.3 个
 * 船身单位；这里船放大 2.6 倍，世界速度要跟着乘 2.6，否则尾浪、船头浪和旗子都会按
 * "几乎没动"去演——旧巡航圈只有秘湾的三分之一快，旗子一直垂着。
 */
// 2026-09-28 管理员要求挪到默认镜头的画面右侧（世界 −z 方向）：原中心 (176, −32) 的北段贴着
// 弯曲的东岸。画面右方对应世界 (−0.63, −0.77)（按默认镜头下已知点反推）；中心沿它挪到 (140, −170)，落在画面右下的外海、水上摩托与拖曳伞的外海远足弧线之外，净距水屋、浮桥与潟湖浮标都留足。
const LOOP = { x: 140, z: -170, rx: 34, rz: 58, omega: 0.094 }

export function jadeBoatPose(time: number) {
  const angle = time * LOOP.omega
  const x = LOOP.x + Math.cos(angle) * LOOP.rx
  const z = LOOP.z + Math.sin(angle) * LOOP.rz
  const dx = -Math.sin(angle) * LOOP.rx * LOOP.omega
  const dz = Math.cos(angle) * LOOP.rz * LOOP.omega
  return { x, z, heading: Math.atan2(dx, dz), speed: Math.hypot(dx, dz) }
}

export function buildJadeFloatingLife(ctx: LowPolyModelContext, root: THREE.Group) {
  const floating = createCoveFloatingProps(ctx, {
    origins: JADE_BUOYS.map(([x, z]) => [x, 0, z]),
    scale: 3,
  })
  floating.root.name = '潟湖航道 · 漂浮浮标'
  root.add(floating.root)

  const boat = new THREE.Group()
  boat.name = '潟湖巡游小艇 · 秘湾同款'
  boat.scale.setScalar(JADE_BOAT_SCALE)
  root.add(boat)
  const updateFlag = buildBoat(ctx, boat)
  // 尾浪 + 船头浪 + 飞沫整套用秘湾的实现，按船的缩放放大。
  const effects = createCoveWaterEffects(ctx, root, {
    heightAt: jadePeakHeight,
    scale: JADE_BOAT_SCALE,
  })

  // A soft shadow on the sampled seabed makes the clear-water gap legible even
  // when the camera-following directional shadow atlas excludes the far lagoon.
  const plane = ctx.geometry(new THREE.PlaneGeometry(1, 1))
  plane.rotateX(-Math.PI / 2)
  const shadowMaterial = ctx.material(
    new THREE.MeshBasicMaterial({
      color: 0x153c41,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  )
  shadowMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec2 jadeShadowUv;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\njadeShadowUv=uv;',
    )
    shader.fragmentShader = 'varying vec2 jadeShadowUv;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\nfloat r=length((jadeShadowUv-.5)*2.); diffuseColor.a*=1.-smoothstep(.3,1.,r);',
    )
  }
  shadowMaterial.customProgramCacheKey = () => 'jade-floating-depth-shadow-v1'
  const shadows = new THREE.InstancedMesh(
    plane,
    shadowMaterial,
    JADE_BUOYS.length + JADE_TURTLE_PATHS.length + 1,
  )
  shadows.name = '漂浮物 · 海床柔影'
  shadows.frustumCulled = false
  shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  shadows.renderOrder = 2
  root.add(shadows)

  const matrix = new THREE.Matrix4()
  const position = new THREE.Vector3()
  const scale = new THREE.Vector3()
  const rotation = new THREE.Quaternion()

  const putShadow = (index: number, x: number, z: number, sx: number, sz: number) => {
    const depth = -jadePeakHeight(x, z)
    const sxPos = x + depth * 0.34
    const szPos = z + depth * 0.24
    position.set(sxPos, jadePeakHeight(sxPos, szPos) + 0.055, szPos)
    // 深水里投影离船身太远，读成一块脱节的暗斑；真实水体里也早散射没了。
    const fade = 1 - THREE.MathUtils.smoothstep(depth, 4.5, 8)
    scale.set((sx + depth * 0.25) * fade, 1, (sz + depth * 0.25) * fade)
    shadows.setMatrixAt(index, matrix.compose(position, rotation, scale))
  }

  return (elapsed: number) => {
    const time = Number.isFinite(elapsed) ? elapsed : 0
    floating.update(time)
    const pose = jadeBoatPose(time)
    // 起伏、横摇、纵摇和秘湾同一套相位；幅度是船身尺度里的量，所以随缩放放大。
    boat.position.set(pose.x, 0.045 + Math.sin(time * 1.7) * 0.025 * JADE_BOAT_SCALE, pose.z)
    boat.rotation.set(Math.sin(time) * 0.02, pose.heading, Math.sin(time * 0.8) * 0.025)
    // 旗子读的是船身尺度的速度：世界速度 / 缩放，才和秘湾同一种飘法。
    updateFlag(time, pose.speed / JADE_BOAT_SCALE, pose.heading)
    effects.update(time, pose)

    JADE_BUOYS.forEach(([x, z], i) => putShadow(i, x, z, 3.7, 3.7))
    JADE_TURTLE_PATHS.forEach((_, i) => {
      const turtle = jadeTurtlePose(time, i)
      putShadow(JADE_BUOYS.length + i, turtle.x, turtle.z, 4.6, 5.2)
    })
    putShadow(JADE_BUOYS.length + JADE_TURTLE_PATHS.length, pose.x, pose.z, 5.2, 8.1)
    shadows.instanceMatrix.needsUpdate = true
  }
}
