import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { TERRACE_STEP_HEIGHT, TerraceField, type TerraceRegion } from './terraceTerrain'
import { createTerracedTerrain } from './terraceTerrainGeometry'

const GROUND_SURFACE_Y = 0.6
const CELL_SIZE = 2

function terrain(
  regions: TerraceRegion[],
  overrides: Partial<Parameters<typeof createTerracedTerrain>[0]> = {},
) {
  return createTerracedTerrain({
    field: new TerraceField(8, 8, regions),
    cellSize: CELL_SIZE,
    originWorldX: -8,
    originWorldZ: -8,
    groundSurfaceY: GROUND_SURFACE_Y,
    surfaceMaterialFor: () => new THREE.MeshStandardMaterial(),
    cliffMaterial: new THREE.MeshStandardMaterial(),
    ...overrides,
  })
}

const MESA: TerraceRegion[] = [
  { id: 'mesa', level: 2, shape: { kind: 'rect', minX: 2, minY: 2, maxX: 5, maxY: 5 } },
]

/** 逐三角形算出真实几何法线，用来验绕序——不看 normal 属性，那是我们自己填的。 */
function faceNormals(mesh: THREE.Mesh): THREE.Vector3[] {
  const position = mesh.geometry.getAttribute('position')
  const normals: THREE.Vector3[] = []
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i)
    b.fromBufferAttribute(position, i + 1)
    c.fromBufferAttribute(position, i + 2)
    normals.push(b.clone().sub(a).cross(c.clone().sub(a)).normalize())
  }
  return normals
}

function meshNamed(group: THREE.Group, name: string): THREE.Mesh {
  const found = group.children.find((child) => child.name === name)
  expect(found, `没找到「${name}」`).toBeDefined()
  return found as THREE.Mesh
}

describe('台地几何 · groundSurfaceY 契约', () => {
  it('0 层台面的顶面正好落在 groundSurfaceY 上——差一点就底盘闪烁、建造网格被埋', () => {
    const surface = meshNamed(terrain(MESA), '台面 0 层')
    const box = new THREE.Box3().setFromObject(surface)
    // 顶点存在 Float32BufferAttribute 里，所以比的是契约值的 float32 表示，而不是
    // 一个容差——`Math.fround` 让"精确相等"这条断言在浮点缓冲上仍然成立。
    expect(box.min.y).toBe(Math.fround(GROUND_SURFACE_Y))
    expect(box.max.y).toBe(Math.fround(GROUND_SURFACE_Y))
  })

  it('非 0 层按层号整倍偏移，不是任意美术高度', () => {
    const group = terrain([
      ...MESA,
      { id: '谷', level: -1, shape: { kind: 'rect', minX: 0, minY: 0, maxX: 0, maxY: 7 } },
    ])
    expect(new THREE.Box3().setFromObject(meshNamed(group, '台面 2 层')).max.y).toBe(
      Math.fround(GROUND_SURFACE_Y + 2 * TERRACE_STEP_HEIGHT),
    )
    expect(new THREE.Box3().setFromObject(meshNamed(group, '台面 -1 层')).max.y).toBe(
      Math.fround(GROUND_SURFACE_Y - TERRACE_STEP_HEIGHT),
    )
  })

  it('台面按层合并成一个网格，整片地形只有几个 draw call', () => {
    // 8×8 两层 → 台面 2 个 + 崖面 1 个
    expect(terrain(MESA).children).toHaveLength(3)
  })
})

describe('台地几何 · 绕序', () => {
  it('台面法线一律朝上', () => {
    for (const normal of faceNormals(meshNamed(terrain(MESA), '台面 0 层'))) {
      expect(normal.y).toBeCloseTo(1, 6)
    }
  })

  it('崖面法线由高指向低，两根轴都要对——共用一个判断会让一半的墙被背面剔除', () => {
    const cliffs = meshNamed(terrain(MESA), '崖面')
    const position = cliffs.geometry.getAttribute('position')
    const normals = faceNormals(cliffs)
    const centroid = new THREE.Vector3()
    const vertex = new THREE.Vector3()

    // 台地占 x=2..5、y=2..5，世界范围 x/z ∈ [-4, 4)；中心在原点。每一面墙的法线
    // 都必须背离台地中心，否则玩家从那一侧看过去是空的。
    for (const [triangle, normal] of normals.entries()) {
      centroid.set(0, 0, 0)
      for (let corner = 0; corner < 3; corner += 1) {
        centroid.add(vertex.fromBufferAttribute(position, triangle * 3 + corner))
      }
      centroid.divideScalar(3)
      const outward = new THREE.Vector3(centroid.x, 0, centroid.z).normalize()
      expect(normal.y).toBeCloseTo(0, 6) // 崖面是垂直的
      expect(normal.dot(outward)).toBeGreaterThan(0.9)
    }
  })

  it('沿 x 与沿 z 的墙都生成了——只测一根轴会漏掉手性反了的那一半', () => {
    const normals = faceNormals(meshNamed(terrain(MESA), '崖面'))
    const directions = new Set(
      normals.map((normal) => `${Math.round(normal.x)},${Math.round(normal.z)}`),
    )
    expect(directions).toEqual(new Set(['1,0', '-1,0', '0,1', '0,-1']))
  })
})

describe('台地几何 · 崖面几何范围与层理', () => {
  it('崖面从低层台面一直长到高层台面，不悬空也不穿帮', () => {
    const box = new THREE.Box3().setFromObject(meshNamed(terrain(MESA), '崖面'))
    expect(box.min.y).toBeCloseTo(GROUND_SURFACE_Y, 6)
    expect(box.max.y).toBeCloseTo(GROUND_SURFACE_Y + 2 * TERRACE_STEP_HEIGHT, 6)
  })

  it('一条色带整体同色，色号由绝对高度决定', () => {
    const group = terrain(MESA, {
      strata: { bandHeight: TERRACE_STEP_HEIGHT / 2, colors: [0xff0000, 0x00ff00] },
    })
    const cliffs = meshNamed(group, '崖面')
    const position = cliffs.geometry.getAttribute('position')
    const color = cliffs.geometry.getAttribute('color')
    expect(color).toBeDefined()

    // 每面墙 8 单位高、色带 2 单位 → 4 条带；四面墙 → 16 个 quad → 32 个三角形。
    expect(position.count).toBe(32 * 3)

    // 一个 quad 是连续 6 个顶点（2 个三角形），必须整体同色。
    const expected = [new THREE.Color(0xff0000), new THREE.Color(0x00ff00)]
    for (let quad = 0; quad < position.count; quad += 6) {
      let bottom = Infinity
      const seen = new Set<string>()
      for (let i = quad; i < quad + 6; i += 1) {
        bottom = Math.min(bottom, position.getY(i))
        seen.add(`${color.getX(i)},${color.getY(i)},${color.getZ(i)}`)
      }
      expect(seen.size).toBe(1)
      const band = Math.round((bottom - GROUND_SURFACE_Y) / (TERRACE_STEP_HEIGHT / 2))
      const want = expected[band % 2]!
      expect(color.getX(quad)).toBeCloseTo(want.r, 5)
      expect(color.getY(quad)).toBeCloseTo(want.g, 5)
      expect(color.getZ(quad)).toBeCloseTo(want.b, 5)
    }
  })

  it('高度不同的两道崖，同一绝对高度上的层理色号一致——否则岩层在拐角处对不上', () => {
    // 谷沿（0→−1，4 单位）与台崖（+2→0，8 单位）并存：若各数各的第几条带，
    // 两处的同一条水平岩层会错开，纪念碑谷那种连续层理就散了。
    const group = terrain(
      [
        ...MESA,
        { id: '谷', level: -1, shape: { kind: 'rect', minX: 0, minY: 0, maxX: 0, maxY: 7 } },
      ],
      { strata: { bandHeight: TERRACE_STEP_HEIGHT / 2, colors: [0xff0000, 0x00ff00] } },
    )
    const cliffs = meshNamed(group, '崖面')
    const position = cliffs.geometry.getAttribute('position')
    const color = cliffs.geometry.getAttribute('color')

    const byHeight = new Map<number, Set<string>>()
    for (let quad = 0; quad < position.count; quad += 6) {
      let bottom = Infinity
      for (let i = quad; i < quad + 6; i += 1) bottom = Math.min(bottom, position.getY(i))
      const key = Math.round((bottom - GROUND_SURFACE_Y) * 100) / 100
      const keys = byHeight.get(key) ?? new Set<string>()
      keys.add(`${color.getX(quad)},${color.getY(quad)},${color.getZ(quad)}`)
      byHeight.set(key, keys)
    }
    // 谷沿贡献了 groundSurfaceY 以下的条带，台崖贡献了以上的——两边都要出现
    expect([...byHeight.keys()].some((height) => height < 0)).toBe(true)
    expect([...byHeight.keys()].some((height) => height > 0)).toBe(true)
    for (const [, keys] of byHeight) expect(keys.size).toBe(1)
  })

  it('不给崖面材质就只出台面——分层地面也能单独用', () => {
    const group = terrain(MESA, { cliffMaterial: undefined })
    expect(group.children.map((child) => child.name)).toEqual(['台面 0 层', '台面 2 层'])
  })
})
