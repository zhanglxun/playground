import * as THREE from 'three'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { JADE_RADII, jadePeakHeight, shoreDrift } from './jadePeakTerrain'

/**
 * 翡翠孤峰的生态：礁鱼群、海龟、海鸟。
 *
 * **尺度是这里唯一容易做错的地方。** 珊瑚秘湾的画幅是 60，鱼身 `0.055×0.1×0.2`
 * 在那个尺度上有几个像素；翡翠孤峰画幅 300，同样的鱼是**不到十分之一个像素**，
 * 照搬等于没放。这里所有生物按约五倍放大，并且只在"玩家会拉近看"和"全景上能成群"
 * 两种位置成规模出现，不做全潟湖均匀撒点。
 *
 * 动画走世界 `update()` 循环（和珊瑚秘湾的 `createCoveEcology` 同一模式），
 * **不走设施模型注册表 + RideAnimation**——那套是给可经营设施用的，这里既没有
 * `running` 状态也没有游客动作。固定实例池，每帧不分配。
 */

/**
 * 鱼群的落点。
 *
 * **坐标是按高度场实测选的，不是估的**：沿 12 个方位扫描出"水深 2～8 且等效半径
 * 在潟湖外缘以内"的区段，取区段中点，`radius` 取不超过该区段半宽。第一版凭感觉
 * 填的坐标里有一个（-18,-122）等效半径 158.9，已经在礁环外的深海里了——鱼照样
 * 被创建、矩阵照样被写，画面上却什么都看不到，是回归测试抓出来的。
 * 最后一项在水屋群下方，同时是 P6 钓鱼的落点。
 */
export const JADE_SHOAL_SITES = [
  { x: 124, z: 0, radius: 9, count: 14 },
  { x: 63, z: 109, radius: 7, count: 13 },
  { x: -48, z: 83, radius: 5, count: 11 },
  { x: -116, z: -67, radius: 7, count: 13 },
  { x: 0, z: -108, radius: 10, count: 15 },
  { x: 97, z: -56, radius: 4, count: 12 },
] as const

/** 海龟在潟湖里的闭合巡游环。同样按实测水深选址，整圈必须在水下。 */
export const JADE_TURTLE_PATHS = [
  { x: 110, z: 64, rx: 7, rz: 7, speed: 0.021 },
  { x: -116, z: -67, rx: 6, rz: 6, speed: 0.017 },
  { x: 0, z: -108, rx: 10, rz: 8, speed: 0.024 },
] as const

export function jadeTurtlePose(time: number, index: number) {
  const path = JADE_TURTLE_PATHS[index]!
  const angle = time * path.speed + index * 2.1
  return {
    x: path.x + Math.cos(angle) * path.rx,
    z: path.z + Math.sin(angle) * path.rz,
    yaw: Math.atan2(-Math.sin(angle) * path.rx, Math.cos(angle) * path.rz),
  }
}

/** 海鸟绕山飞。美学评审 §9 要的是"远处几只鸟穿过鞍部"，不是全岛乱飞。 */
export const JADE_BIRD_PATHS = [
  { x: -8, z: -4, rx: 44, rz: 35, y: 63, speed: 0.052 },
  { x: 4, z: 8, rx: 50, rz: 42, y: 54, speed: -0.039 },
  { x: -20, z: 10, rx: 38, rz: 32, y: 71, speed: 0.061 },
] as const

/** 鸟高度的振幅。测试要用它验证最低点仍高过地形。 */
export const JADE_BIRD_BOB = 7

const FISH_TINTS = [0xc7a65c, 0x70aeb0, 0xd58e70, 0xc6d3cd, 0xb8a36b]

function hash(n: number): number {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return v - Math.floor(v)
}

/** 潟湖水深。负值是水面以下的深度。 */
function depthAt(x: number, z: number): number {
  return -jadePeakHeight(x, z)
}

/** Low-poly fish with a snout, full belly, narrow tail root and distinct dorsal/pectoral fins. */
export function createJadeFishBodyGeometry(): THREE.BufferGeometry {
  const rings = [
    [-0.95, 0.09, 0.12],
    [-0.68, 0.18, 0.24],
    [-0.22, 0.28, 0.36],
    [0.25, 0.3, 0.37],
    [0.62, 0.22, 0.26],
    [0.98, 0.025, 0.04],
  ] as const
  const vertices: number[] = [],
    indices: number[] = []
  const sides = 6
  for (const [z, width, height] of rings)
    for (let side = 0; side < sides; side++) {
      const angle = (side / sides) * Math.PI * 2
      vertices.push(Math.sin(angle) * width, Math.cos(angle) * height, z)
    }
  for (let ring = 0; ring < rings.length - 1; ring++)
    for (let side = 0; side < sides; side++) {
      const a = ring * sides + side,
        b = ring * sides + ((side + 1) % sides),
        c = (ring + 1) * sides + side,
        d = (ring + 1) * sides + ((side + 1) % sides)
      indices.push(a, c, b, b, c, d)
    }
  const triangle = (a: readonly number[], b: readonly number[], c: readonly number[]) => {
    const start = vertices.length / 3
    vertices.push(...a, ...b, ...c)
    indices.push(start, start + 1, start + 2, start + 2, start + 1, start)
  }
  // The upper fin and paired pectoral fins give a readable species silhouette at fishing zoom.
  triangle([0, 0.35, 0.27], [0, 0.72, -0.22], [0, 0.3, -0.58])
  for (const sign of [-1, 1])
    triangle([sign * 0.28, 0.02, 0.28], [sign * 0.66, -0.13, -0.28], [sign * 0.24, -0.2, -0.4])
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  const colors: number[] = []
  for (let i = 0; i < vertices.length; i += 3) {
    const height = vertices[i + 1]!
    const shade = height > 0 ? 1 - Math.min(0.36, height * 0.55) : 1.02
    colors.push(shade, shade * (height > 0 ? 0.96 : 1), shade * (height > 0 ? 0.91 : 1.02))
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

export function createJadeFishTailGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  // Forked caudal fin: two swept lobes instead of the former single flat triangle.
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [0, 0, 0, 0, 0.46, -0.74, 0, 0.08, -0.56, 0, -0.08, -0.56, 0, -0.46, -0.74],
      3,
    ),
  )
  geometry.setIndex([0, 1, 2, 0, 3, 4, 2, 1, 0, 4, 3, 0])
  geometry.computeVertexNormals()
  return geometry
}

function fishFaceGeometry(): THREE.BufferGeometry {
  const vertices: number[] = [],
    indices: number[] = []
  const mark = (x: number, y: number, z: number, size: number) => {
    const start = vertices.length / 3
    vertices.push(x, y + size, z, x, y - size, z - size * 0.5, x, y - size, z + size * 0.5)
    indices.push(start, start + 1, start + 2, start + 2, start + 1, start)
  }
  for (const side of [-1, 1]) {
    mark(side * 0.24, 0.1, 0.56, 0.075) // eye
    mark(side * 0.3, -0.02, 0.27, 0.075) // gill slit
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function birdWingGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  // Paired swept gull wings in one mesh: gliding reads as a bird, never a fish tail.
  const vertices: number[] = [],
    indices: number[] = []
  for (const sign of [-1, 1]) {
    const start = vertices.length / 3
    vertices.push(
      0,
      0,
      0.16,
      sign * 0.67,
      0.06,
      0.2,
      sign * 1.65,
      0.14,
      -0.56,
      sign * 0.72,
      0,
      -0.22,
    )
    indices.push(start, start + 1, start + 3, start + 1, start + 2, start + 3)
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/** 鱼群锚点。运行时和普查共用这一份，不能各算各的——两边算法一漂就再也对不上。 */
function fishHomes() {
  return JADE_SHOAL_SITES.flatMap((site, s) =>
    Array.from({ length: site.count }, (_, i) => {
      const seed = s * 97 + i * 7.3
      // 黄金角散布：同一簇里不会排成一条线。
      const angle = i * 2.39996 + s
      const spread = Math.sqrt(hash(seed)) * site.radius
      return {
        x: site.x + Math.cos(angle) * spread,
        z: site.z + Math.sin(angle) * spread * 0.8,
        seed: hash(seed + 11),
        tint: FISH_TINTS[(s + i) % FISH_TINTS.length]!,
      }
    }),
  )
}

/** 礁盘噪声会把个别锚点抬出水面；只留真的在水里的。 */
const FISH_MIN_DEPTH = 1.6

export function buildJadeEcology(ctx: LowPolyModelContext, root: THREE.Group): (t: number) => void {
  const group = new THREE.Group()
  group.name = '潟湖生态 · 礁鱼群 · 海龟 · 海鸟'
  group.userData.species = ['reef-fish', 'sea-turtle', 'seabird']
  root.add(group)

  // 鱼身、叉尾、眼鳃各自共享一份几何；只有尾鳍每帧摆动。
  const fishBody = ctx.geometry(createJadeFishBodyGeometry())
  const fishTail = ctx.geometry(createJadeFishTailGeometry())
  const fishFace = ctx.geometry(fishFaceGeometry())
  const birdWing = ctx.geometry(birdWingGeometry())
  const fishMaterial = ctx.material(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }),
  )
  const wetHomes = fishHomes().filter((home) => depthAt(home.x, home.z) > FISH_MIN_DEPTH)

  const bodies = new THREE.InstancedMesh(fishBody, fishMaterial, wetHomes.length)
  const fins = new THREE.InstancedMesh(fishTail, ctx.foliage, wetHomes.length)
  const faces = new THREE.InstancedMesh(fishFace, ctx.solid, wetHomes.length)
  bodies.name = '礁鱼 · 身'
  fins.name = '礁鱼 · 尾'
  faces.name = '礁鱼 · 眼鳃'
  // Borrow Coral Cove's readable shell plates, head and four flippers, scaled
  // for Jade Peak. One shared round-mesh pool keeps the whole turtle to one draw.
  const turtleShape = ctx.geometry(new THREE.SphereGeometry(1, 5, 3))
  const turtleParts = new THREE.InstancedMesh(turtleShape, ctx.solid, JADE_TURTLE_PATHS.length * 13)
  turtleParts.name = '海龟 · 甲片、头与四肢'
  const birdBodies = new THREE.InstancedMesh(ctx.round, ctx.solid, JADE_BIRD_PATHS.length)
  const birdWings = new THREE.InstancedMesh(birdWing, ctx.foliage, JADE_BIRD_PATHS.length)
  birdBodies.name = '海鸟 · 身'
  birdWings.name = '海鸟 · 翼'

  const pools = [bodies, fins, faces, turtleParts, birdBodies, birdWings]
  for (const mesh of pools) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    // 每个池的实例散布在整座岛上，包围盒按原点算会被整批剔除。
    mesh.frustumCulled = false
    group.add(mesh)
  }
  birdBodies.castShadow = birdWings.castShadow = turtleParts.castShadow = true

  const matrix = new THREE.Matrix4(),
    position = new THREE.Vector3(),
    quaternion = new THREE.Quaternion(),
    scale = new THREE.Vector3(),
    euler = new THREE.Euler(),
    colour = new THREE.Color()

  function put(
    mesh: THREE.InstancedMesh,
    index: number,
    x: number,
    y: number,
    z: number,
    s: readonly [number, number, number],
    rotation: readonly [number, number, number],
    tint?: number,
  ) {
    position.set(x, y, z)
    scale.set(...s)
    quaternion.setFromEuler(euler.set(...rotation))
    mesh.setMatrixAt(index, matrix.compose(position, quaternion, scale))
    if (tint !== undefined) mesh.setColorAt(index, colour.setHex(tint))
  }

  // 静态的鱼体颜色只写一次；每帧只更新矩阵。
  wetHomes.forEach((home, i) => {
    bodies.setColorAt(i, colour.setHex(home.tint))
    fins.setColorAt(i, colour.setHex(home.tint))
    faces.setColorAt(i, colour.setHex(0x172d2d))
  })
  JADE_TURTLE_PATHS.forEach((_, i) => {
    for (let part = 0; part < 13; part++) {
      const tint = part === 0 ? 0x4f7a58 : part < 8 ? (part % 2 ? 0x87ad70 : 0x6eaa73) : 0x83b889
      turtleParts.setColorAt(i * 13 + part, colour.setHex(tint))
    }
  })
  JADE_BIRD_PATHS.forEach((_, i) => {
    birdBodies.setColorAt(i, colour.setHex(0xf2f4ef))
    birdWings.setColorAt(i, colour.setHex(0xe4e8e2))
  })

  return function update(t: number): void {
    const time = Number.isFinite(t) ? t : 0

    for (const [i, home] of wetHomes.entries()) {
      // 每条鱼绕自己的锚点走一个小椭圆，相位由种子错开——整群同步转圈是最假的那种动。
      const phase = time * (0.22 + home.seed * 0.16) + home.seed * 31
      const rx = 2.4 + home.seed * 2.2,
        rz = 1.8 + home.seed * 1.9
      let x = home.x + Math.cos(phase) * rx
      let z = home.z + Math.sin(phase) * rz
      // 锚点入水不代表整条轨迹入水：椭圆半径到 4.6，鱼会游进礁斑的浅处。
      // 上一版在那里算出的 `海床+0.7` 直接是正数，**鱼就飞到水面上去了**。
      // 浅到一定程度就退回锚点——锚点是建构时筛过的深水点。
      if (depthAt(x, z) < FISH_MIN_DEPTH) {
        x = home.x
        z = home.z
      }
      const seabed = -depthAt(x, z)
      const yaw = Math.atan2(-Math.sin(phase) * rx, Math.cos(phase) * rz)
      // 全身（含背鳍、叉尾）都留在水面下，腹部也不能切入海床。
      const y = Math.min(-1.1, Math.max(seabed + 0.52, -1.2 - home.seed * 1.2))
      const size = 0.83 + home.seed * 0.17
      put(bodies, i, x, y, z, [size, size, size], [0, yaw, 0], undefined)
      put(faces, i, x, y, z, [size, size, size], [0, yaw, 0], undefined)
      // 尾鳍挂在身后，摆动频率随机——整群同频会读成机械。
      const swing = Math.sin(time * (5.5 + home.seed * 3) + home.seed * 17) * 0.55
      put(
        fins,
        i,
        x - Math.sin(yaw) * 0.93 * size,
        y,
        z - Math.cos(yaw) * 0.93 * size,
        [size, size, size],
        [0, yaw + swing, 0],
        undefined,
      )
    }

    JADE_TURTLE_PATHS.forEach((_, i) => {
      const { x, z, yaw } = jadeTurtlePose(time, i)
      const y = -0.68 + Math.sin(time * 1.4 + i) * 0.045
      const base = i * 13
      put(turtleParts, base, x, y, z, [1.55, 0.38, 1.95], [0, yaw, 0])
      for (let scute = 0; scute < 7; scute++) {
        const a = (scute * Math.PI) / 3
        const lateral = scute === 6 ? 0 : Math.cos(a) * 0.78
        const longitudinal = scute === 6 ? 0 : Math.sin(a) * 1.05
        put(
          turtleParts,
          base + 1 + scute,
          x + Math.cos(yaw) * lateral + Math.sin(yaw) * longitudinal,
          y + 0.36,
          z - Math.sin(yaw) * lateral + Math.cos(yaw) * longitudinal,
          [0.37, 0.075, 0.5],
          [0, yaw, 0],
        )
      }
      put(
        turtleParts,
        base + 8,
        x + Math.sin(yaw) * 1.88,
        y - 0.05,
        z + Math.cos(yaw) * 1.88,
        [0.48, 0.27, 0.58],
        [0, yaw, 0],
      )
      for (let side = 0; side < 2; side++)
        for (let front = 0; front < 2; front++) {
          const sign = side ? 1 : -1
          const direction = front ? 1 : -1
          const lateral = sign * 1.48
          const longitudinal = direction * 0.92
          const stroke = Math.sin(time * 1.7 + i + front * Math.PI) * 0.15
          put(
            turtleParts,
            base + 9 + side * 2 + front,
            x + Math.cos(yaw) * lateral + Math.sin(yaw) * longitudinal,
            y - 0.13 + stroke,
            z - Math.sin(yaw) * lateral + Math.cos(yaw) * longitudinal,
            [0.84, 0.09, 0.4],
            [0, yaw + sign * direction * 0.35, 0],
          )
        }
    })

    JADE_BIRD_PATHS.forEach((path, i) => {
      const angle = time * path.speed + i * 1.7
      const x = path.x + Math.cos(angle) * path.rx
      const z = path.z + Math.sin(angle) * path.rz
      // 掠过鞍部时略微下沉，绕到外海一侧再抬起来。
      const y = path.y + Math.sin(angle * 2 + i) * 7
      const yaw = Math.atan2(
        -Math.sin(angle) * path.rx * Math.sign(path.speed),
        Math.cos(angle) * path.rz * Math.sign(path.speed),
      )
      put(birdBodies, i, x, y, z, [0.27, 0.17, 0.68], [0, yaw, 0])
      const bank = Math.sin(time * 1.7 + i * 2) * 0.14
      put(birdWings, i, x, y + 0.1, z, [1, 1, 1], [0, yaw, bank])
    })

    for (const mesh of pools) {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }
}

/** 给测试用：实际入水的鱼数与各池容量，避免"放了但全在岸上"这种静默失败。 */
export function jadeEcologyCensus() {
  const fish = fishHomes()
  return {
    planned: fish.length,
    inWater: fish.filter((f) => depthAt(f.x, f.z) > FISH_MIN_DEPTH).length,
    turtles: JADE_TURTLE_PATHS.length,
    birds: JADE_BIRD_PATHS.length,
    /** 礁盘半径，用来断言鱼群没跑到礁环外的深海或岸上。 */
    lagoonOuter: JADE_RADII.lagoonEdge,
    shoreAt: (angle: number) => JADE_RADII.shore + shoreDrift(angle),
  }
}
