import * as THREE from 'three'

import { outwardNormals, resamplePolygon } from '../shared/polygonField'
import { smoothstep } from '../shared/proceduralMath'
import { ISLANDS } from './cliffFortressLand'

/**
 * 迎浪外岸的推进浪脊。
 *
 * 概念图 rock-02 右侧外海有几道长长的白色浪脊，平行于海岸、一道接一道向岸推进，
 * 到崖脚碎成白沫；背风的湾里一道都没有。共用海（`coastSea`）只画贴岸的冲刷带，
 * 这一层单独做：
 *
 * - 只取**迎浪**那几段海岸（外法线朝 (0.8, -0.6)，即概念图右侧与远端外海），
 *   迎浪程度决定浪脊的强弱与在那一段是否出现。
 * - 每道浪脊是沿海岸平移出去的一条窄带；时间推着它从离岸 28 走到 3，
 *   走近时变亮变碎，靠岸前淡出。几道浪相位错开，永远有一道在路上。
 * - 顶点每帧由 CPU 推（几百个点，便宜），着色器只管浪脊的横截面与碎沫纹理。
 */

const WINDWARD = new THREE.Vector2(0.8, -0.6).normalize()
const FAR = 28
const NEAR = 3
const BANDS = 3
const PERIOD = 24

interface CoastPoint {
  x: number
  z: number
  nx: number
  nz: number
  exposure: number
  along: number
}

/** 迎浪的那几段海岸，按岛分段（段与段之间断开，不会跨过背风岸连成一条）。 */
export function windwardCoast(): CoastPoint[][] {
  const runs: CoastPoint[][] = []
  for (const island of ISLANDS) {
    if (island.id === 'fort') continue
    const outline = resamplePolygon(island.outline, 2)
    const normals = outwardNormals(outline)
    let run: CoastPoint[] = []
    let along = 0
    outline.forEach(([x, z], i) => {
      const [nx, nz] = normals[i]!
      // 湾口以南（主岛 z > 4）朝着的是湾与湾外的静水，概念图里那边没有浪脊。
      const open = island.id === 'main' ? 1 - smoothstep(z, -2, 6) : 1
      const exposure = smoothstep(nx * WINDWARD.x + nz * WINDWARD.y, 0.5, 0.9) * open
      if (i > 0) along += Math.hypot(x - outline[i - 1]![0], z - outline[i - 1]![1])
      if (exposure > 0.05) run.push({ x, z, nx, nz, exposure, along })
      else if (run.length) {
        if (run.length > 3) runs.push(run)
        run = []
      }
    })
    if (run.length > 3) runs.push(run)
  }
  return runs
}

export interface Swell {
  mesh: THREE.Mesh
  update: (time: number, daylight?: number) => void
  dispose: () => void
}

export function createSwell(): Swell {
  const runs = windwardCoast()
  const points = runs.flat()
  // 每道浪、每个海岸点两个顶点（浪脊前沿与后沿）。
  const vertexCount = BANDS * points.length * 2
  const positions = new Float32Array(vertexCount * 3)
  const uvs = new Float32Array(vertexCount * 2)
  const fade = new Float32Array(vertexCount)
  const indices: number[] = []
  let base = 0
  for (let band = 0; band < BANDS; band++) {
    for (const run of runs) {
      run.forEach((point, k) => {
        const v = base + k * 2
        uvs.set([point.along * 0.18, 0], v * 2)
        uvs.set([point.along * 0.18, 1], (v + 1) * 2)
        // 段两端淡出，浪脊不会齐刷刷地断在某一点。
        const ends = smoothstep(k, 0, 3) * smoothstep(run.length - 1 - k, 0, 3)
        fade[v] = fade[v + 1] = point.exposure * ends
        if (k < run.length - 1) indices.push(v, v + 2, v + 1, v + 1, v + 2, v + 3)
      })
      base += run.length * 2
    }
  }
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', position)
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  const strength = new THREE.BufferAttribute(new Float32Array(vertexCount), 1).setUsage(
    THREE.DynamicDrawUsage,
  )
  geometry.setAttribute('swellStrength', strength)
  geometry.setIndex(indices)
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { time: { value: 0 }, light: { value: 1 } },
    vertexShader: `attribute float swellStrength; varying vec2 vUv; varying float vStrength;
      void main(){ vUv=uv; vStrength=swellStrength; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float time; uniform float light; varying vec2 vUv; varying float vStrength;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      void main(){
        // 横截面：前沿（v=0）一道亮白的浪顶，往后拖一截渐淡的白沫。
        float crest=exp(-pow((vUv.y-.3)/.24,2.));
        float trail=(1.-smoothstep(.35,1.,vUv.y))*.5;
        // 沿岸方向碎开：浪脊是一段一段的，不是一条连续的白线。
        float broken=smoothstep(.42,.78,noise(vec2(vUv.x*.9,time*.12))+noise(vec2(vUv.x*4.,vUv.y*3.-time*.3))*.4);
        float lace=smoothstep(.55,.8,noise(vec2(vUv.x*9.,vUv.y*6.+time*.2)));
        float alpha=(crest*broken*.85+trail*lace*broken)*vStrength;
        if(alpha<.01)discard;
        // 不受光的材质：白沫的亮度随日照压下去，夜里不会是一道道雪白的线。
        gl_FragColor=vec4(vec3(.95,.98,.97)*light,alpha*(.35+.65*light));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = '迎浪外岸浪脊'
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  mesh.userData.skipShadow = true

  const update = (time: number, daylight = 1) => {
    material.uniforms.time!.value = time
    material.uniforms.light!.value = 0.2 + 0.8 * THREE.MathUtils.smoothstep(daylight, 0.1, 0.7)
    let v = 0
    for (let band = 0; band < BANDS; band++) {
      // 这一道浪走到哪里了：0 = 刚在外海出现，1 = 到了崖脚。
      const progress = (((time / PERIOD + band / BANDS) % 1) + 1) % 1
      const distance = FAR + (NEAR - FAR) * progress
      // 远处淡入、近岸变亮、贴岸前淡出（交给贴岸冲刷带）。
      const life = smoothstep(progress, 0, 0.18) * (1 - smoothstep(progress, 0.82, 1))
      const brightness = life * (0.45 + 0.55 * progress)
      for (const run of runs)
        for (const point of run) {
          // 离岸远时浪脊宽一些（涌），近岸窄而亮（将碎）。
          const width = 4.2 - 2 * progress
          for (const back of [0, width]) {
            const d = distance + back
            positions.set([point.x + point.nx * d, 0.08, point.z + point.nz * d], v * 3)
            strength.setX(v, brightness * fade[v]!)
            v++
          }
        }
    }
    position.needsUpdate = true
    strength.needsUpdate = true
  }
  update(0)
  return {
    mesh,
    update,
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
