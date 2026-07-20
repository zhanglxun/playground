import * as THREE from 'three'

import { WORLD_CONFIG } from '../config/worldConfig'
import type { MapGrid } from '../domain/world/MapGrid'

export class GridOverlay {
  readonly root = new THREE.Group()
  private readonly materials: THREE.Material[] = []
  private readonly geometries: THREE.BufferGeometry[] = []

  constructor(grid: MapGrid) {
    this.root.name = 'Buildable Grid Overlay'
    this.root.visible = false
    this.root.renderOrder = 5

    const linePositions: number[] = []
    const halfCell = grid.cellSize / 2
    const y = WORLD_CONFIG.groundSurfaceY + 0.035

    grid.forEachBuildableCell((coordinate) => {
      const center = grid.gridToWorld(coordinate)
      const left = center.x - halfCell
      const right = center.x + halfCell
      const top = center.z - halfCell
      const bottom = center.z + halfCell

      linePositions.push(
        left,
        y,
        top,
        right,
        y,
        top,
        right,
        y,
        top,
        right,
        y,
        bottom,
        right,
        y,
        bottom,
        left,
        y,
        bottom,
        left,
        y,
        bottom,
        left,
        y,
        top,
      )
    })

    const gridGeometry = new THREE.BufferGeometry()
    gridGeometry.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3))
    const gridMaterial = new THREE.LineBasicMaterial({
      color: 0xf7fff2,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    })
    const gridLines = new THREE.LineSegments(gridGeometry, gridMaterial)

    const boundaryPoints: THREE.Vector3[] = []
    if (grid.buildableHalfWidth !== undefined && grid.buildableHalfDepth !== undefined) {
      boundaryPoints.push(
        new THREE.Vector3(-grid.buildableHalfWidth, y + 0.012, -grid.buildableHalfDepth),
        new THREE.Vector3(grid.buildableHalfWidth, y + 0.012, -grid.buildableHalfDepth),
        new THREE.Vector3(grid.buildableHalfWidth, y + 0.012, grid.buildableHalfDepth),
        new THREE.Vector3(-grid.buildableHalfWidth, y + 0.012, grid.buildableHalfDepth),
      )
    } else {
      for (let index = 0; index < 96; index += 1) {
        const angle = (index / 96) * Math.PI * 2
        boundaryPoints.push(
          new THREE.Vector3(
            Math.cos(angle) * grid.buildableRadius,
            y + 0.012,
            Math.sin(angle) * grid.buildableRadius,
          ),
        )
      }
    }
    const boundaryGeometry = new THREE.BufferGeometry().setFromPoints(boundaryPoints)
    const boundaryMaterial = new THREE.LineBasicMaterial({
      color: 0xffe36d,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    })
    const boundary = new THREE.LineLoop(boundaryGeometry, boundaryMaterial)

    this.materials.push(gridMaterial, boundaryMaterial)
    this.geometries.push(gridGeometry, boundaryGeometry)
    this.root.add(gridLines, boundary)
  }

  setVisible(visible: boolean): void {
    this.root.visible = visible
  }

  dispose(): void {
    this.geometries.forEach((geometry) => geometry.dispose())
    this.materials.forEach((material) => material.dispose())
  }
}
