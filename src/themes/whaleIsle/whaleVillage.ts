import * as THREE from 'three'

import { createJadeFishBodyGeometry, createJadeFishTailGeometry } from '../jadePeak/jadePeakEcology'
import type { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { seedUnit } from '../shared/proceduralMath'
import { VillageBuffer, createVillageMaterial } from './villageModels'
import type { WhaleActing } from './whaleDirector'
import {
  BOARDWALKS,
  CORALS,
  DECK_Y,
  HOUSES,
  LANTERNS,
  LIFE,
  PIER_S,
  RIBS,
  SHORE_LITTER,
  TERRACES,
  VILLAGE_LAMPS,
  WATER_DECKS,
  WATER_HOUSES,
  facingCove,
  growthOffset,
  lobeDressing,
  type VillageItem,
} from './whaleIsleLayout'
import { HEADLANDS, PLACES, PLOTS, REEFS } from './whaleIslePlaces'
import { GROUND_Y, LOBES, frontShore, isleHeight, isleHeightAt } from './whaleIsleTerrain'
import { planToWorld } from './whaleShape'

const WOOD = [0xb98a55, 0xa87a48, 0xc79a63, 0x9c7244] as const
const POST = 0x6f5138,
  ROPE = 0xd9c79c

/** 泊在栈桥边的划艇 `(s, n, 朝向, 缩放)`。 */
const MOORED = [
  [7.9, 46.8, 0.4, 1.8],
  [17.2, 41.2, 2.7, 1.7],
  [28.6, 43.4, -0.5, 1.75],
] as const
/** 鱼群绕着游的中心 `(s, n, 半径, 条数, 深度)`。 */
const SHOALS = [
  [8.4, 40, 2.4, 9, -1.3],
  [19, 50.6, 3.4, 12, -2.2],
  [-1, 52, 3, 10, -2],
] as const
const FISH_TINTS = [0xf4b04e, 0x63c4cf, 0xf0846a, 0xe9e4c9]
/** 海龟的巡游圈 `(s, n, 半径 s, 半径 n)`。 */
const TURTLES = [
  [13, 55.6, 13, 4],
  [30, 62, 9, 3],
] as const

/** 随行的海豚 `(s, n, 起跳先后)`；一群三头，约半分钟跃一轮。 */
const DOLPHINS = [
  [30, 68, 0],
  [24, 71, 0.7],
  [35, 73, 1.5],
] as const
/** 还没露出来的东西埋多深（世界单位）。 */
const BURIED = 34
const LEAP_EVERY = 26,
  LEAP_LASTS = 1.9

function matrixOf({ s, n, turn = 0, scale = 1, y }: VillageItem): THREE.Matrix4 {
  const [x, z] = planToWorld(s, n)
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y ?? isleHeight(s, n) - 0.04, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, facingCove(s, turn), 0)),
    new THREE.Vector3(scale, scale, scale),
  )
}

/** 一根向内收拢、上细下粗的肋骨（局部坐标：x 横跨主街，y 向上）。 */
function ribGeometry(height: number, half: number, side: 1 | -1): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    [
      [half * 0.86, -0.8],
      [half * 1.06, height * 0.26],
      [half * 1, height * 0.56],
      [half * 0.62, height * 0.85],
      [half * 0.1, height],
    ].map(([x, y]) => new THREE.Vector3(x! * side, y!, 0)),
  )
  const rows = 18
  const g = new THREE.TubeGeometry(curve, rows, 1, 7, false)
  const p = g.getAttribute('position')
  const centre = new THREE.Vector3(),
    v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    const t = Math.floor(i / 8) / rows
    curve.getPointAt(t, centre)
    const r = 0.62 * (1 - 0.72 * t) * (1 + 0.45 * Math.exp(-t * 14))
    v.fromBufferAttribute(p, i).sub(centre).multiplyScalar(r)
    v.z *= 1.35
    v.add(centre)
    p.setXYZ(i, v.x, v.y, v.z)
  }
  return g
}

export interface WhaleVillage {
  group: THREE.Group
  setGrowth(growth: number): void
  update(acting: Readonly<WhaleActing>, time: number, night: number): void
  dispose(): void
}

/** 鲸背渔村与海湾。木板、绳子、灯串走共用实例批次；其余合成一个网格。 */
export function createWhaleVillage(ctx: LowPolyModelContext, root: THREE.Group): WhaleVillage {
  const group = new THREE.Group()
  group.name = '鲸背渔村'
  root.add(group)
  const {
    material,
    update: updateMaterial,
    setGrowth,
  } = createVillageMaterial(
    [
      ...VILLAGE_LAMPS,
      ...LANTERNS.filter(({ y }) => y !== undefined).map(({ s, n }) => [s, n] as const),
    ].map(([s, n]) => new THREE.Vector2(...planToWorld(s, n))),
  )

  const postColour = new THREE.Color(POST)
  const buffer = new VillageBuffer()
  const items = [
    ...HOUSES,
    ...WATER_HOUSES,
    ...LIFE,
    ...LANTERNS,
    ...SHORE_LITTER,
    ...CORALS,
    ...PLACES,
    ...HEADLANDS,
    ...REEFS,
  ]
  items.forEach((item, i) => {
    buffer.add(item.model, matrixOf(item), item.paint, i * 1.37, growthOffset(item))
  })
  // 将来的滩地上的东西先埋在海底下面，滩地抬起来时一起冒出来。
  LOBES.forEach((_, k) => {
    for (const item of lobeDressing(k)) {
      const matrix = matrixOf({ ...item, y: isleHeight(item.s, item.n, k + 1) - 0.04 - BURIED })
      const grow: [number, number, number] = [0, 0, 0]
      grow[k] = BURIED
      buffer.add(item.model, matrix, item.paint, item.s, grow)
    }
  })

  // —— 鲸骨门 ——
  const bone = new THREE.Color()
  for (const [n, height, half] of RIBS) {
    const [x, z] = planToWorld(PIER_S, n)
    const place = new THREE.Matrix4()
      .makeRotationY(facingCove(PIER_S))
      .setPosition(new THREE.Vector3(x, GROUND_Y, z))
    for (const side of [1, -1] as const) {
      const rib = ribGeometry(height, half, side)
      rib.applyMatrix4(place)
      buffer.addGeometry(rib, (p) => {
        const up = THREE.MathUtils.smoothstep(p.y - GROUND_Y, 0.2, 2.6)
        const grain = 0.95 + 0.07 * Math.sin(p.y * 5 + p.x * 3)
        return bone.setHex(0x9aa37c).lerp(new THREE.Color(0xf4ecd6), up).multiplyScalar(grain)
      })
      rib.dispose()
    }
    // 肋骨之间横着挂一串灯，夜里主街从这里亮起来。
    const node = new THREE.Group()
    node.applyMatrix4(place)
    group.add(node)
    const span = 5
    let last: [number, number, number] | undefined
    for (let i = 0; i <= span; i++) {
      const u = i / span - 0.5
      const at: [number, number, number] = [
        u * half * 1.7,
        height * 0.64 - (0.25 - u * u) * height * 0.42,
        0,
      ]
      if (last) ctx.beam(node, last, at, 0.045, ROPE)
      last = at
      if (i > 0 && i < span)
        ctx.add(
          node,
          ctx.round,
          0xffe2a8,
          [at[0], at[1] - 0.34, 0],
          [0.27, 0.34, 0.27],
          [0, 0, 0],
          ctx.glow,
        )
    }
    ctx.absorb(node, group)
  }

  // —— 平台 ——
  const planks = (
    node: THREE.Object3D,
    width: number,
    depth: number,
    top: number,
    seed: number,
  ) => {
    const count = Math.round(depth / 0.52),
      step = depth / count
    for (let i = 0; i < count; i++)
      ctx.add(
        node,
        ctx.box,
        WOOD[Math.floor(seedUnit(seed + i * 3.7) * 4)]!,
        [(seedUnit(seed + i) - 0.5) * 0.16, top - 0.08, (i + 0.5) * step - depth / 2],
        [width + (seedUnit(seed + i * 1.9) - 0.5) * 0.24, 0.16, step * 0.9],
      )
  }
  for (const [s, n, width, depth, height, turn] of TERRACES) {
    const node = new THREE.Group()
    const [x, z] = planToWorld(s, n)
    node.position.set(x, GROUND_Y, z)
    node.rotation.y = facingCove(s, turn)
    group.add(node)
    planks(node, width, depth, height, s * 9)
    ctx.add(node, ctx.box, POST, [0, height - 0.28, 0], [width - 0.3, 0.24, depth - 0.3])
    for (const px of [-0.46, 0, 0.46])
      for (const pz of [-0.45, 0.45])
        ctx.add(
          node,
          ctx.cylinder,
          POST,
          [px * width, height / 2 - 0.3, pz * depth],
          [0.17, height, 0.17],
        )
    // 台阶朝海湾。
    const steps = Math.ceil(height / 0.5)
    for (let i = 0; i < steps; i++)
      ctx.add(
        node,
        ctx.box,
        WOOD[i % 4]!,
        [0.4, height - (i + 1) * (height / (steps + 1)), depth / 2 + 0.3 + i * 0.46],
        [2, 0.15, 0.5],
      )
    // 三面矮栏。
    for (const [a, b] of [
      [
        [-width / 2, -depth / 2],
        [-width / 2, depth / 2],
      ],
      [
        [width / 2, -depth / 2],
        [width / 2, depth / 2],
      ],
      [
        [-width / 2, depth / 2],
        [-1, depth / 2],
      ],
      [
        [1.8, depth / 2],
        [width / 2, depth / 2],
      ],
    ] as const) {
      ctx.beam(node, [a[0], height + 0.85, a[1]], [b[0], height + 0.85, b[1]], 0.07, WOOD[2])
      for (const [px, pz] of [a, b])
        ctx.add(node, ctx.cylinder, POST, [px, height + 0.42, pz], [0.09, 0.95, 0.09])
    }
    ctx.absorb(node, group)
  }

  /** 从桥面一直插到沙底的木桩。 */
  const pile = (x: number, z: number, above: number) => {
    const bottom = isleHeightAt(x, z) - 0.6,
      top = DECK_Y + above
    // 走渔村那张网格：木桩越往下越融进水色，不会像一根根直插海底的黑线。
    const post = new THREE.CylinderGeometry(0.17, 0.21, top - bottom, 7, 4)
    post.translate(x, (bottom + top) / 2, z)
    buffer.addGeometry(post, () => postColour)
    post.dispose()
  }
  for (const [s, n, width, depth] of WATER_DECKS) {
    const node = new THREE.Group()
    const [x, z] = planToWorld(s, n)
    node.position.set(x, 0, z)
    node.rotation.y = facingCove(s)
    group.add(node)
    planks(node, width, depth, DECK_Y, s * 5 + n)
    ctx.add(node, ctx.box, POST, [0, DECK_Y - 0.28, 0], [width - 0.4, 0.22, depth - 0.4])
    node.updateMatrixWorld(true)
    for (const px of [-0.47, 0, 0.47])
      for (const pz of [-0.47, 0.47]) {
        const at = new THREE.Vector3(px * width, 0, pz * depth).applyMatrix4(node.matrixWorld)
        pile(at.x, at.z, px === 0 ? -0.2 : 0.75)
      }
    ctx.absorb(node, group)
  }
  for (const [w, route] of BOARDWALKS.entries())
    for (let k = 0; k + 1 < route.length; k++) {
      const [ax, az] = planToWorld(...route[k]!),
        [bx, bz] = planToWorld(...route[k + 1]!)
      const length = Math.hypot(bx - ax, bz - az),
        yaw = Math.atan2(bx - ax, bz - az)
      const width = w === 0 ? 3.1 : 2.3
      const node = new THREE.Group()
      // 支桥比主桥低一丝，交叠处不打架。
      node.position.set((ax + bx) / 2, w * -0.03, (az + bz) / 2)
      node.rotation.y = yaw
      group.add(node)
      planks(node, width, length, DECK_Y, w * 31 + 7)
      for (const side of [-1, 1])
        ctx.add(node, ctx.box, POST, [side * width * 0.36, DECK_Y - 0.26, 0], [0.2, 0.22, length])
      node.updateMatrixWorld(true)
      const spans = Math.max(1, Math.round(length / 4.4))
      for (const side of [-1, 1]) {
        let last: [number, number, number] | undefined
        for (let i = 0; i <= spans; i++) {
          const at = new THREE.Vector3(side * (width / 2 + 0.08), 0, (i / spans - 0.5) * length)
          const local: [number, number, number] = [at.x, DECK_Y + 0.95, at.z]
          at.applyMatrix4(node.matrixWorld)
          pile(at.x, at.z, 1.05)
          if (last) {
            // 绳栏中间坠下去一点。
            const middle: [number, number, number] = [
              local[0],
              local[1] - 0.24,
              (last[2] + local[2]) / 2,
            ]
            ctx.beam(node, last, middle, 0.05, ROPE)
            ctx.beam(node, middle, local, 0.05, ROPE)
          }
          last = local
        }
      }
      ctx.absorb(node, group)
    }

  const mesh = new THREE.Mesh(buffer.build(), material)
  mesh.name = '渔村 · 房屋、村民、渔具与珊瑚'
  mesh.castShadow = mesh.receiveShadow = true
  group.add(mesh)

  // —— 海湾两角的礁石、潮线碎贝 ——
  for (let i = 0; i < 26; i++) {
    const left = i % 2 === 0
    const s = (left ? -19 : 40) + (seedUnit(i * 3.3) - 0.5) * 9
    const n = frontShore(s) + 0.4 + seedUnit(i * 5.7) * 4.6
    const [x, z] = planToWorld(s, n)
    const size = 0.45 + Math.pow(seedUnit(i * 8.1), 2) * 1.5
    ctx.add(
      group,
      ctx.rock,
      [0x7d7a72, 0x69695f, 0x908a7c][i % 3]!,
      [x, isleHeight(s, n) + size * 0.35, z],
      [size * 1.25, size * 0.85, size],
      [seedUnit(i) * 0.4, seedUnit(i * 2.3) * 6, 0],
    )
  }
  const pebble = new THREE.IcosahedronGeometry(1, 0)
  for (let i = 0; i < 90; i++) {
    const s = -46 + seedUnit(i * 1.7) * 96
    const n = frontShore(s) - 0.6 - seedUnit(i * 4.1) * 2.6
    const [x, z] = planToWorld(s, n)
    const size = 0.1 + seedUnit(i * 6.3) * 0.15
    ctx.add(
      group,
      pebble,
      [0xfbf3e6, 0xf3cdbc, 0xe2d3b8, 0xc9b9d6][i % 4]!,
      [x, isleHeight(s, n) + size * 0.3, z],
      [size, size * 0.5, size * 0.8],
      [0, i, 0],
    )
  }

  // 泡汤的人头上顶一块叠好的毛巾。
  for (const item of PLACES.filter(({ model }) => model === 'bather')) {
    const [x, z] = planToWorld(item.s, item.n)
    ctx.add(
      group,
      ctx.box,
      0xfaf6ec,
      [x, item.y! + 1.79 * item.scale!, z],
      [0.42, 0.13, 0.3],
      [0, facingCove(item.s, item.turn), 0.05],
    )
  }
  // 菜畦里的菜：一垄一种。
  for (const [index, [s, n, turn]] of PLOTS.entries()) {
    const node = new THREE.Group()
    const [x, z] = planToWorld(s, n)
    node.position.set(x, GROUND_Y + 0.12, z)
    node.rotation.y = facingCove(s, turn)
    group.add(node)
    for (let row = 0; row < 4; row++)
      for (let i = 0; i < 6; i++) {
        const own = seedUnit(index * 40 + row * 7 + i)
        const pumpkin = index === 1 && row === 3
        const size = pumpkin ? 0.3 : 0.2 + own * 0.12
        ctx.add(
          node,
          pebble,
          pumpkin ? 0xe88a3c : [0x79b04c, 0x5f9f56, 0xa3c35a, 0x8f6fa8][(row + index) % 4]!,
          [(i - 2.5) * 0.64, size * 0.7, (row - 1.5) * 0.95],
          [size * 1.15, size * (pumpkin ? 0.8 : 1.1), size * 1.15],
          [0, own * 6, 0],
        )
      }
    ctx.absorb(node, group)
  }

  // —— 会动的：小船、鱼、海龟 ——
  const single = (name: 'rowing' | 'turtle' | 'dolphin') => {
    const b = new VillageBuffer()
    b.add(name, new THREE.Matrix4())
    return b.build()
  }
  const boats = new THREE.InstancedMesh(single('rowing'), material, MOORED.length)
  boats.name = '泊在栈桥边的划艇'
  const turtles = new THREE.InstancedMesh(single('turtle'), material, TURTLES.length)
  turtles.name = '海龟'
  const dolphins = new THREE.InstancedMesh(single('dolphin'), material, DOLPHINS.length)
  dolphins.name = '随行海豚'
  const fishBuffer = new VillageBuffer()
  const tail = createJadeFishTailGeometry().translate(0, 0, -0.9)
  const wag = (p: THREE.Vector3, out: THREE.Vector3) => {
    out.x = Math.pow(Math.max(0, 0.5 - p.z), 1.5) * 0.5
  }
  const shade = new THREE.Color()
  for (const part of [createJadeFishBodyGeometry(), tail]) {
    fishBuffer.addGeometry(part, (p) => shade.setScalar(p.y > 0.12 ? 0.72 : 1), wag, 7)
    part.dispose()
  }
  const fishCount = SHOALS.reduce((sum, [, , , count]) => sum + count, 0)
  const fish = new THREE.InstancedMesh(fishBuffer.build(), material, fishCount)
  fish.name = '海湾鱼群'
  const tint = new THREE.Color()
  for (let i = 0; i < fishCount; i++)
    fish.setColorAt(i, tint.setHex(FISH_TINTS[Math.floor(seedUnit(i * 2.9) * FISH_TINTS.length)]!))
  for (const moving of [boats, turtles, fish, dolphins]) {
    moving.frustumCulled = false
    group.add(moving)
  }
  boats.castShadow = boats.receiveShadow = true

  const matrix = new THREE.Matrix4(),
    at = new THREE.Vector3(),
    euler = new THREE.Euler(),
    q4 = new THREE.Quaternion(),
    size = new THREE.Vector3()

  return {
    group,
    setGrowth,
    update(acting, time, night) {
      updateMaterial(time, night, acting.lift)
      const rock =
        1 +
        acting.speed * 0.9 * (1 - 0.6 * acting.lift) +
        (acting.slapAge >= 0 ? 3 * Math.exp(-acting.slapAge * 0.6) : 0)
      MOORED.forEach(([s, n, heading, scale], i) => {
        const [x, z] = planToWorld(s, n)
        at.set(x, 0.05 + Math.sin(time * 1.1 + i * 2.1) * 0.1 * rock, z)
        euler.set(
          Math.sin(time * 0.9 + i * 2) * 0.028 * rock,
          heading + Math.sin(time * 0.23 + i) * 0.08,
          Math.sin(time * 1.3 + i * 4) * 0.04 * rock,
        )
        boats.setMatrixAt(i, matrix.compose(at, q4.setFromEuler(euler), size.setScalar(scale)))
      })
      boats.instanceMatrix.needsUpdate = true
      let k = 0
      for (const [index, [s, n, radius, count, depth]] of SHOALS.entries())
        for (let i = 0; i < count; i++, k++) {
          // 同一群朝同一个方向绕，各自的半径、快慢和高低错开一点。
          const own = seedUnit(k * 4.7)
          const a =
            time * (0.32 + own * 0.05) +
            (i / count) * 3.4 +
            index * 2 +
            Math.sin(time * 0.4 + k) * 0.12
          const r = radius * (0.72 + 0.5 * seedUnit(k * 8.9))
          const [x, z] = planToWorld(s + Math.cos(a) * r * 1.3, n + Math.sin(a) * r * 0.8)
          const [x2, z2] = planToWorld(
            s + Math.cos(a + 0.05) * r * 1.3,
            n + Math.sin(a + 0.05) * r * 0.8,
          )
          at.set(x, depth - own * 0.8, z)
          euler.set(0, Math.atan2(x2 - x, z2 - z), 0)
          fish.setMatrixAt(
            k,
            matrix.compose(at, q4.setFromEuler(euler), size.setScalar(0.85 + own * 0.35)),
          )
        }
      fish.instanceMatrix.needsUpdate = true
      TURTLES.forEach(([s, n, rs, rn], i) => {
        const a = time * 0.05 * (i ? -1 : 1) + i * 2
        const step = i ? -0.03 : 0.03
        const [x, z] = planToWorld(s + Math.cos(a) * rs, n + Math.sin(a) * rn)
        const [x2, z2] = planToWorld(s + Math.cos(a + step) * rs, n + Math.sin(a + step) * rn)
        at.set(x, -2 + Math.sin(time * 0.3 + i) * 0.4, z)
        euler.set(0, Math.atan2(x2 - x, z2 - z), 0)
        turtles.setMatrixAt(
          i,
          matrix.compose(
            at,
            q4.setFromEuler(euler),
            size.setScalar(i > 0 && acting.lift > 0 ? 0.001 : 3),
          ),
        )
      })
      turtles.instanceMatrix.needsUpdate = true
      // 鲸走起来，海豚才跟上来：大半时间贴着水面下游，隔一阵接连跃出一次。
      const along = THREE.MathUtils.smoothstep(acting.speed, 0.4, 1)
      dolphins.visible = along > 0 && acting.lift < 0.004
      if (!dolphins.visible) return
      DOLPHINS.forEach(([s, n, delay], i) => {
        const [x, z] = planToWorld(s, n)
        const beat = THREE.MathUtils.euclideanModulo(time - delay, LEAP_EVERY)
        const q = beat < LEAP_LASTS ? beat / LEAP_LASTS : -1
        const y =
          q < 0 ? -1.5 + Math.sin(time * 0.8 + i) * 0.25 : -1.5 + 6.4 * Math.sin(q * Math.PI)
        at.set(
          x + Math.sin(time * 0.31 + i * 2) * 5,
          y - (1 - along) * 9,
          z + Math.sin(time * 0.23 + i) * 2,
        )
        // 模型头朝 +z；先俯仰再转向航向 +x。
        euler.set(q < 0 ? 0 : -Math.cos(q * Math.PI) * 0.8, Math.PI / 2, 0, 'YXZ')
        dolphins.setMatrixAt(i, matrix.compose(at, q4.setFromEuler(euler), size.setScalar(2.5)))
      })
      dolphins.instanceMatrix.needsUpdate = true
      euler.order = 'XYZ'
    },
    dispose() {
      pebble.dispose()
      for (const item of [mesh, boats, turtles, fish, dolphins]) item.geometry.dispose()
      for (const item of [boats, turtles, fish, dolphins]) item.dispose()
      material.dispose()
    },
  }
}
