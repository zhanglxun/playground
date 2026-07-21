import * as THREE from 'three'

import type { MapGrid } from '../domain/world/MapGrid'
import type { WorldDefinition, WorldFactory, WorldRuntime } from '../themes/types'
import { GridOverlay } from './GridOverlay'

export class SceneManager {
  readonly scene = new THREE.Scene()
  readonly renderer: THREE.WebGLRenderer
  private readonly world: WorldRuntime
  private readonly gridOverlay: GridOverlay

  constructor(
    canvas: HTMLCanvasElement,
    mapGrid: MapGrid,
    worldDefinition: Readonly<WorldDefinition>,
    createWorld: WorldFactory,
  ) {
    const { environment } = worldDefinition
    this.world = createWorld(worldDefinition)
    this.scene.background = new THREE.Color(environment.backgroundColor)
    this.scene.fog = new THREE.Fog(
      environment.backgroundColor,
      environment.fogNear,
      environment.fogFar,
    )

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.gridOverlay = new GridOverlay(mapGrid, environment.groundSurfaceY)

    const hemisphere = new THREE.HemisphereLight(0xdaf4ff, 0x557044, 2.1)
    const sun = new THREE.DirectionalLight(0xfff1cd, 3.2)
    sun.position.set(-35, 55, 24)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    sun.shadow.camera.left = -70
    sun.shadow.camera.right = 70
    sun.shadow.camera.top = 70
    sun.shadow.camera.bottom = -70
    sun.shadow.camera.near = 1
    sun.shadow.camera.far = 150

    this.scene.add(hemisphere, sun, this.world.root, this.gridOverlay.root)
  }

  update(elapsedGameSeconds: number): void {
    this.world.update(elapsedGameSeconds)
  }

  render(camera: THREE.Camera): void {
    this.renderer.render(this.scene, camera)
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.renderer.setPixelRatio(pixelRatio)
    this.renderer.setSize(width, height, false)
  }

  setGridVisible(visible: boolean): void {
    this.gridOverlay.setVisible(visible)
  }

  dispose(): void {
    this.gridOverlay.dispose()
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return

      object.geometry.dispose()
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      materials.forEach((material) => material.dispose())
    })
    this.world.dispose()
    this.renderer.dispose()
  }
}
