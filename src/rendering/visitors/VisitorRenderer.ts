import * as THREE from 'three'

import type { VisitorInstance } from '../../domain/visitors/Visitor'
import { MapGrid } from '../../domain/world/MapGrid'
import { buildVisitorFigure } from './visitorFigure'

interface VisitorModel {
  root: THREE.Group
  geometries: THREE.BufferGeometry[]
  materials: THREE.MeshStandardMaterial[]
}

export class VisitorRenderer {
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointer = new THREE.Vector2()
  private readonly active = new Map<string, VisitorModel>()
  private readonly available: VisitorModel[] = []
  private readonly allModels: VisitorModel[] = []

  constructor(
    private readonly scene: THREE.Scene,
    private readonly grid: MapGrid,
    private readonly groundSurfaceY: number,
    initialSize = 20,
  ) {
    for (let index = 0; index < initialSize; index += 1) this.available.push(this.createModel())
  }

  sync(visitors: readonly VisitorInstance[]): void {
    const activeIds = new Set(visitors.map(({ id }) => id))
    for (const [visitorId, model] of this.active) {
      if (activeIds.has(visitorId)) continue
      model.root.visible = false
      this.active.delete(visitorId)
      this.available.push(model)
    }

    visitors.forEach((visitor) => {
      let model = this.active.get(visitor.id)
      if (!model) {
        model = this.available.pop() ?? this.createModel()
        model.root.visible = true
        model.root.rotation.set(0, 0, 0)
        model.root.userData.visitorId = visitor.id
        this.active.set(visitor.id, model)
      }
      const current = this.grid.gridToWorld(visitor.currentGridPosition)
      const nextCell = visitor.currentPath[visitor.pathIndex + 1]
      const next = nextCell ? this.grid.gridToWorld(nextCell) : current
      // Figures face local +Z. Keep the last heading while stopped.
      const dx = next.x - current.x
      const dz = next.z - current.z
      if (dx !== 0 || dz !== 0) model.root.rotation.y = Math.atan2(dx, dz)
      const progress = Math.min(Math.max(visitor.pathProgress, 0), 1)
      model.root.position.set(
        THREE.MathUtils.lerp(current.x, next.x, progress),
        this.groundSurfaceY,
        THREE.MathUtils.lerp(current.z, next.z, progress),
      )
    })
  }

  pickVisitor(event: MouseEvent, camera: THREE.Camera, canvas: HTMLCanvasElement): string | null {
    const bounds = canvas.getBoundingClientRect()
    this.pointer.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(this.pointer, camera)
    const roots = [...this.active.values()].map((model) => model.root)
    const hit = this.raycaster.intersectObjects(roots, true)[0]?.object
    let object: THREE.Object3D | null = hit ?? null
    while (object && typeof object.userData.visitorId !== 'string') object = object.parent
    return typeof object?.userData.visitorId === 'string' ? object.userData.visitorId : null
  }

  setSelected(visitorId: string | null): void {
    for (const [id, model] of this.active) model.root.scale.setScalar(id === visitorId ? 1.2 : 1)
  }

  /**
   * World-space position of this visitor's model, for the camera follow
   * feature. Returns null once the visitor leaves the park and is released
   * back to the pool. See docs/design/specs/相机跟随视角规范.md.
   */
  getFollowWorldPosition(visitorId: string): THREE.Vector3 | null {
    const model = this.active.get(visitorId)
    if (!model) return null
    return model.root.getWorldPosition(new THREE.Vector3())
  }

  getStats(): { active: number; available: number; allocated: number } {
    return {
      active: this.active.size,
      available: this.available.length,
      allocated: this.allModels.length,
    }
  }

  dispose(): void {
    this.allModels.forEach((model) => {
      model.root.removeFromParent()
      model.geometries.forEach((geometry) => geometry.dispose())
      model.materials.forEach((material) => material.dispose())
    })
    this.active.clear()
    this.available.length = 0
    this.allModels.length = 0
  }

  private createModel(): VisitorModel {
    // Geometry lives in `visitorFigure.ts` so the model gallery's scale
    // reference is literally the same figure the crowd is made of — see that
    // file's header for why a mirrored copy was a mistake.
    const figure = buildVisitorFigure({ variant: this.allModels.length })
    figure.root.visible = false
    this.scene.add(figure.root)
    const model = {
      root: figure.root,
      geometries: figure.geometries,
      materials: figure.materials,
    }
    this.allModels.push(model)
    return model
  }
}
