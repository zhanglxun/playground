import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import { HIGH_TIDE } from './tidalTerrain'

/**
 * 构件合批：研究报告 §7 的 `Kit` 模式。
 *
 * 栈道、亭子、灯塔、礁石都是几十到几百个规则零件。每个零件写入自己的顶点色（带一点明度
 * 抖动），再按材质分桶合并——同一种材质只有一次绘制，但每块木板深浅都不一样，
 * 不会"所有木板长同一张脸"。
 */
export class Kit {
  private readonly bins = new Map<THREE.Material, THREE.BufferGeometry[]>()
  private readonly colour = new THREE.Color()
  private readonly matrix = new THREE.Matrix4()
  private readonly quaternion = new THREE.Quaternion()
  private readonly up = new THREE.Vector3(0, 1, 0)

  constructor(private readonly random: () => number) {}

  /** 把一块几何（已在局部坐标）着色、变换后放进 `material` 的桶。 */
  add(
    material: THREE.Material,
    geometry: THREE.BufferGeometry,
    matrix: THREE.Matrix4,
    hex: number,
    jitter = 0.08,
  ): void {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    if (g !== geometry) geometry.dispose()
    g.applyMatrix4(matrix)
    this.colour.setHex(hex).multiplyScalar(1 + (this.random() - 0.5) * 2 * jitter)
    const count = g.getAttribute('position').count
    const colours = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) this.colour.toArray(colours, i * 3)
    g.setAttribute('color', new THREE.BufferAttribute(colours, 3))
    for (const name of Object.keys(g.attributes))
      if (name !== 'position' && name !== 'normal' && name !== 'color') g.deleteAttribute(name)
    const bin = this.bins.get(material)
    if (bin) bin.push(g)
    else this.bins.set(material, [g])
  }

  /** 方块：中心 `centre`、尺寸 `size`、绕 y 转 `yaw`。 */
  box(
    material: THREE.Material,
    centre: readonly [number, number, number],
    size: readonly [number, number, number],
    yaw: number,
    hex: number,
    jitter?: number,
  ): void {
    this.quaternion.setFromAxisAngle(this.up, yaw)
    this.matrix.compose(new THREE.Vector3(...centre), this.quaternion, new THREE.Vector3(1, 1, 1))
    this.add(material, new THREE.BoxGeometry(...size), this.matrix, hex, jitter)
  }

  /** 两点之间的圆杆（研究报告里的 `rod`）。 */
  rod(
    material: THREE.Material,
    a: THREE.Vector3,
    b: THREE.Vector3,
    radius: number,
    hex: number,
    segments = 6,
    jitter?: number,
  ): void {
    const direction = b.clone().sub(a)
    const length = direction.length()
    this.quaternion.setFromUnitVectors(this.up, direction.normalize())
    this.matrix.compose(
      a.clone().add(b).multiplyScalar(0.5),
      this.quaternion,
      new THREE.Vector3(1, 1, 1),
    )
    this.add(
      material,
      new THREE.CylinderGeometry(radius, radius, length, segments, 1),
      this.matrix,
      hex,
      jitter,
    )
  }

  /** 合并出每种材质一个网格。 */
  build(name: string): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = []
    for (const [material, geometries] of this.bins) {
      const merged = mergeGeometries(geometries, false)
      geometries.forEach((g) => g.dispose())
      if (!merged) continue
      merged.computeVertexNormals()
      const mesh = new THREE.Mesh(merged, material)
      mesh.name = `${name} · ${material.name}`
      mesh.castShadow = true
      mesh.receiveShadow = true
      meshes.push(mesh)
    }
    this.bins.clear()
    return meshes
  }
}

/** 所有带水渍线的材质共用的潮位 uniform。 */
export interface TideUniforms {
  tfTide: { value: number }
  tfTime: { value: number }
  tfNight: { value: number }
}

export function createTideUniforms(): TideUniforms {
  return { tfTide: { value: 0 }, tfTime: { value: 0 }, tfNight: { value: 0 } }
}

/**
 * 带"高潮水渍线"的材质：木桩、栈道桩脚、礁石、护坡石。
 *
 * 真实的潮间带上，每根桩、每块石头在高潮线以下都是一截深色——被海水泡出来的水渍，
 * 下半截还粘着白色藤壶。这条线全场同高（正好是最高潮位），远看会把所有竖向的东西连成
 * 一条水平的"潮痕"，是潮间带最可信的细节之一。正在水下的部分再暗一档（湿）。
 */
export function tideMarkedMaterial(
  name: string,
  uniforms: TideUniforms,
  options: { roughness?: number; facetted?: boolean; instanced?: boolean } = {},
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    name,
    vertexColors: true,
    roughness: options.roughness ?? 0.88,
    flatShading: options.facetted ?? false,
  })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader =
      'varying vec3 tmWorld;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 tmLocal = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        tmLocal = instanceMatrix * tmLocal;
        #endif
        tmWorld = (modelMatrix * tmLocal).xyz;`,
      )
    shader.fragmentShader =
      'varying vec3 tmWorld; uniform float tfTide;\n' +
      'float tmHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        {
          float markY = ${HIGH_TIDE.toFixed(3)} + 0.04 * sin(tmWorld.x * 1.3 + tmWorld.z * 0.7);
          float below = 1.0 - smoothstep(markY - 0.04, markY + 0.08, tmWorld.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.46, 0.44, 0.4), below);
          // 藤壶：水渍带里的小白点，越往下越密。
          vec2 q = vec2(tmWorld.x + tmWorld.z, tmWorld.y) * 9.0;
          vec2 cell = floor(q);
          float dotShape = 1.0 - smoothstep(0.12, 0.24, length(fract(q) - 0.5));
          float density = smoothstep(markY - 0.1, markY - 0.9, tmWorld.y);
          float barnacle = dotShape * step(1.0 - 0.45 * density, tmHash(cell)) * below;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.8, 0.74), barnacle * 0.75);
          // 正在水下：再暗一档。
          diffuseColor.rgb *= mix(1.0, 0.72, 1.0 - smoothstep(tfTide - 0.02, tfTide + 0.06, tmWorld.y));
        }`,
      )
  }
  material.customProgramCacheKey = () =>
    `tidal-tide-marked-v1-${options.instanced ? 'i' : 'm'}-${name}`
  return material
}
