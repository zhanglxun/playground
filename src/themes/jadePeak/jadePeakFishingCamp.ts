import * as THREE from 'three'
import { LowPolyModelContext, type Vec3 } from '../shared/lowPolyModelContext'
import { colouredPart, jadeBakedMaterial, mergeParts } from './jadePeakFlora'
import { jadeOverwaterLayout } from './jadePeakOverwater'

/**
 * P6-5～P6-9 渔家生活的器物（场景美术，没有设施行为）。
 *
 * - **渔家晒场**（可移动地标）：晒鱼架 P6-7、竹竿上晾的渔网 P6-5、鱼笼鱼篓 P6-6。
 *   摆在木栈道旁的滩坡上——坡本来就不可建，不占玩家一格。全部用共享原语拼，
 *   每件器物各自贴地（滩坡有坡度，整组一个锚点会一头埋一头悬空），整组 3 个批次。
 * - **拖上岸的独木舟**（可移动地标）P6-8：船身半埋、桨斜靠、身后两道拖痕通向水线。
 * - **贝壳堆** P6-9：挂在小舍组里（庭院本来是保护格），"长期有人住"的信号。
 * - **浮球串** P6-9：挂在站着钓鱼那位所在的浮桥转角。
 */

const BAMBOO = 0xb49a5c
const BAMBOO_DARK = 0x8a7442
const WEAVE = 0x9c7a46
const WEAVE_DARK = 0x7a5c34
const NET = 0xd9d3c0
const NET_PATCH = 0x8f9c8a

function hash(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

/** 组内局部坐标 (x, z) 处立一件器物：先把局部偏移转到组里，再贴那一点的地面。 */
function piece(ctx: LowPolyModelContext, x: number, z: number, build: () => void) {
  ctx.onGround(x, z, build)
}

/**
 * 剖开晒干的鱼，**尾巴朝上挂在杆上、头朝下**：扁的纺锤形身子 + 叉尾 + 一道粉色剖面。
 * 第一版是纯矩形片，远看是一排晾着的衣服。局部原点在尾巴根（挂钩处）。
 */
function driedFishGeometry(ctx: LowPolyModelContext): THREE.BufferGeometry {
  // 低分段就够：一条晒鱼在全景里几个像素，二十来条共用这一份。
  const body = new THREE.SphereGeometry(1, 6, 4)
  const tail = new THREE.BufferGeometry()
  tail.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0, -0.11, 0.13, 0, 0.11, 0.13, 0, 0, 0.04, 0], 3),
  )
  tail.setIndex([0, 1, 3, 0, 3, 2, 3, 1, 0, 2, 3, 0])
  tail.computeVertexNormals()
  const parts = [
    colouredPart(
      body,
      0xd8dad4,
      new THREE.Matrix4().compose(
        new THREE.Vector3(0, -0.24, 0),
        new THREE.Quaternion(),
        new THREE.Vector3(0.1, 0.22, 0.022),
      ),
    ),
    // 剖开的一面：粉色的鱼肉，比银白的鱼皮小一圈、贴在前面。
    colouredPart(
      body,
      0xe2a393,
      new THREE.Matrix4().compose(
        new THREE.Vector3(0, -0.25, 0.012),
        new THREE.Quaternion(),
        new THREE.Vector3(0.075, 0.18, 0.014),
      ),
    ),
    colouredPart(tail, 0xb9bcb4, new THREE.Matrix4().makeTranslation(0, -0.04, 0)),
  ]
  body.dispose()
  tail.dispose()
  return mergeParts(ctx, parts, '晒鱼')
}

/** 圆锥形鱼笼：竹篾编的锥体（颜色分环假装编纹）+ 大口一圈箍，侧躺时口朝一边。局部 +x 是笼尖。 */
function trapGeometry(ctx: LowPolyModelContext): THREE.BufferGeometry {
  const cone = new THREE.ConeGeometry(0.34, 1.15, 10, 6, true)
  const bands = cone.toNonIndexed()
  cone.dispose()
  const position = bands.getAttribute('position')
  const colors: number[] = []
  const light = new THREE.Color(WEAVE),
    dark = new THREE.Color(WEAVE_DARK)
  for (let i = 0; i < position.count; i++) {
    const tri = Math.floor(i / 3)
    // 同一个三角形同一种颜色：一环深一环浅，读成竹篾一圈圈绕上去。
    const y = (position.getY(tri * 3) + position.getY(tri * 3 + 1) + position.getY(tri * 3 + 2)) / 3
    const c = Math.floor((y + 0.6) * 9) % 2 ? light : dark
    colors.push(c.r, c.g, c.b)
  }
  bands.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  // 合并要求各零件属性集一致：去掉锥体自带的 uv。
  bands.deleteAttribute('uv')
  bands.rotateZ(-Math.PI / 2)
  const hoop = new THREE.TorusGeometry(0.34, 0.035, 4, 12)
  hoop.rotateY(Math.PI / 2)
  const funnel = new THREE.ConeGeometry(0.22, 0.35, 8, 1, true)
  funnel.rotateZ(Math.PI / 2)
  const parts = [
    bands,
    colouredPart(hoop, WEAVE_DARK, new THREE.Matrix4().makeTranslation(-0.575, 0, 0)),
    colouredPart(funnel, WEAVE_DARK, new THREE.Matrix4().makeTranslation(-0.45, 0, 0)),
  ]
  hoop.dispose()
  funnel.dispose()
  return mergeParts(ctx, parts, '鱼笼')
}

/** P6-7 晒鱼架：两副 A 字竹架扛三根横杆，剖开的鱼一排排挂着，银白带粉。 */
function dryingRack(ctx: LowPolyModelContext, root: THREE.Group, x: number, z: number) {
  const fish = driedFishGeometry(ctx)
  const material = jadeBakedMaterial(ctx)
  piece(ctx, x, z, () => {
    for (const end of [-1.6, 1.6]) {
      ctx.beam(root, [x + end - 0.1, -0.2, z - 0.75], [x + end, 1.9, z], 0.05, BAMBOO)
      ctx.beam(root, [x + end + 0.1, -0.2, z + 0.75], [x + end, 1.9, z], 0.05, BAMBOO)
    }
    for (const [height, depth] of [
      [1.85, 0],
      [1.25, -0.42],
      [1.25, 0.42],
    ] as const) {
      ctx.beam(
        root,
        [x - 1.75, height, z + depth],
        [x + 1.75, height, z + depth],
        0.035,
        BAMBOO_DARK,
      )
      for (let i = 0; i < 7; i++) {
        const fx = x - 1.35 + i * 0.45 + (hash(i + height * 10) - 0.5) * 0.08
        const size = 0.9 + hash(i * 3 + depth) * 0.3
        ctx.add(
          root,
          fish,
          0xffffff,
          [fx, height - 0.02, z + depth],
          [size, size, size],
          [0, (hash(i + 7) - 0.5) * 0.4 + (depth < 0 ? Math.PI : 0), (hash(i + 9) - 0.5) * 0.18],
          material,
        )
      }
    }
  })
}

/** P6-5 晾网：两根竹竿之间垂下来的网，带一块补丁和一个破口。网用细绳格子拼，不用贴图。 */
function dryingNet(ctx: LowPolyModelContext, root: THREE.Group, x: number, z: number) {
  const width = 3.4,
    top = 2.1,
    columns = 12,
    rows = 7
  piece(ctx, x, z, () => {
    for (const side of [-1, 1])
      ctx.beam(
        root,
        [x + side * width * 0.52, -0.3, z],
        [x + side * width * 0.55, top + 0.25, z],
        0.055,
        BAMBOO,
      )
    ctx.beam(root, [x - width * 0.55, top, z], [x + width * 0.55, top, z], 0.03, BAMBOO_DARK)
    // 网底垂成一条弧：中间最低。
    const at = (c: number, r: number): Vec3 => {
      const u = c / columns
      const sag = Math.sin(u * Math.PI) * 0.45
      return [
        x - width / 2 + u * width,
        top - (r / rows) * (top - 0.35 - sag) - sag * (r / rows),
        z + Math.sin(u * 5 + r) * 0.04,
      ]
    }
    const hole = (c: number, r: number) => c >= 7 && c <= 8 && r >= 3 && r <= 4
    for (let c = 0; c <= columns; c++)
      for (let r = 0; r < rows; r++)
        if (!hole(c, r)) ctx.beam(root, at(c, r), at(c, r + 1), 0.012, NET, ctx.box)
    for (let r = 1; r <= rows; r++)
      for (let c = 0; c < columns; c++)
        if (!hole(c, r)) ctx.beam(root, at(c, r), at(c + 1, r), 0.012, NET, ctx.box)
    // 补丁：一块颜色不同的密网，读成"补过"。
    const patch = at(3, 3)
    ctx.add(
      root,
      ctx.box,
      NET_PATCH,
      [patch[0] + 0.14, patch[1] - 0.14, patch[2]],
      [0.5, 0.42, 0.02],
    )
    // 网脚压着两块石头，一截网拖在沙上。
    ctx.add(root, ctx.box, 0x5a5550, [x - 0.8, 0.1, z + 0.35], [0.36, 0.2, 0.3], [0.1, 0.5, 0.08])
  })
}

/** P6-6 鱼笼（圆锥笼侧躺，几道箍）与鱼篓（直立、带口沿）。 */
function trapsAndBaskets(ctx: LowPolyModelContext, root: THREE.Group, x: number, z: number) {
  const trap = trapGeometry(ctx)
  const material = jadeBakedMaterial(ctx)
  const traps: [number, number, number][] = [
    [0, 0, 0.3],
    [0.95, 0.35, -0.5],
    [0.4, -0.85, 1.4],
  ]
  for (const [dx, dz, yaw] of traps)
    piece(ctx, x + dx, z + dz, () => {
      const cx = x + dx,
        cz = z + dz
      ctx.add(root, trap, 0xffffff, [cx, 0.3, cz], [1, 1, 1], [0, yaw, 0.08], material)
    })
  for (const [dx, dz] of [
    [-0.9, 0.6],
    [-1.35, -0.1],
  ] as const)
    piece(ctx, x + dx, z + dz, () => {
      ctx.add(root, ctx.cylinder, WEAVE, [x + dx, 0.28, z + dz], [0.3, 0.56, 0.3])
    })
}

export function buildJadeFishingCamp(ctx: LowPolyModelContext, camp: THREE.Group): void {
  dryingRack(ctx, camp, -1.6, 0)
  dryingNet(ctx, camp, 2.9, 1.4)
  trapsAndBaskets(ctx, camp, 1.2, -2.4)
}

/** 独木舟船身：沿 x 的 U 形截面，两头收尖，外壳深、内膛浅，口沿一圈亮边。 */
function canoeHull(ctx: LowPolyModelContext): THREE.BufferGeometry {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const rings = 15,
    arc = 8,
    length = 4.6
  const outer = new THREE.Color(0x5e3e26),
    inner = new THREE.Color(0x9a7348),
    rim = new THREE.Color(0xb88f5c)
  const push = (x: number, y: number, z: number, c: THREE.Color) => {
    positions.push(x, y, z)
    colors.push(c.r, c.g, c.b)
    return positions.length / 3 - 1
  }
  const grid: number[][][] = [[], []]
  for (let k = 0; k <= rings; k++) {
    const t = k / rings
    const x = (t - 0.5) * length
    const taper = Math.pow(Math.max(0, 1 - Math.abs(t - 0.5) * 2), 0.55)
    const width = 0.45 * taper + 0.02,
      depth = 0.36 * taper + 0.02
    // 船头略翘。
    const lift = t > 0.8 ? (t - 0.8) * 0.9 : 0
    grid[0]!.push([])
    grid[1]!.push([])
    for (let j = 0; j <= arc; j++) {
      const a = (j / arc) * Math.PI
      grid[0]![k]!.push(push(x, -depth * Math.sin(a) + lift, width * Math.cos(a), outer))
      grid[1]![k]!.push(
        push(x, -depth * 0.78 * Math.sin(a) + 0.02 + lift, width * 0.8 * Math.cos(a), inner),
      )
    }
  }
  for (let k = 0; k < rings; k++)
    for (let j = 0; j < arc; j++) {
      const o = grid[0]!,
        n = grid[1]!
      indices.push(
        o[k]![j]!,
        o[k + 1]![j]!,
        o[k]![j + 1]!,
        o[k]![j + 1]!,
        o[k + 1]![j]!,
        o[k + 1]![j + 1]!,
      )
      indices.push(
        n[k]![j]!,
        n[k]![j + 1]!,
        n[k + 1]![j]!,
        n[k]![j + 1]!,
        n[k + 1]![j + 1]!,
        n[k + 1]![j]!,
      )
    }
  // 口沿：外壳与内膛在两侧的缝用一条亮边封上（复制顶点换成亮色，免得把外壳色插值过来）。
  const rimVertex = (index: number) =>
    push(positions[index * 3]!, positions[index * 3 + 1]!, positions[index * 3 + 2]!, rim)
  for (let k = 0; k < rings; k++)
    for (const j of [0, arc]) {
      const a = rimVertex(grid[0]![k]![j]!)
      const b = rimVertex(grid[0]![k + 1]![j]!)
      const c = rimVertex(grid[1]![k]![j]!)
      const d = rimVertex(grid[1]![k + 1]![j]!)
      if (j === 0) indices.push(a, c, b, b, c, d)
      else indices.push(a, b, c, b, d, c)
    }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return ctx.geometry(geometry)
}

/** P6-8 拖上岸的独木舟：局部 +x 是船头（朝陆地）。 */
export function buildJadeCanoe(ctx: LowPolyModelContext, canoe: THREE.Group): void {
  const hull = canoeHull(ctx)
  ctx.onGround(0, 0, () =>
    // 船尾一侧埋得深一点：刚拖上来，还压着沙。
    ctx.add(canoe, hull, 0xffffff, [0, 0.22, 0], [1, 1, 1], [0, 0, 0.05], jadeBakedMaterial(ctx)),
  )
  // 桨斜靠在船帮上。
  ctx.onGround(0.4, 0.75, () => {
    ctx.beam(canoe, [-0.9, 0.05, 0.95], [1.1, 0.5, 0.45], 0.05, 0x9a7a4c, ctx.box)
    ctx.add(canoe, ctx.box, 0x8a6a40, [-1.15, 0.06, 1.0], [0.5, 0.04, 0.2], [0, 0.25, 0.05])
  })
  // 两道拖痕从船尾一直延到水线：沙被龙骨压出的浅沟，比船本身更能说明"刚拖上来"。
  // 段与段要搭接、略抬高：地形网格是 1.95 间距的折面，贴得太低的短段会被沙面吃掉半截，
  // 第一版因此读成一串虚线。
  for (const side of [-0.16, 0.16])
    for (let i = 0; i < 16; i++) {
      const x = -2.5 - i * 0.55
      ctx.onGround(x, side, () =>
        ctx.add(
          canoe,
          ctx.box,
          0xa38f64,
          [x, 0.05, side + Math.sin(i * 0.4) * 0.05],
          [0.9, 0.04, 0.1],
        ),
      )
    }
}

/** P6-9 贝壳堆：小舍屋后角落，吃剩的贝壳堆成一小丘。 */
export function buildJadeMidden(ctx: LowPolyModelContext, cottage: THREE.Group): void {
  const shells = [0xf2ece0, 0xe9cdbd, 0xdcd3c1, 0xc7b8a4]
  for (let i = 0; i < 26; i++) {
    const a = hash(i) * Math.PI * 2,
      r = Math.sqrt(hash(i + 3)) * 0.75
    const x = -7 + Math.cos(a) * r,
      z = -4.6 + Math.sin(a) * r
    ctx.onGround(x, z, () =>
      ctx.add(
        cottage,
        ctx.round,
        shells[i % shells.length]!,
        [x, 0.06 + (0.75 - r) * 0.28, z],
        [0.13, 0.06, 0.1],
        [hash(i + 5), hash(i + 7) * 3, 0],
      ),
    )
  }
}

/** P6-9 浮球串：挂在站着钓鱼那个转角平台的外沿，橙白相间，中间垂下去。 */
export function buildJadeBuoyString(ctx: LowPolyModelContext, overwater: THREE.Group): void {
  const { route } = jadeOverwaterLayout()
  const corner = route[2]!
  const along = route[3]!.clone().sub(corner).normalize()
  const out = new THREE.Vector2(-along.y, along.x)
  const from = corner.clone().addScaledVector(out, -1.45).addScaledVector(along, -1.3)
  const to = from.clone().addScaledVector(along, 2.4)
  const parts: THREE.BufferGeometry[] = []
  const ball = new THREE.IcosahedronGeometry(1, 1)
  const cord = new THREE.CylinderGeometry(1, 1, 1, 4)
  const height = 1.15 + 0.35
  let previous: THREE.Vector3 | null = null
  for (let i = 0; i <= 6; i++) {
    const t = i / 6
    const p = from.clone().lerp(to, t)
    const point = new THREE.Vector3(p.x, height - Math.sin(t * Math.PI) * 0.4, p.y)
    if (previous) {
      const delta = point.clone().sub(previous)
      parts.push(
        colouredPart(
          cord,
          0xcfc2a0,
          new THREE.Matrix4().compose(
            previous.clone().add(point).multiplyScalar(0.5),
            new THREE.Quaternion().setFromUnitVectors(
              new THREE.Vector3(0, 1, 0),
              delta.clone().normalize(),
            ),
            new THREE.Vector3(0.015, delta.length(), 0.015),
          ),
        ),
      )
    }
    if (i > 0 && i < 6)
      parts.push(
        colouredPart(
          ball,
          i % 2 ? 0xe8793a : 0xf1ede2,
          new THREE.Matrix4().compose(
            point.clone().add(new THREE.Vector3(0, -0.12, 0)),
            new THREE.Quaternion(),
            new THREE.Vector3(0.13, 0.13, 0.13),
          ),
        ),
      )
    previous = point
  }
  ball.dispose()
  cord.dispose()
  ctx.add(
    overwater,
    mergeParts(ctx, parts, '浮球串'),
    0xffffff,
    [0, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
    jadeBakedMaterial(ctx),
  )
}
