import * as THREE from 'three'

import { WORLD_CONFIG } from '../config/worldConfig'
import type { MapGrid } from '../domain/world/MapGrid'
import { createSydneyWorld } from './createSydneyWorld'
import { GridOverlay } from './GridOverlay'

export class SceneManager {
  readonly scene = new THREE.Scene()
  readonly renderer: THREE.WebGLRenderer
  private readonly world = createSydneyWorld()
  private readonly gridOverlay: GridOverlay

  constructor(canvas: HTMLCanvasElement, mapGrid: MapGrid) {
    this.scene.background = new THREE.Color(WORLD_CONFIG.backgroundColor)
    this.scene.fog = new THREE.Fog(
      WORLD_CONFIG.backgroundColor,
      WORLD_CONFIG.fogNear,
      WORLD_CONFIG.fogFar,
    )

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.gridOverlay = new GridOverlay(mapGrid)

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
    const waterMaterial = this.world.animatedWater.material
    if (waterMaterial instanceof THREE.MeshStandardMaterial) {
      waterMaterial.opacity = 0.84 + Math.sin(elapsedGameSeconds * 0.7) * 0.035
    }
    for (const vehicle of this.world.trafficVehicles) {
      const direction = vehicle.userData.direction as number
      const speed = vehicle.userData.speed as number
      vehicle.position.x =
        THREE.MathUtils.euclideanModulo(
          elapsedGameSeconds * speed * direction + vehicle.id * 13 + 65,
          130,
        ) - 65
      const x = vehicle.position.x
      vehicle.position.y =
        x >= 5 && x <= 43
          ? 1.8
          : x > -3 && x < 5
            ? 0.22 + ((x + 3) / 8) * 1.58
            : x > 43 && x < 51
              ? 1.8 - ((x - 43) / 8) * 1.58
              : 0.22
      vehicle.rotation.y = direction < 0 ? Math.PI : 0
    }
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
    this.renderer.dispose()
  }
}
