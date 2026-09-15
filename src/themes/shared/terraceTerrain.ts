/**
 * 台地地形——把"每格一个离散层号"变成可查询的数据，供世界几何、地形覆盖与场景
 * 编辑器共用同一份真相。
 *
 * 立项与拍板结论见
 * `docs/planning/milestones/台地地形系统与红岩峡谷场景-实施计划.md`。三条必须先知道的：
 *
 * 1. **层内绝对平坦。** 0 层 = 主建设面 = 主题的 `groundSurfaceY`。这是设施、道路、
 *    游客、建造网格共同锚定的那个契约值，台地系统没有放松它，只是让别的层存在。
 * 2. **v1 只有 0 层可建**（`BUILDABLE_TERRACE_LEVELS`）。台顶是看得见上不去的景观。
 *    放开它是 v2 的一个开关，不是重做——见该文档 §2.3。
 * 3. **本文件不依赖 three。** 几何在 `terraceTerrainGeometry.ts` 里生成；编辑器要
 *    在没有世界运行时的情况下预览地形，所以解析必须是纯数据。
 */

/** 层号。整数，0 = 主建设面。负数向下（谷底），正数向上（台顶）。 */
export type TerraceLevel = number

/**
 * 一层的高度，世界单位。
 *
 * 选 4 的依据是遮挡而不是美术：正交相机默认机位仰角约 34°，一道高 h 的崖会遮住身后
 * `h / tan34° ≈ 1.5h`。4 单位的谷沿遮约 3 格（可接受，能放近处），8 单位的台崖遮约
 * 6 格——所以台崖只能放地图远端。改这个常量等于改地图的可玩范围，别当美术数值调。
 */
export const TERRACE_STEP_HEIGHT = 4

/**
 * 允许建造的层。
 *
 * **这就是 v1 的开关点。** 放开台顶要同时改三处：这个数组、`BuildPreviewController`
 * 与 `RoadDrawController` 里那两条 `THREE.Plane(0,1,0,-groundSurfaceY)` 单平面射线。
 * 在此之前，非 0 层的格子一律由主题划成 `background`，放置链路因此一行都不用动。
 */
export const BUILDABLE_TERRACE_LEVELS: readonly TerraceLevel[] = [0]

/**
 * 区域形状，**坐标一律是格坐标**，判定点取格心（即直接用格索引 `x`/`y` 代入）。
 *
 * 与新西兰 `HillField` 的约定一致：那边的 `cx/cy/rx/ry` 也是格数。混用世界坐标是
 * 海岸线与可建格漂移的经典成因，这里不给第二种单位。
 */
export interface TerraceEllipseShape {
  kind: 'ellipse'
  cx: number
  cy: number
  rx: number
  ry: number
  /** 绕格心旋转，弧度。孤峰群不正对镜头时才需要。 */
  rotation?: number
}

/** 闭区间矩形：`minX`/`maxX` 两端都算在内。 */
export interface TerraceRectShape {
  kind: 'rect'
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/** 多边形，格坐标顶点，自动闭合；奇偶规则判定。 */
export interface TerracePolygonShape {
  kind: 'polygon'
  points: readonly (readonly [x: number, y: number])[]
}

export type TerraceShape = TerraceEllipseShape | TerraceRectShape | TerracePolygonShape

export interface TerraceRegion {
  /** 编辑器里的稳定标识，也是导出字面量里的可读锚点。 */
  id: string
  /**
   * 给人看的名字。编辑器的区域列表用它——只显示「+3 层椭圆 3.5×2.5 @ (20, 8)」的话，
   * 八个区域里根本认不出哪个是哪座孤峰。缺省回落到 `id`。
   */
  name?: string
  /**
   * 分组。**同组的区域一起移动。**
   *
   * 一座孤峰在数据上是两个区域（裙摆 + 峰体），它们的相对位置就是那个「裙摆托着
   * 平顶」的剪影。分开拖不但费事，还会在两次拖动之间把剪影拆散——实测这正是
   * 「这三座柱子不能移动」那个观感的来源：能拖，但拖了就散。
   *
   * 只影响编辑器的交互，不参与层号解析。
   */
  group?: string
  level: TerraceLevel
  shape: TerraceShape
}

/** 合并后的一块台面，闭区间格矩形。 */
export interface TerracePlateau {
  level: TerraceLevel
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/**
 * 一段崖面。
 *
 * `axis` 是崖面**延伸**的方向，法线在另一根轴上：`axis: 'z'` 的崖沿 z 延伸、法线朝
 * ±x。`line` 是它所在的格边界线号——`axis: 'z'` 时世界 x = `originWorldX + line * cellSize`，
 * `axis: 'x'` 时世界 z = `originWorldZ + line * cellSize`。法线永远从高处指向低处。
 */
export interface TerraceCliff {
  axis: 'x' | 'z'
  /** 法线朝向：`1` 指向坐标增大的方向。 */
  facing: 1 | -1
  line: number
  /** 沿 `axis` 方向的起始格索引（含）与格数。 */
  start: number
  length: number
  topLevel: TerraceLevel
  bottomLevel: TerraceLevel
}

/**
 * 某一格是否落在这个形状里。判定点取格心（直接用格索引代入）。
 *
 * 公开出来是给编辑器做命中测试用的：那里要"点到的是哪个区域"，逐个区域建一整张
 * `TerraceField` 去问是 O(区域数 × 格数)，点一下就是几十万次判定。
 */
export function shapeContainsCell(shape: TerraceShape, x: number, y: number): boolean {
  switch (shape.kind) {
    case 'rect':
      return x >= shape.minX && x <= shape.maxX && y >= shape.minY && y <= shape.maxY
    case 'ellipse': {
      let dx = x - shape.cx
      let dy = y - shape.cy
      if (shape.rotation) {
        const cos = Math.cos(-shape.rotation)
        const sin = Math.sin(-shape.rotation)
        ;[dx, dy] = [dx * cos - dy * sin, dx * sin + dy * cos]
      }
      return (dx / shape.rx) ** 2 + (dy / shape.ry) ** 2 <= 1
    }
    case 'polygon': {
      // 奇偶规则。顶点恰好落在射线上是退化情形，用 `(yi > y) !== (yj > y)` 的半开
      // 区间约定避开——同一顶点不会被上下两条边各数一次。
      let inside = false
      const points = shape.points
      for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
        const [xi, yi] = points[i]!
        const [xj, yj] = points[j]!
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
      }
      return inside
    }
  }
}

function assertShape(region: TerraceRegion): void {
  const { shape } = region
  if (shape.kind === 'rect') {
    if (shape.minX > shape.maxX || shape.minY > shape.maxY) {
      throw new RangeError(`台地区域 ${region.id} 的矩形范围颠倒了`)
    }
  } else if (shape.kind === 'ellipse') {
    if (!(shape.rx > 0) || !(shape.ry > 0)) {
      throw new RangeError(`台地区域 ${region.id} 的椭圆半径必须大于 0`)
    }
  } else if (shape.points.length < 3) {
    throw new RangeError(`台地区域 ${region.id} 的多边形至少要 3 个顶点`)
  }
}

export interface TerraceFieldOptions {
  /** 没被任何区域覆盖的格子的层号，缺省 0（= 主建设面 = `groundSurfaceY`）。 */
  baseLevel?: TerraceLevel
  /**
   * 小于这个格数的**孤岛**会被并进它周围最主要的层。缺省 0 = 不清理。
   *
   * 为什么需要：椭圆按格心光栅化，两端必然收成 1~2 格宽的尖。一格的尖在几何上就是
   * 一根 1 格见方、整整一层高的石柱——红岩实测在平原正中留下过一根 4 单位高的孤柱。
   * 这是**所有用椭圆画地形的主题都会碰到的残渣**，所以清理放在这里，而不是让每个
   * 主题去手工挪椭圆参数躲开它。
   */
  minIslandCells?: number
}

/**
 * 逐格层号 + 由它派生的台面与崖面。
 *
 * 层号在构造时算一次存进定长数组：地形覆盖生成、几何生成、编辑器预览都要整图遍历，
 * 每次现算区域命中就是 O(格数 × 区域数) 重复三遍。
 */
export class TerraceField {
  readonly width: number
  readonly height: number
  private readonly cells: Int8Array

  constructor(
    width: number,
    height: number,
    regions: readonly TerraceRegion[],
    options: TerraceFieldOptions = {},
  ) {
    const baseLevel = options.baseLevel ?? 0
    if (!Number.isInteger(width) || width <= 0) throw new RangeError('width 必须是正整数')
    if (!Number.isInteger(height) || height <= 0) throw new RangeError('height 必须是正整数')
    if (!Number.isInteger(baseLevel)) throw new RangeError('baseLevel 必须是整数')

    const seen = new Set<string>()
    for (const region of regions) {
      if (seen.has(region.id)) throw new Error(`台地区域 id 重复: ${region.id}`)
      seen.add(region.id)
      if (!Number.isInteger(region.level)) {
        throw new RangeError(`台地区域 ${region.id} 的 level 必须是整数`)
      }
      assertShape(region)
    }

    this.width = width
    this.height = height
    this.cells = new Int8Array(width * height).fill(baseLevel)
    // 后写的赢：编辑器里"图层顺序 = 绘制顺序"是画图的人唯一不用学的规则。换成
    // "层号绝对值最大的赢"之类，编辑器里就会出现拖了没反应的区域。
    for (const region of regions) {
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          if (shapeContainsCell(region.shape, x, y)) this.cells[y * width + x] = region.level
        }
      }
    }
    if (options.minIslandCells && options.minIslandCells > 1) {
      this.mergeSmallIslands(options.minIslandCells)
    }
  }

  /**
   * 把小于 `minCells` 的四连通同层块并进周围最多见的那一层。
   *
   * 只做一轮：清掉一个孤岛可能让相邻的另一个孤岛变大到不再需要清理，反复迭代会
   * 把地形越啃越平。一轮足以消掉光栅化的尖端，而尖端正是唯一要处理的东西。
   */
  private mergeSmallIslands(minCells: number): void {
    const visited = new Uint8Array(this.width * this.height)
    const rewrites: Array<{ cells: number[]; level: TerraceLevel }> = []
    for (let start = 0; start < this.cells.length; start += 1) {
      if (visited[start]) continue
      const level = this.cells[start]!
      const component: number[] = []
      const border = new Map<TerraceLevel, number>()
      const queue = [start]
      visited[start] = 1
      while (queue.length > 0) {
        const index = queue.pop()!
        component.push(index)
        const x = index % this.width
        const y = (index - x) / this.width
        for (const [nx, ny] of [
          [x + 1, y],
          [x - 1, y],
          [x, y + 1],
          [x, y - 1],
        ] as const) {
          if (nx < 0 || ny < 0 || nx >= this.width || ny >= this.height) continue
          const neighbor = ny * this.width + nx
          const neighborLevel = this.cells[neighbor]!
          if (neighborLevel !== level) {
            border.set(neighborLevel, (border.get(neighborLevel) ?? 0) + 1)
            continue
          }
          if (visited[neighbor]) continue
          visited[neighbor] = 1
          queue.push(neighbor)
        }
      }
      if (component.length >= minCells || border.size === 0) continue
      let best: TerraceLevel = level
      let bestCount = -1
      for (const [candidate, count] of border) {
        if (count > bestCount) {
          best = candidate
          bestCount = count
        }
      }
      rewrites.push({ cells: component, level: best })
    }
    // 统一改写：边界统计必须全部基于同一份原始层号，边算边改会让后面的块看到
    // 已经被抹掉的邻居。
    for (const { cells, level } of rewrites) for (const index of cells) this.cells[index] = level
  }

  levelAt(x: number, y: number): TerraceLevel {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) {
      throw new RangeError(`格坐标越界: (${x}, ${y})`)
    }
    return this.cells[y * this.width + x]!
  }

  /** 该格台面相对 0 层（`groundSurfaceY`）的高度差，世界单位。 */
  elevationAt(x: number, y: number): number {
    return this.levelAt(x, y) * TERRACE_STEP_HEIGHT
  }

  isBuildableLevel(x: number, y: number): boolean {
    return BUILDABLE_TERRACE_LEVELS.includes(this.levelAt(x, y))
  }

  /** 图上实际出现过的层号，从低到高。 */
  levels(): TerraceLevel[] {
    return [...new Set(this.cells)].sort((a, b) => a - b)
  }

  /**
   * 把每一层的格子合并成尽量少的矩形。
   *
   * 一格一个 quad 在 72×300 的图上是上万个实例——一次 draw call 但上兆的矩阵缓冲，
   * 而台地的形状本来就是大块的。贪心：先向右吃满一行，再整行整行向下吃。
   */
  plateaus(): TerracePlateau[] {
    const visited = new Uint8Array(this.width * this.height)
    const result: TerracePlateau[] = []
    for (let y = 0; y < this.height; y += 1) {
      for (let x = 0; x < this.width; x += 1) {
        const index = y * this.width + x
        if (visited[index]) continue
        const level = this.cells[index]!

        let maxX = x
        while (
          maxX + 1 < this.width &&
          !visited[y * this.width + maxX + 1] &&
          this.cells[y * this.width + maxX + 1] === level
        ) {
          maxX += 1
        }

        let maxY = y
        for (let next = y + 1; next < this.height; next += 1) {
          let full = true
          for (let column = x; column <= maxX && full; column += 1) {
            const candidate = next * this.width + column
            if (visited[candidate] || this.cells[candidate] !== level) full = false
          }
          if (!full) break
          maxY = next
        }

        for (let row = y; row <= maxY; row += 1) {
          for (let column = x; column <= maxX; column += 1) visited[row * this.width + column] = 1
        }
        result.push({ level, minX: x, minY: y, maxX, maxY })
      }
    }
    return result
  }

  /**
   * 所有层号不同的格边，合并成长条。
   *
   * 只走每个格的 +x 与 +y 两条边，图内每条边因此正好被访问一次；地图外沿不生成崖面
   * （那里由主题自己的天际线/外海收边，生成一圈悬空的墙反而穿帮）。
   */
  cliffs(): TerraceCliff[] {
    const unmerged: TerraceCliff[] = []
    for (let y = 0; y < this.height; y += 1) {
      for (let x = 0; x < this.width; x += 1) {
        const level = this.cells[y * this.width + x]!
        if (x + 1 < this.width) {
          const east = this.cells[y * this.width + x + 1]!
          if (east !== level) {
            unmerged.push({
              axis: 'z',
              facing: level > east ? 1 : -1,
              line: x + 1,
              start: y,
              length: 1,
              topLevel: Math.max(level, east),
              bottomLevel: Math.min(level, east),
            })
          }
        }
        if (y + 1 < this.height) {
          const south = this.cells[(y + 1) * this.width + x]!
          if (south !== level) {
            unmerged.push({
              axis: 'x',
              facing: level > south ? 1 : -1,
              line: y + 1,
              start: x,
              length: 1,
              topLevel: Math.max(level, south),
              bottomLevel: Math.min(level, south),
            })
          }
        }
      }
    }

    // 同一条边界线上、朝向与上下层号都相同的连续单格墙合成一段。生成顺序已经保证
    // 同一 `line` 上的 `start` 递增，只需和上一段比。
    const merged: TerraceCliff[] = []
    const keyOf = (cliff: TerraceCliff) =>
      `${cliff.axis}:${cliff.facing}:${cliff.line}:${cliff.topLevel}:${cliff.bottomLevel}`
    const byKey = new Map<string, TerraceCliff>()
    for (const cliff of unmerged.sort((a, b) => a.start - b.start)) {
      const key = keyOf(cliff)
      const previous = byKey.get(key)
      if (previous && previous.start + previous.length === cliff.start) {
        previous.length += 1
        continue
      }
      const copy = { ...cliff }
      byKey.set(key, copy)
      merged.push(copy)
    }
    return merged
  }
}
