import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import {
  COAST_SEA_SHELF_END,
  coastShelfDepth,
  createCoastField,
  createCoastSea,
  type CoastFieldOptions,
} from './coastSea'

/** 合成小岛：以原点为心、半径 30 的圆岛，外加东边一块半径 2 的礁石。 */
const ISLAND_RADIUS = 30
const ROCK = { x: 70, z: 0, radius: 2 }
const isLand: CoastFieldOptions['isLand'] = (x, z) =>
  Math.hypot(x, z) <= ISLAND_RADIUS || Math.hypot(x - ROCK.x, z - ROCK.z) <= ROCK.radius

const bounds = { x0: -160, z0: -160, width: 320, height: 320 }
const groundY = 0.2
const waterY = -0.25
const dryBeachTop = groundY - 0.06 - waterY

function islandSea() {
  return createCoastSea({
    id: 'test',
    groundY,
    waterY,
    field: createCoastField({ isLand, ...bounds }),
    centre: { x: 0, z: 0 },
    waveFade: [100, 200],
    surfaceEdge: [400, 600],
    planeSize: 1200,
  })
}

function meshesByName(root: THREE.Object3D): Map<string, THREE.Mesh> {
  const meshes = new Map<string, THREE.Mesh>()
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) meshes.set(object.name, object)
  })
  return meshes
}

describe('离岸距离场', () => {
  const field = createCoastField({ isLand, ...bounds })

  it('陆地上为 0，向海一侧近似等于到岸的直线距离', () => {
    expect(field.distanceAt(0, 0)).toBe(0)
    expect(field.distanceAt(ISLAND_RADIUS - 3, 0)).toBe(0)
    // 往西（避开礁石）沿半径走。
    for (const offset of [5, 10, 20, 30]) {
      const distance = field.distanceAt(-(ISLAND_RADIUS + offset), 0)
      expect(distance, `offset=${offset}`).toBeGreaterThan(offset - 1.5)
      expect(distance, `offset=${offset}`).toBeLessThan(offset + 1.5)
    }
  })

  it('礁石也在场里：礁石旁的距离比到大岛的距离近得多', () => {
    expect(field.distanceAt(ROCK.x, ROCK.z)).toBe(0)
    expect(field.distanceAt(ROCK.x + 6, ROCK.z)).toBeLessThan(8)
  })

  it('回归：场的最外两圈不是 0（= 陆地），而是远海', () => {
    const { x0, z0, width, height } = bounds
    for (const inset of [0.6, 1.5, 2.5, 3.5]) {
      for (const along of [-120, 0, 120]) {
        expect(field.distanceAt(x0 + inset, along), `west ${inset}`).toBeGreaterThan(
          COAST_SEA_SHELF_END,
        )
        expect(field.distanceAt(x0 + width - inset - 1, along), `east ${inset}`).toBeGreaterThan(
          COAST_SEA_SHELF_END,
        )
        expect(field.distanceAt(along, z0 + inset), `north ${inset}`).toBeGreaterThan(
          COAST_SEA_SHELF_END,
        )
        expect(field.distanceAt(along, z0 + height - inset - 1), `south ${inset}`).toBeGreaterThan(
          COAST_SEA_SHELF_END,
        )
      }
    }
  })

  it('场外返回远值；采样间距放粗后距离仍以世界单位计', () => {
    expect(field.distanceAt(bounds.x0 - 50, 0)).toBeGreaterThan(1000)
    const coarse = createCoastField({ isLand, ...bounds, step: 2 })
    expect(coarse.distanceAt(0, 0)).toBe(0)
    const distance = coarse.distanceAt(-(ISLAND_RADIUS + 20), 0)
    expect(distance).toBeGreaterThan(17)
    expect(distance).toBeLessThan(23)
  })

  it('陆地判定只在第一次查询时调用，之后不再调用', () => {
    let calls = 0
    const counted = createCoastField({
      ...bounds,
      isLand: (x, z) => {
        calls += 1
        return isLand(x, z)
      },
    })
    expect(calls).toBe(0)
    counted.distanceAt(0, 0)
    expect(calls).toBe(bounds.width * bounds.height)
    counted.distanceAt(40, 40)
    expect(calls).toBe(bounds.width * bounds.height)
  })
})

describe('离岸距离驱动的海', () => {
  it('缺省水深剖面随离岸距离单调加深，干沙滩为负', () => {
    let previous = -Infinity
    for (let distance = 0; distance <= COAST_SEA_SHELF_END + 4; distance += 0.5) {
      const depth = coastShelfDepth(distance, dryBeachTop)
      expect(depth).toBeGreaterThanOrEqual(previous - 1e-9)
      previous = depth
    }
    expect(coastShelfDepth(0, dryBeachTop)).toBeLessThan(0)
    expect(coastShelfDepth(COAST_SEA_SHELF_END, dryBeachTop)).toBeGreaterThan(10)
  })

  it('海床沿半径向外变深，并在陆架尽头之外没有几何', () => {
    const sea = islandSea()
    const bed = meshesByName(sea.root).get('海床')!.geometry.getAttribute('position')
    let farthest = 0
    // 西半边（避开礁石）的顶点：离岸越远越低。
    const samples: Array<[number, number]> = []
    for (let index = 0; index < bed.count; index += 1) {
      const x = bed.getX(index)
      const z = bed.getZ(index)
      const radius = Math.hypot(x, z)
      const toRock = Math.hypot(x - ROCK.x, z - ROCK.z) - ROCK.radius
      farthest = Math.max(farthest, Math.min(radius - ISLAND_RADIUS, toRock))
      if (x < -5) samples.push([radius, bed.getY(index)])
    }
    // 陆架尽头外加一个网格的对角线余量。
    expect(farthest).toBeLessThan(COAST_SEA_SHELF_END + 6)
    const near = samples.filter(([radius]) => radius < ISLAND_RADIUS + 3)
    const far = samples.filter(([radius]) => radius > ISLAND_RADIUS + 35)
    const mean = (list: Array<[number, number]>) =>
      list.reduce((sum, [, y]) => sum + y, 0) / list.length
    expect(near.length).toBeGreaterThan(0)
    expect(far.length).toBeGreaterThan(0)
    expect(mean(far)).toBeLessThan(mean(near) - 5)
    sea.dispose()
  })

  it('浪片只贴着岸线：大岛与礁石周围有，外海没有', () => {
    const sea = islandSea()
    const meshes = meshesByName(sea.root)
    for (const name of ['岸线行进浪', '外圈破浪']) {
      const positions = meshes.get(name)!.geometry.getAttribute('position')
      expect(positions.count, name).toBeGreaterThan(0)
      let aroundRock = 0
      for (let index = 0; index < positions.count; index += 1) {
        const x = positions.getX(index)
        const z = positions.getZ(index)
        const toIsland = Math.hypot(x, z) - ISLAND_RADIUS
        const toRock = Math.hypot(x - ROCK.x, z - ROCK.z) - ROCK.radius
        // 外圈破浪最远 35，加上一个网格的对角线余量。
        expect(Math.min(toIsland, toRock), name).toBeLessThan(35 + 6)
        if (toRock < toIsland) aroundRock += 1
        expect(positions.getY(index), name).toBeGreaterThanOrEqual(waterY + 0.05)
      }
      expect(aroundRock, `${name} 绕礁石`).toBeGreaterThan(0)
    }
    sea.dispose()
  })

  it('update 推进所有着色器共用的时间，缓存键带主题 id，dispose 释放全部资源', () => {
    const sea = islandSea()
    const meshes = meshesByName(sea.root)
    const surface = meshes.get('半透明海面')!.material as THREE.Material
    expect(surface.customProgramCacheKey()).toBe('test-sea-surface-v1')
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: '#include <begin_vertex>',
      fragmentShader: '#include <normal_fragment_maps>\n#include <color_fragment>',
    }
    surface.onBeforeCompile(shader as never, null as never)
    expect((shader.uniforms.seaCentre!.value as THREE.Vector2).toArray()).toEqual([0, 0])
    expect((shader.uniforms.seaWaveFade!.value as THREE.Vector2).toArray()).toEqual([100, 200])
    sea.update(12.5)
    expect(shader.uniforms.seaTime!.value).toBe(12.5)

    let disposed = 0
    sea.root.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.addEventListener('dispose', () => (disposed += 1))
        ;(object.material as THREE.Material).addEventListener('dispose', () => (disposed += 1))
      }
    })
    sea.dispose()
    expect(disposed).toBe(meshes.size * 2)
  })
})
