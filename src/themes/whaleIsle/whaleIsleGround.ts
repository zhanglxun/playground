import * as THREE from 'three'

import { seedUnit, smoothstep, wobble } from '../shared/proceduralMath'
import { fogFromSurface, surfaceOnlyDepth } from './waterFog'
import { DEEP_SEA } from './whaleBody'
import { VILLAGE_LAMPS, lanePresence } from './whaleIsleLayout'
import {
  MAX_STAGE,
  SPRING,
  bareSkin,
  isleHeight,
  ridgeWeight,
  rimDistance,
  shoreDistance,
  springShelf,
} from './whaleIsleTerrain'
import { planToWorld } from './whaleShape'

const C = {
  meadow: new THREE.Color(0x8fbb62),
  meadowWarm: new THREE.Color(0xb3c56c),
  meadowCool: new THREE.Color(0x6fa65c),
  forest: new THREE.Color(0x4a7f50),
  sand: new THREE.Color(0xf3dfae),
  lane: new THREE.Color(0xdcc791),
  damp: new THREE.Color(0xd3bb8a),
  shallow: new THREE.Color(0x6fd2bd),
  mid: new THREE.Color(0x2fa3a6),
  deep: new THREE.Color(DEEP_SEA),
}

/** 花田的疏密：樱花落瓣和野花成片，不是均匀撒点。 */
export function bloomDensity(s: number, n: number): number {
  return smoothstep(wobble(s + 9, n * 1.4, 0.085) + 0.35 * wobble(s, n, 0.21), 0.36, 0.86)
}

function groundColour(out: THREE.Color, s: number, n: number, h: number, stage: number): void {
  const e = shoreDistance(s, n, stage)
  if (h > 0.02) {
    const edge = e + wobble(s, n, 0.33) * 1.3 + Math.sin(s * 0.7 + n * 0.3) * 0.4
    // 山坡再靠近后岸也是草，沙子只到坡脚。
    const grass = Math.max(smoothstep(edge, 7.2, 10.4), smoothstep(h, 3.5, 5.2))
    const patch = 0.6 * wobble(s, n, 0.13) + 0.6 * wobble(n + 20, -s, 0.19)
    out
      .copy(C.meadow)
      .lerp(C.meadowWarm, smoothstep(patch, 0.1, 0.8) * 0.6)
      .lerp(C.meadowCool, smoothstep(-patch, 0.1, 0.8) * 0.6)
    out.lerp(C.forest, smoothstep(ridgeWeight(s, n), 0.04, 0.4) * 0.9)
    // 村里踩出来的沙路。
    out.lerp(C.lane, lanePresence(s, n) * 0.85)
    const beach = new THREE.Color().copy(C.damp).lerp(C.sand, smoothstep(h, 0.7, 1.7))
    out.lerp(beach, 1 - grass)
    return
  }
  out
    .copy(C.damp)
    .lerp(C.shallow, smoothstep(-h, 0, 1.3))
    .lerp(C.mid, smoothstep(-h, 1.8, 6.5))
    .lerp(C.deep, smoothstep(-h, 4.5, 12))
    // 沙坡在两头淡进深水，不在鲸的脖子上切出一条硬边。
    .lerp(C.deep, smoothstep(Math.abs(s + 1), 50, 72) * smoothstep(-h, 0.3, 3))
}

/** 浅湾里沙子薄的地方，透出鲸皮的褶子和白斑。 */
function skinUnderSand(s: number, n: number, h: number): number {
  return (
    smoothstep(-h, 1.8, 3.6) *
    (1 - smoothstep(-h, 5.5, 10)) *
    smoothstep(wobble(s, n * 0.6, 0.12), 0.05, 0.5) *
    (1 - smoothstep(Math.abs(s + 1), 44, 58))
  )
}

const S = { from: -88, to: 88, count: 188 },
  N = { from: -58, to: 98, count: 167 }

interface GroundStage {
  /** x, y, z */
  position: Float32Array
  normal: Float32Array
  colour: Float32Array
  /** s, n, 露出鲸皮的程度（正 = 山坡上，负 = 浅湾里透出来） */
  plan: Float32Array
  rim: Float32Array
  index: number[]
}

/** 露出 `stage` 片滩地时的整张地面。 */
function buildGround(stage: number): GroundStage {
  const columns = S.count + 1,
    total = columns * (N.count + 1)
  const out: GroundStage = {
    position: new Float32Array(total * 3),
    normal: new Float32Array(0),
    colour: new Float32Array(total * 3),
    plan: new Float32Array(total * 3),
    rim: new Float32Array(total),
    index: [],
  }
  const { position, colour, plan, rim, index } = out
  const tint = new THREE.Color()
  for (let j = 0, v = 0; j <= N.count; j++)
    for (let i = 0; i <= S.count; i++, v++) {
      const s = S.from + ((S.to - S.from) * i) / S.count,
        n = N.from + ((N.to - N.from) * j) / N.count
      const h = isleHeight(s, n, stage)
      const [x, z] = planToWorld(s, n)
      position.set([x, h, z], v * 3)
      groundColour(tint, s, n, h, stage)
      tint.toArray(colour, v * 3)
      plan.set([s, n, h > 0 ? bareSkin(s, n) : -skinUnderSand(s, n, h)], v * 3)
      rim[v] = rimDistance(s, n, stage)
    }
  const height = (v: number) => position[v * 3 + 1]!
  for (let j = 0; j < N.count; j++)
    for (let i = 0; i < S.count; i++) {
      const a = j * columns + i,
        b = a + 1,
        c = a + columns,
        d = c + 1
      const h = height(a),
        right = height(b),
        below = height(c),
        across = height(d)
      // 全在深处的格子不画：那里本来就只剩海色，留着会盖住鲸身。
      if (Math.max(h, right, below) < -12) continue
      // 沿等高线方向剖开四边形：陡坡上交替剖分会露出一排梳齿。
      const bias = Math.abs(h - across) - Math.abs(right - below)
      if (Math.abs(bias) > 0.05 ? bias < 0 : (i + j) % 2) index.push(a, c, d, a, d, b)
      else index.push(a, c, b, b, c, d)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(position, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  // 水下法线放平：深处要和海床板同一个亮度才看不出边。
  const nrm = g.getAttribute('normal')
  const v = new THREE.Vector3(),
    up = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < nrm.count; i++) {
    const k = smoothstep(-height(i), 2, 9)
    if (k > 0) {
      v.fromBufferAttribute(nrm, i).lerp(up, k).normalize()
      nrm.setXYZ(i, v.x, v.y, v.z)
    }
  }
  out.normal = nrm.array as Float32Array
  g.dispose()
  return out
}

/** 岛的地面、沙滩和水下沙坡：`(s, n)` 平面上的一张网格，弯进世界坐标。 */
export function createIsleGround(): {
  mesh: THREE.Mesh
  /** `growth`：已经露出来的滩地片数，小数部分是正在抬起的那一片。 */
  setGrowth(growth: number): void
  update(time: number, night: number, lift: number): void
  dispose(): void
} {
  const stages = new Map<number, GroundStage>()
  const stageAt = (k: number) => {
    let found = stages.get(k)
    if (!found) stages.set(k, (found = buildGround(k)))
    return found
  }
  const first = stageAt(0)
  const geometry = new THREE.BufferGeometry()
  const live = (['position', 'normal', 'colour', 'plan', 'rim'] as const).map((key) => {
    const attribute = new THREE.BufferAttribute(first[key].slice(), key === 'rim' ? 1 : 3)
    geometry.setAttribute(key === 'colour' ? 'color' : key, attribute)
    return [key, attribute] as const
  })
  geometry.setIndex(first.index)
  let shown = 0,
    indexed = 0
  const setGrowth = (growth: number) => {
    const g = Math.min(MAX_STAGE, Math.max(0, growth))
    if (g === shown) return
    shown = g
    const low = Math.min(MAX_STAGE - 1, Math.floor(g))
    const from = stageAt(low),
      to = stageAt(low + 1),
      k = g - low
    for (const [key, attribute] of live) {
      const a = from[key],
        b = to[key],
        out = attribute.array
      for (let i = 0; i < out.length; i++) out[i] = a[i]! + (b[i]! - a[i]!) * k
      attribute.needsUpdate = true
    }
    const wanted = k > 0 ? low + 1 : low
    if (wanted !== indexed) {
      indexed = wanted
      geometry.setIndex(stageAt(wanted).index)
    }
    geometry.boundingSphere = null
  }
  const clock = { value: 0 }
  const glow = { value: 0 }
  const lifted = { value: 0 }
  // 夜里窗下和码头灯下的暖光：直接画在地面着色器里，不加真实光源。
  const lamps = [...VILLAGE_LAMPS].map(([s, n]) => new THREE.Vector2(...planToWorld(s, n)))
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.isleTime = clock
    shader.uniforms.isleGlow = glow
    shader.uniforms.isleLift = lifted
    shader.uniforms.isleDeep = { value: new THREE.Color(DEEP_SEA) }
    shader.uniforms.isleLamps = { value: lamps }
    shader.vertexShader =
      'attribute vec3 plan; attribute float rim; varying float isleRim; varying vec3 islePlan; varying vec3 isleWorld;\n' +
      shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nislePlan=plan; isleRim=rim; isleWorld=(modelMatrix*vec4(position,1.)).xyz;',
    )
    fogFromSurface(shader, 'isleWorld.y')
    shader.fragmentShader =
      `uniform float isleTime; uniform float isleGlow; uniform float isleLift; uniform vec3 isleDeep; varying float isleRim; uniform vec2 isleLamps[${lamps.length}]; varying vec3 isleWorld; varying vec3 islePlan;
      float isleHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      ` + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      // 深处只剩海色：顺着等高线收边。按格子收会留下一排锯齿，压在胸鳍和鲸身上很显眼。
      if(isleWorld.y<-12.) discard;
      // 飞起来以后，碗沿以外的沙坡跟着海水一起没了，露出下面真正的鲸身。
      if(isleLift>0. && isleWorld.y<0. && isleRim<mix(-70.,0.,smoothstep(0.,.12,isleLift))) discard;
      vec2 q=isleWorld.xz*.9;
      q+=vec2(sin(q.y*.63+isleTime*.38),cos(q.x*.57-isleTime*.29))*.62;
      float cells=abs(sin(q.x+sin(q.y*.7))+sin(q.y+cos(q.x*.6)));
      float caustic=pow(1.-smoothstep(.035,.3,cells),1.6);
      float wet=(1.-smoothstep(.6,4.6,-isleWorld.y))*(1.-smoothstep(-.1,.2,isleWorld.y));
      diffuseColor.rgb+=vec3(.05,.07,.055)*caustic*wet;
      // 草地上极淡的草丛颗粒，沙滩上是细沙——近看不至于是一块塑料。
      float land=smoothstep(.4,1.2,isleWorld.y);
      // 陡坡上按 xz 取样会拉成竖条，只留给平地。
      vec3 facet=cross(dFdx(isleWorld),dFdy(isleWorld));
      float level=smoothstep(.82,.97,abs(facet.y)/max(1e-6,length(facet)));
      float speck=mix(.5,isleHash(floor(isleWorld.xz*2.4)),level);
      diffuseColor.rgb*=1.+land*(speck-.5)*.055;
      // 鲸皮：顺着身子走的褶子，加几粒藤壶留下的白斑。山坡上是露出来的皮，水下只透出纹路。
      float across=islePlan.y+.7*sin(islePlan.x*.17)+.25*sin(islePlan.x*.41+islePlan.y);
      float fold=abs(fract(across/1.55)-.5)*2.;
      float crease=1.-smoothstep(.0,.34,fold);
      vec2 cell=islePlan.xy*1.5; vec2 id=floor(cell);
      vec2 jitter=vec2(isleHash(id),isleHash(id+7.3))*.5+.25;
      // 藤壶一小撮一小撮地长，不均匀撒点。
      float crowd=smoothstep(.25,.75,sin(islePlan.x*.53+1.)*sin(islePlan.y*.9+islePlan.x*.2));
      float fleck=crowd*step(.45,isleHash(id+3.1))*(1.-smoothstep(.12,.26,length(fract(cell)-jitter)));
      float bare=max(0.,islePlan.z), hidden=max(0.,-islePlan.z);
      vec3 hide=mix(vec3(.10,.18,.235),vec3(.18,.275,.325),smoothstep(.3,1.,fold));
      hide*=1.-.5*crease;
      // 温泉台地踩实的砂土。逐像素算：陡坡上按顶点插值会拉出一排尖刺。
      vec2 yard=(islePlan.xy-vec2(${SPRING.s.toFixed(1)},${SPRING.n.toFixed(1)}))/vec2(${SPRING.rs.toFixed(1)},${SPRING.rn.toFixed(1)});
      float worn=1.-smoothstep(.78,.98,length(yard)+.06*sin(islePlan.x*1.3)+.05*sin(islePlan.y*1.9+islePlan.x));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.60,.48,.27),worn*.8*step(0.,isleWorld.y));
      diffuseColor.rgb=mix(diffuseColor.rgb,hide,smoothstep(.2,.75,bare+(speck-.5)*.12));
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.5,.74,.86),hidden*crease*.7);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.86,.82),hidden*fleck*.3);
      // 沙坡越深越化进海色：外沿被切掉的那一圈在水下不能露出一道硬边。
      diffuseColor.rgb=mix(diffuseColor.rgb,isleDeep,smoothstep(6.5,11.5,-isleWorld.y));`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float lampLight=0.;
      for(int i=0;i<${lamps.length};i++){ float r=length(isleWorld.xz-isleLamps[i]); lampLight+=exp(-r*r/74.); }
      totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.62,.28)*lampLight*isleGlow*1.25;`,
    )
  }
  material.customProgramCacheKey = () => 'whale-isle-ground-v6'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = '岛 · 草地、沙滩与水下沙坡'
  mesh.userData.sceneElementId = 'whale-isle-ground'
  const depth = surfaceOnlyDepth(() => {}, {}, 'whale-isle-ground-depth-v1')
  mesh.customDepthMaterial = depth
  mesh.receiveShadow = true
  mesh.castShadow = true
  return {
    mesh,
    setGrowth,
    update: (time, night, lift) => {
      clock.value = time
      glow.value = night
      lifted.value = lift
    },
    dispose: () => {
      geometry.dispose()
      material.dispose()
      depth.dispose()
    },
  }
}

export interface PlantSpot {
  s: number
  n: number
  scale: number
  yaw: number
  kind: TreeKind
}
/** 樱花、圆冠橡、伞冠树、松、树蕨。 */
export const TREE_KINDS = ['blossom', 'oak', 'shade', 'pine', 'treeFern'] as const
export type TreeKind = (typeof TREE_KINDS)[number]

/** 林坡上的树：樱花集中在中间那座峰和村子背后，松树站在山脊和背面，温泉边是树蕨。 */
export function isleTrees(): PlantSpot[] {
  const result: PlantSpot[] = []
  for (let i = 0; i < 9000 && result.length < 150; i++) {
    const s = -62 + seedUnit(i * 3.17 + 1) * 122,
      n = -31 + seedUnit(i * 5.71 + 2) * 24
    const w = ridgeWeight(s, n)
    if (w < 0.16 || shoreDistance(s, n) < 4.5) continue
    // 背鳍周围留空，那块"月牙石"要露得出来；岩面和温泉也不能被树盖住。
    if (Math.hypot((s + 47) / 1.6, n + 5) < 7.5) continue
    if (bareSkin(s, n) > 0.1 || springShelf(s, n) > 0.12) continue
    // 岩面正前方（更靠镜头）的树冠会挡住它。
    if (bareSkin(s, n - 2) > 0.7) continue
    const scale = 1.05 + seedUnit(i * 9.1) * 0.75
    if (result.some((t) => Math.hypot(t.s - s, t.n - n) < 1.4 * (t.scale + scale) * 0.62)) continue
    const blossom = Math.exp(-Math.pow((s - 1) / 21, 2)) * 0.9
    const pine = 0.12 + 0.75 * smoothstep(-n, 19, 25)
    const pick = seedUnit(i * 2.9)
    const kind: TreeKind =
      Math.hypot((s + 22) / 1.7, n + 14.6) < 9.5 && pick < 0.45
        ? 'treeFern'
        : seedUnit(i * 11.3) < blossom
          ? 'blossom'
          : pick < pine
            ? 'pine'
            : pick < pine + (1 - pine) * 0.55
              ? 'oak'
              : 'shade'
    result.push({ s, n, scale, yaw: seedUnit(i * 4.4) * Math.PI * 2, kind })
  }
  return result
}
