import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import { seedUnit } from '../shared/proceduralMath'
import { fogFromSurface, surfaceOnlyDepth } from './waterFog'
import type { WhaleActing } from './whaleDirector'
import {
  BLOWHOLE,
  BODY_FROM,
  BODY_TO,
  DIP_FROM,
  DIP_TO,
  EYE,
  FLUKE_ARC,
  HEAD_ARC,
  HEAD_JOINT,
  PLAN_RADIUS,
  SPINE_Y,
  TAIL_ARC,
  TAIL_JOINT,
  WHALE_SCALE,
  bodyBottom,
  bodySection,
  bodyTop,
  bodyWidthAt,
  flukePoint,
  pectoralPoint,
  whaleLocal,
  type Point3,
} from './whaleShape'

/** 深海的底色：海床板和没入深处的鲸身都收敛到它，两者才分不出边界。 */
export const DEEP_SEA = 0x0b5474

const SKIN = {
  back: new THREE.Color(0x3b5a72),
  flank: new THREE.Color(0x2b465f),
  belly: new THREE.Color(0xd5dcd6),
  finWhite: new THREE.Color(0xc3d2d6),
  moss: new THREE.Color(0x72955f),
  barnacle: new THREE.Color(0xd9d3bf),
  dorsal: new THREE.Color(0x7b929b),
}

/**
 * 形变函数的 GLSL 版，与 `whaleShape.ts` 的 `bendWhale` + `planToWorld` 逐式对应。
 * 输入直体空间的位置与法线，输出世界空间。
 */
const DEFORM_GLSL = /* glsl */ `
attribute float finReach;
uniform vec4 whalePose; // head, tail, fluke, flap
uniform float whaleDip;
vec3 whaleArc(float u, float angle, float len) {
  float t = clamp(u, 0., len);
  float k = angle / len;
  float phi = k * t;
  if (abs(angle) < 1e-3) return vec3(t, .5 * k * t * t, phi);
  return vec3(sin(phi) / k, (1. - cos(phi)) / k, phi);
}
void whaleDeform(inout vec3 p, inout vec3 nrm) {
  // 胸鳍：越靠鳍尖摆得越高，像翅膀一样有一个柔软的弯。
  float reach = abs(finReach);
  p.y += whalePose.w * 60. * pow(reach, 1.7);
  nrm.z -= sign(finReach) * whalePose.w * 1.7 * pow(reach, .7) * nrm.y;
  float sink = whaleDip * smoothstep(${DIP_FROM.toFixed(1)}, ${DIP_TO.toFixed(1)}, p.x);
  float v = p.y - (${SPINE_Y.toFixed(1)});
  float phi = 0.;
  if (p.x > ${HEAD_JOINT.toFixed(1)}) {
    float u = p.x - ${HEAD_JOINT.toFixed(1)};
    vec3 a = whaleArc(u, whalePose.x, ${HEAD_ARC.toFixed(1)});
    float rest = max(0., u - ${HEAD_ARC.toFixed(1)});
    phi = a.z;
    p.x = ${HEAD_JOINT.toFixed(1)} + a.x + rest * cos(phi) - v * sin(phi);
    p.y = ${SPINE_Y.toFixed(1)} + a.y + rest * sin(phi) + v * cos(phi);
  } else if (p.x < ${TAIL_JOINT.toFixed(1)}) {
    float u = ${TAIL_JOINT.toFixed(1)} - p.x;
    vec3 a = whaleArc(u, whalePose.y, ${TAIL_ARC.toFixed(1)});
    float u2 = max(0., u - ${TAIL_ARC.toFixed(1)});
    vec3 b = whaleArc(u2, whalePose.z, ${FLUKE_ARC.toFixed(1)});
    float rest = max(0., u2 - ${FLUKE_ARC.toFixed(1)});
    vec2 l = b.xy + rest * vec2(cos(b.z), sin(b.z));
    vec2 c = a.xy + vec2(l.x * cos(a.z) - l.y * sin(a.z), l.x * sin(a.z) + l.y * cos(a.z));
    float turn = a.z + b.z;
    p.x = ${TAIL_JOINT.toFixed(1)} - c.x + v * sin(turn);
    p.y = ${SPINE_Y.toFixed(1)} + c.y + v * cos(turn);
    phi = -turn;
  }
  nrm.xy = vec2(nrm.x * cos(phi) - nrm.y * sin(phi), nrm.x * sin(phi) + nrm.y * cos(phi));
  float yaw = p.x / ${PLAN_RADIUS.toFixed(1)};
  float r = ${PLAN_RADIUS.toFixed(1)} - p.z;
  p = vec3(r * sin(yaw), p.y - sink, ${PLAN_RADIUS.toFixed(1)} - r * cos(yaw));
  nrm = normalize(vec3(nrm.x * cos(yaw) - nrm.z * sin(yaw), nrm.y, nrm.x * sin(yaw) + nrm.z * cos(yaw)));
}
`

interface Patch {
  rows: number
  cols: number
  closed?: boolean
  flip?: boolean
  at(row: number, col: number): Point3
  colour(p: Point3, row: number, col: number, out: THREE.Color): void
  reach?(row: number, col: number): number
}

/** 参数曲面 → 带颜色与鳍尖度的网格（直体空间）。 */
function patchGeometry(patch: Patch): THREE.BufferGeometry {
  const position: number[] = [],
    color: number[] = [],
    reach: number[] = [],
    index: number[] = []
  const tint = new THREE.Color()
  const { rows, cols } = patch
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j <= cols; j++) {
      const p = patch.at(i / rows, j / cols)
      position.push(...p)
      patch.colour(p, i / rows, j / cols, tint)
      color.push(tint.r, tint.g, tint.b)
      reach.push(patch.reach?.(i / rows, j / cols) ?? 0)
      if (i < rows && j < cols) {
        const a = i * (cols + 1) + j,
          b = a + 1,
          c = a + cols + 1,
          d = c + 1
        if (patch.flip) index.push(a, c, b, b, c, d)
        else index.push(a, b, c, b, d, c)
      }
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  g.setAttribute('finReach', new THREE.Float32BufferAttribute(reach, 1))
  g.setIndex(index)
  g.computeVertexNormals()
  if (patch.closed) weldSeam(g, rows, cols)
  return g
}

/** 闭合剖面首尾两列位置相同，法线各算各的会留一条缝；平均一下。 */
function weldSeam(g: THREE.BufferGeometry, rows: number, cols: number): void {
  const n = g.getAttribute('normal')
  const a = new THREE.Vector3(),
    b = new THREE.Vector3()
  for (let i = 0; i <= rows; i++) {
    const first = i * (cols + 1),
      last = first + cols
    a.fromBufferAttribute(n, first).add(b.fromBufferAttribute(n, last)).normalize()
    n.setXYZ(first, a.x, a.y, a.z)
    n.setXYZ(last, a.x, a.y, a.z)
  }
}

function skinColour(p: Point3, out: THREE.Color): void {
  const [s, y, n] = p
  const top = bodyTop(s),
    bottom = bodyBottom(s)
  const down = THREE.MathUtils.clamp((top - y) / Math.max(1, top - bottom), 0, 1)
  out.copy(SKIN.back).lerp(SKIN.flank, THREE.MathUtils.smoothstep(down, 0.02, 0.3))
  const belly = THREE.MathUtils.smoothstep(down, 0.42, 0.62)
  out.lerp(SKIN.belly, belly * THREE.MathUtils.smoothstep(s, -60, 20))
  // 深浅不一的旧伤和斑块，免得整片背是一个颜色。
  const mottle =
    Math.sin(s * 0.31 + Math.sin(n * 0.4) * 2) * Math.cos(n * 0.27 - s * 0.11) * 0.5 +
    Math.sin(s * 0.83 + n * 0.61) * 0.25
  out.multiplyScalar(1 + mottle * 0.13)
  // 岛缘的苔：从草地自然过渡到"礁石"，越往头尾越稀。
  const from = s > 0 ? s - 62 : -58 - s
  const moss =
    (1 - THREE.MathUtils.smoothstep(from + mottle * 11, 1, 19)) *
    (1 - THREE.MathUtils.smoothstep(down, 0.03, 0.17))
  out.lerp(SKIN.moss, moss * 0.78)
}

/** 藤壶：贴在身体表面的小火山口。成簇长，避开眼睛。 */
function barnacles(): THREE.BufferGeometry[] {
  const shell = new THREE.CylinderGeometry(0.42, 1, 0.8, 6, 1, true)
  const cup = new THREE.CircleGeometry(0.42, 6)
  cup.rotateX(-Math.PI / 2)
  cup.translate(0, 0.42, 0)
  const parts: THREE.BufferGeometry[] = []
  const clusters: readonly (readonly [number, number, number, number])[] = [
    // s, 绕身角, 簇半径, 个数
    [121, 0.25, 5, 16],
    [112, 1.12, 4, 11],
    [101, -0.35, 5, 12],
    [86, 1.02, 4.5, 10],
    [76, 0.62, 4, 8],
    [-74, 0.5, 4, 9],
    [-86, -0.4, 3, 7],
  ]
  const point = new THREE.Vector3(),
    ds = new THREE.Vector3(),
    da = new THREE.Vector3(),
    normal = new THREE.Vector3()
  let seed = 5
  for (const [cs, ca, radius, count] of clusters)
    for (let i = 0; i < count; i++) {
      seed += 1
      const r = Math.sqrt(seedUnit(seed * 3.1)) * radius
      const t = seedUnit(seed * 7.7) * Math.PI * 2
      const s = cs + Math.cos(t) * r
      const a = ca + (Math.sin(t) * r) / 20
      if (Math.hypot(s - EYE.s, bodySection(s, a)[1] - EYE.y) < 5.5) continue
      point.set(...bodySection(s, a))
      ds.set(...bodySection(s + 0.5, a)).sub(point)
      da.set(...bodySection(s, a + 0.03)).sub(point)
      normal.crossVectors(da, ds).normalize()
      if (normal.dot(new THREE.Vector3(0, point.y + 12, point.z)) < 0) normal.negate()
      const size = 0.45 + seedUnit(seed * 13.3) * 0.85
      const matrix = new THREE.Matrix4().compose(
        point,
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal),
        new THREE.Vector3(size, size, size),
      )
      for (const [source, dark] of [
        [shell, 1],
        [cup, 0.35],
      ] as const) {
        const g = source.clone().applyMatrix4(matrix)
        g.deleteAttribute('uv')
        const vertices = g.getAttribute('position').count
        const shade = dark * (0.82 + seedUnit(seed * 5.9) * 0.25)
        const colour = new Float32Array(vertices * 3)
        for (let v = 0; v < vertices; v++)
          SKIN.barnacle
            .clone()
            .multiplyScalar(shade)
            .toArray(colour, v * 3)
        g.setAttribute('color', new THREE.BufferAttribute(colour, 3))
        g.setAttribute('finReach', new THREE.BufferAttribute(new Float32Array(vertices), 1))
        parts.push(g)
      }
    }
  shell.dispose()
  cup.dispose()
  return parts
}

/** 整条鲸合成一个网格：身体、尾鳍、两只胸鳍、背鳍（岛上的"月牙石"）、藤壶。 */
export function buildWhaleGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    patchGeometry({
      rows: 170,
      cols: 56,
      closed: true,
      // 头尾两端加密：曲率都在那里。
      at: (i, j) => {
        const u = i - 0.055 * Math.sin(i * Math.PI * 2)
        const s = BODY_FROM + (BODY_TO - BODY_FROM) * (1 - Math.pow(1 - u, 1.22))
        const a = j * Math.PI * 2
        const p = bodySection(s, a)
        // 吻部到眼睛之间隆起一道中脊，座头鲸的辨识点。
        if (s > 74) {
          const keel = Math.exp(-Math.pow(p[2] / 2.4, 2)) * THREE.MathUtils.smoothstep(s, 84, 100)
          if (Math.cos(a) > 0) p[1] += keel * 0.9 * (1 - THREE.MathUtils.smoothstep(s, 122, 132))
        }
        return p
      },
      colour: (p, _i, _j, out) => skinColour(p, out),
    }),
  ]
  for (const side of [1, -1] as const)
    parts.push(
      patchGeometry({
        rows: 60,
        cols: 12,
        flip: side < 0,
        at: (i, j) => flukePoint(i * 2 - 1, j, side),
        colour: (p, i, j, out) => {
          const a = Math.abs(i * 2 - 1)
          out.copy(SKIN.back).multiplyScalar(0.94 + 0.1 * Math.sin(p[2] * 0.5 + p[0] * 0.35))
          // 尾鳍腹面的白斑：举尾时正对镜头的那一面，每头座头鲸都不一样，等于它的指纹。
          if (side < 0) {
            const patch =
              THREE.MathUtils.smoothstep(a, 0.16, 0.34) *
              (1 - THREE.MathUtils.smoothstep(j + 0.12 * Math.sin(p[2] * 0.9), 0.6, 0.86)) *
              (1 - THREE.MathUtils.smoothstep(a, 0.8, 0.97))
            out.lerp(SKIN.finWhite, patch * 0.9)
          }
        },
      }),
    )
  for (const flank of [1, -1] as const)
    for (const side of [1, -1] as const)
      parts.push(
        patchGeometry({
          rows: 56,
          cols: 10,
          flip: side * flank < 0,
          at: (i, j) => pectoralPoint(i, j, side, flank),
          colour: (_p, i, j, out) => {
            out.copy(SKIN.flank)
            const white = THREE.MathUtils.smoothstep(i + 0.16 * Math.sin(j * 9 + i * 14), 0.16, 0.5)
            out.lerp(SKIN.finWhite, side > 0 ? white * 0.72 : 0.92)
          },
          reach: (i) => flank * i,
        }),
      )
  // 背鳍：沉睡时是岛尾一块弯弯的"月牙石"。沿一条后弯的中线放样，截面是扁椭圆，敦实不成片。
  parts.push(
    patchGeometry({
      rows: 26,
      cols: 24,
      closed: true,
      flip: true,
      at: (i, j) => {
        const a = j * Math.PI * 2
        const taper = Math.sqrt(Math.max(0, 1 - Math.pow(i, 2.1)))
        const s = -43 - 12 * Math.pow(i, 1.9) + Math.cos(a) * (4.4 * taper + 1.8 * (1 - i) ** 3)
        const n = -5 + Math.sin(a) * (2 * taper + 1.2 * (1 - i) ** 3)
        return [s, 1 + i * 16 + Math.cos(a) * 1.6 * i * taper, n]
      },
      colour: (p, i, j, out) => {
        out.copy(SKIN.dorsal).multiplyScalar(0.94 + 0.1 * Math.sin(p[1] * 1.3 + j * 9))
        const moss = 1 - THREE.MathUtils.smoothstep(i + 0.09 * Math.sin(j * 19), 0.22, 0.46)
        out.lerp(SKIN.moss, moss * 0.85)
      },
    }),
  )
  parts.push(...barnacles())
  const plain = parts.map((g) => (g.index ? g.toNonIndexed() : g))
  const merged = mergeGeometries(plain, false)
  for (const g of [...parts, ...plain]) g.dispose()
  if (!merged) throw new Error('鲸身几何无法合并')
  return merged
}

function applyDeform(shader: { vertexShader: string }): void {
  shader.vertexShader = DEFORM_GLSL + shader.vertexShader
}

export interface WhaleBody {
  group: THREE.Group
  update(acting: Readonly<WhaleActing>, time: number, night: number): void
  dispose(): void
}

export function createWhaleBody(): WhaleBody {
  const group = new THREE.Group()
  group.name = '鲸'
  group.scale.setScalar(WHALE_SCALE)
  const geometry = buildWhaleGeometry()
  const uniforms = {
    whalePose: { value: new THREE.Vector4() },
    whaleDip: { value: 0 },
    whaleTime: { value: 0 },
    whaleGlow: { value: 0 },
    whaleAwake: { value: 0 },
    whaleLevel: { value: 0 },
    whaleDeep: { value: new THREE.Color(DEEP_SEA) },
  }
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.52,
    metalness: 0.02,
  })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    applyDeform(shader)
    shader.vertexShader =
      'varying vec3 vStraight; varying vec3 vSeaPos; varying float vReach;\n' + shader.vertexShader
    fogFromSurface(shader, 'vSeaPos.y')
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <beginnormal_vertex>',
        `vec3 whaleP = position; vec3 objectNormal = vec3(normal);
        vStraight = position; vReach = abs(finReach);
        whaleDeform(whaleP, objectNormal);
        vSeaPos = whaleP * ${WHALE_SCALE.toFixed(2)};`,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = whaleP;')
    shader.fragmentShader =
      `varying vec3 vStraight; varying vec3 vSeaPos; varying float vReach;
      uniform float whaleTime; uniform float whaleGlow; uniform float whaleAwake; uniform float whaleLevel; uniform vec3 whaleDeep;
      float whaleHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      ` + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float ws = vStraight.x, wy = vStraight.y, wn = vStraight.z;
        // 嘴线：从吻端往后微微下弯，到眼睛前下方上翘——鲸的"微笑"。
        float jawT = clamp((132. - ws) / 40., 0., 1.);
        float jawY = -5.6 - 4.2 * sin(jawT * 2.5) + 3.1 * jawT * jawT;
        float onHead = smoothstep(90., 93., ws);
        float jaw = onHead * (1. - smoothstep(.12, .5, abs(wy - jawY)));
        diffuseColor.rgb *= 1. - .62 * jaw;
        // 喉腹褶：嘴线以下、一直到岛的前缘，纵向的凹槽。
        float below = smoothstep(.4, 2.2, jawY - wy) * smoothstep(48., 66., ws);
        float groove = abs(fract(atan(wy + 14., abs(wn)) * 9.5) - .5) * 2.;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.70, .77, .77), below * .72);
        diffuseColor.rgb *= 1. - below * .5 * (1. - smoothstep(.1, .5, groove));
        // 喷水孔：平时是一口温泉，抬起头才看得见它长在哪儿。
        float vent = length(vec2((ws - ${BLOWHOLE.s.toFixed(1)}) / 3.4, wn / 2.2)) + .06 * sin(atan(wn, ws - ${BLOWHOLE.s.toFixed(1)}) * 3.);
        float onTop = step(0., wy) * (1. - step(.001, vReach));
        float spring = onTop * (1. - smoothstep(.72, .8, vent));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.36, .42, .4), onTop * (1. - smoothstep(.84, 1.2, vent)));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.1, .5, .5), vec3(.42, .82, .74), smoothstep(.1, .75, vent)), spring);
        // 水下：越深越融进海色。浅处先偏青，像隔着一层水。
        float under = max(0., whaleLevel - vSeaPos.y);
        float fade = 1. - exp(-under * mix(vReach > .001 ? .9 : .42, .085, whaleAwake));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.42, .92, 1.02), smoothstep(0., 4., under));
        // 睡着时只剩一片比海水略深的暗影：看得见，但说不清是什么。
        vec3 abyss = whaleDeep * (1. - .2 * (1. - whaleAwake) * exp(-under * .045) * (1. - step(.001, vReach)));
        diffuseColor.rgb = mix(diffuseColor.rgb, abyss, fade);
        // 出水的一圈总是湿的、更暗。
        float dry = vSeaPos.y - whaleLevel;
        diffuseColor.rgb *= 1. - .22 * (1. - smoothstep(.2, 2.6, dry)) * step(0., dry);`,
      )
      .replace(
        '#include <lights_fragment_begin>',
        `// 深处的鲸腹不接影子：海床板没有影子，它有的话就会露出轮廓。
        bool dryShadow = receiveShadow && fade < .45;
        #define receiveShadow dryShadow
        #include <lights_fragment_begin>
        #undef receiveShadow`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 1., max(fade, .0));`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = normalize(mix(normal, normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz), fade));`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // 星斑：夜里沿体侧亮起的一条条光点，光从头往尾巡过去（与鲸歌同拍，见设计稿 §6）。
        vec2 cell = vec2(ws * .42, atan(wn, wy + 14.) * 11.);
        vec2 id = floor(cell);
        vec2 jitter = vec2(whaleHash(id), whaleHash(id + 7.3)) * .5 + .25;
        float dotSize = mix(.09, .34, whaleHash(id + 3.1));
        float lane = step(.55, whaleHash(vec2(id.y, 2.))) * step(.42, whaleHash(id + 19.));
        float onBody = (1. - step(.001, vReach)) * smoothstep(-108., -100., ws)
          * (1. - step(ws, -30.) * step(2., wy));
        float spark = onBody * lane * (1. - smoothstep(dotSize * .45, dotSize, length(fract(cell) - jitter)));
        float pulse = .32 + .68 * pow(.5 + .5 * sin(ws * .055 + whaleTime * 1.15), 3.);
        totalEmissiveRadiance += vec3(.1, .5, .46) * spring * whaleGlow * (1. - fade);
        totalEmissiveRadiance += vec3(.12, .8, 1.) * spark * pulse * whaleGlow * 2.3 * exp(-under * .06);`,
      )
  }
  material.customProgramCacheKey = () => 'whale-skin-v5'
  const depth = surfaceOnlyDepth(
    (shader) => {
      applyDeform(shader)
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `vec3 whaleP = position; vec3 whaleN = vec3(0., 1., 0.);
        whaleDeform(whaleP, whaleN);
        vec3 transformed = whaleP;`,
      )
    },
    uniforms,
    'whale-depth-v3',
  )

  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = '鲸身 · 尾鳍 · 胸鳍'
  mesh.customDepthMaterial = depth
  mesh.castShadow = true
  mesh.receiveShadow = true
  // 顶点在着色器里搬家，几何自带的包围球不可信。
  mesh.frustumCulled = false
  group.add(mesh)

  // —— 眼睛 ——
  const eye = new THREE.Group()
  eye.name = '鲸眼'
  const ball = new THREE.SphereGeometry(EYE.radius, 64, 48)
  const ballColour: number[] = []
  const p = ball.getAttribute('position')
  const tint = new THREE.Color()
  for (let i = 0; i < p.count; i++) {
    // 局部 +z 朝外。瞳孔 → 琥珀虹膜 → 深色外圈。
    const off = Math.acos(THREE.MathUtils.clamp(p.getZ(i) / EYE.radius, -1, 1))
    tint.setHex(off < 0.46 ? 0x07090d : off < 0.8 ? 0xa8692c : off < 0.92 ? 0x3d2412 : 0x141d26)
    ballColour.push(tint.r, tint.g, tint.b)
  }
  ball.setAttribute('color', new THREE.Float32BufferAttribute(ballColour, 3))
  const ballMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.12,
    emissive: 0xffa63d,
    emissiveIntensity: 0,
  })
  const lidGeometry = new THREE.SphereGeometry(
    EYE.radius * 1.12,
    24,
    10,
    0,
    Math.PI * 2,
    0,
    Math.PI / 2,
  )
  const lidMaterial = new THREE.MeshStandardMaterial({ color: 0x35526a, roughness: 0.6 })
  const glintGeometry = new THREE.SphereGeometry(0.34, 10, 8)
  const glintMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff })
  const eyeball = new THREE.Mesh(ball, ballMaterial)
  const upper = new THREE.Mesh(lidGeometry, lidMaterial)
  const lower = new THREE.Mesh(lidGeometry, lidMaterial)
  const glint = new THREE.Mesh(glintGeometry, glintMaterial)
  glint.position.set(-0.55, 0.62, EYE.radius * 0.9)
  eye.add(eyeball, upper, lower, glint)
  group.add(eye)

  const eyeN = bodyWidthAt(EYE.s, EYE.y) - EYE.radius * 0.72
  const origin = new THREE.Vector3(),
    ds = new THREE.Vector3(),
    dy = new THREE.Vector3(),
    dn = new THREE.Vector3(),
    basis = new THREE.Matrix4()

  return {
    group,
    update(acting, time, night) {
      uniforms.whalePose.value.set(acting.head, acting.tail, acting.fluke, acting.flap)
      uniforms.whaleDip.value = acting.dip
      uniforms.whaleTime.value = time
      uniforms.whaleAwake.value = acting.awake
      uniforms.whaleLevel.value = acting.level
      uniforms.whaleGlow.value = night * (0.12 + 0.88 * acting.awake)
      origin.set(...whaleLocal(EYE.s, EYE.y, eyeN, acting))
      ds.set(...whaleLocal(EYE.s + 1, EYE.y, eyeN, acting))
        .sub(origin)
        .normalize()
      dy.set(...whaleLocal(EYE.s, EYE.y + 1, eyeN, acting))
        .sub(origin)
        .normalize()
      // 眼睛略微朝上看，斜俯视的镜头才对得上它的目光。
      dn.crossVectors(ds, dy).normalize().addScaledVector(dy, 0.38).normalize()
      dy.crossVectors(dn, ds).normalize()
      basis.makeBasis(ds, dy, dn)
      // 睡着时整只眼睛收起来，水下不留一个圆球。
      const surfaced = THREE.MathUtils.smoothstep(origin.y * WHALE_SCALE - acting.level, -5.4, -1.5)
      eye.visible = acting.awake > 0.01 && surfaced > 0
      eye.scale.setScalar(Math.max(0.01, surfaced))
      eye.position.copy(origin)
      eye.quaternion.setFromRotationMatrix(basis)
      // 眼睑是两个半球，绕 s 轴往上下收：合拢时在正前方相接。
      upper.rotation.x = -acting.eye * 0.72
      lower.rotation.x = Math.PI + acting.eye * 0.66
      glint.visible = acting.eye > 0.6
      ballMaterial.emissiveIntensity = acting.eye * (0.04 + night * 0.9)
    },
    dispose() {
      for (const g of [geometry, ball, lidGeometry, glintGeometry]) g.dispose()
      for (const m of [material, depth, ballMaterial, lidMaterial, glintMaterial]) m.dispose()
    },
  }
}
