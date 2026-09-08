import * as THREE from 'three'

import type { GridCoordinate } from '../domain/world/MapGrid'
import { MapGrid } from '../domain/world/MapGrid'
import { createOrthogonalRoadPath, RoadNetwork } from '../domain/world/RoadNetwork'
import { DEFAULT_ROAD_STYLE_ID, type RoadStyleId } from '../domain/world/RoadStyle'
import { RoadRenderer } from '../rendering/roads/RoadRenderer'

export interface RoadPreviewSnapshot {
  active: boolean
  drawing: boolean
  path: GridCoordinate[]
  isValid: boolean | null
  cost: number
  mode: 'build' | 'remove'
  /** 正在铺的样式。拆除模式下这个字段无意义，保留上一次的值即可。 */
  style: RoadStyleId
}

export class RoadDrawController {
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointer = new THREE.Vector2()
  private readonly plane: THREE.Plane
  private readonly intersection = new THREE.Vector3()
  private active = false
  private drawing = false
  private startCell: GridCoordinate | null = null
  private snapshot: RoadPreviewSnapshot = {
    active: false,
    drawing: false,
    path: [],
    isValid: null,
    cost: 0,
    mode: 'build',
    style: DEFAULT_ROAD_STYLE_ID,
  }

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly camera: THREE.Camera,
    private readonly grid: MapGrid,
    private readonly roads: RoadNetwork,
    private readonly renderer: RoadRenderer,
    groundSurfaceY: number,
    private readonly canAfford: (cost: number) => boolean,
    private readonly onChange: (snapshot: RoadPreviewSnapshot) => void,
    private readonly onCommit: (
      path: GridCoordinate[],
      mode: 'build' | 'remove',
      style: RoadStyleId,
    ) => void,
  ) {
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -groundSurfaceY)
    canvas.addEventListener('pointerdown', this.onPointerDown)
    canvas.addEventListener('pointermove', this.onPointerMove)
    canvas.addEventListener('pointerup', this.onPointerUp)
    window.addEventListener('keydown', this.onKeyDown)
  }

  start(mode: 'build' | 'remove' = 'build', style: RoadStyleId = DEFAULT_ROAD_STYLE_ID): void {
    this.active = true
    this.canvas.classList.add('building')
    this.publish({ active: true, drawing: false, path: [], isValid: null, cost: 0, mode, style })
  }

  cancel(): void {
    this.active = false
    this.drawing = false
    this.startCell = null
    this.renderer.clearPreview()
    this.canvas.classList.remove('building')
    this.publish({
      active: false,
      drawing: false,
      path: [],
      isValid: null,
      cost: 0,
      mode: this.snapshot.mode,
      style: this.snapshot.style,
    })
  }

  isActive(): boolean {
    return this.active
  }
  isDrawing(): boolean {
    return this.drawing
  }

  dispose(): void {
    this.cancel()
    this.canvas.removeEventListener('pointerdown', this.onPointerDown)
    this.canvas.removeEventListener('pointermove', this.onPointerMove)
    this.canvas.removeEventListener('pointerup', this.onPointerUp)
    window.removeEventListener('keydown', this.onKeyDown)
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (!this.active || event.button !== 0) return
    const cell = this.eventToCell(event)
    if (!cell) return
    event.stopImmediatePropagation()
    this.drawing = true
    this.startCell = cell
    this.updatePath(cell)
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (!this.active || !this.drawing) return
    const cell = this.eventToCell(event)
    if (cell) this.updatePath(cell)
  }

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (!this.active || !this.drawing) return
    event.stopImmediatePropagation()
    this.drawing = false
    const path = this.snapshot.path
    if (this.snapshot.isValid && path.length > 0)
      this.onCommit(
        path.map((cell) => ({ ...cell })),
        this.snapshot.mode,
        this.snapshot.style,
      )
    this.startCell = null
    this.renderer.clearPreview()
    this.publish({
      active: true,
      drawing: false,
      path: [],
      isValid: null,
      cost: 0,
      mode: this.snapshot.mode,
      style: this.snapshot.style,
    })
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (this.active && event.key === 'Escape') this.cancel()
  }

  private updatePath(end: GridCoordinate): void {
    if (!this.startCell) return
    const path = createOrthogonalRoadPath(this.startCell, end)
    if (this.snapshot.mode === 'remove') {
      const removable = path.some((cell) => this.roads.hasRoad(cell))
      this.renderer.showPreview(path, removable)
      this.publish({
        active: true,
        drawing: true,
        path,
        isValid: removable,
        cost: 0,
        mode: 'remove',
        style: this.snapshot.style,
      })
      return
    }
    const style = this.snapshot.style
    const validation = this.roads.validatePath(path, style)
    const valid =
      validation.success && validation.added.length > 0 && this.canAfford(validation.cost)
    const cost = validation.success ? validation.cost : 0
    this.renderer.showPreview(path, valid)
    this.publish({ active: true, drawing: true, path, isValid: valid, cost, mode: 'build', style })
  }

  private eventToCell(event: PointerEvent): GridCoordinate | null {
    const bounds = this.canvas.getBoundingClientRect()
    this.pointer.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(this.pointer, this.camera)
    if (!this.raycaster.ray.intersectPlane(this.plane, this.intersection)) return null
    return this.grid.worldToGrid({ x: this.intersection.x, z: this.intersection.z })
  }

  private publish(snapshot: RoadPreviewSnapshot): void {
    this.snapshot = snapshot
    this.onChange({ ...snapshot, path: snapshot.path.map((cell) => ({ ...cell })) })
  }
}
