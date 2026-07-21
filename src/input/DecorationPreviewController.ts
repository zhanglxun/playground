import * as THREE from 'three'
import type { DecorationDefinition } from '../domain/decorations/Decoration'
import { getDecorationOccupiedCells } from '../domain/decorations/Decoration'
import type { FacilityRotation } from '../domain/facilities/Facility'
import type { GridCoordinate } from '../domain/world/MapGrid'
import { MapGrid } from '../domain/world/MapGrid'
import type { PlacementFailureReason } from '../domain/world/MapOccupancy'
import { MapOccupancy } from '../domain/world/MapOccupancy'

export interface DecorationPreviewSnapshot {
  activeDecorationDefinitionId: string | null
  anchor: GridCoordinate | null
  isValid: boolean | null
  failureReason: PlacementFailureReason | null
  rotation: FacilityRotation
}
const rotations: FacilityRotation[] = [0, 90, 180, 270]
export class DecorationPreviewController {
  private definition: DecorationDefinition | null = null
  private rotation: FacilityRotation = 0
  private snapshot: DecorationPreviewSnapshot = {
    activeDecorationDefinitionId: null,
    anchor: null,
    isValid: null,
    failureReason: null,
    rotation: 0,
  }
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointer = new THREE.Vector2()
  private readonly plane: THREE.Plane
  private readonly point = new THREE.Vector3()
  private readonly preview: THREE.Mesh
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly camera: THREE.Camera,
    private readonly grid: MapGrid,
    private readonly occupancy: MapOccupancy,
    scene: THREE.Scene,
    groundY: number,
    private readonly onChange: (value: DecorationPreviewSnapshot) => void,
  ) {
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -groundY)
    this.preview = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.2, 1),
      new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.58 }),
    )
    this.preview.visible = false
    scene.add(this.preview)
    canvas.addEventListener('pointermove', this.move)
    window.addEventListener('keydown', this.key)
  }
  start(definition: DecorationDefinition) {
    this.definition = definition
    this.rotation = 0
    this.publish(null, null)
    this.canvas.classList.add('building')
  }
  rotate() {
    if (!this.definition) return
    this.rotation = rotations[(rotations.indexOf(this.rotation) + 1) % 4] ?? 0
    this.publish(this.snapshot.anchor, this.snapshot.isValid)
  }
  cancel() {
    this.definition = null
    this.rotation = 0
    this.preview.visible = false
    this.canvas.classList.remove('building')
    this.publish(null, null)
  }
  getSnapshot() {
    return { ...this.snapshot, anchor: this.snapshot.anchor ? { ...this.snapshot.anchor } : null }
  }
  dispose() {
    this.canvas.removeEventListener('pointermove', this.move)
    window.removeEventListener('keydown', this.key)
    this.preview.geometry.dispose()
    ;(this.preview.material as THREE.Material).dispose()
    this.preview.removeFromParent()
  }
  private readonly move = (event: PointerEvent) => {
    if (!this.definition) return
    const b = this.canvas.getBoundingClientRect()
    this.pointer.set(
      ((event.clientX - b.left) / b.width) * 2 - 1,
      -((event.clientY - b.top) / b.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(this.pointer, this.camera)
    if (!this.raycaster.ray.intersectPlane(this.plane, this.point)) {
      this.publish(null, null)
      return
    }
    const anchor = this.grid.worldToGrid({ x: this.point.x, z: this.point.z })
    if (!anchor) {
      this.publish(null, null)
      return
    }
    const cells = getDecorationOccupiedCells(
      { gridPosition: anchor, rotation: this.rotation },
      this.definition,
    )
    const result = this.occupancy.checkPlacement(cells)
    const width =
      (this.rotation === 90 || this.rotation === 270
        ? this.definition.footprint.height
        : this.definition.footprint.width) * this.grid.cellSize
    const height =
      (this.rotation === 90 || this.rotation === 270
        ? this.definition.footprint.width
        : this.definition.footprint.height) * this.grid.cellSize
    this.preview.scale.set(width, 0.2, height)
    this.preview.position.set(
      this.grid.originWorldX + anchor.x * this.grid.cellSize + width / 2,
      -this.plane.constant + 0.1,
      this.grid.originWorldZ + anchor.y * this.grid.cellSize + height / 2,
    )
    ;(this.preview.material as THREE.MeshStandardMaterial).color.setHex(
      result.valid ? 0x32d47b : 0xff5b62,
    )
    this.preview.visible = true
    this.snapshot = {
      activeDecorationDefinitionId: this.definition.id,
      anchor,
      isValid: result.valid,
      failureReason: result.valid ? null : result.reason,
      rotation: this.rotation,
    }
    this.onChange(this.getSnapshot())
  }
  private readonly key = (event: KeyboardEvent) => {
    if (!this.definition) return
    if (event.key === 'Escape') this.cancel()
    else if (event.key.toLowerCase() === 'r') this.rotate()
  }
  private publish(anchor: GridCoordinate | null, valid: boolean | null) {
    this.snapshot = {
      activeDecorationDefinitionId: this.definition?.id ?? null,
      anchor,
      isValid: valid,
      failureReason: null,
      rotation: this.rotation,
    }
    this.onChange(this.getSnapshot())
  }
}
