import * as THREE from 'three'

import type { WorldDefinition, WorldRuntime } from '../types'
import { placeLandmark } from '../shared/landmarkPlacement'
import { createBlackSandBasalt } from './blackSandBasalt'
import { createBlackSandFlora } from './blackSandFlora'
import { createBlackSandLava } from './blackSandLavaFx'
import { readWorldAmbient } from '../shared/softMist'
import { LAVA_VENT } from './blackSandLava'
import { createBlackSandRocks } from './blackSandRocks'
import { createBlackSandDetails } from './blackSandCoastDetails'
import { createSurf, shoreCoordinates, SWASH_GLSL } from './blackSandSurf'
import {
  VOLCANO,
  GROUND_Y,
  beachWeight,
  blackSandHeight,
  coastEdgeAt,
  lavaAt,
  shapedRadius,
  volcanoRelief,
  volcanoCoordinates,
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
  moss: new THREE.Color(0x788552),
  /** 苔原的另一档：偏黄的鼠尾草绿，斑驳用。 */
  sage: new THREE.Color(0x7d8f55),
  scoria: new THREE.Color(0x3c4145),
  /** 火山渣里偏红褐的一档：中坡色斑。 */
  cinder: new THREE.Color(0x50443e),
  rust: new THREE.Color(0x89513d),
  /** 口沿受光的亮锈红。 */
  rim: new THREE.Color(0x9c5d42),
  crater: new THREE.Color(0x3b3734),
  flow: new THREE.Color(0x232325),
  /** 新熔岩：比玄武岩更黑、略带暖。 */
  lava: new THREE.Color(0x1f1c1c),
  basalt: new THREE.Color(0x323336),
  drySand: new THREE.Color(0x3d3c3b),
  wetSand: new THREE.Color(0x222224),
  shallow: new THREE.Color(0x2e6a70),
  mid: new THREE.Color(0x305b70),
  deep: new THREE.Color(0x173f63),
}

const tone = new THREE.Color()

/**
 * 地表颜色；`surface` 回写三个权重（苔原、沙、岩）给着色器做斑驳、沙粒与岩粒。
 *
 * 火山按概念图分三段：下坡苔与火山渣交错（交界用噪声打散，不是一圈等高线）；中坡黑红火山渣，
 * 沟底暗、沟脊亮；上坡到口沿是锈红，口沿一圈最亮，火山口里压暗。三条熔岩舌是近黑的玄武岩。
 */
function terrainColour(
  target: THREE.Color,
  x: number,
  z: number,
  h: number,
  surface: number[],
  volcanic: number[],
) {
  const angle = Math.atan2(z, x)
  const r = shapedRadius(x, z)
  const beach = beachWeight(angle)
  if (h > 0.02) {
    const edge = coastEdgeAt(angle)
    // Rocky shores have grassy shelves and exposed pockets, not a uniform black border.
    // Keep the beach's dry-sand boundary; on rock, vegetation can descend the upper bank.
    const turfReach = (1 - beach) * (2.1 + 1.5 * wobble(x, z, 0.16) + 0.7 * wobble(x + 17, z, 0.53))
    const inland = 1 - THREE.MathUtils.smoothstep(r, edge - 0.6 + turfReach, edge + 1.2 + turfReach)
    const relief = volcanoRelief(x, z)
    const { d: dv } = volcanoCoordinates(x, z)
    tone.copy(COLOURS.moss)
    let rock = 0
    if (relief > 0.15) {
      const { flute, flow } = volcanoSurface(x, z)
      const k = relief / VOLCANO.height
      // 苔线：沿沟往上爬（沟里积土长苔），沟脊先秃；再叠一层噪声，交界犬牙交错。
      // 苔线不跟沟走太多（跟得太紧，山脚会被切成一圈星形花瓣），主要靠低频噪声打散。
      const mossLine =
        0.35 +
        0.035 * flute +
        0.11 * wobble(x, z, 0.11) +
        0.11 * wobble(x + 9, z, 0.35) +
        0.05 * wobble(x - 8, z, 0.8)
      const bare = THREE.MathUtils.smoothstep(k, mossLine - 0.035, mossLine + 0.035)
      const mid = new THREE.Color()
        .copy(COLOURS.scoria)
        .lerp(COLOURS.cinder, 0.3 + 0.3 * wobble(x + 40, z, 0.12))
      mid.lerp(COLOURS.rust, THREE.MathUtils.smoothstep(k, 0.7, 0.98) * 0.75)
      mid.lerp(COLOURS.rim, THREE.MathUtils.smoothstep(k, 0.9, 1) * 0.7)
      // 沟底暗、沟脊亮：明暗顺坡而下。
      mid.multiplyScalar(1 + 0.2 * flute)
      mid.lerp(COLOURS.flow, flow * 0.85)
      tone.lerp(mid, bare)
      tone.lerp(COLOURS.crater, 1 - THREE.MathUtils.smoothstep(dv, VOLCANO.rim * 0.75, VOLCANO.rim))
      rock = bare
      volcanic.push(
        mid.r,
        mid.g,
        mid.b,
        THREE.MathUtils.smoothstep(dv, VOLCANO.rim + 1, VOLCANO.rim + 4) *
          THREE.MathUtils.smoothstep(relief, 0.15, 0.5) *
          THREE.MathUtils.smoothstep(h, GROUND_Y + 0.15, GROUND_Y + 0.5),
      )
    } else volcanic.push(0, 0, 0, 0)
    // 海岸带：沙滩段黑沙（越低越湿越黑），岩岸段玄武岩。
    const sand = new THREE.Color()
      .copy(COLOURS.drySand)
      .lerp(COLOURS.wetSand, 1 - THREE.MathUtils.smoothstep(h, 0.5, 1.6))
    const coast = sand.lerp(COLOURS.basalt, 1 - beach)
    coast.lerp(COLOURS.scoria, (1 - beach) * (0.45 + 0.3 * wobble(x, z, 0.3)))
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
  volcanic.push(0, 0, 0, 0)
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

function createTerrain(lavaGlow: { value: number }, clock: { value: number }) {
  const axis = sampleAxis()
  const positions: number[] = [],
    colors: number[] = [],
    surface: number[] = [],
    volcanic: number[] = [],
    shores: number[] = [],
    indices: number[] = []
  const colour = new THREE.Color()
  for (const z of axis)
    for (const x of axis) {
      const h = blackSandHeight(x, z)
      positions.push(x, h, z)
      shores.push(...shoreCoordinates(x, z))
      terrainColour(colour, x, z, h, surface, volcanic)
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
  geometry.setAttribute('shore', new THREE.Float32BufferAttribute(shores, 3))
  geometry.setAttribute('surface', new THREE.Float32BufferAttribute(surface, 4))
  geometry.setAttribute('volcanic', new THREE.Float32BufferAttribute(volcanic, 4))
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
    shader.uniforms.bsTime = clock
    shader.vertexShader =
      'attribute vec4 volcanic; varying vec4 bsVolcanic; attribute vec4 surface; attribute vec3 shore; varying vec3 bsShore; varying vec3 bsWorld; varying vec4 bsSurface;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nbsWorld = (modelMatrix * vec4(position, 1.0)).xyz;\nbsSurface = surface; bsShore = shore; bsVolcanic = volcanic;',
      )
    shader.fragmentShader =
      'varying vec4 bsVolcanic; uniform float bsLavaGlow; uniform float bsTime; varying vec3 bsShore;\n' +
      SWASH_GLSL +
      TERRAIN_GLSL +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
        vec2 p = bsWorld.xz;
        vec4 materialSurface = bsSurface;
        // Evaluate the scoria/turf boundary per pixel; coarse vertex colours made triangular spots.
        float rockHeight = max(0.0, (bsWorld.y - 3.0) / 18.0);
        float patchField = bsNoise(p * 0.35 + bsNoise(p * 0.07) * 3.0) * 0.5
          + bsNoise(p * 0.9 + 13.0) * 0.3 + bsNoise(p * 2.1 + 4.0) * 0.2;
        float bareRock = smoothstep(0.29, 0.40, rockHeight + (patchField - 0.5) * 0.65);
        float volcanicMask = bsVolcanic.a;
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(${COLOURS.moss.r.toFixed(5)}, ${COLOURS.moss.g.toFixed(5)}, ${COLOURS.moss.b.toFixed(5)}), bsVolcanic.rgb, bareRock), volcanicMask);
        materialSurface.x = mix(materialSurface.x, 1.0 - bareRock, volcanicMask);
        materialSurface.z = mix(materialSurface.z, bareRock, volcanicMask);
        // —— 苔原 ——
        // 四档尺度：大块明暗（全景）、枯草与湿苔色斑、草丛起伏（拉近）、草叶颗粒。
        vec2 turfDomain = p + vec2(bsNoise(p * 0.04), bsNoise(p * 0.035 + 13.0)) * 12.0;
        float patches = bsNoise(turfDomain * 0.18 + 7.0) * 0.65 + bsNoise(turfDomain * 0.55) * 0.35;
        float tussock = bsTussock(p);
        vec3 moss = diffuseColor.rgb * (0.74 + 0.52 * patches) * mix(0.97, 1.03, tussock);
        float straw = smoothstep(0.58, 0.82, bsNoise(p * 0.06 + 11.0));
        moss = mix(moss, moss * vec3(1.28, 1.16, 0.72), straw * 0.22);
        float damp = smoothstep(0.6, 0.85, bsNoise(p * 0.05 - 4.0));
        moss = mix(moss, moss * vec3(0.72, 0.86, 0.78), damp * 0.25);
        float blade = bsHash(floor(p * 4.5));
        moss *= 0.99 + 0.02 * blade;
        // Flower silhouettes come from edge instances, not square hash pixels on buildable ground.
        diffuseColor.rgb = mix(diffuseColor.rgb, moss, materialSurface.x);
        // —— 黑沙 ——
        float grain = bsHash(floor(p * 7.0)) * 0.6 + bsNoise(p * 1.3) * 0.4;
        float ripple = sin(bsWorld.x * 0.9 + sin(bsWorld.z * 0.35) * 2.0) * 0.5 + 0.5;
        vec3 sand = diffuseColor.rgb * (0.93 + 0.1 * grain + 0.025 * ripple);
        sand *= mix(1.0, 0.68, swashWet(bsShore, bsTime));
        diffuseColor.rgb = mix(diffuseColor.rgb, sand, materialSurface.y);
        // —— 火山渣与岩面 ——
        float cinders = bsNoise(p * 2.2) * 0.55 + bsHash(floor(p * 5.0)) * 0.45;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (0.93 + 0.14 * cinders), materialSurface.z);
        // —— 新熔岩 ——
        // 绳状旋纹：以熔岩来处为心的一圈圈弧（往下游凸），再用噪声扭一扭。
        float ropes = sin(length(p - vec2(${LAVA_VENT[0].toFixed(1)}, ${LAVA_VENT[1].toFixed(1)})) * 3.1 + bsNoise(p * 0.45) * 5.0);
        float folds = 0.95 + 0.38 * smoothstep(-0.4, 0.9, ropes) + 0.1 * bsNoise(p * 3.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * folds, materialSurface.w);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.28, swashWet(bsShore, bsTime) * materialSurface.y);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `#include <emissivemap_fragment>
        // 熔岩地的裂缝：细细的亮橙线，白天几乎看不见，夜里透出来。
        {
          float crackField = abs(bsNoise(bsWorld.xz * 0.8) - 0.5) + abs(bsNoise(bsWorld.xz * 2.1 + 7.0) - 0.5) * 0.5;
          float crack = 1.0 - smoothstep(0.015, 0.05, crackField);
          totalEmissiveRadiance += vec3(0.014, 0.021, 0.033) * materialSurface.w * bsLavaGlow * (0.7 + 0.3 * bsNoise(bsWorld.xz * 0.5));
          totalEmissiveRadiance += vec3(1.0, 0.36, 0.06) * crack * materialSurface.w * (0.06 + 1.2 * bsLavaGlow);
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
          // Exposed rock uses its triangle plane, as on Jade Peak; turf stays smooth.
          vec3 facetNormal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
          normal = normalize(mix(normal, facetNormal, materialSurface.z * 0.85));
          vec3 world = bump * 0.035 * materialSurface.x + rockBump * 0.012 * materialSurface.z;
          float rope = cos(length(q - vec2(${LAVA_VENT[0].toFixed(1)}, ${LAVA_VENT[1].toFixed(1)})) * 3.1 + bsNoise(q * 0.45) * 5.0);
          vec2 direction = normalize(q - vec2(${LAVA_VENT[0].toFixed(1)}, ${LAVA_VENT[1].toFixed(1)}) + 0.001);
          world += vec3(direction.x, 0.0, direction.y) * rope * materialSurface.w * 0.32;
          normal = normalize(normal + (viewMatrix * vec4(world, 0.0)).xyz);
        }`,
        )
  }
  material.customProgramCacheKey = () => 'black-sand-terrain-v7'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  mesh.castShadow = true
  mesh.name = '黑沙火山岸 · 苔原、火山、黑沙滩与海床'
  mesh.userData.sceneElementId = 'black-sand-terrain'
  return { mesh, geometry, material }
}

/** 半透明海面：俯视透出海床，低角度时菲涅尔项读成水面。北大西洋的冷青灰。 */
function createSea(clock: { value: number }) {
  // Bathymetry comes from the same height field as the visible seabed.
  const depthSize = 256
  const depthPixels = new Uint8Array(depthSize * depthSize * 4)
  for (let z = 0; z < depthSize; z++)
    for (let x = 0; x < depthSize; x++) {
      const depth = Math.max(
        0,
        -blackSandHeight(
          -220 + ((x + 0.5) / depthSize) * 440,
          -220 + ((z + 0.5) / depthSize) * 440,
        ),
      )
      const i = (z * depthSize + x) * 4
      depthPixels[i] = Math.round(Math.min(1, depth / 16) * 255)
      depthPixels[i + 3] = 255
    }
  const depthTexture = new THREE.DataTexture(depthPixels, depthSize, depthSize, THREE.RGBAFormat)
  depthTexture.minFilter = depthTexture.magFilter = THREE.LinearFilter
  depthTexture.needsUpdate = true
  const geometry = new THREE.PlaneGeometry(5200, 5200)
  geometry.rotateX(-Math.PI / 2)
  const material = new THREE.MeshStandardMaterial({
    color: 0x397294,
    transparent: true,
    depthWrite: false,
    roughness: 0.32,
    metalness: 0.06,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.seaTime = clock
    shader.uniforms.seaDepth = { value: depthTexture }
    shader.vertexShader =
      'varying vec3 seaWorld;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nseaWorld = (modelMatrix * vec4(position, 1.0)).xyz;',
      )
    shader.fragmentShader =
      'uniform float seaTime; uniform sampler2D seaDepth; varying vec3 seaWorld;\n' +
      SWASH_GLSL +
      shader.fragmentShader
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          float near = 1.0 - smoothstep(260.0, 500.0, length(seaWorld.xz));
          float swellX = sin(seaWorld.x * 0.21 + seaWorld.z * 0.13 + seaTime * 0.6) * 0.13
              + sin(seaWorld.x * 0.5 - seaWorld.z * 0.31 + seaTime * 0.34) * 0.025;
          float swellZ = cos(seaWorld.z * 0.23 - seaTime * 0.5) * 0.05;
          normal = normalize(normal + mat3(viewMatrix) * vec3(swellX, 0.0, swellZ) * near);`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float facing = clamp(abs(normalize(cameraPosition - seaWorld).y), 0.0, 1.0);
          float grazing = pow(1.0 - facing, 2.0);
          float edge = 1.0 - smoothstep(560.0, 780.0, max(abs(seaWorld.x), abs(seaWorld.z)));
          float depth = texture2D(seaDepth, (seaWorld.xz + 220.0) / 440.0).r * 16.0;
          float absorption = 1.0 - exp(-depth * 0.22);
          float seaPatch = surfNoise(seaWorld.xz * vec2(0.035, 0.06) + vec2(seaTime * 0.009, 0.0));
          float ripples = surfNoise(seaWorld.xz * vec2(0.22, 0.85) + vec2(seaTime * 0.035, -seaTime * 0.05));
          diffuseColor.rgb *= 0.89 + 0.15 * seaPatch + 0.09 * ripples;
          diffuseColor.a = mix(0.25, 0.94, max(absorption, grazing * 0.8)) * edge;`,
        )
  }
  material.customProgramCacheKey = () => 'black-sand-sea-v2'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = -0.02
  mesh.renderOrder = 3
  mesh.name = '半透明海面'
  mesh.userData.sceneElementId = 'black-sand-water'
  return { mesh, geometry, material, depthTexture }
}

export function createBlackSandWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = '黑沙火山岸'
  const clock = { value: 0 }
  const geometries: THREE.BufferGeometry[] = []
  const materials: THREE.Material[] = []
  const sea = createSea(clock)
  const surf = createSurf(clock)
  const lava = createBlackSandLava(clock)
  for (const part of [createTerrain(lava.glow, clock), sea, surf]) {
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
  const details = createBlackSandDetails(definition)
  root.add(...details.roots)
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
      details.update(night)
    },
    dispose() {
      if (disposed) return
      disposed = true
      geometries.forEach((g) => g.dispose())
      materials.forEach((m) => m.dispose())
      sea.depthTexture.dispose()
      rocks.dispose()
      basalt.dispose()
      flora.dispose()
      lava.dispose()
      details.dispose()
      root.removeFromParent()
      root.clear()
    },
  }
}
