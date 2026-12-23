import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import { seedUnit } from '../shared/proceduralMath'
import { blossomTreeGeometry, lighthouseGeometries } from './polyforkModels'
import { VillageBuffer, type VillageModel } from './villageModels'
import { fogFromSurface } from './waterFog'
import { DEEP_SEA } from './whaleBody'
import type { WhaleActing, WhaleRoute } from './whaleDirector'
import { memoryEmblem } from './whaleMemory'

/**
 * 航行时从旁边掠过的东西：让"岛在走"有参照，也让四条航线看得出不同。
 *
 * 三个泊位循环往后退，绕到画面外时才换成当前航线的样子，所以换航线不会有东西凭空变形。
 * 另有一个泊位留给玩家经营过的旧乐园，一天路过一座。每座岛合成一个网格、一次绘制。
 */
const BERTHS: readonly { x: number; z: number; size: number; seed: number }[] = [
  { x: 430, z: -150, size: 13, seed: 3 },
  { x: 760, z: 190, size: 9, seed: 11 },
  { x: 1080, z: -205, size: 16, seed: 23 },
]
const LOOP = 1500
/** 离岛心多远算画面外。 */
const GONE = 460
export const MEMORY_Z = 172

/** 圆丘状小岛的高度。`t` 是离中心的相对半径，水下慢慢淡进深海。 */
function moundHeight(t: number, angle: number, size: number, seed: number, tall: number): number {
  const edge = 1 + 0.16 * Math.sin(angle * 2 + seed) + 0.09 * Math.sin(angle * 5 + seed * 2)
  const u = t / edge
  if (u < 0.62) return size * (0.1 + tall * (0.5 + 0.5 * Math.cos((u / 0.62) * Math.PI)))
  if (u < 1) return size * 0.1 * (1 - (u - 0.62) / 0.38)
  return -size * 1.5 * Math.pow(u - 1, 1.5)
}

function moundGeometry(size: number, seed: number, tall: number, crown: number) {
  const rings = 18,
    spokes = 36
  const position: number[] = [],
    colour: number[] = [],
    index: number[] = []
  const tint = new THREE.Color()
  const [grass, sand, shallow, deep] = [crown, 0xf0dcaa, 0x63cbb6, DEEP_SEA].map(
    (hex) => new THREE.Color(hex),
  )
  for (let i = 0; i <= rings; i++)
    for (let j = 0; j <= spokes; j++) {
      const t = (i / rings) * 2,
        a = (j / spokes) * Math.PI * 2
      const h = moundHeight(t, a, size, seed, tall)
      position.push(Math.cos(a) * t * size, h, Math.sin(a) * t * size)
      tint
        .copy(sand!)
        .lerp(grass!, THREE.MathUtils.smoothstep(h, size * 0.09, size * 0.14))
        .lerp(shallow!, THREE.MathUtils.smoothstep(-h, 0, 1.4))
        .lerp(deep!, THREE.MathUtils.smoothstep(-h, 1.4, size * 0.6))
      colour.push(tint.r, tint.g, tint.b)
      if (i < rings && j < spokes) {
        const b = i * (spokes + 1) + j,
          c = b + spokes + 1
        index.push(b, b + 1, c, b + 1, c + 1, c)
      }
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  const n = g.getAttribute('normal')
  for (let i = 0; i < n.count; i++)
    if (g.getAttribute('position').getY(i) < -1.5) n.setXYZ(i, 0, 1, 0)
  return g
}

/** 海蚀柱：一根粗细不匀、顶上长草的石柱，底部一直插进海里。 */
function stackGeometry(radius: number, height: number, seed: number): THREE.BufferGeometry {
  const profile = Array.from({ length: 15 }, (_, i) => {
    const v = i / 14
    const y = -14 + (height + 14) * v
    // 水线处被浪掏进去一圈，顶上收圆。
    const waist = 1 - 0.24 * Math.exp(-Math.pow((y - 0.6) / 1.5, 2))
    const cap = v > 0.88 ? Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.88) / 0.12, 2))) : 1
    return new THREE.Vector2(Math.max(0.01, radius * (1.25 - 0.5 * v) * waist * cap), y)
  })
  const g = new THREE.LatheGeometry(profile, 18)
  const p = g.getAttribute('position')
  const colour: number[] = []
  const tint = new THREE.Color(),
    rock = new THREE.Color(0x7d8489),
    dark = new THREE.Color(0x59646c),
    moss = new THREE.Color(0x7fa566),
    deep = new THREE.Color(DEEP_SEA)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const a = Math.atan2(z, x)
    const swell =
      1 +
      0.13 * Math.sin(a * 3 + seed) +
      0.07 * Math.sin(a * 5 - seed + y * 0.35) +
      0.03 * Math.sin(y * 2.1)
    p.setXYZ(i, x * swell + y * 0.05 * Math.sin(seed), y, z * swell)
    tint
      .copy(rock)
      .lerp(dark, 0.5 + 0.5 * Math.sin(y * 1.3 + Math.sin(a * 2) * 1.2))
      .lerp(moss, THREE.MathUtils.smoothstep(y, height * 0.86, height * 0.95))
      .lerp(deep, THREE.MathUtils.smoothstep(-y, 0.5, 9))
    colour.push(tint.r, tint.g, tint.b)
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3))
  g.computeVertexNormals()
  return g
}

/** 只留位置、法线、颜色和一个"夜里会亮"的标记，各处来的几何才能合到一起。 */
export function plainPart(
  geometry: THREE.BufferGeometry,
  matrix?: THREE.Matrix4,
  lamp = 0,
): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone()
  geometry.dispose()
  const beat = g.getAttribute('beat')
  const count = g.getAttribute('position').count
  const lamps = new Float32Array(count)
  for (let i = 0; i < count; i++) lamps[i] = beat ? (beat.getZ(i) > 0.5 ? 1 : 0) : lamp
  for (const name of Object.keys(g.attributes))
    if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name)
  g.setAttribute('lamp', new THREE.BufferAttribute(lamps, 1))
  if (matrix) g.applyMatrix4(matrix)
  return g
}

export function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false)
  for (const part of parts) part.dispose()
  if (!merged) throw new Error('路过的岛无法合并')
  return merged
}

function islet(route: WhaleRoute, berth: number): THREE.BufferGeometry {
  const { size, seed } = BERTHS[berth]!
  const parts: THREE.BufferGeometry[] = []
  const props = new VillageBuffer()
  const matrix = new THREE.Matrix4()
  const scale = new THREE.Vector3()
  const place = (
    model: VillageModel,
    a: number,
    r: number,
    k: number,
    tall: number,
    paint?: readonly [number, number],
    y?: number,
  ) => {
    const h = y ?? moundHeight(r, a, size, seed, tall) - 0.15
    matrix
      .makeRotationY(a * 1.7 + seed)
      .scale(scale.setScalar(k))
      .setPosition(Math.cos(a) * r * size, h, Math.sin(a) * r * size)
    props.add(model, matrix, paint)
  }
  if (route === 'fog') {
    // 一簇高矮不一的石柱；其中一座顶上有别人家的灯塔。
    const stacks = [
      [0, 0, 0.42, 1.25],
      [0.95, 0.5, 0.27, 0.8],
      [-0.9, 0.35, 0.2, 0.52],
      [0.35, -0.8, 0.16, 0.36],
    ] as const
    stacks.forEach(([x, z, r, h], k) => {
      if (k > 2 - (berth % 2) + 1) return
      parts.push(
        plainPart(
          stackGeometry(r * size, h * size, seed + k * 2.3),
          new THREE.Matrix4().makeTranslation(x * size, 0, z * size),
        ),
      )
    })
    if (berth === 1) {
      const light = lighthouseGeometries()
      const at = new THREE.Matrix4().makeScale(0.95, 0.95, 0.95).setPosition(0, 1.22 * size, 0)
      parts.push(
        plainPart(light.body, at),
        plainPart(light.door, at),
        plainPart(light.glass, at, 1),
      )
    }
  } else {
    const tall = route === 'warm' ? 0.05 : route === 'star' ? 0.2 : 0.34
    const crown = { none: 0x7fb25c, warm: 0xf3e2b4, star: 0x5f9a78, bloom: 0x9cc66a, fog: 0 }[route]
    parts.push(plainPart(moundGeometry(size, seed, tall, crown)))
    if (route === 'warm') {
      place('treeFern', 0.4, 0.12, 0.62, tall)
      place('treeFern', 2.6, 0.24, 0.5, tall)
      place('parasol', 5.4, 0.55, 1.6, tall)
      place('rowboat', 1.5, 0.72, 1.5, tall)
      place('turtle', 0.9, 1.25, 3, tall, undefined, -0.5)
      place('turtle', 2.2, 1.4, 2.6, tall, undefined, -0.7)
    } else if (route === 'star') {
      place('pine', 0.3, 0.1, 0.75, tall)
      place('pine', 2.1, 0.34, 0.6, tall)
      for (let i = 0; i < 6; i++) place('andon', i * 1.05, 0.62, 2.6, tall)
      place('camper', 4, 0.44, 1.5, tall)
    } else if (route === 'none') {
      for (let i = 0; i < 5; i++)
        place(
          (['oak', 'shade', 'pine'] as const)[i % 3]!,
          i * 2.4 + seed,
          0.32 * seedUnit(seed + i * 9),
          0.85,
          tall,
        )
    } else {
      // 开花的小岛：一整座都是樱花。
      for (let i = 0; i < 8; i++) {
        const a = i * 2.4 + seed,
          r = 0.1 + 0.42 * Math.sqrt(i / 8)
        const k = 1.25 + 0.5 * seedUnit(seed + i * 4.1)
        parts.push(
          plainPart(
            blossomTreeGeometry(),
            new THREE.Matrix4()
              .makeRotationY(a)
              .scale(scale.setScalar(k))
              .setPosition(
                Math.cos(a) * r * size,
                moundHeight(r, a, size, seed, tall) - 0.2,
                Math.sin(a) * r * size,
              ),
          ),
        )
      }
    }
    if (route !== 'bloom') parts.push(plainPart(props.build()))
  }
  return mergeParts(parts)
}

export interface WhalePassing {
  group: THREE.Group
  setRoute(route: WhaleRoute): void
  setMemory(themeId: string | null): void
  /** 旧乐园此刻的世界 x；不在画面里为 `null`。 */
  memoryX(): number | null
  update(acting: Readonly<WhaleActing>, night: number): void
  dispose(): void
}

export function createWhalePassing(): WhalePassing {
  const group = new THREE.Group()
  group.name = '路过的岛'
  const lamp = { value: 0 }
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.passingLamp = lamp
    shader.vertexShader =
      'attribute float lamp; varying float vLamp;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLamp=lamp;')
    fogFromSurface(shader, '(modelMatrix * vec4(transformed, 1.)).y')
    shader.fragmentShader =
      'uniform float passingLamp; varying float vLamp;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.,.66,.3)*step(.5,vLamp)*passingLamp*2.4;',
      )
  }
  material.customProgramCacheKey = () => 'whale-passing-v2'

  const cache = new Map<string, THREE.BufferGeometry>()
  const shapeOf = (route: WhaleRoute, berth: number) => {
    const key = `${route}:${berth}`
    let g = cache.get(key)
    if (!g) cache.set(key, (g = islet(route, berth)))
    return g
  }
  let route: WhaleRoute = 'none'
  const berths = BERTHS.map((berth, i) => {
    const mesh = new THREE.Mesh(shapeOf('none', i), material)
    mesh.name = '路过的礁岛'
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
    return { ...berth, mesh, wears: 'none' as WhaleRoute }
  })
  const memory = new THREE.Mesh(new THREE.BufferGeometry(), material)
  memory.name = '路过的旧乐园'
  memory.visible = false
  group.add(memory)
  let remembered: string | null = null,
    /** 旧乐园从远处出现时的航程；`null` = 下一帧开始。 */
    leftAt: number | null = null

  const settle = (mesh: THREE.Mesh, x: number, z: number, acting: Readonly<WhaleActing>) => {
    const { level } = acting
    // 飞到云上以后就看不见海面上的东西了。
    const far = Math.max(
      THREE.MathUtils.smoothstep(Math.abs(x), GONE - 60, GONE),
      acting.lift > 0.75 ? 1 : 0,
    )
    mesh.position.set(x, level - far * 40, z)
    mesh.visible = far < 1
  }
  return {
    group,
    setRoute(next) {
      route = next
    },
    setMemory(themeId) {
      if (themeId === remembered) return
      remembered = themeId
      leftAt = null
      memory.visible = false
      if (!themeId) return
      memory.geometry.dispose()
      memory.geometry = mergeParts([
        plainPart(moundGeometry(15, 7, 0.03, 0x9cc878)),
        ...memoryEmblem(themeId),
      ])
    },
    memoryX: () => (memory.visible ? memory.position.x : null),
    update(acting, night) {
      lamp.value = night
      for (const [i, berth] of berths.entries()) {
        // 从 +x 远处来，往 -x 去；转一圈后从远处重新出现（两头都在画面外）。
        const x = THREE.MathUtils.euclideanModulo(berth.x + GONE - acting.travel, LOOP) - GONE
        if (berth.wears !== route && Math.abs(x) >= GONE) {
          berth.wears = route
          berth.mesh.geometry = shapeOf(route, i)
        }
        settle(berth.mesh, x, berth.z, acting)
      }
      if (!remembered) return
      leftAt ??= acting.travel
      const x = GONE - 30 - (acting.travel - leftAt)
      settle(memory, Math.max(x, -GONE), MEMORY_Z, acting)
    },
    dispose() {
      for (const g of cache.values()) g.dispose()
      memory.geometry.dispose()
      material.dispose()
    },
  }
}
