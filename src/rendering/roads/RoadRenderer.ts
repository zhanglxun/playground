import * as THREE from 'three'

import type { GridCoordinate } from '../../domain/world/MapGrid'
import { MapGrid } from '../../domain/world/MapGrid'
import type { RoadCell } from '../../domain/world/RoadNetwork'
import {
  getRoadStyle,
  ROAD_STYLES,
  type RoadStyle,
  type RoadStyleId,
} from '../../domain/world/RoadStyle'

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

/** 一档样式的几何/材质缓存。三档各一份，建一次用到 `dispose()`。 */
interface StyleResources {
  readonly surfaceGeometry: THREE.BoxGeometry
  readonly surfaceMaterial: THREE.MeshStandardMaterial
  /** 单位长宽的镶边几何，逐实例缩放成"沿 X"或"沿 Z"，省掉第二份几何。 */
  readonly trimGeometry: THREE.BoxGeometry | null
  readonly trimMaterial: THREE.MeshStandardMaterial | null
  readonly inlayGeometry: THREE.BoxGeometry | null
  readonly inlayMaterial: THREE.MeshStandardMaterial | null
}

export class RoadRenderer {
  readonly root = new THREE.Group()
  /**
   * 三档样式的资源各建一份，**在构造时就全部建好**，不按需惰性创建。
   *
   * 惰性创建看着省，但代价是玩家第一次铺某一档时要在 pointerup 那一帧现场编译材质，
   * 表现为一次可见的卡顿；三个 BoxGeometry 加几个材质的常驻开销可以忽略。
   */
  private readonly styleResources = new Map<RoadStyleId, StyleResources>()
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
  private readonly previewGeometry: THREE.BoxGeometry
  private readonly preview = new THREE.Group()
  private readonly dummy = new THREE.Object3D()

  constructor(
    private readonly grid: MapGrid,
    scene: THREE.Scene,
    private readonly groundSurfaceY: number,
  ) {
    this.root.name = 'Park Roads'
    for (const style of ROAD_STYLES) {
      this.styleResources.set(style.id, this.createStyleResources(style))
    }
    this.previewGeometry = new THREE.BoxGeometry(grid.cellSize * 0.92, 0.12, grid.cellSize * 0.92)
    this.preview.name = 'Road Preview'
    scene.add(this.root, this.preview)
  }

  /**
   * 重建整张路网。
   *
   * **每一档样式的铺装、镶边、贴花各是一个 `InstancedMesh`，不是每格一个 `Mesh`。**
   * 埃及开局就有 93 段路、巴黎 84 段，逐格建 Mesh 等于白交九十多次提交。分档之后
   * 最坏情况是 3 档 × 3 类 = 9 次提交，仍然是常数级——**批次数只和样式档数有关，
   * 和路网规模无关**，这是新增样式时必须守住的性质。
   */
  sync(cells: readonly RoadCell[]): void {
    this.clearGroup(this.root)
    if (cells.length === 0) return

    const occupied = new Set(cells.map(({ coordinate }) => cellKey(coordinate.x, coordinate.y)))
    const isRoad = (x: number, y: number) => occupied.has(cellKey(x, y))

    // 先按样式分桶，再逐桶建实例网格。
    const buckets = new Map<RoadStyleId, RoadCell[]>()
    for (const cell of cells) {
      const id = getRoadStyle(cell.style).id
      const bucket = buckets.get(id)
      if (bucket) bucket.push(cell)
      else buckets.set(id, [cell])
    }

    for (const [styleId, bucket] of buckets) {
      this.buildStyleBatch(getRoadStyle(styleId), bucket, isRoad)
    }
  }

  private buildStyleBatch(
    style: RoadStyle,
    cells: readonly RoadCell[],
    isRoad: (x: number, y: number) => boolean,
  ): void {
    const resources = this.styleResources.get(style.id)
    if (!resources) return
    const { cellSize } = this.grid
    const surfaceTopY = this.groundSurfaceY + style.surface.topY

    const tiles = new THREE.InstancedMesh(
      resources.surfaceGeometry,
      resources.surfaceMaterial,
      cells.length,
    )
    tiles.name = `Road Paving (${style.id})`
    tiles.receiveShadow = true
    // 木栈道抬高了一档，板面自己会投影到地上——那道影子正是"架高"的读法来源。
    tiles.castShadow = style.surface.topY > 0.15

    const trims: THREE.Matrix4[] = []
    const inlays: THREE.Matrix4[] = []
    const sameStyle = new Set(cells.map(({ coordinate }) => cellKey(coordinate.x, coordinate.y)))
    const trimWidth = style.trim ? cellSize * style.trim.widthRatio : 0

    for (const [index, { coordinate }] of cells.entries()) {
      const world = this.grid.gridToWorld(coordinate)
      this.dummy.position.set(world.x, surfaceTopY - style.surface.thickness / 2, world.z)
      this.dummy.rotation.set(0, 0, 0)
      this.dummy.scale.set(1, 1, 1)
      this.dummy.updateMatrix()
      tiles.setMatrixAt(index, this.dummy.matrix)

      if (style.trim) {
        for (const { dx, dy } of NEIGHBOURS) {
          if (isRoad(coordinate.x + dx, coordinate.y + dy)) continue
          trims.push(this.trimMatrix(world, coordinate, dx, dy, cellSize, trimWidth, style, isRoad))
        }
      }
      if (style.inlay) {
        let rotation = 0
        if (style.id === 'parade-lane') {
          const horizontal = [-1, 1].some((d) =>
            sameStyle.has(cellKey(coordinate.x + d, coordinate.y)),
          )
          const vertical = [-1, 1].some((d) =>
            sameStyle.has(cellKey(coordinate.x, coordinate.y + d)),
          )
          // Corners/junctions have no single travel axis; leave the centre clear.
          if (horizontal && vertical) continue
          // The long axis of each ribbon follows the road, including end cells.
          rotation = vertical ? Math.PI / 2 : 0
        }
        const matrices = this.inlayMatrices(world, cellSize, style, surfaceTopY)
        if (rotation) {
          const turn = new THREE.Matrix4()
            .makeTranslation(world.x, 0, world.z)
            .multiply(new THREE.Matrix4().makeRotationY(rotation))
            .multiply(new THREE.Matrix4().makeTranslation(-world.x, 0, -world.z))
          matrices.forEach((matrix) => matrix.premultiply(turn))
        }
        inlays.push(...matrices)
      }
    }

    tiles.instanceMatrix.needsUpdate = true
    this.root.add(tiles)

    if (trims.length > 0 && resources.trimGeometry && resources.trimMaterial) {
      const mesh = new THREE.InstancedMesh(
        resources.trimGeometry,
        resources.trimMaterial,
        trims.length,
      )
      mesh.name = `Road Trim (${style.id})`
      mesh.castShadow = true
      mesh.receiveShadow = true
      for (const [index, matrix] of trims.entries()) mesh.setMatrixAt(index, matrix)
      mesh.instanceMatrix.needsUpdate = true
      this.root.add(mesh)
    }

    if (inlays.length > 0 && resources.inlayGeometry && resources.inlayMaterial) {
      const mesh = new THREE.InstancedMesh(
        resources.inlayGeometry,
        resources.inlayMaterial,
        inlays.length,
      )
      mesh.name = `Road Inlay (${style.id})`
      // 贴花是薄片，投影投不出一个有意义的纹素，纯属白交提交（见 0.4.0 的阴影收口）。
      mesh.castShadow = false
      mesh.receiveShadow = true
      for (const [index, matrix] of inlays.entries()) mesh.setMatrixAt(index, matrix)
      mesh.instanceMatrix.needsUpdate = true
      this.root.add(mesh)
    }
  }

  /**
   * 一段镶边（步行道的路缘石、木栈道的矮木栏）的变换。
   *
   * **转角为什么要缩短而不是直接叠**：两段垂直镶边在角上相交时，它们的顶面高度完全
   * 相同，重叠区域就是两个精确共面的面——正交相机下这是一条闪烁带。所以沿 Z 的那一段
   * 在**本格该侧也是边界**时把端头各缩掉一个镶边宽，让两段对接而不是相交。只在真转角
   * 缩，直路上不缩，否则连续的路缘会被切成一节节的虚线。
   */
  private trimMatrix(
    world: { x: number; z: number },
    coordinate: GridCoordinate,
    dx: number,
    dy: number,
    cellSize: number,
    trimWidth: number,
    style: RoadStyle,
    isRoad: (x: number, y: number) => boolean,
  ): THREE.Matrix4 {
    const inset = cellSize / 2 - trimWidth / 2
    const centreY = this.groundSurfaceY + style.trim!.height / 2
    if (dx !== 0) {
      // 沿 Z 走的一段（本格的东/西边界）
      const trimNegative = !isRoad(coordinate.x, coordinate.y - 1) ? trimWidth : 0
      const trimPositive = !isRoad(coordinate.x, coordinate.y + 1) ? trimWidth : 0
      const length = cellSize - trimNegative - trimPositive
      const centreShift = (trimNegative - trimPositive) / 2
      this.dummy.position.set(world.x + dx * inset, centreY, world.z + centreShift)
      this.dummy.scale.set(trimWidth, 1, length)
    } else {
      // 沿 X 走的一段（本格的南/北边界），永远整格长，转角处由上面那一支让位
      this.dummy.position.set(world.x, centreY, world.z + dy * inset)
      this.dummy.scale.set(cellSize, 1, trimWidth)
    }
    this.dummy.rotation.set(0, 0, 0)
    this.dummy.updateMatrix()
    return this.dummy.matrix.clone()
  }

  /**
   * 一格面层贴花的若干块。
   *
   * `plank` 沿 X 铺满、按 Z 均分成几条，读成木板缝；`stone` 沿对角错落摆几块小方石，
   * 读成草里踩出来的踏石。两种排布共用一份单位几何，靠逐实例缩放区分。
   */
  private inlayMatrices(
    world: { x: number; z: number },
    cellSize: number,
    style: RoadStyle,
    surfaceTopY: number,
  ): THREE.Matrix4[] {
    const inlay = style.inlay!
    const matrices: THREE.Matrix4[] = []
    const lengthX = cellSize * inlay.widthRatio
    const lengthZ = cellSize * inlay.lengthRatio
    // 叠在铺装顶面之上半个厚度，底面贴合、顶面高出——不共面就不会闪。
    const centreY = surfaceTopY + inlay.thickness / 2
    for (let index = 0; index < inlay.count; index += 1) {
      const t = (index + 0.5) / inlay.count - 0.5
      if (inlay.layout === 'plank') {
        this.dummy.position.set(world.x, centreY, world.z + t * cellSize)
        this.dummy.scale.set(lengthX, 1, lengthZ)
      } else {
        // 踏石：沿路中线交替左右偏一点，避免三块连成一条直线，那读起来像虚线而不像踏石。
        const offset = (index % 2 === 0 ? 1 : -1) * cellSize * 0.14
        this.dummy.position.set(world.x + offset, centreY, world.z + t * cellSize)
        this.dummy.scale.set(lengthX, 1, lengthZ)
      }
      this.dummy.rotation.set(0, 0, 0)
      this.dummy.updateMatrix()
      matrices.push(this.dummy.matrix.clone())
    }
    return matrices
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
    for (const resources of this.styleResources.values()) {
      resources.surfaceGeometry.dispose()
      resources.surfaceMaterial.dispose()
      resources.trimGeometry?.dispose()
      resources.trimMaterial?.dispose()
      resources.inlayGeometry?.dispose()
      resources.inlayMaterial?.dispose()
    }
    this.styleResources.clear()
    this.previewGeometry.dispose()
    this.validMaterial.dispose()
    this.invalidMaterial.dispose()
  }

  private createStyleResources(style: RoadStyle): StyleResources {
    const { cellSize } = this.grid
    const tile = cellSize * style.surface.tileRatio
    return {
      surfaceGeometry: new THREE.BoxGeometry(tile, style.surface.thickness, tile),
      surfaceMaterial: new THREE.MeshStandardMaterial({
        color: style.surface.color,
        roughness: style.surface.roughness,
      }),
      trimGeometry: style.trim ? new THREE.BoxGeometry(1, style.trim.height, 1) : null,
      trimMaterial: style.trim
        ? new THREE.MeshStandardMaterial({
            color: style.trim.color,
            roughness: style.trim.roughness,
          })
        : null,
      inlayGeometry: style.inlay ? new THREE.BoxGeometry(1, style.inlay.thickness, 1) : null,
      inlayMaterial: style.inlay
        ? new THREE.MeshStandardMaterial({
            color: style.inlay.color,
            roughness: style.inlay.roughness,
          })
        : null,
    }
  }

  private createTile(
    coordinate: GridCoordinate,
    material: THREE.Material,
    height: number,
  ): THREE.Mesh {
    const world = this.grid.gridToWorld(coordinate)
    const tile = new THREE.Mesh(this.previewGeometry, material)
    tile.position.set(world.x, this.groundSurfaceY + height, world.z)
    tile.receiveShadow = true
    return tile
  }

  private clearGroup(group: THREE.Group): void {
    group.clear()
  }
}
