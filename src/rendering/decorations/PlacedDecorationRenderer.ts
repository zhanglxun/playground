import * as THREE from 'three'
import {
  getDecorationOccupiedCells,
  type DecorationDefinition,
  type DecorationInstance,
} from '../../domain/decorations/Decoration'
import { MapGrid } from '../../domain/world/MapGrid'
import { pruneSubTexelShadowCasters } from '../shadowBudget'
import {
  DECORATION_MODEL_REGISTRY,
  type DecorationModelBuilder,
  type DecorationModelInstance,
} from './decorationModels/decorationModelRegistry'

export class PlacedDecorationRenderer {
  private readonly rendered = new Map<string, THREE.Group>()
  private readonly modelInstances = new Map<string, DecorationModelInstance>()
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointer = new THREE.Vector2()
  constructor(
    private readonly scene: THREE.Scene,
    private readonly grid: MapGrid,
    private readonly definitions: Readonly<Record<string, DecorationDefinition>>,
    private readonly groundY: number,
    private readonly modelRegistry: Readonly<
      Record<string, DecorationModelBuilder>
    > = DECORATION_MODEL_REGISTRY,
  ) {}
  sync(instances: readonly DecorationInstance[]): void {
    const ids = new Set(instances.map(({ id }) => id))
    for (const [id, group] of this.rendered)
      if (!ids.has(id)) {
        this.scene.remove(group)
        this.disposeInstance(id, group)
        this.rendered.delete(id)
      }
    for (const item of instances) {
      const definition = this.definitions[item.definitionId]
      if (!definition) continue
      const group = this.rendered.get(item.id) ?? this.create(item, definition)
      const cells = getDecorationOccupiedCells(item, definition)
      const min = cells[0]!
      const width =
        (item.rotation === 90 || item.rotation === 270
          ? definition.footprint.height
          : definition.footprint.width) * this.grid.cellSize
      const height =
        (item.rotation === 90 || item.rotation === 270
          ? definition.footprint.width
          : definition.footprint.height) * this.grid.cellSize
      group.position.set(
        this.grid.originWorldX + min.x * this.grid.cellSize + width / 2,
        this.groundY,
        this.grid.originWorldZ + min.y * this.grid.cellSize + height / 2,
      )
      group.rotation.y = THREE.MathUtils.degToRad(-item.rotation)
    }
  }
  setVisible(id: string, visible: boolean): void {
    const group = this.rendered.get(id)
    if (group) group.visible = visible
  }
  pick(event: MouseEvent, camera: THREE.Camera, canvas: HTMLCanvasElement): string | null {
    const bounds = canvas.getBoundingClientRect()
    this.pointer.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(this.pointer, camera)
    const object = this.raycaster.intersectObjects([...this.rendered.values()], true)[0]?.object
    let current: THREE.Object3D | null = object ?? null
    while (current) {
      if (typeof current.userData.decorationId === 'string') return current.userData.decorationId
      current = current.parent
    }
    return null
  }
  /** Advances animated/nightGlow decoration models. `daylight`: 0 at deep night, 1 at noon. */
  update(elapsedGameSeconds: number, daylight: number): void {
    for (const instance of this.modelInstances.values())
      instance.update?.(elapsedGameSeconds, daylight)
  }
  dispose(): void {
    for (const [id, group] of this.rendered) {
      this.scene.remove(group)
      this.disposeInstance(id, group)
    }
    this.rendered.clear()
    this.modelInstances.clear()
  }
  private disposeInstance(id: string, group: THREE.Group): void {
    const modelInstance = this.modelInstances.get(id)
    if (modelInstance) {
      modelInstance.dispose()
      this.modelInstances.delete(id)
      return
    }
    disposeGroup(group)
  }
  private create(item: DecorationInstance, definition: DecorationDefinition): THREE.Group {
    const builder = this.modelRegistry[definition.modelKey]
    if (builder) {
      const modelInstance = builder()
      const wrapper = new THREE.Group()
      wrapper.name = `Decoration ${item.id}`
      wrapper.add(modelInstance.group)
      wrapper.traverse((object) => {
        object.userData.decorationId = item.id
      })
      pruneSubTexelShadowCasters(wrapper)
      this.scene.add(wrapper)
      this.rendered.set(item.id, wrapper)
      this.modelInstances.set(item.id, modelInstance)
      return wrapper
    }
    const group = new THREE.Group()
    group.userData.decorationId = item.id
    group.name = `Decoration ${item.id}`
    // Unregistered modelKey: a neutral placeholder (not any theme's real
    // palette) so a decoration that's missing from the registry reads as
    // obviously incomplete during development instead of silently borrowing
    // Paris's art-garden colors.
    const accent = 0x9a8f7c
    const add = (
      geometry: THREE.BufferGeometry,
      color: number,
      position: readonly [number, number, number],
      parent: THREE.Group = group,
    ) => {
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({ color, roughness: 0.78 }),
      )
      mesh.position.set(...position)
      mesh.castShadow = true
      parent.add(mesh)
      return mesh
    }
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.68, 0.35, 8),
      new THREE.MeshStandardMaterial({ color: 0xd9cfb6 }),
    )
    base.position.y = 0.18
    group.add(base)
    if (definition.modelKey.includes('fountain')) {
      const bowl = new THREE.Mesh(
        new THREE.CylinderGeometry(1.25, 1.45, 0.45, 16),
        new THREE.MeshStandardMaterial({ color: 0xd8cfb8 }),
      )
      bowl.position.y = 0.35
      group.add(bowl)
      const water = new THREE.Mesh(
        new THREE.CylinderGeometry(0.88, 0.88, 0.08, 16),
        new THREE.MeshStandardMaterial({ color: 0x72acc0 }),
      )
      water.position.y = 0.6
      group.add(water)
      add(new THREE.CylinderGeometry(0.2, 0.35, 2.1, 10), 0xd8cfb8, [0, 1.35, 0])
      const spray = add(new THREE.SphereGeometry(0.34, 10, 7), 0x9bd6e2, [0, 2.45, 0])
      spray.material.transparent = true
      spray.material.opacity = 0.72
    } else if (definition.modelKey.includes('streetlamp')) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.14, 3.2, 8),
        new THREE.MeshStandardMaterial({ color: 0x27352d }),
      )
      pole.position.y = 1.6
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.35, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0xffd77b, emissive: 0x7a4a18 }),
      )
      lamp.position.y = 3.25
      group.add(pole, lamp)
    } else if (definition.modelKey === 'artist-easel') {
      for (const x of [-0.42, 0.42]) {
        const leg = add(new THREE.BoxGeometry(0.13, 2.45, 0.13), 0x7d5132, [x, 1.25, 0])
        leg.rotation.z = x * 0.12
      }
      const canvas = add(new THREE.BoxGeometry(1.55, 1.35, 0.16), 0xf2dfbb, [0, 1.8, 0.02])
      const paint = add(new THREE.BoxGeometry(0.9, 0.62, 0.04), 0x7fa7af, [0, 1.82, -0.09])
      canvas.rotation.x = paint.rotation.x = -0.08
    } else if (definition.modelKey === 'trimmed-shrub') {
      add(new THREE.CylinderGeometry(0.42, 0.52, 0.65, 8), 0xb8aa8c, [0, 0.42, 0])
      add(new THREE.SphereGeometry(0.95, 10, 8), 0x4c7e48, [0, 1.35, 0])
      add(new THREE.SphereGeometry(0.58, 9, 7), 0x5d9055, [0, 2.25, 0])
    } else if (definition.modelKey === 'french-flowerbed') {
      add(new THREE.BoxGeometry(3.55, 0.38, 1.45), 0xcdbd9c, [0, 0.22, 0])
      add(new THREE.BoxGeometry(3.12, 0.32, 1.05), 0x5d4a34, [0, 0.44, 0])
      for (let x = -1.2; x <= 1.2; x += 0.6) {
        add(new THREE.SphereGeometry(0.25, 7, 5), x > 0 ? 0x8b233c : 0xf0c25d, [x, 0.75, 0])
      }
    } else if (definition.modelKey === 'cafe-table') {
      add(new THREE.CylinderGeometry(0.75, 0.75, 0.16, 16), 0xe3d8c2, [0, 1.35, 0])
      add(new THREE.CylinderGeometry(0.12, 0.2, 1.25, 8), 0x3d463f, [0, 0.7, 0])
      for (const x of [-1.05, 1.05]) {
        add(new THREE.BoxGeometry(0.72, 0.12, 0.72), 0x7b2639, [x, 0.72, 0])
        add(new THREE.BoxGeometry(0.72, 0.82, 0.12), 0x7b2639, [x, 1.05, 0.32])
      }
    } else if (definition.modelKey === 'green-bookstall') {
      add(new THREE.BoxGeometry(3.35, 1.5, 0.72), 0x315e48, [0, 1.05, 0])
      const lid = add(new THREE.BoxGeometry(3.45, 0.16, 1.35), 0x44775c, [0, 2.05, -0.32])
      lid.rotation.x = -0.38
      for (let x = -1.15; x <= 1.15; x += 0.58)
        add(new THREE.BoxGeometry(0.4, 0.72, 0.12), 0xd5b15c + Math.round((x + 1.2) * 5000), [
          x,
          1.1,
          -0.43,
        ])
    } else if (definition.modelKey === 'riverside-flowerbox') {
      add(new THREE.BoxGeometry(1.8, 0.72, 0.82), 0xc9b89b, [0, 0.46, 0])
      for (const x of [-0.55, 0, 0.55]) {
        add(new THREE.SphereGeometry(0.36, 8, 6), x === 0 ? 0xd6aa4f : 0x8b2740, [x, 1.02, 0])
      }
    } else {
      const focus = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 1.8, 0.35),
        new THREE.MeshStandardMaterial({ color: accent }),
      )
      focus.position.y = 1.25
      group.add(focus)
    }
    group.traverse((object) => {
      object.userData.decorationId = item.id
    })
    this.scene.add(group)
    this.rendered.set(item.id, group)
    return group
  }
}
function disposeGroup(group: THREE.Group): void {
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    object.geometry.dispose()
    ;(Array.isArray(object.material) ? object.material : [object.material]).forEach((material) =>
      material.dispose(),
    )
  })
}
