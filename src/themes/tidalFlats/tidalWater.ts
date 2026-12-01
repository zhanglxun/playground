import * as THREE from 'three'

import type { TideState } from './tidalTide'
import { tidalHeight } from './tidalTerrain'

/**
 * 随潮位升降的浊水海面。
 *
 * 和黑沙岸、翡翠孤峰的海面同一个结构（一大片半透明平面，按水深着色），区别有两点：
 *
 * 1. **水深是动的**：平面每帧被抬到潮位，水深 = 潮位 − 地面高度。所以这里烘的是
 *    **地面高度**而不是水深（半浮点纹理，浅水边缘要精确到厘米）。
 * 2. **水是浊的**：潮间带的水里悬浮着泥沙，浅处是茶褐橄榄、往外才是灰玉、深海。
 *    这是本主题和五个海岛主题在首屏就能区分开的关键（设计稿 §4.1 第 3 条）。
 *
 * 水线边缘（水深 < 2 厘米）透明度降到 0，和地面不会互相打架；水线上的白沫、刚退潮的
 * 湿痕都由地表着色器画（它知道精确的地面高度）。
 */

const AREA = { min: -280, size: 560, resolution: 896 } as const

export interface TidalWater {
  mesh: THREE.Mesh
  geometry: THREE.BufferGeometry
  material: THREE.MeshStandardMaterial
  heightTexture: THREE.DataTexture
  update(state: TideState, time: number): void
}

export function createTidalWater(): TidalWater {
  const n = AREA.resolution
  const data = new Uint16Array(n * n)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = AREA.min + ((i + 0.5) / n) * AREA.size
      const z = AREA.min + ((j + 0.5) / n) * AREA.size
      data[j * n + i] = THREE.DataUtils.toHalfFloat(tidalHeight(x, z))
    }
  const heightTexture = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.HalfFloatType)
  heightTexture.minFilter = heightTexture.magFilter = THREE.LinearFilter
  heightTexture.wrapS = heightTexture.wrapT = THREE.ClampToEdgeWrapping
  heightTexture.needsUpdate = true

  const uniforms = {
    twTide: { value: 0 },
    twTime: { value: 0 },
    twHeight: { value: heightTexture },
    twMirror: { value: new THREE.Color() },
  }
  const geometry = new THREE.PlaneGeometry(5200, 5200)
  geometry.rotateX(-Math.PI / 2)
  const material = new THREE.MeshStandardMaterial({
    color: 0x4e7a74,
    transparent: true,
    depthWrite: false,
    roughness: 0.5,
    metalness: 0.04,
  })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader =
      'varying vec3 twWorld;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntwWorld = (modelMatrix * vec4(position, 1.0)).xyz;',
      )
    shader.fragmentShader =
      /* glsl */ `
uniform float twTide; uniform float twTime; uniform sampler2D twHeight; uniform vec3 twMirror;
varying vec3 twWorld;
float twHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float twNoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(twHash(i), twHash(i + vec2(1, 0)), u.x), mix(twHash(i + vec2(0, 1)), twHash(i + vec2(1, 1)), u.x), u.y);
}
float twGround(vec2 p){
  vec2 uv = (p - ${AREA.min.toFixed(1)}) / ${AREA.size.toFixed(1)};
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return p.y > 0.0 ? -12.0 : 3.0;
  return texture2D(twHeight, uv).r;
}
` +
      shader.fragmentShader
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `#include <normal_fragment_maps>
          {
            // 潮间带的水很平：两层缓慢漂移的噪声，幅度比外海小；镜头拉远自动减弱，免得闪烁。
            float footprint = max(fwidth(twWorld.x), fwidth(twWorld.z));
            float detail = 1.0 - smoothstep(0.6, 2.4, footprint);
            vec2 pA = mat2(0.83, -0.56, 0.56, 0.83) * twWorld.xz * 0.09 + vec2(twTime * 0.04, twTime * 0.02);
            vec2 pB = mat2(0.42, 0.91, -0.91, 0.42) * twWorld.xz * 0.27 - vec2(twTime * 0.05, -twTime * 0.06);
            float e = 0.35;
            float hA = twNoise(pA), hB = twNoise(pB);
            vec2 gA = vec2(twNoise(pA + vec2(e, 0.0)) - hA, twNoise(pA + vec2(0.0, e)) - hA) / e;
            vec2 gB = vec2(twNoise(pB + vec2(e, 0.0)) - hB, twNoise(pB + vec2(0.0, e)) - hB) / e;
            vec2 grad = transpose(mat2(0.83, -0.56, 0.56, 0.83)) * gA * 0.09 * 0.8
              + transpose(mat2(0.42, 0.91, -0.91, 0.42)) * gB * 0.27 * 0.22 * detail;
            float shallow = 1.0 - smoothstep(0.3, 3.0, twTide - twGround(twWorld.xz));
            normal = normalize(normal + mat3(viewMatrix) * vec3(-grad.x, 0.0, -grad.y) * mix(0.7, 0.35, shallow));
          }`,
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
          float waterDepth = twTide - twGround(twWorld.xz);
          // 茶褐橄榄（泥上的薄水）→ 灰玉（近海）→ 深海。
          // 浅水不能比两岸湿泥亮，否则潮沟里的水读成白线（第三轮验收）。
          vec3 silt = vec3(0.25, 0.235, 0.155);
          vec3 jade = vec3(0.13, 0.3, 0.28);
          vec3 deep = vec3(0.045, 0.15, 0.21);
          vec3 tint = mix(silt, jade, smoothstep(0.2, 1.8, waterDepth));
          tint = mix(tint, deep, smoothstep(2.5, 9.0, waterDepth));
          // 泥沙羽流：浅水里一团团更黄更亮的浑水，慢慢漂。
          float plume = twNoise(twWorld.xz * 0.03 + vec2(twTime * 0.006, twTime * 0.004)) * 0.6
            + twNoise(twWorld.xz * 0.09 - twTime * 0.01) * 0.4;
          tint = mix(tint, vec3(0.42, 0.37, 0.24), smoothstep(0.55, 0.85, plume) * (1.0 - smoothstep(0.5, 3.0, waterDepth)) * 0.6);
          diffuseColor.rgb = tint;
          // 浊水很快就看不见底：40 厘米已经几乎不透明。水线边缘 2 厘米内完全透明。
          float edge = smoothstep(0.015, 0.09, waterDepth);
          float far = 1.0 - smoothstep(600.0, 820.0, max(abs(twWorld.x), abs(twWorld.z)));
          diffuseColor.a = mix(0.42, 0.93, smoothstep(0.05, 0.55, waterDepth)) * edge * far;`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `#include <emissivemap_fragment>
          // 天色倒影：平静的浅水映天最明显，深水略弱。
          totalEmissiveRadiance += twMirror * mix(0.24, 0.15, smoothstep(0.5, 4.0, waterDepth));`,
        )
  }
  material.customProgramCacheKey = () => 'tidal-flats-water-v4'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.renderOrder = 3
  mesh.name = '随潮位升降的浊水海面'
  mesh.userData.sceneElementId = 'tidal-flats-water'
  return {
    mesh,
    geometry,
    material,
    heightTexture,
    update(state, time) {
      mesh.position.y = state.level
      uniforms.twTide.value = state.level
      uniforms.twTime.value = time
      uniforms.twMirror.value.copy(state.mirror)
    },
  }
}
