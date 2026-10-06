import * as THREE from 'three'

import { seedUnit } from '../shared/proceduralMath'
import type { RockSpot } from './blackSandRocks'

/**
 * 绕岩白沫：每块泡在水里的岸石外面一圈白沫，随浪一涌一涌地扩开、碎掉、退回。
 *
 * 概念图里岩岸最抓眼的就是这个——黑岩的每一块都镶着一圈白边，整圈岸就是一串黑白相间的
 * 高对比。浪带只认岸线，不认石头；这里按石头摆位单独加。
 *
 * 一个实例化批次：每块石头一片贴水面的方片，着色器里画环。每片有自己的相位（同一时刻有的在
 * 涌、有的在退），环的外缘随涌浪外推，环身用噪声打碎成蕾丝。
 */

/** 哪些石头要绕白沫：底部在水面附近或以下的。 */
export function foamRingSpots(spots: readonly RockSpot[]): RockSpot[] {
  return spots.filter((spot) => spot.position[1] < 0.6 && spot.size > 0.55)
}

export function createRockFoam(spots: readonly RockSpot[], clock: { value: number }) {
  const rings = foamRingSpots(spots)
  const geometry = new THREE.PlaneGeometry(1, 1)
  geometry.rotateX(-Math.PI / 2)
  const phase = new Float32Array(rings.length)
  rings.forEach(
    (spot, i) => (phase[i] = seedUnit(spot.position[0] * 3.1 + spot.position[2] * 1.7) * 6.28),
  )
  geometry.setAttribute('ringPhase', new THREE.InstancedBufferAttribute(phase, 1))
  // 受光材质：不受光的话夜里每块石头都镶着一圈纯白，比月光下的海亮得多。
  const material = new THREE.MeshStandardMaterial({
    color: 0xf6fbfb,
    roughness: 0.9,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.ringTime = clock
    shader.vertexShader =
      'attribute float ringPhase; varying float vPhase; varying vec2 vRingUv; varying vec2 vRingWorld;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPhase = ringPhase;
        vRingUv = position.xz * 2.0;
        vRingWorld = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xz;`,
      )
    shader.fragmentShader =
      'uniform float ringTime; varying float vPhase; varying vec2 vRingUv; varying vec2 vRingWorld;\n' +
      /* glsl */ `
      float rfHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float rfNoise(vec2 p){
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(rfHash(i), rfHash(i + vec2(1, 0)), u.x), mix(rfHash(i + vec2(0, 1)), rfHash(i + vec2(1, 1)), u.x), u.y);
      }
      ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        float d = length(vRingUv);
        float theta = atan(vRingUv.y, vRingUv.x);
        // 岩脚不是正圆：按方位起伏。
        float foot = 0.47 + 0.05 * sin(theta * 3.0 + vPhase) + 0.04 * sin(theta * 5.0 - vPhase);
        // 一涌一退：前 40% 外推（缓起缓停），之后慢慢收回、变淡。上一版前 30% 用 sin 起步，
        // 起点斜率最大，一圈白沫是"啪"地冒出来的。
        float cycle = fract(ringTime / 6.5 + vPhase / 6.2831853);
        float surge = smoothstep(0.0, 0.4, cycle) * (1.0 - smoothstep(0.4, 1.0, cycle));
        float outer = foot + 0.12 + 0.36 * surge + 0.05 * sin(theta * 7.0 + vPhase * 2.0);
        // 外缘软：0.3 宽的过渡，不是一道画出来的圆。
        float band = smoothstep(foot - 0.04, foot + 0.02, d) * (1.0 - smoothstep(outer - 0.3, outer + 0.04, d));
        // 贴着岩脚的一圈最白（浪拍上去碎成白水），往外碎成蕾丝。
        float lace = rfNoise(vRingWorld * 1.6 + ringTime * 0.15) * 0.65 + rfNoise(vRingWorld * 4.0) * 0.35;
        float hug = 1.0 - smoothstep(foot, foot + 0.12, d);
        float foam = band * max(hug, smoothstep(0.42, 0.62, lace)) * (0.55 + 0.45 * surge);
        diffuseColor.a *= foam;
        if (diffuseColor.a < 0.02) discard;`,
      )
  }
  material.customProgramCacheKey = () => 'black-sand-rock-foam-v3'
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, rings.length))
  mesh.name = '绕岩白沫'
  mesh.renderOrder = 4
  const matrix = new THREE.Matrix4()
  rings.forEach((spot, i) => {
    // 片宽 = 4 倍石头尺寸：uv 半径 0.5 处正好是岩脚（石头水平半径约 1 倍尺寸）。
    const diameter = spot.size * 4
    matrix.compose(
      new THREE.Vector3(spot.position[0], 0.07, spot.position[2]),
      new THREE.Quaternion(),
      new THREE.Vector3(diameter, 1, diameter),
    )
    mesh.setMatrixAt(i, matrix)
  })
  mesh.count = rings.length
  return {
    mesh,
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
