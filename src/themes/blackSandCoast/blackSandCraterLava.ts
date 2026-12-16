import * as THREE from 'three'

import { seedUnit } from '../shared/proceduralMath'
import { GROUND_Y, VOLCANO } from './blackSandTerrain'

/**
 * 火山口里的熔岩湖：像烧开的水那样翻滚——湖面整体起伏，熔岩泡一个个鼓起、胀大、破掉，
 * 表面漂着黑色冷却壳块、壳块之间是亮橙黄的裂缝；不时有熔岩飞溅抛起，每 10 秒一次大喷溅（高低随机）；
 * 夜里火星往上飘，火山口上空一团橙色热光，内壁被熔岩从下往上照亮。
 *
 * 熔岩不受光照（自己发光），白天也亮；夜里更炽烈。全部动画在着色器里按时间算，
 * CPU 每帧只写几个 uniform。湖面贴合火山口的椭圆变形（同 `volcanoCoordinates`），
 * 超出的边缘埋进内壁，由深度测试裁掉。
 */

/** 大喷发的周期（秒）。 */
export const BURST_PERIOD = 10

/**
 * 第 `cycle` 阵喷发的强度（高度倍数）：多数是中等（0.55～0.95），约两成很低（0.3～0.45），
 * 约一成半很高（1.25～1.6）。按周期序号取确定性随机，几阵连着看高低错落、没有规律。
 */
export function burstPower(cycle: number): number {
  const r = seedUnit(cycle * 3.17 + 0.5),
    k = seedUnit(cycle * 7.91 + 2.3)
  if (r < 0.2) return 0.3 + 0.15 * k
  if (r < 0.85) return 0.55 + 0.4 * k
  return 1.25 + 0.35 * k
}

/** 熔岩湖面高度：碗底以上 1.3（碗底在口沿下 `crater`）。 */
export const CRATER_LAVA_Y = GROUND_Y + VOLCANO.height - VOLCANO.crater + 1.3
/** 湖面半径（火山口变形坐标里），略大于熔岩与内壁的交线。 */
const POOL_R = 11.2

/** 变形坐标 → 世界（与 `volcanoCoordinates` 互逆：x 拉 1.1、z 压 0.85、肩部起伏）。 */
function poolPoint(theta: number, d: number): [number, number] {
  const shoulder = 1 + 0.065 * Math.sin(theta * 3 + 0.4) + 0.035 * Math.sin(theta * 7 - 0.8)
  return [
    VOLCANO.x + Math.cos(theta) * d * shoulder * 1.1,
    VOLCANO.z + Math.sin(theta) * d * shoulder * 0.85,
  ]
}

const NOISE_GLSL = /* glsl */ `
  float lvHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec2 lvHash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
  float lvValue(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(lvHash(i), lvHash(i + vec2(1.0, 0.0)), u.x), mix(lvHash(i + vec2(0.0, 1.0)), lvHash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
`

function poolMaterial(uniforms: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({
    uniforms,
    toneMapped: false,
    vertexShader: /* glsl */ `
      ${NOISE_GLSL}
      uniform float uTime;
      varying vec3 vWorld;
      varying float vBubble;
      varying float vEdge;
      // 熔岩泡：每 3.2 单位一格，每格一个泡，各自的相位与寿命；鼓起 → 胀大 → 破掉。
      float bubbles(vec2 p, out float heat) {
        vec2 cell = floor(p / 3.2);
        float h = 0.0;
        heat = 0.0;
        for (int i = -1; i <= 1; i++)
          for (int j = -1; j <= 1; j++) {
            vec2 c = cell + vec2(float(i), float(j));
            vec2 r = lvHash2(c);
            if (r.x < 0.62) continue;
            float life = 1.6 + 1.8 * r.y;
            float t = fract(uTime / life + r.x * 7.13);
            vec2 centre = (c + 0.2 + 0.6 * lvHash2(c + 3.7)) * 3.2;
            float radius = 0.5 + 1.15 * t;
            float dist = length(p - centre) / radius;
            // 鼓起慢、破得快：前 85% 慢慢胀，最后一下塌掉。
            float grow = smoothstep(0.0, 0.85, t) * (1.0 - smoothstep(0.85, 0.95, t));
            float dome = max(0.0, 1.0 - dist * dist) * grow * (0.9 + 0.8 * r.y);
            h = max(h, dome);
            heat = max(heat, dome + (1.0 - smoothstep(0.0, 1.4, dist)) * step(0.85, t) * 1.2);
          }
        return h;
      }
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        float edge = uv.x; // 0 湖心 … 1 湖边
        vEdge = edge;
        // 整体翻涌：几道慢波叠出"开水一样上下滚"。
        float heave = 0.28 * sin(world.x * 0.33 + uTime * 1.4) * sin(world.z * 0.41 - uTime * 1.1)
          + 0.18 * sin(world.x * 0.71 - world.z * 0.53 + uTime * 2.3)
          + 0.12 * sin(length(world.xz - vec2(${VOLCANO.x.toFixed(1)}, ${VOLCANO.z.toFixed(1)})) * 0.9 - uTime * 2.8);
        float heat;
        float dome = bubbles(world.xz, heat);
        float keep = 1.0 - smoothstep(0.78, 1.0, edge);
        world.y += (heave + dome * 1.05) * keep;
        vBubble = heat * keep;
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      ${NOISE_GLSL}
      uniform float uTime;
      uniform float uNight;
      varying vec3 vWorld;
      varying float vBubble;
      varying float vEdge;
      // 冷却壳块：细胞噪声的 F2-F1，块缝窄、块面宽；整片壳缓缓绕湖心打转、漂移。
      float crust(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        float f1 = 8.0, f2 = 8.0;
        for (int x = -1; x <= 1; x++)
          for (int y = -1; y <= 1; y++) {
            vec2 g = vec2(float(x), float(y));
            vec2 o = lvHash2(i + g);
            o = 0.5 + 0.45 * sin(uTime * 0.35 + 6.2831 * o);
            vec2 r = g + o - f;
            float d = dot(r, r);
            if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
          }
        return sqrt(f2) - sqrt(f1);
      }
      void main() {
        vec2 rel = vWorld.xz - vec2(${VOLCANO.x.toFixed(1)}, ${VOLCANO.z.toFixed(1)});
        float a = 0.06 * uTime;
        vec2 swirl = mat2(cos(a), -sin(a), sin(a), cos(a)) * rel;
        // 2026-12-16 视觉轮：上一版的细胞噪声块大小一样、缝宽一样，读成"龟裂的瓷砖地"。
        // 参照真实熔岩湖（与 volcano-run 的做法同理，自写）：先把坐标扭两层（domain warp），
        // 壳块就成了大小不一、边缘弯折的板；缝宽再按低频噪声分粗细——有的是发丝缝，有的是宽亮缝。
        vec2 q = swirl * 0.42;
        vec2 warp = vec2(lvValue(q * 0.55 + uTime * 0.03), lvValue(q * 0.55 + 7.3 - uTime * 0.025)) - 0.5;
        q += warp * 1.1;
        q += (vec2(lvValue(q * 1.7 + 3.1), lvValue(q * 1.7 + 11.9)) - 0.5) * 0.35;
        float gap = crust(q);
        float seamWidth = mix(0.007, 0.08, smoothstep(0.3, 0.8, lvValue(q * 0.6 + 21.0)));
        float hot = 1.0 - smoothstep(seamWidth * 0.3, seamWidth, gap);
        // 板内的二级细裂纹：只在一部分板上出现，发丝一样细（裂纹分好几个尺度）。
        float gapFine = crust(swirl * 1.25 + 13.0 + warp * 2.0);
        float fineMask = smoothstep(0.45, 0.7, lvValue(swirl * 0.3 + 5.0));
        hot = max(hot, (1.0 - smoothstep(0.004, 0.022, gapFine)) * 0.55 * fineMask);
        // 湖边被内壁撕开的一圈、正在鼓起的泡（2026-10-15 用户认可的值，不动）。
        hot = max(hot, smoothstep(0.8, 0.98, vEdge) * 0.75);
        hot = clamp(hot + vBubble * 0.75, 0.0, 1.0);
        float pulse = 0.88 + 0.12 * sin(uTime * 3.7 + rel.x * 0.3) * sin(uTime * 2.3 - rel.y * 0.4);
        // 壳面：起皱的暗灰黑皮，靠缝的一侧被映红，块心最冷。
        float skin = lvValue(q * 2.3) * 0.6 + lvValue(q * 6.1) * 0.4;
        vec3 crustColour = mix(vec3(0.045, 0.028, 0.026), vec3(0.11, 0.075, 0.07), skin);
        float warmCrust = exp(-gap * 16.0);
        crustColour += vec3(0.5, 0.06, 0.012) * warmCrust * (0.35 + 0.45 * uNight);
        // 熔岩芯：暗红 → 橙 → 近白的黄；夜里写到 HDR（3～5 倍），交给泛光去"发光"。
        vec3 molten = mix(vec3(0.85, 0.11, 0.01), vec3(1.0, 0.42, 0.05), smoothstep(0.25, 0.7, hot));
        molten = mix(molten, vec3(1.0, 0.82, 0.42), smoothstep(0.85, 1.0, hot));
        float intensity = (1.1 + 3.4 * uNight) * pulse;
        vec3 colour = mix(crustColour, molten * intensity, smoothstep(0.0, 1.0, hot));
        gl_FragColor = vec4(colour, 1.0);
      }`,
  })
}

/** 每个实例一组 4 个确定性随机数；`group` 个相邻实例共用一组（火山弹的头和它的拖尾）。 */
function seeds(count: number, group: (index: number) => number): THREE.InstancedBufferAttribute {
  const data = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const key = group(i)
    for (let c = 0; c < 4; c++) {
      const n = Math.sin((key * 4 + c) * 12.9898 + 78.233) * 43758.5453
      data[i * 4 + c] = n - Math.floor(n)
    }
  }
  return new THREE.InstancedBufferAttribute(data, 4)
}

function quads(count: number): THREE.InstancedBufferGeometry {
  const plane = new THREE.PlaneGeometry(1, 1)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.index = plane.index
  geometry.setAttribute('position', plane.getAttribute('position'))
  geometry.setAttribute('uv', plane.getAttribute('uv'))
  geometry.instanceCount = count
  return geometry
}

/**
 * 粒子的四类与数量：小飞溅、大喷溅（火山弹 × 拖尾）、火星、上空热光。
 *
 * 2026-12-16 视觉轮：上一版大喷溅是 130 个 1.4 单位的黄色大球，读成"冒黄球"。改成几千个
 * 细亮点、靠数量撑密度（与 2026-10 烟花定下的"~4px 细圆点"一致），少数大而白热；
 * 每颗火山弹后面拖 7 个渐暗、渐冷的点，就是它划过的弧线。
 */
export const SPLASH_COUNT = 320
export const BOMB_COUNT = 200
export const BOMB_TRAIL = 8
export const SPARK_COUNT = 260
const KINDS = [SPLASH_COUNT, BOMB_COUNT * BOMB_TRAIL, SPARK_COUNT, 1] as const

export function createCraterLava() {
  const group = new THREE.Group()
  group.name = '火山口熔岩湖'
  const uniforms = { uTime: { value: 0 }, uNight: { value: 0 } }
  const disposables: { dispose(): void }[] = []

  // ─── 湖面：极坐标圆盘，uv.x 存相对半径 ───
  {
    const RINGS = 14,
      SEG = 72
    const positions: number[] = [],
      uvs: number[] = [],
      indices: number[] = []
    positions.push(VOLCANO.x, CRATER_LAVA_Y, VOLCANO.z)
    uvs.push(0, 0)
    for (let r = 1; r <= RINGS; r++)
      for (let s = 0; s < SEG; s++) {
        const [x, z] = poolPoint((s / SEG) * Math.PI * 2, (r / RINGS) * POOL_R)
        positions.push(x, CRATER_LAVA_Y, z)
        uvs.push(r / RINGS, 0)
      }
    for (let s = 0; s < SEG; s++) indices.push(0, 1 + ((s + 1) % SEG), 1 + s)
    for (let r = 1; r < RINGS; r++)
      for (let s = 0; s < SEG; s++) {
        const a = 1 + (r - 1) * SEG + s,
          b = 1 + (r - 1) * SEG + ((s + 1) % SEG),
          c = a + SEG,
          d = b + SEG
        indices.push(a, b, c, b, d, c)
      }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geometry.setIndex(indices)
    const material = poolMaterial(uniforms)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = '熔岩湖面'
    mesh.frustumCulled = false
    group.add(mesh)
    disposables.push(geometry, material)
  }

  const centre = `vec3(${VOLCANO.x.toFixed(2)}, ${CRATER_LAVA_Y.toFixed(2)}, ${VOLCANO.z.toFixed(2)})`
  // ─── 一个粒子网格装四种东西（一次绘制）：小飞溅、大喷溅（火山弹带拖尾）、火星、上空热光 ───
  const total = KINDS.reduce((a, b) => a + b, 0)
  const kinds = new Float32Array(total)
  const lags = new Float32Array(total)
  let offset = 0
  KINDS.forEach((n, k) => {
    kinds.fill(k, offset, offset + n)
    if (k === 1) for (let i = 0; i < n; i++) lags[offset + i] = i % BOMB_TRAIL
    offset += n
  })
  const bombStart = KINDS[0]
  const bombEnd = bombStart + KINDS[1]
  const particles = quads(total)
  particles.setAttribute(
    'aSeed',
    seeds(total, (i) =>
      i >= bombStart && i < bombEnd ? bombStart + Math.floor((i - bombStart) / BOMB_TRAIL) : i,
    ),
  )
  particles.setAttribute('aKind', new THREE.InstancedBufferAttribute(kinds, 1))
  particles.setAttribute('aLag', new THREE.InstancedBufferAttribute(lags, 1))
  const particleUniforms = {
    ...uniforms,
    uGlow: { value: 0.3 },
    uBurstPower: { value: 1 },
    /** 每个 CSS 像素多少世界单位（每帧由 onBeforeRender 写）：亮点有最小像素尺寸，拉远也不消失。 */
    uUnitsPerPx: { value: 0.14 },
  }
  const particleMaterial = new THREE.ShaderMaterial({
    uniforms: particleUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: /* glsl */ `
      ${NOISE_GLSL}
      attribute vec4 aSeed;
      attribute float aKind;
      attribute float aLag;
      uniform float uTime;
      uniform float uNight;
      uniform float uGlow;
      uniform float uBurstPower;
      uniform float uUnitsPerPx;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vHeat;
      varying float vSoft;
      varying float vBright;
      void main() {
        vUv = uv;
        vec3 p; float size; float px; float alpha; float heat;
        vSoft = 0.0;
        // 夜里亮点写到 HDR，泛光把它们晕开；白天也亮，但不过曝。
        vBright = 1.3 + 3.2 * uNight;
        if (aKind < 0.5) {
          // 小飞溅：熔岩泡破掉时溅起的细熔滴，抛物线落回。
          float life = 0.9 + 0.7 * aSeed.w;
          float t = fract(uTime / life + aSeed.x * 5.0);
          float ang = aSeed.y * 6.2831;
          vec2 o = vec2(cos(ang), sin(ang)) * (0.5 + 6.0 * sqrt(aSeed.z)) * vec2(1.1, 0.85);
          float s = t * life;
          vec2 dir = normalize(o + 0.001) * (0.8 + 1.6 * aSeed.w);
          p = ${centre} + vec3(o.x + dir.x * s, 0.0, o.y + dir.y * s);
          p.y += (4.5 + 6.0 * aSeed.z) * s - 7.0 * s * s;
          size = 0.16 * (1.0 - 0.4 * t);
          px = 3.5;
          alpha = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.75, 1.0, t));
          heat = 1.0 - t;
        } else if (aKind < 1.5) {
          // 大喷溅：每 ${BURST_PERIOD} 秒一阵，同一个喷口，熔岩柱往上冲、四散落回。
          // 每阵的强度 uBurstPower 各不相同（见 burstPower）：高度按它缩放，重力也一起缩放，
          // 所以低的一阵不会慢吞吞地飘、高的一阵也照样在 2.4 秒里落回。
          // aLag > 0 的是拖尾：同一颗火山弹稍早时刻的位置，越往后越暗、越冷、越小。
          float lag = aLag * 0.035;
          float cycle = floor(uTime / ${BURST_PERIOD.toFixed(1)});
          float since = uTime - cycle * ${BURST_PERIOD.toFixed(1)} - lag;
          float t = since / 2.4;
          vec2 vent = (lvHash2(vec2(cycle, 1.7)) - 0.5) * 7.0 * vec2(1.1, 0.85);
          float ang = aSeed.y * 6.2831;
          vec2 dir = vec2(cos(ang), sin(ang)) * (0.6 + 3.0 * aSeed.z);
          float s = max(t, 0.0) * 2.4 * (0.75 + 0.25 * aSeed.w);
          // 一半是往上冲的熔岩柱（窄、高），一半是向四周甩开的熔块（宽、低）。
          float column = step(0.5, aSeed.z);
          dir *= mix(1.6, 0.35, column) * sqrt(uBurstPower);
          p = ${centre} + vec3(vent.x + dir.x * s, 0.0, vent.y + dir.y * s);
          p.y += uBurstPower * (mix(8.0 + 7.0 * aSeed.x, 15.0 + 10.0 * aSeed.x, column) * s - 8.0 * s * s);
          float head = 1.0 - step(0.5, aLag);
          float tail = 1.0 - aLag / ${BOMB_TRAIL.toFixed(1)};
          // 约一成是大而白热的熔块（头更大更亮），其余是细亮点。
          float big = step(0.9, aSeed.w);
          size = mix(0.12, mix(0.2, 0.42, big), head) * (0.8 + 0.2 * uBurstPower) * (1.0 - 0.35 * t);
          px = mix(2.5, mix(4.5, 7.0, big), head);
          alpha = step(0.0, since) * step(t, 1.0) * smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(0.7, 1.0, t));
          alpha *= mix(0.55 * tail, 1.0, head);
          heat = (1.0 - 0.8 * t) * mix(0.75 * tail, 1.0, head) + 0.25 * big * head;
        } else if (aKind < 2.5) {
          // 火星：从湖面升起、随风飘、慢慢熄；白天淡、夜里亮。
          float life = 4.0 + 3.0 * aSeed.w;
          float t = fract(uTime / life + aSeed.x * 9.0);
          float ang = aSeed.y * 6.2831;
          vec2 o = vec2(cos(ang), sin(ang)) * 7.0 * sqrt(aSeed.z) * vec2(1.1, 0.85);
          p = ${centre} + vec3(o.x + sin(t * 6.0 + aSeed.y * 9.0) * 1.2 + t * 4.0, t * (14.0 + 10.0 * aSeed.w), o.y + cos(t * 5.0 + aSeed.z * 7.0) * 1.2);
          size = 0.1 * (1.0 - 0.5 * t);
          px = 2.5;
          alpha = (0.3 + 0.7 * uNight) * smoothstep(0.0, 0.1, t) * (1.0 - smoothstep(0.5, 1.0, t));
          heat = 1.0 - t;
        } else {
          // 火山口上空的热光：一大团橙色软光，随熔岩脉动。
          p = ${centre} + vec3(0.0, 5.0, 0.0);
          size = 40.0;
          px = 0.0;
          alpha = uGlow;
          heat = 0.25;
          vSoft = 1.0;
          vBright = 1.0;
        }
        alpha *= step(${CRATER_LAVA_Y.toFixed(2)} - 0.3, p.y);
        vAlpha = alpha;
        vHeat = heat;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        mv.xy += position.xy * max(size, px * uUnitsPerPx);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vAlpha;
      varying float vHeat;
      varying float vSoft;
      varying float vBright;
      void main() {
        float r = length(vUv - 0.5) * 2.0;
        float a = mix(1.0 - smoothstep(0.3, 1.0, r), pow(max(0.0, 1.0 - r), 2.0), vSoft) * vAlpha;
        if (a < 0.003) discard;
        // 由冷到热：暗红 → 橙 → 白热的浅黄（温度色，和熔岩湖同一套）。
        vec3 c = mix(vec3(0.7, 0.08, 0.01), vec3(1.0, 0.45, 0.06), smoothstep(0.0, 0.6, vHeat));
        c = mix(c, vec3(1.0, 0.86, 0.5), smoothstep(0.7, 1.15, vHeat));
        gl_FragColor = vec4(c * vBright * a, a);
      }`,
  })
  const particleMesh = new THREE.Mesh(particles, particleMaterial)
  particleMesh.name = '熔岩飞溅、火山弹、火星与热光'
  particleMesh.frustumCulled = false
  particleMesh.renderOrder = 7
  particleMesh.userData.skipShadow = true
  const bufferSize = new THREE.Vector2()
  particleMesh.onBeforeRender = (renderer, _scene, camera) => {
    renderer.getDrawingBufferSize(bufferSize)
    const scale = camera.projectionMatrix.elements[5]!
    if (scale > 0 && bufferSize.y > 0)
      particleUniforms.uUnitsPerPx.value = (2 / (scale * bufferSize.y)) * renderer.getPixelRatio()
  }
  group.add(particleMesh)
  disposables.push(particles, particleMaterial)

  // 熔岩从下往上照亮火山口内壁。
  const light = new THREE.PointLight(0xff6a1e, 0, 34, 1.6)
  light.position.set(VOLCANO.x, CRATER_LAVA_Y + 3, VOLCANO.z)
  group.add(light)

  return {
    group,
    update(time: number, night: number) {
      uniforms.uTime.value = time
      uniforms.uNight.value = night
      const pulse = 0.85 + 0.1 * Math.sin(time * 2.1) + 0.05 * Math.sin(time * 5.3)
      // 大喷溅那一下更亮。
      const power = burstPower(Math.floor(time / BURST_PERIOD))
      particleUniforms.uBurstPower.value = power
      const burst = Math.max(0, 1 - ((time % BURST_PERIOD) / BURST_PERIOD) * 5) * power
      light.intensity = (80 + 280 * night) * pulse * (1 + 1.2 * burst)
      particleUniforms.uGlow.value = (0.18 + 0.34 * night) * pulse * (1 + 1.0 * burst)
    },
    dispose() {
      disposables.forEach((d) => d.dispose())
    },
  }
}
