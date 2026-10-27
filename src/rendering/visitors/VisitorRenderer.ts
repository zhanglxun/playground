import * as THREE from 'three'

import type { VisitorInstance } from '../../domain/visitors/Visitor'
import { deriveVisitorMood, type VisitorMoodIcon } from '../../domain/visitors/VisitorMood'
import { MapGrid } from '../../domain/world/MapGrid'
import type { ParadeAudienceContext } from '../parade/ParadeRenderer'
import { buildVisitorFigure } from './visitorFigure'
import { getMoodIconMaterial } from './visitorMoodIcons'

/**
 * 头顶顶点固定在 1.34（见 `visitorFigure.ts` 头注释），气泡浮在头顶留出的间隙之上。
 *
 * **尺寸故意明显大于头部**（头部直径约 0.44）。2026-09-15 实测：默认镜头缩放下
 * （悉尼 viewHeight 76、zoom 1）整个游客只有几个像素高，按头部同等大小做气泡在
 * 这个距离下等于隐形，只有做到头部 2 倍以上才能在默认视角被一眼看到；正交相机
 * 缩放時气泡与角色按同一比例放大，不需要为不同 `viewHeight` 的主题单独调参。
 */
const MOOD_SPRITE_HEIGHT = 2.0
const MOOD_SPRITE_SCALE = 1.1

interface VisitorModel {
  root: THREE.Group
  geometries: THREE.BufferGeometry[]
  materials: THREE.MeshStandardMaterial[]
  basePosition: THREE.Vector3
  baseHeading: number
  leftArm: THREE.Object3D
  rightArm: THREE.Object3D
  moodSprite: THREE.Sprite
  /** 上一帧挂的心情图标；`null` 表示不挂。喂给 `deriveVisitorMood` 做滞后判断，不进存档。 */
  moodIcon: VisitorMoodIcon | null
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
        // 复用池里上一个游客的心情状态不该带过来——新游客从"entering"开始，
        // 气泡该由它自己的需求值重新判定。
        model.moodIcon = null
        model.moodSprite.visible = false
        this.active.set(visitor.id, model)
      }
      const current = this.grid.gridToWorld(visitor.currentGridPosition)
      const nextCell = visitor.currentPath[visitor.pathIndex + 1]
      // 下一步不是相邻格 = 正坐在渡轮上过海（`RoadNetwork.setFerryLinks`）：人不画，
      // 海上的渡轮由主题自己画。否则会看到游客在水面上平移过去。
      model.root.visible =
        !nextCell ||
        Math.abs(nextCell.x - visitor.currentGridPosition.x) +
          Math.abs(nextCell.y - visitor.currentGridPosition.y) <=
          1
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

      const mood = deriveVisitorMood(visitor, model.moodIcon)
      if (mood !== model.moodIcon) {
        model.moodIcon = mood
        model.moodSprite.visible = mood !== null
        if (mood) model.moodSprite.material = getMoodIconMaterial(mood)
      }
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
    // 材质是 `visitorMoodIcons.ts` 里的模块级单例，占位选哪个图标无所谓——
    // 隐藏状态下不会被看到，真正显示前 `sync()` 总会先按当前心情换一次。
    const moodSprite = new THREE.Sprite(getMoodIconMaterial('lost'))
    moodSprite.name = 'Visitor Mood Sprite'
    moodSprite.visible = false
    moodSprite.position.set(0, MOOD_SPRITE_HEIGHT, 0)
    moodSprite.scale.setScalar(MOOD_SPRITE_SCALE)
    figure.root.add(moodSprite)
    const model = {
      root: figure.root,
      geometries: figure.geometries,
      materials: figure.materials,
      basePosition: new THREE.Vector3(),
      baseHeading: 0,
      leftArm: figure.root.getObjectByName('Visitor Left Arm')!,
      rightArm: figure.root.getObjectByName('Visitor Right Arm')!,
      moodSprite,
      moodIcon: null,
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
