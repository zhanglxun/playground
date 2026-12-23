import * as THREE from 'three'

import data from './polyfork/village.json'
import { DEEP_SEA } from './whaleBody'
import { fogFromSurface } from './waterFog'

export type VillageModel = keyof typeof data.models

interface Packed {
  credit: string
  palette: number[]
  position: string
  delta?: string
  colour: string
  index: string
}

/** 夜里会亮的颜色：窗玻璃和灯罩。 */
const GLOWS: Partial<Record<VillageModel, readonly number[]>> = {
  shack: [0x282020],
  hut: [0x884830],
  plate: [0x102848],
  thatch: [0x384050, 0x303848],
  porch: [0x283038],
  lantern: [0xe0b038],
  stall: [0xd0c080, 0xb86058],
  andon: [0xd8c898],
  bathhouse: [0x384040],
  shed: [0x384850],
  tent: [0x384850],
}
/** 火焰：不论昼夜都按自己的颜色发光。 */
const FLAMES: Partial<Record<VillageModel, readonly number[]>> = {
  campfire: [0xd8a840],
}
/** 两个姿态之间来回的快慢（弧度/秒）。 */
const TEMPO: Partial<Record<VillageModel, number>> = {
  mender: 2.1,
  carpenter: 4.6,
  feeder: 1.5,
  liner: 0.8,
  gull: 1.1,
  turtle: 1.7,
  netRack: 0.9,
  octopus: 1.3,
  washing: 1.4,
  campfire: 9,
  bather: 0.7,
  keeper: 0.6,
  camper: 0.9,
  kid: 3.2,
  dog: 1.6,
  crab: 1.8,
  dolphin: 5,
}

function bytes(text: string): ArrayBuffer {
  const raw = atob(text)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out.buffer
}

const STILL = [0, 0, 0] as const

/** 所有零件往这里堆，最后合成一个网格：整座渔村一次绘制。 */
export class VillageBuffer {
  private readonly position: number[] = []
  private readonly colour: number[] = []
  private readonly delta: number[] = []
  /** x = 相位，y = 快慢，z = 夜里发光。 */
  private readonly beat: number[] = []
  /** 三片滩地各自抬起来时，这个顶点跟着升降多少。 */
  private readonly grow: number[] = []

  add(
    name: VillageModel,
    matrix: THREE.Matrix4,
    paint?: readonly [match: number, to: number],
    phase = 0,
    grow: readonly [number, number, number] = STILL,
  ): void {
    const packed = data.models[name] as Packed
    const position = new Int16Array(bytes(packed.position)),
      delta = packed.delta ? new Int16Array(bytes(packed.delta)) : undefined,
      colour = new Uint8Array(bytes(packed.colour)),
      index = new Uint16Array(bytes(packed.index))
    const glows = GLOWS[name] ?? [],
      flames = FLAMES[name] ?? []
    const from = paint ? new THREE.Color(paint[0]).getHSL({ h: 0, s: 0, l: 0 }) : undefined
    const palette = packed.palette.map((hex) => {
      const c = new THREE.Color(hex)
      if (!paint || !from) return c
      // 同色系的深浅一起换：只看色相接近的，保留原来的明暗差。
      const own = c.getHSL({ h: 0, s: 0, l: 0 })
      if (Math.abs(own.h - from.h) > 0.045 || own.s < 0.12) return c
      const to = new THREE.Color(paint[1]).getHSL({ h: 0, s: 0, l: 0 })
      return c.setHSL(to.h, to.s, THREE.MathUtils.clamp(to.l + own.l - from.l, 0, 1))
    })
    const linear = new THREE.Matrix3().setFromMatrix4(matrix)
    const p = new THREE.Vector3(),
      d = new THREE.Vector3()
    const tempo = TEMPO[name] ?? 0
    for (const i of index) {
      p.fromArray(position, i * 3)
        .divideScalar(data.step)
        .applyMatrix4(matrix)
      this.position.push(p.x, p.y, p.z)
      if (delta)
        d.fromArray(delta, i * 3)
          .divideScalar(data.step)
          .applyMatrix3(linear)
      this.delta.push(d.x, d.y, d.z)
      this.grow.push(...grow)
      const tone = colour[i]!
      palette[tone]!.toArray(this.colour, this.colour.length)
      this.beat.push(
        phase,
        tempo,
        glows.includes(packed.palette[tone]!)
          ? 1
          : flames.includes(packed.palette[tone]!)
            ? 0.3
            : 0,
      )
    }
  }

  /** 自建的零件（鲸骨、鱼）：非索引几何，单色或自带颜色。 */
  addGeometry(
    geometry: THREE.BufferGeometry,
    colour: (p: THREE.Vector3) => THREE.Color,
    move?: (p: THREE.Vector3, out: THREE.Vector3) => void,
    tempo = 0,
  ): void {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    const at = g.getAttribute('position')
    const p = new THREE.Vector3(),
      d = new THREE.Vector3()
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i)
      this.position.push(p.x, p.y, p.z)
      colour(p).toArray(this.colour, this.colour.length)
      d.set(0, 0, 0)
      move?.(p, d)
      this.delta.push(d.x, d.y, d.z)
      this.beat.push(0, tempo, 0)
      this.grow.push(0, 0, 0)
    }
    if (g !== geometry) g.dispose()
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    for (const [name, source] of [
      ['position', this.position],
      ['color', this.colour],
      ['delta', this.delta],
      ['beat', this.beat],
      ['grow', this.grow],
    ] as const)
      g.setAttribute(name, new THREE.Float32BufferAttribute(source, 3))
    g.computeVertexNormals()
    g.userData.credits = [...new Set(Object.values(data.models).map(({ credit }) => credit))]
    return g
  }
}

export interface VillageMaterial {
  material: THREE.MeshStandardMaterial
  /** `lift`：飞天的程度；海水没了以后，深处的珊瑚礁石也跟着收起来。 */
  update(time: number, night: number, lift: number): void
  /** 滩地抬起的进度，0..3。 */
  setGrowth(growth: number): void
}

/** 渔村、小船、鱼和海龟共用的材质：两姿态动作、水下融色、夜里亮窗。 */
export function createVillageMaterial(lamps: readonly THREE.Vector2[]): VillageMaterial {
  const uniforms = {
    villageTime: { value: 0 },
    villageNight: { value: 0 },
    villageLift: { value: 0 },
    villageLamps: { value: lamps },
    villageGrown: { value: new THREE.Vector3() },
    villageDeep: { value: new THREE.Color(DEEP_SEA) },
  }
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    flatShading: true,
  })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader =
      'attribute vec3 delta; attribute vec3 beat; attribute vec3 grow; uniform vec3 villageGrown; uniform float villageTime; varying float vGlow; varying vec3 vSpot;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float villagePhase = beat.x;
        #ifdef USE_INSTANCING
          villagePhase += float(gl_InstanceID) * 1.9;
        #endif
        transformed += delta * (.5 - .5 * cos(villageTime * beat.y + villagePhase));
        transformed.y += dot(grow, villageGrown);
        // 还没轮到冒出来的（抬升量很大的那些）整个收走，不在深水里露出影子。
        transformed.y -= 900. * step(.5, dot(step(vec3(20.), grow), 1. - step(vec3(.02), villageGrown)));
        vGlow = beat.z;
        vec4 villageSpot = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          villageSpot = instanceMatrix * villageSpot;
        #endif
        vSpot = (modelMatrix * villageSpot).xyz;`,
      )
    fogFromSurface(shader, 'vSpot.y')
    shader.fragmentShader =
      `uniform float villageNight; uniform float villageLift; uniform vec2 villageLamps[${lamps.length}]; uniform vec3 villageDeep; varying float vGlow; varying vec3 vSpot;\n` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          if (villageLift > 0. && vSpot.y < mix(-60., -7., smoothstep(0., .12, villageLift))) discard;
          float under = max(0., -vSpot.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.72, .96, 1.), smoothstep(0., 4., under));
          diffuseColor.rgb = mix(diffuseColor.rgb, villageDeep, 1. - exp(-under * .075));`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          float lit = step(.5, vGlow) * villageNight;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .74, .4), lit * .85);
          totalEmissiveRadiance += vec3(1., .6, .24) * lit * 2.6;
          float flame = step(.2, vGlow) * (1. - step(.5, vGlow));
          totalEmissiveRadiance += vec3(1., .36, .05) * flame * (.45 + .75 * villageNight);
          // 灯下的人和墙也要被照亮，不能只有地面亮。
          float lampLight = 0.;
          for (int i = 0; i < ${lamps.length}; i++) {
            float r = length(vSpot.xz - villageLamps[i]);
            lampLight += exp(-r * r / 80.);
          }
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .66, .34) * min(1.3, lampLight) * villageNight * .62
            * step(0., vSpot.y) * exp(-max(0., vSpot.y - 5.) * .16);`,
        )
  }
  material.customProgramCacheKey = () => 'whale-village-v6'
  return {
    material,
    setGrowth(growth) {
      const part = (k: number) => THREE.MathUtils.clamp(growth - k, 0, 1)
      uniforms.villageGrown.value.set(part(0), part(1), part(2))
    },
    update(time, night, lift) {
      uniforms.villageLift.value = lift
      uniforms.villageTime.value = time
      uniforms.villageNight.value = night
    },
  }
}
