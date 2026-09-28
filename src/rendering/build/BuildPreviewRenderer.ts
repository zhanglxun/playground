import * as THREE from 'three'
import {
  createFacilityInstance,
  getFacilityEntranceCoordinate,
  getRotatedFootprint,
  type FacilityDefinition,
  type FacilityRotation,
} from '../../domain/facilities/Facility'
import { MapGrid, type GridCoordinate } from '../../domain/world/MapGrid'
import { PlacedFacilityRenderer } from '../facilities/PlacedFacilityRenderer'
import type { FacilitySkinOverride } from '../../themes/types'
import { disposePreviewAppearance, softenPreview } from './PreviewAppearance'

export class BuildPreviewRenderer {
  private readonly root = new THREE.Group()
  private readonly models = new THREE.Scene()
  private readonly material = new THREE.MeshStandardMaterial({
    color: 0x32d47b,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  })
  private readonly pad = new THREE.Mesh(new THREE.BoxGeometry(1, 0.08, 1), this.material)
  private readonly entranceTile = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      color: 0xffd782,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  )
  private readonly arrow = new THREE.ArrowHelper(
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(),
    1,
    0xffe1a0,
    0.4,
    0.25,
  )
  private definition: FacilityDefinition | null = null
  private renderer: PlacedFacilityRenderer | null = null
  private skinId: string | null = null
  constructor(
    scene: THREE.Scene,
    private readonly grid: MapGrid,
    private readonly groundSurfaceY: number,
    private readonly skins: Readonly<Record<string, FacilitySkinOverride>> = {},
    private readonly waterLevel = groundSurfaceY,
  ) {
    this.root.name = 'Facility Build Preview'
    this.root.visible = false
    this.entranceTile.rotation.x = -Math.PI / 2
    this.entranceTile.scale.set(grid.cellSize * 0.9, grid.cellSize * 0.9, 1)
    this.entranceTile.name = 'Entrance road cell'
    this.root.add(this.models, this.pad, this.entranceTile, this.arrow)
    scene.add(this.root)
  }
  setDefinition(definition: FacilityDefinition, skinId: string | null = null): void {
    this.clear()
    this.definition = definition
    this.skinId = skinId
    this.renderer = new PlacedFacilityRenderer(
      this.models,
      this.grid,
      { [definition.id]: definition },
      this.groundSurfaceY,
      this.skins,
      this.waterLevel,
      true,
    )
  }
  showPlacement(anchor: GridCoordinate, rotation: FacilityRotation, valid: boolean): void {
    if (!this.definition || !this.renderer) return
    const instance = createFacilityInstance('build-preview', this.definition, anchor, rotation)
    if (this.definition.waterfront) disposePreviewAppearance(this.models)
    this.renderer.sync([instance], this.skinId ? { 'build-preview': this.skinId } : {})
    // The entry marker retains a neutral color independently of placement validity.
    this.models.traverse((object) => {
      if (object.name === 'Facility Entrance')
        object.traverse((child) => {
          if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial) {
            child.material.color.setHex(0xffd782)
            child.material.emissive.setHex(0x000000)
          }
        })
    })
    softenPreview(this.models)
    const footprint = getRotatedFootprint(this.definition.footprint, rotation)
    this.pad.scale.set(
      footprint.width * this.grid.cellSize - 0.12,
      1,
      footprint.height * this.grid.cellSize - 0.12,
    )
    this.pad.position.set(
      this.grid.originWorldX + (anchor.x + footprint.width / 2) * this.grid.cellSize,
      this.groundSurfaceY + 0.045,
      this.grid.originWorldZ + (anchor.y + footprint.height / 2) * this.grid.cellSize,
    )
    const entrance = getFacilityEntranceCoordinate(instance, this.definition)
    const world = this.grid.gridToWorld(entrance)
    this.entranceTile.position.set(world.x, this.groundSurfaceY + 0.12, world.z)
    this.arrow.position.set(world.x, this.groundSurfaceY + 0.22, world.z)
    const angle = (-rotation * Math.PI) / 180
    this.arrow.setDirection(new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle)))
    this.arrow.setLength(
      this.grid.cellSize * 0.8,
      this.grid.cellSize * 0.3,
      this.grid.cellSize * 0.2,
    )
    this.material.color.setHex(valid ? 0x32d47b : 0xff5b62)
    this.root.visible = true
  }
  hidePlacement(): void {
    this.root.visible = false
  }
  clear(): void {
    this.hidePlacement()
    disposePreviewAppearance(this.models)
    this.renderer?.dispose()
    this.renderer = null
    this.definition = null
  }
  dispose(): void {
    this.clear()
    this.root.removeFromParent()
    this.pad.geometry.dispose()
    this.material.dispose()
    this.entranceTile.geometry.dispose()
    this.entranceTile.material.dispose()
    this.arrow.dispose()
  }
}
