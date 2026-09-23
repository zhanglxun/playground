import * as THREE from 'three'
import { buildBoat } from '../coralCove/coveAssets'
import { createCoveFloatingProps } from '../coralCove/coveFloatingProps'
import { CoveWakeHistory } from '../coralCove/coveWaterEffects'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { JADE_TURTLE_PATHS, jadeTurtlePose } from './jadePeakEcology'
import { jadePeakHeight } from './jadePeakTerrain'

/** Shallow, open water: visible from the cottage/overwater side, clear of the bridge. */
export const JADE_BUOYS = [
  [107, 14],
  [121, 48],
  [133, -66],
] as const

/** A compact patrol in the eastern lagoon, clear of the waterhouses and reef edge. */
export function jadeBoatPose(time: number) {
  const angle = time * 0.07
  const x = 135 + Math.cos(angle) * 14
  const z = -25 + Math.sin(angle) * 27
  const dx = -Math.sin(angle) * 14 * 0.07
  const dz = Math.cos(angle) * 27 * 0.07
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
  boat.scale.setScalar(2.6)
  root.add(boat)
  const updateFlag = buildBoat(ctx, boat)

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

  const foamMaterial = ctx.material(
    new THREE.MeshBasicMaterial({
      color: 0xe6f4ec,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  )
  const foamDisk = ctx.geometry(new THREE.CircleGeometry(1, 7))
  foamDisk.rotateX(-Math.PI / 2)
  const wake = new THREE.InstancedMesh(foamDisk, foamMaterial, 36)
  wake.name = '巡游小艇 · 海面尾迹'
  wake.frustumCulled = false
  wake.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  wake.renderOrder = 5
  wake.count = 0
  root.add(wake)
  const history = new CoveWakeHistory()
  const matrix = new THREE.Matrix4()
  const position = new THREE.Vector3()
  const scale = new THREE.Vector3()
  const rotation = new THREE.Quaternion()
  const boatPoint = new THREE.Vector2()
  const forward = new THREE.Vector2()

  const putShadow = (index: number, x: number, z: number, sx: number, sz: number) => {
    const depth = -jadePeakHeight(x, z)
    const sxPos = x + depth * 0.34
    const szPos = z + depth * 0.24
    position.set(sxPos, jadePeakHeight(sxPos, szPos) + 0.055, szPos)
    scale.set(sx + depth * 0.25, 1, sz + depth * 0.25)
    shadows.setMatrixAt(index, matrix.compose(position, rotation, scale))
  }

  return (elapsed: number) => {
    const time = Number.isFinite(elapsed) ? elapsed : 0
    floating.update(time)
    const pose = jadeBoatPose(time)
    boat.position.set(pose.x, 0.1 + Math.sin(time * 1.7) * 0.07, pose.z)
    boat.rotation.set(Math.sin(time) * 0.018, pose.heading, Math.sin(time * 0.8) * 0.025)
    updateFlag(time, pose.speed, pose.heading)

    JADE_BUOYS.forEach(([x, z], i) => putShadow(i, x, z, 3.7, 3.7))
    JADE_TURTLE_PATHS.forEach((_, i) => {
      const turtle = jadeTurtlePose(time, i)
      putShadow(JADE_BUOYS.length + i, turtle.x, turtle.z, 4.6, 5.2)
    })
    putShadow(JADE_BUOYS.length + JADE_TURTLE_PATHS.length, pose.x, pose.z, 5.2, 8.1)
    shadows.instanceMatrix.needsUpdate = true

    history.update(time, pose)
    let count = 0
    for (let sampleIndex = 0; sampleIndex < history.samples.length; sampleIndex += 5) {
      const sample = history.samples[sampleIndex]!
      const age = time - sample.time
      const fade = Math.sqrt(Math.max(0, 1 - age / 6))
      forward.set(Math.sin(sample.heading), Math.cos(sample.heading))
      boatPoint.set(sample.x, sample.z).addScaledVector(forward, -3.1)
      for (const side of [-1, 1]) {
        const offset = 0.6 + age * 0.38
        position.set(
          boatPoint.x + forward.y * offset * side,
          0.045,
          boatPoint.y - forward.x * offset * side,
        )
        scale.set((0.11 + age * 0.045) * fade, 1, (0.2 + age * 0.09) * fade)
        wake.setMatrixAt(count++, matrix.compose(position, rotation, scale))
      }
    }
    wake.count = count
    wake.instanceMatrix.needsUpdate = true
  }
}
