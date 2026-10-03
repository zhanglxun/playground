import * as THREE from 'three'

import type { WorldDefinition, WorldRuntime } from '../types'
import { placeLandmark } from '../shared/landmarkPlacement'
import { createBlackSandBasalt } from './blackSandBasalt'
import { createBlackSandFlora } from './blackSandFlora'
import { createBlackSandLava } from './blackSandLavaFx'
import { readWorldAmbient } from '../shared/softMist'
import { LAVA_VENT } from './blackSandLava'
import { createBlackSandRocks } from './blackSandRocks'
import { createSurf } from './blackSandSurf'
import {
  VOLCANO,
  beachWeight,
  blackSandHeight,
  coastEdgeAt,
  lavaAt,
  shapedRadius,
  volcanoRelief,
  volcanoSurface,
} from './blackSandTerrain'
import { wobble } from '../shared/proceduralMath'

/**
 * 黑沙火山岸的世界（S1 样板：地形 + 海 + 黑沙白浪）。
 *
 * 结构照翡翠孤峰：一份采样地形（陆地、沙滩、海床同一个高度场），一片半透明海面透出海床，
 * 再加贴地的浪带。石柱岬角（S2）、熔岩入海（S3）、岸石与植被在样板通过后再加。
 */

function sampleAxis(): number[] {
  const fine: number[] = []
  for (let v = -180; v <= 180; v += 1.5) fine.push(v)
  const outer: number[] = []
  for (let v = 186; v <= 270; v += 6) outer.push(v)
  return [-860, -380, ...outer.map((v) => -v).reverse(), ...fine, ...outer, 380, 860]
}

const COLOURS = {
  moss: new THREE.Color(0x627f45),
  /** 苔原的另一档：偏黄的鼠尾草绿，斑驳用。 */
  sage: new THREE.Color(0x7d8f55),
  scoria: new THREE.Color(0x3b322e),
  /** 火山渣里偏红褐的一档：中坡色斑。 */
  cinder: new THREE.Color(0x4b3530),
  rust: new THREE.Color(0x8a4128),
  /** 口沿受光的亮锈红。 */
  rim: new THREE.Color(0xa65a34),
  crater: new THREE.Color(0x2a2220),
  flow: new THREE.Color(0x232325),
  /** 新熔岩：比玄武岩更黑、略带暖。 */
  lava: new THREE.Color(0x1f1c1c),
  basalt: new THREE.Color(0x323336),
  drySand: new THREE.Color(0x3d3c3b),
  wetSand: new THREE.Color(0x222224),
  shallow: new THREE.Color(0x2e6a70),
  mid: new THREE.Color(0x24788c),
  deep: new THREE.Color(0x173f63),
}

const tone = new THREE.Color()

/**
 * 地表颜色；`surface` 回写三个权重（苔原、沙、岩）给着色器做斑驳、沙粒与岩粒。
 *
 * 火山按概念图分三段：下坡苔与火山渣交错（交界用噪声打散，不是一圈等高线）；中坡黑红火山渣，
 * 沟底暗、沟脊亮；上坡到口沿是锈红，口沿一圈最亮，火山口里压暗。三条熔岩舌是近黑的玄武岩。
 */
function terrainColour(target: THREE.Color, x: number, z: number, h: number, surface: number[]) {
  const angle = Math.atan2(z, x)
  const r = shapedRadius(x, z)
  const beach = beachWeight(angle)
  if (h > 0.02) {
    const edge = coastEdgeAt(angle)
    const inland = 1 - THREE.MathUtils.smoothstep(r, edge - 0.6, edge + 1.2)
    const relief = volcanoRelief(x, z)
    const dv = Math.hypot(x - VOLCANO.x, z - VOLCANO.z)
    tone.copy(COLOURS.moss)
    let rock = 0
    if (relief > 0.15) {
      const { flute, flow } = volcanoSurface(x, z)
      const k = relief / VOLCANO.height
      // 苔线：沿沟往上爬（沟里积土长苔），沟脊先秃；再叠一层噪声，交界犬牙交错。
      // 苔线不跟沟走太多（跟得太紧，山脚会被切成一圈星形花瓣），主要靠低频噪声打散。
      const mossLine =
        0.2 + 0.025 * flute + 0.06 * wobble(x, z, 0.07) + 0.03 * wobble(x + 9, z, 0.23)
      const bare = THREE.MathUtils.smoothstep(k, mossLine - 0.06, mossLine + 0.05)
      const mid = new THREE.Color()
        .copy(COLOURS.scoria)
        .lerp(COLOURS.cinder, 0.3 + 0.3 * wobble(x + 40, z, 0.12))
      mid.lerp(COLOURS.rust, THREE.MathUtils.smoothstep(k, 0.62, 0.9) * 0.85)
      mid.lerp(COLOURS.rim, THREE.MathUtils.smoothstep(k, 0.9, 1) * 0.7)
      // 沟底暗、沟脊亮：明暗顺坡而下。
      mid.multiplyScalar(1 + 0.2 * flute)
      mid.lerp(COLOURS.flow, flow * 0.85)
      tone.lerp(mid, bare)
      tone.lerp(COLOURS.crater, 1 - THREE.MathUtils.smoothstep(dv, VOLCANO.rim * 0.75, VOLCANO.rim))
      rock = bare
    }
    // 海岸带：沙滩段黑沙（越低越湿越黑），岩岸段玄武岩。
    const sand = new THREE.Color()
      .copy(COLOURS.drySand)
      .lerp(COLOURS.wetSand, 1 - THREE.MathUtils.smoothstep(h, 0.5, 1.6))
    const coast = sand.lerp(COLOURS.basalt, 1 - beach)
    target.copy(coast).lerp(tone, inland)
    const lava = lavaAt(x, z)
    target.lerp(COLOURS.lava, lava)
    surface.push(
      inland * (1 - rock) * (1 - lava),
      (1 - inland) * beach * (1 - lava),
      Math.max(inland * rock, (1 - inland) * (1 - beach)) * (1 - lava),
      lava,
    )
    return target
  }
  surface.push(0, 0, 0, lavaAt(x, z))
  const depth = -h
  return target
    .copy(COLOURS.wetSand)
    .lerp(COLOURS.shallow, THREE.MathUtils.smoothstep(depth, 0, 1.2))
    .lerp(COLOURS.mid, THREE.MathUtils.smoothstep(depth, 1.2, 3.5))
    .lerp(COLOURS.deep, THREE.MathUtils.smoothstep(depth, 3.5, 10))
}

const TERRAIN_GLSL = /* glsl */ `
varying vec3 bsWorld;
varying vec4 bsSurface;
float bsHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float bsNoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(bsHash(i), bsHash(i + vec2(1, 0)), u.x), mix(bsHash(i + vec2(0, 1)), bsHash(i + vec2(1, 1)), u.x), u.y);
}
// 草丛：约 1 单位一丛的鼓包。颜色与法线凹凸读同一个场，亮处是丛顶、暗处是丛间。
float bsTussock(vec2 p){
  return smoothstep(0.3, 0.75, bsNoise(p * 1.1) * 0.6 + bsNoise(p * 2.6 + 5.0) * 0.4);
}
`

function createTerrain(lavaGlow: { value: number }) {
  const axis = sampleAxis()
  const positions: number[] = [],
    colors: number[] = [],
    surface: number[] = [],
    indices: number[] = []
  const colour = new THREE.Color()
  for (const z of axis)
    for (const x of axis) {
      const h = blackSandHeight(x, z)
      positions.push(x, h, z)
      terrainColour(colour, x, z, h, surface)
      colors.push(colour.r, colour.g, colour.b)
    }
  const n = axis.length
  for (let row = 0; row < n - 1; row++)
    for (let col = 0; col < n - 1; col++) {
      const a = row * n + col,
        b = a + 1,
        c = a + n,
        d = c + 1
      if ((row + col) % 2) indices.push(a, c, d, a, d, b)
      else indices.push(a, c, b, b, c, d)
    }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('surface', new THREE.Float32BufferAttribute(surface, 4))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  // 外圈裙边是巨型四边形，插值法线会拉出斜向亮带；那片是平的深海。
  const position = geometry.getAttribute('position'),
    normal = geometry.getAttribute('normal')
  for (let i = 0; i < normal.count; i++)
    if (Math.abs(position.getX(i)) > 180 || Math.abs(position.getZ(i)) > 180)
      normal.setXYZ(i, 0, 1, 0)

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.bsLavaGlow = lavaGlow
    shader.vertexShader =
      'attribute vec4 surface; varying vec3 bsWorld; varying vec4 bsSurface;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nbsWorld = (modelMatrix * vec4(position, 1.0)).xyz;\nbsSurface = surface;',
      )
    shader.fragmentShader =
      'uniform float bsLavaGlow;\n' +
      TERRAIN_GLSL +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
        vec2 p = bsWorld.xz;
        // —— 苔原 ——
        // 四档尺度：大块明暗（全景）、枯草与湿苔色斑、草丛起伏（拉近）、草叶颗粒。
        float patches = bsNoise(p * 0.028 + 7.0);
        float tussock = bsTussock(p);
        vec3 moss = diffuseColor.rgb * (0.82 + 0.28 * patches) * mix(0.84, 1.1, tussock);
        float straw = smoothstep(0.58, 0.82, bsNoise(p * 0.06 + 11.0));
        moss = mix(moss, moss * vec3(1.28, 1.16, 0.72), straw * 0.5);
        float damp = smoothstep(0.6, 0.85, bsNoise(p * 0.05 - 4.0));
        moss = mix(moss, moss * vec3(0.72, 0.86, 0.78), damp * 0.55);
        float blade = bsHash(floor(p * 4.5));
        moss *= 0.95 + 0.1 * blade;
        // 花：羽扇豆成片出现在少数几处，毛茛黄点零星——都是贴图里的点，拉近才看得见。
        float lupineField = smoothstep(0.72, 0.84, bsNoise(p * 0.035 + 20.0));
        float lupine = lupineField * step(0.86, bsHash(floor(p * 1.7) + 1.3)) * step(0.5, tussock);
        moss = mix(moss, vec3(0.42, 0.3, 0.66), lupine * 0.9);
        float buttercup = step(0.997, bsHash(floor(p * 2.4) + 3.1)) * step(0.45, bsNoise(p * 0.05 + 2.0));
        moss = mix(moss, vec3(0.86, 0.76, 0.26), buttercup * 0.75);
        diffuseColor.rgb = mix(diffuseColor.rgb, moss, bsSurface.x);
        // —— 黑沙 ——
        float grain = bsHash(floor(p * 7.0)) * 0.6 + bsNoise(p * 1.3) * 0.4;
        float ripple = sin(bsWorld.x * 0.9 + sin(bsWorld.z * 0.35) * 2.0) * 0.5 + 0.5;
        vec3 sand = diffuseColor.rgb * (0.86 + 0.24 * grain + 0.06 * ripple);
        diffuseColor.rgb = mix(diffuseColor.rgb, sand, bsSurface.y);
        // —— 火山渣与岩面 ——
        float cinders = bsNoise(p * 2.2) * 0.55 + bsHash(floor(p * 5.0)) * 0.45;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (0.78 + 0.36 * cinders), bsSurface.z);
        // —— 新熔岩 ——
        // 绳状旋纹：以熔岩来处为心的一圈圈弧（往下游凸），再用噪声扭一扭。
        float ropes = sin(length(p - vec2(${LAVA_VENT[0].toFixed(1)}, ${LAVA_VENT[1].toFixed(1)})) * 3.1 + bsNoise(p * 0.45) * 5.0);
        float folds = 0.82 + 0.22 * smoothstep(-0.4, 0.9, ropes) + 0.1 * bsNoise(p * 3.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * folds, bsSurface.w);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `#include <emissivemap_fragment>
        // 熔岩地的裂缝：细细的亮橙线，白天几乎看不见，夜里透出来。
        {
          float crackField = abs(bsNoise(bsWorld.xz * 0.8) - 0.5) + abs(bsNoise(bsWorld.xz * 2.1 + 7.0) - 0.5) * 0.5;
          float crack = 1.0 - smoothstep(0.015, 0.05, crackField);
          totalEmissiveRadiance += vec3(1.0, 0.36, 0.06) * crack * bsSurface.w * (0.06 + 1.2 * bsLavaGlow);
        }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `#include <normal_fragment_maps>
        // 草丛起伏：只改光照法线、不改地面高度（可建面必须正好在 groundSurfaceY）。
        {
          vec2 q = bsWorld.xz;
          float e = 0.18;
          float c0 = bsTussock(q);
          vec3 bump = vec3(-(bsTussock(q + vec2(e, 0.0)) - c0) / e, 0.0, -(bsTussock(q + vec2(0.0, e)) - c0) / e);
          float cinderBump = bsNoise(q * 2.2);
          vec3 rockBump = vec3(-(bsNoise((q + vec2(e, 0.0)) * 2.2) - cinderBump) / e, 0.0, -(bsNoise((q + vec2(0.0, e)) * 2.2) - cinderBump) / e);
          vec3 world = bump * 0.16 * bsSurface.x + rockBump * 0.12 * bsSurface.z;
          normal = normalize(normal + (viewMatrix * vec4(world, 0.0)).xyz);
        }`,
        )
  }
  material.customProgramCacheKey = () => 'black-sand-terrain-v3'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  mesh.castShadow = true
  mesh.name = '黑沙火山岸 · 苔原、火山、黑沙滩与海床'
  mesh.userData.sceneElementId = 'black-sand-terrain'
  return { mesh, geometry, material }
}

/** 半透明海面：俯视透出海床，低角度时菲涅尔项读成水面。北大西洋的冷青灰。 */
function createSea(clock: { value: number }) {
  const geometry = new THREE.PlaneGeometry(5200, 5200)
  geometry.rotateX(-Math.PI / 2)
  const material = new THREE.MeshStandardMaterial({
    color: 0x2e8aa0,
    transparent: true,
    depthWrite: false,
    roughness: 0.32,
    metalness: 0.06,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.seaTime = clock
    shader.vertexShader =
      'varying vec3 seaWorld;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nseaWorld = (modelMatrix * vec4(position, 1.0)).xyz;',
      )
    shader.fragmentShader =
      'uniform float seaTime; varying vec3 seaWorld;\n' +
      shader.fragmentShader
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          float near = 1.0 - smoothstep(150.0, 230.0, length(seaWorld.xz));
          normal = normalize(normal + near * vec3(
            sin(seaWorld.x * 0.21 + seaWorld.z * 0.13 + seaTime * 0.6) * 0.07
              + sin(seaWorld.x * 0.5 - seaWorld.z * 0.31 + seaTime * 0.34) * 0.025,
            cos(seaWorld.z * 0.23 - seaTime * 0.5) * 0.05, 0.0));`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float facing = clamp(abs(normalize(cameraPosition - seaWorld).y), 0.0, 1.0);
          float grazing = pow(1.0 - facing, 2.0);
          float edge = 1.0 - smoothstep(560.0, 780.0, max(abs(seaWorld.x), abs(seaWorld.z)));
          diffuseColor.a = mix(0.2, 0.5, grazing) * edge;`,
        )
  }
  material.customProgramCacheKey = () => 'black-sand-sea-v1'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = -0.02
  mesh.renderOrder = 3
  mesh.name = '半透明海面'
  mesh.userData.sceneElementId = 'black-sand-water'
  return { mesh, geometry, material }
}

export function createBlackSandWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = '黑沙火山岸'
  const clock = { value: 0 }
  const geometries: THREE.BufferGeometry[] = []
  const materials: THREE.Material[] = []
  const surf = createSurf(clock)
  const lava = createBlackSandLava(clock)
  for (const part of [createTerrain(lava.glow), createSea(clock), surf]) {
    root.add(part.mesh)
    geometries.push(part.geometry)
    materials.push(part.material)
  }
  const basalt = createBlackSandBasalt(surf.material)
  root.add(basalt.group)
  const flora = createBlackSandFlora()
  root.add(flora.group)
  const rocks = createBlackSandRocks()
  root.add(rocks.group)
  root.add(lava.group)
  const summit = new THREE.Group()
  summit.name = '火山口'
  placeLandmark(summit, definition, 'black-sand-volcano')
  root.add(summit)

  let disposed = false
  return {
    root,
    update(time) {
      if (disposed || !Number.isFinite(time)) return
      clock.value = time
      // 夜色：日照一弱熔岩就亮起来（黄昏已经看得见），全黑时最亮。
      const night = 1 - THREE.MathUtils.smoothstep(readWorldAmbient(root).daylight, 0.3, 0.8)
      lava.update(time, night)
    },
    dispose() {
      if (disposed) return
      disposed = true
      geometries.forEach((g) => g.dispose())
      materials.forEach((m) => m.dispose())
      rocks.dispose()
      basalt.dispose()
      flora.dispose()
      lava.dispose()
      root.removeFromParent()
      root.clear()
    },
  }
}
