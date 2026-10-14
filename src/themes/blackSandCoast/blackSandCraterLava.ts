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
        float heave = 0.2 * sin(world.x * 0.33 + uTime * 1.4) * sin(world.z * 0.41 - uTime * 1.1)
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
        float gap = crust(swirl * 0.42);
        float gapFine = crust(swirl * 1.1 + 13.0);
        // 裂缝亮、壳面暗；泡顶与湖边（壳被内壁撕开）更热。
        // 黑红冷却壳为主；亮的只是壳块之间的窄缝、湖边被内壁撕开的一圈、正在鼓起的泡。
        float hot = 1.0 - smoothstep(0.015, 0.09, gap);
        hot = max(hot, (1.0 - smoothstep(0.01, 0.045, gapFine)) * 0.4);
        hot = max(hot, smoothstep(0.86, 0.99, vEdge) * 0.55);
        hot = clamp(hot + vBubble * 0.75, 0.0, 1.0);
        float pulse = 0.88 + 0.12 * sin(uTime * 3.7 + rel.x * 0.3) * sin(uTime * 2.3 - rel.y * 0.4);
        // 壳面：越靠缝越热（暗红），块心最冷（近黑）。
        float warmCrust = 1.0 - smoothstep(0.06, 0.3, gap);
        vec3 crustColour = mix(vec3(0.07, 0.03, 0.025), vec3(0.42, 0.07, 0.02), warmCrust * 0.8);
        vec3 molten = mix(vec3(0.95, 0.2, 0.02), vec3(1.0, 0.72, 0.22), smoothstep(0.6, 1.0, hot));
        vec3 colour = mix(crustColour, molten * (1.05 + 0.75 * uNight) * pulse, smoothstep(0.0, 1.0, hot));
        gl_FragColor = vec4(colour, 1.0);
      }`,
  })
}

function seeds(count: number): THREE.InstancedBufferAttribute {
  const data = new Float32Array(count * 4)
  for (let i = 0; i < count * 4; i++) {
    const n = Math.sin(i * 12.9898 + 78.233) * 43758.5453
    data[i] = n - Math.floor(n)
  }
  return new THREE.InstancedBufferAttribute(data, 4)
}

function quads(count: number): THREE.InstancedBufferGeometry {
  const plane = new THREE.PlaneGeometry(1, 1)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.index = plane.index
  geometry.setAttribute('position', plane.getAttribute('position'))
  geometry.setAttribute('uv', plane.getAttribute('uv'))
  geometry.setAttribute('aSeed', seeds(count))
  geometry.instanceCount = count
  return geometry
}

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
  // ─── 一个粒子网格装四种东西（一次绘制）：小飞溅、大喷溅、火星、上空热光 ───
  const KINDS = [55, 130, 60, 1] as const
  const total = KINDS.reduce((a, b) => a + b, 0)
  const kinds = new Float32Array(total)
  let offset = 0
  KINDS.forEach((n, k) => {
    kinds.fill(k, offset, offset + n)
    offset += n
  })
  const particles = quads(total)
  particles.setAttribute('aKind', new THREE.InstancedBufferAttribute(kinds, 1))
  const particleUniforms = { ...uniforms, uGlow: { value: 0.3 }, uBurstPower: { value: 1 } }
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
      uniform float uTime;
      uniform float uNight;
      uniform float uGlow;
      uniform float uBurstPower;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vHeat;
      varying float vSoft;
      void main() {
        vUv = uv;
        vec3 p; float size; float alpha; float heat;
        vSoft = 0.0;
        if (aKind < 0.5) {
          // 小飞溅：熔岩泡破掉时溅起的熔滴，抛物线落回。
          float life = 0.9 + 0.7 * aSeed.w;
          float t = fract(uTime / life + aSeed.x * 5.0);
          float ang = aSeed.y * 6.2831;
          vec2 o = vec2(cos(ang), sin(ang)) * (0.5 + 6.0 * sqrt(aSeed.z)) * vec2(1.1, 0.85);
          float s = t * life;
          vec2 dir = normalize(o + 0.001) * (0.8 + 1.6 * aSeed.w);
          p = ${centre} + vec3(o.x + dir.x * s, 0.0, o.y + dir.y * s);
          p.y += (4.5 + 6.0 * aSeed.z) * s - 7.0 * s * s;
          size = 0.55 * (1.0 - 0.5 * t) * (0.7 + 0.6 * aSeed.w);
          alpha = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.75, 1.0, t));
          heat = 1.0 - t;
        } else if (aKind < 1.5) {
          // 大喷溅：每 ${BURST_PERIOD} 秒一阵，同一个喷口，熔岩柱往上冲、四散落回。
          // 每阵的强度 uBurstPower 各不相同（见 burstPower）：高度按它缩放，重力也一起缩放，
          // 所以低的一阵不会慢吞吞地飘、高的一阵也照样在 2.4 秒里落回。
          float cycle = floor(uTime / ${BURST_PERIOD.toFixed(1)});
          float t = (uTime - cycle * ${BURST_PERIOD.toFixed(1)}) / 2.4;
          vec2 vent = (lvHash2(vec2(cycle, 1.7)) - 0.5) * 7.0 * vec2(1.1, 0.85);
          float ang = aSeed.y * 6.2831;
          vec2 dir = vec2(cos(ang), sin(ang)) * (0.6 + 3.0 * aSeed.z);
          float s = t * 2.4 * (0.75 + 0.25 * aSeed.w);
          // 一半是往上冲的熔岩柱（窄、高），一半是向四周甩开的熔块（宽、低）。
          float column = step(0.5, aSeed.z);
          dir *= mix(1.6, 0.35, column) * sqrt(uBurstPower);
          p = ${centre} + vec3(vent.x + dir.x * s, 0.0, vent.y + dir.y * s);
          p.y += uBurstPower * (mix(8.0 + 7.0 * aSeed.x, 15.0 + 10.0 * aSeed.x, column) * s - 8.0 * s * s);
          size = 1.4 * (0.7 + 0.3 * uBurstPower) * (1.0 - 0.45 * t) * (0.6 + 0.8 * aSeed.w);
          alpha = step(t, 1.0) * smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(0.7, 1.0, t));
          heat = 1.0 - 0.8 * t;
        } else if (aKind < 2.5) {
          // 火星：从湖面升起、随风飘、慢慢熄；白天淡、夜里亮。
          float life = 4.0 + 3.0 * aSeed.w;
          float t = fract(uTime / life + aSeed.x * 9.0);
          float ang = aSeed.y * 6.2831;
          vec2 o = vec2(cos(ang), sin(ang)) * 7.0 * sqrt(aSeed.z) * vec2(1.1, 0.85);
          p = ${centre} + vec3(o.x + sin(t * 6.0 + aSeed.y * 9.0) * 1.2 + t * 4.0, t * (14.0 + 10.0 * aSeed.w), o.y + cos(t * 5.0 + aSeed.z * 7.0) * 1.2);
          size = 0.35 * (1.0 - 0.6 * t);
          alpha = (0.35 + 0.65 * uNight) * smoothstep(0.0, 0.1, t) * (1.0 - smoothstep(0.5, 1.0, t));
          heat = 1.0 - t;
        } else {
          // 火山口上空的热光：一大团橙色软光，随熔岩脉动。
          p = ${centre} + vec3(0.0, 5.0, 0.0);
          size = 40.0;
          alpha = uGlow;
          heat = 0.25;
          vSoft = 1.0;
        }
        alpha *= step(${CRATER_LAVA_Y.toFixed(2)} - 0.3, p.y);
        vAlpha = alpha;
        vHeat = heat;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        mv.xy += position.xy * size;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vAlpha;
      varying float vHeat;
      varying float vSoft;
      void main() {
        float r = length(vUv - 0.5) * 2.0;
        float a = mix(1.0 - smoothstep(0.35, 1.0, r), pow(max(0.0, 1.0 - r), 2.0), vSoft) * vAlpha;
        if (a < 0.003) discard;
        vec3 c = mix(vec3(0.75, 0.12, 0.02), vec3(1.0, 0.78, 0.3), vHeat);
        gl_FragColor = vec4(c * a, a);
      }`,
  })
  const particleMesh = new THREE.Mesh(particles, particleMaterial)
  particleMesh.name = '熔岩飞溅、火星与热光'
  particleMesh.frustumCulled = false
  particleMesh.renderOrder = 7
  particleMesh.userData.skipShadow = true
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
