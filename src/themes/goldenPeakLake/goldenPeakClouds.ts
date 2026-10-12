import * as THREE from 'three'
import { createMistTexture, type WorldAmbient } from '../shared/softMist'
import { alpenglowAt } from './goldenPeakAlpenglow'
import { GROUND_Y, RIDGE, ridgeRelief } from './goldenPeakLakeTerrain'

/**
 * 远山背后的几团晴天积云：概念图里"山外有天"的那份开阔。云团站在远山脊线后面，下半截被
 * 山挡住，读成从山后升起来的云，而不是飘在画面里的白片。每团由几个朝向相机的软圆片叠成，
 * 宽窄、高低各不相同；夜里、雨天、雾天收掉，傍晚和日照线一起染暖。
 */

/** 云团在远山环上的方位（ridgeCoords 的 theta，北面为负）与大小。 */
const CLOUDS = [
  { theta: -2.55, size: 1.1, lift: 9 },
  { theta: -2.08, size: 0.8, lift: 13 },
  { theta: -1.52, size: 1.25, lift: 7 },
  { theta: -1.05, size: 0.9, lift: 12 },
  { theta: -0.62, size: 1.05, lift: 8 },
] as const

/** 一团云里的几个软圆片：横向铺开、中间高两边低。 */
const PUFFS = [
  { along: 0, up: 6, w: 44, h: 30 },
  { along: -14, up: 1, w: 36, h: 24 },
  { along: 13, up: 2, w: 38, h: 25 },
  { along: -4, up: 13, w: 28, h: 20 },
  { along: 24, up: -1, w: 26, h: 16 },
  { along: -25, up: -2, w: 22, h: 14 },
] as const

export function createDistantClouds(root: THREE.Object3D) {
  const texture = createMistTexture()
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  })
  material.onBeforeCompile = (shader) => {
    // 只有落在场景远侧（相对镜头）的云团可见：转到背面时，北边那几团在镜头前面，收掉。
    shader.vertexShader =
      'varying float vFarSide;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `vec4 mvPosition = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
      mvPosition.xy += position.xy * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
      gl_Position = projectionMatrix * mvPosition;
      vec2 fromCentre = normalize(instanceMatrix[3].xz - vec2(${RIDGE.cx.toFixed(1)}, ${RIDGE.cz.toFixed(1)}));
      vec2 viewDir = normalize(vec2(${RIDGE.cx.toFixed(1)}, ${RIDGE.cz.toFixed(1)}) - cameraPosition.xz);
      vFarSide = smoothstep(0.15, 0.55, dot(fromCentre, viewDir));`,
      )
    shader.fragmentShader =
      'varying float vFarSide;\n' +
      shader.fragmentShader.replace(
        '#include <alphamap_fragment>',
        '#include <alphamap_fragment>\ndiffuseColor.a *= vFarSide;',
      )
  }
  material.customProgramCacheKey = () => 'golden-distant-cloud-v2'
  const geometry = new THREE.PlaneGeometry(1, 1)
  const count = CLOUDS.length * PUFFS.length
  const mesh = new THREE.InstancedMesh(geometry, material, count)
  mesh.name = '远山积云'
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  mesh.userData.skipShadow = true
  root.add(mesh)

  const matrix = new THREE.Matrix4(),
    rotation = new THREE.Quaternion(),
    position = new THREE.Vector3(),
    scale = new THREE.Vector3()
  let k = 0
  for (const cloud of CLOUDS) {
    const d = RIDGE.crest + 14
    const x = (Math.cos(cloud.theta) * d) / RIDGE.squash,
      z = RIDGE.cz + Math.sin(cloud.theta) * d
    const crest = GROUND_Y + ridgeRelief(x, z)
    // 云团沿远山环的切线方向铺开。
    const tx = -Math.sin(cloud.theta),
      tz = Math.cos(cloud.theta)
    for (const puff of PUFFS) {
      position.set(
        x + tx * puff.along * cloud.size,
        crest + cloud.lift + puff.up * cloud.size,
        z + tz * puff.along * cloud.size,
      )
      scale.set(puff.w * cloud.size, puff.h * cloud.size, 1)
      mesh.setMatrixAt(k++, matrix.compose(position, rotation, scale))
    }
  }
  mesh.instanceMatrix.needsUpdate = true

  const day = new THREE.Color(0xffffff),
    night = new THREE.Color(0x3a4a5e),
    warm = new THREE.Color()
  return {
    mesh,
    update(ambient: WorldAmbient) {
      const presence =
        THREE.MathUtils.smoothstep(ambient.daylight, 0.05, 0.3) *
        (1 - ambient.rain) *
        (1 - ambient.fog * 0.9)
      mesh.visible = presence > 0.01
      if (!mesh.visible) return
      const glow = alpenglowAt(ambient)
      warm.setRGB(1, 0.72 - 0.1 * glow.hue, 0.6 + 0.1 * glow.hue)
      material.color
        .copy(night)
        .lerp(day, THREE.MathUtils.smoothstep(ambient.daylight, 0.05, 0.5))
        .lerp(warm, glow.strength * 0.7)
      material.opacity = 0.92 * presence
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
      texture.dispose()
    },
  }
}
