import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { ATOLL_LAGOON_THEME } from './atollLagoonTheme'
import {
  ATOLL,
  CELL_SIZE,
  classifyCell,
  islandRadiusAt,
  islandSpans,
  cellCenter,
} from './atollLagoonTerrain'

/**
 * 批次 C 的**水上物件位置契约**。
 *
 * 为什么要这一组断言：帆船、浮标、鱼群的位置是写在世界文件里的**极坐标常量**
 * （航线半径、方位角），而礁湖的内外边界来自 `atollLagoonTerrain.ts` 的形状参数。
 * 两边各自演进，很容易出现"推了一下岛形，船就开上沙滩了"或"栈道尽头伸到外海里"。
 *
 * 后者**已经真的发生过**：观景木栈道原本 9 段 × 4 世界单位，从岸边一路伸到距岛心
 * 47.5 格，而礁湖外缘是 46 格——尽头平台落在礁盘之外的深海上。这组断言就是为了让
 * 这类错误在改参数的当下变红，而不是等某次截图时被肉眼发现。
 */

/** 世界坐标 → 距岛心的格数。岛心对齐世界原点（`ORIGIN + 50 × 2 = 0`）。 */
function distanceInCells(x: number, z: number): number {
  return Math.hypot(x, z) / CELL_SIZE
}

/** 该方位的岸线半径（格）。 */
function coastAt(x: number, z: number): number {
  return islandRadiusAt(Math.atan2(z, x))
}

function collectInstanced(root: THREE.Object3D, sceneElementId: string): THREE.InstancedMesh[] {
  const found: THREE.InstancedMesh[] = []
  root.traverse((object) => {
    if (object.userData.sceneElementId !== sceneElementId) return
    object.traverse((child) => {
      if (child instanceof THREE.InstancedMesh) found.push(child)
    })
  })
  return found
}

function findGroup(root: THREE.Object3D, sceneElementId: string): THREE.Object3D {
  let match: THREE.Object3D | undefined
  root.traverse((object) => {
    if (object.userData.sceneElementId === sceneElementId && !match) match = object
  })
  expect(match, `场景里找不到 ${sceneElementId}`).toBeDefined()
  return match!
}

describe('createAtollLagoonWorld 的水上物件', () => {
  const world = ATOLL_LAGOON_THEME.createWorld(ATOLL_LAGOON_THEME.world)
  // 跑一帧，把实例矩阵/位置从初始值推到真实运行状态
  world.update(12.5)
  world.root.updateMatrixWorld(true)

  it('帆船全程在礁湖环里，不会开上岸也不会开进外海', () => {
    const boats = findGroup(world.root, 'atoll-sailboats').children
    expect(boats.length).toBeGreaterThanOrEqual(2)
    // 航线是圆，所以只要半径落在环里，整圈都落在环里——但岸线是带扰动的，
    // 要逐时刻检查最坏方位
    for (const boat of boats) {
      for (const elapsed of [0, 25, 60, 140, 300]) {
        world.update(elapsed)
        world.root.updateMatrixWorld(true)
        const at = boat.getWorldPosition(new THREE.Vector3())
        const cells = distanceInCells(at.x, at.z)
        expect(cells, '帆船开进了外海').toBeLessThan(ATOLL.lagoonRadius)
        // 留 2 格余量：船有宽度，贴着岸线读成搁浅
        expect(cells, '帆船开上了岸').toBeGreaterThan(coastAt(at.x, at.z) + 2)
      }
    }
  })

  it('浮标锚在礁湖环里', () => {
    const buoys = findGroup(world.root, 'atoll-buoys').children
    expect(buoys.length).toBeGreaterThan(0)
    for (const buoy of buoys) {
      const at = buoy.getWorldPosition(new THREE.Vector3())
      const cells = distanceInCells(at.x, at.z)
      expect(cells).toBeLessThan(ATOLL.lagoonRadius)
      expect(cells).toBeGreaterThan(coastAt(at.x, at.z) + 1)
    }
  })

  it('鱼群整群都在水格上，位于真实透明海面与海床之间', () => {
    const meshes = collectInstanced(world.root, 'atoll-reef-fish')
    expect(meshes.length).toBeGreaterThan(0)
    const { waterLevel } = ATOLL_LAGOON_THEME.world.environment
    const matrix = new THREE.Matrix4()
    const at = new THREE.Vector3()
    const body = meshes[0]!
    // 16 → 7（2026-09-03）：数量减半、单条放大，换"看得清每一条鱼在游"。下界留 5 只，
    // 再少就不是"鱼群"了，栈道尽头会读成一片空水面。
    expect(body.count).toBeGreaterThanOrEqual(5)
    for (let i = 0; i < body.count; i += 1) {
      body.getMatrixAt(i, matrix)
      at.setFromMatrixPosition(matrix)
      const grid = {
        x: Math.round((at.x + 100) / CELL_SIZE - 0.5),
        y: Math.round((at.z + 100) / CELL_SIZE - 0.5),
      }
      expect(classifyCell(grid.x, grid.y), `第 ${i} 条鱼游到了 ${grid.x},${grid.y}`).toBe('water')
      // 贴着水面：沉下去会被不透明的礁湖面剔掉，浮太高就成了水面上的玩具
      expect(at.y).toBeGreaterThan(waterLevel - 4)
      expect(at.y).toBeLessThan(waterLevel - 0.5)
    }
  })

  it('鱼群在观景木栈道尽头的平静湾里，而栈道尽头本身在礁湖内', () => {
    const boardwalk = findGroup(world.root, 'atoll-snorkel-boardwalk')
    // 栈道最远的一块板子——它必须在礁湖里。9 段版本曾经伸到 47.5 格（礁湖外缘 46）
    let farthest = 0
    let farthestAt = new THREE.Vector3()
    boardwalk.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return
      const at = child.getWorldPosition(new THREE.Vector3())
      const cells = distanceInCells(at.x, at.z)
      if (cells > farthest) {
        farthest = cells
        farthestAt = at
      }
    })
    expect(farthest, '栈道尽头伸出了礁湖').toBeLessThan(ATOLL.lagoonRadius)

    // 鱼群中心要在栈道尽头附近——栈道是拿来看鱼的
    const meshes = collectInstanced(world.root, 'atoll-reef-fish')
    const matrix = new THREE.Matrix4()
    const centre = new THREE.Vector3()
    const body = meshes[0]!
    for (let i = 0; i < 7; i += 1) {
      body.getMatrixAt(i, matrix)
      centre.add(new THREE.Vector3().setFromMatrixPosition(matrix))
    }
    centre.divideScalar(7)
    expect(
      centre.distanceTo(farthestAt),
      '鱼群离栈道尽头太远，栈道成了通往空水面的路',
    ).toBeLessThan(26)
  })

  it('以破碎外礁块表达礁台，且礁块在现有帆船航线之外', () => {
    const coral = findGroup(world.root, 'atoll-coral-reefs')
    let ridge: THREE.Mesh | undefined
    coral.traverse((object) => {
      if (object.name === 'Broken outer reef outcrops' && object instanceof THREE.Mesh)
        ridge = object
    })
    expect(ridge, '没有找到分段外礁块').toBeDefined()
    // 低矮实体只放在最外缘：最外船路是 41 格，留两格以上的视觉航道余量。
    let nearestCells = Infinity
    const matrix = new THREE.Matrix4()
    const position = new THREE.Vector3()
    const outcrops = ridge as THREE.InstancedMesh
    for (let i = 0; i < outcrops.count; i += 1) {
      outcrops.getMatrixAt(i, matrix)
      position.setFromMatrixPosition(matrix)
      nearestCells = Math.min(nearestCells, distanceInCells(position.x, position.z))
    }
    expect(nearestCells).toBeGreaterThan(43)
    // 所有破碎礁块合进一个实例批次，不能为了礁脊退回逐块提交。
    expect(ridge).toBeInstanceOf(THREE.InstancedMesh)
    expect((ridge as THREE.InstancedMesh).count).toBeGreaterThan(3)
  })

  /**
   * 可建造地面的可见顶面必须**正好等于** `groundSurfaceY`。
   *
   * 这不是美术偏好，是渲染器们的共同契约：设施 `group.position.y = groundSurfaceY`、
   * 路面 `groundSurfaceY + 0.08`、建造网格 `groundSurfaceY + 0.035`、游客与动物群
   * 都锚在它上面；埃及的 `parkGround` 也是一块 0.8 厚、圆心在 `groundSurfaceY - 0.4`
   * 的盒子，顶面同样落在 `groundSurfaceY`。
   *
   * 批次 A 把岛草板画在 `groundSurfaceY + 0.08`，一次犯了三样：旋转木马的广场圆盘顶面
   * 与草面**完全共面**（底盘闪烁）、路面与草面共面（路面闪烁）、建造网格线埋在草下
   * （「显示建造网格」在岛上看不见）。2026-09-03 才暴露——在那之前这张图上建不了东西。
   */
  it('岛草顶面正好等于 groundSurfaceY（设施/道路/网格的共同锚点）', () => {
    const { groundSurfaceY } = ATOLL_LAGOON_THEME.world.environment
    let grassTop = -Infinity
    const matrix = new THREE.Matrix4()
    const position = new THREE.Vector3()
    const quaternion = new THREE.Quaternion()
    const scale = new THREE.Vector3()
    world.root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const material = object.material as THREE.MeshStandardMaterial
      if (!(material instanceof THREE.MeshStandardMaterial) || material.color.getHex() !== 0x7fc98a)
        return
      // 岛草板是 `createPlate()` 铺的 `InstancedMesh`（一行一个实例），顶面高度得从
      // 实例矩阵里解，不能只看节点自身的 position/scale——那两个值在实例化之后恒为
      // 原点与 1，早期版本把 `InstancedMesh` 直接 return 掉，等于把这条契约的守卫
      // 关掉了。
      const instances =
        object instanceof THREE.InstancedMesh
          ? Array.from({ length: object.count }, (_, index) => {
              object.getMatrixAt(index, matrix)
              return matrix.clone().premultiply(object.matrixWorld)
            })
          : [object.matrixWorld.clone()]
      for (const instance of instances) {
        instance.decompose(position, quaternion, scale)
        // 只看主岛：三座外岛的草帽用的是同一份材质，但高度按各自的礁盘算
        if (Math.hypot(position.x, position.z) > 12) continue
        grassTop = Math.max(grassTop, position.y + scale.y / 2)
      }
    })
    expect(grassTop, '没找到岛草板——颜色常量改了就同步改这里').toBeGreaterThan(-Infinity)
    expect(grassTop).toBeCloseTo(groundSurfaceY, 5)
  })

  it('反复 update 不抛错，且物件真的在动', () => {
    const boat = findGroup(world.root, 'atoll-sailboats').children[0]!
    world.update(0)
    world.root.updateMatrixWorld(true)
    const before = boat.getWorldPosition(new THREE.Vector3())
    world.update(40)
    world.root.updateMatrixWorld(true)
    const after = boat.getWorldPosition(new THREE.Vector3())
    expect(before.distanceTo(after)).toBeGreaterThan(1)
  })

  it('柔化岸缘仍覆盖原有边界格的四角，并维持建设顶面高度', () => {
    let grass: THREE.InstancedMesh | undefined
    world.root.traverse((object) => {
      if (!(object instanceof THREE.InstancedMesh)) return
      const material = object.material as THREE.MeshStandardMaterial
      if (
        material instanceof THREE.MeshStandardMaterial &&
        material.color.getHex() === 0x7fc98a &&
        object.geometry.getAttribute('position').count > 300
      )
        grass = object
    })
    expect(grass).toBeDefined()
    const ray = new THREE.Raycaster()
    for (const span of islandSpans()) {
      for (const x of [span.minX, span.maxX]) {
        const center = cellCenter(x, span.y)
        for (const dx of [-CELL_SIZE / 2, CELL_SIZE / 2]) {
          for (const dz of [-CELL_SIZE / 2, CELL_SIZE / 2]) {
            ray.set(
              new THREE.Vector3(center.x + dx, 10, center.z + dz),
              new THREE.Vector3(0, -1, 0),
            )
            const hits = ray.intersectObject(grass!, false)
            expect(hits.length, `岸缘漏出建设格 ${x},${span.y}`).toBeGreaterThan(0)
            expect(hits[0]!.point.y).toBeCloseTo(
              ATOLL_LAGOON_THEME.world.environment.groundSurfaceY,
              5,
            )
          }
        }
      }
    }
  })
})
