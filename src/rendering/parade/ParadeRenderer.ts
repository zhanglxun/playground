import { PARADE_VEHICLE } from '../facilities/carnival/flowerFairyFloat'
import { findParadeClearanceProblems } from './ParadeClearance'
import * as THREE from 'three'
import { MapGrid, type GridCoordinate } from '../../domain/world/MapGrid'
import { ParadePath } from '../../domain/parade/ParadePath'
import { paradeCellKey } from '../../domain/parade/ParadeRoute'
import { buildCarnivalModel } from '../facilities/carnival/carnivalModels'

export interface ParadeSnapshot {
  gateId: string | null
  status: 'idle' | 'running' | 'performing' | 'cooldown'
  progress: number
  remaining: number
}
export interface ParadeAudienceContext {
  position: THREE.Vector3
  angle: number
  elapsed: number
  status: 'running' | 'performing'
}
export class ParadeRenderer {
  readonly root = new THREE.Group()
  private model: ReturnType<typeof buildCarnivalModel> | null = null
  private path: ParadePath | null = null
  private distance = 0
  private elapsed = 0
  private cooldown = 0
  /** Natural laps are consumed by Game, so manual stops never pay a reward. */
  private completedRuns = 0
  private pause = 0
  private gateId: string | null = null
  private readonly visitedPlazas = new Set<string>()
  private readonly audiencePosition = new THREE.Vector3()
  private plazas: { id: string; point: THREE.Vector2 }[] = []
  private roadKeys = new Set<string>()
  private problemMesh: THREE.InstancedMesh | null = null
  private disposed = false
  lastStartError: string | null = null
  constructor(
    private readonly grid: MapGrid,
    private readonly scene: THREE.Scene,
    private readonly groundY: number,
  ) {
    this.root.name = 'Parade Runtime'
    scene.add(this.root)
  }
  getFollowWorldPosition(): THREE.Vector3 | null {
    return this.model ? this.model.group.position.clone().add(new THREE.Vector3(0, 1.5, 0)) : null
  }
  get active() {
    return this.model !== null
  }
  consumeCompletedRuns(): number {
    const completedRuns = this.completedRuns
    this.completedRuns = 0
    return completedRuns
  }
  getAudienceContext(): ParadeAudienceContext | null {
    if (!this.model || !this.path) return null
    const snapshot = this.snapshot()
    if (snapshot.status !== 'running' && snapshot.status !== 'performing') return null
    return {
      position: this.audiencePosition.copy(this.model.group.position),
      angle: this.model.group.rotation.y,
      elapsed: this.elapsed,
      status: snapshot.status,
    }
  }
  snapshot(): ParadeSnapshot {
    return {
      gateId: this.gateId,
      status: this.active
        ? this.pause > 0
          ? 'performing'
          : 'running'
        : this.cooldown > 0
          ? 'cooldown'
          : 'idle',
      progress: this.path ? Math.floor((this.distance / this.path.length) * 100) : 0,
      remaining: Math.ceil(this.pause || this.cooldown),
    }
  }
  start(
    gateId: string,
    cells: readonly GridCoordinate[],
    plazas: { id: string; entrance: GridCoordinate }[] = [],
  ) {
    if (this.disposed || this.active || this.cooldown > 0) return false
    this.lastStartError = null
    this.clearProblems()
    const path = new ParadePath(
      cells.map((c) => this.grid.gridToWorld(c)),
      this.grid.cellSize,
    )
    // Match the gallery: wheelbase follows the lane, the larger coach may overhang.
    const model = buildCarnivalModel('star-moon-float')
    const problems = findParadeClearanceProblems(
      model.group,
      path,
      this.grid,
      this.scene,
      this.groundY,
    )
    if (problems.length) {
      model.dispose()
      this.showProblems(problems)
      this.lastStartError = `红色路段旁的设施或装饰占用了花车上层车体空间，请留出路边净空后再发车。`
      return false
    }
    model.group.name = 'Running Star Moon Float'
    model.group.traverse((object) => {
      object.castShadow = false
    })
    this.model = model
    this.path = path
    this.distance = 0
    this.elapsed = 0
    this.pause = 0
    this.gateId = gateId
    this.roadKeys = new Set(cells.map(paradeCellKey))
    this.visitedPlazas.clear()
    this.plazas = plazas
      .filter((p) => this.roadKeys.has(paradeCellKey(p.entrance)))
      .map((p) => {
        const point = this.grid.gridToWorld(p.entrance)
        return { id: p.id, point: new THREE.Vector2(point.x, point.z) }
      })
    this.root.add(model.group)
    this.update(0, 1)
    return true
  }
  blocksRoadEdit(cells: readonly GridCoordinate[]) {
    if (!this.active) return false
    // Include the long body's rotational sweep, not just its wheel track.
    const margin = Math.ceil(
      Math.hypot(PARADE_VEHICLE.length / 2, PARADE_VEHICLE.width / 2 + 0.1) / this.grid.cellSize,
    )
    return cells.some(({ x, y }) => {
      for (let dx = -margin; dx <= margin; dx++)
        for (let dy = -margin; dy <= margin; dy++)
          if (this.roadKeys.has(paradeCellKey({ x: x + dx, y: y + dy }))) return true
      return false
    })
  }
  blocksFacilityEdit(id: string) {
    return this.active && (id === this.gateId || this.plazas.some((p) => p.id === id))
  }
  stop(cooldown = true) {
    if (!cooldown) {
      this.cooldown = 0
      this.gateId = null
    }
    if (this.model) {
      this.root.remove(this.model.group)
      this.model.dispose()
      this.model = null
      this.cooldown = cooldown ? 30 : 0
    }
    this.path = null
    this.pause = 0
    this.distance = 0
    this.roadKeys.clear()
    this.plazas = []
    this.visitedPlazas.clear()
  }
  update(delta: number, daylight: number) {
    if (this.disposed) return
    const dt = Math.max(0, delta)
    this.cooldown = Math.max(0, this.cooldown - dt)
    if (!this.model || !this.path) return
    this.elapsed += dt
    if (this.pause > 0) this.pause = Math.max(0, this.pause - dt)
    else this.distance += dt * 1.2
    if (this.distance >= this.path.length) {
      this.completedRuns += 1
      this.stop()
      return
    }
    const p = this.path.sample(this.distance)
    this.model.group.position.set(p.x, this.groundY + 0.115, p.z)
    this.model.group.rotation.y = p.angle
    this.model.update?.(this.elapsed, daylight, true)
    for (const plaza of this.plazas)
      if (
        !this.visitedPlazas.has(plaza.id) &&
        Math.hypot(p.x - plaza.point.x, p.z - plaza.point.y) < this.grid.cellSize * 0.45
      ) {
        this.visitedPlazas.add(plaza.id)
        this.pause = 10
      }
  }
  showProblems(cells: readonly GridCoordinate[]) {
    this.clearProblems()
    if (!cells.length) return
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(this.grid.cellSize * 0.94, 0.02, this.grid.cellSize * 0.94),
      new THREE.MeshBasicMaterial({
        color: 0xff344f,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
      cells.length,
    )
    mesh.name = 'Parade Route Problems'
    cells.forEach((cell, i) => {
      const p = this.grid.gridToWorld(cell)
      mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, this.groundY + 0.15, p.z))
    })
    mesh.computeBoundingSphere()
    this.root.add(mesh)
    this.problemMesh = mesh
  }
  clearProblems() {
    if (this.problemMesh) {
      this.root.remove(this.problemMesh)
      this.problemMesh.geometry.dispose()
      ;(this.problemMesh.material as THREE.Material).dispose()
      this.problemMesh.dispose()
      this.problemMesh = null
    }
  }
  dispose() {
    if (this.disposed) return
    this.stop(false)
    this.completedRuns = 0
    this.clearProblems()
    this.root.removeFromParent()
    this.disposed = true
  }
}
