import type { XZ } from './defenseData'
import { terrainAt } from '../cliffFortressTerrain'

/**
 * 地面车辆的可通行格网（补给车用）。
 *
 * 可通行 = 地形分类为 `buildable` 的 2×2 格：村落缓坡、跑道保留带、崖沿装饰带都是 `protected` / `background`，
 * 车根本不会开进去——不再出现"开上湾头斜坡、悬在半空"的穿帮。格网与 `groundCandidates` 同一套格心，
 * 补给站位、补给包位本来就落在格心上。
 *
 * 寻路：8 邻接 A*（不切角），再做视线拉直。结果带缓存，确定性。
 */

const X0 = -29
const Z0 = -63
const STEP = 2
const COLS = 33
const ROWS = 83

let walkable: Uint8Array | null = null
function grid(): Uint8Array {
  if (walkable) return walkable
  walkable = new Uint8Array(COLS * ROWS)
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      walkable[r * COLS + c] = terrainAt(X0 + c * STEP, Z0 + r * STEP) === 'buildable' ? 1 : 0
  return walkable
}

const colOf = (x: number) => Math.round((x - X0) / STEP)
const rowOf = (z: number) => Math.round((z - Z0) / STEP)
const inGrid = (c: number, r: number) => c >= 0 && c < COLS && r >= 0 && r < ROWS

/** 点所在格是否可通行（视线检测与测试用）。 */
export function isDrivable(x: number, z: number): boolean {
  const c = colOf(x),
    r = rowOf(z)
  return inGrid(c, r) && grid()[r * COLS + c] === 1
}

/** 吸附到最近的可通行格（半径 3 格内），没有则 null。 */
function snap(x: number, z: number): number | null {
  const g = grid()
  const c0 = colOf(x),
    r0 = rowOf(z)
  let best: number | null = null,
    bestD = Infinity
  for (let dr = -3; dr <= 3; dr++)
    for (let dc = -3; dc <= 3; dc++) {
      const c = c0 + dc,
        r = r0 + dr
      if (!inGrid(c, r) || !g[r * COLS + c]) continue
      const d = Math.hypot(X0 + c * STEP - x, Z0 + r * STEP - z)
      if (d < bestD) {
        bestD = d
        best = r * COLS + c
      }
    }
  return best
}

function lineClear(a: XZ, b: XZ): boolean {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1])
  const n = Math.max(1, Math.ceil(len / 0.5))
  for (let i = 0; i <= n; i++) {
    const t = i / n
    if (!isDrivable(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) return false
  }
  return true
}

let mainRegion: Uint8Array | null = null
/**
 * 最大的一块连通可通行地面（8 邻接）。跑道保留带、湾头、林地把岛切成几块，补给车只能在自己那一块里开；
 * 补给包位与默认的补给站选址都只用这一块，保证站和包是通的。
 */
function mainComponent(): Uint8Array {
  if (mainRegion) return mainRegion
  const g = grid()
  const label = new Int32Array(COLS * ROWS)
  let best = 0,
    bestSize = 0,
    next = 0
  for (let start = 0; start < g.length; start++) {
    if (!g[start] || label[start]) continue
    const id = ++next
    const stack = [start]
    label[start] = id
    let size = 0
    while (stack.length) {
      const i = stack.pop()!
      size++
      const c = i % COLS,
        r = Math.floor(i / COLS)
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          const nc = c + dc,
            nr = r + dr
          if (!inGrid(nc, nr)) continue
          // 与寻路同一条规矩：斜着走要求两个相邻的正向格都能走（不切角）。
          if (dr !== 0 && dc !== 0 && (!g[r * COLS + nc] || !g[nr * COLS + c])) continue
          const j = nr * COLS + nc
          if (g[j] && !label[j]) {
            label[j] = id
            stack.push(j)
          }
        }
    }
    if (size > bestSize) {
      bestSize = size
      best = id
    }
  }
  mainRegion = new Uint8Array(COLS * ROWS)
  for (let i = 0; i < label.length; i++) mainRegion[i] = label[i] === best ? 1 : 0
  return mainRegion
}

/** 这一点在不在最大的那块连通可通行地面上（吸附到最近的可通行格再判断）。 */
export function inMainRegion(x: number, z: number): boolean {
  const cell = snap(x, z)
  return cell !== null && mainComponent()[cell] === 1
}

const cache = new Map<string, XZ[] | null>()

/**
 * 从 `from` 到 `to` 的行车折线（首点 = from、末点 = to，原样保留，中间点都在可通行格上）。
 * 起终点附近没有可通行格或不连通时为 null。
 */
export function drivePath(from: XZ, to: XZ): XZ[] | null {
  const a = snap(from[0], from[1]),
    b = snap(to[0], to[1])
  if (a === null || b === null) return null
  const key = `${a}>${b}`
  let cells = cache.get(key)
  if (cells === undefined) {
    cells = search(a, b)
    cache.set(key, cells)
  }
  if (!cells) return null
  // 起终点是精确坐标（可能在格心之间），中间点是格心，再拉直。
  const raw: XZ[] = [from, ...cells.slice(1, -1), to]
  const out: XZ[] = [raw[0]!]
  let i = 0
  while (i < raw.length - 1) {
    let j = raw.length - 1
    while (j > i + 1 && !lineClear(raw[i]!, raw[j]!)) j--
    out.push(raw[j]!)
    i = j
  }
  return out
}

/** 折线总长。 */
export function pathLength(path: readonly XZ[]): number {
  let l = 0
  for (let i = 1; i < path.length; i++)
    l += Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1])
  return l
}

function search(start: number, goal: number): XZ[] | null {
  const g = grid()
  const gScore = new Float64Array(COLS * ROWS).fill(Infinity)
  const from = new Int32Array(COLS * ROWS).fill(-1)
  const closed = new Uint8Array(COLS * ROWS)
  const gc = goal % COLS,
    gr = Math.floor(goal / COLS)
  const h = (i: number) => Math.hypot((i % COLS) - gc, Math.floor(i / COLS) - gr)
  const open: Array<[number, number]> = [[h(start), start]]
  gScore[start] = 0
  while (open.length) {
    let k = 0
    for (let i = 1; i < open.length; i++) if (open[i]![0] < open[k]![0]) k = i
    const [, cur] = open.splice(k, 1)[0]!
    if (closed[cur]) continue
    closed[cur] = 1
    if (cur === goal) break
    const c = cur % COLS,
      r = Math.floor(cur / COLS)
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        if (!dc && !dr) continue
        const nc = c + dc,
          nr = r + dr
        if (!inGrid(nc, nr) || !g[nr * COLS + nc]) continue
        // 不切角：斜走时两侧的格都得能走。
        if (dc && dr && (!g[r * COLS + nc] || !g[nr * COLS + c])) continue
        const n = nr * COLS + nc
        const cost = gScore[cur]! + (dc && dr ? Math.SQRT2 : 1)
        if (cost < gScore[n]!) {
          gScore[n] = cost
          from[n] = cur
          open.push([cost + h(n), n])
        }
      }
  }
  if (!closed[goal]) return null
  const cells: XZ[] = []
  for (let i = goal; i !== -1; i = from[i]!)
    cells.push([X0 + (i % COLS) * STEP, Z0 + Math.floor(i / COLS) * STEP])
  return cells.reverse()
}
