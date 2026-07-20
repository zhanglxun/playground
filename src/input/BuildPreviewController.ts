import * as THREE from 'three'

import { WORLD_CONFIG } from '../config/worldConfig'
import type { FacilityDefinition, FacilityRotation } from '../domain/facilities/Facility'
import { planFacilityPlacement } from '../domain/build/BuildPlacementPlanner'
import type { GridCoordinate } from '../domain/world/MapGrid'
import { MapGrid } from '../domain/world/MapGrid'
import type { PlacementFailureReason } from '../domain/world/MapOccupancy'
import { MapOccupancy } from '../domain/world/MapOccupancy'
import { BuildPreviewRenderer } from '../rendering/build/BuildPreviewRenderer'

export interface BuildPreviewSnapshot {
  activeDefinitionId: string | null
  anchor: GridCoordinate | null
  hoveredCell: GridCoordinate | null
  isValid: boolean | null
  failureReason: PlacementFailureReason | null
  movingFacilityId: string | null
  rotation: FacilityRotation
}

export interface BuildPreviewStartOptions {
  movingFacilityId?: string
  rotation?: FacilityRotation
}

const ROTATIONS: FacilityRotation[] = [0, 90, 180, 270]

export class BuildPreviewController {
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointer = new THREE.Vector2()
  private readonly groundPlane = new THREE.Plane(
    new THREE.Vector3(0, 1, 0),
    -WORLD_CONFIG.groundSurfaceY,
  )
  private readonly intersection = new THREE.Vector3()
  private readonly renderer: BuildPreviewRenderer
  private activeDefinition: FacilityDefinition | null = null
  private hoveredCell: GridCoordinate | null = null
  private movingFacilityId: string | null = null
  private rotation: FacilityRotation = 0
  private snapshot: BuildPreviewSnapshot = {
    activeDefinitionId: null,
    anchor: null,
    hoveredCell: null,
    isValid: null,
    failureReason: null,
    movingFacilityId: null,
    rotation: 0,
  }

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly camera: THREE.Camera,
    private readonly grid: MapGrid,
    private readonly occupancy: MapOccupancy,
    scene: THREE.Scene,
    private readonly onChange: (snapshot: BuildPreviewSnapshot) => void,
  ) {
    this.renderer = new BuildPreviewRenderer(scene, grid)
    canvas.addEventListener('pointermove', this.onPointerMove)
    canvas.addEventListener('pointerleave', this.onPointerLeave)
    window.addEventListener('keydown', this.onKeyDown)
  }

  start(definition: FacilityDefinition, options: BuildPreviewStartOptions = {}): void {
    this.activeDefinition = definition
    this.hoveredCell = null
    this.movingFacilityId = options.movingFacilityId ?? null
    this.rotation = options.rotation ?? 0
    this.renderer.setDefinition(definition)
    this.renderer.hidePlacement()
    this.canvas.classList.add('building')
    this.publishEmptyPlacement()
  }

  rotate(): void {
    if (!this.activeDefinition) return

    const currentIndex = ROTATIONS.indexOf(this.rotation)
    this.rotation = ROTATIONS[(currentIndex + 1) % ROTATIONS.length] ?? 0
    this.refreshPlacement()
  }

  refresh(): void {
    this.refreshPlacement()
  }

  getSnapshot(): BuildPreviewSnapshot {
    return {
      ...this.snapshot,
      anchor: this.snapshot.anchor ? { ...this.snapshot.anchor } : null,
      hoveredCell: this.snapshot.hoveredCell ? { ...this.snapshot.hoveredCell } : null,
    }
  }

  cancel(): void {
    this.activeDefinition = null
    this.hoveredCell = null
    this.movingFacilityId = null
    this.rotation = 0
    this.renderer.clear()
    this.canvas.classList.remove('building')
    this.publishEmptyPlacement()
  }

  dispose(): void {
    this.canvas.removeEventListener('pointermove', this.onPointerMove)
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave)
    window.removeEventListener('keydown', this.onKeyDown)
    this.canvas.classList.remove('building')
    this.renderer.dispose()
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (!this.activeDefinition) return

    const bounds = this.canvas.getBoundingClientRect()
    this.pointer.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(this.pointer, this.camera)

    if (!this.raycaster.ray.intersectPlane(this.groundPlane, this.intersection)) {
      this.clearPointerPlacement()
      return
    }

    this.hoveredCell = this.grid.worldToGrid({
      x: this.intersection.x,
      z: this.intersection.z,
    })
    this.refreshPlacement()
  }

  private readonly onPointerLeave = (): void => {
    if (!this.activeDefinition) return
    this.clearPointerPlacement()
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.activeDefinition) return

    if (event.key === 'Escape') {
      this.cancel()
    } else if (event.key.toLowerCase() === 'r') {
      this.rotate()
    }
  }

  private refreshPlacement(): void {
    if (!this.activeDefinition) {
      this.publishEmptyPlacement()
      return
    }

    if (!this.hoveredCell) {
      this.renderer.hidePlacement()
      this.publishEmptyPlacement()
      return
    }

    const plan = planFacilityPlacement(
      this.activeDefinition,
      this.hoveredCell,
      this.rotation,
      this.occupancy,
      this.movingFacilityId ?? undefined,
    )
    const valid = plan.result.valid
    this.renderer.showPlacement(plan.anchor, this.rotation, valid)
    this.publish({
      activeDefinitionId: this.activeDefinition.id,
      anchor: plan.anchor,
      hoveredCell: { ...this.hoveredCell },
      isValid: valid,
      failureReason: valid ? null : plan.result.reason,
      movingFacilityId: this.movingFacilityId,
      rotation: this.rotation,
    })
  }

  private clearPointerPlacement(): void {
    this.hoveredCell = null
    this.renderer.hidePlacement()
    this.publishEmptyPlacement()
  }

  private publishEmptyPlacement(): void {
    this.publish({
      activeDefinitionId: this.activeDefinition?.id ?? null,
      anchor: null,
      hoveredCell: null,
      isValid: null,
      failureReason: null,
      movingFacilityId: this.movingFacilityId,
      rotation: this.rotation,
    })
  }

  private publish(snapshot: BuildPreviewSnapshot): void {
    this.snapshot = snapshot
    this.onChange(this.getSnapshot())
  }
}
