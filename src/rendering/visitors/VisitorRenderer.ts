import * as THREE from 'three'

import type { VisitorInstance } from '../../domain/visitors/Visitor'
import { MapGrid } from '../../domain/world/MapGrid'
import type { ParadeAudienceContext } from '../parade/ParadeRenderer'
import { buildVisitorFigure } from './visitorFigure'

interface VisitorModel {
  root: THREE.Group
  geometries: THREE.BufferGeometry[]
  materials: THREE.MeshStandardMaterial[]
  basePosition: THREE.Vector3
  baseHeading: number
  leftArm: THREE.Object3D
  rightArm: THREE.Object3D
}

interface AudienceCandidate {
  id: string
  model: VisitorModel
  distance: number
}

export class VisitorRenderer {
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointer = new THREE.Vector2()
  private readonly active = new Map<string, VisitorModel>()
  private readonly available: VisitorModel[] = []
  private readonly allModels: VisitorModel[] = []
  private readonly audienceCandidates: AudienceCandidate[] = []
  private readonly candidateById = new Map<string, AudienceCandidate>()
  private readonly towardFloat = new THREE.Vector3()
  private readonly roadNormal = new THREE.Vector3()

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
      this.candidateById.delete(visitorId)
      this.available.push(model)
    }

    visitors.forEach((visitor) => {
      let model = this.active.get(visitor.id)
      if (!model) {
        model = this.available.pop() ?? this.createModel()
        model.root.visible = true
        model.root.rotation.set(0, 0, 0)
        model.baseHeading = 0
        model.root.userData.visitorId = visitor.id
        this.active.set(visitor.id, model)
      }
      const current = this.grid.gridToWorld(visitor.currentGridPosition)
      const nextCell = visitor.currentPath[visitor.pathIndex + 1]
      const next = nextCell ? this.grid.gridToWorld(nextCell) : current
      // Figures face local +Z. Keep the last heading while stopped.
      const dx = next.x - current.x
      const dz = next.z - current.z
      if (dx !== 0 || dz !== 0) model.baseHeading = Math.atan2(dx, dz)
      const progress = Math.min(Math.max(visitor.pathProgress, 0), 1)
      model.basePosition.set(
        THREE.MathUtils.lerp(current.x, next.x, progress),
        this.groundSurfaceY,
        THREE.MathUtils.lerp(current.z, next.z, progress),
      )
      model.root.position.copy(model.basePosition)
      model.root.rotation.y = model.baseHeading
    })
  }

  /** Visual-only crowd response. It never alters a visitor's path, speed or saved state. */
  updateParadeAudience(context: ParadeAudienceContext | null): void {
    const radius = context?.status === 'performing' ? 8 : 5.5
    const limit = context?.status === 'performing' ? 24 : 16
    this.audienceCandidates.length = 0
    for (const [id, model] of this.active) {
      model.root.position.copy(model.basePosition)
      model.root.rotation.y = model.baseHeading
      model.leftArm.rotation.set(0, 0, 0)
      model.rightArm.rotation.set(0, 0, 0)
      if (!context) continue
      const distance = model.basePosition.distanceTo(context.position)
      if (distance > radius) continue
      let candidate = this.candidateById.get(id)
      if (!candidate) {
        candidate = { id, model, distance }
        this.candidateById.set(id, candidate)
      } else {
        candidate.model = model
        candidate.distance = distance
      }
      this.audienceCandidates.push(candidate)
    }
    if (!context) return
    this.audienceCandidates.sort(
      (a, b) => a.distance - b.distance || this.phaseFor(a.id) - this.phaseFor(b.id),
    )

    for (let index = 0; index < Math.min(limit, this.audienceCandidates.length); index += 1) {
      const { id, model } = this.audienceCandidates[index]!

      const phase =
        context.elapsed * Math.PI * (context.status === 'performing' ? 1.9 : 1.35) +
        this.phaseFor(id)
      this.towardFloat.subVectors(context.position, model.basePosition)
      model.root.rotation.y = Math.atan2(this.towardFloat.x, this.towardFloat.z)
      if (context.status === 'running') {
        this.roadNormal.set(-Math.cos(context.angle), 0, Math.sin(context.angle))
        const side = Math.sign(this.roadNormal.dot(this.towardFloat)) || 1
        model.root.position.addScaledVector(this.roadNormal, side * 0.34)
      } else {
        model.root.position.y += 0.035 + Math.max(0, Math.sin(phase)) * 0.055
      }
      const waveLeft = this.phaseFor(id) % 2 < 1
      const wavingArm = waveLeft ? model.leftArm : model.rightArm
      wavingArm.rotation.z = (waveLeft ? 1 : -1) * (0.75 + Math.sin(phase) * 0.35)
      if (context.status === 'performing') {
        const otherArm = waveLeft ? model.rightArm : model.leftArm
        otherArm.rotation.z = (waveLeft ? -1 : 1) * (0.25 + Math.sin(phase * 0.5) * 0.18)
      }
    }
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
    this.audienceCandidates.length = 0
    this.candidateById.clear()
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
      basePosition: new THREE.Vector3(),
      baseHeading: 0,
      leftArm: figure.root.getObjectByName('Visitor Left Arm')!,
      rightArm: figure.root.getObjectByName('Visitor Right Arm')!,
    }
    this.allModels.push(model)
    return model
  }

  private phaseFor(id: string): number {
    let hash = 0
    for (let index = 0; index < id.length; index += 1)
      hash = (hash * 31 + id.charCodeAt(index)) >>> 0
    return (hash / 2 ** 32) * Math.PI * 2
  }
}
