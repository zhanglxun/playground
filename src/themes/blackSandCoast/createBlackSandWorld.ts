import * as THREE from 'three'

import type { WorldDefinition, WorldRuntime } from '../types'
import { placeLandmark } from '../shared/landmarkPlacement'
import { createBlackSandRocks } from './blackSandRocks'
import { createSurf } from './blackSandSurf'
import {
  VOLCANO,
  beachWeight,
  blackSandHeight,
  coastEdgeAt,
  shapedRadius,
  volcanoRelief,
} from './blackSandTerrain'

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
  scoria: new THREE.Color(0x3a302c),
  rust: new THREE.Color(0x7d3c27),
  crater: new THREE.Color(0x2b2523),
  basalt: new THREE.Color(0x323336),
  drySand: new THREE.Color(0x3d3c3b),
  wetSand: new THREE.Color(0x222224),
  shallow: new THREE.Color(0x2e6a70),
  mid: new THREE.Color(0x24788c),
  deep: new THREE.Color(0x173f63),
}

const tone = new THREE.Color()

/** 地表颜色；`surface` 回写两个权重（苔原、沙）给着色器做斑驳与沙粒。 */
function terrainColour(target: THREE.Color, x: number, z: number, h: number, surface: number[]) {
  const angle = Math.atan2(z, x)
  const r = shapedRadius(x, z)
  const beach = beachWeight(angle)
  if (h > 0.02) {
    const edge = coastEdgeAt(angle)
    const inland = 1 - THREE.MathUtils.smoothstep(r, edge - 0.6, edge + 1.2)
    // 火山：下半截苔，往上黑红火山渣，口沿一圈锈红，火山口里压暗。
    const relief = volcanoRelief(x, z)
    const dv = Math.hypot(x - VOLCANO.x, z - VOLCANO.z)
    tone.copy(COLOURS.moss)
    if (relief > 0.2) {
      // 火山渣带顺着放射沟一深一浅，不是一圈等高线。
      const streak =
        0.5 + 0.5 * Math.sin(Math.atan2(z - VOLCANO.z, x - VOLCANO.x) * 9 + relief * 0.4)
      tone.lerp(COLOURS.scoria, THREE.MathUtils.smoothstep(relief, 3, 8))
      tone.lerp(COLOURS.rust, THREE.MathUtils.smoothstep(relief, 7, 12) * 0.8)
      // 黑色细纹只改明暗，不改分界：分界跟着放射沟走会把火山切成一颗星。
      tone.multiplyScalar(1 - 0.22 * streak * THREE.MathUtils.smoothstep(relief, 3, 9))
      tone.lerp(COLOURS.crater, 1 - THREE.MathUtils.smoothstep(dv, VOLCANO.rim * 0.7, VOLCANO.rim))
    }
    // 海岸带：沙滩段黑沙（越低越湿越黑），岩岸段玄武岩。
    const sand = new THREE.Color()
      .copy(COLOURS.drySand)
      .lerp(COLOURS.wetSand, 1 - THREE.MathUtils.smoothstep(h, 0.5, 1.6))
    const coast = sand.lerp(COLOURS.basalt, 1 - beach)
    target.copy(coast).lerp(tone, inland)
    surface.push(
      inland * (relief > 0.2 ? 1 - THREE.MathUtils.smoothstep(relief, 2, 5) : 1),
      (1 - inland) * beach,
    )
    return target
  }
  surface.push(0, 0)
  const depth = -h
  return target
    .copy(COLOURS.wetSand)
    .lerp(COLOURS.shallow, THREE.MathUtils.smoothstep(depth, 0, 1.2))
    .lerp(COLOURS.mid, THREE.MathUtils.smoothstep(depth, 1.2, 3.5))
    .lerp(COLOURS.deep, THREE.MathUtils.smoothstep(depth, 3.5, 10))
}

const TERRAIN_GLSL = /* glsl */ `
varying vec3 bsWorld;
varying vec2 bsSurface;
float bsHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float bsNoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(bsHash(i), bsHash(i + vec2(1, 0)), u.x), mix(bsHash(i + vec2(0, 1)), bsHash(i + vec2(1, 1)), u.x), u.y);
}
`

function createTerrain() {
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
  geometry.setAttribute('surface', new THREE.Float32BufferAttribute(surface, 2))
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
    shader.vertexShader =
      'attribute vec2 surface; varying vec3 bsWorld; varying vec2 bsSurface;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nbsWorld = (modelMatrix * vec4(position, 1.0)).xyz;\nbsSurface = surface;',
      )
    shader.fragmentShader =
      TERRAIN_GLSL +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        // 苔原：两档尺度的明暗斑 + 往鼠尾草黄绿偏的色斑，读成一片有起伏的苔，而不是一块绿板。
        float mottle = bsNoise(bsWorld.xz * 0.075) * 0.65 + bsNoise(bsWorld.xz * 0.31) * 0.35;
        float tint = smoothstep(0.55, 0.8, bsNoise(bsWorld.xz * 0.045 + 31.0));
        // 大块的明暗（全景看得见）+ 小块的斑驳（拉近看得见）。
        float patches = bsNoise(bsWorld.xz * 0.028 + 7.0);
        vec3 moss = diffuseColor.rgb * (0.8 + 0.3 * patches) * (0.9 + 0.2 * mottle);
        moss = mix(moss, moss * vec3(1.12, 1.08, 0.82), tint * 0.6);
        // 草丛：细碎的亮点暗点，拉近才看得见。
        float tuft = bsHash(floor(bsWorld.xz * 2.2));
        moss *= 0.94 + 0.12 * step(0.82, tuft) - 0.06 * step(tuft, 0.1);
        diffuseColor.rgb = mix(diffuseColor.rgb, moss, bsSurface.x);
        // 黑沙：细颗粒与顺岸的风纹，黑色地面最怕"一块死黑"。
        float grain = bsHash(floor(bsWorld.xz * 7.0)) * 0.6 + bsNoise(bsWorld.xz * 1.3) * 0.4;
        float ripple = sin(bsWorld.x * 0.9 + sin(bsWorld.z * 0.35) * 2.0) * 0.5 + 0.5;
        vec3 sand = diffuseColor.rgb * (0.86 + 0.24 * grain + 0.06 * ripple);
        diffuseColor.rgb = mix(diffuseColor.rgb, sand, bsSurface.y);`,
      )
  }
  material.customProgramCacheKey = () => 'black-sand-terrain-v1'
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
  for (const part of [createTerrain(), createSea(clock), createSurf(clock)]) {
    root.add(part.mesh)
    geometries.push(part.geometry)
    materials.push(part.material)
  }
  const rocks = createBlackSandRocks()
  root.add(rocks.group)
  const summit = new THREE.Group()
  summit.name = '火山口'
  placeLandmark(summit, definition, 'black-sand-volcano')
  root.add(summit)

  let disposed = false
  return {
    root,
    update(time) {
      if (!disposed && Number.isFinite(time)) clock.value = time
    },
    dispose() {
      if (disposed) return
      disposed = true
      geometries.forEach((g) => g.dispose())
      materials.forEach((m) => m.dispose())
      rocks.dispose()
      root.removeFromParent()
      root.clear()
    },
  }
}
