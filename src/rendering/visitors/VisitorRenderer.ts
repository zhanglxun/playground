import * as THREE from 'three'

import type { VisitorInstance } from '../../domain/visitors/Visitor'
import { MapGrid } from '../../domain/world/MapGrid'

/**
 * Visitor palettes. Deliberately saturated and varied — a crowd of four
 * shirt colours read as clones at gameplay distance, which is what prompted
 * the 2026-09-01 pass over this model.
 */
const VISITOR_SHIRT_COLORS = [
  0x46a7d4, 0xf07886, 0x61b86c, 0xf0ae4c, 0x9b7fd4, 0xef6a4a, 0x3fbfae, 0xe8c95f,
] as const
const VISITOR_SKIN_COLORS = [0xf1b58a, 0xe0a074, 0xc98a5f, 0x8d5a3b] as const
const VISITOR_HAIR_COLORS = [0x3a2a20, 0x1c1a1a, 0x6b4a2c, 0xb5843f, 0x8a8f96] as const
const VISITOR_LEG_COLORS = [0x33475b, 0x4a5a6b, 0x6b5a45, 0x2f4858] as const
const VISITOR_HAT_COLORS = [0xf5f0e2, 0xe4683f, 0x4d8fd0, 0x59b06a] as const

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
        model.root.userData.visitorId = visitor.id
        this.active.set(visitor.id, model)
      }
      const current = this.grid.gridToWorld(visitor.currentGridPosition)
      const nextCell = visitor.currentPath[visitor.pathIndex + 1]
      const next = nextCell ? this.grid.gridToWorld(nextCell) : current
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

  /**
   * Builds one pooled visitor.
   *
   * Every figure is a variation on the same skeleton — head, torso, two arms,
   * two legs — with the palette and accessories picked deterministically from
   * the model's index. Determinism matters because models are pooled and
   * reused: a crowd should look varied, but an individual figure must not
   * flicker between appearances frame to frame.
   *
   * **The head top stays at exactly 1.34 world units.** That is the scale
   * reference every model-gallery height judgement is made against (see
   * `tools/visitorScaleReference.ts`), so torso and head dimensions are
   * fixed. Accessories may sit above it — a hat is allowed to be taller than
   * the person wearing it.
   */
  private createModel(): VisitorModel {
    const index = this.allModels.length
    // Different primes per trait, so traits don't march in lockstep down the
    // pool (every hat wearer also having the same shirt, and so on).
    const pick = <T>(table: readonly T[], stride: number): T =>
      table[(index * stride) % table.length]!

    const shirtColor = pick(VISITOR_SHIRT_COLORS, 7)
    const skinColor = pick(VISITOR_SKIN_COLORS, 5)
    const hairColor = pick(VISITOR_HAIR_COLORS, 3)
    const legColor = pick(VISITOR_LEG_COLORS, 11)
    const wearsHat = index % 4 === 1
    const wearsGlasses = index % 5 === 2
    const wearsSkirt = index % 3 === 0

    const skin = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.8 })
    const shirt = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.75 })
    const legs = new THREE.MeshStandardMaterial({ color: legColor, roughness: 0.85 })
    const hair = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.9 })
    const materials = [skin, shirt, legs, hair]

    const geometries: THREE.BufferGeometry[] = []
    const track = <T extends THREE.BufferGeometry>(geometry: T): T => {
      geometries.push(geometry)
      return geometry
    }

    const root = new THREE.Group()
    root.name = 'Pooled Visitor'
    root.visible = false

    // Head and torso: fixed geometry, the scale reference depends on them.
    const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.22, 8, 6)), skin)
    head.name = 'Visitor Head'
    head.position.y = 1.12
    // Segment counts raised from (3, 6): the hexagonal torso showed a visible
    // zigzag silhouette at the shoulders. Dimensions are unchanged — those are
    // mirrored in `tools/visitorScaleReference.ts`.
    const body = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.2, 0.34, 4, 10)), shirt)
    body.position.y = 0.72
    root.add(head, body)

    // Hair cap over the crown. The arc is tight on purpose: the head sphere
    // sits mostly inside the torso capsule (visible band is only y 1.09–1.34),
    // so a hemisphere reached below the collar and turned every visitor into
    // a helmet with no face. At 0.35π the cap stops around y 1.23 and leaves
    // a readable face band for the skin tone and sunglasses.
    const hairCap = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.228, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.35)),
      hair,
    )
    hairCap.position.y = 1.12
    root.add(hairCap)

    // Arms — the piece that was missing. Angled slightly out from the torso
    // so they read as arms rather than as a thicker body.
    const armGeometry = track(new THREE.CapsuleGeometry(0.062, 0.3, 3, 5))
    for (const side of [-1, 1] as const) {
      const arm = new THREE.Mesh(armGeometry, shirt)
      arm.position.set(side * 0.235, 0.74, 0)
      arm.rotation.z = side * 0.22
      root.add(arm)
      const hand = new THREE.Mesh(track(new THREE.SphereGeometry(0.062, 6, 5)), skin)
      hand.position.set(side * 0.285, 0.55, 0)
      root.add(hand)
    }

    if (wearsSkirt) {
      // A tapered skirt instead of two separate legs, plus shorter legs
      // below it.
      const skirt = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.29, 0.3, 8)), shirt)
      skirt.position.y = 0.47
      root.add(skirt)
      const legGeometry = track(new THREE.BoxGeometry(0.1, 0.3, 0.11))
      for (const side of [-1, 1] as const) {
        const leg = new THREE.Mesh(legGeometry, legs)
        leg.position.set(side * 0.09, 0.18, 0)
        root.add(leg)
      }
    } else {
      const legGeometry = track(new THREE.BoxGeometry(0.12, 0.42, 0.13))
      for (const side of [-1, 1] as const) {
        const leg = new THREE.Mesh(legGeometry, legs)
        leg.position.set(side * 0.1, 0.24, 0)
        root.add(leg)
      }
    }

    if (wearsHat) {
      const hatColor = pick(VISITOR_HAT_COLORS, 13)
      const hat = new THREE.MeshStandardMaterial({ color: hatColor, roughness: 0.8 })
      materials.push(hat)
      const brim = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 10)), hat)
      brim.position.y = 1.26
      const crown = new THREE.Mesh(track(new THREE.CylinderGeometry(0.19, 0.21, 0.16, 10)), hat)
      crown.position.y = 1.35
      root.add(brim, crown)
    }

    if (wearsGlasses) {
      const shades = new THREE.MeshStandardMaterial({
        color: 0x22303c,
        roughness: 0.3,
        metalness: 0.2,
      })
      materials.push(shades)
      const lens = new THREE.Mesh(track(new THREE.BoxGeometry(0.33, 0.08, 0.04)), shades)
      lens.position.set(0, 1.16, 0.2)
      root.add(lens)
    }

    root.traverse((object) => {
      if (object instanceof THREE.Mesh) object.castShadow = true
    })
    this.scene.add(root)
    const model = { root, geometries, materials }
    this.allModels.push(model)
    return model
  }
}
