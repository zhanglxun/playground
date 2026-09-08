import { describe, expect, it } from 'vitest'

import {
  BUILDABLE_TERRACE_LEVELS,
  TERRACE_STEP_HEIGHT,
  TerraceField,
  type TerraceRegion,
} from './terraceTerrain'

/** 8×8，中间 4×4 抬到 +2 层。 */
function mesaField(): TerraceField {
  const regions: TerraceRegion[] = [
    { id: 'mesa', level: 2, shape: { kind: 'rect', minX: 2, minY: 2, maxX: 5, maxY: 5 } },
  ]
  return new TerraceField(8, 8, regions)
}

describe('TerraceField 层号解析', () => {
  it('没被任何区域覆盖的格子取 baseLevel', () => {
    const field = new TerraceField(4, 4, [])
    expect(field.levelAt(0, 0)).toBe(0)
    expect(new TerraceField(4, 4, [], { baseLevel: -1 }).levelAt(3, 3)).toBe(-1)
  })

  it('矩形按闭区间算，两端都算在内', () => {
    const field = mesaField()
    expect(field.levelAt(1, 3)).toBe(0)
    expect(field.levelAt(2, 3)).toBe(2)
    expect(field.levelAt(5, 3)).toBe(2)
    expect(field.levelAt(6, 3)).toBe(0)
  })

  it('后写的区域覆盖先写的——这条规则是编辑器图层顺序的依据', () => {
    const field = new TerraceField(4, 4, [
      { id: '低', level: -1, shape: { kind: 'rect', minX: 0, minY: 0, maxX: 3, maxY: 3 } },
      { id: '高', level: 2, shape: { kind: 'rect', minX: 1, minY: 1, maxX: 2, maxY: 2 } },
    ])
    expect(field.levelAt(0, 0)).toBe(-1)
    expect(field.levelAt(1, 1)).toBe(2)
  })

  it('椭圆按格心判定，长短轴各自生效', () => {
    const field = new TerraceField(11, 11, [
      { id: '丘', level: 1, shape: { kind: 'ellipse', cx: 5, cy: 5, rx: 4, ry: 2 } },
    ])
    expect(field.levelAt(1, 5)).toBe(1) // 长轴端点
    expect(field.levelAt(0, 5)).toBe(0)
    expect(field.levelAt(5, 3)).toBe(1) // 短轴端点
    expect(field.levelAt(5, 2)).toBe(0)
  })

  it('多边形用奇偶规则，凹形也能表达', () => {
    // 一个 L 形：左下缺一块
    const field = new TerraceField(6, 6, [
      {
        id: 'L',
        level: 1,
        shape: {
          kind: 'polygon',
          points: [
            [1, 1],
            [4, 1],
            [4, 4],
            [3, 4],
            [3, 2],
            [1, 2],
          ],
        },
      },
    ])
    expect(field.levelAt(2, 1)).toBe(1)
    expect(field.levelAt(3, 3)).toBe(1)
    expect(field.levelAt(2, 3)).toBe(0) // L 的凹口
  })

  it('elevationAt 是层号乘层高', () => {
    const field = mesaField()
    expect(field.elevationAt(0, 0)).toBe(0)
    expect(field.elevationAt(3, 3)).toBe(2 * TERRACE_STEP_HEIGHT)
  })

  it('v1 只有 0 层可建——台顶看得见上不去', () => {
    expect(BUILDABLE_TERRACE_LEVELS).toEqual([0])
    const field = mesaField()
    expect(field.isBuildableLevel(0, 0)).toBe(true)
    expect(field.isBuildableLevel(3, 3)).toBe(false)
  })

  it('越界访问抛错而不是返回默认层', () => {
    const field = mesaField()
    expect(() => field.levelAt(8, 0)).toThrow(RangeError)
    expect(() => field.levelAt(-1, 0)).toThrow(RangeError)
  })
})

describe('孤岛清理', () => {
  it('缺省不清理——不配就什么都不动', () => {
    const field = new TerraceField(5, 5, [
      { id: '柱', level: 3, shape: { kind: 'rect', minX: 2, minY: 2, maxX: 2, maxY: 2 } },
    ])
    expect(field.levelAt(2, 2)).toBe(3)
  })

  it('一格的孤岛并进周围的层——椭圆尖端会留下这种 1 格高柱', () => {
    const field = new TerraceField(
      5,
      5,
      [{ id: '柱', level: 3, shape: { kind: 'rect', minX: 2, minY: 2, maxX: 2, maxY: 2 } }],
      { minIslandCells: 3 },
    )
    expect(field.levelAt(2, 2)).toBe(0)
    expect(field.cliffs()).toEqual([])
  })

  it('够大的块不动——清理只针对残渣，不该啃掉真的地貌', () => {
    const field = new TerraceField(
      8,
      8,
      [{ id: '台', level: 3, shape: { kind: 'rect', minX: 2, minY: 2, maxX: 4, maxY: 4 } }],
      { minIslandCells: 3 },
    )
    expect(field.levelAt(3, 3)).toBe(3)
  })

  it('并进的是边界上最多见的那一层，不是随便一个邻居', () => {
    // 1 格的 +3 孤岛，三面挨着 +1、一面挨着 0 → 应该并成 +1
    const field = new TerraceField(
      5,
      5,
      [
        { id: '裙', level: 1, shape: { kind: 'rect', minX: 1, minY: 1, maxX: 3, maxY: 2 } },
        { id: '柱', level: 3, shape: { kind: 'rect', minX: 2, minY: 2, maxX: 2, maxY: 2 } },
      ],
      { minIslandCells: 3 },
    )
    expect(field.levelAt(2, 2)).toBe(1)
  })

  it('边界统计基于同一份原始层号，不会被先改写的邻居带偏', () => {
    // 两个各 1 格的孤岛贴在一起：若边算边改，后一个会把前一个刚写进去的值当邻居
    const field = new TerraceField(
      6,
      3,
      [
        { id: 'a', level: 2, shape: { kind: 'rect', minX: 2, minY: 1, maxX: 2, maxY: 1 } },
        { id: 'b', level: 3, shape: { kind: 'rect', minX: 3, minY: 1, maxX: 3, maxY: 1 } },
      ],
      { minIslandCells: 2 },
    )
    expect(field.levelAt(2, 1)).toBe(0)
    expect(field.levelAt(3, 1)).toBe(0)
  })
})

describe('TerraceField 输入校验', () => {
  it('区域 id 重复要拒绝——编辑器靠 id 定位，重了就改错对象', () => {
    expect(
      () =>
        new TerraceField(4, 4, [
          { id: '同', level: 1, shape: { kind: 'rect', minX: 0, minY: 0, maxX: 1, maxY: 1 } },
          { id: '同', level: 2, shape: { kind: 'rect', minX: 2, minY: 2, maxX: 3, maxY: 3 } },
        ]),
    ).toThrow(/id 重复/)
  })

  it('层号必须是整数——半层没有几何意义', () => {
    expect(
      () =>
        new TerraceField(4, 4, [
          { id: '半', level: 0.5, shape: { kind: 'rect', minX: 0, minY: 0, maxX: 1, maxY: 1 } },
        ]),
    ).toThrow(/整数/)
  })

  it('颠倒的矩形和零半径椭圆要拒绝，而不是静默画出空区域', () => {
    expect(
      () =>
        new TerraceField(4, 4, [
          { id: '倒', level: 1, shape: { kind: 'rect', minX: 3, minY: 0, maxX: 1, maxY: 1 } },
        ]),
    ).toThrow(/颠倒/)
    expect(
      () =>
        new TerraceField(4, 4, [
          { id: '扁', level: 1, shape: { kind: 'ellipse', cx: 2, cy: 2, rx: 0, ry: 2 } },
        ]),
    ).toThrow(/半径/)
  })
})

describe('台面矩形分解', () => {
  it('分解结果恰好铺满全图，不重不漏，且每块内层号一致', () => {
    const field = mesaField()
    const covered = new Map<string, number>()
    for (const plateau of field.plateaus()) {
      for (let y = plateau.minY; y <= plateau.maxY; y += 1) {
        for (let x = plateau.minX; x <= plateau.maxX; x += 1) {
          const key = `${x}:${y}`
          expect(covered.has(key)).toBe(false) // 不重叠
          covered.set(key, plateau.level)
          expect(field.levelAt(x, y)).toBe(plateau.level) // 块内层号一致
        }
      }
    }
    expect(covered.size).toBe(8 * 8) // 不漏
  })

  it('整块平地合成一个矩形，而不是一格一块', () => {
    const flat = new TerraceField(16, 16, [])
    expect(flat.plateaus()).toEqual([{ level: 0, minX: 0, minY: 0, maxX: 15, maxY: 15 }])
  })

  it('中央台地本身合成一块', () => {
    const mesa = mesaField()
      .plateaus()
      .filter((plateau) => plateau.level === 2)
    expect(mesa).toEqual([{ level: 2, minX: 2, minY: 2, maxX: 5, maxY: 5 }])
  })
})

describe('崖面提取', () => {
  it('全平的图没有崖面', () => {
    expect(new TerraceField(8, 8, []).cliffs()).toEqual([])
  })

  it('方台四条边各合成一段整墙，法线一律由高指向低', () => {
    const cliffs = mesaField().cliffs()
    expect(cliffs).toHaveLength(4)
    for (const cliff of cliffs) {
      expect(cliff.length).toBe(4)
      expect(cliff.topLevel).toBe(2)
      expect(cliff.bottomLevel).toBe(0)
    }
    // 西墙：沿 z 延伸、位于 x=2 的边界、法线朝 -x
    expect(cliffs).toContainEqual({
      axis: 'z',
      facing: -1,
      line: 2,
      start: 2,
      length: 4,
      topLevel: 2,
      bottomLevel: 0,
    })
    // 东墙：位于 x=6 的边界、法线朝 +x
    expect(cliffs).toContainEqual({
      axis: 'z',
      facing: 1,
      line: 6,
      start: 2,
      length: 4,
      topLevel: 2,
      bottomLevel: 0,
    })
  })

  it('地图外沿不生成崖面——那里由主题自己的天际线收边', () => {
    // 整张图都在 +1 层：若把外沿也算作落差，会围出一圈悬空的墙
    const raised = new TerraceField(6, 6, [
      { id: '全图', level: 1, shape: { kind: 'rect', minX: 0, minY: 0, maxX: 5, maxY: 5 } },
    ])
    expect(raised.cliffs()).toEqual([])
  })

  it('同一条边界上被打断的落差不会被误并成一整段', () => {
    const field = new TerraceField(6, 6, [
      { id: '上', level: 1, shape: { kind: 'rect', minX: 2, minY: 0, maxX: 3, maxY: 0 } },
      { id: '下', level: 1, shape: { kind: 'rect', minX: 2, minY: 4, maxX: 3, maxY: 5 } },
    ])
    const west = field.cliffs().filter((cliff) => cliff.axis === 'z' && cliff.line === 2)
    expect(west.map((cliff) => ({ start: cliff.start, length: cliff.length }))).toEqual([
      { start: 0, length: 1 },
      { start: 4, length: 2 },
    ])
  })

  it('多级落差各自成段，台顶到谷底不会被压成一段', () => {
    const field = new TerraceField(9, 3, [
      { id: '谷', level: -1, shape: { kind: 'rect', minX: 0, minY: 0, maxX: 2, maxY: 2 } },
      { id: '台', level: 2, shape: { kind: 'rect', minX: 6, minY: 0, maxX: 8, maxY: 2 } },
    ])
    const pairs = field
      .cliffs()
      .map((cliff) => `${cliff.topLevel}->${cliff.bottomLevel}`)
      .sort()
    expect(pairs).toEqual(['0->-1', '2->0'])
  })
})
