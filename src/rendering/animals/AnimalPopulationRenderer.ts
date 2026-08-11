import * as THREE from 'three'

import type { AnimalPopulationSystem } from '../../domain/extensions/AnimalPopulationSystem'
import type { AnimalPopulationExtension } from '../../domain/extensions/ThemeExtensionTypes'
import type { GridCoordinate } from '../../domain/world/MapGrid'
import { MapGrid } from '../../domain/world/MapGrid'

export interface AnimalHabitatRuntime {
  anchor: GridCoordinate
  movementRadius: number
}

interface AnimalPart {
  mesh: THREE.InstancedMesh
  localPosition: THREE.Vector3
  localRotation: THREE.Quaternion
  localScale: THREE.Vector3
}

interface PopulationBatch {
  extension: AnimalPopulationExtension
  parts: AnimalPart[]
  geometries: THREE.BufferGeometry[]
  materials: THREE.MeshStandardMaterial[]
  glowMaterial?: THREE.MeshStandardMaterial
}

const up = new THREE.Vector3(0, 1, 0)

export class AnimalPopulationRenderer {
  private readonly batches: PopulationBatch[]
  private readonly rootMatrix = new THREE.Matrix4()
  private readonly partMatrix = new THREE.Matrix4()
  private readonly resultMatrix = new THREE.Matrix4()
  private readonly rootPosition = new THREE.Vector3()
  private readonly rootRotation = new THREE.Quaternion()
  private readonly rootScale = new THREE.Vector3(1, 1, 1)

  constructor(
    private readonly scene: THREE.Scene,
    private readonly grid: MapGrid,
    private readonly groundSurfaceY: number,
    private readonly system: AnimalPopulationSystem,
    extensions: readonly AnimalPopulationExtension[],
  ) {
    this.batches = extensions.map((extension) => this.createBatch(extension))
  }

  update(
    elapsedGameSeconds: number,
    daylight: number,
    habitats: ReadonlyMap<string, AnimalHabitatRuntime>,
  ): void {
    for (const batch of this.batches) {
      const habitat = habitats.get(batch.extension.id)
      const positions = habitat
        ? this.system.getIndividualPositions(
            batch.extension.id,
            habitat.anchor,
            elapsedGameSeconds,
            habitat.movementRadius,
          )
        : []
      const nextPositions = habitat
        ? this.system.getIndividualPositions(
            batch.extension.id,
            habitat.anchor,
            elapsedGameSeconds + 0.4,
            habitat.movementRadius,
          )
        : []
      batch.parts.forEach(({ mesh }) => {
        mesh.count = positions.length
      })
      positions.forEach((position, index) => {
        const next = nextPositions[index] ?? position
        const worldX = this.grid.originWorldX + (position.x + 0.5) * this.grid.cellSize
        const worldZ = this.grid.originWorldZ + (position.y + 0.5) * this.grid.cellSize
        const yaw = Math.atan2(next.x - position.x, next.y - position.y)
        const isGlowworm = batch.extension.speciesId === 'glowworm'
        this.rootPosition.set(
          worldX,
          this.groundSurfaceY +
            (isGlowworm ? 1.2 + Math.sin(elapsedGameSeconds * 1.7 + index) * 0.45 : 0),
          worldZ,
        )
        this.rootRotation.setFromAxisAngle(up, yaw)
        this.rootMatrix.compose(this.rootPosition, this.rootRotation, this.rootScale)
        for (const part of batch.parts) {
          this.partMatrix.compose(part.localPosition, part.localRotation, part.localScale)
          this.resultMatrix.multiplyMatrices(this.rootMatrix, this.partMatrix)
          part.mesh.setMatrixAt(index, this.resultMatrix)
        }
      })
      batch.parts.forEach(({ mesh }) => {
        mesh.instanceMatrix.needsUpdate = true
      })
      if (batch.glowMaterial) {
        const night = 1 - daylight
        batch.glowMaterial.emissiveIntensity = 0.35 + night * 2.4
        batch.glowMaterial.opacity = 0.35 + night * 0.65
      }
    }
  }

  dispose(): void {
    for (const batch of this.batches) {
      batch.parts.forEach(({ mesh }) => mesh.removeFromParent())
      batch.geometries.forEach((geometry) => geometry.dispose())
      batch.materials.forEach((material) => material.dispose())
    }
  }

  private createBatch(extension: AnimalPopulationExtension): PopulationBatch {
    if (extension.speciesId === 'glowworm') return this.createGlowwormBatch(extension)
    if (extension.speciesId === 'dairy-cow') return this.createCowBatch(extension)
    return this.createSheepBatch(extension)
  }

  private createSheepBatch(extension: AnimalPopulationExtension): PopulationBatch {
    const wool = new THREE.MeshStandardMaterial({ color: 0xf3eee1, roughness: 0.95 })
    const face = new THREE.MeshStandardMaterial({ color: 0x443f3a, roughness: 0.9 })
    const parts: AnimalPart[] = []
    const geometries: THREE.BufferGeometry[] = []
    const add = (
      geometry: THREE.BufferGeometry,
      material: THREE.MeshStandardMaterial,
      position: [number, number, number],
      scale: [number, number, number],
    ) => {
      geometries.push(geometry)
      parts.push(this.createPart(extension.maximumCount, geometry, material, position, scale))
    }
    add(new THREE.SphereGeometry(0.55, 7, 6), wool, [0, 0.72, 0], [1.2, 0.82, 0.88])
    add(new THREE.SphereGeometry(0.23, 7, 5), face, [0, 0.72, 0.58], [0.82, 1, 1])
    for (const [x, z] of [
      [-0.32, -0.25],
      [0.32, -0.25],
      [-0.32, 0.25],
      [0.32, 0.25],
    ] as const) {
      add(new THREE.BoxGeometry(0.1, 0.5, 0.1), face, [x, 0.3, z], [1, 1, 1])
    }
    return { extension, parts, geometries, materials: [wool, face] }
  }

  private createCowBatch(extension: AnimalPopulationExtension): PopulationBatch {
    const white = new THREE.MeshStandardMaterial({ color: 0xf4f0df, roughness: 0.9 })
    const dark = new THREE.MeshStandardMaterial({ color: 0x3d3936, roughness: 0.88 })
    const muzzle = new THREE.MeshStandardMaterial({ color: 0xd6a991, roughness: 0.9 })
    const parts: AnimalPart[] = []
    const geometries: THREE.BufferGeometry[] = []
    const add = (
      geometry: THREE.BufferGeometry,
      material: THREE.MeshStandardMaterial,
      position: [number, number, number],
      scale: [number, number, number],
    ) => {
      geometries.push(geometry)
      parts.push(this.createPart(extension.maximumCount, geometry, material, position, scale))
    }
    add(new THREE.BoxGeometry(1.25, 0.68, 0.62), white, [0, 0.78, 0], [1, 1, 1])
    add(new THREE.BoxGeometry(0.5, 0.5, 0.46), dark, [0, 0.86, 0.56], [1, 1, 1])
    add(new THREE.BoxGeometry(0.34, 0.2, 0.18), muzzle, [0, 0.74, 0.84], [1, 1, 1])
    add(new THREE.SphereGeometry(0.22, 6, 5), dark, [-0.34, 0.91, -0.24], [1.5, 0.8, 1.1])
    for (const [x, z] of [
      [-0.42, -0.23],
      [0.42, -0.23],
      [-0.42, 0.23],
      [0.42, 0.23],
    ] as const) {
      add(new THREE.BoxGeometry(0.12, 0.62, 0.12), dark, [x, 0.34, z], [1, 1, 1])
    }
    return { extension, parts, geometries, materials: [white, dark, muzzle] }
  }

  private createGlowwormBatch(extension: AnimalPopulationExtension): PopulationBatch {
    const geometry = new THREE.SphereGeometry(0.1, 6, 5)
    const material = new THREE.MeshStandardMaterial({
      color: 0xb8f4ff,
      emissive: 0x58d9ff,
      emissiveIntensity: 0.4,
      transparent: true,
      opacity: 0.4,
      roughness: 0.3,
    })
    const part = this.createPart(extension.maximumCount, geometry, material, [0, 0, 0], [1, 1, 1])
    part.mesh.castShadow = false
    return {
      extension,
      parts: [part],
      geometries: [geometry],
      materials: [material],
      glowMaterial: material,
    }
  }

  private createPart(
    capacity: number,
    geometry: THREE.BufferGeometry,
    material: THREE.MeshStandardMaterial,
    position: [number, number, number],
    scale: [number, number, number],
  ): AnimalPart {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity)
    mesh.count = 0
    mesh.castShadow = true
    mesh.frustumCulled = false
    this.scene.add(mesh)
    return {
      mesh,
      localPosition: new THREE.Vector3(...position),
      localRotation: new THREE.Quaternion(),
      localScale: new THREE.Vector3(...scale),
    }
  }
}
