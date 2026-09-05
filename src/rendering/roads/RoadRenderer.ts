import * as THREE from 'three'

import type { GridCoordinate } from '../../domain/world/MapGrid'
import { MapGrid } from '../../domain/world/MapGrid'
import type { RoadCell } from '../../domain/world/RoadNetwork'

/** 路面顶面相对 `groundSurfaceY` 的高度。铺装块中心在 +0.08、厚 0.12，于是顶面落在 +0.14。 */
const ROAD_TILE_CENTER_Y = 0.08
const ROAD_TILE_THICKNESS = 0.12

/**
 * 路缘石。
 *
 * 高度取 0.2、中心在 +0.10，顶面落在 **+0.20**——比路面顶面（+0.14）高出 0.06，是一道
 * 看得见的唇边；同时**和路面、地面、建造网格线三者都不共面**。正交相机下只要有两个面
 * 精确共面就会出现整条闪烁带（见 `docs/planning/待办任务.md` 与环礁那次的 groundSurfaceY
 * 事故），所以这三个高度是刻意错开的，改任何一个之前先确认另外两个。
 */
const CURB_CENTER_Y = 0.1
const CURB_HEIGHT = 0.2
/** 路缘石宽度占一格的比例。压在铺装块的外沿上，不越出本格——越界会侵入相邻的可建造格。 */
const CURB_WIDTH_RATIO = 0.12

/** 四邻方向。`key` 用来查邻格是不是路。 */
const NEIGHBOURS = [
  { dx: 1, dy: 0 },
  { dx: -1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: 0, dy: -1 },
] as const

function cellKey(x: number, y: number): string {
  return `${x}:${y}`
}

export class RoadRenderer {
  readonly root = new THREE.Group()
  private readonly roadGeometry: THREE.BoxGeometry
  private readonly curbGeometry: THREE.BoxGeometry
  private readonly roadMaterial = new THREE.MeshStandardMaterial({
    color: 0xe4c98e,
    roughness: 0.92,
  })
  /**
   * 路缘石比路面亮一档、更冷一点。
   *
   * 六个主题共用同一份路面色（`0xe4c98e`），所以路缘色也必须一份通吃：在悉尼/新西兰的
   * 绿草上要能和草分开，在埃及/环礁的沙地上要能和沙分开。选浅暖石而不是深色，是因为它
   * 高出路面 0.06、正面朝天，受光最足——深色路缘在俯视镜头下会被自己的暗部吃掉。
   */
  private readonly curbMaterial = new THREE.MeshStandardMaterial({
    color: 0xf3e8d2,
    roughness: 0.85,
  })
  private readonly validMaterial = new THREE.MeshStandardMaterial({
    color: 0x55dc83,
    transparent: true,
    opacity: 0.65,
  })
  private readonly invalidMaterial = new THREE.MeshStandardMaterial({
    color: 0xef5b56,
    transparent: true,
    opacity: 0.7,
  })
  private readonly preview = new THREE.Group()
  private readonly dummy = new THREE.Object3D()

  constructor(
    private readonly grid: MapGrid,
    scene: THREE.Scene,
    private readonly groundSurfaceY: number,
  ) {
    this.root.name = 'Park Roads'
    this.roadGeometry = new THREE.BoxGeometry(
      grid.cellSize * 0.92,
      ROAD_TILE_THICKNESS,
      grid.cellSize * 0.92,
    )
    // 单位长宽的路缘几何：逐实例缩放成"沿 X"或"沿 Z"两种朝向，省掉第二份几何。
    this.curbGeometry = new THREE.BoxGeometry(1, CURB_HEIGHT, 1)
    this.preview.name = 'Road Preview'
    scene.add(this.root, this.preview)
  }

  /**
   * 重建整张路网。
   *
   * **铺装与路缘各是一个 `InstancedMesh`，不再是每格一个 `Mesh`。** 埃及开局就有 93 段路、
   * 巴黎 84 段，逐格建 Mesh 等于白交九十多次提交；路缘如果也逐段建，还要再翻一倍。
   */
  sync(cells: readonly RoadCell[]): void {
    this.clearGroup(this.root)
    if (cells.length === 0) return

    const occupied = new Set(cells.map(({ coordinate }) => cellKey(coordinate.x, coordinate.y)))
    const isRoad = (x: number, y: number) => occupied.has(cellKey(x, y))

    const tiles = new THREE.InstancedMesh(this.roadGeometry, this.roadMaterial, cells.length)
    tiles.name = 'Road Paving'
    tiles.receiveShadow = true

    const curbs: THREE.Matrix4[] = []
    const { cellSize } = this.grid
    const curbWidth = cellSize * CURB_WIDTH_RATIO

    for (const [index, { coordinate }] of cells.entries()) {
      const world = this.grid.gridToWorld(coordinate)
      this.dummy.position.set(world.x, this.groundSurfaceY + ROAD_TILE_CENTER_Y, world.z)
      this.dummy.rotation.set(0, 0, 0)
      this.dummy.scale.set(1, 1, 1)
      this.dummy.updateMatrix()
      tiles.setMatrixAt(index, this.dummy.matrix)

      for (const { dx, dy } of NEIGHBOURS) {
        if (isRoad(coordinate.x + dx, coordinate.y + dy)) continue
        curbs.push(this.curbMatrix(world, coordinate, dx, dy, cellSize, curbWidth, isRoad))
      }
    }

    tiles.instanceMatrix.needsUpdate = true
    this.root.add(tiles)

    if (curbs.length > 0) {
      const curbMesh = new THREE.InstancedMesh(this.curbGeometry, this.curbMaterial, curbs.length)
      curbMesh.name = 'Road Curbs'
      curbMesh.castShadow = true
      curbMesh.receiveShadow = true
      for (const [index, matrix] of curbs.entries()) curbMesh.setMatrixAt(index, matrix)
      curbMesh.instanceMatrix.needsUpdate = true
      this.root.add(curbMesh)
    }
  }

  /**
   * 一段路缘的变换。
   *
   * **转角为什么要缩短而不是直接叠**：两段垂直路缘在角上相交时，它们的顶面高度完全相同，
   * 重叠区域就是两个精确共面的面——正交相机下这是一条闪烁带。所以沿 Z 的那一段在**本格
   * 该侧也是边界**时把端头各缩掉一个路缘宽，让两段对接而不是相交。只在真转角缩，直路
   * 上不缩，否则连续的路缘会被切成一节节的虚线。
   */
  private curbMatrix(
    world: { x: number; z: number },
    coordinate: GridCoordinate,
    dx: number,
    dy: number,
    cellSize: number,
    curbWidth: number,
    isRoad: (x: number, y: number) => boolean,
  ): THREE.Matrix4 {
    const inset = cellSize / 2 - curbWidth / 2
    if (dx !== 0) {
      // 沿 Z 走的一段（本格的东/西边界）
      const trimNegative = !isRoad(coordinate.x, coordinate.y - 1) ? curbWidth : 0
      const trimPositive = !isRoad(coordinate.x, coordinate.y + 1) ? curbWidth : 0
      const length = cellSize - trimNegative - trimPositive
      const centreShift = (trimNegative - trimPositive) / 2
      this.dummy.position.set(
        world.x + dx * inset,
        this.groundSurfaceY + CURB_CENTER_Y,
        world.z + centreShift,
      )
      this.dummy.scale.set(curbWidth, 1, length)
    } else {
      // 沿 X 走的一段（本格的南/北边界），永远整格长，转角处由上面那一支让位
      this.dummy.position.set(world.x, this.groundSurfaceY + CURB_CENTER_Y, world.z + dy * inset)
      this.dummy.scale.set(cellSize, 1, curbWidth)
    }
    this.dummy.rotation.set(0, 0, 0)
    this.dummy.updateMatrix()
    return this.dummy.matrix.clone()
  }

  showPreview(cells: readonly GridCoordinate[], valid: boolean): void {
    this.clearGroup(this.preview)
    const material = valid ? this.validMaterial : this.invalidMaterial
    cells.forEach((coordinate) => this.preview.add(this.createTile(coordinate, material, 0.2)))
  }

  clearPreview(): void {
    this.clearGroup(this.preview)
  }

  dispose(): void {
    this.root.removeFromParent()
    this.preview.removeFromParent()
    this.clearGroup(this.root)
    this.clearGroup(this.preview)
    this.roadGeometry.dispose()
    this.curbGeometry.dispose()
    this.roadMaterial.dispose()
    this.curbMaterial.dispose()
    this.validMaterial.dispose()
    this.invalidMaterial.dispose()
  }

  private createTile(
    coordinate: GridCoordinate,
    material: THREE.Material,
    height: number,
  ): THREE.Mesh {
    const world = this.grid.gridToWorld(coordinate)
    const tile = new THREE.Mesh(this.roadGeometry, material)
    tile.position.set(world.x, this.groundSurfaceY + height, world.z)
    tile.receiveShadow = true
    return tile
  }

  private clearGroup(group: THREE.Group): void {
    group.clear()
  }
}
