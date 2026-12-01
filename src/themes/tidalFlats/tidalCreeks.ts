/**
 * 潮沟网：程序化生长的分形河网，烘成一张网格场。
 *
 * 航拍滩涂最有辨识度的就是潮沟——主沟从海边弯弯曲曲地往陆地伸，越往里分叉越多、越细，
 * 像树枝或叶脉。这里不用噪声直接造（噪声出来的是一片斑，不是一棵树），而是**真的长一棵树**：
 *
 * 1. 在泥滩外缘放几个入海口，每个入海口长出一条主沟，朝陆地方向走；
 * 2. 每走一步方向都在摆（蛇行），同时被往陆地方向轻轻拉回；
 * 3. 走着走着按概率分叉，子沟更窄、偏开 30°～60°；
 * 4. 一条沟碰到别的沟附近、或者窄到看不见、或者走到海堤脚下就停。
 *
 * 第 4 条让沟与沟之间自然留出间隔，整片泥滩被均匀地"填满"——这就是真实潮沟网的样子。
 *
 * 结果是一串线段（带宽度），再盖章烘进一张 0.5 单位分辨率的网格：
 * - `carve`：沟底下切多深（米），高度场用；
 * - `core`：沟心到沟边 1→0 的剖面，着色器用来画沟里的积水；
 * - `bank`：沟两岸一圈湿泥带。
 *
 * 全部确定性：同一个种子永远长出同一张网（布点刷新不换位置）。
 */

/** 确定性随机数（mulberry32）：同一个种子永远同一串数。 */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface CreekSegment {
  ax: number
  az: number
  bx: number
  bz: number
  /** 起点与终点处的沟宽（单位）。 */
  wa: number
  wb: number
  /** 第几级沟：主沟 0，一级支沟 1…… */
  order: number
  /** 所属的入海口（哪棵树）。 */
  tree: number
}

export interface CreekNetworkOptions {
  seed: number
  /** 入海口：位置、初始宽度。 */
  mouths: readonly { x: number; z: number; width: number }[]
  /** 离海堤还有多远（岸线坐标 s）就停。 */
  stopShore: number
  /** 岸线坐标：0 在海堤顶，往海里增大。 */
  shoreAt: (x: number, z: number) => number
  /** 障碍（小岛）：沟绕着它走。 */
  obstacles: readonly { x: number; z: number; radius: number }[]
  bounds: { minX: number; maxX: number }
  /** 盐沼起止的岸线坐标：进了盐沼沟收得更快。 */
  marshShore: (x: number) => number
}

const STEP = 1.6

/** 两个角之差，落在 (-π, π]。 */
function angleDelta(target: number, current: number): number {
  return Math.atan2(Math.sin(target - current), Math.cos(target - current))
}

interface Node {
  x: number
  z: number
  w: number
  tree: number
  branch: number
  index: number
}

export function growCreekNetwork(options: CreekNetworkOptions): CreekSegment[] {
  const random = createRandom(options.seed)
  const segments: CreekSegment[] = []
  // 空间哈希：已经长出来的沟点，用来判断"碰到别的沟附近"。
  const CELL = 4
  const grid = new Map<string, Node[]>()
  const insert = (node: Node) => {
    const key = `${Math.floor(node.x / CELL)}:${Math.floor(node.z / CELL)}`
    const bucket = grid.get(key)
    if (bucket) bucket.push(node)
    else grid.set(key, [node])
  }
  const crowded = (x: number, z: number, w: number, branch: number, index: number) => {
    const cx = Math.floor(x / CELL),
      cz = Math.floor(z / CELL)
    for (let dz = -3; dz <= 3; dz++)
      for (let dx = -3; dx <= 3; dx++) {
        const bucket = grid.get(`${cx + dx}:${cz + dz}`)
        if (!bucket) continue
        for (const node of bucket) {
          // 自己身后刚走过的几步、以及分叉点附近的母沟不算。
          if (node.branch === branch && node.index > index - 8) continue
          const clearance = (w + node.w) / 2 + 1.3 + 0.3 * Math.min(w, node.w)
          if ((node.x - x) ** 2 + (node.z - z) ** 2 < clearance * clearance) return true
        }
      }
    return false
  }

  interface Branch {
    x: number
    z: number
    angle: number
    w: number
    order: number
    tree: number
    id: number
    phase: number
    /** 当前曲率（每步拐多少弧度），随机漂移。 */
    curvature: number
    /** 刚分出来的支沟头几步不查拥挤（它就是从母沟边上长出来的）。 */
    grace: number
    parentId: number
  }
  let nextId = 0
  const stack: Branch[] = options.mouths.map((mouth, tree) => ({
    x: mouth.x,
    z: mouth.z,
    angle: -Math.PI / 2 + (random() - 0.5) * 0.5,
    w: mouth.width,
    order: 0,
    tree,
    id: nextId++,
    phase: random() * Math.PI * 2,
    curvature: 0,
    grace: 0,
    parentId: -1,
  }))
  // 先长主沟、再长支沟：主沟先占地方，支沟去填空隙（广度优先，不是深度优先）。
  const queue = stack
  const LANDWARD = -Math.PI / 2
  let guard = 0
  while (queue.length && guard++ < 4000 && segments.length < 9000) {
    const branch = queue.shift()!
    let sinceFork = 0
    for (let index = 0; index < 400; index++) {
      const shore = options.shoreAt(branch.x, branch.z)
      if (shore < options.stopShore || branch.w < 0.38) break
      const inMarsh = shore < options.marshShore(branch.x)
      // 蛇行：曲率是一个慢慢漂移的随机量（Ornstein–Uhlenbeck），方向沿着它连续地拐——
      // 这样拐出来的是一串大小不一的弯，不是正弦波那种等距的 S。宽沟曲率小（大弯），窄沟曲率大。
      branch.curvature += (random() - 0.5) * (0.05 + 0.07 / (1 + branch.w * 0.5))
      branch.curvature *= 0.92 + 0.007 * Math.min(branch.w, 6)
      const maxCurve = 0.05 + 0.12 / (1 + branch.w * 0.5)
      branch.curvature = Math.max(-maxCurve, Math.min(maxCurve, branch.curvature))
      branch.angle += branch.curvature
      // 往陆地方向拉回：拉得很弱，弯能拐开；头朝海的时候拉得重一些，免得掉头倒流。
      const heading = angleDelta(LANDWARD, branch.angle)
      const pull = (0.03 + 0.015 * Math.min(branch.order, 3)) * (Math.abs(heading) > 1.0 ? 2.5 : 1)
      branch.angle += heading * pull
      void inMarsh
      let nx = branch.x + Math.cos(branch.angle) * STEP
      let nz = branch.z + Math.sin(branch.angle) * STEP
      // 绕开小岛：往远离岛心的方向拐。
      for (const obstacle of options.obstacles) {
        const dx = nx - obstacle.x,
          dz = nz - obstacle.z
        const reach = obstacle.radius + branch.w / 2 + 3
        if (dx * dx + dz * dz < reach * reach) {
          const away = Math.atan2(dz, dx)
          branch.angle += angleDelta(away, branch.angle) * 0.45
          nx = branch.x + Math.cos(branch.angle) * STEP
          nz = branch.z + Math.sin(branch.angle) * STEP
        }
      }
      if (nx < options.bounds.minX || nx > options.bounds.maxX) break
      if (index >= branch.grace && crowded(nx, nz, branch.w, branch.id, index)) break
      const wb = branch.w * (inMarsh ? 0.985 : 0.998)
      segments.push({
        ax: branch.x,
        az: branch.z,
        bx: nx,
        bz: nz,
        wa: branch.w,
        wb,
        order: branch.order,
        tree: branch.tree,
      })
      insert({ x: nx, z: nz, w: wb, tree: branch.tree, branch: branch.id, index })
      branch.x = nx
      branch.z = nz
      branch.w = wb
      sinceFork++
      // 分叉：宽沟分得少、细沟分得多；两次分叉之间至少隔几步。
      // 越靠岸分得越密：潮沟在盐沼前缘散成一把扇子。
      const nearShore = 1 - Math.max(0, Math.min(1, (shore - options.marshShore(branch.x)) / 70))
      const forkChance =
        branch.w > 0.7 ? (0.04 + 0.04 / (0.5 + branch.w * 0.25)) * (0.6 + 1.6 * nearShore) : 0
      if (sinceFork > 4 && random() < forkChance) {
        sinceFork = 0
        const side = random() < 0.5 ? -1 : 1
        const childW = branch.w * (0.4 + random() * 0.25)
        queue.push({
          x: branch.x,
          z: branch.z,
          angle: branch.angle + side * (0.6 + random() * 0.5),
          w: childW,
          order: branch.order + 1,
          tree: branch.tree,
          id: nextId++,
          phase: random() * Math.PI * 2,
          curvature: side * 0.04,
          grace: Math.ceil((branch.w + childW) / STEP) + 3,
          parentId: branch.id,
        })
        // 母沟分出去一股水，自己也窄一点；同时往另一侧偏一点（真实的分叉是 Y 形，不是 T 形）。
        branch.w *= 0.9
        branch.angle -= side * 0.18
      }
    }
  }
  return segments
}

/** 沟深：宽沟深、窄沟浅，有上限（主沟口约 1.6 米）。 */
export function creekDepth(width: number): number {
  return Math.min(1.6, 0.1 + 0.19 * width)
}

export interface CreekField {
  minX: number
  minZ: number
  /** 一格多少单位。 */
  cell: number
  width: number
  height: number
  carve: Float32Array
  core: Float32Array
  bank: Float32Array
}

/** 把线段盖章烘进网格（取最大值，沟与沟交汇处不会叠加挖深）。 */
export function bakeCreekField(
  segments: readonly CreekSegment[],
  area: { minX: number; maxX: number; minZ: number; maxZ: number; cell: number },
): CreekField {
  const width = Math.round((area.maxX - area.minX) / area.cell) + 1
  const height = Math.round((area.maxZ - area.minZ) / area.cell) + 1
  const carve = new Float32Array(width * height)
  const core = new Float32Array(width * height)
  const bank = new Float32Array(width * height)
  for (const s of segments) {
    const halfMax = Math.max(s.wa, s.wb) / 2
    const reach = halfMax + 1.5 + 0.4 * Math.max(s.wa, s.wb)
    const x0 = Math.max(0, Math.floor((Math.min(s.ax, s.bx) - reach - area.minX) / area.cell))
    const x1 = Math.min(
      width - 1,
      Math.ceil((Math.max(s.ax, s.bx) + reach - area.minX) / area.cell),
    )
    const z0 = Math.max(0, Math.floor((Math.min(s.az, s.bz) - reach - area.minZ) / area.cell))
    const z1 = Math.min(
      height - 1,
      Math.ceil((Math.max(s.az, s.bz) + reach - area.minZ) / area.cell),
    )
    const vx = s.bx - s.ax,
      vz = s.bz - s.az
    const lengthSq = vx * vx + vz * vz || 1
    for (let gz = z0; gz <= z1; gz++)
      for (let gx = x0; gx <= x1; gx++) {
        const px = area.minX + gx * area.cell,
          pz = area.minZ + gz * area.cell
        const t = Math.max(0, Math.min(1, ((px - s.ax) * vx + (pz - s.az) * vz) / lengthSq))
        const d = Math.hypot(px - (s.ax + vx * t), pz - (s.az + vz * t))
        const w = s.wa + (s.wb - s.wa) * t
        // 画面上最细的沟也要有半个单位宽，否则在 0.5 的格子里时有时无。
        const r = Math.max(0.42, w / 2)
        const i = gz * width + gx
        const bankReach = r + 1.2 + 0.45 * w
        if (d < bankReach) bank[i] = Math.max(bank[i]!, 1 - smooth01((d - r) / (bankReach - r)))
        if (d >= r) continue
        const p = 1 - (d / r) ** 2
        core[i] = Math.max(core[i]!, p)
        // 平底 U 形：沟心一段平，两壁陡。
        carve[i] = Math.max(carve[i]!, creekDepth(w) * Math.min(1, p * 1.6) ** 0.8)
      }
  }
  return { minX: area.minX, minZ: area.minZ, cell: area.cell, width, height, carve, core, bank }
}

function smooth01(t: number): number {
  const c = Math.max(0, Math.min(1, t))
  return c * c * (3 - 2 * c)
}

/** 双线性采样；网格外返回 0。 */
export function sampleField(field: CreekField, values: Float32Array, x: number, z: number): number {
  const fx = (x - field.minX) / field.cell,
    fz = (z - field.minZ) / field.cell
  if (fx < 0 || fz < 0 || fx > field.width - 1 || fz > field.height - 1) return 0
  const ix = Math.min(field.width - 2, Math.floor(fx)),
    iz = Math.min(field.height - 2, Math.floor(fz))
  const tx = fx - ix,
    tz = fz - iz
  const i = iz * field.width + ix
  const a = values[i]!,
    b = values[i + 1]!,
    c = values[i + field.width]!,
    d = values[i + field.width + 1]!
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz
}
