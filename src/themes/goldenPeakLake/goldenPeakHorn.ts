import * as THREE from 'three'
import { createMistTexture, type WorldAmbient } from '../shared/softMist'
import { type AlpenglowUniforms, alpenglowAt } from './goldenPeakAlpenglow'
import { GROUND_Y } from './goldenPeakLakeTerrain'
import { HORN_SURFACE, MOUNTAIN_APEX } from './goldenPeakMountainShape'
import { createMountainMesh } from './goldenPeakMountainMesh'

export const HORN_APEX = MOUNTAIN_APEX
export function createHornMesh(glow: AlpenglowUniforms) {
  return createMountainMesh(HORN_SURFACE, 'horn', glow)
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
